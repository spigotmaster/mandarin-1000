import wordsJson from './words.json';
import questionsJson from './questions.json';

export type PackId = 'transport' | 'food';
export interface Word {
  id: number; // never reuse or renumber: saved progress points to it
  simplified: string;
  traditional: string;
  pinyin: string;
  pinyinPlain: string; // for search and typed answers
  syllables: string[]; // with tone numbers, e.g. ["di4", "tie3"]
  meaning: string;
  measureWord: string | null;
  source: string;
  pack: PackId;
  sentence: { zh: string; pinyin: string; en: string };
}
export interface Question {
  id: number;
  pack: PackId;
  situation: string; // {e} is the English for the gap
  patternZh: string; // {w} is the gap
  patternPinyin: string; // {p} is the gap
  fills: { wordId: number; en: string }[];
  reply: { zh: string; en: string };
}

export const words = wordsJson as Word[];
export const questions = questionsJson as Question[];
export const wordById = new Map(words.map((w) => [w.id, w]));

/** Travel words planned in total. The trip countdown paces against this, not just the packs built so far. */
export const PLANNED_TRAVEL_WORDS = 300;

export interface City { id: string; city: string; zh: string; topic: string; pack?: PackId }
export const cities: City[] = [
  { id: 'beijing', city: 'Beijing', zh: '北京', topic: 'Trains and metro', pack: 'transport' },
  { id: 'xian', city: "Xi'an", zh: '西安', topic: 'Directions and sights' },
  { id: 'chengdu', city: 'Chengdu', zh: '成都', topic: 'Food and drink', pack: 'food' },
  { id: 'guangzhou', city: 'Guangzhou', zh: '广州', topic: 'Health and getting help' },
  { id: 'hangzhou', city: 'Hangzhou', zh: '杭州', topic: 'Shopping and paying' },
  { id: 'shanghai', city: 'Shanghai', zh: '上海', topic: 'Hotels' },
];
export const packs = cities.filter((c): c is City & { pack: PackId } => !!c.pack);
export const wordsIn = (p: PackId) => words.filter((w) => w.pack === p);

/** "ditiezhan" from "dì tiě zhàn", "di4tie3zhan4" or "Dìtiězhàn". ü can be typed as u or v. */
export const plainPinyin = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').replace(/v/g, 'u');

export function searchWords(q: string): Word[] {
  const t = q.trim().toLowerCase();
  if (!t) return words;
  const p = plainPinyin(t);
  const hasTones = /[\u0300-\u036f]/.test(t.normalize('NFD'));
  return words.filter((w) =>
    w.simplified.includes(t) || w.traditional.includes(t) || w.meaning.toLowerCase().includes(t) ||
    (hasTones
      ? w.pinyin.toLowerCase().includes(t.normalize('NFC').replace(/\s/g, ''))
      : p.length > 1 && plainPinyin(w.pinyin).includes(p)));
}

const MARKS: Record<string, string> = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', v: 'ǖǘǚǜ' };
/** "tie3" to "tiě" */
export function markTone(syl: string): string {
  const tone = Number(syl.at(-1));
  const s = syl.slice(0, -1);
  if (!tone || tone === 5) return s.replace('v', 'ü');
  const at = /[ae]/.test(s) ? s.search(/[ae]/) : s.includes('ou') ? s.indexOf('o') : Math.max(...[...'iouv'].map((v) => s.lastIndexOf(v)));
  return (s.slice(0, at) + MARKS[s.charAt(at)]!.charAt(tone - 1) + s.slice(at + 1)).replace('v', 'ü');
}

/** The word's pinyin split by syllable with tones, or null where speech differs from the dictionary form. */
export function toneParts(w: Word): { text: string; tone: number }[] | null {
  const parts = w.syllables.map((s) => ({ text: markTone(s), tone: Number(s.at(-1)) || 5 }));
  return parts.map((p) => p.text).join('') === w.pinyin.replace(/[\s'’]/g, '') ? parts : null;
}
