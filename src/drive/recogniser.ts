import * as ort from 'onnxruntime-web/wasm';
import { kaldiFrames, whisperMel, RATE } from './dsp';
import { likeness, phraseGraph, spot, type Graph } from './match';

export type Strictness = 'relaxed' | 'normal' | 'strict';
export interface Heard {
  score: number;
  right: boolean;
  speech: boolean; // someone spoke, whether or not it matched
  finished: boolean; // they spoke, then stopped
}
export interface Recogniser {
  /** `word` is for flashcards, where a single word gives less to go on. */
  start(target: string[], word?: boolean): void;
  /** `x` is everything recorded since start, at 16 kHz. */
  hear(x: Float32Array, strictness: Strictness): Promise<Heard>;
}
type T = ort.Tensor;
const f32 = (d: Float32Array, dims: number[]) => new ort.Tensor('float32', d, dims);
const i64 = (d: number[], dims: number[]) => new ort.Tensor('int64', BigInt64Array.from(d.map(BigInt)), dims);
const options: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };

// ---------- Mandarin: scores the expected phrase directly against the sound ----------
const CHUNK = 77, STEP = 64, SIZE = 1000;
export const MANDARIN_PASS: Record<Strictness, number> = { relaxed: -4.6, normal: -3.8, strict: -2.5 };
export const MANDARIN_WORD: Record<Strictness, number> = { relaxed: -4.8, normal: -4.1, strict: -3 };

export async function mandarin(model: Uint8Array, spellings: Record<string, number[][]>, shapes: Record<string, { type: string; dims: number[] }>): Promise<Recogniser> {
  const s = await ort.InferenceSession.create(model, options);
  const blankState = () => Object.fromEntries(Object.entries(shapes).map(([k, { type, dims }]) => {
    const n = dims.reduce((a, b) => a * b, 1);
    return [k, type === 'int64' ? new ort.Tensor('int64', new BigInt64Array(n), dims) : f32(new Float32Array(n), dims)];
  }));
  const run = async (frames: Float32Array, state: Record<string, T>) => {
    const out = await s.run({ x: f32(frames, [1, CHUNK, 80]), ...state });
    return { rows: out.log_probs!.data as Float32Array, state: Object.fromEntries(Object.keys(shapes).map((k) => [k, out[`new_${k}`]!])) };
  };
  let graph: Graph, pass = MANDARIN_PASS, state: Record<string, T>, at = 0, rows: Float32Array[] = [];
  const join = (a: Float32Array[]) => { const o = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  return {
    start(target, word) { pass = word ? MANDARIN_WORD : MANDARIN_PASS; graph = phraseGraph(target, spellings); state = blankState(); at = 0; rows = []; },
    async hear(x, strictness) {
      // Whole chunks are kept. The unfinished end is padded with quiet, scored, then thrown away and redone next time.
      for (let f = kaldiFrames(x, at, false); f.length >= CHUNK * 80; f = f.subarray(STEP * 80)) {
        const r = await run(f.slice(0, CHUNK * 80), state);
        rows.push(r.rows); state = r.state; at += STEP;
      }
      const padded = new Float32Array(x.length + 10000); padded.set(x);
      const tail: Float32Array[] = [];
      let temp = state;
      for (let f = kaldiFrames(padded, at, true); f.length >= CHUNK * 80; f = f.subarray(STEP * 80)) {
        const r = await run(f.slice(0, CHUNK * 80), temp);
        tail.push(r.rows); temp = r.state;
      }
      const all = join([...rows, ...tail]), score = spot(all, SIZE, graph);
      let last = -1, sounds = 0;
      const n = all.length / SIZE;
      for (let t = 0; t < n; t++) {
        let k = 0;
        for (let j = 1; j < SIZE; j++) if (all[t * SIZE + j]! > all[t * SIZE + k]!) k = j;
        if (k > 0) { last = t; sounds++; }
      }
      const quiet = x.length / RATE - (last + 1) * 0.04; // one row is 40 ms
      return { score, right: score >= pass[strictness], speech: sounds > 0, finished: sounds > 0 && quiet > 1.6 };
    },
  };
}

// ---------- Italian: writes down what it hears, then compares the letters ----------
export const ITALIAN_PASS: Record<Strictness, number> = { relaxed: 0.52, normal: 0.6, strict: 0.78 };
export const ITALIAN_WORD: Record<Strictness, number> = { relaxed: 0.62, normal: 0.68, strict: 0.8 };
const SOT = 50258, EOT = 50257, IT = 50274, TRANSCRIBE = 50359, NO_TIMES = 50363, VOCAB = 51865, LAYERS = 6, CTX = 448, WIDTH = 512;

export async function italian(encoder: Uint8Array, decoder: Uint8Array, tokens: string[]): Promise<Recogniser> {
  const enc = await ort.InferenceSession.create(encoder, options), dec = await ort.InferenceSession.create(decoder, options);
  const bytes = tokens.map((t) => Uint8Array.from(atob(/^[\w+/]+={0,2}$/.test(t) ? t : ''), (c) => c.charCodeAt(0)));
  // It must spell numbers out, because the phrases do.
  const digits = new Set(bytes.flatMap((b, i) => (b.some((c) => c >= 48 && c <= 57) ? [i] : [])));
  let pass = ITALIAN_PASS, want = '', written = '', done = 0;
  const write = async (x: Float32Array) => {
    const padded = new Float32Array(x.length + 8000 * 2); padded.set(x);
    const mel = whisperMel(padded);
    const c = await enc.run({ mel: f32(mel.data, [1, 80, mel.frames]) });
    let k: T = f32(new Float32Array(LAYERS * CTX * WIDTH), [LAYERS, 1, CTX, WIDTH]), v: T = f32(new Float32Array(LAYERS * CTX * WIDTH), [LAYERS, 1, CTX, WIDTH]);
    let next = [SOT, IT, TRANSCRIBE, NO_TIMES], offset = 0;
    const out: number[] = [], limit = Math.min(60, 8 + Math.ceil(want.length / 2));
    while (out.length < limit) {
      const r = await dec.run({ tokens: i64(next, [1, next.length]), in_n_layer_self_k_cache: k, in_n_layer_self_v_cache: v, n_layer_cross_k: c.n_layer_cross_k!, n_layer_cross_v: c.n_layer_cross_v!, offset: i64([offset], [1]) });
      const logits = (r.logits!.data as Float32Array).subarray((next.length - 1) * VOCAB);
      let best = EOT;
      for (let i = 0; i <= EOT; i++) if (logits[i]! > logits[best]! && !digits.has(i)) best = i;
      if (best === EOT) break;
      out.push(best);
      const n = out.length;
      if (n >= 8 && out.slice(-4).join() === out.slice(-8, -4).join()) break; // stuck repeating itself
      offset += next.length; next = [best];
      k = r.out_n_layer_self_k_cache!; v = r.out_n_layer_self_v_cache!;
    }
    const all = out.flatMap((t) => [...(bytes[t] ?? [])]);
    return new TextDecoder().decode(Uint8Array.from(all));
  };
  return {
    start(target, word) { pass = word ? ITALIAN_WORD : ITALIAN_PASS; want = target.join(' '); written = ''; done = 0; },
    async hear(x, strictness) {
      const talk = voiceActivity(x), secs = x.length / RATE;
      // Writing it down is slow, so do it once they stop, or every 3 seconds if the noise hides the end.
      if (talk.speech && (talk.quiet > 0.5 || secs - done > 3) && secs - done > 0.4 && done <= secs - talk.quiet + 0.3) { written = await write(x); done = secs; }
      const score = likeness(want, written);
      return { score, right: score >= pass[strictness], speech: talk.speech && plainEnough(written), finished: talk.speech && talk.quiet > 1.4 && done > secs - talk.quiet };
    },
  };
}
const plainEnough = (s: string) => /[a-zà-ú]{2}/i.test(s);

/** Finds talking by loudness compared with the quietest moments of the same recording. */
export function voiceActivity(x: Float32Array): { speech: boolean; quiet: number } {
  const hop = 800, n = Math.floor(x.length / hop), level: number[] = [];
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let j = i * hop + 1; j < (i + 1) * hop; j++) { const d = x[j]! - 0.95 * x[j - 1]!; e += d * d; } // leans away from engine rumble
    level.push(10 * Math.log10(e / hop + 1e-10));
  }
  const floor = [...level].sort((a, b) => a - b)[Math.floor(n * 0.15)] ?? 0;
  let last = -1, loud = 0;
  level.forEach((l, i) => { if (l > floor + 3.5 && l > -75) { loud++; last = i; } });
  return { speech: loud >= 5, quiet: last < 0 ? 0 : ((n - 1 - last) * hop) / RATE };
}
