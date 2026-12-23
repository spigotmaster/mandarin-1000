let ctx: AudioContext | undefined;
let voice: SpeechSynthesisVoice | undefined;
let rate = 0.9;
let effects = true;

const synth = typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis;
const norm = (l: string) => l.replace('_', '-').toLowerCase();

function pickVoice() {
  const all = synth?.getVoices() ?? [];
  const zh = all.filter((v) => ['zh-cn', 'zh-hans-cn', 'cmn-hans-cn', 'zh'].includes(norm(v.lang)));
  // Apple also ships character voices for Chinese that are hard to learn from.
  const plain = zh.filter((v) => !/eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i.test(v.name));
  voice = plain.find((v) => /premium|enhanced/i.test(v.name)) ?? plain.find((v) => /ting-?ting/i.test(v.name)) ?? plain[0] ?? zh[0];
}
pickVoice();
synth?.addEventListener?.('voiceschanged', pickVoice);

export const configureSound = (o: { speed: number; sound: boolean }) => { rate = o.speed; effects = o.sound; };

/** The list can be empty for a moment after opening, so only an explicit list without Chinese counts as "no". */
export function canHear() {
  if (!synth) return false;
  pickVoice();
  return !!voice || synth.getVoices().length === 0;
}

/** iPhone only allows sound after a tap, so call this from the Start button. */
export function unlock() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    if (synth && !synth.speaking) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
  } catch { /* sound is optional */ }
}

export function say(zh: string, slow = false) {
  if (!synth) return;
  pickVoice();
  synth.cancel();
  const u = new SpeechSynthesisUtterance(zh);
  u.lang = 'zh-CN';
  if (voice) u.voice = voice;
  u.rate = slow ? rate * 0.65 : rate;
  synth.speak(u);
}
export const hush = () => synth?.cancel();

function tone(freq: number, at: number, len: number, vol = 0.12) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = 'triangle';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len);
}
export const chime = {
  right: () => effects && (tone(659, 0, 0.16), tone(988, 0.08, 0.24)),
  wrong: () => effects && tone(262, 0, 0.22, 0.09),
  done: () => effects && [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.4)),
};
