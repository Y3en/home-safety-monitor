import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  DEFAULT_SETTINGS,
  type EventKind,
  type EventRow,
  type Hazard,
  type NewEvent,
  type ReadingRow,
  type Readings,
  type Settings,
  type WaterTrigger,
} from './types';

export interface NewReading extends Readings {
  sample_id: string;
  received_at: string;
  sample_time: string;
  sample_ms: number;
  frame_age_ms: number;
}

export interface BucketRow extends Readings {
  t: number; // epoch ms (ค่าเฉลี่ยของเวลาในช่อง)
}

interface ReadingDbRow extends Readings {
  id: number;
  sample_id: string;
  received_at: string;
  sample_time: string;
  sample_ms: number;
  frame_age_ms: number;
}

interface EventDbRow {
  id: number;
  hazard: Hazard;
  kind: EventKind;
  occurred_at: string;
  received_at: string;
  distance_cm: number | null;
  temperature_c: number | null;
  water_raw: number | null;
  water_mv: number | null;
  threshold: number | null;
  water_trigger: WaterTrigger | null;
}

interface SettingsDbRow {
  armed: number;
  intrusion_distance_cm: number;
  heat_threshold_c: number;
  water_threshold_raw: number | null;
  water_trigger: WaterTrigger;
}

/**
 * ชั้นเข้าถึง SQLite (better-sqlite3 เป็นแบบ synchronous) ใช้ SQL แบบ parameterized เท่านั้น
 * ระบบนี้มีอุปกรณ์เดียว แต่ทุกตารางยังเก็บ device_id ไว้เผื่อขยาย
 */
export class Store {
  readonly db: Database.Database;

  constructor(
    file: string,
    private readonly deviceId: string,
  ) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.migrate();
    this.ensureSettings();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS readings (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id     TEXT    NOT NULL,
        sample_id     TEXT    NOT NULL,
        received_at   TEXT    NOT NULL,
        sample_time   TEXT    NOT NULL,
        sample_ms     INTEGER NOT NULL,
        frame_age_ms  INTEGER NOT NULL,
        distance_cm   REAL,
        temperature_c REAL,
        water_raw     INTEGER,
        water_mv      INTEGER,
        UNIQUE (device_id, sample_id)
      );
      CREATE INDEX IF NOT EXISTS idx_readings_sample_ms ON readings (device_id, sample_ms);

      CREATE TABLE IF NOT EXISTS events (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id     TEXT NOT NULL,
        hazard        TEXT NOT NULL,
        kind          TEXT NOT NULL,
        occurred_at   TEXT NOT NULL,
        received_at   TEXT NOT NULL,
        distance_cm   REAL,
        temperature_c REAL,
        water_raw     INTEGER,
        water_mv      INTEGER,
        threshold     REAL,
        water_trigger TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_events_time ON events (device_id, occurred_at);

      CREATE TABLE IF NOT EXISTS settings (
        device_id             TEXT PRIMARY KEY,
        armed                 INTEGER NOT NULL,
        intrusion_distance_cm REAL    NOT NULL,
        heat_threshold_c      REAL    NOT NULL,
        water_threshold_raw   INTEGER,
        water_trigger         TEXT    NOT NULL,
        updated_at            TEXT    NOT NULL
      );
    `);
  }

  private ensureSettings(): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO settings
           (device_id, armed, intrusion_distance_cm, heat_threshold_c, water_threshold_raw, water_trigger, updated_at)
         VALUES (@device_id, @armed, @intrusion_distance_cm, @heat_threshold_c, @water_threshold_raw, @water_trigger, @updated_at)`,
      )
      .run({
        device_id: this.deviceId,
        armed: DEFAULT_SETTINGS.armed ? 1 : 0,
        intrusion_distance_cm: DEFAULT_SETTINGS.intrusion_distance_cm,
        heat_threshold_c: DEFAULT_SETTINGS.heat_threshold_c,
        water_threshold_raw: DEFAULT_SETTINGS.water_threshold_raw,
        water_trigger: DEFAULT_SETTINGS.water_trigger,
        updated_at: new Date(0).toISOString(),
      });
  }

  // ---------- readings ----------

  /** เพิ่ม reading; คืน false ถ้า (device_id, sample_id) ซ้ำ (ไม่เพิ่มอะไร) */
  insertReading(r: NewReading): boolean {
    const result = this.db
      .prepare(
        `INSERT INTO readings
           (device_id, sample_id, received_at, sample_time, sample_ms, frame_age_ms,
            distance_cm, temperature_c, water_raw, water_mv)
         VALUES (@device_id, @sample_id, @received_at, @sample_time, @sample_ms, @frame_age_ms,
                 @distance_cm, @temperature_c, @water_raw, @water_mv)
         ON CONFLICT (device_id, sample_id) DO NOTHING`,
      )
      .run({ device_id: this.deviceId, ...r });
    return result.changes === 1;
  }

  /** ข้อมูลปัจจุบัน = ตัวอย่างที่มีเวลา sample ใหม่ที่สุด (ไม่ใช่ตัวที่เพิ่งรับล่าสุด) */
  latestReading(): ReadingRow | null {
    const row = this.db
      .prepare(
        `SELECT * FROM readings WHERE device_id = ? ORDER BY sample_ms DESC, id DESC LIMIT 1`,
      )
      .get(this.deviceId) as ReadingDbRow | undefined;
    return row ?? null;
  }

  countReadings(): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS n FROM readings WHERE device_id = ?`)
      .get(this.deviceId) as { n: number };
    return row.n;
  }

  countReadingsBetween(fromMs: number, toMs: number): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM readings
         WHERE device_id = ? AND sample_ms >= ? AND sample_ms <= ?`,
      )
      .get(this.deviceId, fromMs, toMs) as { n: number };
    return row.n;
  }

  rawReadingsBetween(fromMs: number, toMs: number): BucketRow[] {
    const rows = this.db
      .prepare(
        `SELECT sample_ms AS t, distance_cm, temperature_c, water_raw, water_mv
         FROM readings
         WHERE device_id = ? AND sample_ms >= ? AND sample_ms <= ?
         ORDER BY sample_ms ASC, id ASC`,
      )
      .all(this.deviceId, fromMs, toMs) as BucketRow[];
    return rows;
  }

  /** เฉลี่ยเป็นช่อง ๆ ใน SQL; AVG ข้าม null ให้เอง และคืน null ถ้าทั้งช่องเป็น null */
  bucketedReadings(fromMs: number, toMs: number, bucketMs: number): BucketRow[] {
    const rows = this.db
      .prepare(
        `SELECT CAST((sample_ms - @from) / @bucket AS INTEGER) AS b,
                AVG(sample_ms)      AS t,
                AVG(distance_cm)    AS distance_cm,
                AVG(temperature_c)  AS temperature_c,
                AVG(water_raw)      AS water_raw,
                AVG(water_mv)       AS water_mv
         FROM readings
         WHERE device_id = @device AND sample_ms >= @from AND sample_ms <= @to
         GROUP BY b
         ORDER BY b ASC`,
      )
      .all({ device: this.deviceId, from: fromMs, to: toMs, bucket: bucketMs }) as BucketRow[];
    return rows;
  }

  pruneReadingsBefore(ms: number): number {
    return this.db
      .prepare(`DELETE FROM readings WHERE device_id = ? AND sample_ms < ?`)
      .run(this.deviceId, ms).changes;
  }

  // ---------- events ----------

  insertEvent(e: NewEvent): void {
    this.db
      .prepare(
        `INSERT INTO events
           (device_id, hazard, kind, occurred_at, received_at,
            distance_cm, temperature_c, water_raw, water_mv, threshold, water_trigger)
         VALUES (@device_id, @hazard, @kind, @occurred_at, @received_at,
                 @distance_cm, @temperature_c, @water_raw, @water_mv, @threshold, @water_trigger)`,
      )
      .run({
        device_id: this.deviceId,
        hazard: e.hazard,
        kind: e.kind,
        occurred_at: e.occurred_at,
        received_at: e.received_at,
        distance_cm: e.readings.distance_cm,
        temperature_c: e.readings.temperature_c,
        water_raw: e.readings.water_raw,
        water_mv: e.readings.water_mv,
        threshold: e.threshold,
        water_trigger: e.water_trigger,
      });
  }

  listEvents(limit: number): EventRow[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM events WHERE device_id = ? ORDER BY occurred_at DESC, id DESC LIMIT ?`,
      )
      .all(this.deviceId, limit) as EventDbRow[];
    return rows.map((r) => ({
      id: r.id,
      hazard: r.hazard,
      kind: r.kind,
      occurred_at: r.occurred_at,
      received_at: r.received_at,
      readings: {
        distance_cm: r.distance_cm,
        temperature_c: r.temperature_c,
        water_raw: r.water_raw,
        water_mv: r.water_mv,
      },
      threshold: r.threshold,
      water_trigger: r.water_trigger,
    }));
  }

  /** event ล่าสุดของแต่ละภัย ใช้กู้สถานะ "อยู่ในเหตุหรือไม่" หลัง restart */
  lastEventKinds(): Record<Hazard, EventKind | null> {
    const result: Record<Hazard, EventKind | null> = {
      intrusion: null,
      heat: null,
      water: null,
    };
    const stmt = this.db.prepare(
      `SELECT kind FROM events WHERE device_id = ? AND hazard = ? ORDER BY id DESC LIMIT 1`,
    );
    for (const hazard of Object.keys(result) as Hazard[]) {
      const row = stmt.get(this.deviceId, hazard) as { kind: EventKind } | undefined;
      result[hazard] = row?.kind ?? null;
    }
    return result;
  }

  // ---------- settings ----------

  getSettings(): Settings {
    const row = this.db
      .prepare(`SELECT * FROM settings WHERE device_id = ?`)
      .get(this.deviceId) as SettingsDbRow;
    return {
      armed: row.armed === 1,
      intrusion_distance_cm: row.intrusion_distance_cm,
      heat_threshold_c: row.heat_threshold_c,
      water_threshold_raw: row.water_threshold_raw,
      water_trigger: row.water_trigger,
    };
  }

  saveSettings(s: Settings, updatedAt: string): void {
    this.db
      .prepare(
        `UPDATE settings
            SET armed = @armed,
                intrusion_distance_cm = @intrusion_distance_cm,
                heat_threshold_c = @heat_threshold_c,
                water_threshold_raw = @water_threshold_raw,
                water_trigger = @water_trigger,
                updated_at = @updated_at
          WHERE device_id = @device_id`,
      )
      .run({
        device_id: this.deviceId,
        armed: s.armed ? 1 : 0,
        intrusion_distance_cm: s.intrusion_distance_cm,
        heat_threshold_c: s.heat_threshold_c,
        water_threshold_raw: s.water_threshold_raw,
        water_trigger: s.water_trigger,
        updated_at: updatedAt,
      });
  }

  /** ห่อหลายคำสั่งให้สำเร็จหรือล้มทั้งชุด */
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  close(): void {
    this.db.close();
  }
}
