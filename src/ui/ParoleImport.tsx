import { useEffect, useRef, useState } from 'react';
import { course, switchTo } from '../course';
import { importedMessage, importParole } from '../db/parole';

/** Confirms, then adds an old Parole backup. Only Italian can take one. */
export function ParoleImport({ text, onDone }: { text: string; onDone: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'center' }); }, []);
  const add = async () => {
    setBusy(true);
    try { onDone(importedMessage(await importParole(text))); } catch (e) { onDone((e as Error).message || "That backup couldn't be read, so nothing was changed."); }
  };
  if (course.id !== 'it') return (
    <div className="tip" ref={box}><p>This is an Italian backup from Parole. Switch to Italian, then choose the file again.</p>
      <div className="row"><button type="button" className="btn" onClick={() => switchTo('it')}>Switch to Italian</button><button type="button" className="btn quiet" onClick={() => onDone('')}>Cancel</button></div></div>
  );
  return (
    <div className="tip" ref={box}><p>This is a backup from Parole. It adds your old words and review dates to Italian. Words you've already started here keep their progress.</p>
      <div className="row"><button type="button" className="btn" disabled={busy} onClick={() => void add()}>Add my Parole words</button><button type="button" className="btn quiet" disabled={busy} onClick={() => onDone('')}>Cancel</button></div></div>
  );
}
