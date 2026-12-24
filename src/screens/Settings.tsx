import { useEffect, useRef, useState } from 'react';
import type { AppData } from '../App';
import { exportBackup, importBackup } from '../db/db';
import { course } from '../course';
import { looksLikeParole } from '../db/parole';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { ParoleImport } from '../ui/ParoleImport';
import { dayKey } from '../progress/days';
import { Icon } from '../ui/parts';
import { canHear, chime, configureSound, say, unlock } from '../ui/sound';

export function SettingsScreen({ data, justSaved }: { data: AppData; justSaved: boolean }) {
  const { settings: s, set } = data;
  const [msg, setMsg] = useState('');
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const today = dayKey(new Date());
  useEffect(() => { void navigator.serviceWorker?.getRegistration().then((r) => setOffline(!!r?.active)); }, [justSaved]);

  const backup = async () => {
    const f = new File([await exportBackup()], `thousand-${course.name.toLowerCase()}-${today}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(f); a.download = f.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      await set({ lastBackup: Date.now() });
      setMsg('Backup saved.');
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg("The backup couldn't be saved. Try again."); }
  };
  const restore = async () => {
    try { const n = await importBackup(pending!); await data.refresh(); setMsg(`Restored progress for ${n} words.`); }
    catch (e) { setMsg((e as Error).message); }
    setPending(null);
  };

  return (
    <>
      <header className="top"><a href="#/today" className="icon-btn" aria-label="Back to Today"><Icon name="back" /></a><h1>Settings</h1></header>
      <section>
        <h2>Language</h2>
        <LanguageSwitch />
        <p className="muted">Each language keeps its own progress, trip and backups.</p>
      </section>
      <section>
        <h2>Trip</h2>
        <label className="field">Flight date
          <input type="date" value={s.tripDate ?? ''} min={today} onChange={(e) => void set({ tripDate: e.target.value || null, tripSetOn: e.target.value ? s.tripSetOn ?? today : null })} />
        </label>
        {s.tripDate ? <button type="button" className="link" onClick={() => void set({ tripDate: null, tripSetOn: null })}>Remove trip</button> : (
          <label className="field">New words a day
            <select value={s.goal} onChange={(e) => void set({ goal: Number(e.target.value) })}>{[5, 10, 15, 20].map((n) => <option key={n}>{n}</option>)}</select>
          </label>
        )}
      </section>
      <section>
        <h2>Sound</h2>
        <label className="field">Voice speed
          <select value={s.speed} onChange={(e) => { const speed = Number(e.target.value); void set({ speed }); configureSound({ ...s, speed }); say(course.voiceTest); }}>
            <option value={0.7}>Slow</option><option value={0.9}>Clear</option><option value={1.1}>Natural</option>
          </select>
        </label>
        <label className="switch"><input type="checkbox" checked={s.sound} onChange={(e) => { const sound = e.target.checked; void set({ sound }); configureSound({ ...s, sound }); unlock(); if (sound) chime.right(); }} />Sound effects</label>
        <button type="button" className="btn quiet" onClick={() => say(course.voiceTest)}>Test the voice</button>
        {!canHear() && <p className="tip">This phone has no {course.name} voice. On iPhone, add one in Settings, Accessibility, Spoken Content, Voices.</p>}
      </section>
      <section>
        <h2>Backup</h2>
        <p>Your {course.name} progress is only on this phone. Save a backup each week, and before you delete the app icon.</p>
        <p className="muted">{s.lastBackup ? `Last backup ${new Date(s.lastBackup).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}` : 'No backup yet'}</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => void backup()}>Save backup</button>
          <button type="button" className="btn quiet" onClick={() => file.current?.click()}>Restore</button>
        </div>
        {course.id === 'it' && <p className="muted">Restore also accepts backups from Parole, and adds them to what's here.</p>}
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(setPending); }} />
        {pending && looksLikeParole(pending) && <ParoleImport text={pending} onDone={(m) => { setPending(null); setMsg(m); void data.refresh(); }} />}
        {pending && !looksLikeParole(pending) && <div className="tip"><p>Restoring replaces all your {course.name} progress on this phone.</p><div className="row"><button type="button" className="btn" onClick={() => void restore()}>Replace my progress</button><button type="button" className="btn quiet" onClick={() => setPending(null)}>Cancel</button></div></div>}
        <p role="status">{msg}</p>
      </section>
      <section>
        <h2>Offline</h2>
        <p>{offline ? 'Ready. The app and its words are saved on this phone.' : 'Not saved yet. Keep the app open on wifi for a moment, then check here again.'}</p>
      </section>
      <section>
        <h2>About the words</h2>
        {course.id === 'zh' ? <><p>The Chinese was drafted with AI and checked against a dictionary by script. A fluent speaker hasn't reviewed it yet. If something looks wrong, open the word and tap Report a mistake.</p>
        <p className="muted">Everyday words chosen using <a href="https://github.com/rspeer/wordfreq">wordfreq</a>, which includes SUBTLEX-CH by Cai and Brysbaert. Dictionary data from <a href="https://cc-cedict.org/">CC-CEDICT</a>, used under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Review timing by ts-fsrs. Drive mode uses <a href="https://github.com/k2-fsa/sherpa-onnx">Zipformer</a> to listen and <a href="https://huggingface.co/hexgrad/Kokoro-82M">Kokoro</a> to speak, both Apache 2.0.</p></> : <>
        <p>The Italian was drafted with AI, and a fluent speaker hasn't reviewed it yet. Words you say about yourself use the masculine form, such as "stanco". If something looks wrong, open the word and tap Report a mistake.</p>
        <p className="muted">Everyday words follow the word list from Parole. Accents and articles are optional when you type. Drive mode uses <a href="https://github.com/openai/whisper">Whisper</a> (MIT) to listen and <a href="https://huggingface.co/hexgrad/Kokoro-82M">Kokoro</a> (Apache 2.0) to speak.</p></>}
      </section>
    </>
  );
}
