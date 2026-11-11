import { useState } from 'react';
import { getDashboard, getEvents, getMeta, putSettings } from './api';
import { EventsList } from './components/EventsList';
import { Header, type ConnectionView } from './components/Header';
import { HistorySection } from './components/HistorySection';
import { SensorCard } from './components/SensorCard';
import { SettingsPanel } from './components/SettingsPanel';
import { fmtNum } from './format';
import { HAZARD_NAME, stateView } from './stateView';
import type { Hazard, Settings } from './types';
import { usePoll } from './usePoll';

const DASHBOARD_POLL_MS = 2000;
const HAZARDS: Hazard[] = ['intrusion', 'heat', 'water'];

export default function App() {
  // bump เพิ่มค่าเพื่อสั่งให้ดึง dashboard/events ใหม่ทันทีหลังบันทึกตั้งค่า
  const [bump, setBump] = useState(0);
  const [armBusy, setArmBusy] = useState(false);
  const [armError, setArmError] = useState<string | null>(null);

  const dash = usePoll(getDashboard, DASHBOARD_POLL_MS, [bump]);
  const meta = usePoll(getMeta, 60_000, []);
  const d = dash.data;

  // เหตุการณ์ดึงเมื่อสถานะเปลี่ยน (event เกิดตอนสถานะเปลี่ยนเท่านั้น) และเผื่อดึงซ้ำทุก 30 วินาที
  const statesKey = d ? JSON.stringify(d.states) : '';
  const events = usePoll((signal) => getEvents(50, signal), 30_000, [statesKey, bump]);

  // แยก "ติดต่อ backend ไม่ได้" ออกจาก "backend ปกติ แต่อุปกรณ์ออฟไลน์"
  const backendDown = dash.error !== null;
  const deviceOffline = d !== null && !backendDown && !d.online;
  const noData = d !== null && d.received_at === null;
  // ข้อมูลที่แสดงไม่ใช่ค่าปัจจุบัน: backend ล่ม หรืออุปกรณ์ offline
  const stale = backendDown || d === null || !d.online;

  let connection: ConnectionView;
  if (backendDown) connection = { label: 'ติดต่อ backend ไม่ได้', icon: '✖', tone: 'warn' };
  else if (d === null) connection = { label: 'กำลังเชื่อมต่อ...', icon: '…', tone: 'muted' };
  else if (d.online) connection = { label: 'อุปกรณ์ออนไลน์', icon: '●', tone: 'ok' };
  else if (noData) connection = { label: 'ยังไม่มีข้อมูลจากอุปกรณ์', icon: '○', tone: 'muted' };
  else connection = { label: 'อุปกรณ์ออฟไลน์', icon: '○', tone: 'muted' };

  async function saveSettings(patch: Partial<Settings>) {
    await putSettings(patch);
    setBump((b) => b + 1);
  }

  async function toggleArm() {
    if (!d) return;
    setArmBusy(true);
    setArmError(null);
    try {
      await saveSettings({ armed: !d.settings.armed });
    } catch (err) {
      setArmError(err instanceof Error ? err.message : 'เปลี่ยนสถานะเฝ้าระวังไม่สำเร็จ');
    } finally {
      setArmBusy(false);
    }
  }

  const settings = d?.settings ?? null;
  const r = d?.readings ?? null;
  const viewOf = (h: Hazard) => stateView(h, backendDown || d === null ? 'unknown' : d.states[h]);
  const activeAlerts = !backendDown && d?.online ? HAZARDS.filter((h) => d.states[h] === 'alert') : [];

  return (
    <div className="app">
      {meta.data?.mode === 'simulation' && (
        <div className="sim-banner" role="note">
          ◆ ข้อมูลจำลอง — ข้อมูลทั้งหมดมาจาก simulator ไม่ใช่อุปกรณ์จริง
        </div>
      )}

      <Header
        connection={connection}
        lastSample={d?.sample_time_estimate ?? null}
        lastSampleIsStale={stale}
        armed={settings ? settings.armed : null}
        armDisabled={backendDown}
        armBusy={armBusy}
        onToggleArm={() => void toggleArm()}
      />

      <main className="main">
        {armError && <p className="notice notice-danger">{armError}</p>}

        {backendDown && (
          <p className="notice notice-warn" role="alert">
            ติดต่อ backend ไม่ได้ ({dash.error?.message}) — กำลังลองใหม่ทุก 2 วินาที
            {d ? ' ค่าที่เห็นเป็นค่าล่าสุดที่เคยโหลดได้ ไม่ใช่สถานะปัจจุบัน' : ''}
          </p>
        )}
        {deviceOffline && !noData && (
          <p className="notice notice-muted" role="status">
            backend ทำงานปกติ แต่อุปกรณ์ไม่ส่งข้อมูลเกิน 10 วินาที — ตอนนี้ไม่ทราบสถานะความปลอดภัยของบ้าน
            (ประวัติเหตุการณ์เดิมยังดูได้ด้านล่าง)
          </p>
        )}
        {noData && !backendDown && (
          <p className="notice notice-muted" role="status">
            ยังไม่มีข้อมูลจากอุปกรณ์ — เมื่อ ESP หรือ simulator เริ่มส่งข้อมูล ค่าจะแสดงที่นี่
          </p>
        )}
        {activeAlerts.length > 0 && (
          <p className="notice notice-danger" role="alert">
            <strong>สถานะผิดปกติ:</strong> {activeAlerts.map((h) => HAZARD_NAME[h]).join(' · ')}
            <span className="small"> — ประเมินจากค่าเซนเซอร์ตามเกณฑ์ที่ตั้งไว้เท่านั้น ยังไม่ใช่การยืนยันว่ามีผู้บุกรุกหรือเพลิงไหม้</span>
          </p>
        )}

        {dash.loading && d === null && !dash.error && <p className="muted">กำลังโหลดข้อมูล...</p>}

        <div className="cards">
          <SensorCard
            title="ระยะทาง"
            hint="Ultrasonic (HC-SR04) ใกล้ทางเข้า"
            value={r && r.distance_cm !== null ? fmtNum(r.distance_cm, 1) : null}
            unit="cm"
            sensorError={r !== null && r.distance_cm === null}
            stale={stale}
            view={viewOf('intrusion')}
            threshold={
              settings
                ? `แจ้งเมื่อระยะ ≤ ${fmtNum(settings.intrusion_distance_cm, 0)} cm ${settings.armed ? '(เปิดเฝ้าระวังอยู่)' : '(ยังไม่เปิดเฝ้าระวัง)'}`
                : '—'
            }
          />
          <SensorCard
            title="อุณหภูมิ"
            hint="KY-001 / DS18B20"
            value={r && r.temperature_c !== null ? fmtNum(r.temperature_c, 1) : null}
            unit="°C"
            sensorError={r !== null && r.temperature_c === null}
            stale={stale}
            view={viewOf('heat')}
            threshold={settings ? `แจ้งเมื่ออุณหภูมิ ≥ ${fmtNum(settings.heat_threshold_c, 1)} °C` : '—'}
            note="ค่าเริ่มต้น 50 °C เป็นค่าสำหรับทดลอง ปรับตามงานจริง ไม่ใช่มาตรฐานแจ้งเหตุเพลิงไหม้"
          />
          <SensorCard
            title="น้ำ"
            hint="Water level module (ค่า ADC raw 0–4095)"
            value={r && r.water_raw !== null ? fmtNum(r.water_raw) : null}
            unit="raw"
            sensorError={r !== null && r.water_raw === null}
            stale={stale}
            view={viewOf('water')}
            secondary={r && r.water_mv !== null ? `แรงดันประมาณ ${fmtNum(r.water_mv)} mV` : undefined}
            threshold={
              settings
                ? settings.water_threshold_raw === null
                  ? 'ยังไม่ตั้งเกณฑ์ — ดูวิธีสอบเทียบในส่วน "ตั้งค่า"'
                  : `แจ้งเมื่อ raw ${settings.water_trigger === 'above' ? '≥' : '≤'} ${fmtNum(settings.water_threshold_raw)}`
                : '—'
            }
            note="ยังไม่ได้สอบเทียบเป็นความสูงน้ำ จึงไม่แสดงเป็น cm หรือเปอร์เซ็นต์น้ำท่วม"
          />
        </div>

        <HistorySection settings={settings} />

        <div className="two-col">
          <EventsList events={events.data?.events ?? null} loading={events.loading} error={events.error} />
          <SettingsPanel settings={settings} disabled={backendDown} onSave={saveSettings} />
        </div>
      </main>

      <footer className="footer small muted">
        Home Safety Monitor · Final Project Embedded System · อ่านค่าอย่างเดียว ไม่สั่งควบคุมอุปกรณ์
      </footer>
    </div>
  );
}
