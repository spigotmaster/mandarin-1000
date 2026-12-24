export type TravelPack = 'transport' | 'directions' | 'food' | 'health' | 'shopping' | 'hotel';
export type CorePack = 'core1' | 'core2' | 'core3' | 'core4' | 'core5' | 'core6' | 'core7';
export type PackId = TravelPack | CorePack;
export interface Word {
  id: number; // never reuse or renumber: saved progress points to it
  simplified: string; // the word itself, in either language
  traditional: string;
  pinyin: string; // Mandarin: pinyin. Italian nouns: the word with its article and gender
  pinyinPlain: string;
  syllables: string[]; // Mandarin only, with tone numbers, e.g. ["di4", "tie3"]
  article?: string | null; // Italian nouns only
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
  fills: { wordId: number; en: string; text?: string }[]; // `text` when the gap needs an article or another form
  reply: { zh: string; en: string };
}
