import type {
  Dashboard,
  EventsResponse,
  HistoryResponse,
  Meta,
  RangeName,
  Settings,
} from './types';

// หน้าเว็บเรียก API ผ่าน relative URL เสมอ (dev ใช้ Vite proxy, production อยู่ origin เดียวกับ Express)
const DEVICE = '/api/v1/devices/home-01';
const REQUEST_TIMEOUT_MS = 8000;

export type ApiErrorKind = 'network' | 'server' | 'invalid';

export class ApiError extends Error {
  constructor(
    public kind: ApiErrorKind,
    message: string,
    public status: number | null = null,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
  // ตัดการเชื่อมต่อที่ค้างนานเกินไป เพื่อไม่ให้ลูป poll ติดอยู่ที่ request เดียว
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      signal: ctrl.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json', ...(init.headers ?? {}) },
    });
  } catch (err) {
    if (signal?.aborted) throw err; // ผู้เรียกยกเลิกเอง ไม่ใช่ error ของ backend
    throw new ApiError('network', 'ติดต่อ backend ไม่ได้');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  if (!res.ok) {
    let message = `backend ตอบกลับผิดพลาด (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* ไม่มี body เป็น JSON */
    }
    throw new ApiError(res.status >= 500 ? 'server' : 'invalid', message, res.status);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError('server', 'backend ตอบกลับข้อมูลที่อ่านไม่ได้', res.status);
  }
}

export const getDashboard = (signal?: AbortSignal) =>
  request<Dashboard>(`${DEVICE}/dashboard`, {}, signal);

export const getHistory = (range: RangeName, signal?: AbortSignal) =>
  request<HistoryResponse>(`${DEVICE}/history?range=${range}`, {}, signal);

export const getEvents = (limit: number, signal?: AbortSignal) =>
  request<EventsResponse>(`${DEVICE}/events?limit=${limit}`, {}, signal);

export const getMeta = (signal?: AbortSignal) => request<Meta>('/api/v1/meta', {}, signal);

export const putSettings = (patch: Partial<Settings>) =>
  request<{ ok: true; settings: Settings }>(`${DEVICE}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
