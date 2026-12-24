import type { AppData } from '../App';
import { course } from '../course';
import { cities, coreSets, lineOf, words, wordsIn, type PackId } from '../content';
import { Icon } from '../ui/parts';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { RouteMap } from '../ui/RouteMap';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function Today({ data }: { data: AppData }) {
  const { plan, trip, cards } = data;
  const reviews = plan.reviews.length, fresh = plan.fresh.length;
  const minutes = Math.max(1, Math.round((plan.reviews.reduce((n, c) => n + (c.settled ? 8 : 16), 0) + fresh * 45) / 60));
  const started = new Set(cards.map((c) => c.wordId)).size;
  const left = words.length - started;
  const parts = [reviews && plural(reviews, 'review'), fresh && plural(fresh, 'new word')].filter(Boolean).join(' and ');
  const untouched = (p: PackId) => wordsIn(p).every((w) => data.status.get(w.id) === 'new');
  const nextSet = coreSets.find((s) => untouched(s.pack));
  const toCheck = [...cities.filter((c) => untouched(c.pack)), ...(nextSet ? [nextSet] : [])];
  const backupDue = started >= 20 && data.days.length >= 3 && Date.now() - (data.settings.lastBackup ?? 0) > 7 * 86_400_000;
  const nextDue = Math.min(...cards.map((c) => c.due));
  return (
    <>
      <LanguageSwitch />
      <header className="top">
        <h1>{trip ? (trip.landed ? course.landed : `${plural(trip.daysLeft, 'day')} until you fly`) : 'Your route'}</h1>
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

      <button type="button" className="btn quiet" onClick={data.drive}>Practise while driving</button>

      <dl className="facts">
        <div><dt>Streak</dt><dd>{plural(data.streak, 'day')}</dd></div>
        <div><dt>Words started</dt><dd>{started} of {words.length}</dd></div>
        {!trip?.landed && <div><dt>Daily pace</dt><dd>{data.perDay ? plural(data.perDay, 'new word') : 'Review only'}</dd></div>}
      </dl>
      {trip?.tooFast && <p className="tip">Learning every travel word before you fly would take more than 20 a day. Pick the pack that matters most in <a href="#/packs">Packs</a> and start there.</p>}

      {backupDue && <p className="tip">Your progress is only on this phone. <a href="#/settings">Save a backup</a> so you can't lose it.</p>}
      {toCheck.length > 0 && (
        <section>
          <h2>Skip what you know</h2>
          <p>Flick through a pack and mark the words you already know, so you only study the gaps.</p>
          <div className="row">
            {toCheck.map((p) => <button key={p.pack} type="button" className={`btn quiet ${lineOf(p.pack)}`} onClick={() => data.place(p.pack)}>{p.topic}</button>)}
          </div>
        </section>
      )}
    </>
  );
}
