import { cities, type PackId } from '../content';

// x, y, then where the label sits
const at: Record<string, [number, number, 'right' | 'left' | 'below' | 'above']> = {
  beijing: [226, 42, 'right'], xian: [158, 84, 'left'], chengdu: [104, 144, 'left'],
  guangzhou: [172, 200, 'below'], hangzhou: [246, 176, 'right'], shanghai: [306, 118, 'above'],
};
const pts = cities.map((c) => at[c.id]!);
const R = 15;
const C = 2 * Math.PI * R;

function along(t: number): [number, number, number] {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]));
  let d = t * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]! || i === seg.length - 1) {
      const [a, b] = [pts[i]!, pts[i + 1]!], k = Math.min(1, d / seg[i]!);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI];
    }
    d -= seg[i]!;
  }
  return [pts[0]![0], pts[0]![1], 0];
}

/** A metro-style route. Each city's ring fills as its pack is learned; the plane marks days studied before a trip. */
export function RouteMap({ progress, plane }: { progress: Record<PackId, number>; plane?: number }) {
  const label = cities.map((c) => `${c.city}: ${c.pack ? `${Math.round(progress[c.pack] * 100)}%` : 'coming soon'}`).join(', ');
  const p = plane === undefined ? undefined : along(plane);
  return (
    <svg viewBox="20 8 330 246" className="route" role="img" aria-label={`Your route. ${label}`}>
      <polyline points={pts.map((q) => `${q[0]},${q[1]}`).join(' ')} className="route-line" />
      {cities.map((c) => {
        const [x, y, side] = at[c.id]!;
        const v = c.pack ? progress[c.pack] : 0;
        const tx = side === 'right' ? x + 25 : side === 'left' ? x - 25 : x, ty = side === 'below' ? y + 33 : side === 'above' ? y - 39 : y - 1;
        const anchor = side === 'right' ? 'start' : side === 'left' ? 'end' : 'middle';
        return (
          <g key={c.id} className={c.pack ? `stop line-${c.pack}` : 'stop later'}>
            <circle cx={x} cy={y} r={R} className="stop-base" />
            {c.pack && <circle cx={x} cy={y} r={R} className="stop-ring" strokeDasharray={`${v * C} ${C}`} transform={`rotate(-90 ${x} ${y})`} />}
            {c.pack && <circle cx={x} cy={y} r={v >= 1 ? 9 : 4} className="stop-dot" />}
            <text textAnchor={anchor}><tspan x={tx} y={ty} className="stop-name">{c.city}</tspan><tspan x={tx} y={ty + 15} className="stop-zh" lang="zh-Hans">{c.zh}</tspan></text>
          </g>
        );
      })}
      {p && (
        <g className="plane" style={{ transform: `translate(${p[0]}px, ${p[1] - 26}px)` }}>
          <path transform={`rotate(${p[2] + 90}) scale(.95)`} d="M0-11c1.6 0 2.2 2 2.2 4.2V-2l8 5v2.4l-8-2.4v4.6l2.6 2v1.6L0 10l-4.8 1.2V9.6l2.6-2V3l-8 2.4V3l8-5v-4.8C-2.2-9-1.6-11 0-11z" />
        </g>
      )}
    </svg>
  );
}
