import { useEffect, useRef, useState } from 'react';
import { fmtNum, formatClock, formatDateTime } from '../format';

export interface ChartPoint {
  t: number; // epoch ms
  v: number | null; // null = ไม่มีข้อมูล/เซนเซอร์ผิดพลาด -> ตัดเส้น
}

interface Props {
  title: string;
  unit: string;
  points: ChartPoint[];
  fromMs: number;
  toMs: number;
  digits?: number;
  /** เส้นเกณฑ์แจ้งเตือน (แสดงเมื่อมีค่า) */
  threshold?: { value: number; label: string } | null;
  /** ช่วงแกน y ตายตัว ถ้าไม่ระบุคำนวณจากข้อมูล */
  fixedDomain?: [number, number];
}

const HEIGHT = 176;
const M = { l: 46, r: 12, t: 12, b: 24 };

function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min || 1;
  const rough = span / count;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / pow;
  const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * pow;
  const first = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= max + step * 1e-6; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(Math.max(240, Math.floor(el.getBoundingClientRect().width)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * กราฟเส้นแบบ SVG เขียนเอง ไม่พึ่งไลบรารี
 * จุดสำคัญ: ค่า null ตัดเส้นเป็นช่องว่าง (ไม่ลากผ่าน ไม่แทนด้วย 0)
 */
export function LineChart({ title, unit, points, fromMs, toMs, digits = 1, threshold, fixedDomain }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<ChartPoint | null>(null);

  const plotW = width - M.l - M.r;
  const plotH = HEIGHT - M.t - M.b;
  const x = (t: number) => M.l + ((t - fromMs) / (toMs - fromMs || 1)) * plotW;

  const values = points.filter((p) => p.v !== null).map((p) => p.v as number);
  let lo: number;
  let hi: number;
  if (fixedDomain) {
    [lo, hi] = fixedDomain;
  } else {
    const all = [...values];
    if (threshold) all.push(threshold.value);
    if (all.length === 0) {
      lo = 0;
      hi = 1;
    } else {
      lo = Math.min(...all);
      hi = Math.max(...all);
      const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.12;
      lo -= pad;
      hi += pad;
    }
  }
  const y = (v: number) => M.t + (1 - (v - lo) / (hi - lo || 1)) * plotH;
  const yTicks = niceTicks(lo, hi, 4);
  const xTicks = Array.from({ length: 5 }, (_, i) => fromMs + ((toMs - fromMs) * i) / 4);

  // แบ่งเป็นช่วงที่ต่อเนื่อง: เจอ null เมื่อไหร่เริ่มช่วงใหม่
  const segments: ChartPoint[][] = [];
  let current: ChartPoint[] = [];
  for (const p of points) {
    if (p.v === null) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push(p);
    }
  }
  if (current.length) segments.push(current);

  const last = [...points].reverse().find((p) => p.v !== null) ?? null;
  const summary =
    values.length === 0
      ? `${title}: ไม่มีข้อมูลในช่วงนี้`
      : `${title}: ล่าสุด ${fmtNum(last?.v ?? null, digits)} ${unit} ต่ำสุด ${fmtNum(Math.min(...values), digits)} สูงสุด ${fmtNum(Math.max(...values), digits)}`;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best: ChartPoint | null = null;
    let bestD = Infinity;
    for (const p of points) {
      if (p.v === null) continue;
      const d = Math.abs(x(p.t) - px);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    setHover(best && bestD < 24 ? best : null);
  }

  return (
    <figure className="chart" ref={ref}>
      <figcaption>
        <strong>{title}</strong> <span className="muted small">({unit})</span>
      </figcaption>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={summary}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {/* เส้นกริดและแกน y */}
        {yTicks.map((tv) => (
          <g key={tv}>
            <line x1={M.l} x2={width - M.r} y1={y(tv)} y2={y(tv)} className="grid" />
            <text x={M.l - 6} y={y(tv) + 4} textAnchor="end" className="axis">
              {fmtNum(tv, tv % 1 === 0 ? 0 : 1)}
            </text>
          </g>
        ))}
        {/* แกนเวลา (เวลาไทย) */}
        {xTicks.map((tt, i) => (
          <text
            key={tt}
            x={x(tt)}
            y={HEIGHT - 6}
            textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
            className="axis"
          >
            {formatClock(tt)}
          </text>
        ))}

        {threshold && threshold.value >= lo && threshold.value <= hi && (
          <g>
            <line
              x1={M.l}
              x2={width - M.r}
              y1={y(threshold.value)}
              y2={y(threshold.value)}
              className="threshold-line"
            />
            <text x={width - M.r - 2} y={y(threshold.value) - 4} textAnchor="end" className="axis threshold-label">
              {threshold.label}
            </text>
          </g>
        )}

        {segments.map((seg, i) =>
          seg.length === 1 ? (
            <circle key={i} cx={x(seg[0]!.t)} cy={y(seg[0]!.v as number)} r={2.5} className="dot" />
          ) : (
            <polyline
              key={i}
              className="line"
              fill="none"
              points={seg.map((p) => `${x(p.t).toFixed(1)},${y(p.v as number).toFixed(1)}`).join(' ')}
            />
          ),
        )}

        {values.length === 0 && (
          <text x={M.l + plotW / 2} y={M.t + plotH / 2} textAnchor="middle" className="axis">
            ไม่มีข้อมูลในช่วงนี้
          </text>
        )}

        {hover && hover.v !== null && (
          <g pointerEvents="none">
            <line x1={x(hover.t)} x2={x(hover.t)} y1={M.t} y2={M.t + plotH} className="hover-line" />
            <circle cx={x(hover.t)} cy={y(hover.v)} r={4} className="dot" />
          </g>
        )}
      </svg>
      {hover && hover.v !== null && (
        <div className="chart-tip" role="status">
          {fmtNum(hover.v, digits)} {unit} · {formatDateTime(hover.t)}
        </div>
      )}
    </figure>
  );
}
