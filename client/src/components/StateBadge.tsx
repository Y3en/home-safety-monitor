import type { StateView } from '../stateView';
import { Icon } from './Icon';

/** ป้ายสถานะ: ใช้ทั้งสี ไอคอน และข้อความ ไม่พึ่งสีอย่างเดียว */
export function StateBadge({ view }: { view: StateView }) {
  return (
    <span className={`badge tone-${view.tone}`}>
      <Icon name={view.icon} size={14} />
      <span>{view.label}</span>
    </span>
  );
}
