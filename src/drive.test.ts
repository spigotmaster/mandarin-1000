import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { loadContent } from './content/raw';
import manifest from './drive/manifest.json';

await loadContent('zh');
const { questions, travelWords, words } = await import('./content');
const { db, introduce } = await import('./db/db');
const { askDrill, drillFor, emptyLog, nextRound, practiseAfter, ROUND, trend } = await import('./drive/lesson');
const { likeness, phraseGraph, spot } = await import('./drive/match');
const { resample } = await import('./drive/dsp');

const now = new Date(2027, 0, 4, 9);
beforeEach(async () => { await db.cards.clear(); });

describe('rounds', () => {
  it('gives ten different phrases from an empty start, travel words first', () => {
    const r = nextRound({ cards: [], now: now.getTime(), log: emptyLog, seen: new Set() });
    expect(r).toHaveLength(ROUND);
    expect(new Set(r.map((d) => d.key)).size).toBe(ROUND);
    expect(new Set(r.map((d) => d.wordId)).size).toBe(ROUND);
    expect(r.filter((d) => d.key[0] === 'q')).toHaveLength(2);
    expect(r.every((d) => !d.pack.startsWith('core'))).toBe(true);
  });
  it('puts missed phrases and due words in, and never repeats within a drive', async () => {
    await introduce(travelWords[200]!.id, now);
    const seen = new Set<string>(), log = { rounds: [], practise: [`w${words[900]!.id}`] };
    const first = nextRound({ cards: await db.cards.toArray(), now: now.getTime() + 1, log, seen });
    expect(first.map((d) => d.key)).toEqual(expect.arrayContaining([`w${words[900]!.id}`, `w${travelWords[200]!.id}`]));
    first.forEach((d) => seen.add(d.key));
    expect(nextRound({ cards: [], now: now.getTime(), log, seen }).some((d) => seen.has(d.key))).toBe(false);
  });
  it('says the word first unless recalling it is what is due', async () => {
    const id = travelWords[3]!.id;
    await introduce(id, now);
    const [card] = await db.cards.toArray();
    const cards = [{ ...card!, skill: 'recall' as const }];
    expect(nextRound({ cards, now: now.getTime() + 1, log: emptyLog, seen: new Set() }).find((d) => d.wordId === id && d.word)?.hint).toBe(false);
  });
  it('stays inside one pack', () => {
    expect(nextRound({ cards: [], now: 0, log: emptyLog, seen: new Set(), pack: 'core3' }).every((d) => d.pack === 'core3')).toBe(true);
  });
  it('makes flashcards of single words, and only repeats missed flashcards there', async () => {
    const log = { rounds: [], practise: [`w${words[5]!.id}`, `f${words[6]!.id}`] };
    const r = nextRound({ cards: [], now: 0, log, seen: new Set(), cardsOnly: true });
    expect(r).toHaveLength(ROUND);
    expect(r.every((d) => d.key[0] === 'f' && !d.hint && d.say === (d.card ? d.word!.simplified : d.word!.sentence.zh))).toBe(true);
    expect(drillFor(`f${words.find((w) => w.simplified === '火车')!.id}`)!.card).toBe(true);
    for (const short of ['书', '地铁']) expect(drillFor(`f${words.find((w) => w.simplified === short)!.id}`)!.card).toBe(false);
    expect(r.map((d) => d.key)).toContain(`f${words[6]!.id}`);
    expect(nextRound({ cards: [], now: 0, log, seen: new Set() }).every((d) => !d.card)).toBe(true);
    expect(trend([{ at: 1, right: 7, heard: 2, missed: 1 }, { at: 2, right: 5, heard: 5, missed: 0, cards: true }], true).recent).toBe(50);
  });
  it('keeps misses to practise until they are right first time', () => {
    const a = practiseAfter([], [{ key: 'w1', result: 'missed' }, { key: 'w2', result: 'heard' }, { key: 'w3', result: 'right' }]);
    expect(a).toEqual(['w1', 'w2']);
    expect(practiseAfter(a, [{ key: 'w1', result: 'right' }])).toEqual(['w2']);
    expect(trend([{ at: 1, right: 7, heard: 2, missed: 1 }]).recent).toBe(70);
  });
});

describe('matching', () => {
  const say = (ids: number[]) => Float32Array.from(ids.flatMap((k) => Array.from({ length: 6 }, (_, i) => Math.log(i === k ? 0.95 : 0.01))));
  const g = phraseGraph(['ni', 'hao'], { ni: [[1], [4]], hao: [[2, 3]] });
  it('accepts the phrase, sound-alikes and words around it', () => {
    expect(spot(say([0, 1, 0, 2, 3, 0]), 6, g)).toBeCloseTo(0);
    expect(spot(say([4, 4, 2, 3]), 6, g)).toBeCloseTo(0);
    expect(spot(say([5, 5, 0, 1, 2, 2, 3, 5]), 6, g)).toBeCloseTo(0);
  });
  it('rejects other phrases, half a phrase and silence', () => {
    for (const x of [[5, 5, 5, 5], [1, 0, 0, 0], [0, 0, 0, 0, 0], [3, 2, 1]]) expect(spot(say(x), 6, g)).toBeLessThan(-3);
  });
  it('needs a gap before the same sound counts twice', () => {
    const twice = phraseGraph(['a', 'a'], { a: [[1]] });
    expect(spot(say([1, 1, 1]), 6, twice)).toBeLessThan(-1);
    expect(spot(say([1, 0, 1]), 6, twice)).toBeCloseTo(0);
  });
  it('compares Italian by its letters', () => {
    expect(likeness("Dov'è la stazione?", 'ehm dove la stazione')).toBe(1);
    expect(likeness("Dov'è la stazione?", 'il conto per favore')).toBeLessThan(0.5);
    expect(likeness('Ho fame', '')).toBe(0);
  });
  it('keeps pitch and loudness when changing the sample rate', () => {
    const y = resample(Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000)), 48000);
    expect(y).toHaveLength(16000);
    expect(y[4000]!).toBeCloseTo(Math.sin((2 * Math.PI * 440 * 4000) / 16000), 2);
  });
});

describe('recordings', () => {
  for (const L of ['zh', 'it'] as const) it(`${L} files are all there and cover every phrase`, () => {
    const dir = `public/drive/${L}/`, has = new Set<string>();
    expect(manifest[L].length).toBeGreaterThan(14);
    for (const f of manifest[L] as { name: string; size: number }[]) {
      expect(existsSync(dir + f.name)).toBe(true);
      expect(statSync(dir + f.name).size).toBe(f.size);
      if (/^(model|encoder|decoder|listen)/.test(f.name)) continue;
      const b = readFileSync(dir + f.name), n = b.readUInt32LE(0);
      for (const [k, [, len]] of Object.entries(JSON.parse(b.subarray(4, 4 + n).toString()) as Record<string, [number, number]>)) if (len > 300) has.add(k);
    }
    const ws = JSON.parse(readFileSync(`src/content/${L}/words.json`, 'utf8')), qs = JSON.parse(readFileSync(`src/content/${L}/questions.json`, 'utf8'));
    for (const w of ws) for (const k of 'mwet') expect(has.has(`w${w.id}.${k}`), `w${w.id}.${k}`).toBe(true);
    for (const q of qs) q.fills.forEach((_: unknown, i: number) => { for (const k of 'et') expect(has.has(`q${q.id}-${i}.${k}`)).toBe(true); });
    for (const s of ['now', 'again', 'ready', 'nomic', 'quiet', 'test', 'testok', 'testno', 'readyw', 'nomicw', ...Array.from({ length: 11 }, (_, i) => `scorew${i}`), ...Array.from({ length: 11 }, (_, i) => `score${i}`)]) expect(has.has(s), s).toBe(true);
  });
  it('knows how every Mandarin phrase sounds', () => {
    const info = JSON.parse(readFileSync('public/drive/zh/listen.json', 'utf8'));
    for (const d of [...words.map((w) => drillFor(`w${w.id}`)!), ...words.map((w) => drillFor(`f${w.id}`)!), ...questions.flatMap((q) => q.fills.map((_, i) => askDrill(q, i)))]) {
      expect(info.say[d.say], d.key + d.say).toBeDefined(); expect(info.say[d.say].length).toBeGreaterThan(0);
      for (const s of info.say[d.say]) expect(info.spellings[s].length).toBeGreaterThan(0);
    }
  });
});
