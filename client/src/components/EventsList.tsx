import { formatDateTime } from '../format';
import { HAZARD_NAME, eventDetail } from '../stateView';
import type { EventItem } from '../types';
import type { ApiError } from '../api';
import { Icon } from './Icon';

interface Props {
  events: EventItem[] | null;
  loading: boolean;
  error: ApiError | null;
}

export function EventsList({ events, loading, error }: Props) {
  return (
    <section className="card" aria-labelledby="events-title">
      <h2 id="events-title">เหตุการณ์ล่าสุด</h2>
      {error && events === null && <p className="notice notice-warn">โหลดเหตุการณ์ไม่ได้: {error.message}</p>}
      {loading && events === null && !error && <p className="muted">กำลังโหลด...</p>}
      {events !== null && events.length === 0 && (
        <p className="muted">ยังไม่มีเหตุการณ์ (บันทึกเฉพาะตอนเข้าสู่การแจ้งเตือน และตอนยืนยันว่ากลับสู่ปกติ)</p>
      )}
      {events !== null && events.length > 0 && (
        <ol className="timeline">
          {events.map((e) => {
            const alert = e.kind === 'alert';
            return (
              <li key={e.id} className={`tl-item tone-${alert ? 'danger' : 'ok'}`}>
                <span className="tl-dot">
                  <Icon name={alert ? 'alert' : 'check'} size={15} />
                </span>
                <div className="tl-body">
                  <div className="tl-top">
                    <strong>{HAZARD_NAME[e.hazard]}</strong>
                    <span className="tl-kind">{alert ? 'เริ่มแจ้งเตือน' : 'กลับสู่ปกติ'}</span>
                  </div>
                  <span className="small">{eventDetail(e)}</span>
                  <time className="small muted" dateTime={e.occurred_at}>
                    {formatDateTime(e.occurred_at)} (เวลาไทย)
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
