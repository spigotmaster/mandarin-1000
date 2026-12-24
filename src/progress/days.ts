/** Local calendar day, so a late session or a flight overseas counts on the day you see on your phone. */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const toNum = (k: string) => Date.parse(k + 'T00:00:00Z') / 86_400_000;
const toKey = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => toNum(b) - toNum(a);

const FREE_RESTS = 2; // a month

/** Days in a row with a finished session. Two missed days a month are forgiven. */
export function streak(days: string[], today: string): number {
  const done = new Set(days);
  const rests: Record<string, number> = {};
  let n = done.has(today) ? 1 : 0;
  const first = Math.min(...days.map(toNum), Infinity);
  for (let d = toNum(today) - 1; d >= first; d--) {
    const k = toKey(d);
    if (done.has(k)) { n++; continue; }
    const m = k.slice(0, 7);
    rests[m] = (rests[m] ?? 0) + 1;
    if (rests[m] > FREE_RESTS) break;
  }
  return n;
}

export const REVIEW_ONLY_DAYS = 4;
export const MAX_PACE = 20;

export interface Trip { daysLeft: number; pace: number; tooFast: boolean; plane: number; landed: boolean }

/** Spreads the unknown travel words over the days left, keeping the last 4 for review. */
export function tripPlan(o: { today: string; tripDate: string; setOn: string; unknown: number; studied: string[] }): Trip {
  const daysLeft = daysBetween(o.today, o.tripDate);
  const landed = daysLeft <= 0;
  const teach = Math.max(1, daysLeft - REVIEW_ONLY_DAYS);
  const raw = landed || daysLeft <= REVIEW_ONLY_DAYS ? 0 : Math.ceil(o.unknown / teach);
  const total = Math.max(1, daysBetween(o.setOn, o.tripDate));
  const good = o.studied.filter((d) => d >= o.setOn && d <= o.today).length;
  // Counts days studied, so it waits after a missed day and never goes backwards.
  const plane = landed ? 1 : Math.min(0.97, good / total);
  return { daysLeft, pace: Math.min(MAX_PACE, raw), tooFast: raw > MAX_PACE, plane, landed };
}
