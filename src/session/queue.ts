import type { CardRow, Skill } from '../db/db';
import { isTravel, questions, similar, toneParts, wordById, words, type PackId, type Question, type Word } from '../content';

export type Item =
  | { kind: 'intro'; word: Word }
  | { kind: 'card'; word: Word; skill: Skill; form: Form; tries: number }
  | { kind: 'ask'; question: Question; fill: number };
/** The same skill is asked in different ways as a word becomes familiar. */
export type Form = 'meaning' | 'tone' | 'article' | 'gap' | 'type';
const SINGULAR = ["il", "lo", "la", "l'"];

export const MAX_REVIEWS = 25;
const NEW_PER_SESSION = 5;
const PAUSE_NEW_AT = 100;

type Rand = () => number;
export function shuffle<T>(a: T[], rand: Rand = Math.random): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
}

export function pickForm(skill: Skill, settled: boolean, word: Word, canHear: boolean, rand: Rand = Math.random): { skill: Skill; form: Form } {
  if (skill === 'recall') return { skill, form: 'type' };
  const variant = settled && rand() < 0.4;
  if (skill === 'listen') return { skill, form: variant && canHear && toneParts(word)?.some((t) => t.tone !== 5) ? 'tone' : 'meaning' };
  if (variant && word.article && SINGULAR.includes(word.article) && rand() < 0.5) return { skill, form: 'article' };
  return { skill, form: variant ? 'gap' : 'meaning' };
}

export interface Plan { reviews: CardRow[]; fresh: Word[]; waiting: number }

export function plan(o: { cards: CardRow[]; now: Date; today: string; perDay: number; pack?: PackId; extra?: boolean }): Plan {
  const due = o.cards
    .filter((c) => c.due <= o.now.getTime() && wordById.has(c.wordId) && (!o.pack || wordById.get(c.wordId)!.pack === o.pack))
    // Travel words come first, so a trip is never held up by everyday words.
    .sort((a, b) => Number(isTravel(wordById.get(b.wordId)!)) - Number(isTravel(wordById.get(a.wordId)!)) || a.due - b.due);
  const started = new Set(o.cards.map((c) => c.wordId));
  const today = new Set(o.cards.filter((c) => c.addedOn === o.today && !c.known).map((c) => c.wordId)).size;
  const room = due.length > PAUSE_NEW_AT ? 0 : o.extra ? NEW_PER_SESSION : Math.max(0, Math.min(NEW_PER_SESSION, o.perDay - today));
  const unseen = words.filter((w) => !started.has(w.id) && (!o.pack || w.pack === o.pack));
  return { reviews: due.slice(0, MAX_REVIEWS), fresh: unseen.slice(0, room), waiting: due.length };
}

/** Reviews first, new words mixed in, and never the same word twice in a row. */
export function buildQueue(p: Plan, started: Set<number>, canHear: boolean, pack?: PackId, rand: Rand = Math.random): Item[] {
  const card = (word: Word, skill: Skill, settled: boolean): Item => ({ kind: 'card', word, tries: 0, ...pickForm(skill, settled, word, canHear, rand) });
  const reviews = shuffle(p.reviews, rand).map((c) => card(wordById.get(c.wordId)!, c.skill, c.settled));
  const fresh: Item[] = [];
  for (let i = 0; i < p.fresh.length; i += 3) {
    const group = p.fresh.slice(i, i + 3);
    fresh.push(...group.map((word): Item => ({ kind: 'intro', word })));
    fresh.push(...group.map((w) => card(w, 'read', false)), ...group.map((w) => card(w, 'listen', false)));
  }
  const lead = Math.min(3, reviews.length);
  const q = [...reviews.slice(0, lead)];
  const rest = reviews.slice(lead);
  while (fresh.length || rest.length) {
    if (fresh.length) q.push(...fresh.splice(0, 2));
    if (rest.length) q.push(rest.shift()!);
  }
  const known = new Set([...started, ...p.fresh.map((w) => w.id)]);
  const ask = askItems(known, pack?.startsWith('core') ? undefined : pack, rand)[0];
  if (ask && q.length) q.push(ask);
  return spread(q);
}

export function askItems(known: Set<number>, pack?: PackId, rand: Rand = Math.random): Item[] {
  return shuffle(questions, rand).flatMap((question): Item[] => {
    if (pack && question.pack !== pack) return [];
    const ok = question.fills.map((_, i) => i).filter((i) => known.has(question.fills[i]!.wordId));
    return ok.length ? [{ kind: 'ask', question, fill: ok[Math.floor(rand() * ok.length)]! }] : [];
  });
}

export const itemWord = (i: Item) => (i.kind === 'ask' ? i.question.fills[i.fill]!.wordId : i.word.id);

function spread(q: Item[]): Item[] {
  const out = [...q];
  for (let i = 1; i < out.length; i++) {
    if (itemWord(out[i]!) !== itemWord(out[i - 1]!) || out[i]!.kind === 'intro') continue;
    const j = out.findIndex((x, k) => k > i && x.kind !== 'intro' && itemWord(x) !== itemWord(out[i]!) && itemWord(x) !== itemWord(out[i - 1]!)
      && !out.slice(i, k).some((y) => y.kind === 'intro' && y.word.id === itemWord(x)));
    if (j > 0) [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Puts a card back a few places later, away from other cards for the same word. */
export function requeue(rest: Item[], item: Item, gap: number): Item[] {
  const w = itemWord(item);
  let at = Math.min(gap, rest.length);
  while (at < rest.length && ((rest[at] && itemWord(rest[at]!) === w) || (at > 0 && itemWord(rest[at - 1]!) === w))) at++;
  return [...rest.slice(0, at), item, ...rest.slice(at)];
}

export function choices(word: Word, by: (w: Word) => string, rand: Rand = Math.random): Word[] {
  const others = shuffle(words.filter((w) => w.id !== word.id && by(w) !== by(word) && !similar(w, word)), rand);
  const near = others.filter((w) => w.pack === word.pack);
  const sameLength = near.filter((w) => w.simplified.length === word.simplified.length);
  return shuffle([word, ...[...new Set([...sameLength.slice(0, 2), ...near])].slice(0, 3)], rand);
}

/** The right pronunciation plus three with one or two tones changed. */
export function toneChoices(word: Word, rand: Rand = Math.random): string[][] {
  const right = word.syllables;
  const can = right.map((s, i) => (s.endsWith('5') ? -1 : i)).filter((i) => i >= 0);
  const seen = new Map([[right.join(), right]]);
  for (let guard = 0; seen.size < 4 && guard < 200; guard++) {
    const next = [...right];
    for (const i of shuffle(can, rand).slice(0, rand() < 0.6 ? 1 : 2)) next[i] = next[i]!.slice(0, -1) + (1 + Math.floor(rand() * 4));
    seen.set(next.join(), next);
  }
  return shuffle([...seen.values()], rand);
}

/** Wrong answers for a gap come from another topic, so only one word can make sense. */
export function gapChoices(word: Word, rand: Rand = Math.random): Word[] {
  const pool = words.filter((w) => isTravel(w) && w.pack !== word.pack && !word.sentence.zh.includes(w.simplified) && !similar(w, word) && w.simplified.length > 1);
  return shuffle([word, ...shuffle(pool, rand).slice(0, 3)], rand);
}

export const articleChoices = (rand: Rand = Math.random) => shuffle(SINGULAR, rand);
