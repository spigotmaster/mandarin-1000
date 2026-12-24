import { default_w, State, type Card } from 'ts-fsrs';
import { newCard } from '../schedule/schedule';
import { dayKey } from '../progress/days';
import { db, saveSettings, type CardRow, type ReviewRow, type Skill } from './db';

/** Reads backups from Parole, the earlier Italian flashcard app (github.com/spigotmaster/ItalianLearn). */
interface OldCard { s: 'n' | 'l' | 'r' | 'x'; e: number; i: number; d: number; r: number; l: number; t?: number }
interface OldBackup {
  schema_version: number;
  cards: Record<string, OldCard>;
  log: { id: string; k: string; r: number; t: number; d: number }[];
  settings: { n?: number };
}
const DAY = 86_400_000;

export function looksLikeParole(text: string): boolean {
  try { const o = JSON.parse(text); return !!o && typeof o.schema_version === 'number' && typeof o.checksum === 'string' && 'cards' in o; } catch { return false; }
}

export async function readParole(text: string): Promise<OldBackup> {
  const { checksum, ...rest } = JSON.parse(text);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rest)));
  const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex !== checksum) throw new Error('That Parole backup is damaged or was edited, so nothing was changed.');
  if (rest.schema_version !== 1) throw new Error("That Parole backup is a newer kind this app can't read. Nothing was changed.");
  if (!rest.cards || typeof rest.cards !== 'object' || !Array.isArray(rest.log)) throw new Error('That Parole backup is missing data, so nothing was changed.');
  return rest;
}

/** Parole counts days from 1970 in local time, and its day starts at 4 am. */
const dayStart = (n: number) => { const d = new Date(n * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 4); };

/** Keeps the old due date. Memory strength follows the method FSRS uses for Anki's SM-2: the interval is the stability at 90% recall. */
function convert(o: OldCard, now: Date): Card | null {
  if (o.s === 'n') return null;
  if (o.s === 'l') return newCard(now);
  const stability = Math.max(0.5, o.i);
  const w = default_w;
  const difficulty = 11 - (o.e - 1) / (Math.exp(w[8]!) * stability ** -w[9]! * (Math.exp(0.1 * w[10]!) - 1));
  return {
    ...newCard(now), state: State.Review, stability, difficulty: Math.min(10, Math.max(1, difficulty)), reps: o.r, lapses: o.l, scheduled_days: o.i,
    due: o.s === 'x' ? now : dayStart(o.d), last_review: new Date(o.t ?? now.getTime() - o.i * DAY),
  };
}

export interface Converted { cards: CardRow[]; reviews: ReviewRow[]; days: string[]; words: number; missing: number; goal?: number }

/** Italian to English becomes "reading", English to Italian becomes "saying". Hearing alone wasn't tested before, so it starts fresh over a week. */
export function convertParole(b: OldBackup, map: Record<string, number>, now: Date): Converted {
  const split = (k: string) => ({ id: map[k.slice(0, k.lastIndexOf('.'))], skill: (k.endsWith('.1') ? 'recall' : 'read') as Skill });
  const first = new Map<number, number>();
  const reviews: ReviewRow[] = [];
  for (const x of b.log) {
    const { id, skill } = split(x.k);
    if (id === undefined) continue;
    first.set(id, Math.min(first.get(id) ?? Infinity, x.t));
    reviews.push({ id: x.id, wordId: id, skill, rating: x.r as ReviewRow['rating'], reviewedAt: x.t });
  }
  const best = new Map<string, CardRow>();
  const missing = new Set<string>();
  for (const [k, o] of Object.entries(b.cards)) {
    const { id, skill } = split(k);
    if (id === undefined) { missing.add(k.slice(0, k.lastIndexOf('.'))); continue; }
    const card = convert(o, now);
    if (!card || Number.isNaN(card.due.getTime()) || !Number.isFinite(card.stability)) continue;
    const row: CardRow = {
      wordId: id, skill, due: card.due.getTime(), stability: card.stability, settled: card.state === State.Review,
      addedOn: dayKey(new Date(first.get(id) ?? o.t ?? now)), known: false, json: JSON.stringify(card),
    };
    const old = best.get(`${id}.${skill}`); // a few old cards share a spelling; keep the stronger
    if (!old || row.stability > old.stability) best.set(`${id}.${skill}`, row);
  }
  const ids = [...new Set([...best.values()].map((c) => c.wordId))];
  ids.forEach((id, i) => {
    for (const skill of ['listen', 'read'] as const) {
      if (best.has(`${id}.${skill}`)) continue;
      const due = now.getTime() + (skill === 'listen' ? (i % 7) * DAY : 0);
      const other = best.get(`${id}.read`) ?? best.get(`${id}.recall`)!;
      best.set(`${id}.${skill}`, { wordId: id, skill, due, stability: 0, settled: false, addedOn: other.addedOn, known: false, json: JSON.stringify({ ...newCard(now), due: new Date(due) }) });
    }
  });
  const days = [...new Set(b.log.map((x) => dayKey(dayStart(x.d))))];
  return { cards: [...best.values()], reviews, days, words: ids.length, missing: missing.size, goal: [5, 10, 15, 20].find((n) => n === b.settings?.n) };
}

/** Adds the old progress. Words already started here are left alone, so importing twice changes nothing. */
export async function importParole(text: string, now = new Date()) {
  const b = await readParole(text);
  const map = (await import('../content/it/parole.json')).default as Record<string, number>;
  const c = convertParole(b, map, now);
  let added = 0;
  await db.transaction('rw', db.cards, db.reviews, db.days, async () => {
    const have = new Set((await db.cards.toArray()).map((x) => x.wordId));
    const fresh = c.cards.filter((x) => !have.has(x.wordId));
    const ids = new Set(fresh.map((x) => x.wordId));
    await db.cards.bulkAdd(fresh);
    await db.reviews.bulkPut(c.reviews.filter((r) => ids.has(r.wordId)));
    for (const day of c.days) if (ids.size && !(await db.days.get(day))) await db.days.add({ day, sessions: 1 });
    added = ids.size;
  });
  if (added && c.goal && !(await db.settings.get('goal'))) await saveSettings({ goal: c.goal });
  return { added, already: c.words - added, missing: c.missing };
}
export const importedMessage = (r: { added: number; already: number; missing: number }) =>
  [r.added ? `Added ${r.added} words from Parole, with your old review dates.` : 'Nothing new to add.', r.already && `${r.already} were already here, so they kept their progress.`, r.missing && `${r.missing} aren't in this app's word list.`].filter(Boolean).join(' ');
