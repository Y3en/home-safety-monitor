# Home Safety Monitor

เว็บ dashboard + backend API + simulator สำหรับ Final Project วิชา Embedded System Lab 1
(ตรวจวัตถุใกล้ทางเข้าด้วย Ultrasonic, ความร้อนด้วย KY-001/DS18B20 และน้ำด้วย water level module)

ระบบ **อ่านค่าและแจ้งสถานะเท่านั้น** ไม่ส่งคำสั่งกลับไปควบคุมอุปกรณ์ และไม่ใช่ระบบแจ้งเหตุที่รับรองมาตรฐานความปลอดภัย

```
ESP32 ──HTTPS POST (Bearer token)──▶ Express API ──▶ SQLite
                                         ▲
เบราว์เซอร์ ──HTTP (ไม่มีล็อกอิน)───────┘  (React dashboard เสิร์ฟจาก origin เดียวกัน)
```

## โครงสร้างโปรเจกต์

| โฟลเดอร์ | หน้าที่ |
|---|---|
| `server/` | Express 5 + better-sqlite3 (TypeScript) : รับ telemetry, ตัดสินสถานะ, เก็บประวัติ, serve เว็บ |
| `client/` | React + Vite (TypeScript) : dashboard ภาษาไทย ใช้บนมือถือได้ |
| `simulator/simulator.mjs` | สคริปต์ Node จำลอง ESP ยิง API จริงตัวเดียวกับที่ ESP ใช้ |
| `server/test/` | ชุดทดสอบ (49 test) ด้วย `node:test` + `tsx` |

## ข้อกำหนด

Node.js 20 ขึ้นไป (ทดสอบกับ Node 22) และ npm

## รันในเครื่อง (development)

```bash
npm install
cp .env.example .env        # แล้วแก้ DEVICE_API_TOKEN
npm run dev                 # backend :3000 + Vite dev server (proxy /api -> backend)
```

เปิดเว็บที่ URL ที่ Vite แสดง (ปกติ `http://localhost:5173`) (dashboard ไม่มีการล็อกอิน ใครเข้า URL ได้ก็ดูและแก้ settings ได้)
Backend ฟังที่ `0.0.0.0` เพื่อให้ ESP ใน LAN ยิงเข้ามาได้ ใน firmware ให้ใช้ IP ของเครื่อง เช่น `http://192.168.1.50:3000` (ห้ามใช้ `localhost`)

## Build และรันแบบ production

```bash
npm run build               # build client (client/dist) และ compile server (server/dist)
npm start                   # Express serve ทั้ง API และหน้าเว็บที่ origin เดียวกัน
```

## ทดสอบ

```bash
npm run typecheck
npm test                    # 49 tests: validation, duplicate, offline, 2-sample confirmation, settings, history, restart, auth, config
```

## Simulator (ยังไม่ต้องรอ ESP)

เปิด backend ก่อน (ค่าเริ่มต้น `DATA_MODE=simulation` ใช้ฐานข้อมูลแยก `data/simulated.db` และหน้าเว็บมีป้าย "ข้อมูลจำลอง")
แล้วเปิดเทอร์มินัลใหม่:

```bash
npm run sim -- --scenario cycle          # วนสาธิตทุกเหตุการณ์
npm run sim -- --scenario normal
npm run sim -- --scenario intrusion      # ระยะ 30 cm  (ต้องเปิด "เฝ้าระวังทางเข้า" บนเว็บก่อน)
npm run sim -- --scenario heat           # 58 °C
npm run sim -- --scenario water          # raw สูง (ตั้ง water threshold บนเว็บก่อน)
npm run sim -- --scenario null-distance  # null-temp / null-water / null-all
npm run sim -- --scenario zero           # ทุกค่าเป็น 0 (0 คือค่าจริง ไม่ใช่ข้อมูลหาย)
npm run sim -- --scenario retry-dup      # ส่ง sample_id เดิมซ้ำ
npm run sim -- --scenario offline        # ส่ง 10 วินาทีแล้วหยุด เพื่อดูสถานะ offline
npm run sim -- --help
```

ตัวเลือก: `--url`, `--token`, `--device`, `--interval ms`, `--once` (หรือ env `SIM_URL`, `DEVICE_API_TOKEN`, `DEVICE_ID`, `SIM_INTERVAL_MS`)
sample_id ของ simulator ขึ้นต้นด้วย `sim-` เสมอ ในโหมด `live` backend จะปฏิเสธ จึงไม่ปนกับข้อมูลจริง

### curl ตัวอย่าง

```bash
curl -X POST http://localhost:3000/api/v1/telemetry \
  -H "Authorization: Bearer $DEVICE_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"device_id":"home-01","sample_id":"manual-test-1","frame_age_ms":0,"distance_cm":123.4,"temperature_c":28.5,"water_raw":180,"water_mv":145}'

curl http://localhost:3000/api/v1/devices/home-01/dashboard
```

## API (ตาม contract ห้ามเปลี่ยนชื่อ field/หน่วย)

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/telemetry` | `Authorization: Bearer <DEVICE_API_TOKEN>` |
| GET | `/api/v1/devices/home-01/dashboard` | ไม่ต้อง |
| GET | `/api/v1/devices/home-01/history?range=1h\|6h\|24h` | ไม่ต้อง |
| GET | `/api/v1/devices/home-01/events?limit=50` (สูงสุด 100) | ไม่ต้อง |
| PUT | `/api/v1/devices/home-01/settings` | ไม่ต้อง |
| GET | `/api/v1/meta` (โหมดข้อมูล, device_id) | ไม่ต้อง |
| GET | `/healthz` | ไม่ต้อง |

ข้อสังเกตเชิงพฤติกรรม

- **Telemetry เข้มงวด**: ทุก field ต้องมี, ค่าไม่มีให้ส่ง `null` เท่านั้น, `water_raw`/`water_mv` ต้องถูกต้องทั้งคู่หรือ `null` ทั้งคู่, `sample_id` ไม่เกิน 64 ตัวอักษร, body ไม่เกิน 2 KB (เกินหรือ JSON เสีย → 400)
- **sample_id ซ้ำ** → ตอบ `200 {"ok":true,"duplicate":true}` โดยไม่เพิ่ม reading/event และไม่ขยับเวลา last-seen
- **เวลาของตัวอย่าง** = เวลาที่ backend รับ − `frame_age_ms`; ค่า "ล่าสุด" คือ sample ที่เวลาใหม่สุด ตัวอย่างเก่าที่มาช้าจะถูกเก็บแต่ไม่ย้อนสถานะ
- **Offline** = ไม่มีตัวอย่างใหม่เกิน 10 วินาที (คำนวณตอนเรียก GET) และ offline ทับสถานะอื่นทั้งหมด
- **แจ้งเตือน/กลับปกติ** ต้องยืนยัน 2 ตัวอย่างติดกัน สร้าง event เฉพาะตอนเข้าสู่ alert และตอนกลับปกติที่ยืนยันแล้ว (ไม่ spam); ข้อมูลหาย (`null`), offline, ยังไม่ armed/ยังไม่ตั้ง threshold จะล้างตัวนับ และไม่สร้าง recovered
- **เปลี่ยน settings** แล้วตัวอย่างที่เกิดก่อนเวลาที่เปลี่ยนจะไม่ถูกใช้ตัดสินเหตุใหม่
- **Restart** แล้ว settings, ประวัติ และสถานะ alert ล่าสุดยังอยู่ (กู้จาก event ล่าสุดของแต่ละภัย) ช่วงยืนยันสถานะจะรอข้อมูลใหม่
- **History** ไม่เกิน 500 จุด: ถ้าช่วงนั้นมี ≤ 250 จุดส่งค่าดิบ มากกว่านั้นเฉลี่ยเป็น bucket (`AVG` ข้าม null) ช่วงที่ไม่มีข้อมูลเป็น `null` เพื่อให้กราฟเห็นช่องว่าง ไม่ลากเส้นผ่าน
- **Retention**: ลบ reading เก่ากว่า `RETENTION_DAYS` (ค่าเริ่มต้น 30, `0` = เก็บตลอด) ทุกชั่วโมง; events และ settings ไม่ถูกลบ

## นำขึ้น Cloud / HTTPS

ต้องการ host ที่รัน Node ได้ **process เดียว** และมี **persistent disk/volume** สำหรับ SQLite
(ถ้า host ใช้ filesystem ชั่วคราว ข้อมูลจะหายเมื่อ restart ให้เปลี่ยนไปใช้ host ที่มี volume หรือฐานข้อมูลภายนอก — โค้ดชุดนี้รองรับเฉพาะ SQLite)

1. ตั้ง environment variables บนแพลตฟอร์ม (อย่า commit ลง repo):
   ```
   NODE_ENV=production
   TRUST_PROXY=true
   FORCE_HTTPS=true
   DATA_MODE=live
   DATABASE_PATH=/data/live.db        # ชี้ไปที่ persistent volume
   DEVICE_ID=home-01
   DEVICE_API_TOKEN=<สุ่มยาว ๆ: openssl rand -hex 24>
   ```
   เมื่อ `NODE_ENV=production` backend จะไม่ยอมเริ่มทำงานถ้ายังเป็นค่า `change-me*`
2. Build command: `npm ci && npm run build` — Start command: `npm start`
3. ให้แพลตฟอร์มทำ HTTPS ให้ (ไม่ต้องเปิดพอร์ตใด ๆ เข้า ESP)
4. ตรวจ: `curl https://<host>/healthz` ต้องได้ 200

### ให้ทีม ESP ตั้งค่า

- URL: `https://<host>/api/v1/telemetry` (ESP เป็นฝ่ายยิงออกไป ไม่ต้องเปิดพอร์ตเข้า ESP)
- Header: `Authorization: Bearer <DEVICE_API_TOKEN>` และ `Content-Type: application/json`
- Body ตาม contract: `device_id`, `sample_id`, `frame_age_ms`, `distance_cm`, `temperature_c`, `water_raw`, `water_mv`
- เก็บ token ไว้ใน firmware เท่านั้น (token ไม่อยู่ใน bundle ของหน้าเว็บ — ตรวจแล้วด้วย `grep` ใน `client/dist`)
- ถ้า ESP ยิง HTTPS ต้องจัดการใบรับรอง (CA/root certificate) ใน firmware

## ข้อจำกัดที่ยังไม่ได้ทดสอบจริง

- ยังไม่ได้เชื่อมกับ ESP/STM32 จริง ทดสอบด้วย simulator และ curl เท่านั้น
- ยังไม่ได้ deploy ขึ้น Cloud/HTTPS จริง (การรัน localhost ยังไม่นับว่าเชื่อม Cloud สำเร็จตาม requirement ของวิชา) ขั้นตอนด้านบนเป็นแนวทางที่ยังไม่ได้ลองกับผู้ให้บริการรายใดรายหนึ่ง
- ไม่มี Dockerfile (ไม่ได้ทดสอบ container)
- การแสดงผลตรวจด้วย headless Chrome บนจอกว้าง 390 และ 1280 px เท่านั้น ยังไม่ได้ลองบนมือถือจริงหรือ Safari
- ค่าเริ่มต้นของ threshold (ความร้อน 50 °C, ระยะ 50 cm) เป็นค่าสำหรับทดลอง ต้องสอบเทียบกับฮาร์ดแวร์จริง; water module ยังไม่ได้แปลงเป็นความสูงน้ำ (แสดงเฉพาะ ADC raw 0–4095)
- ความปลอดภัย: **dashboard ไม่มีระบบล็อกอิน** (ถอดออกตามคำสั่ง) ใครรู้ URL ก็ดูข้อมูลและเปลี่ยน settings ได้ เหมาะกับทดลอง/ในเครื่องเท่านั้น ส่วน `POST /telemetry` ยังต้องมี Bearer token ของ ESP
