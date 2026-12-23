import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';

const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: true });

export const newCard = (now: Date): Card => createEmptyCard(now);

export function parseCard(json: string): Card {
  const c = JSON.parse(json);
  return { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined };
}

// Turn what the learner did into a rating, so nobody has to grade themselves.
export function toRating(correct: boolean, usedHint: boolean): Grade {
  if (!correct) return Rating.Again;
  return usedHint ? Rating.Hard : Rating.Good;
}

export function answer(card: Card, rating: Grade, now: Date) {
  const { card: next } = scheduler.next(card, now, rating);
  return {
    due: next.due.getTime(), stability: next.stability,
    settled: next.state === State.Review, // past the first short steps
    json: JSON.stringify(next),
  };
}
