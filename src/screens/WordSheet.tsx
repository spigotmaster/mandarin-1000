import type { AppData } from '../App';
import { spoken, topicOf, type Word } from '../content';
import { Pinyin, Play, Sheet, Zh } from '../ui/parts';
import { say } from '../ui/sound';

const names = { listen: 'Hearing it', read: 'Reading it', recall: 'Saying it' } as const;

export function WordSheet({ word, data, onClose }: { word: Word; data: AppData; onClose: () => void }) {
  const mine = data.cards.filter((c) => c.wordId === word.id);
  return (
    <Sheet title={word.meaning} onClose={onClose}>
      <Zh className="hero-zh">{word.simplified}</Zh>
      <p className="hero-py"><Pinyin word={word} /> <Play text={spoken(word)} label="Play word" /></p>
      <p className="hero-en">{word.meaning}</p>
      {word.measureWord && <p className="muted">Counted with <Zh>{word.measureWord}</Zh></p>}
      {word.traditional !== word.simplified && <p className="muted">Traditional <span lang="zh-Hant" className="zh">{word.traditional}</span></p>}
      <div className="example">
        <p><Zh>{word.sentence.zh}</Zh> <Play text={word.sentence.zh} label="Play sentence" /></p>
        {word.sentence.pinyin && <p className="muted">{word.sentence.pinyin}</p>}
        <p>{word.sentence.en}</p>
        <button type="button" className="link" onClick={() => say(word.sentence.zh, true)}>Play slowly</button>
      </div>
      {mine.length ? (
        <dl className="facts">
          {(['listen', 'read', 'recall'] as const).map((s) => {
            const c = mine.find((x) => x.skill === s);
            const d = c ? Math.ceil((c.due - Date.now()) / 86_400_000) : 0;
            return <div key={s}><dt>{names[s]}</dt><dd>{!c ? 'Not yet' : d <= 0 ? 'Due now' : d === 1 ? 'Due in a day' : `Due in ${d} days`}</dd></div>;
          })}
        </dl>
      ) : <p className="muted">You haven't started this word. It's in {topicOf(word.pack)}.</p>}
      <a className="link" href={`https://github.com/spigotmaster/mandarin-1000/issues/new?title=${encodeURIComponent(`Check ${word.simplified} (${word.pinyin})`)}&body=${encodeURIComponent(`${word.simplified} ${word.pinyin}: ${word.meaning}\n${word.sentence.zh}\n${word.sentence.pinyin}\n${word.sentence.en}\n\nWhat's wrong: `)}`} target="_blank" rel="noreferrer">Report a mistake</a>
    </Sheet>
  );
}
