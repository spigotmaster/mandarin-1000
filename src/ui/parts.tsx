import { useEffect, useRef, type ReactNode } from 'react';
import { course } from '../course';
import { toneParts, type Word } from '../content';
import { say } from './sound';

export const Zh = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <span lang={course.id === 'zh' ? 'zh-Hans' : course.lang} className={`zh ${className}`}>{children}</span>
);

export function Pinyin({ word }: { word: Word }) {
  const parts = toneParts(word);
  if (!parts) return <span className="pinyin">{word.pinyin}</span>;
  return <span className="pinyin">{parts.map((p, i) => <span key={i} className={`t${p.tone}`}>{p.text}</span>)}</span>;
}

const paths: Record<string, string> = {
  today: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  packs: 'M4 7h16v12H4zM8 7V4h8v3M4 12h16',
  words: 'M5 4h14v16H5zM9 9h6M9 13h6',
  progress: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  gear: 'M5 7h9M18 7h1M5 12h1M10 12h9M5 17h7M16 17h3M16 5v4M8 10v4M14 15v4',
  close: 'M6 6l12 12M18 6 6 18',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  back: 'M15 5l-7 7 7 7',
};
export const Icon = ({ name }: { name: string }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
);

export const Play = ({ text, label = 'Play again', big = false }: { text: string; label?: string; big?: boolean }) => (
  <button type="button" className={big ? 'play big' : 'play'} onClick={() => say(text)} aria-label={label}><Icon name="sound" /></button>
);

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="sheet-body">
        <button type="button" className="icon-btn sheet-close" onClick={() => ref.current?.close()} aria-label="Close"><Icon name="close" /></button>
        {children}
      </div>
    </dialog>
  );
}
