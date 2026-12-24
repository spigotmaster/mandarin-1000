/** Sound processing for the speech recogniser: plain maths, no browser APIs, so it can run in a worker and in tests. */
export const RATE = 16000;

/** Changes the sample rate with a windowed-sinc filter, so high sounds don't fold back as noise. */
export function resample(x: Float32Array, from: number): Float32Array {
  if (from === RATE) return x;
  const step = from / RATE, cut = Math.min(1, RATE / from), half = Math.ceil(8 / cut);
  const out = new Float32Array(Math.floor(x.length / step));
  for (let i = 0; i < out.length; i++) {
    const mid = i * step, a = Math.max(0, Math.ceil(mid - half)), b = Math.min(x.length - 1, Math.floor(mid + half));
    let sum = 0, weight = 0;
    for (let j = a; j <= b; j++) {
      const t = (j - mid) * cut, w = (t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t)) * (0.5 + 0.5 * Math.cos((Math.PI * (j - mid)) / (half + 1)));
      sum += x[j]! * w; weight += w;
    }
    out[i] = sum / weight;
  }
  return out;
}

/** In-place power spectrum helper: complex FFT for power-of-two sizes. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(ang * k), s = Math.sin(ang * k);
      for (let i = k; i < n; i += len) {
        const p = i + half, tr = re[p]! * c - im[p]! * s, ti = re[p]! * s + im[p]! * c;
        re[p] = re[i]! - tr; im[p] = im[i]! - ti; re[i]! += tr; im[i]! += ti;
      }
    }
  }
}

const BINS = 80, WIN = 400, HOP = 160;
const EPS = 1.1920928955078125e-7;

// ---------- Kaldi-style features, for the Mandarin model ----------
const kaldi = (() => {
  const mel = (f: number) => 1127 * Math.log(1 + f / 700), lo = mel(20), hi = mel(RATE / 2 - 400), gap = (hi - lo) / (BINS + 1);
  const win = Float64Array.from({ length: WIN }, (_, i) => Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)), 0.85));
  const banks = Array.from({ length: BINS }, (_, b) => {
    const l = lo + b * gap, c = l + gap, r = c + gap, w: [number, number][] = [];
    for (let k = 0; k < 256; k++) {
      const m = mel((k * RATE) / 512);
      if (m > l && m < r) w.push([k, m <= c ? (m - l) / (c - l) : (r - m) / (r - c)]);
    }
    return w;
  });
  return { win, banks };
})();

/** Frames that are fully covered by the sound so far (or all of them once `done`), starting from frame `first`. */
export function kaldiFrames(x: Float32Array, first: number, done: boolean): Float32Array {
  const total = done ? Math.floor((x.length + HOP / 2) / HOP) : Math.max(0, Math.floor((x.length - WIN - (HOP - WIN) / 2) / HOP) + 1);
  const n = Math.max(0, total - first), out = new Float32Array(n * BINS), re = new Float64Array(512), im = new Float64Array(512), f = new Float64Array(WIN);
  for (let t = 0; t < n; t++) {
    const at = (first + t) * HOP + (HOP - WIN) / 2;
    let mean = 0;
    for (let i = 0; i < WIN; i++) {
      let j = at + i;
      while (j < 0 || j >= x.length) j = j < 0 ? -j - 1 : 2 * x.length - 1 - j; // mirror at the edges
      mean += f[i] = x[j]!;
    }
    mean /= WIN;
    re.fill(0); im.fill(0);
    for (let i = WIN - 1; i >= 0; i--) re[i] = (f[i]! - mean - 0.97 * (f[Math.max(0, i - 1)]! - mean)) * kaldi.win[i]!;
    fft(re, im);
    for (let b = 0; b < BINS; b++) {
      let e = 0;
      for (const [k, w] of kaldi.banks[b]!) e += w * (re[k]! * re[k]! + im[k]! * im[k]!);
      out[t * BINS + b] = Math.log(Math.max(e, EPS));
    }
  }
  return out;
}

// ---------- Whisper-style features, for the Italian model ----------
const whisper = (() => {
  const step = 200 / 3, brk = 1000, logStep = Math.log(6.4) / 27;
  const mel = (f: number) => (f < brk ? f / step : brk / step + Math.log(f / brk) / logStep);
  const hz = (m: number) => (m < brk / step ? m * step : brk * Math.exp(logStep * (m - brk / step)));
  const top = mel(RATE / 2), pts = Array.from({ length: BINS + 2 }, (_, i) => hz((top * i) / (BINS + 1)));
  const banks = Array.from({ length: BINS }, (_, b) => {
    const [l, c, r] = [pts[b]!, pts[b + 1]!, pts[b + 2]!], w: [number, number][] = [];
    for (let k = 0; k <= 200; k++) {
      const f = k * 40, v = Math.min((f - l) / (c - l), (r - f) / (r - c));
      if (v > 0) w.push([k, (v * 2) / (r - l)]);
    }
    return w;
  });
  const win = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN));
  const cos = Float64Array.from({ length: WIN }, (_, i) => Math.cos((2 * Math.PI * i) / WIN)), sin = Float64Array.from({ length: WIN }, (_, i) => Math.sin((2 * Math.PI * i) / WIN));
  return { banks, win, cos, sin };
})();

/** 400-point power spectrum: 16 interleaved 25-point sums, then combined. */
function power400(f: Float64Array, out: Float64Array) {
  const { cos, sin } = whisper, R = 16, M = 25, sr = new Float64Array(R * M), si = new Float64Array(R * M);
  for (let r = 0; r < R; r++) for (let k = 0; k < M; k++) {
    let a = 0, b = 0;
    for (let m = 0; m < M; m++) { const p = (m * k * R) % WIN, v = f[m * R + r]!; a += v * cos[p]!; b -= v * sin[p]!; }
    sr[r * M + k] = a; si[r * M + k] = b;
  }
  for (let k = 0; k <= 200; k++) {
    let a = 0, b = 0;
    for (let r = 0; r < R; r++) { const p = (r * k) % WIN, c = cos[p]!, s = -sin[p]!, x = sr[r * M + (k % M)]!, y = si[r * M + (k % M)]!; a += x * c - y * s; b += x * s + y * c; }
    out[k] = a * a + b * b;
  }
}

/** Log-mel features laid out as 80 rows of T frames. */
export function whisperMel(x: Float32Array): { data: Float32Array; frames: number } {
  const frames = Math.floor(x.length / HOP) & ~1, data = new Float32Array(BINS * frames), f = new Float64Array(WIN), p = new Float64Array(201);
  let max = -Infinity;
  for (let t = 0; t < frames; t++) {
    for (let i = 0; i < WIN; i++) {
      let j = t * HOP - 200 + i;
      if (j < 0) j = -j;
      if (j >= x.length) j = Math.max(0, 2 * x.length - 2 - j);
      f[i] = x[j]! * whisper.win[i]!;
    }
    power400(f, p);
    for (let b = 0; b < BINS; b++) {
      let e = 0;
      for (const [k, w] of whisper.banks[b]!) e += w * p[k]!;
      const v = Math.log10(Math.max(e, 1e-10));
      data[b * frames + t] = v;
      if (v > max) max = v;
    }
  }
  for (let i = 0; i < data.length; i++) data[i] = (Math.max(data[i]!, max - 8) + 4) / 4;
  return { data, frames };
}
