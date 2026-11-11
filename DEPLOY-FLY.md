# Deploy ขึ้น Fly.io ทีละขั้น

ไฟล์ที่เตรียมไว้แล้ว: `Dockerfile`, `.dockerignore`, `fly.toml` (ทั้งหมดอยู่ที่ root ของโปรเจกต์นี้)
สถาปัตยกรรม: 1 machine + 1 volume (`/data`) เก็บ SQLite + HTTPS จาก Fly proxy (`TRUST_PROXY` / `FORCE_HTTPS` เปิดไว้แล้วใน `fly.toml`)

> ขั้นตอนที่ 1–2 (สมัครบัญชี/ผูกบัตร) และขั้น 6 (`fly deploy`) เป็นการสร้างบริการที่คิดเงินได้ ทำเองหรือสั่งให้ Claude ทำเมื่อพร้อมเท่านั้น
> ราคาและเงื่อนไขล่าสุดดูที่ https://fly.io/docs/about/pricing/ (เครื่อง shared-cpu-1x 256 MB + volume 1 GB เป็นขนาดเล็กสุดที่ตั้งไว้)

## 1. ติดตั้ง flyctl (PowerShell)

```powershell
iwr https://fly.io/install.ps1 -useb | iex
```

เปิดเทอร์มินัลใหม่ แล้วตรวจ `fly version`

## 2. สมัคร / ล็อกอิน

```bash
fly auth signup      # ยังไม่มีบัญชี (Fly อาจให้ผูกบัตร)
fly auth login       # มีบัญชีแล้ว
```

## 3. เลือกชื่อ app และสร้าง app + volume

ชื่อ app ต้องไม่ซ้ำกับคนอื่นทั้ง Fly (ตัวพิมพ์เล็ก ตัวเลข `-`) เช่น `hsm-<ชื่อเล่น>-<เลขสุ่ม>`

```bash
cd webapp
fly apps create <ชื่อ-app>
```

แล้วแก้บรรทัด `app = "hsm-replace-me"` ใน `fly.toml` เป็นชื่อเดียวกัน จากนั้นสร้าง volume (ชื่อต้องตรงกับ `[mounts] source` ใน `fly.toml`):

```bash
fly volumes create hsm_data --region sin --size 1
```

## 4. สร้างและตั้ง secret (ห้ามใส่ลง `fly.toml` หรือ commit)

ใช้ค่าใหม่สำหรับ production อย่าใช้ซ้ำกับ `.env` ที่ใช้ทดสอบในเครื่อง
**หมายเหตุ:** dashboard ไม่มีล็อกอินแล้ว ถ้า deploy ขึ้น Cloud ใครรู้ URL ก็ดูข้อมูลและเปลี่ยน settings ได้

**Fly secrets อ่านย้อนกลับไม่ได้** จึงต้องเก็บค่า token ไว้เองเพื่อส่งให้ทีม ESP (เช่นใน password manager)

```bash
TOKEN=$(openssl rand -hex 24)
echo "DEVICE_API_TOKEN=$TOKEN"       # คัดลอกเก็บไว้ ณ ตอนนี้
fly secrets set DEVICE_API_TOKEN="$TOKEN" --stage
```

`--stage` จะบันทึกไว้ก่อนและใช้ตอน deploy ครั้งแรก (ยังไม่สร้างเครื่อง)

env ที่ไม่ลับตั้งไว้ใน `fly.toml` แล้ว: `NODE_ENV=production`, `TRUST_PROXY=true`, `FORCE_HTTPS=true`, `DATA_MODE=live`, `DATABASE_PATH=/data/live.db`, `DEVICE_ID=home-01`, `PORT=8080`

## 5. (ไม่บังคับ) ทดสอบ image ในเครื่องก่อน

ต้องเปิด Docker Desktop ก่อน (build และรัน image ทดสอบบนเครื่องแล้ว ผ่าน: healthz, telemetry, ข้อมูลอยู่ใน volume หลังสร้าง container ใหม่)
บน Git Bash ของ Windows ให้ตั้ง `MSYS_NO_PATHCONV=1` ก่อนรัน `docker run -e DATABASE_PATH=/data/...` ไม่เช่นนั้น path จะถูกแปลงผิด:

```bash
docker build -t hsm-test .
```

## 6. Deploy (มีค่าใช้จ่าย)

```bash
fly deploy --ha=false
```

`--ha=false` ให้มีเครื่องเดียว (SQLite ใช้ได้ process เดียว และ volume ต่อได้ทีละเครื่อง) ตรวจให้แน่ใจว่าได้ 1 machine:

```bash
fly status
fly logs
```

ใน log ต้องเห็น `โหมดข้อมูล : live` และ `ฐานข้อมูล  : /data/live.db`

## 7. ทดสอบหลัง deploy

แทน `<host>` ด้วย `<ชื่อ-app>.fly.dev`

```bash
# ต้องได้ 200 {"ok":true}
curl -i https://<host>/healthz

# ส่ง telemetry 1 ครั้งด้วย token จริง (ใช้ sample_id ไม่ขึ้นต้นด้วย sim-)
curl -i -X POST https://<host>/api/v1/telemetry \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"device_id":"home-01","sample_id":"cloud-test-1","frame_age_ms":0,"distance_cm":123.4,"temperature_c":28.5,"water_raw":180,"water_mv":145}'
# ต้องได้ 201 {"ok":true,"duplicate":false,...}

# ดูใน dashboard: เปิด https://<host> (ไม่มีล็อกอิน) แล้วต้องเห็นค่าล่าสุด (ไม่มีป้ายข้อมูลจำลอง)
# หรือผ่าน API:
curl https://<host>/api/v1/devices/home-01/dashboard

# http ต้อง redirect ไป https (308)
curl -I http://<host>/api/v1/devices/home-01/dashboard
```

ข้อมูลทดสอบ `cloud-test-1` จะค้างในประวัติ (ไม่มีหน้าลบ) ถ้าไม่ต้องการ ให้สร้าง volume ใหม่ก่อนใช้งานจริง

## 8. ส่งให้ทีม ESP

- URL: `https://<host>/api/v1/telemetry`
- Header: `Authorization: Bearer <DEVICE_API_TOKEN>` และ `Content-Type: application/json`
- Body: `device_id` (= `home-01`), `sample_id`, `frame_age_ms`, `distance_cm`, `temperature_c`, `water_raw`, `water_mv`
- firmware ต้องจัดการ root CA ของ HTTPS เอง

## งานดูแลภายหลัง

| งาน | คำสั่ง |
|---|---|
| ดู log | `fly logs` |
| เปลี่ยน secret | `fly secrets set DEVICE_API_TOKEN=...` (เครื่อง restart เอง) แล้วแจ้งทีม ESP |
| Deploy โค้ดใหม่ | `fly deploy --ha=false` |
| ดู snapshot ของ volume | `fly volumes list` / `fly volumes snapshots list <volume-id>` |
| ปิดเพื่อหยุดค่าใช้จ่าย | `fly apps destroy <ชื่อ-app>` (ลบข้อมูลทั้งหมดด้วย) |

## ข้อจำกัด

- build และรัน Docker image ในเครื่องผ่านแล้ว แต่ **ยังไม่เคย deploy ขึ้น Fly จริง** (`fly.toml` ยังไม่เคยผ่าน flyctl)
- Container รันเป็น root เพื่อให้เขียน volume ได้ง่าย
- Volume ผูกกับ 1 เครื่อง/1 region: ไม่มี failover ถ้าเครื่องหรือ host ล่ม จะ offline จนกว่าจะกู้
