import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app';
import type { Config } from '../src/config';
import { Store } from '../src/db';

export const TOKEN = 'test-device-token';

/** นาฬิกาปลอม เพื่อทดสอบเรื่องเวลา (offline, อายุ sample) โดยไม่ต้องรอจริง */
export class FakeClock {
  constructor(public ms: number = Date.UTC(2026, 10, 11, 7, 0, 0)) {}
  now = (): Date => new Date(this.ms);
  advance(ms: number): void {
    this.ms += ms;
  }
}

export function makeConfig(over: Partial<Config> = {}): Config {
  return {
    port: 0,
    host: '127.0.0.1',
    deviceId: 'home-01',
    deviceToken: TOKEN,
    databasePath: ':memory:',
    dataMode: 'live',
    staticDir: '/nonexistent',
    retentionDays: 30,
    forceHttps: false,
    trustProxy: false,
    production: false,
    ...over,
  };
}

export interface Sample {
  device_id?: string;
  sample_id?: string;
  frame_age_ms?: number;
  distance_cm?: number | null;
  temperature_c?: number | null;
  water_raw?: number | null;
  water_mv?: number | null;
}

export interface Harness {
  base: string;
  clock: FakeClock;
  store: Store;
  config: Config;
  /** ส่ง telemetry (ค่าเริ่มต้นเป็นค่าปกติ ไม่มีภัย) พร้อม sample_id ใหม่ทุกครั้ง */
  send: (s?: Sample) => Promise<{ status: number; body: any }>;
  postRaw: (body: string, headers?: Record<string, string>) => Promise<{ status: number; body: any }>;
  get: (path: string) => Promise<{ status: number; body: any }>;
  put: (path: string, body: unknown) => Promise<{ status: number; body: any }>;
  dashboard: () => Promise<any>;
  events: () => Promise<any[]>;
  stop: () => Promise<void>;
}

const DEVICE_PATH = '/api/v1/devices/home-01';

export async function startHarness(
  opts: { dbFile?: string; mode?: 'live' | 'simulation'; clock?: FakeClock } = {},
): Promise<Harness> {
  const clock = opts.clock ?? new FakeClock();
  const config = makeConfig({
    databasePath: opts.dbFile ?? ':memory:',
    dataMode: opts.mode ?? 'live',
  });
  const store = new Store(config.databasePath, config.deviceId);
  const { app } = createApp({ config, store, now: clock.now });
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  let counter = 0;
  const run = Math.random().toString(36).slice(2, 8); // กัน sample_id ชนกันเมื่อเปิด harness ซ้ำบน DB เดิม
  const readJson = async (res: Response) => {
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: res.status, body };
  };

  const postRaw: Harness['postRaw'] = async (body, headers = {}) =>
    readJson(
      await fetch(`${base}/api/v1/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}`, ...headers },
        body,
      }),
    );

  const send: Harness['send'] = (s = {}) => {
    counter += 1;
    return postRaw(
      JSON.stringify({
        device_id: 'home-01',
        sample_id: `t-${run}-${counter}`,
        frame_age_ms: 0,
        distance_cm: 200,
        temperature_c: 25,
        water_raw: 100,
        water_mv: 80,
        ...s,
      }),
    );
  };

  const get: Harness['get'] = async (path) => readJson(await fetch(base + path));

  const put: Harness['put'] = async (path, body) =>
    readJson(
      await fetch(base + path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );

  return {
    base,
    clock,
    store,
    config,
    send,
    postRaw,
    get,
    put,
    dashboard: async () => (await get(`${DEVICE_PATH}/dashboard`)).body,
    events: async () => (await get(`${DEVICE_PATH}/events?limit=100`)).body.events,
    stop: async () => {
      await new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      });
      store.close();
    },
  };
}

export { DEVICE_PATH };
