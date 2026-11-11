# Deploy ขึ้น Render (แผน Free)

ไฟล์ที่ใช้: `render.yaml` (Blueprint) + `Dockerfile` (build และรันในเครื่องผ่านแล้ว)

## ข้อจำกัดของแผน Free (อ่านก่อน)

ตามหน้า https://render.com/docs/free (เช็กเมื่อ 11 พ.ย. 2026):

- **ไม่มี persistent disk และ filesystem เป็นแบบชั่วคราว** ไฟล์ SQLite หายเมื่อ redeploy, restart หรือ spin-down และ Render อาจ restart service เมื่อไรก็ได้ → ประวัติกราฟ, เหตุการณ์ และ settings (เช่น เปิดเฝ้าระวังทางเข้า, threshold น้ำ) จะถูกรีเซ็ตกลับค่าเริ่มต้นเป็นระยะ
- **Spin-down หลังไม่มี traffic 15 นาที** และ cold start ราว 1 นาที ถ้า ESP ส่งข้อมูลทุก 2 วินาทีอยู่ service จะไม่หลับ แต่ถ้า ESP หยุดส่งเกิน 15 นาที service จะหลับและข้อมูลหาย
- **750 ชั่วโมงฟรีต่อเดือน** ต่อ workspace (เปิดตลอดเดือน 31 วัน = 744 ชม. จึงพอดี)
- Dashboard ไม่มีล็อกอิน ใครรู้ URL ก็ดูและเปลี่ยน settings ได้

เหมาะกับการสาธิต/ส่งงานที่ต้องการแค่ให้ ESP → Cloud → Dashboard ทำงานได้ ไม่เหมาะกับการเก็บประวัติระยะยาว

## ขั้นตอน

1. สมัคร/ล็อกอิน https://render.com (ทำเอง) และเชื่อม GitHub โดยให้สิทธิ์อ่าน repo `Y3en/home-safety-monitor` (เป็น private)
2. Dashboard → **New** → **Blueprint** → เลือก repo นี้ → Render จะอ่าน `render.yaml`
3. ตอนถูกถามค่า `DEVICE_API_TOKEN` ให้ใส่ค่าจากไฟล์ `FinalLab/fly-device-token.txt` (ค่าหลัง `DEVICE_API_TOKEN=`) ห้ามใส่ลงใน repo
4. กด **Apply** แล้วรอ build/deploy เสร็จ ได้ URL แบบ `https://home-safety-monitor-xxxx.onrender.com` (HTTPS ให้อัตโนมัติ)
5. ทดสอบ (แทน `<host>`):

```bash
curl -i https://<host>/healthz                      # ต้องได้ 200 (ครั้งแรกอาจช้า ~1 นาที)

curl -i -X POST https://<host>/api/v1/telemetry \
  -H "Authorization: Bearer $DEVICE_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"device_id":"home-01","sample_id":"cloud-test-1","frame_age_ms":0,"distance_cm":123.4,"temperature_c":28.5,"water_raw":180,"water_mv":145}'
# ต้องได้ 201 แล้วเปิด https://<host> ดูค่าขึ้น
```

6. ให้ทีม ESP ใช้ `https://<host>/api/v1/telemetry` พร้อม header `Authorization: Bearer <DEVICE_API_TOKEN>`
