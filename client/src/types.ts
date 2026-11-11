// ชนิดข้อมูลของ API (ตรงกับ contract) ฝั่ง frontend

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

export interface Settings {
  armed: boolean;
  intrusion_distance_cm: number;
  heat_threshold_c: number;
  water_threshold_raw: number | null;
  water_trigger: WaterTrigger;
}

export interface Dashboard {
  device_id: string;
  online: boolean;
  received_at: string | null;
  sample_time_estimate: string | null;
  readings: Readings | null;
  states: Record<Hazard, StateName>;
  settings: Settings;
}

export type RangeName = '1h' | '6h' | '24h';

export interface HistoryPoint extends Readings {
  t: string;
}

export interface HistoryResponse {
  device_id: string;
  range: RangeName;
  from: string;
  to: string;
  bucket_seconds: number | null;
  points: HistoryPoint[];
}

export interface EventItem {
  id: number;
  hazard: Hazard;
  kind: 'alert' | 'recovered';
  occurred_at: string;
  received_at: string;
  readings: Readings;
  threshold: number | null;
  water_trigger: WaterTrigger | null;
}

export interface EventsResponse {
  device_id: string;
  events: EventItem[];
}

export interface Meta {
  mode: 'live' | 'simulation';
  device_id: string;
}
