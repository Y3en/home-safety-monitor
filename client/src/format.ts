// การแสดงผลตัวเลขและเวลา: เวลาในระบบเก็บเป็น UTC แต่แสดงเป็นเวลาไทย (Asia/Bangkok) เสมอ

const TZ = 'Asia/Bangkok';
const LOCALE = 'th-TH-u-ca-gregory'; // ปี ค.ศ. เพื่อไม่ให้สับสนกับเวลาในเอกสารอื่น

const timeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const clockFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TZ,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export const formatTime = (iso: string | number): string => timeFmt.format(new Date(iso));
export const formatClock = (ms: number): string => clockFmt.format(new Date(ms));
export const formatDateTime = (iso: string | number): string => dateTimeFmt.format(new Date(iso));

/** แสดงตัวเลข; 0 ต้องแสดงเป็น 0 ส่วน null แสดงเป็นขีด (ไม่แปลงเป็น 0) */
export function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined) return '—';
  return v.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  });
}
