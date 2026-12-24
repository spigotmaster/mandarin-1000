import { useState } from 'react';
import type { AppData } from '../App';
import { cities, coreSets, words, wordsIn, type PackId, type Word } from '../content';
import { Sheet, Zh } from '../ui/parts';
import { Postcard, type Card } from '../ui/Postcard';
import { WordSheet } from './WordSheet';

export function Progress({ data, word, setWord }: { data: AppData; word: Word | null; setWord: (w: Word | null) => void }) {
  const [card, setCard] = useState<Card | null>(null);
  const count = (s: string) => words.filter((w) => data.status.get(w.id) === s).length;
  const wall = (pack: PackId) => (
    <div className="wall">
      {wordsIn(pack).map((w) => (
        <button key={w.id} type="button" className={`tile ${data.status.get(w.id)}`} onClick={() => setWord(w)} aria-label={`${w.meaning}, ${data.status.get(w.id)}`}>
          <Zh>{w.simplified.slice(0, 3)}</Zh>
        </button>
      ))}
    </div>
  );
  const hundreds = Math.floor(count('strong') / 100) * 100;
  return (
    <>
      <h1>Progress</h1>
      <p className="big-line"><strong>{count('strong')}</strong> strong, <strong>{count('learning')}</strong> being learned, <strong>{count('new')}</strong> to go</p>
      <p className="muted">Pale tiles are new, striped ones are being learned and solid ones are strong. A word is strong once you can go about three weeks without forgetting it.</p>
      {hundreds > 0 && <button type="button" className="btn quiet" onClick={() => setCard({ kind: 'words', count: hundreds })}>See your {hundreds}-word postcard</button>}
      {cities.map((c) => (
        <section key={c.id} className={`line-${c.pack}`}>
          <h2>{c.topic}</h2>
          {wall(c.pack)}
          {data.progress[c.pack] === 1 && <button type="button" className="btn quiet" onClick={() => setCard({ kind: 'city', city: c })}>See your {c.city} postcard</button>}
        </section>
      ))}
      {coreSets.map((s) => <section key={s.pack} className="line-core"><h2>{s.topic}</h2>{wall(s.pack)}</section>)}
      {card && <Sheet title="Postcard" onClose={() => setCard(null)}><Postcard card={card} /></Sheet>}
      {word && <WordSheet word={word} data={data} onClose={() => setWord(null)} />}
    </>
  );
}
