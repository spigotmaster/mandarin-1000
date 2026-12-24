import { useEffect, useRef, useState } from 'react';
import { course } from '../course';
import type { City } from '../content';

export type Card = { kind: 'city'; city: City } | { kind: 'words'; count: number };
const colours: Record<string, string> = { transport: '#007f86', food: '#cf3a22', directions: '#7446b8', health: '#b8246f', shopping: '#5f7300', hotel: '#3f56c4', words: '#0b5fb0' };
const W = 1080, H = 1350;

function draw(c: CanvasRenderingContext2D, card: Card) {
  const colour = colours[card.kind === 'city' ? card.city.pack : 'words']!;
  const zhFont = "'PingFang SC','Noto Sans SC','Noto Sans CJK SC',sans-serif";
  const text = (s: string, x: number, y: number, font: string, fill = '#fff') => {
    // Long names shrink to fit the card.
    let f = font;
    for (c.font = f; c.measureText(s).width > W - x - 70; c.font = f) f = f.replace(/(\d+)px/, (_, n) => `${n - 6}px`);
    c.fillStyle = fill; c.fillText(s, x, y);
  };
  c.fillStyle = colour;
  c.fillRect(0, 0, W, H);
  // A metro line running off both edges, with this stop reached.
  c.strokeStyle = '#ffffff59'; c.lineWidth = 34; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-40, 1010); c.lineTo(300, 1010); c.lineTo(560, 750); c.lineTo(W + 40, 750); c.stroke();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(560, 750, 74, 0, 7); c.fill();
  c.fillStyle = colour; c.beginPath(); c.arc(560, 750, 36, 0, 7); c.fill();
  c.textBaseline = 'alphabetic';
  if (card.kind === 'city') {
    text(card.city.zh || card.city.city, 80, 380, course.id === 'zh' ? `700 290px ${zhFont}` : "800 260px 'Overpass Variable',sans-serif");
    if (card.city.zh) text(card.city.city, 90, 500, "800 84px 'Overpass Variable',sans-serif");
    text('All 50 words strong', 90, 1190, "800 72px 'Overpass Variable',sans-serif");
    text(card.city.topic, 90, 1270, "500 50px 'Overpass Variable',sans-serif");
  } else {
    text(`${card.count}`, 76, 380, "800 330px 'Overpass Variable',sans-serif");
    text(`strong ${course.name} words`, 90, 500, "800 72px 'Overpass Variable',sans-serif");
    text(course.cheer, 86, 1230, `700 130px ${zhFont}`);
  }
}

export function Postcard({ card }: { card: Card }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const paint = () => { const c = ref.current?.getContext('2d'); if (c) draw(c, card); };
    paint();
    void document.fonts?.ready.then(paint);
  }, [card]);
  const share = () => ref.current?.toBlob(async (b) => {
    if (!b) return;
    const f = new File([b], 'mandarin-postcard.png', { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f] });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f); a.download = f.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { if ((e as Error).name !== 'AbortError') setMsg("The postcard couldn't be shared. Take a screenshot instead."); }
  }, 'image/png');
  const label = card.kind === 'city' ? `Postcard from ${card.city.city}: all 50 words strong` : `Postcard: ${card.count} strong words`;
  return (
    <div className="postcard">
      <canvas ref={ref} width={W} height={H} role="img" aria-label={label} />
      <button type="button" className="btn quiet" onClick={share}>Share postcard</button>
      <p role="status">{msg}</p>
    </div>
  );
}
