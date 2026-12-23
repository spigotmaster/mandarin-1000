import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { packs, PLANNED_TRAVEL_WORDS, words, type PackId, type Word } from './content';
import { db, defaults, loadSettings, saveSettings, type CardRow, type Settings } from './db/db';
import { dayKey, streak, tripPlan, type Trip } from './progress/days';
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
import { Welcome } from './screens/Welcome';

export interface AppData {
  settings: Settings;
  set: (s: Partial<Settings>) => Promise<void>;
  cards: CardRow[];
  status: Map<number, Status>;
  progress: Record<PackId, number>;
  days: string[];
  streak: number;
  trip?: Trip;
  plan: Plan;
  refresh: () => Promise<void>;
  study: (pack?: PackId, extra?: boolean) => void;
  ask: (pack: PackId) => void;
  place: (pack: PackId) => void;
  openWord: (w: Word) => void;
}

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
  const { offlineReady: [offlineReady], needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();

  const refresh = useCallback(async () => {
    const [s, c, d] = await Promise.all([loadSettings(), db.cards.toArray(), db.days.toArray()]);
    configureSound(s);
    setSettings(s); setCards(c); setDays(d.map((x) => x.day)); setNow(new Date());
  }, []);

  useEffect(() => {
    refresh().then(() => setReady(true), () => setFailed(true));
    void navigator.storage?.persist?.();
    const onHash = () => setTab(fromHash());
    const onShow = () => document.visibilityState === 'visible' && setNow(new Date());
    addEventListener('hashchange', onHash);
    document.addEventListener('visibilitychange', onShow);
    return () => { removeEventListener('hashchange', onHash); document.removeEventListener('visibilitychange', onShow); };
  }, [refresh]);
  useEffect(() => { scrollTo(0, 0); }, [tab, settings.welcomed, session, placing]);

  const set = useCallback(async (s: Partial<Settings>) => { await saveSettings(s); await refresh(); }, [refresh]);

  const data = useMemo<AppData>(() => {
    const today = dayKey(now);
    const status = statuses(cards);
    const started = new Set(cards.map((c) => c.wordId));
    const trip = settings.tripDate
      ? tripPlan({ today, tripDate: settings.tripDate, setOn: settings.tripSetOn ?? today, unknown: PLANNED_TRAVEL_WORDS - started.size, studied: days })
      : undefined;
    const perDay = trip ? trip.pace : settings.goal;
    const begin = (items: Item[]) => { if (items.length) { unlock(); setSession({ items, key: Date.now() }); } };
    return {
      settings, set, cards, status, days, trip, refresh,
      progress: Object.fromEntries(packs.map((p) => [p.pack, packProgress(p.pack, status)])) as Record<PackId, number>,
      streak: streak(days, today),
      plan: plan({ cards, now, today, perDay }),
      study: (pack, extra) => begin(buildQueue(plan({ cards, now: new Date(), today, perDay, pack, extra }), started, canHear(), pack)),
      ask: (pack) => begin(askItems(new Set(words.map((w) => w.id)), pack)),
      place: (pack) => { unlock(); setPlacing(pack); },
      openWord: setWord,
    };
  }, [cards, days, settings, now, refresh, set]);

  if (failed) return <main className="screen"><h1>Your progress couldn't be opened</h1><p>Close the app and open it again. If this keeps happening, turn off Private Browsing.</p></main>;
  if (!ready) return null;
  if (!settings.welcomed) return <Welcome data={data} />;
  if (placing) return <Placement pack={placing} data={data} onDone={() => { setPlacing(null); void refresh(); }} />;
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
