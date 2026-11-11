import type { ReactNode } from 'react';
import type { StateView } from '../stateView';
import { StateBadge } from './StateBadge';

interface Props {
  title: string;
  hint: string;
  /** ค่าหลักที่แสดงตัวใหญ่; null = ไม่มีค่า */
  value: string | null;
  unit: string;
  /** บรรทัดรอง เช่น แรงดัน mV */
  secondary?: ReactNode;
  threshold: ReactNode;
  note?: ReactNode;
  view: StateView;
  /** ข้อมูลเก่า/ไม่ทราบสถานะ: ทำให้จางลงเพื่อไม่ให้ดูเหมือนค่าปัจจุบัน */
  stale: boolean;
  /** เซนเซอร์ส่งค่ามาไม่ได้ (null) */
  sensorError: boolean;
}

export function SensorCard(p: Props) {
  const tone = p.stale ? 'muted' : p.view.tone;
  return (
    <section className={`card sensor tone-border-${tone}`} aria-label={p.title}>
      <header className="sensor-head">
        <div>
          <h2>{p.title}</h2>
          <p className="muted small">{p.hint}</p>
        </div>
        <StateBadge view={p.view} />
      </header>

      <div className={`sensor-value ${p.stale ? 'is-stale' : ''}`}>
        {p.value === null ? (
          <span className="value-missing">{p.sensorError ? 'ไม่มีค่า (ERR)' : 'ยังไม่มีข้อมูล'}</span>
        ) : (
          <>
            <span className="value-number">{p.value}</span>
            <span className="value-unit">{p.unit}</span>
          </>
        )}
      </div>
      {p.secondary && <p className="sensor-secondary">{p.secondary}</p>}
      {p.stale && p.value !== null && (
        <p className="small stale-note">ค่าล่าสุดที่เคยได้รับ ไม่ใช่ค่าปัจจุบัน</p>
      )}

      <p className="small threshold">{p.threshold}</p>
      {p.note && <p className="small muted">{p.note}</p>}
    </section>
  );
}
