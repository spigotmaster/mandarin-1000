import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { loadContent } from './content/raw';

vi.stubGlobal('localStorage', { getItem: () => 'it', setItem: () => {} });
await loadContent('it');
const { blanked, cities, allPacks, checkTyped, questions, searchWords, similar, spoken, wordById, words, wordsIn } = await import('./content');
const { db, exportBackup, importBackup, introduce, saveAnswer } = await import('./db/db');
const { convertParole, importParole, looksLikeParole } = await import('./db/parole');
const { choices, gapChoices, pickForm } = await import('./session/queue');
const { parseCard } = await import('./schedule/schedule');
const map = (await import('./content/it/parole.json')).default as Record<string, number>;

const find = (t: string) => words.find((w) => w.simplified === t)!;
const DAY = 86_400_000;
const now = new Date(2026, 11, 24, 12);
const dayNo = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
const guid = (t: string) => Object.keys(map).find((g) => map[g] === find(t).id)!;

async function parole(cards: Record<string, object>, log: object[] = []) {
  const o = { schema_version: 1, app_version: '1.0.0', exported_at: now.toISOString(), cards, log, settings: { n: 15 } };
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(o)));
  return JSON.stringify({ ...o, checksum: [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('') });
}
const last = now.getTime() - 25 * DAY;
const card = (i: number, due: number, extra = {}) => ({ s: 'r', p: 0, e: 2.5, i, d: due, r: 4, l: 0, z: 0, t: last, ...extra });

beforeEach(async () => { await Promise.all([db.cards.clear(), db.reviews.clear(), db.days.clear(), db.settings.clear()]); });

it('has 1,000 words, six cities and usable questions', () => {
  expect(words).toHaveLength(1000);
  expect(db.name).toBe('mandarin-1000-it');
  expect(cities.map((c) => c.city)).toEqual(['Milan', 'Venice', 'Bologna', 'Florence', 'Rome', 'Naples']);
  for (const p of allPacks) expect(wordsIn(p.pack)).toHaveLength(p.pack.startsWith('core') ? 100 : 50);
  expect(questions).toHaveLength(60);
  for (const q of questions) { expect(q.patternZh).toContain('{w}'); expect(q.situation).toContain('{e}'); for (const f of q.fills) { expect(f.text).toBeTruthy(); expect(wordById.has(f.wordId)).toBe(true); } }
});

it('accepts answers with or without articles and accents', () => {
  for (const w of words) { expect(checkTyped(w.simplified, w)).toBe('same'); expect(checkTyped(spoken(w), w)).toBe('same'); }
  expect(checkTyped('citta', find('città'))).toBe('same');
  expect(checkTyped("L'acqua", find('acqua'))).toBe('same');
  expect(checkTyped('la vita', find('vita'))).toBe('same');
  expect(checkTyped('uita', find('vita'))).toBe(false);
  expect(checkTyped('dottore', find('medico'))).toEqual({ other: find('dottore') });
  expect(searchWords('citta')).toContain(find('città'));
});

it('blanks whole words and offers one right answer', () => {
  expect(blanked(find('e'))).toBe('Pane _____ acqua, per favore.');
  for (const w of words) {
    expect(blanked(w)).toContain('_____');
    const c = choices(w, (x) => x.meaning);
    expect(new Set(c.map((x) => x.meaning)).size).toBe(4);
    expect(c.filter((x) => x !== w && similar(x, w))).toEqual([]);
    expect(new Set(gapChoices(w)).size).toBe(4);
    if (['i', 'gli', 'le', null].includes(w.article ?? null)) expect(pickForm('read', true, w, true, () => 0).form).not.toBe('article');
  }
  expect(pickForm('read', true, find('stazione'), true, () => 0).form).toBe('article');
});

it('keeps Parole due dates, strength and history', async () => {
  const g = guid('strada'), due = dayNo(now) + 10;
  const text = await parole({ [`${g}.0`]: card(35, due), [`${g}.1`]: card(12, dayNo(now) - 13, { l: 2, e: 2.1 }) }, [{ id: 'r1', k: `${g}.0`, r: 3, t: last, d: dayNo(new Date(last)), q: 1 }]);
  expect(looksLikeParole(text)).toBe(true);
  expect(await importParole(text, now)).toEqual({ added: 1, already: 0, missing: 0 });
  const id = find('strada').id;
  const [read, recall, listen] = await db.cards.bulkGet([[id, 'read'], [id, 'recall'], [id, 'listen']]);
  expect(new Date(read!.due).toDateString()).toBe(new Date(now.getTime() + 10 * DAY).toDateString());
  expect(read).toMatchObject({ stability: 35, settled: true, known: false });
  expect(recall!.due).toBeLessThan(now.getTime());
  expect(parseCard(recall!.json).difficulty).toBeGreaterThan(parseCard(read!.json).difficulty);
  expect(listen).toMatchObject({ stability: 0, settled: false });
  expect(await db.reviews.toArray()).toEqual([{ id: 'r1', wordId: id, skill: 'read', rating: 3, reviewedAt: last }]);
  expect(await db.days.count()).toBe(1);
  expect((await db.settings.get('goal'))!.value).toBe(15);
  // and it can be reviewed straight away
  const next = await saveAnswer('n1', id, 'recall', 3, now);
  expect(next!.stability).toBeGreaterThan(12);
});

it('adds to existing progress and is safe to run twice', async () => {
  const [a, b] = [guid('strada'), guid('anno')];
  await introduce(find('strada').id, now);
  const before = await db.cards.get([find('strada').id, 'read']);
  const text = await parole({ [`${a}.0`]: card(35, dayNo(now)), [`${b}.0`]: card(20, dayNo(now)), 'nope.0': card(9, dayNo(now)) });
  expect(await importParole(text, now)).toEqual({ added: 1, already: 1, missing: 1 });
  expect(await db.cards.get([find('strada').id, 'read'])).toEqual(before);
  const all = await db.cards.toArray();
  expect(await importParole(text, now)).toEqual({ added: 0, already: 2, missing: 1 });
  expect(await db.cards.toArray()).toEqual(all);
});

it('refuses an edited Parole backup', async () => {
  const text = await parole({ [`${guid('anno')}.0`]: card(20, dayNo(now)) });
  await expect(importParole(text.replace('"i":20', '"i":90'), now)).rejects.toThrow('nothing was changed');
  expect(await db.cards.count()).toBe(0);
  expect(looksLikeParole('{"app":"mandarin-1000"}')).toBe(false);
});

it('handles unfinished Parole cards', () => {
  const g = guid('anno');
  const c = convertParole({ schema_version: 1, log: [], settings: {}, cards: { [`${g}.0`]: { s: 'l', e: 2.5, i: 0, d: now.getTime(), r: 1, l: 0, t: last }, [`${g}.1`]: { s: 'x', e: 2.3, i: 1, d: now.getTime(), r: 5, l: 1, t: last } } }, map, now);
  expect(c.cards.map((x) => [x.skill, x.settled]).sort()).toEqual([['listen', false], ['read', false], ['recall', true]]);
});

it('backs up both languages in one file and puts each back where it belongs', async () => {
  await introduce(words[0]!.id, now);
  const italian = await db.cards.toArray(), row = { ...italian[0]!, wordId: 1001 };
  // A backup from before Italian was added goes to Mandarin and leaves Italian alone.
  const old = JSON.stringify({ app: 'mandarin-1000', version: 1, cards: [row], reviews: [], days: [{ day: '2026-12-24', sessions: 1 }], settings: [{ key: 'welcomed', value: true }] });
  expect(await importBackup(old)).toEqual([{ course: 'zh', words: 1 }]);
  expect(await db.cards.toArray()).toEqual(italian);
  const both = await exportBackup();
  expect(Object.keys(JSON.parse(both).courses)).toEqual(['zh', 'it']);
  await importBackup(old.replace('1001', '1002'));
  await db.cards.clear();
  expect((await importBackup(both)).map((d) => d.course)).toEqual(['zh', 'it']);
  expect(await db.cards.toArray()).toEqual(italian);
  expect(JSON.parse(await exportBackup()).courses.zh.cards).toEqual([row]);
});
