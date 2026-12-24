import { useState } from 'react';
import type { AppData } from '../App';
import { topicOf, wordsIn, type PackId } from '../content';
import { markKnown } from '../db/db';
import { Icon, Zh } from '../ui/parts';

const PAGE = 10;

/** For everyday words most learners already know: tap only the ones you don't. */
export function QuickCheck({ pack, data, onDone }: { pack: PackId; data: AppData; onDone: () => void }) {
  const [list] = useState(() => wordsIn(pack).filter((w) => data.status.get(w.id) === 'new'));
  const [page, setPage] = useState(0);
  const [unsure, setUnsure] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const shown = list.slice(page * PAGE, (page + 1) * PAGE);

  const next = async () => {
    if (busy) return;
    setBusy(true);
    // Everyday words are confirmed after the trip, so they don't crowd out travel words.
    await markKnown(shown.filter((w) => !unsure.has(w.id)).map((w) => w.id), new Date(), data.trip && !data.trip.landed ? data.trip.daysLeft + 14 : 21);
    setPage(page + 1); setBusy(false); scrollTo(0, 0);
  };
  const toggle = (id: number) => setUnsure((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  if (!shown.length) return (
    <main className="screen session finish">
      <h1>{list.length - unsure.size} words you can skip</h1>
      <p>{unsure.size ? `${unsure.size} from ${topicOf(pack)} will be taught.` : `You know everything in ${topicOf(pack)}.`} The ones you know come back now and then to check they've stuck.</p>
      <button type="button" className="btn big" onClick={onDone}>Done</button>
    </main>
  );
  return (
    <main className="screen session line-core">
      <header className="session-top">
        <button type="button" className="icon-btn" onClick={onDone} aria-label="Stop. Finished pages are saved."><Icon name="close" /></button>
        <div className="bar"><i style={{ width: `${((page * PAGE) / list.length) * 100}%` }} /></div>
      </header>
      <h1>Tap any you don't know</h1>
      <div className="check-grid">
        {shown.map((w) => (
          <button key={w.id} type="button" aria-pressed={unsure.has(w.id)} onClick={() => toggle(w.id)}>
            <Zh>{w.simplified}</Zh>{unsure.has(w.id) && <small>{w.pinyin}<br />{w.meaning}</small>}
          </button>
        ))}
      </div>
      <div className="actions"><button type="button" className="btn" onClick={() => void next()}>{shown.some((w) => unsure.has(w.id)) ? 'I know the rest' : 'I know all of these'}</button></div>
    </main>
  );
}
