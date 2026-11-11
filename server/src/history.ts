import type { BucketRow, Store } from './db';

export const RANGES = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
} as const;

export type RangeName = keyof typeof RANGES;

export function isRangeName(v: unknown): v is RangeName {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(RANGES, v);
}

/** response ต้องไม่เกิน 500 จุด: ข้อมูลจริง <= 250 จุด + จุดคั่นช่องว่างอีก <= 249 จุด */
export const MAX_DATA_POINTS = 250;

/** ห่างกันเกินนี้ (หรือ 3 เท่าของความกว้างช่อง) ถือว่าข้อมูลขาด ตรงกับเกณฑ์ offline 10 วินาที */
const MIN_GAP_MS = 10_000;

export interface HistoryPoint {
  t: string;
  distance_cm: number | null;
  temperature_c: number | null;
  water_raw: number | null;
  water_mv: number | null;
}

export interface HistoryResult {
  from: string;
  to: string;
  bucket_seconds: number | null;
  points: HistoryPoint[];
}

function round(v: number | null, digits: number): number | null {
  if (v === null || v === undefined) return null;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function toPoint(row: BucketRow): HistoryPoint {
  return {
    t: new Date(Math.round(row.t)).toISOString(),
    distance_cm: round(row.distance_cm, 2),
    temperature_c: round(row.temperature_c, 2),
    water_raw: round(row.water_raw, 0),
    water_mv: round(row.water_mv, 0),
  };
}

function nullMarker(atMs: number): HistoryPoint {
  return {
    t: new Date(Math.round(atMs)).toISOString(),
    distance_cm: null,
    temperature_c: null,
    water_raw: null,
    water_mv: null,
  };
}

/**
 * ประวัติสำหรับกราฟ
 * - ถ้ามีตัวอย่างไม่เกิน 250 ตัวคืนตามจริง ถ้ามากกว่านั้นเฉลี่ยเป็นช่องเวลาเท่า ๆ กันใน SQL
 * - ค่า null คงเป็น null (ช่องที่ไม่มีค่าที่ valid เลยจะเป็น null ไม่ถูกเติม 0)
 * - ที่ข้อมูลขาดนานเกินเกณฑ์ จะแทรกจุดที่ค่าเป็น null ทั้งหมดไว้กลางช่องว่าง
 *   เพื่อให้กราฟตัดเส้น ไม่ลากผ่านเหมือนมีข้อมูลต่อเนื่อง
 * หมายเหตุ: ช่วงที่ถูกเฉลี่ย ค่าสูง/ต่ำสั้น ๆ อาจถูกเฉลี่ยหาย ดูเหตุการณ์จริงได้ที่ /events
 */
export function buildHistory(store: Store, nowMs: number, range: RangeName): HistoryResult {
  const toMs = nowMs;
  const fromMs = nowMs - RANGES[range];

  const count = store.countReadingsBetween(fromMs, toMs);
  let bucketMs: number | null = null;
  let rows: BucketRow[];
  if (count <= MAX_DATA_POINTS) {
    rows = store.rawReadingsBetween(fromMs, toMs);
  } else {
    bucketMs = Math.ceil((toMs - fromMs) / MAX_DATA_POINTS);
    rows = store.bucketedReadings(fromMs, toMs, bucketMs);
  }

  const gapMs = Math.max(MIN_GAP_MS, 3 * (bucketMs ?? 0));
  const points: HistoryPoint[] = [];
  let prevT: number | null = null;
  for (const row of rows) {
    if (prevT !== null && row.t - prevT > gapMs) {
      points.push(nullMarker((prevT + row.t) / 2));
    }
    points.push(toPoint(row));
    prevT = row.t;
  }

  return {
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
    bucket_seconds: bucketMs === null ? null : Math.round((bucketMs / 1000) * 10) / 10,
    points,
  };
}
