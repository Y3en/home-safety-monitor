import fs from 'node:fs';
import path from 'node:path';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { bearerAuth } from './auth';
import type { Config } from './config';
import type { Store } from './db';
import { HAZARDS, ONLINE_WINDOW_MS, StateEngine } from './engine';
import { buildHistory, isRangeName } from './history';
import type { DashboardResponse, Hazard, Settings, StateName } from './types';
import { parseSettingsPatch, parseTelemetry } from './validate';

const MAX_BODY = '2kb';
const DEFAULT_EVENT_LIMIT = 50;
const MAX_EVENT_LIMIT = 100;

export interface AppOptions {
  config: Config;
  store: Store;
  /** ใส่นาฬิกาเองได้เพื่อทดสอบเรื่องเวลา (เช่น offline หลัง 10 วินาที) */
  now?: () => Date;
}

export interface AppHandle {
  app: express.Express;
  engine: StateEngine;
}

export function createApp(opts: AppOptions): AppHandle {
  const { config, store } = opts;
  const now = opts.now ?? (() => new Date());

  const engine = new StateEngine({
    lastEventKinds: store.lastEventKinds(),
    latestSampleMs: store.latestReading()?.sample_ms ?? null,
  });

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  // health check สำหรับ hosting (ไม่ต้องล็อกอิน ไม่เปิดเผยข้อมูล)
  app.get('/healthz', (_req, res) => {
    res.json({ ok: true });
  });

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    if (config.forceHttps && req.protocol !== 'https') {
      if (req.method === 'GET' || req.method === 'HEAD') {
        res.redirect(308, `https://${req.get('host') ?? ''}${req.originalUrl}`);
      } else {
        res.status(400).json({ ok: false, error: 'https required' });
      }
      return;
    }
    next();
  });

  // ---------- ESP -> backend (Bearer token, เฉพาะ endpoint นี้ที่ตรวจ token) ----------
  // ตรวจ token ก่อน parse body เพื่อไม่ต้องอ่าน body จากคนที่ไม่มีสิทธิ์
  app.post(
    '/api/v1/telemetry',
    bearerAuth(config.deviceToken),
    express.json({ limit: MAX_BODY }),
    (req: Request, res: Response) => {
      const parsed = parseTelemetry(req.body, config.deviceId);
      if (!parsed.ok) {
        res.status(400).json({ ok: false, error: parsed.error });
        return;
      }
      const t = parsed.value;

      // โหมด live ห้ามรับข้อมูลจาก simulator เพื่อไม่ให้ปนกับข้อมูลจริง
      if (config.dataMode === 'live' && t.sample_id.startsWith('sim-')) {
        res.status(400).json({
          ok: false,
          error: 'simulated samples (sample_id "sim-...") are not accepted in DATA_MODE=live',
        });
        return;
      }

      const receivedAt = now();
      const sampleMs = receivedAt.getTime() - t.frame_age_ms;
      const receivedIso = receivedAt.toISOString();
      const sampleIso = new Date(sampleMs).toISOString();
      const readings = {
        distance_cm: t.distance_cm,
        temperature_c: t.temperature_c,
        water_raw: t.water_raw,
        water_mv: t.water_mv,
      };

      const inserted = store.transaction(() => {
        const isNew = store.insertReading({
          sample_id: t.sample_id,
          received_at: receivedIso,
          sample_time: sampleIso,
          sample_ms: sampleMs,
          frame_age_ms: t.frame_age_ms,
          ...readings,
        });
        if (!isNew) return false;

        // เก็บทุกตัวอย่างเป็นประวัติ แต่ใช้ตัดสินสถานะเฉพาะตัวที่ใหม่กว่าข้อมูลล่าสุด
        if (engine.isNewest(sampleMs)) {
          const events = engine.process(
            { sample_ms: sampleMs, sample_time: sampleIso, received_at: receivedIso, readings },
            store.getSettings(),
          );
          for (const e of events) store.insertEvent(e);
        }
        return true;
      });

      if (!inserted) {
        res.status(200).json({ ok: true, duplicate: true });
        return;
      }
      res.status(201).json({ ok: true, duplicate: false, received_at: receivedIso });
    },
  );

  // ---------- คนดู dashboard (ไม่มีการล็อกอิน) ----------

  app.get('/api/v1/meta', (_req, res) => {
    res.json({ mode: config.dataMode, device_id: config.deviceId });
  });

  // ตรวจว่า deviceId ใน path คืออุปกรณ์ที่ระบบรู้จัก (ตอนนี้มีตัวเดียว)
  app.param('deviceId', (req, res, next, value) => {
    if (value !== config.deviceId) {
      res.status(404).json({ ok: false, error: 'unknown device' });
      return;
    }
    next();
  });

  function buildDashboard(): DashboardResponse {
    const settings = store.getSettings();
    const latest = store.latestReading();
    const allOffline: Record<Hazard, StateName> = {
      intrusion: 'offline',
      heat: 'offline',
      water: 'offline',
    };

    if (!latest) {
      return {
        device_id: config.deviceId,
        online: false,
        received_at: null,
        sample_time_estimate: null,
        readings: null,
        states: allOffline,
        settings,
      };
    }

    // คำนวณอายุใหม่ทุกครั้งที่ GET แม้ไม่มี POST เข้ามา
    const online = now().getTime() - latest.sample_ms <= ONLINE_WINDOW_MS;
    const readings = {
      distance_cm: latest.distance_cm,
      temperature_c: latest.temperature_c,
      water_raw: latest.water_raw,
      water_mv: latest.water_mv,
    };

    const states = { ...allOffline };
    if (online) {
      for (const h of HAZARDS) states[h] = engine.displayState(h, readings, settings);
    }

    return {
      device_id: config.deviceId,
      online,
      received_at: latest.received_at,
      sample_time_estimate: latest.sample_time,
      readings,
      states,
      settings,
    };
  }

  app.get('/api/v1/devices/:deviceId/dashboard', (_req, res) => {
    res.json(buildDashboard());
  });

  app.get('/api/v1/devices/:deviceId/history', (req, res) => {
    const range = req.query.range ?? '1h';
    if (!isRangeName(range)) {
      res.status(400).json({ ok: false, error: 'range must be 1h, 6h or 24h' });
      return;
    }
    const result = buildHistory(store, now().getTime(), range);
    res.json({ device_id: config.deviceId, range, ...result });
  });

  app.get('/api/v1/devices/:deviceId/events', (req, res) => {
    let limit = DEFAULT_EVENT_LIMIT;
    if (req.query.limit !== undefined) {
      const raw = req.query.limit;
      const n = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(n) || n < 1) {
        res.status(400).json({ ok: false, error: 'limit must be a positive integer' });
        return;
      }
      limit = Math.min(n, MAX_EVENT_LIMIT);
    }
    res.json({ device_id: config.deviceId, events: store.listEvents(limit) });
  });

  app.put('/api/v1/devices/:deviceId/settings', express.json({ limit: MAX_BODY }), (req, res) => {
    const parsed = parseSettingsPatch(req.body);
    if (!parsed.ok) {
      res.status(400).json({ ok: false, error: parsed.error });
      return;
    }
    const current = store.getSettings();
    const next: Settings = { ...current, ...parsed.value };
    const changed = (Object.keys(next) as (keyof Settings)[]).some((k) => next[k] !== current[k]);

    if (changed) {
      const at = now();
      store.saveSettings(next, at.toISOString());
      // เริ่มนับยืนยันใหม่ และไม่ใช้ข้อมูลก่อนเวลานี้ตัดสินเหตุใหม่
      engine.onSettingsChanged(at.getTime());
    }
    // ตั้งค่าอย่างเดียว ไม่ส่งคำสั่งใด ๆ กลับไปที่ hardware
    res.json({ ok: true, settings: next });
  });

  // ---------- frontend ที่ build แล้ว (production) ----------
  const indexFile = path.join(config.staticDir, 'index.html');
  if (fs.existsSync(indexFile)) {
    app.use(express.static(config.staticDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.set('Cache-Control', 'no-cache');
      res.sendFile(indexFile);
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'not found' });
  });

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const type = (err as { type?: string }).type;
    const status = (err as { status?: number }).status;
    if (type === 'entity.too.large') {
      res.status(400).json({ ok: false, error: 'body too large (max 2 KB)' });
    } else if (type === 'entity.parse.failed' || (status !== undefined && status >= 400 && status < 500)) {
      res.status(400).json({ ok: false, error: 'invalid request body' });
    } else {
      console.error('[error]', err);
      res.status(500).json({ ok: false, error: 'internal error' });
    }
  };
  app.use(onError);

  return { app, engine };
}
