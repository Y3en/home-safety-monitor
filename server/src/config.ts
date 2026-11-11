import path from 'node:path';

export type DataMode = 'live' | 'simulation';

export interface Config {
  port: number;
  host: string;
  deviceId: string;
  deviceToken: string;
  databasePath: string;
  dataMode: DataMode;
  staticDir: string;
  retentionDays: number; // 0 = เก็บตลอด
  forceHttps: boolean;
  trustProxy: boolean;
  production: boolean;
}

// โฟลเดอร์ root ของโปรเจกต์ (server/src หรือ server/dist อยู่ลึกจาก root 2 ชั้น)
export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

const PLACEHOLDER = /^change-?me/i;

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

/** อ่านและตรวจ environment variables; ถ้าขาดหรือผิดจะ throw พร้อมรายการปัญหาทั้งหมด */
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  rootDir: string = PROJECT_ROOT,
): Config {
  const errors: string[] = [];
  const production = env.NODE_ENV === 'production';

  const required = (key: string): string => {
    const value = env[key]?.trim();
    if (!value) {
      errors.push(`${key} ยังไม่ได้ตั้งค่า`);
      return '';
    }
    if (production && PLACEHOLDER.test(value)) {
      errors.push(`${key} ยังเป็นค่าตัวอย่าง (change-me...) ห้ามใช้ใน production`);
    }
    return value;
  };

  const deviceToken = required('DEVICE_API_TOKEN');

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT ต้องเป็นจำนวนเต็ม 1-65535');
  }

  const modeRaw = (env.DATA_MODE ?? 'live').trim();
  if (modeRaw !== 'live' && modeRaw !== 'simulation') {
    errors.push('DATA_MODE ต้องเป็น live หรือ simulation');
  }
  const dataMode: DataMode = modeRaw === 'simulation' ? 'simulation' : 'live';

  const retentionDays = Number(env.RETENTION_DAYS ?? 30);
  if (!Number.isFinite(retentionDays) || retentionDays < 0) {
    errors.push('RETENTION_DAYS ต้องเป็นตัวเลข >= 0 (0 = เก็บตลอด)');
  }

  // ไม่ตั้ง DATABASE_PATH ก็ยังแยกไฟล์ live/simulation ให้ ข้อมูลจำลองจะไม่ปนกับข้อมูลจริง
  const dbRaw =
    env.DATABASE_PATH?.trim() ||
    (dataMode === 'simulation' ? './data/simulated.db' : './data/live.db');
  const databasePath = dbRaw === ':memory:' ? dbRaw : path.resolve(rootDir, dbRaw);

  if (errors.length > 0) {
    throw new Error(`ตั้งค่า environment ไม่ถูกต้อง:\n - ${errors.join('\n - ')}`);
  }

  return {
    port,
    host: env.HOST?.trim() || '0.0.0.0',
    deviceId: env.DEVICE_ID?.trim() || 'home-01',
    deviceToken,
    databasePath,
    dataMode,
    staticDir: path.resolve(rootDir, env.STATIC_DIR?.trim() || 'client/dist'),
    retentionDays,
    forceHttps: parseBool(env.FORCE_HTTPS, false),
    trustProxy: parseBool(env.TRUST_PROXY, false),
    production,
  };
}
