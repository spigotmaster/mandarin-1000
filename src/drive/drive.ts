import { course } from '../course';
import { clip, listeningFiles } from './files';
import { type Drill, type Result } from './lesson';
import type { Strictness } from './recogniser';
import type { FromWorker, ToWorker } from './worker';

type Heard = Extract<FromWorker, { type: 'heard' }>;
export type View =
  | { step: 'loading' }
  | { step: 'intro' }
  | { step: 'teach' | 'answer'; drill: Drill }
  | { step: 'listen'; drill: Drill; again: boolean }
  | { step: 'right' | 'missed'; drill: Drill }
  | { step: 'score'; right: number }
  | { step: 'waiting' } // heard nothing for a while
  | { step: 'paused' };
export interface Hooks {
  round(): Drill[];
  view(v: View): void;
  result(d: Drill, r: Result): void;
  roundDone(results: Result[]): void;
}

const NOTHING: Heard = { type: 'heard', id: -1, score: 0, right: false, speech: false, finished: true, seconds: 0 };
class Stopped extends Error {}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export type Mic = 'on' | 'refused' | 'broken';

/** Plays, listens and marks, one phrase after another, until stopped. Nothing here needs a tap once it is running. */
export class Drive {
  mic: Mic = 'broken';
  level = 0; // loudness now, for the meter
  private ctx = new AudioContext();
  private worker?: Worker;
  private stream?: MediaStream;
  private node?: AudioWorkletNode;
  private info: any;
  private turn = 0;
  private onSound?: (x: Float32Array) => void;
  private onHeard?: (h: Heard) => void;
  private lock?: WakeLockSentinel;
  private stopped = false;
  private playing?: AudioBufferSourceNode;
  private resumed?: () => void;
  private silent = 0;
  strictness: Strictness = 'normal';

  constructor() {
    void this.ctx.resume(); // must happen inside the tap that starts Drive mode
    document.addEventListener('visibilitychange', this.shown);
  }

  async prepare() {
    await this.openMic(); // ask first, while the tap still counts
    if (this.mic === 'on') {
      try {
        const { info, parts, wasm } = await listeningFiles();
        this.info = info;
        const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
        await new Promise<void>((ok, bad) => {
          w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
            if (data.type === 'ready') ok();
            else if (data.type === 'failed') { bad(new Error(data.message)); console.error('listening failed', data.message); }
            else this.onHeard?.(data);
          };
          w.onerror = (e) => bad(new Error(e.message));
          w.postMessage({ type: 'load', course: course.id, info, parts, wasm } satisfies ToWorker, [...parts, wasm]);
        });
      } catch (e) { console.error(e); this.mic = 'broken'; this.closeMic(); }
    }
    await this.keepAwake();
    if (this.stopped) throw new Stopped();
  }

  private async openMic() {
    try {
      const session = (navigator as any).audioSession;
      if (session) session.type = 'play-and-record';
      // Plain sound works best: the phone's own clean-up is tuned for calls and can blur the words.
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!this.node) {
        await this.ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}mic-worklet.js`);
        this.node = new AudioWorkletNode(this.ctx, 'mic', { numberOfOutputs: 1 });
        this.node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
          let e = 0;
          for (const v of data) e += v * v;
          this.level = Math.max(0, Math.min(1, (10 * Math.log10(e / data.length + 1e-9) + 60) / 45));
          this.onSound?.(data);
        };
        const mute = this.ctx.createGain(); mute.gain.value = 0; // keeps the microphone running without playing it back
        this.node.connect(mute).connect(this.ctx.destination);
      }
      this.ctx.createMediaStreamSource(this.stream).connect(this.node);
      this.mic = 'on';
    } catch (e) { this.closeMic(); this.mic = (e as Error).name === 'NotAllowedError' ? 'refused' : 'broken'; }
  }
  private closeMic() {
    this.stream?.getTracks().forEach((t) => t.stop());
    const session = (navigator as any).audioSession;
    if (session) session.type = 'playback';
  }
  private async keepAwake() {
    try { this.lock = await navigator.wakeLock?.request('screen'); } catch { /* the screen may dim */ }
  }
  /** After a phone call or a glance at the map: pick up the sound, the microphone and the screen again. */
  private shown = () => {
    if (document.visibilityState !== 'visible' || this.stopped) return;
    void this.ctx.resume();
    void this.keepAwake();
    if (this.mic === 'on' && this.stream?.getAudioTracks().some((t) => t.readyState === 'ended')) void this.openMic();
  };

  stop() {
    this.stopped = true;
    this.turn++;
    this.resumed?.();
    this.onHeard?.(NOTHING);
    try { this.playing?.stop(); } catch { /* not started */ }
    document.removeEventListener('visibilitychange', this.shown);
    this.closeMic();
    this.worker?.terminate();
    void this.lock?.release().catch(() => {});
    void this.ctx.close().catch(() => {});
    const session = (navigator as any).audioSession;
    if (session) session.type = 'auto';
  }
  get isPaused() { return !!this.resumed; }
  private pausing = false;
  pause() {
    this.pausing = true;
    try { this.playing?.stop(); } catch { /* nothing playing */ }
    this.onHeard?.(NOTHING); // stop listening straight away
  }
  resume() { this.pausing = false; void this.ctx.resume(); this.resumed?.(); this.resumed = undefined; }
  private async gate(hooks?: Hooks) {
    if (this.pausing && !this.stopped) { hooks?.view({ step: 'paused' }); await new Promise<void>((r) => { this.resumed = r; }); }
    if (this.stopped) throw new Stopped();
  }

  /** Plays one recording and returns its length in seconds. */
  private async play(bundle: string, name: string) {
    if (this.pausing || this.stopped) return 0;
    const sound = await this.ctx.decodeAudioData(await clip(bundle, name));
    if (this.pausing || this.stopped) return 0;
    const s = this.ctx.createBufferSource();
    s.buffer = sound; s.connect(this.ctx.destination);
    this.playing = s;
    await new Promise<void>((ok) => { s.onended = () => ok(); s.start(); });
    return sound.duration;
  }
  private async beep(notes: [freq: number, at: number][], vol = 0.25) {
    if (this.stopped) return;
    const t = this.ctx.currentTime + 0.02;
    for (const [f, at] of notes) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(vol, t + at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.18);
      o.connect(g).connect(this.ctx.destination); o.start(t + at); o.stop(t + at + 0.2);
    }
    await wait((notes.at(-1)![1] + 0.2) * 1000);
  }

  /** Listens until the phrase is said, they stop talking, or time runs out. */
  private listen(say: string, seconds: number, word = false): Promise<{ right: boolean; speech: boolean }> {
    if (this.pausing || this.stopped) return Promise.resolve({ right: false, speech: true });
    const id = ++this.turn, target: string[] = this.info.say ? this.info.say[say] : [say];
    this.worker!.postMessage({ type: 'start', id, target, word, rate: this.ctx.sampleRate, strictness: this.strictness } satisfies ToWorker);
    return new Promise((done) => {
      let speech = false;
      const end = (right: boolean) => { clearTimeout(timer); this.onSound = this.onHeard = undefined; this.worker?.postMessage({ type: 'stop' } satisfies ToWorker); done({ right, speech }); };
      let over = false;
      // At the time limit, wait a little longer if a check is still running.
      const timer = setTimeout(() => { over = true; setTimeout(() => this.turn === id && this.onHeard && end(false), 5000); }, seconds * 1000);
      this.onSound = (x) => this.worker?.postMessage({ type: 'sound', id, samples: x } satisfies ToWorker);
      this.onHeard = (h) => {
        if (h.id !== id && h.id !== -1) return;
        speech ||= h.speech;
        if (h.right) end(true);
        else if (h.finished || over || h.id === -1 || this.pausing) end(false);
      };
    });
  }

  private async drill(d: Drill, hooks: Hooks): Promise<Result> {
    const b = d.pack, answer = `${d.clip}.${d.card ? 'w' : 't'}`;
    hooks.view({ step: 'teach', drill: d });
    if (d.card) await this.play(b, `${d.clip}.m`);
    else if (d.word) {
      await this.play(b, `${d.clip}.m`); await wait(250);
      if (d.hint) { await this.play(b, `${d.clip}.w`); await wait(450); }
      await this.play('speech', 'now'); await wait(100);
    }
    if (!d.card) await this.play(b, `${d.clip}.e`);
    const allow = 3.5 + Math.max(3, d.say.length * (course.id === 'zh' ? 0.55 : 0.16)); // time to think, then to say it
    const chance = async (again: boolean) => {
      await this.beep([[880, 0]]);
      hooks.view({ step: 'listen', drill: d, again });
      if (this.mic !== 'on') { await wait((again ? 0 : allow) * 1000); return { right: false, speech: true }; }
      return this.listen(d.say, allow, d.card);
    };
    const praise = async () => { hooks.view({ step: 'right', drill: d }); await this.beep([[659, 0], [988, 0.1]]); };
    const first = await chance(false);
    if (this.pausing || this.stopped) return 'missed';
    if (first.right) { await praise(); await wait(150); await this.play(b, answer); this.silent = 0; return 'right'; }
    hooks.view({ step: 'answer', drill: d });
    if (this.mic !== 'on') { await this.play(b, answer); await wait(900); await this.play(b, answer); return 'missed'; }
    await this.beep([[330, 0]], 0.18);
    await this.play(b, answer); await wait(200);
    await this.play('speech', 'again');
    const second = await chance(true);
    if (this.pausing || this.stopped) return 'missed';
    this.silent = first.speech || second.speech ? 0 : this.silent + 1;
    if (second.right) { await praise(); return 'heard'; }
    hooks.view({ step: 'missed', drill: d });
    await this.play(b, answer);
    return 'missed';
  }

  async run(hooks: Hooks, cards = false) {
    try {
      hooks.view({ step: 'intro' });
      await this.play('speech', (this.mic === 'on' ? 'ready' : 'nomic') + (cards ? 'w' : ''));
      await wait(500);
      for (;;) {
        const results: Result[] = [], round = hooks.round();
        for (let i = 0; i < round.length; i++) {
          await this.gate(hooks);
          const d = round[i]!, quietBefore = this.silent, r = await this.drill(d, hooks);
          if (this.stopped) throw new Stopped();
          if (this.pausing) { i--; continue; } // start this phrase again after the pause
          if (this.mic === 'on') {
            // Saying nothing at all isn't a wrong answer: traffic comes first.
            if (this.silent > quietBefore) { if (this.silent >= 2) await this.waitForVoice(hooks); }
            else { results.push(r); hooks.result(d, r); }
          }
          await wait(900);
        }
        if (results.length) {
          hooks.roundDone(results);
          const right = results.filter((r) => r === 'right').length;
          hooks.view({ step: 'score', right });
          await this.play('speech', `score${cards ? 'w' : ''}${right}`);
          await wait(1200);
        }
        await this.gate(hooks);
      }
    } catch (e) { if (!(e instanceof Stopped)) throw e; }
  }

  private async waitForVoice(hooks: Hooks) {
    hooks.view({ step: 'waiting' });
    await this.play('speech', 'quiet');
    while (!this.stopped && !this.pausing) if ((await this.listen(Object.keys(this.info.say ?? { ciao: 1 })[0]!, 8)).speech) break;
    this.silent = 0;
  }

  /** Says a phrase and checks it can hear it back. For trying in the parked car. */
  async soundCheck(d: Drill, onListen: () => void) {
    await this.play('speech', 'test'); await wait(200);
    await this.play(d.pack, `${d.clip}.t`); await this.beep([[880, 0]]);
    onListen();
    const r = await this.listen(d.say, 7);
    await this.play('speech', r.right ? 'testok' : 'testno');
    return r;
  }
}
