import { course } from '../course';
import { raw } from './raw';
import type { CorePack, PackId, Question, Word } from './types';
export type { City } from '../course';
export type * from './types';

const zh = course.id === 'zh';
const CORE_SET = 100;
let coreSeen = 0;
export const words = (raw.words as (Omit<Word, 'pack'> & { pack: string })[]).map((w) => ({
  ...w, pack: w.pack === 'core' ? `core${Math.floor(coreSeen++ / CORE_SET) + 1}` : w.pack,
})) as Word[];
export const isTravel = (w: Word) => w.source === 'travel';
export const travelWords = words.filter(isTravel);
export const questions = raw.questions as Question[];
export const wordById = new Map(words.map((w) => [w.id, w]));

export const cities = course.cities;
export const coreSets = ([1, 2, 3, 4, 5, 6, 7] as const).map((n) => ({ pack: `core${n}` as CorePack, topic: `Everyday words ${n}` }));
export const allPacks: { pack: PackId; topic: string }[] = [...cities, ...coreSets];
export const topicOf = (p: PackId) => allPacks.find((x) => x.pack === p)!.topic;
export const lineOf = (p: PackId) => (p.startsWith('core') ? 'line-core' : `line-${p}`);
export const wordsIn = (p: PackId) => words.filter((w) => w.pack === p);

/** "ditiezhan" from "dì tiě zhàn", "di4tie3zhan4" or "Dìtiězhàn". ü can be typed as u or v. */
export const plainPinyin = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').replace(/v/g, zh ? 'u' : 'v');
const plainOf = (w: Word) => plainPinyin(zh ? w.pinyin : w.simplified);
/** What the voice says for a word on its own: Italian nouns are heard with their article. */
export const spoken = (w: Word) => (w.article ? w.pinyin.replace(/ \([mf]\)$/, '') : w.simplified);
/** The word as shown in lists and tiles. */
export const short = (w: Word) => (zh ? w.simplified.slice(0, 3) : w.simplified);

export function searchWords(q: string): Word[] {
  const t = q.trim().toLowerCase();
  if (!t) return words;
  const p = plainPinyin(t);
  const hasTones = /[\u0300-\u036f]/.test(t.normalize('NFD'));
  return words.filter((w) =>
    w.simplified.toLowerCase().includes(t) || w.traditional.includes(t) || w.meaning.toLowerCase().includes(t) ||
    (hasTones
      ? w.pinyin.toLowerCase().includes(t.normalize('NFC').replace(/\s/g, ''))
      : p.length > 1 && plainOf(w).includes(p)));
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
  if (!w.syllables.length) return null;
  const shown = w.pinyin.replace(/[\s'’-]/g, '');
  if (w.syllables.map(markTone).join('') !== shown.toLowerCase()) return null;
  let at = 0;
  return w.syllables.map((x) => {
    const len = markTone(x).length;
    at += len;
    return { text: shown.slice(at - len, at), tone: Number(x.at(-1)) || 5 };
  });
}

const SMALL = new Set('to the a an of be in at for or and one someone something is it not with on by as very'.split(' '));
const senses = (w: Word) => w.meaning.toLowerCase().replace(/\(.*?\)/g, '').split(/[^a-z']+/).filter((x) => x && !SMALL.has(x));
/** Words close enough in meaning that offering both would be a trick question. */
export function similar(a: Word, b: Word) {
  const s = new Set(senses(a));
  return senses(b).some((x) => s.has(x)) || TWINS.some((t) => t.includes(a.simplified) && t.includes(b.simplified));
}
const IT_TWINS = [
  ['strada', 'via'], ['volta', 'tempo'], ['casa', 'camera', 'stanza'], ['ora', 'adesso', 'subito'], ['hotel', 'albergo'], ['bello', 'buono', 'bravo'], ['parlare', 'dire', 'raccontare'],
  ['capire', 'sapere', 'conoscere'], ['medico', 'dottore'], ['guardare', 'vedere'], ['sentire', 'ascoltare'], ['iniziare', 'cominciare'], ['stare', 'rimanere', 'essere'], ['vivere', 'abitare'],
  ['mattina', 'mattino', 'stamattina'], ['sera', 'stasera', 'notte'], ['giorno', 'giornata'], ['scusi', 'mi dispiace'], ['ciao', 'buongiorno', 'arrivederci'], ['muro', 'parete'], ['tavolo', 'tavola'],
  ['caro', 'costoso'], ['dolore', 'fare male'], ['malato', 'stare male'], ['tornare', 'ritorno'], ['partire', 'lasciare', 'andare', 'uscire'], ['mappa', 'cartina'], ['gratuito', 'libero'], ['motivo', 'ragione', 'causa'],
  ['modo', 'maniera'], ['posto', 'luogo'], ['velocemente', 'rapido', 'presto'], ['tardi', 'in ritardo'], ['aiuto', 'aiutare'], ['quindi', 'allora', 'poi'], ['ma', 'però', 'invece'], ['noleggiare', 'prendere'],
];
const TWINS = !zh ? IT_TWINS : [
  ['但是', '可是', '不过', '却'], ['经常', '常常', '总是', '一直', '平时'], ['认为', '觉得', '以为', '想'], ['漂亮', '美丽', '好看'], ['高兴', '快乐', '开心', '幸福'],
  ['旅游', '参观'], ['必须', '应该', '得', '需要', '要'], ['马上', '就'], ['可能', '也许', '大概', '差不多'], ['会', '能', '可以', '行'], ['说', '说话', '告诉', '聊天'],
  ['看', '看见', '见'], ['听', '听到'], ['学', '学习', '练习'], ['事', '事情', '东西'], ['有点儿', '一点儿', '一些'], ['刚', '刚才'], ['非常', '很', '太', '真', '特别'],
  ['对', '正确', '好', '行'], ['中文', '普通话', '汉语'], ['英文', '英语'], ['用', '使用'], ['选', '选择'], ['以后', '后', '然后', '将来'], ['以前', '前', '过去'], ['懂', '明白', '知道', '清楚'],
  ['怕', '害怕', '担心', '紧张', '着急'], ['停', '停止', '停车', '结束'], ['开', '打开', '开始'], ['离开', '走', '出去', '出发'], ['到', '到达', '来'], ['都', '所有', '大家', '每'], ['商店', '便利店', '超市', '市场', '商场'],
  ['饭', '米饭', '菜', '食物'], ['餐厅', '饭店'], ['酒店', '民宿'], ['消息', '信息', '新闻', '通知'], ['建议', '意见', '想法'], ['办法', '方法'], ['疼', '头疼'], ['生病', '不舒服'], ['司机', '开车'], ['换', '换乘', '改', '改签'],
  ['最后', '终于'], ['一定', '当然'], ['没关系', '没事', '不客气'], ['对不起', '不好意思', '请问'], ['还是', '或者'], ['再', '又', '还'], ['活动', '节日'], ['男人', '先生', '丈夫'], ['车站', '站', '火车站'], ['路', '马路'], ['左边', '左转'], ['右边', '右转'],
];

/** Everyday spoken variants that should count when typed. */
const SPOKEN: Record<string, string[]> = !zh ? {} : { 谁: ['shui'], 这个: ['zheige'], 那个: ['neige', 'nage'], 哪个: ['neige'], 这: ['zhei'], 那: ['nei'] };
/** 'same' is right, 'other' is a different word with much the same meaning. */
export function checkTyped(text: string, word: Word): 'same' | { other: Word } | false {
  const t = text.trim();
  if (t === word.simplified || t === word.traditional) return 'same';
  const p = plainPinyin(t);
  // Italian nouns count with or without their article, and accents are optional.
  if (word.article && p === plainPinyin(spoken(word))) return 'same';
  if (p && [plainOf(word), ...(SPOKEN[word.simplified] ?? [])].includes(p)) return 'same';
  const other = words.find((w) => w !== word && similar(w, word) && (w.simplified === t || w.traditional === t || (p && (plainOf(w) === p || (!!w.article && plainPinyin(spoken(w)) === p)))));
  return other ? { other } : false;
}

/** The example sentence with the word blanked out. Whole words only, so "e" doesn't match inside "bene". */
export function blanked(w: Word): string {
  if (zh) return w.sentence.zh.replace(w.simplified, '＿＿');
  const safe = w.simplified.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return w.sentence.zh.replace(new RegExp(`(^|[^\\p{L}])${safe}(?![\\p{L}])`, 'iu'), '$1_____');
}
