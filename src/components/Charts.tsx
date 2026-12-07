import { useMemo, useRef, useState } from "react";

/*
 * Two small single-series charts drawn as SVG: a step line (price over time) and columns
 * (play time per week or month). One series, so no legend box: the card title says what's
 * plotted. Marks use a teal stepped for the dark surface; every text uses the text colours. Hover (or focus)
 * shows a tooltip, and every chart has a "Table" view so no number needs hovering.
 */

// The theme teal stepped down into the dark-surface band (validated: L 0.48-0.70, >= 3:1).
const MARK = "#33b5a0";
const H = 180;
const PAD = { l: 44, r: 12, t: 10, b: 24 };

/** Round axis steps: 1, 2, 2.5 or 5 times a power of ten. */
function ticks(max: number, n = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(+v.toFixed(6));
  if (out[out.length - 1] < max) out.push(+(out[out.length - 1] + step).toFixed(6));
  return out;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const obs = useRef<ResizeObserver | null>(null);
  const set = (el: HTMLDivElement | null) => {
    obs.current?.disconnect();
    (ref as React.MutableRefObject<HTMLDivElement | null>).current = el;
    if (!el) return;
    obs.current = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    obs.current.observe(el);
  };
  return [set, w] as const;
}

function Table({ head, rows }: { head: [string, string]; rows: [string, string][] }) {
  return (
    <div className="max-h-[220px] overflow-y-auto">
      <table className="chart-table">
        <thead>
          <tr>
            <th>{head[0]}</th>
            <th>{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([a, b], i) => (
            <tr key={i}>
              <td>{a}</td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Frame(props: { title: string; note?: string; table: boolean; onTable: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <div className="chart-card">
      <div className="flex items-baseline gap-2">
        <span className="text-[13px] text-bone">{props.title}</span>
        {props.note && <span className="text-[11px] text-steel-3">{props.note}</span>}
        <button type="button" className="chart-toggle ml-auto" onClick={() => props.onTable(!props.table)} aria-pressed={props.table}>
          {props.table ? "Chart" : "Table"}
        </button>
      </div>
      {props.children}
    </div>
  );
}

export type StepPoint = { t: number; v: number; label?: string };

/** Price over time as steps (a price holds until it changes). `fmt` formats a value; the last point runs to `end`. */
export function StepChart(props: { title: string; note?: string; points: StepPoint[]; end: number; fmt: (v: number) => string; lowLabel?: string }) {
  const [setRef, w] = useWidth();
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const pts = props.points;
  const t0 = pts[0]?.t ?? 0;
  const t1 = Math.max(props.end, t0 + 1);
  const yTicks = useMemo(() => ticks(Math.max(...pts.map((p) => p.v), 1)), [pts]);
  const yMax = yTicks[yTicks.length - 1];
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (w - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / yMax) * (H - PAD.t - PAD.b);
  const d = pts.map((p, i) => `${i ? `H${x(p.t).toFixed(1)}` : `M${x(p.t).toFixed(1)}`} V${y(p.v).toFixed(1)}`).join(" ") + ` H${x(t1).toFixed(1)}`;
  const low = pts.reduce((m, p, i) => (p.v < pts[m].v ? i : m), 0);
  const date = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { month: "short", year: "numeric" });
  const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const xTicks = [t0, t0 + (t1 - t0) / 3, t0 + (2 * (t1 - t0)) / 3, t1];
  const at = (px: number) => {
    const t = t0 + ((px - PAD.l) / (w - PAD.l - PAD.r)) * (t1 - t0);
    let i = 0;
    while (i + 1 < pts.length && pts[i + 1].t <= t) i++;
    return i;
  };
  const h = hover !== null ? pts[hover] : null;

  return (
    <Frame title={props.title} note={props.note} table={table} onTable={setTable}>
      {table ? (
        <Table head={["From", "Price"]} rows={pts.map((p) => [day(p.t), `${props.fmt(p.v)}${p.label ? ` · ${p.label}` : ""}`])} />
      ) : (
        <div ref={setRef} className="relative">
          <svg
            width={w}
            height={H}
            role="img"
            aria-label={`${props.title}: lowest ${props.fmt(pts[low]?.v ?? 0)} on ${day(pts[low]?.t ?? 0)}`}
            onPointerMove={(e) => setHover(at(e.nativeEvent.offsetX))}
            onPointerLeave={() => setHover(null)}
          >
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} className="chart-grid" />
                <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" className="chart-axis">
                  {props.fmt(v)}
                </text>
              </g>
            ))}
            {xTicks.map((t, i) => (
              <text key={i} x={x(t)} y={H - 6} textAnchor={i === 0 ? "start" : i === 3 ? "end" : "middle"} className="chart-axis">
                {date(t)}
              </text>
            ))}
            <path d={d} fill="none" stroke={MARK} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {pts[low] && (
              <g>
                <circle cx={x(pts[low].t)} cy={y(pts[low].v)} r={4} fill={MARK} className="chart-ring" />
                <text x={Math.min(x(pts[low].t) + 8, w - PAD.r - 90)} y={y(pts[low].v) - 8} className="chart-label">
                  {props.lowLabel ?? "Lowest"} {props.fmt(pts[low].v)}
                </text>
              </g>
            )}
            {h && (
              <g>
                <line x1={x(Math.max(h.t, t0))} x2={x(Math.max(h.t, t0))} y1={PAD.t} y2={H - PAD.b} className="chart-cross" />
                <circle cx={x(h.t)} cy={y(h.v)} r={4} fill={MARK} className="chart-ring" />
              </g>
            )}
          </svg>
          {h && (
            <div className="chart-tip" style={{ left: Math.min(x(h.t) + 10, w - 170), top: 8 }}>
              <b>{props.fmt(h.v)}</b>
              <span>
                {day(h.t)}
                {h.label ? ` · ${h.label}` : ""}
              </span>
            </div>
          )}
        </div>
      )}
    </Frame>
  );
}

export type Column = { key: string; label: string; v: number; tip?: string };

/** Columns for amounts per period (hours per week or month). The tallest column is labelled. */
export function ColumnChart(props: { title: string; note?: string; columns: Column[]; fmt: (v: number) => string; unit: string }) {
  const [setRef, w] = useWidth();
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const cols = props.columns;
  const yTicks = useMemo(() => ticks(Math.max(...cols.map((c) => c.v), 1)), [cols]);
  const yMax = yTicks[yTicks.length - 1];
  const band = (w - PAD.l - PAD.r) / Math.max(cols.length, 1);
  const bw = Math.min(24, band * 0.7);
  const y = (v: number) => PAD.t + (1 - v / yMax) * (H - PAD.t - PAD.b);
  const top = cols.reduce((m, c, i) => (c.v > cols[m].v ? i : m), 0);
  const every = Math.ceil(cols.length / Math.max(1, Math.floor((w - PAD.l) / 56)));

  return (
    <Frame title={props.title} note={props.note} table={table} onTable={setTable}>
      {table ? (
        <Table head={["When", props.unit]} rows={cols.map((c) => [c.tip ?? c.label, props.fmt(c.v)])} />
      ) : (
        <div ref={setRef} className="relative">
          <svg width={w} height={H} role="img" aria-label={`${props.title}: most ${props.fmt(cols[top]?.v ?? 0)} in ${cols[top]?.tip ?? cols[top]?.label ?? ""}`}>
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} className="chart-grid" />
                <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" className="chart-axis">
                  {props.fmt(v)}
                </text>
              </g>
            ))}
            {cols.map((c, i) => {
              const cx = PAD.l + band * i + band / 2;
              const hgt = Math.max(0, y(0) - y(c.v));
              const r = Math.min(4, hgt / 2, bw / 2);
              const x0 = cx - bw / 2;
              const y0 = y(c.v);
              // Rounded top, square at the baseline.
              const path = hgt > 0 ? `M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + bw - r} Q${x0 + bw},${y0} ${x0 + bw},${y0 + r} V${y(0)} Z` : "";
              return (
                <g
                  key={c.key}
                  tabIndex={0}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  aria-label={`${c.tip ?? c.label}: ${props.fmt(c.v)}`}
                >
                  <rect x={PAD.l + band * i} y={PAD.t} width={band} height={H - PAD.t - PAD.b} fill="transparent" />
                  {path && <path d={path} fill={MARK} opacity={hover === null || hover === i ? 1 : 0.55} />}
                  {i % every === 0 && (
                    <text x={cx} y={H - 6} textAnchor="middle" className="chart-axis">
                      {c.label}
                    </text>
                  )}
                </g>
              );
            })}
            {cols[top]?.v > 0 && (
              <text x={PAD.l + band * top + band / 2} y={y(cols[top].v) - 6} textAnchor="middle" className="chart-label">
                {props.fmt(cols[top].v)}
              </text>
            )}
          </svg>
          {hover !== null && cols[hover] && (
            <div className="chart-tip" style={{ left: Math.min(PAD.l + band * hover + band, w - 170), top: 8 }}>
              <b>{props.fmt(cols[hover].v)}</b>
              <span>{cols[hover].tip ?? cols[hover].label}</span>
            </div>
          )}
        </div>
      )}
    </Frame>
  );
}
