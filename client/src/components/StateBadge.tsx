import type { StateView } from '../stateView';

/** ป้ายสถานะ: ใช้ทั้งสี ไอคอน และข้อความ ไม่พึ่งสีอย่างเดียว */
export function StateBadge({ view }: { view: StateView }) {
  return (
    <span className={`badge tone-${view.tone}`}>
      <span aria-hidden="true" className="badge-icon">
        {view.icon}
      </span>
      <span>{view.label}</span>
    </span>
  );
}
