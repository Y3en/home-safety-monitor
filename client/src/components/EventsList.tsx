import { formatDateTime } from '../format';
import { HAZARD_NAME, eventDetail } from '../stateView';
import type { EventItem } from '../types';
import type { ApiError } from '../api';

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
        <ul className="events">
          {events.map((e) => {
            const alert = e.kind === 'alert';
            return (
              <li key={e.id} className={alert ? 'ev ev-alert' : 'ev ev-ok'}>
                <span className={`badge ${alert ? 'tone-danger' : 'tone-ok'}`}>
                  <span aria-hidden="true" className="badge-icon">
                    {alert ? '⚠' : '✔'}
                  </span>
                  {alert ? 'เริ่มแจ้งเตือน' : 'กลับสู่ปกติ'}
                </span>
                <div className="ev-body">
                  <strong>{HAZARD_NAME[e.hazard]}</strong>
                  <span className="small">{eventDetail(e)}</span>
                  <span className="small muted">{formatDateTime(e.occurred_at)} (เวลาไทย)</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
