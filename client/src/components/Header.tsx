import { formatDateTime } from '../format';
import type { Tone } from '../stateView';
import { Icon, type IconName } from './Icon';
import { ThemeToggle } from './ThemeToggle';

export interface ConnectionView {
  label: string;
  icon: IconName;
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
        <div className="brand">
          <span className="brand-mark">
            <Icon name="shield-check" size={22} />
          </span>
          <div>
            <h1>Home Safety Monitor</h1>
            <p className="topbar-sub">
              {p.lastSample ? (
                <>
                  <Icon name="clock" size={13} />{' '}
                  {p.lastSampleIsStale ? 'ตัวอย่างล่าสุดที่เคยได้รับ' : 'ตัวอย่างล่าสุด'}{' '}
                  <strong>{formatDateTime(p.lastSample)}</strong>
                </>
              ) : (
                'ยังไม่มีข้อมูลจากอุปกรณ์'
              )}
            </p>
          </div>
        </div>

        <div className="topbar-actions">
          <span className={`badge badge-lg tone-${p.connection.tone}`} role="status" aria-live="polite">
            <Icon name={p.connection.icon} size={14} />
            {p.connection.label}
          </span>
          <ThemeToggle />
          <button
            type="button"
            role="switch"
            aria-checked={p.armed === true}
            className="switch"
            disabled={p.armDisabled || p.armBusy || p.armed === null}
            onClick={p.onToggleArm}
          >
            <span className="switch-label">{p.armBusy ? 'กำลังเปลี่ยน...' : 'เฝ้าระวังทางเข้า'}</span>
            <span className="switch-track" aria-hidden="true">
              <span className="switch-thumb" />
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
