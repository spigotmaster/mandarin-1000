import type { AppData } from '../App';
import { cities, wordsIn } from '../content';
import { Zh } from '../ui/parts';

export function Packs({ data }: { data: AppData }) {
  return (
    <>
      <h1>Packs</h1>
      <p className="muted">Study them in any order.</p>
      {cities.filter((c) => c.pack).map((c) => {
        const pack = c.pack!;
        const ws = wordsIn(pack);
        const strong = ws.filter((w) => data.status.get(w.id) === 'strong').length;
        const started = ws.filter((w) => data.status.get(w.id) !== 'new').length;
        const due = data.cards.some((k) => k.due <= Date.now() && ws.some((w) => w.id === k.wordId));
        return (
          <section key={c.id} className={`pack line-${pack}`}>
            <h2>{c.topic}</h2>
            <p className="muted">{c.city} <Zh>{c.zh}</Zh></p>
            <div className="bar" role="img" aria-label={`${started} started, ${strong} strong, out of ${ws.length}`}><i style={{ width: `${data.progress[pack] * 100}%` }} /></div>
            <p>{started} of {ws.length} words started, {strong} strong</p>
            <div className="row">
              <button type="button" className="btn" disabled={started === ws.length && !due} onClick={() => data.study(pack, true)}>Study words</button>
              <button type="button" className="btn quiet" onClick={() => data.ask(pack)}>Practise asking</button>
            </div>
            {started < ws.length && <button type="button" className="link" onClick={() => data.place(pack)}>Mark words I already know</button>}
          </section>
        );
      })}
      <h2>Still to come</h2>
      <ul className="later-list">
        {cities.filter((c) => !c.pack).map((c) => <li key={c.id}>{c.topic}<span className="muted">{c.city} <Zh>{c.zh}</Zh></span></li>)}
      </ul>
    </>
  );
}
