import { Dexie, type Table } from 'dexie';
import { Rating, type Grade } from 'ts-fsrs';
import { answer, newCard, parseCard } from '../schedule/schedule';
import { isTravel, wordById, words } from '../content';
import { course, courses, type CourseId } from '../course';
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
  strictness: Strictness; // how closely it marks what you say
}
export const defaults: Settings = {
  welcomed: false, goal: 10, tripDate: null, tripSetOn: null, sound: true, speed: 0.9, lastBackup: null, drive: null, strictness: 'normal',
};

class AppDb extends Dexie {
  cards!: Table<CardRow, [number, Skill]>;
  reviews!: Table<ReviewRow, string>;
  days!: Table<{ day: string; sessions: number }, string>;
  settings!: Table<{ key: string; value: unknown }, string>;
  constructor(name: string) {
    super(name); // one per language, and unique: every app on the same github.io address shares storage
    this.version(1).stores({ cards: '[wordId+skill], due', reviews: 'id, reviewedAt', days: 'day', settings: 'key' });
  }
}
export const db = new AppDb(course.database);

/** Runs something on a language's own database, open or not. */
async function withDb<T>(id: CourseId, use: (d: AppDb) => Promise<T>): Promise<T> {
  if (id === course.id) return use(db);
  const d = new AppDb(courses[id].database);
  try { return await use(d); } finally { d.close(); }
}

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

interface Saved { cards: CardRow[]; reviews: ReviewRow[]; days: { day: string; sessions: number }[]; settings: { key: string; value: unknown }[] }
const ids: CourseId[] = ['zh', 'it'];

/** One file with everything, in every language that has been started. */
export async function exportBackup() {
  const saved: Partial<Record<CourseId, Saved>> = {};
  for (const id of ids) {
    const s = await withDb(id, async (d) => ({ cards: await d.cards.toArray(), reviews: await d.reviews.toArray(), days: await d.days.toArray(), settings: await d.settings.toArray() }));
    if (id === course.id || s.cards.length || s.settings.length) saved[id] = s;
  }
  return JSON.stringify({ app: 'mandarin-1000', version: 2, savedAt: new Date().toISOString(), courses: saved });
}

/** Checks the whole file, so nothing is touched unless all of it is sound. */
function readBackup(text: string): [CourseId, Saved][] {
  const not = 'That file is not a Thousand backup.';
  let b: any;
  try { b = JSON.parse(text); } catch { throw new Error(not); }
  if (b?.app !== 'mandarin-1000') throw new Error(not);
  // Version 1 held one language, and none was named before Italian was added.
  const all: Record<string, any> = b.version === 1 ? { [b.course === 'it' ? 'it' : 'zh']: b } : b.version === 2 ? b.courses ?? {} : {};
  const found = ids.filter((id) => all[id]).map((id): [CourseId, Saved] => [id, all[id]]);
  if (!found.length || found.some(([, s]) => ![s.cards, s.reviews, s.days, s.settings].every(Array.isArray))) throw new Error(not);
  try {
    for (const [, s] of found) for (const c of s.cards) {
      if (typeof c.wordId !== 'number' || typeof c.due !== 'number' || !['listen', 'read', 'recall'].includes(c.skill)) throw 0;
      if (isNaN(parseCard(c.json).due.getTime())) throw 0;
    }
  } catch { throw new Error('That backup is damaged, so nothing was changed.'); }
  return found;
}
export const backupCourses = (text: string) => readBackup(text).map(([id]) => id);

/** Replaces all progress in each language the file holds. Other languages are left alone. */
export async function importBackup(text: string): Promise<{ course: CourseId; words: number }[]> {
  const found = readBackup(text);
  for (const [id, s] of found) await withDb(id, (d) => d.transaction('rw', d.cards, d.reviews, d.days, d.settings, async () => {
    await Promise.all([d.cards.clear(), d.reviews.clear(), d.days.clear(), d.settings.clear()]);
    await d.cards.bulkAdd(s.cards);
    await d.reviews.bulkAdd(s.reviews);
    await d.days.bulkAdd(s.days);
    await d.settings.bulkAdd(s.settings);
  }));
  return found.map(([id, s]) => ({ course: id, words: new Set(s.cards.map((c) => c.wordId)).size }));
}
