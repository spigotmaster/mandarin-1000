/** Compares what was said with the phrase we expect. */
export interface Graph { edges: [from: number, to: number, token: number][]; nodes: number; end: number; length: number }

/** Every way of saying the phrase: each syllable can be any character that sounds the same. */
export function phraseGraph(syllables: string[], spellings: Record<string, number[][]>): Graph {
  const edges: Graph['edges'] = [];
  let at = 0, nodes = 1;
  for (const s of syllables) {
    const end = nodes++;
    for (const tokens of spellings[s] ?? []) {
      let from = at;
      tokens.forEach((t, i) => { const to = i === tokens.length - 1 ? end : nodes++; edges.push([from, to, t]); from = to; });
    }
    at = end;
  }
  return { edges, nodes, end: at, length: syllables.length };
}

/**
 * How well the best stretch of the recording matches the phrase. 0 is a perfect match and lower is worse.
 * `rows` holds one row of log probabilities per time step. Anything said before or after the phrase is free.
 */
export function spot(rows: Float32Array, size: number, g: Graph, blank = 0): number {
  const T = rows.length / size, E = g.edges.length, LOW = -1e9;
  if (!E) return LOW;
  let e = new Float64Array(E).fill(LOW), next = new Float64Array(E);
  const node = new Float64Array(g.nodes).fill(LOW), arrive = new Float64Array(g.nodes);
  const into: number[][] = Array.from({ length: g.nodes }, () => []);
  g.edges.forEach(([, to], i) => into[to]!.push(i));
  let best = LOW;
  for (let t = 0; t < T; t++) {
    const row = rows.subarray(t * size, (t + 1) * size);
    let top = -Infinity;
    for (const v of row) if (v > top) top = v;
    const d = (k: number) => Math.max(row[k]! - top, -12);
    node[0] = 0;
    // The two best tokens arriving at each node, so a repeated token can take the runner-up.
    const first = new Int32Array(g.nodes).fill(-1), second = new Int32Array(g.nodes).fill(-1);
    for (let n = 0; n < g.nodes; n++) for (const i of into[n]!) {
      const a = first[n]!;
      if (a < 0 || e[i]! > e[a]!) { if (a >= 0 && g.edges[a]![2] !== g.edges[i]![2]) second[n] = a; first[n] = i; }
      else if (g.edges[i]![2] !== g.edges[a]![2] && (second[n]! < 0 || e[i]! > e[second[n]!]!)) second[n] = i;
    }
    arrive.fill(LOW);
    for (let i = 0; i < E; i++) {
      const [from, to, k] = g.edges[i]!;
      const a = first[from]!, p = a < 0 ? -1 : g.edges[a]![2] !== k ? a : second[from]!;
      next[i] = Math.max(e[i]!, node[from]!, p < 0 ? LOW : e[p]!) + d(k);
      if (e[i]! > arrive[to]!) arrive[to] = e[i]!;
      if (to === g.end && next[i]! > best) best = next[i]!;
    }
    for (let n = 0; n < g.nodes; n++) node[n] = Math.max(node[n]!, arrive[n]!) + d(blank);
    [e, next] = [next, e];
  }
  return best / g.length;
}

export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');

/** 1 when the phrase appears in what was heard letter for letter, 0 when nothing matches. Extra words around it are cheap. */
export function likeness(want: string, heard: string): number {
  const a = plain(want), b = plain(heard);
  if (!a || !b) return 0;
  let row = new Array<number>(b.length + 1).fill(0); // free start
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - Math.min(...row) / a.length; // free end
}
