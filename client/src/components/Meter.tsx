import type { Tone } from '../stateView';

interface Props {
  label: string;
  value: number | null;
  min: number;
  max: number;
  /** ค่าเกณฑ์แจ้งเตือน (null = ยังไม่ตั้ง) */
  threshold: number | null;
  /** above = แจ้งเมื่อค่า ≥ เกณฑ์, below = แจ้งเมื่อค่า ≤ เกณฑ์ */
  trigger: 'above' | 'below';
  tone: Tone;
  stale: boolean;
}

const pct = (v: number, min: number, max: number) => Math.min(100, Math.max(0, ((v - min) / (max - min || 1)) * 100));

/**
 * แถบวัดค่าเทียบกับเกณฑ์: ส่วนเติมสีตามสถานะ รางเป็นสีอ่อนของโทนเดียวกัน
 * ขีดเกณฑ์บอกตำแหน่งที่จะแจ้งเตือน และโซนแจ้งเตือนถูกแรเงาบนราง
 */
export function Meter({ label, value, min, max, threshold, trigger, tone, stale }: Props) {
  const fill = value === null ? 0 : pct(value, min, max);
  const t = threshold === null ? null : pct(threshold, min, max);
  const zone =
    t === null ? null : trigger === 'above' ? { left: `${t}%`, right: '0%' } : { left: '0%', right: `${100 - t}%` };

  return (
    <div
      className={`meter tone-${stale ? 'muted' : tone}`}
      role="meter"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value ?? undefined}
    >
      <div className="meter-track">
        {zone && <span className="meter-zone" style={zone} />}
        <span className="meter-fill" style={{ width: `${fill}%` }} />
        {t !== null && <span className="meter-tick" style={{ left: `${t}%` }} />}
      </div>
    </div>
  );
}
