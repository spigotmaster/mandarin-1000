import { useRef, useState } from 'react';
import type { AppData } from '../App';
import { course } from '../course';
import { looksLikeParole } from '../db/parole';
import { dayKey } from '../progress/days';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { ParoleImport } from '../ui/ParoleImport';
import { Zh } from '../ui/parts';

const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iPhone = /iPhone|iPad/.test(navigator.userAgent);

export function Welcome({ data }: { data: AppData }) {
  const [date, setDate] = useState('');
  const [parole, setParole] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const today = dayKey(new Date());
  const go = () => data.set({ welcomed: true, ...(date > today ? { tripDate: date, tripSetOn: today } : {}) });
  const read = (text: string) => { setMsg(''); if (looksLikeParole(text)) setParole(text); else setMsg("That isn't a Parole backup. Restore other backups from Settings."); };
  return (
    <main className="screen welcome">
      <LanguageSwitch />
      <Zh className="welcome-zh">{course.welcome}</Zh>
      <h1>Learn the words your trip needs</h1>
      <p>Short daily sessions for people who already know some {course.name}. Learn travel words first, and how to ask for what you want.</p>
      {iPhone && !standalone && (
        <p className="tip"><strong>Add it to your home screen first.</strong> Tap Share, then Add to Home Screen, and open it from there. Progress made in this Safari tab stays in this tab.</p>
      )}
      <label className="field">When do you fly? <span className="muted">You can leave this empty.</span>
        <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
      </label>
      {course.id === 'it' && (parole
        ? <ParoleImport text={parole} onDone={(m) => { setParole(null); setMsg(m); }} />
        : <button type="button" className="link" onClick={() => file.current?.click()}>Bring my progress from Parole</button>)}
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(read); }} />
      {msg && <p role="status">{msg}</p>}
      <button type="button" className="btn" onClick={go}>Get started</button>
    </main>
  );
}
