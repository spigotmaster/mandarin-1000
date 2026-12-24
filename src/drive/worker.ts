import * as ort from 'onnxruntime-web/wasm';
import { resample } from './dsp';
import { italian, mandarin, type Recogniser, type Strictness } from './recogniser';

export type ToWorker =
  | { type: 'load'; course: 'zh' | 'it'; wasm: ArrayBuffer; parts: ArrayBuffer[]; info: any }
  | { type: 'start'; id: number; target: string[]; word: boolean; rate: number; strictness: Strictness }
  | { type: 'sound'; id: number; samples: Float32Array }
  | { type: 'stop' };
export type FromWorker =
  | { type: 'ready' }
  | { type: 'failed'; message: string }
  | { type: 'heard'; id: number; score: number; right: boolean; speech: boolean; finished: boolean; seconds: number };

const send = (m: FromWorker) => (self as unknown as Worker).postMessage(m);
let recogniser: Recogniser | undefined, turn = 0, rate = 48000, strictness: Strictness = 'normal', raw: Float32Array[] = [], length = 0, checked = 0, busy = false;

async function check() {
  if (busy || !recogniser || !turn || length - checked < rate * 0.45 || length < rate * 0.7) return;
  busy = true;
  const id = turn;
  checked = length;
  const x = new Float32Array(length);
  let p = 0;
  for (const r of raw) { x.set(r, p); p += r.length; }
  try {
    const h = await recogniser.hear(resample(x, rate), strictness);
    if (id === turn) send({ type: 'heard', id, ...h, seconds: x.length / rate });
  } catch (e) { send({ type: 'failed', message: String(e) }); }
  busy = false;
  void check();
}

self.onmessage = async ({ data: m }: MessageEvent<ToWorker>) => {
  if (m.type === 'load') {
    try {
      ort.env.wasm.wasmBinary = m.wasm;
      ort.env.wasm.numThreads = 1; // GitHub Pages can't offer shared memory
      const files = new Map<string, Uint8Array>();
      for (const [name, pieces, size] of m.info.models as [string, number[], number][]) {
        const whole = new Uint8Array(size);
        let p = 0;
        for (const i of pieces) { whole.set(new Uint8Array(m.parts[i]!), p); p += m.parts[i]!.byteLength; m.parts[i] = new ArrayBuffer(0); }
        files.set(name, whole);
      }
      recogniser = m.course === 'zh' ? await mandarin(files.get('model')!, m.info.spellings, m.info.shapes) : await italian(files.get('encoder')!, files.get('decoder')!, m.info.tokens);
      send({ type: 'ready' });
    } catch (e) { send({ type: 'failed', message: String(e) }); }
  } else if (m.type === 'start') {
    while (busy) await new Promise((r) => setTimeout(r, 10)); // let the last check finish before reusing the model
    raw = []; length = checked = 0; rate = m.rate; strictness = m.strictness;
    recogniser?.start(m.target, m.word); turn = m.id;
  } else if (m.type === 'sound') {
    if (m.id !== turn) return;
    raw.push(m.samples); length += m.samples.length;
    void check();
  } else turn = 0;
};
