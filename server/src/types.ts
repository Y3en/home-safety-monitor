// ชนิดข้อมูลที่ใช้ร่วมกันใน backend ตรงกับ API contract ใน CLAUDE_WEBAPP_PROMPT.md

export type Hazard = 'intrusion' | 'heat' | 'water';

export type StateName =
  | 'normal'
  | 'alert'
  | 'sensor_error'
  | 'uncalibrated'
  | 'disarmed'
  | 'offline';

export type WaterTrigger = 'above' | 'below';

export interface Readings {
  distance_cm: number | null;
  temperature_c: number | null;
  water_raw: number | null;
  water_mv: number | null;
}

/** body ของ POST /api/v1/telemetry หลังตรวจแล้ว */
export interface Telemetry extends Readings {
  device_id: string;
  sample_id: string;
  frame_age_ms: number;
}

export interface Settings {
  armed: boolean;
  intrusion_distance_cm: number;
  heat_threshold_c: number;
  water_threshold_raw: number | null;
  water_trigger: WaterTrigger;
}

export const DEFAULT_SETTINGS: Settings = {
  armed: false,
  intrusion_distance_cm: 50,
  heat_threshold_c: 50,
  water_threshold_raw: null,
  water_trigger: 'above',
};

export interface ReadingRow extends Readings {
  id: number;
  sample_id: string;
  received_at: string; // UTC ISO-8601
  sample_time: string; // received_at - frame_age_ms (UTC ISO-8601)
  sample_ms: number; // sample_time เป็น epoch ms เพื่อ query/จัดกลุ่มเร็ว
  frame_age_ms: number;
}

export type EventKind = 'alert' | 'recovered';

export interface EventRow {
  id: number;
  hazard: Hazard;
  kind: EventKind;
  occurred_at: string;
  received_at: string;
  readings: Readings;
  threshold: number | null;
  water_trigger: WaterTrigger | null;
}

export type NewEvent = Omit<EventRow, 'id'>;

export interface DashboardResponse {
  device_id: string;
  online: boolean;
  received_at: string | null;
  sample_time_estimate: string | null;
  readings: Readings | null;
  states: Record<Hazard, StateName>;
  settings: Settings;
}
