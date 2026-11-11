import { useState } from 'react';
import { getHistory } from '../api';
import { usePoll } from '../usePoll';
import type { HistoryPoint, RangeName, Settings } from '../types';
import { LineChart, type ChartPoint } from './LineChart';

const RANGES: { value: RangeName; label: string }[] = [
  { value: '1h', label: '1 ชั่วโมง' },
  { value: '6h', label: '6 ชั่วโมง' },
  { value: '24h', label: '24 ชั่วโมง' },
];

const HISTORY_POLL_MS = 10_000;

function series(points: HistoryPoint[], pick: (p: HistoryPoint) => number | null): ChartPoint[] {
  return points.map((p) => ({ t: Date.parse(p.t), v: pick(p) }));
}

export function HistorySection({ settings }: { settings: Settings | null }) {
  const [range, setRange] = useState<RangeName>('1h');
  // ดึงประวัติทุก 10 วินาที (ช้ากว่า dashboard เพราะกราฟไม่ต้องสดทุกวินาที)
  const { data, error, loading } = usePoll((signal) => getHistory(range, signal), HISTORY_POLL_MS, [range]);
  const ready = data !== null && data.range === range;

  return (
    <section className="card" aria-labelledby="history-title">
      <div className="section-head">
        <h2 id="history-title">กราฟย้อนหลัง</h2>
        <div className="seg" role="group" aria-label="เลือกช่วงเวลา">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              className={range === r.value ? 'seg-on' : ''}
              aria-pressed={range === r.value}
              onClick={() => setRange(r.value)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {error && !ready && <p className="notice notice-warn">โหลดประวัติไม่ได้: {error.message}</p>}
      {!ready && !error && loading && <p className="muted">กำลังโหลดประวัติ...</p>}
      {!ready && !error && !loading && <p className="muted">กำลังโหลดประวัติ...</p>}

      {ready && data && (
        <>
          <div className="charts">
            <LineChart
              title="ระยะทาง (Ultrasonic)"
              unit="cm"
              digits={1}
              points={series(data.points, (p) => p.distance_cm)}
              fromMs={Date.parse(data.from)}
              toMs={Date.parse(data.to)}
              threshold={
                settings?.armed
                  ? { value: settings.intrusion_distance_cm, label: `เกณฑ์ ≤ ${settings.intrusion_distance_cm}`, alertSide: 'below' }
                  : null
              }
            />
            <LineChart
              title="อุณหภูมิ"
              unit="°C"
              digits={1}
              points={series(data.points, (p) => p.temperature_c)}
              fromMs={Date.parse(data.from)}
              toMs={Date.parse(data.to)}
              threshold={
                settings
                  ? { value: settings.heat_threshold_c, label: `เกณฑ์ ≥ ${settings.heat_threshold_c}`, alertSide: 'above' }
                  : null
              }
            />
            <LineChart
              title="น้ำ (ค่า ADC raw)"
              unit="raw 0–4095"
              digits={0}
              points={series(data.points, (p) => p.water_raw)}
              fromMs={Date.parse(data.from)}
              toMs={Date.parse(data.to)}
              fixedDomain={[0, 4095]}
              threshold={
                settings?.water_threshold_raw != null
                  ? {
                      value: settings.water_threshold_raw,
                      label: `เกณฑ์ ${settings.water_trigger === 'above' ? '≥' : '≤'} ${settings.water_threshold_raw}`,
                      alertSide: settings.water_trigger,
                    }
                  : null
              }
            />
          </div>
          <p className="small muted">
            ช่วงที่เส้นขาด = ไม่มีข้อมูลหรือเซนเซอร์ผิดพลาด (ไม่ได้แทนด้วย 0)
            {data.bucket_seconds !== null &&
              ` · ช่วงนี้แสดงค่าเฉลี่ยทุก ~${data.bucket_seconds} วินาที ดูเหตุการณ์จริงได้ที่รายการเหตุการณ์`}
          </p>
        </>
      )}
    </section>
  );
}
