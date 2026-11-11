import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { DEVICE_PATH, startHarness, type Harness } from './helpers';

const SETTINGS = `${DEVICE_PATH}/settings`;

describe('กฎสถานะและการเตือน (ยืนยัน 2 samples)', () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => {
    await h.stop();
  });

  /** ส่งหนึ่ง sample แล้วเดินนาฬิกา 2 วินาทีเหมือนอุปกรณ์จริง */
  async function step(s: Parameters<Harness['send']>[0] = {}) {
    h.clock.advance(2000);
    const res = await h.send(s);
    assert.ok(res.status === 201, `status ${res.status}`);
    return h.dashboard();
  }

  it('intrusion: เริ่มต้น disarmed แม้ระยะใกล้ และไม่สร้าง event', async () => {
    const d = await step({ distance_cm: 10 });
    assert.equal(d.states.intrusion, 'disarmed');
    await step({ distance_cm: 10 });
    assert.deepEqual(await h.events(), []);
  });

  it('intrusion: เข้า alert เมื่อครบ 2 samples, กลับ normal เมื่อปกติครบ 2 samples, ไม่ spam event', async () => {
    await h.put(SETTINGS, { armed: true });

    let d = await step({ distance_cm: 30 });
    assert.equal(d.states.intrusion, 'normal'); // ยังไม่ยืนยัน
    assert.equal((await h.events()).length, 0);

    d = await step({ distance_cm: 30 });
    assert.equal(d.states.intrusion, 'alert');
    assert.equal((await h.events()).length, 1);

    for (let i = 0; i < 5; i++) {
      d = await step({ distance_cm: 25 }); // ยังอันตรายเหมือนเดิม
      assert.equal(d.states.intrusion, 'alert');
    }
    assert.equal((await h.events()).length, 1, 'ไม่สร้าง event ซ้ำทุก request');

    d = await step({ distance_cm: 120 });
    assert.equal(d.states.intrusion, 'alert', 'ปกติแค่ 1 sample ยังไม่กลับ normal');
    d = await step({ distance_cm: 120 });
    assert.equal(d.states.intrusion, 'normal');

    const events = await h.events();
    assert.equal(events.length, 2);
    assert.deepEqual(events.map((e: any) => e.kind), ['recovered', 'alert']); // ใหม่สุดก่อน
    assert.equal(events[1].hazard, 'intrusion');
    assert.equal(events[1].readings.distance_cm, 30);
    assert.equal(events[1].threshold, 50);

    for (let i = 0; i < 3; i++) await step({ distance_cm: 120 });
    assert.equal((await h.events()).length, 2);
  });

  it('intrusion: ระยะเท่ากับ threshold พอดีถือว่าเข้า alert (<=)', async () => {
    await h.put(SETTINGS, { armed: true });
    await step({ distance_cm: 50 });
    const d = await step({ distance_cm: 50 });
    assert.equal(d.states.intrusion, 'alert');
  });

  it('alert สลับปกติสลับ alert (ไม่ติดกัน 2 ตัว) ไม่เข้า alert', async () => {
    await h.put(SETTINGS, { armed: true });
    for (const dist of [30, 200, 30, 200, 30, 200]) {
      const d = await step({ distance_cm: dist });
      assert.equal(d.states.intrusion, 'normal');
    }
    assert.equal((await h.events()).length, 0);
  });

  it('heat: ใช้ >= threshold (ค่าเริ่มต้น 50 °C) และ 0 °C เป็นค่าปกติ', async () => {
    await step({ temperature_c: 0 });
    let d = await step({ temperature_c: 0 });
    assert.equal(d.states.heat, 'normal');

    await step({ temperature_c: 50 });
    d = await step({ temperature_c: 50.5 });
    assert.equal(d.states.heat, 'alert');
    const events = await h.events();
    assert.equal(events.length, 1);
    assert.equal(events[0].hazard, 'heat');
    assert.equal(events[0].threshold, 50);

    await step({ temperature_c: 30 });
    d = await step({ temperature_c: 30 });
    assert.equal(d.states.heat, 'normal');
    assert.equal((await h.events()).length, 2);
  });

  it('water: ยังไม่ตั้ง threshold = uncalibrated ไม่เกิด alert', async () => {
    await step({ water_raw: 4000, water_mv: 3200 });
    const d = await step({ water_raw: 4000, water_mv: 3200 });
    assert.equal(d.states.water, 'uncalibrated');
    assert.deepEqual(await h.events(), []);
  });

  it('water: trigger "above" ใช้ raw >= threshold', async () => {
    await h.put(SETTINGS, { water_threshold_raw: 2000, water_trigger: 'above' });
    await step({ water_raw: 1999, water_mv: 1600 });
    let d = await step({ water_raw: 1999, water_mv: 1600 });
    assert.equal(d.states.water, 'normal');
    await step({ water_raw: 2000, water_mv: 1610 });
    d = await step({ water_raw: 3000, water_mv: 2400 });
    assert.equal(d.states.water, 'alert');
    assert.equal((await h.events())[0].water_trigger, 'above');
  });

  it('water: trigger "below" ใช้ raw <= threshold', async () => {
    await h.put(SETTINGS, { water_threshold_raw: 1000, water_trigger: 'below' });
    await step({ water_raw: 1001, water_mv: 800 });
    let d = await step({ water_raw: 1001, water_mv: 800 });
    assert.equal(d.states.water, 'normal');
    await step({ water_raw: 1000, water_mv: 800 });
    d = await step({ water_raw: 10, water_mv: 8 });
    assert.equal(d.states.water, 'alert');
    assert.equal((await h.events())[0].water_trigger, 'below');
  });

  it('ค่า raw 0 ที่ตั้ง trigger below ถือเป็นค่าจริงและเข้า alert ได้', async () => {
    await h.put(SETTINGS, { water_threshold_raw: 500, water_trigger: 'below' });
    await step({ water_raw: 0, water_mv: 0 });
    const d = await step({ water_raw: 0, water_mv: 0 });
    assert.equal(d.states.water, 'alert');
  });

  it('null ล้างตัวนับ: alert-null-alert ต้องนับใหม่', async () => {
    await h.put(SETTINGS, { armed: true });
    await step({ distance_cm: 30 });
    let d = await step({ distance_cm: null });
    assert.equal(d.states.intrusion, 'sensor_error');
    d = await step({ distance_cm: 30 });
    assert.equal(d.states.intrusion, 'normal'); // นับใหม่ได้แค่ 1
    assert.equal((await h.events()).length, 0);
    d = await step({ distance_cm: 30 });
    assert.equal(d.states.intrusion, 'alert');
    assert.equal((await h.events()).length, 1);
  });

  it('ข้อมูลหาย (null/offline) ไม่ถือว่าอันตรายหายและไม่สร้าง recovered', async () => {
    await h.put(SETTINGS, { armed: true });
    await step({ distance_cm: 30 });
    await step({ distance_cm: 30 }); // alert
    // เซนเซอร์เสีย
    let d = await step({ distance_cm: null });
    assert.equal(d.states.intrusion, 'sensor_error');
    // ปกติแค่ 1 ตัวอย่างหลังเซนเซอร์กลับมา: ยังต้องแสดง alert ค้างอยู่
    d = await step({ distance_cm: 200 });
    assert.equal(d.states.intrusion, 'alert');
    // null คั่นกลาง ล้างตัวนับ: ปกติอีก 1 ตัวอย่างก็ยังไม่ครบ 2 ติดกัน
    await step({ distance_cm: null });
    d = await step({ distance_cm: 200 });
    assert.equal(d.states.intrusion, 'alert');
    assert.deepEqual((await h.events()).map((e: any) => e.kind), ['alert']);

    // หยุดส่งข้อมูล -> offline ไม่เป็นสีเขียว และไม่มี recovered
    h.clock.advance(60_000);
    d = await h.dashboard();
    assert.equal(d.online, false);
    assert.equal(d.states.intrusion, 'offline');
    assert.deepEqual((await h.events()).map((e: any) => e.kind), ['alert']);

    // กลับมา online: ต้องปกติ 2 ตัวอย่างติดกันจึงจะ recovered
    d = await step({ distance_cm: 200 });
    assert.equal(d.states.intrusion, 'alert');
    d = await step({ distance_cm: 200 });
    assert.equal(d.states.intrusion, 'normal');
    assert.deepEqual((await h.events()).map((e: any) => e.kind), ['recovered', 'alert']);
  });

  it('เปิด armed: เริ่มนับยืนยันใหม่ ไม่ใช้ข้อมูลเก่าสร้าง alert', async () => {
    await step({ distance_cm: 30 });
    await step({ distance_cm: 30 }); // ตอน disarmed ไม่นับ
    await h.put(SETTINGS, { armed: true });
    let d = await h.dashboard();
    assert.equal(d.states.intrusion, 'normal'); // ข้อมูลล่าสุดถูกประเมินตาม settings ใหม่ แต่ยังไม่ยืนยันเป็น alert
    assert.equal((await h.events()).length, 0);
    d = await step({ distance_cm: 30 });
    assert.equal(d.states.intrusion, 'normal');
    d = await step({ distance_cm: 30 });
    assert.equal(d.states.intrusion, 'alert');
  });

  it('เปลี่ยน threshold: ตัวอย่างที่เกิดก่อนเวลาเปลี่ยนไม่ถูกใช้ตัดสินเหตุใหม่', async () => {
    await step({ temperature_c: 40 });
    h.clock.advance(2000);
    await h.put(SETTINGS, { heat_threshold_c: 35 }); // ที่เวลา T
    // ตัวอย่างที่ถึงหลัง T แต่ frame เกิดก่อน T (age 1500ms) ต้องไม่นับ
    h.clock.advance(1000);
    await h.send({ temperature_c: 40, frame_age_ms: 1500 });
    h.clock.advance(1000);
    await h.send({ temperature_c: 40, frame_age_ms: 1500 }); // เกิดที่ T+500 -> นับได้ 1
    assert.equal((await h.events()).length, 0);
    h.clock.advance(2000);
    await h.send({ temperature_c: 40 }); // นับได้ 2 -> alert
    assert.equal((await h.events()).length, 1);
    assert.equal((await h.dashboard()).states.heat, 'alert');
  });

  it('เปลี่ยน settings เพียงอย่างเดียวไม่สร้าง event และ PUT ค่าเดิมไม่รีเซ็ตตัวนับ', async () => {
    await h.put(SETTINGS, { armed: true });
    await step({ distance_cm: 30 }); // นับได้ 1
    await h.put(SETTINGS, { armed: true }); // ค่าเดิม -> ไม่ถือว่าเปลี่ยน
    const d = await step({ distance_cm: 30 });
    assert.equal(d.states.intrusion, 'alert');
  });

  it('ปิด armed ขณะอยู่ในเหตุ: แสดง disarmed และไม่มี event ใหม่', async () => {
    await h.put(SETTINGS, { armed: true });
    await step({ distance_cm: 30 });
    await step({ distance_cm: 30 });
    await h.put(SETTINGS, { armed: false });
    const d = await step({ distance_cm: 200 });
    assert.equal(d.states.intrusion, 'disarmed');
    assert.equal((await h.events()).length, 1);
  });

  it('ทั้งสามภัยทำงานแยกกัน', async () => {
    await h.put(SETTINGS, { armed: true, water_threshold_raw: 2000 });
    const hot = { distance_cm: 30, temperature_c: 60, water_raw: 3000, water_mv: 2400 };
    await step(hot);
    const d = await step(hot);
    assert.deepEqual(d.states, { intrusion: 'alert', heat: 'alert', water: 'alert' });
    assert.equal((await h.events()).length, 3);
  });
});

describe('PUT settings', () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => {
    await h.stop();
  });

  it('บันทึกค่าที่ถูกต้องและ dashboard เห็นค่าใหม่', async () => {
    const res = await h.put(SETTINGS, {
      armed: true,
      intrusion_distance_cm: 80.5,
      heat_threshold_c: 45,
      water_threshold_raw: 1500,
      water_trigger: 'below',
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.deepEqual((await h.dashboard()).settings, {
      armed: true,
      intrusion_distance_cm: 80.5,
      heat_threshold_c: 45,
      water_threshold_raw: 1500,
      water_trigger: 'below',
    });
    // ตั้งกลับเป็น null ได้ (กลับไปสถานะ uncalibrated)
    await h.put(SETTINGS, { water_threshold_raw: null });
    assert.equal((await h.dashboard()).settings.water_threshold_raw, null);
  });

  it('ส่งบางตัวได้ ตัวอื่นคงเดิม', async () => {
    await h.put(SETTINGS, { heat_threshold_c: 60 });
    const s = (await h.dashboard()).settings;
    assert.equal(s.heat_threshold_c, 60);
    assert.equal(s.intrusion_distance_cm, 50);
    assert.equal(s.armed, false);
  });

  it('ปฏิเสธค่านอกช่วง/ผิดชนิด/key แปลก/body ว่าง', async () => {
    const bad: unknown[] = [
      {},
      [],
      { armed: 'true' },
      { armed: 1 },
      { intrusion_distance_cm: 0 },
      { intrusion_distance_cm: 601 },
      { intrusion_distance_cm: '50' },
      { heat_threshold_c: 126 },
      { heat_threshold_c: -56 },
      { heat_threshold_c: null },
      { water_threshold_raw: 4096 },
      { water_threshold_raw: -1 },
      { water_threshold_raw: 10.5 },
      { water_threshold_raw: '100' },
      { water_trigger: 'equal' },
      { device_id: 'home-02' },
      { armed: true, extra: 1 },
    ];
    for (const b of bad) {
      assert.equal((await h.put(SETTINGS, b)).status, 400, JSON.stringify(b));
    }
    const s = (await h.dashboard()).settings;
    assert.equal(s.armed, false);
    assert.equal(s.intrusion_distance_cm, 50);
  });
});
