import type { CourseId } from '../course';

/** Filled before the app starts, so only the language in use is loaded. */
export const raw: { words: unknown[]; questions: unknown[] } = { words: [], questions: [] };

export async function loadContent(id: CourseId) {
  const [w, q] = await (id === 'it'
    ? Promise.all([import('./it/words.json'), import('./it/questions.json')])
    : Promise.all([import('./zh/words.json'), import('./zh/questions.json')]));
  raw.words = w.default;
  raw.questions = q.default;
}
