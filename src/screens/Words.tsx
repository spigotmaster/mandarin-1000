import { useState } from 'react';
import type { AppData } from '../App';
import { course } from '../course';
import { lineOf, searchWords, type Word } from '../content';
import { Pinyin, Zh } from '../ui/parts';
import { WordSheet } from './WordSheet';

interface P { data: AppData; word: Word | null; setWord: (w: Word | null) => void }

export function Words({ data, word, setWord }: P) {
  const [q, setQ] = useState('');
  const found = searchWords(q);
  return (
    <>
      <h1>Words</h1>
      <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={course.searchHint} aria-label="Search words" autoCapitalize="none" autoCorrect="off" />
      {found.length === 0 && <p>No match for "{q}". {course.id === 'zh' ? 'Try the English, the characters or the pinyin.' : 'Try the English or the Italian.'}</p>}
      <ul className="word-list">
        {found.map((w) => (
          <li key={w.id}>
            <button type="button" className={lineOf(w.pack)} onClick={() => setWord(w)}>
              <Zh>{w.simplified}</Zh>
              <span><Pinyin word={w} /><span className="muted">{w.meaning}</span></span>
              <i className={`dot ${data.status.get(w.id)}`} role="img" aria-label={data.status.get(w.id)} />
            </button>
          </li>
        ))}
      </ul>
      {word && <WordSheet word={word} data={data} onClose={() => setWord(null)} />}
    </>
  );
}
