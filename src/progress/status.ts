import type { CardRow } from '../db/db';
import { words, wordsIn, type PackId } from '../content';

export type Status = 'new' | 'learning' | 'strong';
export const STRONG_DAYS = 21;

export function statuses(cards: CardRow[]): Map<number, Status> {
  const low = new Map<number, number>();
  for (const c of cards) if (c.skill !== 'recall') low.set(c.wordId, Math.min(low.get(c.wordId) ?? Infinity, c.known ? Math.max(c.stability, STRONG_DAYS) : c.stability));
  return new Map(words.map((w) => {
    const s = low.get(w.id);
    return [w.id, s === undefined ? 'new' : s >= STRONG_DAYS ? 'strong' : 'learning'];
  }));
}
/** 0 to 1. A started word counts half, a strong word counts fully. */
export function packProgress(pack: PackId, st: Map<number, Status>) {
  const ws = wordsIn(pack);
  const score = ws.reduce((n, w) => n + ({ new: 0, learning: 0.5, strong: 1 })[st.get(w.id)!], 0);
  return score / ws.length;
}
