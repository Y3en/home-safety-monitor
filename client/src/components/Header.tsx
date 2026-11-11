import { formatDateTime } from '../format';
import type { Tone } from '../stateView';

export interface ConnectionView {
  label: string;
  icon: string;
  tone: Tone;
}

interface Props {
  connection: ConnectionView;
  /** เวลา sample ล่าสุด (ISO) หรือ null ถ้ายังไม่มีข้อมูล */
  lastSample: string | null;
  lastSampleIsStale: boolean;
  armed: boolean | null;
  armDisabled: boolean;
  armBusy: boolean;
  onToggleArm: () => void;
}

export function Header(p: Props) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div>
          <h1>Home Safety Monitor</h1>
          <p className="topbar-sub">
            {p.lastSample ? (
              <>
                {p.lastSampleIsStale ? 'ตัวอย่างล่าสุดที่เคยได้รับ' : 'ตัวอย่างล่าสุด'}{' '}
                <strong>{formatDateTime(p.lastSample)}</strong> (เวลาไทย)
              </>
            ) : (
              'ยังไม่มีข้อมูลจากอุปกรณ์'
            )}
          </p>
        </div>

        <div className="topbar-actions">
          <span className={`badge badge-lg tone-${p.connection.tone}`} role="status" aria-live="polite">
            <span aria-hidden="true" className="badge-icon">
              {p.connection.icon}
            </span>
            {p.connection.label}
          </span>
          <button
            type="button"
            className={`btn arm ${p.armed ? 'arm-on' : ''}`}
            aria-pressed={p.armed === true}
            disabled={p.armDisabled || p.armBusy || p.armed === null}
            onClick={p.onToggleArm}
          >
            {p.armBusy ? 'กำลังเปลี่ยน...' : p.armed ? 'ปิดเฝ้าระวังทางเข้า' : 'เปิดเฝ้าระวังทางเข้า'}
          </button>
        </div>
      </div>
    </header>
  );
}
