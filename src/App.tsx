import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { allPacks, travelWords, words, type PackId, type Word } from './content';
import { db, defaults, loadSettings, saveSettings, type CardRow, type Settings } from './db/db';
import { dayKey, daysBetween, REVIEW_ONLY_DAYS, streak, tripPlan, type Trip } from './progress/days';
import { packProgress, statuses, type Status } from './progress/status';
import { askItems, buildQueue, plan, type Item, type Plan } from './session/queue';
import { canHear, configureSound, unlock } from './ui/sound';
import { Icon } from './ui/parts';
import { Today } from './screens/Today';
import { Packs } from './screens/Packs';
import { Words } from './screens/Words';
import { Progress } from './screens/Progress';
import { SettingsScreen } from './screens/Settings';
import { Session } from './screens/Session';
import { Placement } from './screens/Placement';
import { QuickCheck } from './screens/QuickCheck';
import { Welcome } from './screens/Welcome';

const DriveScreen = lazy(() => import('./screens/Drive').then((m) => ({ default: m.DriveScreen })));

export interface AppData {
  settings: Settings;
  set: (s: Partial<Settings>) => Promise<void>;
  cards: CardRow[];
  status: Map<number, Status>;
  progress: Record<PackId, number>;
  days: string[];
  streak: number;
  trip?: Trip;
  perDay: number;
  plan: Plan;
  refresh: () => Promise<void>;
  updateReady: boolean;
  update: () => void;
  checkUpdate: () => Promise<'new' | 'none' | 'failed'>;
  study: (pack?: PackId, extra?: boolean) => void;
  ask: (pack: PackId) => void;
  drive: () => void;
  place: (pack: PackId) => void;
  openWord: (w: Word) => void;
}

const AFTER_TRIP = 30; // days of light review before normal learning picks up again

type Tab = 'today' | 'packs' | 'words' | 'progress' | 'settings';
const tabs: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'packs', label: 'Packs' }, { id: 'words', label: 'Words' }, { id: 'progress', label: 'Progress' },
];
const fromHash = (): Tab => {
  const t = location.hash.replace('#/', '') as Tab;
  return [...tabs.map((x) => x.id), 'settings'].includes(t) ? t : 'today';
};

export function App() {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [settings, setSettings] = useState(defaults);
  const [cards, setCards] = useState<CardRow[]>([]);
  const [days, setDays] = useState<string[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [tab, setTab] = useState<Tab>(fromHash);
  const [session, setSession] = useState<{ items: Item[]; key: number } | null>(null);
  const [placing, setPlacing] = useState<PackId | null>(null);
  const [word, setWord] = useState<Word | null>(null);
  const [driving, setDriving] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const { offlineReady: [offlineReady], needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({ onRegisteredSW: (_, r) => { registration.current = r; } });

  /** iPhone keeps a home screen app open for days, so it has to look for new versions itself. */
  const checkUpdate = useCallback(async () => {
    const r = registration.current;
    if (!r) return 'failed' as const;
    try { await r.update(); return r.installing || r.waiting ? ('new' as const) : ('none' as const); } catch { return 'failed' as const; }
  }, []);

  const refresh = useCallback(async () => {
    const [s, c, d] = await Promise.all([loadSettings(), db.cards.toArray(), db.days.toArray()]);
    configureSound(s);
    setSettings(s); setCards(c); setDays(d.map((x) => x.day)); setNow(new Date());
  }, []);

  useEffect(() => {
    refresh().then(() => setReady(true), () => setFailed(true));
    void navigator.storage?.persist?.();
    const onHash = () => setTab(fromHash());
    const onShow = () => { if (document.visibilityState === 'visible') { setNow(new Date()); void checkUpdate(); } };
    addEventListener('hashchange', onHash);
    document.addEventListener('visibilitychange', onShow);
    return () => { removeEventListener('hashchange', onHash); document.removeEventListener('visibilitychange', onShow); };
  }, [refresh, checkUpdate]);
  useEffect(() => { scrollTo(0, 0); }, [tab, settings.welcomed, session, placing, driving]);

  const set = useCallback(async (s: Partial<Settings>) => { await saveSettings(s); await refresh(); }, [refresh]);

  const data = useMemo<AppData>(() => {
    const today = dayKey(now);
    const status = statuses(cards);
    const started = new Set(cards.map((c) => c.wordId));
    const travelLeft = travelWords.filter((w) => !started.has(w.id)).length;
    const trip = settings.tripDate && daysBetween(settings.tripDate, today) <= AFTER_TRIP
      ? tripPlan({ today, tripDate: settings.tripDate, setOn: settings.tripSetOn ?? today, unknown: travelLeft, studied: days })
      : undefined;
    // Once every travel word is under way, everyday words fill the days left. The last days are for review.
    const perDay = !trip ? settings.goal : trip.pace || (travelLeft === 0 && trip.daysLeft > REVIEW_ONLY_DAYS ? settings.goal : 0);
    const begin = (items: Item[]) => { if (items.length) { unlock(); setSession({ items, key: Date.now() }); } };
    return {
      settings, set, cards, status, days, trip, refresh, perDay, checkUpdate,
      updateReady: needRefresh, update: () => void updateServiceWorker(true),
      progress: Object.fromEntries(allPacks.map((p) => [p.pack, packProgress(p.pack, status)])) as Record<PackId, number>,
      streak: streak(days, today),
      plan: plan({ cards, now, today, perDay }),
      study: (pack, extra) => begin(buildQueue(plan({ cards, now: new Date(), today, perDay, pack, extra }), started, canHear(), pack)),
      ask: (pack) => begin(askItems(new Set(words.map((w) => w.id)), pack)),
      drive: () => setDriving(true),
      place: (pack) => { unlock(); setPlacing(pack); },
      openWord: setWord,
    };
  }, [cards, days, settings, now, refresh, set, checkUpdate, needRefresh, updateServiceWorker]);

  if (failed) return <main className="screen"><h1>Your progress couldn't be opened</h1><p>Close the app and open it again. If this keeps happening, turn off Private Browsing.</p></main>;
  if (!ready) return null;
  if (!settings.welcomed) return <Welcome data={data} />;
  const placed = () => { setPlacing(null); void refresh(); };
  if (placing) return placing.startsWith('core') ? <QuickCheck pack={placing} data={data} onDone={placed} /> : <Placement pack={placing} data={data} onDone={placed} />;
  if (driving) return <Suspense fallback={null}><DriveScreen data={data} onDone={() => { setDriving(false); void refresh(); }} /></Suspense>;
  if (session) return <Session key={session.key} items={session.items} data={data} onDone={() => { setSession(null); void refresh(); }} />;

  return (
    <>
      <main className="screen">
        {needRefresh && <button type="button" className="notice" onClick={() => void updateServiceWorker(true)}>A new version is ready. Tap to update.</button>}
        {tab === 'today' && <Today data={data} />}
        {tab === 'packs' && <Packs data={data} />}
        {tab === 'words' && <Words data={data} word={word} setWord={setWord} />}
        {tab === 'progress' && <Progress data={data} word={word} setWord={setWord} />}
        {tab === 'settings' && <SettingsScreen data={data} justSaved={offlineReady} />}
      </main>
      <nav className="tabs" aria-label="Main">
        {tabs.map((t) => (
          <a key={t.id} href={`#/${t.id}`} aria-current={tab === t.id ? 'page' : undefined}><Icon name={t.id} />{t.label}</a>
        ))}
      </nav>
    </>
  );
}
