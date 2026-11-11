import { useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

export interface PollState<T> {
  data: T | null;
  error: ApiError | null;
  /** รอบแรกยังไม่เสร็จ */
  loading: boolean;
}

/**
 * ดึงข้อมูลเป็นรอบ ๆ แบบ "รอให้ request เสร็จก่อนค่อยนับเวลารอบถัดไป" จึงไม่มี request ซ้อนกัน
 * - หยุดเมื่อแท็บถูกซ่อน และดึงทันทีเมื่อกลับมา
 * - เปลี่ยน deps (เช่นเปลี่ยนช่วงเวลากราฟ) จะเริ่มลูปใหม่และดึงทันที
 */
export function usePoll<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  intervalMs: number,
  deps: unknown[],
): PollState<T> {
  const [state, setState] = useState<PollState<T>>({ data: null, error: null, loading: true });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ctrl = new AbortController();
    setState((prev) => ({ ...prev, loading: prev.data === null }));

    const onVisible = () => {
      if (!document.hidden && !stopped) {
        document.removeEventListener('visibilitychange', onVisible);
        void tick();
      }
    };

    async function tick() {
      if (stopped) return;
      if (document.hidden) {
        document.addEventListener('visibilitychange', onVisible);
        return;
      }
      try {
        const data = await fetcherRef.current(ctrl.signal);
        if (!stopped) setState({ data, error: null, loading: false });
      } catch (err) {
        if (stopped) return;
        const error =
          err instanceof ApiError ? err : new ApiError('network', 'ติดต่อ backend ไม่ได้');
        // เก็บข้อมูลล่าสุดที่เคยได้ไว้ แต่ระบุว่ารอบนี้ล้มเหลว
        setState((prev) => ({ data: prev.data, error, loading: false }));
      }
      if (!stopped) timer = setTimeout(() => void tick(), intervalMs);
    }

    void tick();
    return () => {
      stopped = true;
      ctrl.abort();
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, ...deps]);

  return state;
}
