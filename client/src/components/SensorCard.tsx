import type { ReactNode } from 'react';
import type { StateView } from '../stateView';
import { Icon, type IconName } from './Icon';
import { Meter } from './Meter';
import { StateBadge } from './StateBadge';

interface MeterConfig {
  numeric: number | null;
  min: number;
  max: number;
  threshold: number | null;
  trigger: 'above' | 'below';
}

interface Props {
  title: string;
  hint: string;
  icon: IconName;
  /** ค่าหลักที่แสดงตัวใหญ่; null = ไม่มีค่า */
  value: string | null;
  unit: string;
  /** บรรทัดรอง เช่น แรงดัน mV */
  secondary?: ReactNode;
  meter: MeterConfig;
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
    <section className={`tile tone-${tone} ${p.stale ? 'is-stale' : ''}`} aria-label={p.title}>
      <header className="tile-head">
        <span className="tile-icon">
          <Icon name={p.icon} size={20} />
        </span>
        <div className="tile-titles">
          <h2>{p.title}</h2>
          <p className="muted small">{p.hint}</p>
        </div>
        <StateBadge view={p.view} />
      </header>

      <div className="tile-value">
        {p.value === null ? (
          <span className="value-missing">{p.sensorError ? 'ไม่มีค่า (ERR)' : 'ยังไม่มีข้อมูล'}</span>
        ) : (
          <>
            <span className="value-number">{p.value}</span>
            <span className="value-unit">{p.unit}</span>
          </>
        )}
      </div>
      {p.secondary && <p className="tile-secondary">{p.secondary}</p>}
      {p.stale && p.value !== null && <p className="small stale-note">ค่าล่าสุดที่เคยได้รับ ไม่ใช่ค่าปัจจุบัน</p>}

      <Meter
        label={`${p.title} เทียบกับเกณฑ์แจ้งเตือน`}
        value={p.meter.numeric}
        min={p.meter.min}
        max={p.meter.max}
        threshold={p.meter.threshold}
        trigger={p.meter.trigger}
        tone={p.view.tone}
        stale={p.stale}
      />
      <p className="small threshold">{p.threshold}</p>
      {p.note && (
        <p className="small muted tile-note">
          <Icon name="info" size={14} /> <span>{p.note}</span>
        </p>
      )}
    </section>
  );
}
