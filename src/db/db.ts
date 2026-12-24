import { Dexie, type Table } from 'dexie';
import { Rating, type Grade } from 'ts-fsrs';
import { answer, newCard, parseCard } from '../schedule/schedule';
import { isTravel, wordById, words } from '../content';
import { course } from '../course';
import { dayKey } from '../progress/days';
import type { DriveLog } from '../drive/lesson';
import type { Strictness } from '../drive/recogniser';

export type Skill = 'listen' | 'read' | 'recall';
export interface CardRow {
  wordId: number;
  skill: Skill;
  due: number; // ms since 1970, UTC
  stability: number; // copied out for the progress view
  settled: boolean;
  addedOn: string; // local day the word was introduced
  known: boolean; // marked as already known in the placement check
  json: string; // the full ts-fsrs card
}
export interface ReviewRow {
  id: string; // unique, so a double tap cannot count twice
  wordId: number;
  skill: Skill;
  rating: Grade;
  reviewedAt: number;
}
export interface Settings {
  welcomed: boolean;
  goal: number;
  tripDate: string | null; // YYYY-MM-DD
  tripSetOn: string | null;
  sound: boolean;
  speed: number;
  lastBackup: number | null;
  drive: DriveLog | null; // results from Drive mode
  strictness: Strictness; // how closely Drive mode marks
}
export const defaults: Settings = {
  welcomed: false, goal: 10, tripDate: null, tripSetOn: null, sound: true, speed: 0.9, lastBackup: null, drive: null, strictness: 'normal',
};

class AppDb extends Dexie {
  cards!: Table<CardRow, [number, Skill]>;
  reviews!: Table<ReviewRow, string>;
  days!: Table<{ day: string; sessions: number }, string>;
  settings!: Table<{ key: string; value: unknown }, string>;
  constructor() {
    super(course.database); // one per language, and unique: every app on the same github.io address shares storage
    this.version(1).stores({ cards: '[wordId+skill], due', reviews: 'id, reviewedAt', days: 'day', settings: 'key' });
  }
}
export const db = new AppDb();

const HOUR = 3_600_000;

export async function loadSettings(): Promise<Settings> {
  const rows = await db.settings.toArray();
  return { ...defaults, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}
export const saveSettings = (s: Partial<Settings>) =>
  db.settings.bulkPut(Object.entries(s).map(([key, value]) => ({ key, value })));

/** Saves one answer. Returns the updated card, or undefined if this answer was already saved. */
export function saveAnswer(id: string, wordId: number, skill: Skill, rating: Grade, now: Date) {
  return db.transaction('rw', db.cards, db.reviews, async () => {
    if (await db.reviews.get(id)) return undefined;
    const old = await db.cards.get([wordId, skill]);
    const next = answer(old ? parseCard(old.json) : newCard(now), rating, now);
    const row: CardRow = { wordId, skill, addedOn: old?.addedOn ?? dayKey(now), known: (old?.known ?? false) && rating !== Rating.Again, ...next };
    await db.reviews.add({ id, wordId, skill, rating, reviewedAt: now.getTime() });
    await db.cards.put(row);
    if (skill !== 'recall') await unlockRecall(wordId, now);
    return row;
  });
}

/** Producing a word starts once it is recognised by ear and by eye. */
async function unlockRecall(wordId: number, now: Date) {
  const [l, r, c] = await db.cards.bulkGet([[wordId, 'listen'], [wordId, 'read'], [wordId, 'recall']]);
  if (c || !l?.settled || !r?.settled) return;
  const blank = newCard(now);
  await db.cards.add({
    wordId, skill: 'recall', due: now.getTime() + 8 * HOUR, stability: 0, settled: false,
    addedOn: l.addedOn, known: l.known, json: JSON.stringify(blank),
  });
}

/** Introduces a word: it now counts as started, and both recognition cards are ready. */
export function introduce(wordId: number, now: Date) {
  return db.transaction('rw', db.cards, async () => {
    for (const skill of ['listen', 'read'] as const) {
      if (await db.cards.get([wordId, skill])) continue;
      await db.cards.add({
        wordId, skill, due: now.getTime(), stability: 0, settled: false,
        addedOn: dayKey(now), known: false, json: JSON.stringify(newCard(now)),
      });
    }
  });
}

const place = new Map(words.map((w, i) => [w.id, i]));

/**
 * Placement check: skip teaching and come back later to confirm.
 * Travel words get speaking practice over the next two weeks. Everyday words wait until `coreFrom` days
 * from now and are spread thinly, so marking hundreds as known never buries the travel words.
 */
export function markKnown(ids: number[], now: Date, coreFrom = 21) {
  const day = 24 * HOUR, t = now.getTime();
  return db.transaction('rw', db.cards, async () => {
    for (const wordId of ids) {
      if (await db.cards.get([wordId, 'read'])) continue;
      const i = place.get(wordId)!;
      const base = { wordId, addedOn: dayKey(now), known: true };
      const easy = answer(newCard(now), Rating.Easy, now);
      if (isTravel(wordById.get(wordId)!)) {
        await db.cards.bulkAdd([
          { ...base, skill: 'listen', ...easy },
          { ...base, skill: 'read', ...easy },
          { ...base, skill: 'recall', due: t + (1 + (i % 14)) * day, stability: 0, settled: false, json: JSON.stringify(newCard(now)) },
        ]);
      } else {
        const due = t + (coreFrom + (i % 70)) * day;
        await db.cards.bulkAdd([{ ...base, skill: 'listen', ...easy, due }, { ...base, skill: 'read', ...easy, due: due + day }]);
      }
    }
  });
}

export async function finishDay(now: Date) {
  const day = dayKey(now);
  await db.transaction('rw', db.days, async () => {
    const d = await db.days.get(day);
    await db.days.put({ day, sessions: (d?.sessions ?? 0) + 1 });
  });
}

export async function exportBackup() {
  const [cards, reviews, days, settings] = await Promise.all([
    db.cards.toArray(), db.reviews.toArray(), db.days.toArray(), db.settings.toArray(),
  ]);
  return JSON.stringify({ app: 'mandarin-1000', course: course.id, version: 1, savedAt: new Date().toISOString(), cards, reviews, days, settings });
}

/** Checks the whole file before touching anything, then replaces all progress in one step. */
export async function importBackup(text: string) {
  let b: any;
  try { b = JSON.parse(text); } catch { throw new Error('That file is not a Thousand backup.'); }
  if (b?.app !== 'mandarin-1000' || b.version !== 1 || ![b.cards, b.reviews, b.days, b.settings].every(Array.isArray))
    throw new Error('That file is not a Thousand backup.');
  const from = b.course === 'it' ? 'it' : 'zh'; // backups made before Italian was added have no language
  if (from !== course.id) throw new Error(`That's ${from === 'it' ? 'an Italian' : 'a Mandarin'} backup. Switch to ${from === 'it' ? 'Italian' : 'Mandarin'} first, then restore it.`);
  try {
    for (const c of b.cards) {
      if (typeof c.wordId !== 'number' || typeof c.due !== 'number' || !['listen', 'read', 'recall'].includes(c.skill)) throw 0;
      if (isNaN(parseCard(c.json).due.getTime())) throw 0;
    }
  } catch { throw new Error('That backup is damaged, so nothing was changed.'); }
  await db.transaction('rw', db.cards, db.reviews, db.days, db.settings, async () => {
    await Promise.all([db.cards.clear(), db.reviews.clear(), db.days.clear(), db.settings.clear()]);
    await db.cards.bulkAdd(b.cards);
    await db.reviews.bulkAdd(b.reviews);
    await db.days.bulkAdd(b.days);
    await db.settings.bulkAdd(b.settings);
  });
  return new Set(b.cards.map((c: CardRow) => c.wordId).filter((i: number) => wordById.has(i))).size;
}
