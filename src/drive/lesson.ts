import { questions, isTravel, spoken, wordById, words, type PackId, type Question, type Word } from '../content';
import { course } from '../course';
import type { CardRow } from '../db/db';
import { shuffle } from '../session/queue';

/** One thing to say. Phrases are heard most reliably. Flashcards ask for a single word, which is marked a little less surely. */
export interface Drill {
  key: string;
  clip: string; // the start of its recordings' names
  card: boolean; // a flashcard: the English word, then the word itself
  wordId: number;
  pack: PackId;
  say: string;
  en: string;
  word?: Word;
  hint: boolean; // say the word first. Without it, a right answer counts as recalling the word
}
export type Result = 'right' | 'heard' | 'missed'; // first time, after hearing it, or not at all
export interface Round { at: number; right: number; heard: number; missed: number; cards?: boolean }
export interface DriveLog { rounds: Round[]; practise: string[] }
export const emptyLog: DriveLog = { rounds: [], practise: [] };
export const ROUND = 10;

export function wordDrill(w: Word, hint: boolean): Drill {
  return { key: `w${w.id}`, clip: `w${w.id}`, card: false, wordId: w.id, pack: w.pack, say: w.sentence.zh, en: w.sentence.en, word: w, hint };
}
/** Longer Mandarin words the recogniser mishears on their own, found by playing it every recording. */
const UNSURE = new Set([1001, 2016, 4015, 4025, 5013, 5044, 6001, 6044, 10358, 10374, 10431, 10448, 10528, 10555, 10645, 10662, 10679, 10684]);
/** One syllable alone gives the recogniser too little to go on, so those words are asked for inside their phrase. */
const aloneIsClear = (w: Word) => course.id !== 'zh' || (w.syllables.length > 1 && !UNSURE.has(w.id));
export function cardDrill(w: Word): Drill {
  if (!aloneIsClear(w)) return { ...wordDrill(w, false), key: `f${w.id}` };
  return { key: `f${w.id}`, clip: `w${w.id}`, card: true, wordId: w.id, pack: w.pack, say: spoken(w), en: w.meaning, word: w, hint: false };
}
export function askDrill(q: Question, fill: number): Drill {
  const f = q.fills[fill]!;
  return { key: `q${q.id}-${fill}`, clip: `q${q.id}-${fill}`, card: false, wordId: f.wordId, pack: q.pack, say: q.patternZh.replaceAll('{w}', f.text ?? wordById.get(f.wordId)!.simplified), en: q.situation.replace('{e}', f.en), hint: false };
}
export function drillFor(key: string): Drill | undefined {
  if (key[0] !== 'q') { const w = wordById.get(Number(key.slice(1))); return w && (key[0] === 'f' ? cardDrill(w) : wordDrill(w, true)); }
  const [id, fill] = key.slice(1).split('-').map(Number);
  const q = questions.find((x) => x.id === id);
  return q?.fills[fill!] && askDrill(q, fill!);
}

/**
 * The next ten phrases: ones missed on earlier drives, then words due for review, words being learnt,
 * and new travel words. Two of the ten are "how do you ask" questions, except in flashcards.
 */
export function nextRound(o: { cards: CardRow[]; now: number; log: DriveLog; seen: Set<string>; pack?: PackId; cardsOnly?: boolean; rand?: () => number }): Drill[] {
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
  const make = (w: Word, hint: boolean) => (o.cardsOnly ? cardDrill(w) : wordDrill(w, hint));
  for (const k of o.log.practise) if ((k[0] === 'f') === !!o.cardsOnly) add(drillFor(k), 3);
  const asks = shuffle(questions.filter((q) => !o.cardsOnly && mine(q.pack)).flatMap((q) => q.fills.map((f, i) => ({ q, i, known: started.has(f.wordId) }))), rand).sort((a, b) => Number(b.known) - Number(a.known));
  const two = out.length + 2;
  for (const a of asks) if (!recall.has(a.q.fills[a.i]!.wordId)) add(askDrill(a.q, a.i), two); // a word due for recall gets its own phrase
  for (const w of byTravel(due)) add(make(w, !recall.has(w.id)), ROUND);
  for (const w of byTravel(shuffle([...started], rand))) add(make(w, true), ROUND);
  for (const w of words) if (!started.has(w.id)) add(make(w, true), ROUND);
  for (const a of asks) add(askDrill(a.q, a.i), ROUND);
  return shuffle(out, rand);
}

/** Phrases to try again: missed ones join the front, and ones said right first time leave. */
export function practiseAfter(old: string[], done: { key: string; result: Result }[]): string[] {
  const settled = new Set(done.map((d) => d.key));
  return [...new Set([...done.filter((d) => d.result !== 'right').map((d) => d.key), ...old.filter((k) => !settled.has(k))])].slice(0, 60);
}

/** Share said right first time over the latest drives, compared with the ones before. */
export function trend(all: Round[], cards = false) {
  const rounds = all.filter((r) => !!r.cards === cards);
  const share = (r: Round[]) => { const n = r.reduce((s, x) => s + x.right + x.heard + x.missed, 0); return n ? Math.round((100 * r.reduce((s, x) => s + x.right, 0)) / n) : null; };
  return { recent: share(rounds.slice(-5)), before: share(rounds.slice(-10, -5)) };
}
