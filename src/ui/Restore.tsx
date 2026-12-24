import { useRef, useState } from 'react';
import type { AppData } from '../App';
import { course, courses, switchTo } from '../course';
import { backupCourses, importBackup } from '../db/db';
import { looksLikeParole } from '../db/parole';
import { ParoleImport } from './ParoleImport';

/** Picks a backup file, says what it will replace, and restores it. */
export function Restore({ data, label, className }: { data: AppData; label: string; className: string }) {
  const [text, setText] = useState<string | null>(null);
  const [names, setNames] = useState('');
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const parole = text !== null && looksLikeParole(text);
  const read = (t: string) => {
    setMsg('');
    if (looksLikeParole(t)) {
      if (course.id === 'it') setText(t); else setMsg("That's a Parole backup. Switch to Italian first, then restore it.");
      return;
    }
    try { setNames(backupCourses(t).map((c) => courses[c].name).join(' and ')); setText(t); } catch (e) { setText(null); setMsg((e as Error).message); }
  };
  const restore = async () => {
    try {
      const done = await importBackup(text!);
      if (!data.settings.welcomed && !done.some((d) => d.course === course.id)) return switchTo(done[0]!.course); // open the language they were learning
      setMsg(`Restored ${done.map((d) => `${d.words} ${courses[d.course].name} words`).join(' and ')}.`);
      await data.refresh();
    } catch (e) { setMsg((e as Error).message); }
    setText(null);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => file.current?.click()}>{label}</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(read); }} />
      {parole && <ParoleImport text={text} onDone={(m) => { setText(null); setMsg(m); void data.refresh(); }} />}
      {text !== null && !parole && (
        <div className="tip"><p>This backup has your {names} progress. It replaces any {names} progress on this phone.</p>
          <div className="row"><button type="button" className="btn" onClick={() => void restore()}>Restore it</button><button type="button" className="btn quiet" onClick={() => setText(null)}>Cancel</button></div></div>
      )}
      {msg && <p role="status">{msg}</p>}
    </>
  );
}
