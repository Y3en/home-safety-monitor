import type { EventItem, Hazard, StateName } from './types';
import { fmtNum } from './format';
import type { IconName } from './components/Icon';

export type Tone = 'ok' | 'danger' | 'warn' | 'info' | 'muted';

export interface StateView {
  label: string;
  icon: IconName; // ไอคอนประกอบเพื่อไม่ใช้สีอย่างเดียว
  tone: Tone;
}

// ถ้อยคำตามข้อกำหนด: ไม่ยืนยันว่าพบคนร้ายหรือไฟไหม้ และไม่อ้างว่าเป็นระดับน้ำจริง
export const HAZARD_NAME: Record<Hazard, string> = {
  intrusion: 'วัตถุใกล้ทางเข้า',
  heat: 'ความร้อนผิดปกติ',
  water: 'ตรวจพบน้ำ',
};

export function stateView(hazard: Hazard, state: StateName | 'unknown'): StateView {
  switch (state) {
    case 'normal':
      return { label: 'ปกติ', icon: 'check', tone: 'ok' };
    case 'alert':
      return { label: HAZARD_NAME[hazard], icon: 'alert', tone: 'danger' };
    case 'sensor_error':
      return { label: 'เซนเซอร์ผิดพลาด', icon: 'x', tone: 'warn' };
    case 'uncalibrated':
      return { label: 'ยังไม่สอบเทียบ', icon: 'sliders', tone: 'info' };
    case 'disarmed':
      return { label: 'ยังไม่เปิดเฝ้าระวัง', icon: 'pause', tone: 'muted' };
    case 'offline':
      return { label: 'ไม่ทราบสถานะ (ออฟไลน์)', icon: 'help', tone: 'muted' };
    default:
      return { label: 'ไม่ทราบสถานะ', icon: 'help', tone: 'muted' };
  }
}

/** ข้อความอธิบายค่าตอนเกิดเหตุ ใช้ในรายการเหตุการณ์ */
export function eventDetail(e: EventItem): string {
  const r = e.readings;
  const t = e.threshold;
  switch (e.hazard) {
    case 'intrusion':
      return t === null
        ? `ระยะ ${fmtNum(r.distance_cm, 1)} cm`
        : `ระยะ ${fmtNum(r.distance_cm, 1)} cm (เกณฑ์ ≤ ${fmtNum(t, 0)} cm)`;
    case 'heat':
      return t === null
        ? `${fmtNum(r.temperature_c, 1)} °C`
        : `${fmtNum(r.temperature_c, 1)} °C (เกณฑ์ ≥ ${fmtNum(t, 1)} °C)`;
    case 'water': {
      const op = e.water_trigger === 'below' ? '≤' : '≥';
      const base = `ค่า raw ${fmtNum(r.water_raw)} (ประมาณ ${fmtNum(r.water_mv)} mV)`;
      return t === null ? base : `${base} (เกณฑ์ ${op} ${fmtNum(t)})`;
    }
  }
}
