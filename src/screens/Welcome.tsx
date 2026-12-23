import { useState } from 'react';
import type { AppData } from '../App';
import { dayKey } from '../progress/days';
import { Zh } from '../ui/parts';

const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iPhone = /iPhone|iPad/.test(navigator.userAgent);

export function Welcome({ data }: { data: AppData }) {
  const [date, setDate] = useState('');
  const today = dayKey(new Date());
  const go = () => data.set({ welcomed: true, ...(date > today ? { tripDate: date, tripSetOn: today } : {}) });
  return (
    <main className="screen welcome">
      <Zh className="welcome-zh">一路平安</Zh>
      <h1>Learn the words your trip needs</h1>
      <p>Short daily sessions for people who already know some Mandarin. Start with trains and food, and learn how to ask for what you want.</p>
      {iPhone && !standalone && (
        <p className="tip"><strong>Add it to your home screen first.</strong> Tap Share, then Add to Home Screen, and open it from there. Progress made in this Safari tab stays in this tab.</p>
      )}
      <label className="field">When do you fly? <span className="muted">You can leave this empty.</span>
        <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
      </label>
      <button type="button" className="btn" onClick={go}>Get started</button>
    </main>
  );
}
