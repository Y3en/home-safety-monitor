import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { DEVICE_PATH, TOKEN, startHarness, type Harness } from './helpers';

describe('POST /api/v1/telemetry และ dashboard', () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => {
    await h.stop();
  });

  it('ยังไม่มีข้อมูล: offline, readings=null, ไม่แต่งค่า', async () => {
    const d = await h.dashboard();
    assert.equal(d.online, false);
    assert.equal(d.readings, null);
    assert.equal(d.received_at, null);
    assert.equal(d.sample_time_estimate, null);
    assert.deepEqual(d.states, { intrusion: 'offline', heat: 'offline', water: 'offline' });
    assert.deepEqual(d.settings, {
      armed: false,
      intrusion_distance_cm: 50,
      heat_threshold_c: 50,
      water_threshold_raw: null,
      water_trigger: 'above',
    });
  });

  it('รับข้อมูลถูกต้อง: 201, บันทึกลง DB และ dashboard เปลี่ยนตาม', async () => {
    const res = await h.send({ distance_cm: 123.4, temperature_c: 28.5, water_raw: 180, water_mv: 145 });
    assert.equal(res.status, 201);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.duplicate, false);
    assert.equal(res.body.received_at, h.clock.now().toISOString());
    assert.equal(h.store.countReadings(), 1);

    const d = await h.dashboard();
    assert.equal(d.online, true);
    assert.deepEqual(d.readings, {
      distance_cm: 123.4,
      temperature_c: 28.5,
      water_raw: 180,
      water_mv: 145,
    });
    assert.equal(d.received_at, '2026-11-11T07:00:00.000Z');
    assert.deepEqual(d.states, { intrusion: 'disarmed', heat: 'normal', water: 'uncalibrated' });
  });

  it('sample_time_estimate = received_at - frame_age_ms', async () => {
    await h.send({ frame_age_ms: 180 });
    const d = await h.dashboard();
    assert.equal(d.received_at, '2026-11-11T07:00:00.000Z');
    assert.equal(d.sample_time_estimate, '2026-11-11T06:59:59.820Z');
  });

  it('token ผิด/ไม่มี: 401 และไม่บันทึก (แม้ body ผิดก็ตอบ 401 ก่อน)', async () => {
    const body = JSON.stringify({ device_id: 'home-01' });
    const wrong = await h.postRaw(body, { Authorization: 'Bearer nope' });
    assert.equal(wrong.status, 401);
    const none = await h.postRaw(body, { Authorization: '' });
    assert.equal(none.status, 401);
    assert.equal(h.store.countReadings(), 0);
  });

  it('body ผิดรูปแบบ: 400 และไม่บันทึก', async () => {
    const base = {
      device_id: 'home-01',
      sample_id: 'x',
      frame_age_ms: 0,
      distance_cm: 10,
      temperature_c: 20,
      water_raw: 1,
      water_mv: 1,
    };
    const bad: Record<string, unknown>[] = [
      { ...base, distance_cm: 'ERR' }, // string "ERR"
      { ...base, temperature_c: '25.0' }, // string ตัวเลข
      { ...base, distance_cm: 601 }, // นอกช่วง
      { ...base, distance_cm: -1 },
      { ...base, temperature_c: 126 },
      { ...base, temperature_c: -56 },
      { ...base, water_raw: 4096, water_mv: 100 },
      { ...base, water_raw: 100, water_mv: 3301 },
      { ...base, water_raw: 1.5, water_mv: 100 }, // ต้องเป็นจำนวนเต็ม
      { ...base, water_raw: null }, // ต้อง null คู่กัน
      { ...base, water_mv: null },
      { ...base, frame_age_ms: 5001 },
      { ...base, frame_age_ms: -1 },
      { ...base, frame_age_ms: 10.5 },
      { ...base, sample_id: '' },
      { ...base, sample_id: 'a'.repeat(65) },
      { ...base, sample_id: 123 },
      { ...base, device_id: 'home-02' },
    ];
    for (const b of bad) {
      const res = await h.postRaw(JSON.stringify(b));
      assert.equal(res.status, 400, JSON.stringify(b));
    }
    // field ขาด
    for (const key of Object.keys(base)) {
      const copy: Record<string, unknown> = { ...base };
      delete copy[key];
      const res = await h.postRaw(JSON.stringify(copy));
      assert.equal(res.status, 400, `missing ${key}`);
    }
    // ไม่ใช่ JSON / ไม่ใช่ object / ใหญ่เกิน 2 KB
    assert.equal((await h.postRaw('{not json')).status, 400);
    assert.equal((await h.postRaw('[1,2,3]')).status, 400);
    assert.equal((await h.postRaw('"text"')).status, 400);
    assert.equal(
      (await h.postRaw(JSON.stringify({ ...base, sample_id: 'ok', pad: 'x'.repeat(4000) }))).status,
      400,
    );
    assert.equal(h.store.countReadings(), 0);
  });

  it('ค่า 0 เป็นค่าจริง ไม่ใช่ข้อมูลหาย', async () => {
    await h.send({ distance_cm: 0, temperature_c: 0, water_raw: 0, water_mv: 0 });
    const d = await h.dashboard();
    assert.deepEqual(d.readings, { distance_cm: 0, temperature_c: 0, water_raw: 0, water_mv: 0 });
    assert.equal(d.states.heat, 'normal'); // 0 °C ไม่ใช่ sensor_error
    assert.equal(d.states.water, 'uncalibrated'); // raw 0 ไม่ใช่ sensor_error
    assert.equal(d.states.intrusion, 'disarmed'); // distance 0 ไม่ใช่ sensor_error
  });

  it('ค่า null เป็น sensor_error ไม่ใช่ normal และอุปกรณ์ยัง online', async () => {
    await h.send({ distance_cm: null, temperature_c: null, water_raw: null, water_mv: null });
    const d = await h.dashboard();
    assert.equal(d.online, true);
    assert.deepEqual(d.readings, {
      distance_cm: null,
      temperature_c: null,
      water_raw: null,
      water_mv: null,
    });
    assert.deepEqual(d.states, {
      intrusion: 'sensor_error',
      heat: 'sensor_error',
      water: 'sensor_error',
    });
  });

  it('เซนเซอร์เสียบางตัว: ตัวอื่นยังทำงานปกติ', async () => {
    await h.send({ temperature_c: null });
    const d = await h.dashboard();
    assert.equal(d.online, true);
    assert.equal(d.states.heat, 'sensor_error');
    assert.equal(d.states.intrusion, 'disarmed');
    assert.equal(d.states.water, 'uncalibrated');
  });

  it('ไม่ส่งข้อมูลเกิน 10 วินาที: offline แม้ backend ยังทำงานและไม่มี POST เข้ามา', async () => {
    await h.send();
    h.clock.advance(10_000);
    assert.equal((await h.dashboard()).online, true); // เท่ากับ 10 วินาทีพอดียังถือว่า online
    h.clock.advance(1);
    const d = await h.dashboard();
    assert.equal(d.online, false);
    assert.deepEqual(d.states, { intrusion: 'offline', heat: 'offline', water: 'offline' });
    assert.notEqual(d.readings, null); // ยังแสดงค่าล่าสุดได้ แต่ต้องไม่ใช่สถานะปกติ
    // กลับมาส่งใหม่ก็ online อีกครั้ง
    await h.send();
    assert.equal((await h.dashboard()).online, true);
  });

  it('อายุ sample นับจาก frame_age_ms ด้วย', async () => {
    await h.send({ frame_age_ms: 5000 });
    h.clock.advance(5001);
    assert.equal((await h.dashboard()).online, false); // sample อายุรวม 10.001 วินาที
  });

  it('sample_id ซ้ำ: 200 duplicate ไม่เพิ่ม reading/event และไม่ refresh last-seen', async () => {
    await h.put(`${DEVICE_PATH}/settings`, { armed: true });
    h.clock.advance(1000);
    const body = { sample_id: 'same-id', distance_cm: 10 };
    await h.send({ ...body, sample_id: 'warm-1' });
    h.clock.advance(2000);
    const first = await h.send(body);
    assert.equal(first.status, 201);
    h.clock.advance(2000);
    await h.send({ distance_cm: 10 }); // ตัวอย่างที่ 2 ที่เข้าเกณฑ์ -> เกิด alert 1 event
    const before = await h.dashboard();
    const eventsBefore = await h.events();
    const countBefore = h.store.countReadings();

    h.clock.advance(3000);
    const dup = await h.send(body);
    assert.equal(dup.status, 200);
    assert.deepEqual(dup.body, { ok: true, duplicate: true });

    const after = await h.dashboard();
    assert.equal(h.store.countReadings(), countBefore);
    assert.equal(after.received_at, before.received_at);
    assert.equal(after.sample_time_estimate, before.sample_time_estimate);
    assert.deepEqual(await h.events(), eventsBefore);
  });

  it('ตัวอย่างที่เก่ากว่าข้อมูลล่าสุดเก็บเป็นประวัติ แต่ไม่ย้อนค่าปัจจุบัน', async () => {
    await h.send({ distance_cm: 100 });
    h.clock.advance(500);
    const old = await h.send({ distance_cm: 7, frame_age_ms: 4000 }); // sample เกิดก่อนตัวแรก
    assert.equal(old.status, 201);
    assert.equal(h.store.countReadings(), 2);
    const d = await h.dashboard();
    assert.equal(d.readings.distance_cm, 100);
    assert.equal(d.received_at, '2026-11-11T07:00:00.000Z');
  });

  it('โหมด live ไม่รับ sample จาก simulator (sim-...) แต่โหมด simulation รับ', async () => {
    const rejected = await h.send({ sample_id: 'sim-abc-1' });
    assert.equal(rejected.status, 400);
    assert.equal(h.store.countReadings(), 0);

    const sim = await startHarness({ mode: 'simulation' });
    try {
      assert.equal((await sim.send({ sample_id: 'sim-abc-1' })).status, 201);
      assert.equal((await sim.get('/api/v1/meta')).body.mode, 'simulation');
    } finally {
      await sim.stop();
    }
    assert.equal((await h.get('/api/v1/meta')).body.mode, 'live');
  });
});

describe('การยืนยันตัวตน (เฉพาะ device token)', () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => {
    await h.stop();
  });

  it('API ฝั่ง dashboard เปิดอ่าน/แก้ settings ได้โดยไม่ต้องล็อกอิน', async () => {
    for (const path of [
      `${DEVICE_PATH}/dashboard`,
      `${DEVICE_PATH}/history?range=1h`,
      `${DEVICE_PATH}/events`,
      '/api/v1/meta',
    ]) {
      assert.equal((await h.get(path)).status, 200, path);
    }
    assert.equal((await h.put(`${DEVICE_PATH}/settings`, { armed: true })).status, 200);
  });

  it('ส่ง telemetry ยังต้องมี device token (Bearer) ที่ถูกต้อง', async () => {
    assert.equal((await h.send()).status, 201);
    const res = await h.postRaw('{}', { Authorization: `Bearer ${TOKEN}x` });
    assert.equal(res.status, 401);
  });

  it('deviceId ที่ไม่รู้จัก: 404', async () => {
    assert.equal((await h.get('/api/v1/devices/other/dashboard')).status, 404);
  });

  it('/healthz เปิดสาธารณะและไม่เปิดเผยข้อมูล', async () => {
    const res = await h.get('/healthz');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
  });
});
