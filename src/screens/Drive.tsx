import { useEffect, useRef, useState } from 'react';
import { Rating } from 'ts-fsrs';
import type { AppData } from '../App';
import { course } from '../course';
import { allPacks, lineOf, words, type PackId } from '../content';
import { db, finishDay, saveAnswer, saveSettings } from '../db/db';
import { Drive, type View } from '../drive/drive';
import { missingMB, remove, save, totalMB } from '../drive/files';
import { drillFor, emptyLog, nextRound, practiseAfter, trend, wordDrill, type DriveLog, type Result } from '../drive/lesson';
import type { Strictness } from '../drive/recogniser';
import { Icon, Pinyin, Zh } from '../ui/parts';

type Phase = 'checking' | 'download' | 'ready' | 'running' | 'testing' | 'summary';
const zh = course.id === 'zh';

export function DriveScreen({ data, onDone }: { data: AppData; onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>('checking');
  const [share, setShare] = useState<number | null>(null);
  const [missing, setMissing] = useState(totalMB);
  const [msg, setMsg] = useState('');
  const [pack, setPack] = useState<PackId | ''>('');
  const [view, setView] = useState<View>({ step: 'loading' });
  const [mic, setMic] = useState<Drive['mic']>('on');
  const [test, setTest] = useState<'wait' | 'listen' | 'yes' | 'no'>('wait');
  const [tally, setTally] = useState<Record<Result, number>>({ right: 0, heard: 0, missed: 0 });
  const drive = useRef<Drive | null>(null), abort = useRef<AbortController | null>(null), meter = useRef<HTMLElement>(null);
  const log: DriveLog = data.settings.drive ?? emptyLog;
  const strictness = data.settings.strictness;

  useEffect(() => { void missingMB().then((mb) => { setMissing(mb); setPhase(mb ? 'download' : 'ready'); }); return () => { abort.current?.abort(); drive.current?.stop(); }; }, []);
  useEffect(() => {
    if (phase !== 'running' && phase !== 'testing') return;
    const t = setInterval(() => { if (meter.current) meter.current.style.width = `${(drive.current?.level ?? 0) * 100}%`; }, 80);
    return () => clearInterval(t);
  }, [phase]);

  const download = async () => {
    abort.current = new AbortController(); setShare(0); setMsg('');
    try { await save(setShare, abort.current.signal); setPhase('ready'); }
    catch (e) { if ((e as Error).name !== 'AbortError') setMsg((e as Error).name === 'QuotaExceededError' ? "There isn't enough free space on this phone." : 'The download stopped. Check your connection, then carry on from where it got to.'); }
    setShare(null);
  };

  const begin = () => { const d = new Drive(); d.strictness = strictness; drive.current = d; return d; };
  const start = async (cardsOnly: boolean) => {
    const d = begin(), seen = new Set<string>();
    let current = log, session: { key: string; result: Result }[] = [];
    setTally({ right: 0, heard: 0, missed: 0 }); setView({ step: 'loading' }); setPhase('running');
    try {
      await d.prepare(); setMic(d.mic);
      const saves: Promise<unknown>[] = [];
      await d.run({
        view: setView,
        round: () => {
          let r = nextRound({ cards: data.cards, now: Date.now(), log: current, seen, pack: pack || undefined, cardsOnly });
          if (r.length < 3) { seen.clear(); r = nextRound({ cards: data.cards, now: Date.now(), log: current, seen, pack: pack || undefined, cardsOnly }); }
          r.forEach((x) => seen.add(x.key));
          return r;
        },
        result: (x, r) => {
          session.push({ key: x.key, result: r });
          setTally((t) => ({ ...t, [r]: t[r] + 1 }));
          // Only a right answer without a hint moves a review on. A miss could just be road noise, so it never counts against a word.
          if (r === 'right' && x.word && !x.hint) saves.push(db.cards.get([x.wordId, 'recall']).then((c) => c && c.due <= Date.now() ? saveAnswer(crypto.randomUUID(), x.wordId, 'recall', Rating.Good, new Date()) : undefined));
          current = { ...current, practise: practiseAfter(current.practise, [{ key: x.key, result: r }]) };
          void saveSettings({ drive: current });
        },
        roundDone: (rs) => {
          const n = (k: Result) => rs.filter((r) => r === k).length;
          current = { ...current, rounds: [...current.rounds, { at: Date.now(), right: n('right'), heard: n('heard'), missed: n('missed'), ...(cardsOnly ? { cards: true } : {}) }].slice(-100) };
          void saveSettings({ drive: current });
          if (session.length >= 10) { void finishDay(new Date()); session = []; }
        },
      }, cardsOnly);
      await Promise.all(saves);
    } catch (e) { if (drive.current === d) { console.error(e); setMsg("Drive mode couldn't start. Close the app, open it again and retry."); d.stop(); setPhase('ready'); } }
  };
  const finish = () => { drive.current?.stop(); drive.current = null; void data.refresh(); setPhase(tally.right + tally.heard + tally.missed ? 'summary' : 'ready'); };

  const soundCheck = async () => {
    const d = begin(); setTest('wait'); setPhase('testing'); setMsg('');
    try {
      await d.prepare(); setMic(d.mic);
      if (d.mic === 'on') { const r = await d.soundCheck(wordDrill(words[0]!, true), () => setTest('listen')); if (drive.current === d) setTest(r.right ? 'yes' : 'no'); }
    } catch (e) { console.error(e); if (drive.current === d) setTest('no'); }
    d.stop();
  };

  if (phase === 'checking') return null;
  const micHelp = mic === 'refused'
    ? <p className="tip">Thousand isn't allowed to use the microphone, so it can't mark you. Close the app, open it again and choose Allow when it asks.</p>
    : <p className="tip">The microphone couldn't start, so it can't mark you this time.</p>;

  if (phase === 'running') {
    const d = 'drill' in view ? view.drill : undefined, paused = view.step === 'paused';
    const head = { loading: 'Getting ready', intro: 'Get ready', teach: 'Listen', listen: 'Your turn', answer: 'Listen', right: 'Right', missed: 'Move on', score: 'Round done', waiting: 'Waiting for you', paused: 'Paused' }[view.step];
    const show = d && (view.step === 'answer' || view.step === 'right' || view.step === 'missed');
    return (
      <main className={`screen session drive ${view.step} ${d ? lineOf(d.pack) : ''}`}>
        <div className="session-top">
          <button type="button" className="icon-btn" onClick={finish} aria-label="End Drive mode"><Icon name="close" /></button>
          {mic === 'on' && tally.right + tally.heard + tally.missed > 0 && <p className="drive-tally">{tally.right} of {tally.right + tally.heard + tally.missed} right first time</p>}
        </div>
        <div className="stage" aria-live="polite">
          <h1>{head}</h1>
          {view.step === 'score' ? <p className="hero-en huge">{view.right} right first time</p>
            : d?.card ? (
              <div className={show ? 'flashcard turned' : 'flashcard'} key={d.key}>
                <p className="hero-en huge">{d.en}</p>
                {show && <><p className="flashcard-word"><Zh>{d.say}</Zh></p>{zh && <p className="hero-py"><Pinyin word={d.word!} /></p>}</>}
              </div>
            ) : d && <p className="hero-en huge">{d.en}</p>}
          {show && !d.card && <p className="drive-say"><Zh>{d.say}</Zh></p>}
          {mic === 'on' && <div className="bar meter" aria-hidden="true"><i ref={meter} /></div>}
          {mic !== 'on' && view.step !== 'loading' && micHelp}
        </div>
        <button type="button" className="btn big drive-pause" disabled={view.step === 'loading'} onClick={() => (paused ? drive.current?.resume() : (drive.current?.pause(), setView({ step: 'paused' })))}>{paused ? 'Carry on' : 'Pause'}</button>
      </main>
    );
  }

  if (phase === 'testing') return (
    <main className="screen session">
      <div className="session-top"><button type="button" className="icon-btn" onClick={() => { const d = drive.current; drive.current = null; d?.stop(); setPhase('ready'); }} aria-label="Close sound check"><Icon name="close" /></button></div>
      <div className="stage" aria-live="polite">
        <h1>{mic !== 'on' ? 'No microphone' : { wait: 'Listen', listen: 'Say it now', yes: 'I can hear you', no: "I couldn't make that out" }[test]}</h1>
        {mic !== 'on' ? micHelp : <><p className="drive-say"><Zh>{words[0]!.sentence.zh}</Zh></p><p className="hero-en">{words[0]!.sentence.en}</p><div className="bar meter" aria-hidden="true"><i ref={meter} /></div></>}
        {test === 'no' && <p>Move the phone closer or turn the fan down. If you know you said it right, set marking to Relaxed.</p>}
      </div>
      {(test === 'yes' || test === 'no' || mic !== 'on') && <div className="actions"><button type="button" className="btn big" onClick={() => void soundCheck()}>Try again</button><button type="button" className="btn quiet" onClick={() => setPhase('ready')}>Done</button></div>}
    </main>
  );

  const total = tally.right + tally.heard + tally.missed, scores = [{ name: 'Phrases', ...trend(log.rounds) }, { name: 'Flashcards', ...trend(log.rounds, true) }].filter((t) => t.recent !== null);
  const again = log.practise.map(drillFor).filter((x) => !!x).slice(0, 8);
  const results = (
    <>
      {scores.length > 0 && (
        <section>
          <h2>How you're doing</h2>
          {scores.map((t) => <p key={t.name} className="big-line">{t.name}: <strong>{t.recent}%</strong> right first time lately{t.before !== null && `, ${t.recent! > t.before ? 'up from' : t.recent! < t.before ? 'down from' : 'the same as'} ${t.before}%`}</p>)}
        </section>
      )}
      {again.length > 0 && (
        <section>
          <h2>To practise</h2>
          <p className="muted">These come back first next time.</p>
          <ul className="drive-list">{again.map((x) => <li key={x.key}><Zh>{x.say}</Zh><span>{x.en}</span></li>)}</ul>
        </section>
      )}
    </>
  );

  if (phase === 'summary') return (
    <main className="screen">
      <h1>{tally.right} of {total} right first time</h1>
      <p>{[tally.heard && `${tally.heard} right after hearing it`, tally.missed && `${tally.missed} missed`].filter(Boolean).join(', ') || 'All of them, first try.'}</p>
      {results}
      <button type="button" className="btn big" onClick={onDone}>Done</button>
    </main>
  );

  return (
    <main className="screen">
      <header className="top"><button type="button" className="icon-btn" onClick={onDone} aria-label="Back to Today"><Icon name="back" /></button><h1>Practise out loud</h1></header>
      <p>You hear it in English, say it in {course.name}, and Thousand tells you if you got it. It keeps going by itself until you stop it.</p>
      {phase === 'download' ? (
        <section>
          <h2>{missing < totalMB ? 'Finish setting up' : 'Set up once'}</h2>
          {missing < totalMB ? <p>There {missing === 1 ? 'is' : 'are'} {missing} MB of new files to save on this phone.</p>
            : <p>This saves its voices and listening to your phone, {totalMB} MB in all. After that it works without signal, and your voice never leaves the phone.</p>}
          {share === null ? <button type="button" className="btn big" onClick={() => void download()}>Download on wifi</button> : (
            <><div className="bar" role="progressbar" aria-label="Download" aria-valuenow={Math.round(share * 100)}><i style={{ width: `${share * 100}%` }} /></div>
              <p>{Math.round(share * 100)}% saved. Keep the app open.</p>
              <button type="button" className="link" onClick={() => abort.current?.abort()}>Stop</button></>
          )}
          <p role="status">{msg}</p>
        </section>
      ) : (
        <>
          <section className="start">
            <button type="button" className="btn big" onClick={() => void start(true)}>Flashcards</button>
            <p className="muted">Hear a word in English, say it in {course.name}. Best somewhere quiet.</p>
            <button type="button" className="btn big" onClick={() => void start(false)}>Phrases</button>
            <p className="muted">Say whole sentences and questions. Best for driving.</p>
            <p role="status">{msg}</p>
          </section>
          <section>
          <h2>In the car</h2>
          <ul className="drive-notes">
            <li>Connect the car's Bluetooth and put the phone in its holder, then start before you set off.</li>
            <li>Keep Thousand on the screen. It can't listen while Maps is in front or the phone is locked.</li>
            <li>If traffic needs you, stay quiet. It waits, and nothing counts against you.</li>
            <li>Learner and P1 drivers in South Australia can't use a phone while driving, even hands-free.</li>
          </ul>
          </section>
          {results}
          <section>
            <h2>Options</h2>
            <label className="field">Practise
              <select value={pack} onChange={(e) => setPack(e.target.value as PackId | '')}><option value="">What's due, then travel words</option>{allPacks.map((p) => <option key={p.pack} value={p.pack}>{p.topic}</option>)}</select>
            </label>
            <label className="field">Marking
              <select value={strictness} onChange={(e) => void data.set({ strictness: e.target.value as Strictness })}><option value="relaxed">Relaxed</option><option value="normal">Normal</option><option value="strict">Strict</option></select>
            </label>
            <p className="muted">{zh ? "It checks the sounds you make, but not your tones. Flashcards ask for very short words, such as 书, inside a phrase, because one syllable is hard to hear reliably." : 'Italian marking works best at lower speeds or with a quiet car. On a loud road it can miss a right answer.'}</p>
            <button type="button" className="btn quiet" onClick={() => void soundCheck()}>Sound check while parked</button>
            <button type="button" className="link" onClick={() => void remove().then(() => { setMissing(totalMB); setPhase('download'); })}>Remove the {totalMB} MB download</button>
          </section>
        </>
      )}
    </main>
  );
}
