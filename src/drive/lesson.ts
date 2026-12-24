import { questions, isTravel, wordById, words, type PackId, type Question, type Word } from '../content';
import type { CardRow } from '../db/db';
import { shuffle } from '../session/queue';

/** One thing to say. Whole phrases only: a recogniser hears those far more reliably than single words. */
export interface Drill {
  key: string; // also the name of its recordings
  wordId: number;
  pack: PackId;
  say: string;
  en: string;
  word?: Word;
  hint: boolean; // say the word first. Without it, a right answer counts as recalling the word
}
export type Result = 'right' | 'heard' | 'missed'; // first time, after hearing it, or not at all
export interface Round { at: number; right: number; heard: number; missed: number }
export interface DriveLog { rounds: Round[]; practise: string[] }
export const emptyLog: DriveLog = { rounds: [], practise: [] };
export const ROUND = 10;

export function wordDrill(w: Word, hint: boolean): Drill {
  return { key: `w${w.id}`, wordId: w.id, pack: w.pack, say: w.sentence.zh, en: w.sentence.en, word: w, hint };
}
export function askDrill(q: Question, fill: number): Drill {
  const f = q.fills[fill]!;
  return { key: `q${q.id}-${fill}`, wordId: f.wordId, pack: q.pack, say: q.patternZh.replaceAll('{w}', f.text ?? wordById.get(f.wordId)!.simplified), en: q.situation.replace('{e}', f.en), hint: false };
}
export function drillFor(key: string): Drill | undefined {
  if (key[0] === 'w') { const w = wordById.get(Number(key.slice(1))); return w && wordDrill(w, true); }
  const [id, fill] = key.slice(1).split('-').map(Number);
  const q = questions.find((x) => x.id === id);
  return q?.fills[fill!] && askDrill(q, fill!);
}

/**
 * The next ten phrases: ones missed on earlier drives, then words due for review, words being learnt,
 * and new travel words. Two of the ten are "how do you ask" questions.
 */
export function nextRound(o: { cards: CardRow[]; now: number; log: DriveLog; seen: Set<string>; pack?: PackId; rand?: () => number }): Drill[] {
  const rand = o.rand ?? Math.random, mine = (p: PackId) => !o.pack || p === o.pack;
  const started = new Set(o.cards.map((c) => c.wordId));
  const recall = new Set(o.cards.filter((c) => c.skill === 'recall' && c.due <= o.now).map((c) => c.wordId));
  const due = o.cards.filter((c) => c.due <= o.now).sort((a, b) => a.due - b.due).map((c) => c.wordId);
  const out: Drill[] = [], used = new Set(o.seen);
  const usedWords = new Set<number>();
  const add = (d: Drill | undefined, limit: number) => {
    if (!d || out.length >= limit || used.has(d.key) || usedWords.has(d.wordId) || !mine(d.pack)) return;
    used.add(d.key); usedWords.add(d.wordId); out.push(d);
  };
  const byTravel = (ids: number[]) => { const ws = [...new Set(ids)].map((id) => wordById.get(id)).filter((w): w is Word => !!w); return [...ws.filter(isTravel), ...ws.filter((w) => !isTravel(w))]; };
  for (const k of o.log.practise) add(drillFor(k), 3);
  const asks = shuffle(questions.filter((q) => mine(q.pack)).flatMap((q) => q.fills.map((f, i) => ({ q, i, known: started.has(f.wordId) }))), rand).sort((a, b) => Number(b.known) - Number(a.known));
  const two = out.length + 2;
  for (const a of asks) if (!recall.has(a.q.fills[a.i]!.wordId)) add(askDrill(a.q, a.i), two); // a word due for recall gets its own phrase
  for (const w of byTravel(due)) add(wordDrill(w, !recall.has(w.id)), ROUND);
  for (const w of byTravel(shuffle([...started], rand))) add(wordDrill(w, true), ROUND);
  for (const w of words) if (!started.has(w.id)) add(wordDrill(w, true), ROUND);
  for (const a of asks) add(askDrill(a.q, a.i), ROUND);
  return shuffle(out, rand);
}

/** Phrases to try again: missed ones join the front, and ones said right first time leave. */
export function practiseAfter(old: string[], done: { key: string; result: Result }[]): string[] {
  const settled = new Set(done.map((d) => d.key));
  return [...new Set([...done.filter((d) => d.result !== 'right').map((d) => d.key), ...old.filter((k) => !settled.has(k))])].slice(0, 60);
}

/** Share said right first time over the latest drives, compared with the ones before. */
export function trend(rounds: Round[]) {
  const share = (r: Round[]) => { const n = r.reduce((s, x) => s + x.right + x.heard + x.missed, 0); return n ? Math.round((100 * r.reduce((s, x) => s + x.right, 0)) / n) : null; };
  return { recent: share(rounds.slice(-5)), before: share(rounds.slice(-10, -5)) };
}
