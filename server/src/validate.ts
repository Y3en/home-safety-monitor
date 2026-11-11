import type { Settings, Telemetry, WaterTrigger } from './types';

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNumberInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return isNumberInRange(v, min, max) && Number.isInteger(v);
}

// อักขระควบคุม (ใช้กันค่า sample_id แปลก ๆ)
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * ตรวจ body ของ POST /api/v1/telemetry ตามสัญญา
 * - ทุก field ต้องมี, ค่าว่างใช้ null เท่านั้น (ไม่รับ "ERR", string ตัวเลข, NaN)
 * - ใช้ typeof/=== null ไม่ใช้ truthy/falsy เพราะ 0 เป็นค่าจริง
 */
export function parseTelemetry(body: unknown, expectedDeviceId: string): Parsed<Telemetry> {
  if (!isPlainObject(body)) return { ok: false, error: 'body must be a JSON object' };

  const required = [
    'device_id',
    'sample_id',
    'frame_age_ms',
    'distance_cm',
    'temperature_c',
    'water_raw',
    'water_mv',
  ];
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(body, key)) {
      return { ok: false, error: `missing field: ${key}` };
    }
  }

  const { device_id, sample_id, frame_age_ms, distance_cm, temperature_c, water_raw, water_mv } =
    body;

  if (device_id !== expectedDeviceId) {
    return { ok: false, error: `device_id must be "${expectedDeviceId}"` };
  }
  if (
    typeof sample_id !== 'string' ||
    sample_id.length < 1 ||
    sample_id.length > 64 ||
    CONTROL_CHARS.test(sample_id)
  ) {
    return { ok: false, error: 'sample_id must be a string of 1-64 characters' };
  }
  if (!isIntInRange(frame_age_ms, 0, 5000)) {
    return { ok: false, error: 'frame_age_ms must be an integer 0-5000' };
  }
  if (distance_cm !== null && !isNumberInRange(distance_cm, 0, 600)) {
    return { ok: false, error: 'distance_cm must be a number 0-600 or null' };
  }
  if (temperature_c !== null && !isNumberInRange(temperature_c, -55, 125)) {
    return { ok: false, error: 'temperature_c must be a number -55..125 or null' };
  }

  const waterBothNull = water_raw === null && water_mv === null;
  const waterBothValid = isIntInRange(water_raw, 0, 4095) && isIntInRange(water_mv, 0, 3300);
  if (!waterBothNull && !waterBothValid) {
    return {
      ok: false,
      error: 'water_raw (integer 0-4095) and water_mv (integer 0-3300) must both be valid or both null',
    };
  }

  return {
    ok: true,
    value: {
      device_id,
      sample_id,
      frame_age_ms,
      distance_cm: distance_cm as number | null,
      temperature_c: temperature_c as number | null,
      water_raw: water_raw as number | null,
      water_mv: water_mv as number | null,
    },
  };
}

const SETTING_KEYS = [
  'armed',
  'intrusion_distance_cm',
  'heat_threshold_c',
  'water_threshold_raw',
  'water_trigger',
] as const;

/**
 * ตรวจ body ของ PUT .../settings รับเฉพาะ key ที่กำหนด (ส่งบางตัวได้) และตรวจช่วงค่า
 */
export function parseSettingsPatch(body: unknown): Parsed<Partial<Settings>> {
  if (!isPlainObject(body)) return { ok: false, error: 'body must be a JSON object' };

  const keys = Object.keys(body);
  if (keys.length === 0) return { ok: false, error: 'no settings provided' };
  for (const key of keys) {
    if (!(SETTING_KEYS as readonly string[]).includes(key)) {
      return { ok: false, error: `unknown setting: ${key}` };
    }
  }

  const patch: Partial<Settings> = {};

  if ('armed' in body) {
    if (typeof body.armed !== 'boolean') return { ok: false, error: 'armed must be true or false' };
    patch.armed = body.armed;
  }
  if ('intrusion_distance_cm' in body) {
    const v = body.intrusion_distance_cm;
    if (!isNumberInRange(v, 1, 600)) {
      return { ok: false, error: 'intrusion_distance_cm must be a number 1-600' };
    }
    patch.intrusion_distance_cm = v;
  }
  if ('heat_threshold_c' in body) {
    const v = body.heat_threshold_c;
    if (!isNumberInRange(v, -55, 125)) {
      return { ok: false, error: 'heat_threshold_c must be a number -55..125' };
    }
    patch.heat_threshold_c = v;
  }
  if ('water_threshold_raw' in body) {
    const v = body.water_threshold_raw;
    if (v !== null && !isIntInRange(v, 0, 4095)) {
      return { ok: false, error: 'water_threshold_raw must be an integer 0-4095 or null' };
    }
    patch.water_threshold_raw = v as number | null;
  }
  if ('water_trigger' in body) {
    const v = body.water_trigger;
    if (v !== 'above' && v !== 'below') {
      return { ok: false, error: 'water_trigger must be "above" or "below"' };
    }
    patch.water_trigger = v as WaterTrigger;
  }

  return { ok: true, value: patch };
}
