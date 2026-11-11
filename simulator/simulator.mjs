#!/usr/bin/env node
// ตัวจำลอง ESP32-S3: ส่ง HTTP POST JSON ไป API จริง (/api/v1/telemetry) ตาม contract เดียวกับ firmware
// ใช้ได้กับ Node 18+ ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
//
// ตัวอย่าง:
//   node simulator/simulator.mjs                        # ค่าปกติ ส่งทุก 2 วินาที
//   node simulator/simulator.mjs --scenario cycle       # วนสาธิตทางเข้า/ความร้อน/น้ำ/null/หยุดส่ง
//   node simulator/simulator.mjs --scenario heat        # อุณหภูมิสูงต่อเนื่อง
//   node simulator/simulator.mjs --once                 # ส่งครั้งเดียวแล้วจบ
//
// ตั้งค่าผ่าน env หรือ flag: SIM_URL, DEVICE_API_TOKEN, DEVICE_ID, SIM_INTERVAL_MS
// (อ่านจากไฟล์ .env ที่ root ให้ด้วยถ้ามี)

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------- โหลด .env แบบง่าย ๆ (ไม่ต้องใช้ dotenv) ----------
const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(rootDir, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

// ---------- อ่านอาร์กิวเมนต์ ----------
const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = args[i + 1];
  return next === undefined || next.startsWith('--') ? true : next;
}

if (flag('help', false) || flag('h', false)) {
  console.log(`ใช้งาน: node simulator/simulator.mjs [--scenario ชื่อ] [--url URL] [--interval ms] [--once]

scenario:
  normal         ค่าปกติ (ค่าเริ่มต้น)
  intrusion      วัตถุใกล้ (distance 30 cm)
  heat           อุณหภูมิ 58 °C
  water          water raw สูง (ใช้กับ threshold above)
  water-below    water raw ต่ำ (ใช้กับ threshold below)
  null-distance  distance เป็น null
  null-temp      temperature เป็น null
  null-water     water_raw/water_mv เป็น null
  null-all       ทุกเซนเซอร์เป็น null (อุปกรณ์ online แต่เซนเซอร์เสีย)
  zero           ทุกค่าเป็น 0 (ทดสอบว่า 0 เป็นค่าจริง)
  retry-dup      ส่ง sample เดิมซ้ำสองครั้ง (ทดสอบ sample_id ซ้ำ)
  offline        ส่งปกติ 10 วินาทีแล้วหยุดส่ง (ทดสอบ offline)
  cycle          วนสาธิตทุกเหตุการณ์ ใช้โชว์/ทดสอบ UI

อย่าลืมเปิด "เฝ้าระวังทางเข้า" บนเว็บ และตั้ง water threshold ก่อนดู intrusion/water alert`);
  process.exit(0);
}

const baseUrl = String(flag('url', process.env.SIM_URL ?? `http://localhost:${process.env.PORT ?? 3000}`)).replace(/\/+$/, '');
const token = String(flag('token', process.env.DEVICE_API_TOKEN ?? ''));
const deviceId = String(flag('device', process.env.DEVICE_ID ?? 'home-01'));
const intervalMs = Number(flag('interval', process.env.SIM_INTERVAL_MS ?? 2000));
const scenarioName = String(flag('scenario', 'normal'));
const once = flag('once', false) === true;

if (!token) {
  console.error('ไม่พบ DEVICE_API_TOKEN (ตั้งใน .env หรือ env หรือใช้ --token)');
  process.exit(1);
}

// ---------- ค่าจำลอง ----------
// sample_id ต้องขึ้นต้นด้วย "sim-" เพื่อให้ backend โหมด live ปฏิเสธ (กันข้อมูลจำลองปนข้อมูลจริง)
const bootNonce = Math.random().toString(16).slice(2, 8);
let seq = 0;
const startedAt = Date.now();

const jitter = (base, amp) => base + (Math.random() * 2 - 1) * amp;
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
const mvFromRaw = (raw) => Math.round((raw * 3300) / 4095);

function normalFrame() {
  const raw = Math.round(jitter(120, 25));
  return {
    distance_cm: round(jitter(180, 15), 1),
    temperature_c: round(jitter(28.5, 0.4), 2),
    water_raw: raw,
    water_mv: mvFromRaw(raw),
  };
}

const scenarios = {
  normal: () => normalFrame(),
  intrusion: () => ({ ...normalFrame(), distance_cm: round(jitter(30, 4), 1) }),
  heat: () => ({ ...normalFrame(), temperature_c: round(jitter(58, 0.8), 2) }),
  water: () => {
    const raw = Math.round(jitter(3000, 60));
    return { ...normalFrame(), water_raw: raw, water_mv: mvFromRaw(raw) };
  },
  'water-below': () => {
    const raw = Math.round(jitter(40, 10));
    return { ...normalFrame(), water_raw: raw, water_mv: mvFromRaw(raw) };
  },
  'null-distance': () => ({ ...normalFrame(), distance_cm: null }),
  'null-temp': () => ({ ...normalFrame(), temperature_c: null }),
  'null-water': () => ({ ...normalFrame(), water_raw: null, water_mv: null }),
  'null-all': () => ({ distance_cm: null, temperature_c: null, water_raw: null, water_mv: null }),
  zero: () => ({ distance_cm: 0, temperature_c: 0, water_raw: 0, water_mv: 0 }),
  'retry-dup': () => normalFrame(),
  offline: () => normalFrame(),
};

// cycle: รายการ [ชื่อ scenario, วินาที] วนซ้ำ; null = หยุดส่ง (ทดสอบ offline)
const cycleSteps = [
  ['normal', 20],
  ['intrusion', 12],
  ['normal', 12],
  ['heat', 12],
  ['normal', 12],
  ['water', 12],
  ['normal', 12],
  ['null-distance', 8],
  ['normal', 8],
  [null, 16],
];
const cycleTotal = cycleSteps.reduce((s, [, sec]) => s + sec, 0) * 1000;

function currentScenario(elapsedMs) {
  if (scenarioName === 'cycle') {
    let t = elapsedMs % cycleTotal;
    for (const [name, sec] of cycleSteps) {
      if (t < sec * 1000) return name;
      t -= sec * 1000;
    }
  }
  if (scenarioName === 'offline' && elapsedMs > 10_000) return null;
  return scenarioName;
}

if (scenarioName !== 'cycle' && !(scenarioName in scenarios)) {
  console.error(`ไม่รู้จัก scenario "${scenarioName}" ดู --help`);
  process.exit(1);
}

// ---------- ส่งข้อมูล ----------
// frame_age_ms = อายุของ UART frame ตอนส่ง; ตอน retry ต้องบวกเวลาที่ผ่านไปจริง
async function post(payload, frameReadAt) {
  const body = { ...payload, frame_age_ms: Math.min(5000, Math.round(Date.now() - frameReadAt)) };
  const res = await fetch(`${baseUrl}/api/v1/telemetry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  return { status: res.status, text, body };
}

async function sendFrame(label, frame, sampleId = null) {
  const frameReadAt = Date.now();
  const payload = {
    device_id: deviceId,
    sample_id: sampleId ?? `sim-${bootNonce}-${++seq}`,
    ...frame,
  };
  try {
    const r = await post(payload, frameReadAt);
    const values = `dist=${frame.distance_cm} temp=${frame.temperature_c} water=${frame.water_raw}/${frame.water_mv}`;
    console.log(`[${new Date().toLocaleTimeString('th-TH')}] ${label.padEnd(13)} ${r.status} ${values} ${r.status >= 400 ? r.text : ''}`);
    return r.status;
  } catch (err) {
    console.log(`[${new Date().toLocaleTimeString('th-TH')}] ${label.padEnd(13)} ส่งไม่สำเร็จ: ${err.message}`);
    return null;
  }
}

console.log(`จำลอง ESP -> ${baseUrl} (device ${deviceId}, scenario ${scenarioName}, ทุก ${intervalMs} ms)`);
console.log('กด Ctrl+C เพื่อหยุด\n');

let stopped = false;
process.on('SIGINT', () => {
  stopped = true;
  console.log('\nหยุดแล้ว');
  process.exit(0);
});

let lastIdle = false;
while (!stopped) {
  const name = currentScenario(Date.now() - startedAt);
  if (name === null) {
    if (!lastIdle) console.log(`[${new Date().toLocaleTimeString('th-TH')}] หยุดส่งข้อมูล (จำลอง offline)`);
    lastIdle = true;
  } else {
    lastIdle = false;
    const frame = scenarios[name]();
    if (name === 'retry-dup') {
      const id = `sim-${bootNonce}-${++seq}`;
      await sendFrame(name, frame, id);
      await sendFrame(`${name}(ซ้ำ)`, frame, id); // คาดหวัง 200 duplicate
    } else {
      await sendFrame(name, frame);
    }
  }
  if (once) break;
  await new Promise((r) => setTimeout(r, intervalMs));
}
