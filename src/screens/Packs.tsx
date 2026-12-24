import type { AppData } from '../App';
import { cities, coreSets, wordsIn, type PackId } from '../content';
import { Zh } from '../ui/parts';

export function Packs({ data }: { data: AppData }) {
  const info = (pack: PackId) => {
    const ws = wordsIn(pack), ids = new Set(ws.map((w) => w.id));
    return {
      total: ws.length,
      strong: ws.filter((w) => data.status.get(w.id) === 'strong').length,
      started: ws.filter((w) => data.status.get(w.id) !== 'new').length,
      due: data.cards.some((k) => k.due <= Date.now() && ids.has(k.wordId)),
    };
  };
  return (
    <>
      <h1>Packs</h1>
      <p className="muted">Travel packs first. Study them in any order.</p>
      {cities.map((c) => {
        const i = info(c.pack);
        return (
          <section key={c.id} className={`pack line-${c.pack}`}>
            <h2>{c.topic}</h2>
            <p className="muted">{c.city} <Zh>{c.zh}</Zh></p>
            <div className="bar" aria-hidden="true"><i style={{ width: `${data.progress[c.pack] * 100}%` }} /></div>
            <p>{i.started} of {i.total} words started, {i.strong} strong</p>
            <div className="row">
              <button type="button" className="btn" disabled={i.started === i.total && !i.due} onClick={() => data.study(c.pack, true)}>Study words</button>
              <button type="button" className="btn quiet" onClick={() => data.ask(c.pack)}>Practise asking</button>
            </div>
            {i.started < i.total && <button type="button" className="link" onClick={() => data.place(c.pack)}>Mark words I already know</button>}
          </section>
        );
      })}
      <section className="line-core">
        <h2>Everyday words</h2>
        <p className="muted">700 common words, starting with the most basic. Check a set first, then study only the gaps.</p>
        <ul className="set-list">
          {coreSets.map((s) => {
            const i = info(s.pack);
            return (
              <li key={s.pack}>
                <strong>{s.topic}</strong>
                <div className="bar" aria-hidden="true"><i style={{ width: `${data.progress[s.pack] * 100}%` }} /></div>
                <span>{i.started} of {i.total} started, {i.strong} strong</span>
                <div className="links">
                  {(i.started < i.total || i.due) && <button type="button" className="link" onClick={() => data.study(s.pack, true)} aria-label={`Study ${s.topic}`}>Study</button>}
                  {i.started < i.total && <button type="button" className="link" onClick={() => data.place(s.pack)} aria-label={`Check what I know in ${s.topic}`}>Check what I know</button>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
