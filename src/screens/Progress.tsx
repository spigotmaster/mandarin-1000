import type { AppData } from '../App';
import { cities, words, wordsIn, type Word } from '../content';
import { Zh } from '../ui/parts';
import { WordSheet } from './WordSheet';

export function Progress({ data, word, setWord }: { data: AppData; word: Word | null; setWord: (w: Word | null) => void }) {
  const count = (s: string) => words.filter((w) => data.status.get(w.id) === s).length;
  return (
    <>
      <h1>Progress</h1>
      <p className="big-line"><strong>{count('strong')}</strong> strong, <strong>{count('learning')}</strong> being learned, <strong>{count('new')}</strong> to go</p>
      {cities.filter((c) => c.pack).map((c) => (
        <section key={c.id} className={`line-${c.pack}`}>
          <h2>{c.topic}</h2>
          <div className="wall">
            {wordsIn(c.pack!).map((w) => (
              <button key={w.id} type="button" className={`tile ${data.status.get(w.id)}`} onClick={() => setWord(w)} aria-label={`${w.meaning}, ${data.status.get(w.id)}`}>
                <Zh>{w.simplified.slice(0, 3)}</Zh>
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="muted">Pale tiles are new, striped ones are being learned and solid ones are strong. A word is strong once you can go about three weeks without forgetting it.</p>
      {word && <WordSheet word={word} data={data} onClose={() => setWord(null)} />}
    </>
  );
}
