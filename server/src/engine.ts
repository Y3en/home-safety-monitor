import type { Hazard, NewEvent, Readings, Settings, StateName } from './types';

export const HAZARDS: Hazard[] = ['intrusion', 'heat', 'water'];

/** ต้องเห็นค่าที่ valid ติดกันกี่ตัวอย่างจึงเข้า alert / กลับ normal */
export const CONFIRM_SAMPLES = 2;

/** อายุ sample ล่าสุดไม่เกินนี้ถึงถือว่าอุปกรณ์ online (ใช้ตัดสินช่องว่างของข้อมูลด้วย) */
export const ONLINE_WINDOW_MS = 10_000;

/** ผลการดูข้อมูลหนึ่งตัวอย่างต่อหนึ่งภัย (ยังไม่ผ่านการยืนยัน) */
export type SampleClass = 'alert' | 'normal' | 'sensor_error' | 'uncalibrated' | 'disarmed';

/**
 * ตัดสินจากตัวอย่างเดียวว่าแต่ละภัยเป็นอย่างไรเมื่อเทียบกับ settings
 * ใช้ === null ไม่ใช้ truthy เพราะ distance/temperature/water เป็น 0 ได้จริง
 */
export function classify(hazard: Hazard, r: Readings, s: Settings): SampleClass {
  switch (hazard) {
    case 'intrusion':
      if (r.distance_cm === null) return 'sensor_error';
      if (!s.armed) return 'disarmed';
      return r.distance_cm <= s.intrusion_distance_cm ? 'alert' : 'normal';
    case 'heat':
      if (r.temperature_c === null) return 'sensor_error';
      return r.temperature_c >= s.heat_threshold_c ? 'alert' : 'normal';
    case 'water': {
      if (r.water_raw === null) return 'sensor_error';
      if (s.water_threshold_raw === null) return 'uncalibrated';
      const hit =
        s.water_trigger === 'above'
          ? r.water_raw >= s.water_threshold_raw
          : r.water_raw <= s.water_threshold_raw;
      return hit ? 'alert' : 'normal';
    }
  }
}

function thresholdOf(hazard: Hazard, s: Settings): number | null {
  if (hazard === 'intrusion') return s.intrusion_distance_cm;
  if (hazard === 'heat') return s.heat_threshold_c;
  return s.water_threshold_raw;
}

export interface SampleInput {
  sample_ms: number;
  sample_time: string;
  received_at: string;
  readings: Readings;
}

type Latch = 'alert' | 'normal' | null;

/**
 * เครื่องสถานะของทั้ง 3 ภัย เก็บเฉพาะตัวนับยืนยันไว้ในหน่วยความจำ
 * ส่วน "ตอนนี้อยู่ในเหตุหรือไม่" (latched) กู้จาก event ล่าสุดใน DB ตอนเริ่ม
 * จึงไม่เกิด alert ซ้ำเมื่อ restart และช่วงยืนยันหลัง restart ต้องรอข้อมูลใหม่
 */
export class StateEngine {
  private runs: Record<Hazard, { alert: number; normal: number }> = {
    intrusion: { alert: 0, normal: 0 },
    heat: { alert: 0, normal: 0 },
    water: { alert: 0, normal: 0 },
  };
  private latched: Record<Hazard, Latch>;
  private settingsChangedMs: number | null = null;
  /** เวลา sample (epoch ms) ของข้อมูลล่าสุดที่ใช้ตัดสินแล้ว */
  latestSampleMs: number | null;

  constructor(init: {
    lastEventKinds: Record<Hazard, 'alert' | 'recovered' | null>;
    latestSampleMs: number | null;
  }) {
    const toLatch = (k: 'alert' | 'recovered' | null): Latch =>
      k === 'alert' ? 'alert' : k === 'recovered' ? 'normal' : null;
    this.latched = {
      intrusion: toLatch(init.lastEventKinds.intrusion),
      heat: toLatch(init.lastEventKinds.heat),
      water: toLatch(init.lastEventKinds.water),
    };
    this.latestSampleMs = init.latestSampleMs;
  }

  /** ตัวอย่างนี้ใหม่กว่าข้อมูลล่าสุดหรือไม่ (ถ้าเก่ากว่าเก็บเป็นประวัติอย่างเดียว) */
  isNewest(sampleMs: number): boolean {
    return this.latestSampleMs === null || sampleMs > this.latestSampleMs;
  }

  /** เปลี่ยน settings หรือเพิ่งเปิด armed: เริ่มนับยืนยันใหม่ และไม่ใช้ข้อมูลที่เกิดก่อนหน้านี้ตัดสิน */
  onSettingsChanged(atMs: number): void {
    this.settingsChangedMs = atMs;
    for (const h of HAZARDS) this.runs[h] = { alert: 0, normal: 0 };
  }

  /**
   * ประมวลผลตัวอย่างที่ "ใหม่ที่สุด" หนึ่งตัวอย่าง คืน event ที่ต้องบันทึก
   * (เฉพาะตอนเข้า alert หรือยืนยันกลับ normal เท่านั้น)
   */
  process(sample: SampleInput, settings: Settings): NewEvent[] {
    // ถ้าระหว่างตัวอย่างก่อนหน้ากับตัวนี้ห่างเกินเกณฑ์ offline แปลว่าอุปกรณ์เคยหลุด:
    // ล้างตัวนับยืนยัน (offline ไม่นับเป็นข้อมูลปกติ และไม่ถือว่าอันตรายหายแล้ว)
    if (
      this.latestSampleMs !== null &&
      sample.sample_ms - this.latestSampleMs > ONLINE_WINDOW_MS
    ) {
      for (const h of HAZARDS) this.runs[h] = { alert: 0, normal: 0 };
    }
    this.latestSampleMs = sample.sample_ms;
    const eligible = this.settingsChangedMs === null || sample.sample_ms >= this.settingsChangedMs;
    const events: NewEvent[] = [];

    for (const hazard of HAZARDS) {
      const cls = classify(hazard, sample.readings, settings);
      const run = this.runs[hazard];

      if (cls !== 'alert' && cls !== 'normal') {
        // null / disarmed / uncalibrated: ล้างตัวนับ แต่ไม่ถือว่าอันตรายหายแล้ว
        run.alert = 0;
        run.normal = 0;
        continue;
      }
      if (!eligible) continue; // ข้อมูลเก่ากว่าการเปลี่ยน settings ไม่ใช้ตัดสิน

      if (cls === 'alert') {
        run.alert += 1;
        run.normal = 0;
        if (run.alert >= CONFIRM_SAMPLES && this.latched[hazard] !== 'alert') {
          this.latched[hazard] = 'alert';
          events.push(this.makeEvent(hazard, 'alert', sample, settings));
        }
      } else {
        run.normal += 1;
        run.alert = 0;
        if (run.normal >= CONFIRM_SAMPLES) {
          if (this.latched[hazard] === 'alert') {
            events.push(this.makeEvent(hazard, 'recovered', sample, settings));
          }
          this.latched[hazard] = 'normal';
        }
      }
    }
    return events;
  }

  /**
   * สถานะที่แสดงของแต่ละภัยเมื่ออุปกรณ์ online:
   * ถ้ายังอยู่ในเหตุ (ยังไม่ยืนยันกลับ normal) ต้องยังเป็น alert
   * ส่วนตัวอย่างที่ผิดปกติครั้งแรกยังไม่ถึง 2 ตัวอย่างจะยังไม่เปลี่ยนเป็น alert
   */
  displayState(hazard: Hazard, readings: Readings, settings: Settings): StateName {
    const cls = classify(hazard, readings, settings);
    if (cls === 'alert' || cls === 'normal') {
      return this.latched[hazard] === 'alert' ? 'alert' : 'normal';
    }
    return cls;
  }

  private makeEvent(
    hazard: Hazard,
    kind: 'alert' | 'recovered',
    sample: SampleInput,
    settings: Settings,
  ): NewEvent {
    return {
      hazard,
      kind,
      occurred_at: sample.sample_time,
      received_at: sample.received_at,
      readings: sample.readings,
      threshold: thresholdOf(hazard, settings),
      water_trigger: hazard === 'water' ? settings.water_trigger : null,
    };
  }
}
