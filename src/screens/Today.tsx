import type { AppData } from '../App';
import { cities, packs, words } from '../content';
import { Icon } from '../ui/parts';
import { RouteMap } from '../ui/RouteMap';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function Today({ data }: { data: AppData }) {
  const { plan, trip, cards } = data;
  const reviews = plan.reviews.length, fresh = plan.fresh.length;
  const minutes = Math.max(1, Math.round((reviews * 8 + fresh * 45) / 60));
  const started = new Set(cards.map((c) => c.wordId)).size;
  const left = words.length - started;
  const parts = [reviews && plural(reviews, 'review'), fresh && plural(fresh, 'new word')].filter(Boolean).join(' and ');
  const nextDue = Math.min(...cards.map((c) => c.due));
  return (
    <>
      <header className="top">
        <h1>{trip ? (trip.landed ? 'Enjoy China' : `${plural(trip.daysLeft, 'day')} until you fly`) : 'Your route'}</h1>
        <a href="#/settings" className="icon-btn" aria-label="Settings"><Icon name="gear" /></a>
      </header>
      <RouteMap progress={data.progress} plane={trip?.plane} />

      <section className="start">
        {parts ? (
          <>
            <button type="button" className="btn big" onClick={() => data.study()}>Start</button>
            <p>{parts}, about {plural(minutes, 'minute')}{plan.waiting > reviews && `. ${plan.waiting - reviews} more can wait.`}</p>
          </>
        ) : (
          <>
            <p className="done-line">You're done for now.</p>
            {left > 0 && !trip?.landed ? <button type="button" className="btn" onClick={() => data.study(undefined, true)}>Learn 5 more words</button>
              : <p className="muted">Next review {new Date(nextDue).toLocaleString('en-AU', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}</p>}
          </>
        )}
      </section>

      <dl className="facts">
        <div><dt>Streak</dt><dd>{plural(data.streak, 'day')}</dd></div>
        <div><dt>Words started</dt><dd>{started} of {words.length}</dd></div>
        {trip && !trip.landed && <div><dt>Daily pace</dt><dd>{trip.pace ? plural(trip.pace, 'new word') : 'Review only'}</dd></div>}
      </dl>
      {trip?.tooFast && <p className="tip">Learning every travel word before you fly would take more than 20 a day. Pick the pack that matters most in <a href="#/packs">Packs</a> and start there.</p>}

      {packs.some((p) => !cards.some((c) => words.find((w) => w.id === c.wordId)?.pack === p.pack)) && (
        <section>
          <h2>Skip what you know</h2>
          <p>Flick through a pack and mark the words you already know, so you only study the gaps.</p>
          <div className="row">
            {packs.map((p) => <button key={p.pack} type="button" className={`btn quiet line-${p.pack}`} onClick={() => data.place(p.pack)}>{cities.find((c) => c.pack === p.pack)!.topic}</button>)}
          </div>
        </section>
      )}
    </>
  );
}
