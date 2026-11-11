import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { loadConfig } from '../src/config';
import { DEVICE_PATH, FakeClock, startHarness, type Harness } from './helpers';

const SETTINGS = `${DEVICE_PATH}/settings`;

function insert(
  h: Harness,
  i: number,
  atMs: number,
  v: Partial<{ distance_cm: number | null; temperature_c: number | null; water_raw: number | null }> = {},
) {
  h.store.insertReading({
    sample_id: `bulk-${i}`,
    received_at: new Date(atMs).toISOString(),
    sample_time: new Date(atMs).toISOString(),
    sample_ms: atMs,
    frame_age_ms: 0,
    distance_cm: v.distance_cm === undefined ? 100 : v.distance_cm,
    temperature_c: v.temperature_c === undefined ? 25 : v.temperature_c,
    water_raw: v.water_raw === undefined ? 100 : v.water_raw,
    water_mv: v.water_raw === null ? null : 80,
  });
}

describe('GET history', () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => {
    await h.stop();
  });

  const history = (range = '1h') => h.get(`${DEVICE_PATH}/history?range=${range}`);

  it('range ไม่ถูกต้องตอบ 400 และค่าเริ่มต้นคือ 1h', async () => {
    assert.equal((await history('2h')).status, 400);
    assert.equal((await history('')).status, 400);
    const def = await h.get(`${DEVICE_PATH}/history`);
    assert.equal(def.status, 200);
    assert.equal(def.body.range, '1h');
  });

  it('ไม่มีข้อมูล: points ว่าง', async () => {
    const res = await history();
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.points, []);
  });

  it('ข้อมูลน้อยคืนตามจริง และแทรกจุด null ตรงช่วงที่ข้อมูลขาด', async () => {
    const now = h.clock.ms;
    for (let i = 0; i < 5; i++) insert(h, i, now - 600_000 + i * 2000);
    // ขาดไป 5 นาที แล้วมาต่อ
    for (let i = 5; i < 10; i++) insert(h, i, now - 300_000 + i * 2000);

    const res = await history('1h');
    assert.equal(res.body.bucket_seconds, null);
    const pts = res.body.points;
    assert.equal(pts.length, 11); // 10 จุดจริง + 1 จุดคั่นช่องว่าง
    const gap = pts[5];
    assert.deepEqual(
      [gap.distance_cm, gap.temperature_c, gap.water_raw, gap.water_mv],
      [null, null, null, null],
    );
    // จุดจริงไม่ถูกแต่งค่า
    assert.equal(pts[0].distance_cm, 100);
    // จุดอยู่ในลำดับเวลา
    const times = pts.map((p: any) => Date.parse(p.t));
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
  });

  it('ข้อมูลมากถูก downsample ให้ไม่เกิน 500 จุด และคง null เป็นช่องว่าง (ไม่เติม 0)', async () => {
    const now = h.clock.ms;
    // 24h: ส่งทุก 20 วินาที = 4320 จุด; กลางช่วงให้ distance เป็น null 2 ชั่วโมง; และขาดข้อมูลไป 3 ชั่วโมง
    let i = 0;
    for (let t = now - 24 * 3600_000; t <= now; t += 20_000) {
      const hoursAgo = (now - t) / 3600_000;
      if (hoursAgo > 10 && hoursAgo < 13) continue; // ข้อมูลขาด
      insert(h, i++, t, { distance_cm: hoursAgo > 5 && hoursAgo < 7 ? null : 150 });
    }
    const res = await history('24h');
    assert.equal(res.status, 200);
    const pts = res.body.points;
    assert.ok(pts.length <= 500, `points=${pts.length}`);
    assert.ok(pts.length > 100);
    assert.ok(res.body.bucket_seconds > 0);

    // distance_cm ช่วงที่เป็น null ต้องยังเป็น null ไม่ใช่ 0
    const nullDistance = pts.filter(
      (p: any) => p.distance_cm === null && p.temperature_c !== null,
    );
    assert.ok(nullDistance.length > 10, 'ช่อง null ของ distance ต้องคงเป็น null');
    assert.ok(pts.every((p: any) => p.distance_cm === null || p.distance_cm === 150));
    // ช่วงข้อมูลขาด 3 ชั่วโมงมีจุดคั่น (ทุกค่า null) อย่างน้อยหนึ่งจุด
    assert.ok(
      pts.some((p: any) => p.distance_cm === null && p.temperature_c === null && p.water_raw === null),
    );
  });

  it('ตัดช่วงตาม range: ข้อมูลเก่ากว่าช่วงไม่ถูกส่ง', async () => {
    const now = h.clock.ms;
    insert(h, 1, now - 2 * 3600_000);
    insert(h, 2, now - 30 * 60_000);
    assert.equal((await history('1h')).body.points.length, 1);
    assert.equal((await history('6h')).body.points.length, 3); // 2 จุดจริง + จุดคั่นช่องว่าง
  });
});

describe('GET events', () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness();
  });
  afterEach(async () => {
    await h.stop();
  });

  it('limit ไม่เกิน 100, ค่าไม่ถูกต้องตอบ 400', async () => {
    for (let i = 0; i < 120; i++) {
      h.store.insertEvent({
        hazard: 'heat',
        kind: i % 2 === 0 ? 'alert' : 'recovered',
        occurred_at: new Date(h.clock.ms + i * 1000).toISOString(),
        received_at: new Date(h.clock.ms + i * 1000).toISOString(),
        readings: { distance_cm: 1, temperature_c: 60, water_raw: 1, water_mv: 1 },
        threshold: 50,
        water_trigger: null,
      });
    }
    const def = await h.get(`${DEVICE_PATH}/events`);
    assert.equal(def.body.events.length, 50);
    assert.equal((await h.get(`${DEVICE_PATH}/events?limit=5`)).body.events.length, 5);
    assert.equal((await h.get(`${DEVICE_PATH}/events?limit=1000`)).body.events.length, 100);
    for (const bad of ['0', '-1', 'abc', '1.5']) {
      assert.equal((await h.get(`${DEVICE_PATH}/events?limit=${bad}`)).status, 400, bad);
    }
    // เรียงใหม่สุดก่อน
    const times = def.body.events.map((e: any) => e.occurred_at);
    assert.deepEqual(times, [...times].sort().reverse());
  });
});

describe('Restart และการเก็บถาวร', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hsm-test-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('restart แล้ว settings/history/events ยังอยู่ และไม่สร้าง alert ซ้ำ', async () => {
    const file = path.join(dir, 'test.db');
    const clock = new FakeClock();

    // ภัยน้ำตั้ง threshold แบบ below แต่ส่งค่า raw สูง จึงไม่เกิดเหตุ (เหลือ intrusion + heat)
    const hazard = { distance_cm: 20, temperature_c: 45, water_raw: 3000, water_mv: 2400 };
    let h = await startHarness({ dbFile: file, clock });
    let before;
    try {
      await h.put(SETTINGS, { armed: true, heat_threshold_c: 40, water_threshold_raw: 1234, water_trigger: 'below' });
      for (let i = 0; i < 4; i++) {
        clock.advance(2000);
        await h.send(hazard);
      }
      assert.equal((await h.events()).length, 2); // intrusion + heat
      before = await h.dashboard();
    } finally {
      await h.stop();
    }

    // เริ่มเครื่องใหม่ด้วยไฟล์เดิม
    h = await startHarness({ dbFile: file, clock });
    try {
      const d = await h.dashboard();
      assert.deepEqual(d.settings, before.settings);
      assert.deepEqual(d.readings, before.readings);
      assert.equal((await h.get(`${DEVICE_PATH}/history?range=1h`)).body.points.length, 4);
      assert.equal((await h.events()).length, 2);
      // ยังอยู่ในเหตุ: ไม่สร้าง alert ซ้ำเมื่อข้อมูลยังเป็นอันตราย
      assert.equal(d.states.intrusion, 'alert');
      for (let i = 0; i < 3; i++) {
        clock.advance(2000);
        await h.send(hazard);
      }
      assert.equal((await h.events()).length, 2);
      // ตัวนับยืนยันเริ่มใหม่หลัง restart: ปกติต้องครบ 2 ตัวอย่างใหม่จึง recovered
      clock.advance(2000);
      await h.send({ ...hazard, distance_cm: 200, temperature_c: 20 });
      assert.equal((await h.dashboard()).states.intrusion, 'alert');
      clock.advance(2000);
      await h.send({ ...hazard, distance_cm: 200, temperature_c: 20 });
      assert.equal((await h.dashboard()).states.intrusion, 'normal');
      assert.equal((await h.events()).length, 4);
    } finally {
      await h.stop();
    }
  });

  it('sample_id ที่เคยรับไว้ก่อน restart ยังนับเป็นซ้ำ', async () => {
    const file = path.join(dir, 'dup.db');
    let h = await startHarness({ dbFile: file });
    try {
      await h.postRaw(
        JSON.stringify({
          device_id: 'home-01',
          sample_id: 'boot-1-1',
          frame_age_ms: 0,
          distance_cm: 1,
          temperature_c: 1,
          water_raw: 1,
          water_mv: 1,
        }),
      );
    } finally {
      await h.stop();
    }
    h = await startHarness({ dbFile: file });
    try {
      const res = await h.postRaw(
        JSON.stringify({
          device_id: 'home-01',
          sample_id: 'boot-1-1',
          frame_age_ms: 0,
          distance_cm: 1,
          temperature_c: 1,
          water_raw: 1,
          water_mv: 1,
        }),
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.duplicate, true);
      assert.equal(h.store.countReadings(), 1);
    } finally {
      await h.stop();
    }
  });

  it('retention ลบเฉพาะ reading เก่า ไม่ลบ events/settings', async () => {
    const h = await startHarness({ dbFile: path.join(dir, 'ret.db') });
    try {
      const now = h.clock.ms;
      insert(h, 1, now - 40 * 86_400_000);
      insert(h, 2, now - 1000);
      assert.equal(h.store.pruneReadingsBefore(now - 30 * 86_400_000), 1);
      assert.equal(h.store.countReadings(), 1);
    } finally {
      await h.stop();
    }
  });
});

describe('loadConfig', () => {
  const ok = { DEVICE_API_TOKEN: 'a-long-random-token' };

  it('ใช้ค่าเริ่มต้นที่ปลอดภัย และแยกไฟล์ DB ตามโหมด', () => {
    const live = loadConfig({ ...ok }, '/proj');
    assert.equal(live.port, 3000);
    assert.equal(live.deviceId, 'home-01');
    assert.equal(live.dataMode, 'live');
    assert.equal(live.databasePath, path.resolve('/proj', 'data', 'live.db'));
    const sim = loadConfig({ ...ok, DATA_MODE: 'simulation' }, '/proj');
    assert.equal(sim.databasePath, path.resolve('/proj', 'data', 'simulated.db'));
  });

  it('ขาด secret หรือค่าผิดต้อง throw พร้อมบอกว่าอะไรขาด', () => {
    assert.throws(() => loadConfig({}, '/proj'), /DEVICE_API_TOKEN/);
    assert.throws(() => loadConfig({ ...ok, PORT: 'abc' }, '/proj'), /PORT/);
    assert.throws(() => loadConfig({ ...ok, DATA_MODE: 'demo' }, '/proj'), /DATA_MODE/);
  });

  it('production ห้ามใช้ค่าตัวอย่าง change-me', () => {
    assert.throws(
      () => loadConfig({ ...ok, NODE_ENV: 'production', DEVICE_API_TOKEN: 'change-me-device-token' }, '/proj'),
      /change-me/,
    );
    assert.doesNotThrow(() => loadConfig({ ...ok, NODE_ENV: 'production' }, '/proj'));
  });
});
