// ไอคอน SVG ชุดเดียวกันทุกอุปกรณ์ (แทนอีโมจิ/ตัวอักษรพิเศษที่หน้าตาต่างกันตามระบบปฏิบัติการ)
// เป็นเส้นบาง 1.75px ใช้สี currentColor และซ่อนจาก screen reader (ข้อความข้างๆ บอกความหมายอยู่แล้ว)

export type IconName =
  | 'check'
  | 'alert'
  | 'x'
  | 'sliders'
  | 'pause'
  | 'help'
  | 'shield-check'
  | 'shield-alert'
  | 'shield-off'
  | 'distance'
  | 'thermometer'
  | 'droplet'
  | 'clock'
  | 'dot'
  | 'info'
  | 'sun'
  | 'moon'
  | 'monitor';

const PATHS: Record<IconName, string[]> = {
  check: ['M20 6 9 17l-5-5'],
  alert: ['M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 'M12 9v4', 'M12 17h.01'],
  x: ['M18 6 6 18', 'M6 6l12 12'],
  sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6'],
  pause: ['M7 4h3v16H7z', 'M14 4h3v16h-3z'],
  help: ['M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3', 'M12 17h.01', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'],
  'shield-check': ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M9 12l2 2 4-4'],
  'shield-alert': ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M12 8v4', 'M12 16h.01'],
  'shield-off': ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M9.6 9.6a2.6 2.6 0 0 1 4.8.9c0 1.6-2.4 2.2-2.4 2.2', 'M12 16.2h.01'],
  distance: ['M3 12h18', 'M7 8l-4 4 4 4', 'M17 8l4 4-4 4'],
  thermometer: ['M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z'],
  droplet: ['M12 2.7c5 5 7 8 7 11a7 7 0 0 1-14 0c0-3 2-6 7-11z'],
  clock: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  dot: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 16v-4', 'M12 8h.01'],
  sun: [
    'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M12 2v2',
    'M12 20v2',
    'M4.93 4.93l1.41 1.41',
    'M17.66 17.66l1.41 1.41',
    'M2 12h2',
    'M20 12h2',
    'M4.93 19.07l1.41-1.41',
    'M17.66 6.34l1.41-1.41',
  ],
  moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
  monitor: ['M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M8 21h8', 'M12 17v4'],
};

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
