import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { loadContent } from './content/raw';
import { dayKey, streak, tripPlan } from './progress/days';
import type { Item } from './session/queue';

await loadContent('zh');
const { allPacks, checkTyped, isTravel, markTone, plainPinyin, questions, searchWords, similar, toneParts, travelWords, wordById, words, wordsIn } = await import('./content');
const { db, exportBackup, importBackup, introduce, markKnown, saveAnswer } = await import('./db/db');
const { statuses } = await import('./progress/status');
const { buildQueue, choices, gapChoices, itemWord, pickForm, plan, requeue, toneChoices } = await import('./session/queue');

const now = new Date(2027, 0, 4, 9);
beforeEach(async () => { await Promise.all([db.cards.clear(), db.reviews.clear(), db.days.clear(), db.settings.clear()]); });

describe('content', () => {
  it('has unique ids and every question can be filled', () => {
    expect(new Set(words.map((w) => w.id)).size).toBe(1000);
    expect(travelWords).toHaveLength(300);
    expect(questions).toHaveLength(60);
    for (const p of allPacks) expect(wordsIn(p.pack)).toHaveLength(p.pack.startsWith('core') ? 100 : 50);
    for (const q of questions) {
      expect(q.patternZh).toContain('{w}'); expect(q.patternPinyin).toContain('{p}'); expect(q.situation).toContain('{e}');
      for (const f of q.fills) expect(wordById.has(f.wordId)).toBe(true);
    }
  });
  it('finds a word from English, pinyin and characters', () => {
    for (const q of ['subway', 'ditie', 'di tie', 'dìtiě', '地铁', '地鐵']) expect(searchWords(q).map((w) => w.simplified)).toContain('地铁');
  });
  it('writes tone marks in the right place', () => {
    expect(['tie3', 'zou3', 'gui4', 'jiu3', 'nv3', 'de5'].map(markTone)).toEqual(['tiě', 'zǒu', 'guì', 'jiǔ', 'nǚ', 'de']);
    expect(words.filter((w) => !toneParts(w)).map((w) => w.simplified)).toEqual([]);
    expect(plainPinyin('Lǜ chá')).toBe(plainPinyin('lv cha'));
  });
});

const find = (zh: string) => words.find((w) => w.simplified === zh)!;
describe('typed answers', () => {
  it('accepts characters, pinyin and spoken variants', () => {
    for (const w of words) { expect(checkTyped(w.simplified, w)).toBe('same'); expect(checkTyped(w.pinyin, w)).toBe('same'); }
    expect(checkTyped('shui', find('谁'))).toBe('same');
    expect(checkTyped('nv er', find('女儿'))).toBe('same');
  });
  it('nudges for a word that means the same, and rejects a wrong one', () => {
    expect(checkTyped('keshi', find('但是'))).toEqual({ other: find('可是') });
    expect(checkTyped('zhongguo', find('但是'))).toBe(false);
  });
});

describe('saving', () => {
  it('counts a double tap once and unlocks saying after hearing and reading', async () => {
    const id = words[0]!.id;
    await introduce(id, now);
    await saveAnswer('a', id, 'read', Rating.Good, now);
    await saveAnswer('a', id, 'read', Rating.Good, now);
    expect(await db.reviews.count()).toBe(1);
    await saveAnswer('b', id, 'read', Rating.Good, now);
    expect(await db.cards.get([id, 'recall'])).toBeUndefined();
    await saveAnswer('c', id, 'listen', Rating.Good, now);
    await saveAnswer('d', id, 'listen', Rating.Good, now);
    expect(await db.cards.get([id, 'recall'])).toBeDefined();
  });
  it('treats a known word as strong until it is missed', async () => {
    const id = words[0]!.id;
    await markKnown([id], now);
    expect(statuses(await db.cards.toArray()).get(id)).toBe('strong');
    await saveAnswer('x', id, 'read', Rating.Again, now);
    expect(statuses(await db.cards.toArray()).get(id)).toBe('learning');
  });
  it('spreads hundreds of known everyday words out after the trip', async () => {
    await markKnown(words.filter((w) => !isTravel(w)).map((w) => w.id), now, 40);
    const cards = await db.cards.toArray();
    expect(cards).toHaveLength(1400);
    const perDay: Record<number, number> = {};
    for (const c of cards) { const d = Math.floor((c.due - now.getTime()) / 86_400_000); expect(d).toBeGreaterThanOrEqual(40); perDay[d] = (perDay[d] ?? 0) + 1; }
    expect(Math.max(...Object.values(perDay))).toBeLessThanOrEqual(20);
  });
  it('restores a backup exactly and leaves progress alone if the file is bad', async () => {
    await introduce(words[0]!.id, now);
    await saveAnswer('a', words[0]!.id, 'read', Rating.Good, now);
    const file = await exportBackup(), before = await db.cards.toArray();
    await expect(importBackup('{"app":"other"}')).rejects.toThrow();
    await expect(importBackup(file.replace('"skill":"listen"', '"skill":"nope"'))).rejects.toThrow('nothing was changed');
    expect(await db.cards.toArray()).toEqual(before);
    await db.cards.clear();
    expect(await importBackup(file)).toEqual([{ course: 'zh', words: 1 }]);
    expect(await db.cards.toArray()).toEqual(before);
  });
});

describe('sessions', () => {
  it('teaches a word before testing it, never twice in a row', () => {
    const p = plan({ cards: [], now, today: dayKey(now), perDay: 10 });
    expect(p.fresh).toHaveLength(5);
    for (let n = 0; n < 200; n++) {
      const q = buildQueue(p, new Set(), true);
      const met = new Set<number>();
      q.forEach((i, k) => {
        if (i.kind === 'intro') met.add(i.word.id); else expect(met.has(itemWord(i))).toBe(true);
        if (k && i.kind === 'card' && q[k - 1]!.kind === 'card') expect(itemWord(i)).not.toBe(itemWord(q[k - 1]!));
      });
    }
  });
  it('stops adding new words at the daily limit', async () => {
    for (const w of words.slice(0, 10)) await introduce(w.id, now);
    const cards = await db.cards.toArray();
    expect(plan({ cards, now, today: dayKey(now), perDay: 10 }).fresh).toHaveLength(0);
    expect(plan({ cards, now, today: dayKey(now), perDay: 12 }).fresh).toHaveLength(2);
    expect(plan({ cards, now, today: '2027-01-05', perDay: 10 }).fresh).toHaveLength(5);
  });
  it('teaches travel words before everyday words', () => {
    const p = plan({ cards: [], now, today: dayKey(now), perDay: 10 });
    expect(p.fresh.every(isTravel)).toBe(true);
    expect(plan({ cards: [], now, today: dayKey(now), perDay: 10, pack: 'core3' }).fresh.map((w) => w.pack)).toEqual(Array(5).fill('core3'));
  });
  it('puts a missed card back later', () => {
    const item = (i: number): Item => ({ kind: 'card', word: words[i]!, skill: 'read', form: 'meaning', tries: 0 });
    const q = requeue([item(1), item(2), item(3), item(4)], item(0), 3);
    expect(q.map(itemWord).indexOf(words[0]!.id)).toBe(3);
  });
  it('gives four different choices with one right answer', () => {
    for (const w of words) {
      const c = choices(w, (x) => x.meaning);
      expect(new Set(c.map((x) => x.meaning)).size).toBe(4); expect(c).toContain(w);
      expect(c.filter((x) => x !== w && similar(x, w))).toEqual([]);
      const g = gapChoices(w); expect(new Set(g).size).toBe(4); expect(g).toContain(w);
      if (w.syllables.every((x) => x.endsWith('5'))) { expect(pickForm('listen', true, w, true, () => 0).form).toBe('meaning'); continue; }
      const t = toneChoices(w).map((s) => s.join());
      expect(new Set(t).size).toBe(4); expect(t).toContain(w.syllables.join());
    }
  });
});

describe('days', () => {
  it('forgives two missed days a month, not three', () => {
    expect(streak(['2027-01-04', '2027-01-05'], '2027-01-05')).toBe(2);
    expect(streak(['2027-01-04', '2027-01-05'], '2027-01-06')).toBe(2);
    expect(streak(['2027-01-02', '2027-01-05'], '2027-01-05')).toBe(2);
    expect(streak(['2027-01-02', '2027-01-06'], '2027-01-06')).toBe(1);
    expect(streak([], '2027-01-06')).toBe(0);
  });
  it('paces the trip and never flies the plane backwards', () => {
    const t = (today: string, unknown: number, studied: string[]) => tripPlan({ today, tripDate: '2027-02-01', setOn: '2027-01-04', unknown, studied });
    expect(t('2027-01-04', 240, []).pace).toBe(10);
    expect(t('2027-01-20', 240, []).tooFast).toBe(true);
    expect(t('2027-01-29', 50, []).pace).toBe(0);
    const s = ['2027-01-04', '2027-01-05'];
    expect(t('2027-01-06', 1, s).plane).toBe(t('2027-01-05', 1, s).plane);
    expect(t('2027-02-01', 1, s).landed).toBe(true);
  });
});
