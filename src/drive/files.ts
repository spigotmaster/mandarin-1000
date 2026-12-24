import wasmUrl from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import manifest from './manifest.json';
import { course } from '../course';

/** Drive mode's voices and listening files are big, so they are only saved when asked for, and kept for offline use. */
const CACHE = 'thousand-drive'; // shared by both languages. Unique on this github.io address
const mine = manifest[course.id];
const base = `${import.meta.env.BASE_URL}drive/${course.id}/`;
const url = (f: { name: string; hash: string }) => `${base}${f.name}?v=${f.hash}`;
const urls = [...mine.map(url), wasmUrl];
export const totalMB = Math.round((mine.reduce((n, f) => n + f.size, 0) + 12e6) / 1e6);

const sizeOf = (u: string) => mine.find((f) => url(f) === u)?.size ?? 12e6;
/** How much is still to download, in MB. An update usually only changes a file or two. */
export async function missingMB(): Promise<number> {
  try {
    if (!(await caches.has(CACHE))) return totalMB;
    const c = await caches.open(CACHE), have = await Promise.all(urls.map((u) => c.match(u)));
    const bytes = urls.reduce((n, u, i) => n + (have[i] ? 0 : sizeOf(u)), 0);
    return bytes ? Math.max(1, Math.round(bytes / 1e6)) : 0;
  } catch { return totalMB; }
}

/** Downloads whatever is missing, so an interrupted download carries on where it stopped. */
export async function save(onProgress: (share: number) => void, signal: AbortSignal) {
  const c = await caches.open(CACHE), all = totalMB * 1e6;
  let got = 0;
  for (const u of urls) {
    const size = sizeOf(u);
    if (await c.match(u)) { got += size; onProgress(got / all); continue; }
    const r = await fetch(u, { signal });
    if (!r.ok || !r.body) throw new Error('download');
    const parts: BlobPart[] = [], reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value as BlobPart); got += value.length; onProgress(Math.min(1, got / all));
    }
    await c.put(u, new Response(new Blob(parts), { headers: { 'content-type': u.endsWith('.json') ? 'application/json' : u.includes('.wasm') ? 'application/wasm' : 'application/octet-stream' } }));
  }
  // Clear out recordings from older versions of the app.
  for (const k of await c.keys()) if (k.url.includes(`/drive/${course.id}/`) && !urls.some((u) => k.url.endsWith(u))) await c.delete(k);
}
export async function remove() {
  const c = await caches.open(CACHE);
  for (const u of mine.map(url)) await c.delete(u);
}

async function open(name: string): Promise<Response> {
  const u = name === 'wasm' ? wasmUrl : url(mine.find((f) => f.name === name)!);
  const r = await (await caches.open(CACHE)).match(u);
  if (!r) throw new Error(`missing ${name}`);
  return r;
}

export async function listeningFiles() {
  const info = await (await open('listen.json')).json();
  const parts: ArrayBuffer[] = [];
  for (const p of info.parts) parts.push(await (await open(p)).arrayBuffer());
  return { info, parts, wasm: await (await open('wasm')).arrayBuffer() };
}

/** Recordings are bundled by pack: a small index, then the sounds one after another. */
const bundles = new Map<string, Promise<{ index: Record<string, [number, number]>; blob: Blob; start: number }>>();
export function clip(bundle: string, name: string): Promise<ArrayBuffer> {
  let b = bundles.get(bundle);
  if (!b) {
    b = open(`${bundle}.bin`).then(async (r) => {
      const blob = await r.blob(), n = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0, true);
      return { index: JSON.parse(await blob.slice(4, 4 + n).text()), blob, start: 4 + n };
    });
    bundles.set(bundle, b);
  }
  return b.then(({ index, blob, start }) => {
    const at = index[name];
    if (!at) throw new Error(`no recording ${name}`);
    return blob.slice(start + at[0], start + at[0] + at[1]).arrayBuffer();
  });
}
