import type { TravelPack } from './content/types';

export type CourseId = 'zh' | 'it';
type Side = 'right' | 'left' | 'below' | 'above';
export interface City { id: string; city: string; zh: string; topic: string; pack: TravelPack; at: [number, number, Side] }
export interface Course {
  id: CourseId;
  name: string;
  lang: string; // for text and speech
  voices: string[]; // language codes a voice may use
  bestVoice: RegExp;
  database: string;
  welcome: string;
  landed: string;
  cheer: string;
  voiceTest: string;
  typeHint: string;
  searchHint: string;
  cities: City[]; // in route order; `zh` is the local name
}

export const courses: Record<CourseId, Course> = {
  zh: {
    id: 'zh', name: 'Mandarin', lang: 'zh-CN', voices: ['zh-cn', 'zh-hans-cn', 'cmn-hans-cn', 'zh'], bestVoice: /ting-?ting/i,
    database: 'mandarin-1000', welcome: '一路平安', landed: 'Enjoy China', cheer: '加油！', voiceTest: '请问，地铁站怎么走？',
    typeHint: 'Pinyin or characters', searchHint: 'Subway, ditie or 地铁',
    cities: [
      { id: 'beijing', city: 'Beijing', zh: '北京', topic: 'Trains and metro', pack: 'transport', at: [226, 42, 'right'] },
      { id: 'xian', city: "Xi'an", zh: '西安', topic: 'Directions and sights', pack: 'directions', at: [158, 84, 'left'] },
      { id: 'chengdu', city: 'Chengdu', zh: '成都', topic: 'Food and drink', pack: 'food', at: [104, 144, 'left'] },
      { id: 'guangzhou', city: 'Guangzhou', zh: '广州', topic: 'Health and getting help', pack: 'health', at: [172, 200, 'below'] },
      { id: 'hangzhou', city: 'Hangzhou', zh: '杭州', topic: 'Shopping and paying', pack: 'shopping', at: [246, 176, 'right'] },
      { id: 'shanghai', city: 'Shanghai', zh: '上海', topic: 'Hotels', pack: 'hotel', at: [306, 118, 'above'] },
    ],
  },
  it: {
    id: 'it', name: 'Italian', lang: 'it-IT', voices: ['it-it', 'it'], bestVoice: /alice|federica|emma/i,
    database: 'mandarin-1000-it', welcome: 'Buon viaggio', landed: 'Enjoy Italy', cheer: 'Forza!', voiceTest: 'Scusi, dov’è la stazione?',
    typeHint: 'Type it in Italian', searchHint: 'Station or stazione',
    cities: [
      { id: 'milan', city: 'Milan', zh: 'Milano', topic: 'Trains and transport', pack: 'transport', at: [98, 58, 'left'] },
      { id: 'venice', city: 'Venice', zh: 'Venezia', topic: 'Hotels', pack: 'hotel', at: [208, 48, 'right'] },
      { id: 'bologna', city: 'Bologna', zh: '', topic: 'Food and drink', pack: 'food', at: [162, 100, 'left'] },
      { id: 'florence', city: 'Florence', zh: 'Firenze', topic: 'Shopping and paying', pack: 'shopping', at: [176, 146, 'left'] },
      { id: 'rome', city: 'Rome', zh: 'Roma', topic: 'Directions and sights', pack: 'directions', at: [222, 190, 'left'] },
      { id: 'naples', city: 'Naples', zh: 'Napoli', topic: 'Health and getting help', pack: 'health', at: [276, 226, 'right'] },
    ],
  },
};

const KEY = 'mandarin-1000:course';
function saved(): CourseId {
  try { return localStorage.getItem(KEY) === 'it' ? 'it' : 'zh'; } catch { return 'zh'; }
}
/** Fixed for as long as the page is open. Switching reloads, so the two languages can never mix. */
export const course = courses[saved()];
export function switchTo(id: CourseId) {
  try { localStorage.setItem(KEY, id); } catch { return; }
  location.hash = '#/today';
  location.reload();
}
