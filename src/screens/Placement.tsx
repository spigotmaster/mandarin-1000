import { useState } from 'react';
import type { AppData } from '../App';
import { cities, wordsIn, type PackId, type Word } from '../content';
import { markKnown } from '../db/db';
import { Icon, Pinyin, Zh } from '../ui/parts';
import { say } from '../ui/sound';

export function Placement({ pack, data, onDone }: { pack: PackId; data: AppData; onDone: () => void }) {
  const [list] = useState<Word[]>(() => wordsIn(pack).filter((w) => data.status.get(w.id) === 'new'));
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [known, setKnown] = useState(0);
  const [busy, setBusy] = useState(false);
  const w = list[i];
  const topic = cities.find((c) => c.pack === pack)!.topic;

  const next = async (yes: boolean) => {
    if (busy || !w) return;
    setBusy(true);
    if (yes) { await markKnown(w.id, known, new Date()); setKnown(known + 1); }
    setShown(false); setI(i + 1); setBusy(false);
  };

  if (!w) return (
    <main className="screen session finish">
      <h1>{known ? `${known} words you can skip` : 'All set'}</h1>
      <p>{list.length - known} words in {topic} are left to learn.{known > 0 && ' The ones you know come back once in a while, so you practise saying them.'}</p>
      <button type="button" className="btn big" onClick={onDone}>Done</button>
    </main>
  );
  return (
    <main className={`screen session line-${pack}`}>
      <header className="session-top">
        <button type="button" className="icon-btn" onClick={onDone} aria-label="Stop and save"><Icon name="close" /></button>
        <div className="bar"><i style={{ width: `${(i / list.length) * 100}%` }} /></div>
      </header>
      <div className="stage">
        <p className="ask-line">Do you know this word?</p>
        <Zh className="hero-zh">{w.simplified}</Zh>
        <div className="reveal" aria-live="polite">{shown && <><p className="hero-py"><Pinyin word={w} /></p><p className="hero-en">{w.meaning}</p></>}</div>
      </div>
      <div className="actions">
        {shown ? (
          <><button type="button" className="btn" onClick={() => void next(true)}>I was right</button><button type="button" className="btn quiet" onClick={() => void next(false)}>I was wrong</button></>
        ) : (
          <><button type="button" className="btn" onClick={() => { setShown(true); say(w.simplified); }}>I know it</button><button type="button" className="btn quiet" onClick={() => void next(false)}>Not sure</button></>
        )}
      </div>
    </main>
  );
}
