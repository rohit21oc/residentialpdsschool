import React, { useState } from 'react';
import { inr } from './feeFormat';

/** Compact money for axes: ₹3.4L, ₹80K. */
export const inrShort = (n: number): string =>
  n >= 10000000 ? `₹${+(n / 10000000).toFixed(1)}Cr` : n >= 100000 ? `₹${+(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${+(n / 1000).toFixed(1)}K` : `₹${Math.round(n)}`;

const niceMax = (v: number): number => {
  if (v <= 0) return 1000;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};

export const TrendChart: React.FC<{ points: { label: string; amount: number; count: number }[] }> = ({ points }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 240, L = 52, R = 16, T = 16, B = 28;
  const max = niceMax(Math.max(...points.map((p) => p.amount), 0));
  const x = (i: number) => L + (points.length <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.amount).toFixed(1)}`).join(' ');
  const area = points.length ? `${line} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z` : '';
  const step = Math.max(1, Math.ceil(points.length / 8));
  const h = hover != null ? points[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Collection trend">
        <defs><linearGradient id="pdTrendFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#1d6bf3" stopOpacity="0.22" /><stop offset="1" stopColor="#1d6bf3" stopOpacity="0.02" /></linearGradient></defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} stroke="#e6ebf5" />
            <text x={L - 8} y={y(max * t) + 4} textAnchor="end" fontSize="11" fill="#64748b">{inrShort(max * t)}</text>
          </g>
        ))}
        {area && <path d={area} fill="url(#pdTrendFill)" />}
        {line && <path d={line} fill="none" stroke="#1d6bf3" strokeWidth="2.5" strokeLinejoin="round" />}
        {points.map((p, i) => (
          <g key={i}>
            {i % step === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#64748b">{p.label}</text>}
            {points.length <= 45 && <circle cx={x(i)} cy={y(p.amount)} r={hover === i ? 5 : 3.5} fill="#fff" stroke="#1d6bf3" strokeWidth="2" />}
            <rect x={x(i) - (W - L - R) / Math.max(points.length, 1) / 2} y={T} width={(W - L - R) / Math.max(points.length, 1)} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onTouchStart={() => setHover(i)} />
          </g>
        ))}
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-lg bg-[#0b2a5b] px-3 py-1.5 text-center text-xs text-white shadow-lg" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(h.amount) / H) * 100}%` }}>
          <div className="font-semibold tabular-nums">{inr(h.amount)}</div>
          <div className="text-[10px] text-blue-100">{h.label} · {h.count} receipt{h.count === 1 ? '' : 's'}</div>
        </div>
      )}
    </div>
  );
};

export interface Slice { label: string; value: number; color: string }

export const Donut: React.FC<{ slices: Slice[]; centerTop: string; centerBottom: string }> = ({ slices, centerTop, centerBottom }) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0" role="img" aria-label={`${centerTop} ${centerBottom}`}>
      <circle cx="70" cy="70" r={R} fill="none" stroke="#eef2fa" strokeWidth="20" />
      {total > 0 && slices.filter((s) => s.value > 0).map((s) => {
        const len = (s.value / total) * C;
        const el = <circle key={s.label} cx="70" cy="70" r={R} fill="none" stroke={s.color} strokeWidth="20" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />;
        acc += len;
        return el;
      })}
      <text x="70" y="68" textAnchor="middle" fontSize="19" fontWeight="700" fill="#0b2a5b">{centerTop}</text>
      <text x="70" y="85" textAnchor="middle" fontSize="10" fill="#64748b">{centerBottom}</text>
    </svg>
  );
};

export const Bars: React.FC<{ items: { label: string; value: number }[] }> = ({ items }) => {
  const max = niceMax(Math.max(...items.map((i) => i.value), 0));
  const W = Math.max(320, items.length * 64), H = 200, T = 22, B = 34;
  const bw = Math.min(40, (W / Math.max(items.length, 1)) * 0.6);
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ minWidth: Math.min(W, 640) }} className="w-full h-auto" role="img" aria-label="Class-wise collection">
        <line x1="0" x2={W} y1={H - B} y2={H - B} stroke="#e6ebf5" />
        {items.map((it, i) => {
          const cx = ((i + 0.5) * W) / items.length, h = (it.value / max) * (H - T - B);
          return (
            <g key={it.label}>
              <rect x={cx - bw / 2} y={H - B - h} width={bw} height={Math.max(h, it.value > 0 ? 2 : 0)} rx="4" fill="#1d6bf3"><title>{`${it.label}: ${inr(it.value)}`}</title></rect>
              <text x={cx} y={H - B - h - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill="#0b2a5b">{inrShort(it.value)}</text>
              <text x={cx} y={H - 14} textAnchor="middle" fontSize="11" fill="#475569">{it.label.replace(/^Class /, 'Cl. ')}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
