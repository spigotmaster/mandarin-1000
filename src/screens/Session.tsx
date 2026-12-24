import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData } from '../App';
import { course } from '../course';
import { allPacks, blanked, checkTyped, cities, lineOf, markTone, plainPinyin, questions, short, spoken, topicOf, wordById, words, type PackId, type Word } from '../content';
import { db, finishDay, introduce, saveAnswer } from '../db/db';
import { packProgress, statuses } from '../progress/status';
import { toRating } from '../schedule/schedule';
import { articleChoices, choices, gapChoices, itemWord, requeue, shuffle, toneChoices, type Item } from '../session/queue';
import { Icon, Pinyin, Play, Zh } from '../ui/parts';
import { Postcard, type Card as PostcardInfo } from '../ui/Postcard';
import { canHear, chime, hush, say } from '../ui/sound';

interface Result { ok: boolean; hint: boolean }
const MAX_TRIES = 4;
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

export function Session({ items, data, onDone }: { items: Item[]; data: AppData; onDone: () => void }) {
  const [queue, setQueue] = useState(items);
  const [done, setDone] = useState(0);
  const [turn, setTurn] = useState(0);
  const [over, setOver] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const busy = useRef(false);
  const item = queue[0];
  const bar = useRef(0);
  bar.current = Math.max(bar.current, done / Math.max(1, done + queue.length));

  const step = useCallback((rest: Item[]) => {
    setDone((d) => d + 1);
    setTurn((t) => t + 1);
    setQueue(rest);
    if (!rest.length) {
      void finishDay(new Date()).then(() => { chime.done(); setOver(true); }, () => setSaveFailed(true));
    }
  }, []);

  /** Runs once per item, saving before moving on. */
  const settle = async (r?: Result) => {
    if (busy.current || !item) return;
    busy.current = true;
    hush();
    const rest = queue.slice(1);
    try {
      if (item.kind === 'intro') { await introduce(item.word.id, new Date()); step(rest); }
      else if (item.kind === 'ask') {
        const id = itemWord(item);
        // Asking only counts towards a word that has reached the "say it" stage.
        if (await db.cards.get([id, 'recall'])) await saveAnswer(newId(), id, 'recall', toRating(r!.ok, r!.hint), new Date());
        step(rest);
      } else {
        const row = await saveAnswer(newId(), item.word.id, item.skill, toRating(r!.ok, r!.hint), new Date());
        const again = row && !row.settled && item.tries < MAX_TRIES;
        step(again ? requeue(rest, { ...item, tries: item.tries + 1, form: item.form === 'type' ? 'type' : 'meaning' }, r!.ok ? 6 : 3) : rest);
      }
    } catch { setSaveFailed(true); }
    busy.current = false;
  };

  if (saveFailed) return (
    <main className="screen session finish"><h1>That answer wasn't saved</h1><p>Your phone may be low on space. Everything before it is safe.</p><button type="button" className="btn big" onClick={onDone}>Back to Today</button></main>
  );
  if (over) return <Finish data={data} onDone={onDone} />;
  if (!item) return null;
  const pack = item.kind === 'ask' ? item.question.pack : item.word.pack;
  return (
    <main className={`screen session ${lineOf(pack)}`}>
      <header className="session-top">
        <button type="button" className="icon-btn" onClick={() => { hush(); onDone(); }} aria-label="Stop. Your answers are saved."><Icon name="close" /></button>
        <div className="bar" role="progressbar" aria-label="Session" aria-valuenow={Math.round(bar.current * 100)}><i style={{ width: `${bar.current * 100}%` }} /></div>
      </header>
      {item.kind === 'intro' ? <Intro key={turn} word={item.word} onNext={() => void settle()} />
        : item.kind === 'ask' ? <Ask key={turn} item={item} onNext={(r) => void settle(r)} />
        : item.form === 'type' ? <TypeIt key={turn} word={item.word} onNext={(r) => void settle(r)} />
        : <Choose key={turn} item={item} onNext={(r) => void settle(r)} />}
    </main>
  );
}

function Intro({ word, onNext }: { word: Word; onNext: () => void }) {
  useEffect(() => { say(spoken(word)); }, [word]);
  return (
    <>
      <div className="stage">
        <p className="ask-line">New word</p>
        <Zh className="hero-zh">{word.simplified}</Zh>
        <p className="hero-py"><Pinyin word={word} /> <Play text={spoken(word)} /></p>
        <p className="hero-en">{word.meaning}</p>
        <Example word={word} />
      </div>
      <div className="actions"><button type="button" className="btn" onClick={onNext}>Continue</button></div>
    </>
  );
}

const Example = ({ word }: { word: Word }) => (
  <div className="example">
    <p><Zh>{word.sentence.zh}</Zh> <Play text={word.sentence.zh} label="Play sentence" /></p>
    {word.sentence.pinyin && <p className="muted">{word.sentence.pinyin}</p>}
    <p>{word.sentence.en}</p>
  </div>
);

function Feedback({ ok, title, children, onNext }: { ok: boolean; title?: string; children: ReactNode; onNext: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { (ok ? chime.right : chime.wrong)(); ref.current?.focus({ preventScroll: true }); }, [ok]);
  return (
    <div className={`feedback ${ok ? 'ok' : 'no'}`} role="status">
      <h2>{title ?? (ok ? 'Correct' : 'Not this time')}</h2>
      {children}
      <button ref={ref} type="button" className="btn" onClick={onNext}>Continue</button>
    </div>
  );
}
const Answer = ({ word }: { word: Word }) => (
  <p className="answer"><Zh>{word.simplified}</Zh> <Pinyin word={word} /> <span>{word.meaning}</span></p>
);

type CardItem = Extract<Item, { kind: 'card' }>;

function Choose({ item, onNext }: { item: CardItem; onNext: (r: Result) => void }) {
  const { word, skill, form } = item;
  const [hint, setHint] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [heard] = useState(canHear);
  const options = useMemo(() => {
    if (form === 'tone') return toneChoices(word).map((s) => ({ node: s.map(markTone).join('') as ReactNode, ok: s.join() === word.syllables.join() }));
    if (form === 'article') return articleChoices().map((x) => ({ node: x as ReactNode, ok: x === word.article }));
    const by = (w: Word) => (form === 'gap' ? w.simplified : w.meaning);
    const list = form === 'gap' ? gapChoices(word) : choices(word, by);
    return list.map((w) => ({ node: form === 'gap' ? <Zh>{w.simplified}</Zh> : w.meaning, ok: w.id === word.id }));
  }, [word, form]);
  useEffect(() => { if (skill === 'listen') say(spoken(word)); }, [word, skill]);

  const pick = (i: number) => { if (picked === null) { setPicked(i); if (skill === 'read') say(form === 'gap' ? word.sentence.zh : spoken(word)); } };
  const ok = picked !== null && options[picked]!.ok;
  const prompt = form === 'tone' ? 'Which tones did you hear?' : form === 'article' ? 'Which article goes with this?' : form === 'gap' ? 'Fill the gap' : skill === 'listen' ? 'What did you hear?' : 'What does this mean?';
  return (
    <>
      <div className="stage">
        <p className="ask-line">{prompt}</p>
        {skill === 'listen' ? (heard ? <Play text={spoken(word)} big /> : <><p className="hero-py">{word.pinyin || word.simplified}</p><p className="muted">There's no {course.name} voice on this phone, so here it is in writing.</p></>)
          : form === 'gap' ? <><p className="gap-line"><Zh>{blanked(word)}</Zh></p><p>{word.sentence.en}</p></>
          : <Zh className="hero-zh">{word.simplified}</Zh>}
        {course.id === 'zh' && skill === 'read' && form === 'meaning' && picked === null && (hint ? <p className="hero-py"><Pinyin word={word} /></p> : <button type="button" className="link" onClick={() => setHint(true)}>Show pinyin</button>)}
      </div>
      <div className={form === 'meaning' ? 'options' : 'options two'}>
        {options.map((o, i) => (
          <button key={i} type="button" disabled={picked !== null} onClick={() => pick(i)}
            className={`option ${picked === null ? '' : o.ok ? 'right' : i === picked ? 'wrong' : 'faded'}`}>{o.node}</button>
        ))}
      </div>
      {picked !== null && <Feedback ok={ok} onNext={() => onNext({ ok, hint })}><Answer word={word} /></Feedback>}
    </>
  );
}

const near = (a: string, b: string) => {
  if (Math.abs(a.length - b.length) > 1 || b.length < 4) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
};

function TypeIt({ word, onNext }: { word: Word; onNext: (r: Result) => void }) {
  const [text, setText] = useState('');
  const [hint, setHint] = useState(false);
  const [nudge, setNudge] = useState<string | null>(null);
  const nudged = useRef(false);
  const [ok, setOk] = useState<boolean | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const finish = (v: boolean) => { setOk(v); input.current?.blur(); say(spoken(word)); };
  const check = () => {
    const t = text.trim();
    if (!t || ok !== null) return;
    const r = checkTyped(t, word);
    if (r === 'same') return finish(true);
    if (r) { setText(''); return setNudge(`${r.other.simplified} means something similar. Try another word.`); }
    const a = plainPinyin(t);
    if (!nudged.current && a && near(a, plainPinyin(course.id === 'zh' ? word.pinyin : word.simplified))) { nudged.current = true; return setNudge('Very close. Check your spelling.'); }
    finish(false);
  };
  return (
    <>
      <div className="stage">
        <p className="ask-line">Say it, then type it</p>
        <p className="hero-en huge">{word.meaning}</p>
        <form onSubmit={(e) => { e.preventDefault(); check(); }}>
          <input ref={input} className="type-in" value={text} onChange={(e) => { setText(e.target.value); setNudge(null); }} readOnly={ok !== null}
            placeholder={course.typeHint} aria-label={`${course.name} for ${word.meaning}`} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="done" />
        </form>
        <div className="reveal" aria-live="polite">
          {nudge && ok === null ? <p>{nudge}</p>
            : hint ? <p>It has {word.simplified.length} {course.id === 'zh' ? 'character' : 'letter'}{word.simplified.length === 1 ? '' : 's'} and starts with <Zh>{word.simplified[0]}</Zh></p>
            : ok === null && <button type="button" className="link" onClick={() => setHint(true)}>Give me a hint</button>}
        </div>
      </div>
      {ok === null ? (
        <div className="actions">
          <button type="button" className="btn" disabled={!text.trim()} onClick={check}>Check</button>
          <button type="button" className="btn quiet" onClick={() => finish(false)}>I don't know</button>
        </div>
      ) : <Feedback ok={ok} onNext={() => onNext({ ok, hint })}><Answer word={word} /></Feedback>}
    </>
  );
}

function Ask({ item, onNext }: { item: Extract<Item, { kind: 'ask' }>; onNext: (r: Result) => void }) {
  const { question: q, fill } = item;
  const f = q.fills[fill]!;
  const word = wordById.get(f.wordId)!;
  const zh = q.patternZh.replaceAll('{w}', f.text ?? word.simplified);
  const pyRaw = q.patternPinyin.replaceAll('{p}', word.pinyin);
  const py = pyRaw.charAt(0).toUpperCase() + pyRaw.slice(1);
  const [stage, setStage] = useState<'say' | 'compare' | 'reply'>('say');
  const [said, setSaid] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [heard] = useState(canHear);
  const options = useMemo(() => shuffle([q.reply.en, ...shuffle(questions.filter((x) => x.pack === q.pack && x.reply.en !== q.reply.en).map((x) => x.reply.en)).slice(0, 2)]), [q]);
  const right = picked !== null && options[picked] === q.reply.en;

  if (stage !== 'reply') return (
    <>
      <div className="stage">
        <p className="ask-line">Say this out loud in {course.name}</p>
        <p className="hero-en huge">{q.situation.replace('{e}', f.en)}</p>
        {stage === 'compare' && <div className="example pop"><p className="ask-zh"><Zh>{zh}</Zh> <Play text={zh} /></p>{py && <p className="muted">{py}</p>}</div>}
      </div>
      <div className="actions">
        {stage === 'say' ? <button type="button" className="btn" onClick={() => { setStage('compare'); say(zh); }}>Show answer</button> : (
          <>
            <button type="button" className="btn" onClick={() => { setSaid(true); setStage('reply'); say(q.reply.zh); }}>I said that</button>
            <button type="button" className="btn quiet" onClick={() => { setSaid(false); setStage('reply'); say(q.reply.zh); }}>Not quite</button>
          </>
        )}
      </div>
    </>
  );
  return (
    <>
      <div className="stage">
        <p className="ask-line">They answer. What did they say?</p>
        {heard ? <Play text={q.reply.zh} big /> : <p className="ask-zh"><Zh>{q.reply.zh}</Zh></p>}
      </div>
      <div className="options">
        {options.map((o, i) => (
          <button key={i} type="button" disabled={picked !== null} onClick={() => setPicked(i)}
            className={`option ${picked === null ? '' : o === q.reply.en ? 'right' : i === picked ? 'wrong' : 'faded'}`}>{o}</button>
        ))}
      </div>
      {picked !== null && <Feedback ok={right} onNext={() => onNext({ ok: said, hint: false })}><p className="answer"><Zh>{q.reply.zh}</Zh> <span>{q.reply.en}</span></p></Feedback>}
    </>
  );
}

function Finish({ data, onDone }: { data: AppData; onDone: () => void }) {
  const [after, setAfter] = useState<{ moved: Word[]; now: Record<string, number> } | null>(null);
  const [grown, setGrown] = useState(false);
  const [card, setCard] = useState<PostcardInfo | null>(null);
  useEffect(() => {
    void db.cards.toArray().then((cards) => {
      const st = statuses(cards);
      const strong = (m: Map<number, string>) => words.filter((w) => m.get(w.id) === 'strong').length;
      const done = cities.find((c) => packProgress(c.pack, st) === 1 && data.progress[c.pack] < 1);
      const hundred = Math.floor(strong(st) / 100);
      if (done) setCard({ kind: 'city', city: done });
      else if (hundred > Math.floor(strong(data.status) / 100)) setCard({ kind: 'words', count: hundred * 100 });
      setAfter({
        moved: words.filter((w) => st.get(w.id) !== data.status.get(w.id)),
        now: Object.fromEntries(allPacks.map((c) => [c.pack, packProgress(c.pack, st)])),
      });
      setTimeout(() => setGrown(true), 80);
    });
  }, [data.status, data.progress]);
  const touched = allPacks.filter((c) => after && after.now[c.pack] !== data.progress[c.pack]);
  const cityOf = (p: PackId) => cities.find((c) => c.pack === p);
  return (
    <main className="screen session finish">
      <h1>Session finished</h1>
      {after && after.moved.length > 0 ? (
        <>
          <p>{after.moved.length} {after.moved.length === 1 ? 'word' : 'words'} moved forward.</p>
          <div className="wall">{after.moved.map((w, i) => <span key={w.id} className={`tile ${lineOf(w.pack)} ${grown ? 'learning' : 'new'}`} style={{ transitionDelay: `${i * 70}ms` }}><Zh>{short(w)}</Zh></span>)}</div>
        </>
      ) : <p>Your words are a little stronger.</p>}
      {touched.map((c) => (
        <div key={c.pack} className={`grow ${lineOf(c.pack)}`}>
          <p>{cityOf(c.pack) ? <>{cityOf(c.pack)!.city} <Zh>{cityOf(c.pack)!.zh}</Zh></> : topicOf(c.pack)}<span>{Math.round(after!.now[c.pack]! * 100)}%</span></p>
          <div className="bar"><i style={{ width: `${(grown ? after!.now[c.pack]! : data.progress[c.pack]) * 100}%` }} /></div>
        </div>
      ))}
      {card && <Postcard card={card} />}
      <button type="button" className="btn big" onClick={onDone}>Done</button>
    </main>
  );
}
