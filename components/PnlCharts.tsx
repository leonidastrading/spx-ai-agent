"use client";

import { useEffect, useRef, useState } from "react";

/**
 * P/L charts for the trader page: a running equity line (one point per closed trade) and
 * diverging bars (gain blue up, loss red down, from a zero baseline). Rendered at the
 * container's real pixel width so text stays 11px on a phone and a wide screen alike.
 */

const money = (x: number) => `${x < 0 ? "−" : ""}$${Math.abs(x).toFixed(2)}`;
const short = (x: number) => {
  const a = Math.abs(x);
  const s = a >= 1000 ? `${(a / 1000).toFixed(a >= 10000 ? 0 : 1)}k` : a.toFixed(0);
  return `${x < 0 ? "−" : ""}$${s}`;
};

function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Round tick values covering lo..hi, always including 0. */
function ticks(lo: number, hi: number): number[] {
  const span = Math.max(hi - lo, 1);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  const top = Math.ceil(hi / step - 1e-9) * step;
  for (let v = Math.floor(lo / step + 1e-9) * step; v <= top + 1e-9; v += step) out.push(Math.round(v * 100) / 100 || 0);
  return out;
}

function scaleY(values: number[], top: number, bottom: number) {
  let lo = Math.min(0, ...values);
  let hi = Math.max(0, ...values);
  if (hi - lo < 1e-9) { hi += 10; lo -= 10; }
  const t = ticks(lo, hi);
  lo = Math.min(lo, t[0]);
  hi = Math.max(hi, t[t.length - 1]);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (bottom - top);
  return { y, ticks: t };
}

const Empty = ({ h }: { h: number }) => (
  <div className="muted small" style={{ height: h, display: "grid", placeItems: "center" }}>no closed trades yet</div>
);

export interface EquityPt {
  /** e.g. "Dec 11 10:42" (ET) */
  label: string;
  date: string;
  id: number;
  net: number;
  equity: number;
}

export function EquityChart({ points, title }: { points: EquityPt[]; title: string }) {
  const [ref, W] = useWidth(900);
  const [hover, setHover] = useState<number | null>(null);
  const H = 240;
  const P = { l: 52, r: 12, t: 10, b: 24 };
  const last = points.length ? points[points.length - 1].equity : null;
  const head = (
    <div className="chart-title"><span>{title}</span><b className={last === null ? "" : last > 0 ? "pos" : last < 0 ? "neg" : ""}>{last === null ? "—" : money(last)}</b></div>
  );
  if (!points.length) return <div className="chart" ref={ref}>{head}<Empty h={H} /></div>;

  // index 0 is the start (equity 0); trade i sits at index i + 1
  const n = points.length + 1;
  const x = (i: number) => P.l + (i / (n - 1)) * (W - P.l - P.r);
  const { y, ticks: yt } = scaleY(points.map((p) => p.equity), P.t, H - P.b);
  const eq = (i: number) => (i === 0 ? 0 : points[i - 1].equity);
  let d = `M${x(0).toFixed(1)},${y(0).toFixed(1)}`;
  for (let i = 1; i < n; i++) d += `L${x(i).toFixed(1)},${y(eq(i)).toFixed(1)}`;

  // a faint rule where each new trading day starts, so intraday steps read as one day
  const dayStarts: Array<{ i: number; date: string }> = [];
  points.forEach((p, k) => { if (k === 0 || p.date !== points[k - 1].date) dayStarts.push({ i: k + 1, date: p.date }); });
  const maxLabels = Math.max(2, Math.floor((W - P.l - P.r) / 70));
  const every = Math.ceil(dayStarts.length / maxLabels);

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const i = Math.round((((e.clientX - r.left) / r.width) * W - P.l) / (W - P.l - P.r) * (n - 1));
    setHover(Math.max(1, Math.min(n - 1, i)));
  };
  const hp = hover !== null ? points[hover - 1] : null;

  return (
    <div className="chart" ref={ref}>
      {head}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${points.length} closed trades, ending at ${money(last!)}`}>
        {yt.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--text-muted)" : "var(--grid)"} strokeWidth={1} strokeDasharray={t === 0 ? "2 3" : undefined} />
            <text x={P.l - 6} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="var(--text-muted)">{short(t)}</text>
          </g>
        ))}
        {dayStarts.map((s, k) => (
          <g key={s.date}>
            {k > 0 && <line x1={x(s.i - 0.5)} x2={x(s.i - 0.5)} y1={P.t} y2={H - P.b} stroke="var(--grid)" strokeWidth={1} />}
            {k % every === 0 && (
              <text x={x(s.i - 0.5)} y={H - 7} textAnchor={k === 0 ? "start" : "middle"} fontSize={11} fill="var(--text-muted)">{s.date.slice(5)}</text>
            )}
          </g>
        ))}
        <path d={d} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hp && (
          <g>
            <line x1={x(hover!)} x2={x(hover!)} y1={P.t} y2={H - P.b} stroke="var(--text-muted)" strokeWidth={1} />
            <circle cx={x(hover!)} cy={y(hp.equity)} r={4} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
          </g>
        )}
        <rect x={P.l} y={0} width={W - P.l - P.r} height={H} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hp && (
        <div className="tip" style={{ left: x(hover!), top: y(hp.equity) + 20 }}>
          {hp.label} ET · trade #{hp.id} <span className={hp.net > 0 ? "pos" : hp.net < 0 ? "neg" : ""}>{money(hp.net)}</span> · total <b>{money(hp.equity)}</b>
        </div>
      )}
    </div>
  );
}

export interface Bar {
  key: string;
  /** axis label, e.g. "12-11" or "Dec 2026" */
  label: string;
  net: number;
  trades: number;
  note?: string;
}

/** Path for a bar from the baseline to v, with 4px rounded corners on the data end only. */
function barPath(x: number, w: number, y0: number, yv: number) {
  const up = yv < y0;
  const h = Math.abs(y0 - yv);
  if (h < 0.5) return `M${x},${y0 - 0.5}h${w}v1h${-w}Z`;
  const r = Math.min(4, w / 2, h);
  const s = up ? 1 : -1; // corner offsets point back toward the baseline
  return `M${x},${y0}V${yv + s * r}Q${x},${yv} ${x + r},${yv}H${x + w - r}Q${x + w},${yv} ${x + w},${yv + s * r}V${y0}Z`;
}

export function PlBars({ bars, title, total }: { bars: Bar[]; title: string; total?: number }) {
  const [ref, W] = useWidth(520);
  const [hover, setHover] = useState<number | null>(null);
  const H = 200;
  const P = { l: 52, r: 8, t: 10, b: 24 };
  const head = (
    <div className="chart-title">
      <span>{title}</span>
      {total !== undefined && <b className={total > 0 ? "pos" : total < 0 ? "neg" : ""}>{money(total)}</b>}
    </div>
  );
  if (!bars.length) return <div className="chart" ref={ref}>{head}<Empty h={H} /></div>;

  const n = bars.length;
  const slot = (W - P.l - P.r) / n;
  const gap = Math.min(2, slot * 0.2);
  const bw = Math.min(36, slot - gap);
  const bx = (i: number) => P.l + i * slot + (slot - bw) / 2;
  const { y, ticks: yt } = scaleY(bars.map((b) => b.net), P.t, H - P.b);
  const y0 = y(0);
  const maxLabels = Math.max(2, Math.floor((W - P.l - P.r) / 56));
  const every = Math.ceil(n / maxLabels);
  const hb = hover !== null ? bars[hover] : null;

  return (
    <div className="chart" ref={ref}>
      {head}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${n} bars`} onPointerLeave={() => setHover(null)}>
        {yt.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--text-muted)" : "var(--grid)"} strokeWidth={1} />
            <text x={P.l - 6} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="var(--text-muted)">{short(t)}</text>
          </g>
        ))}
        {bars.map((b, i) => (
          <g key={b.key}>
            <path d={barPath(bx(i), bw, y0, y(b.net))} fill={b.net >= 0 ? "var(--chart-gain)" : "var(--chart-loss)"} opacity={hover === null || hover === i ? 1 : 0.55} />
            {(i % every === 0 || n <= maxLabels) && (
              <text x={bx(i) + bw / 2} y={H - 7} textAnchor="middle" fontSize={11} fill="var(--text-muted)">{b.label}</text>
            )}
            {/* hit target: the whole column, wider than the bar */}
            <rect x={P.l + i * slot} y={P.t} width={slot} height={H - P.t - P.b} fill="transparent" onPointerEnter={() => setHover(i)} />
          </g>
        ))}
      </svg>
      {hb && (
        <div className="tip" style={{ left: bx(hover!) + bw / 2, top: Math.min(y(hb.net), y0) }}>
          {hb.key}{hb.note ? ` (${hb.note})` : ""} · <b className={hb.net > 0 ? "pos" : hb.net < 0 ? "neg" : ""}>{money(hb.net)}</b> · {hb.trades} trade{hb.trades === 1 ? "" : "s"}
        </div>
      )}
    </div>
  );
}
