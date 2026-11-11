import { useEffect, useState } from 'react';
import { Icon, type IconName } from './Icon';

type Theme = 'auto' | 'light' | 'dark';

const KEY = 'hsm-theme';
const OPTIONS: { value: Theme; label: string; icon: IconName }[] = [
  { value: 'auto', label: 'ตามระบบ', icon: 'monitor' },
  { value: 'light', label: 'โหมดสว่าง', icon: 'sun' },
  { value: 'dark', label: 'โหมดมืด', icon: 'moon' },
];

function readStored(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto'; // เบราว์เซอร์บล็อกที่เก็บข้อมูล: ใช้ตามระบบ
  }
}

function apply(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

/** สลับโหมดสว่าง/มืด/ตามระบบ จำค่าไว้ในเบราว์เซอร์นี้ (ไม่ส่งไป backend) */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readStored);

  useEffect(() => {
    apply(theme);
  }, [theme]);

  function choose(next: Theme) {
    setTheme(next);
    try {
      if (next === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      /* บันทึกไม่ได้ก็ไม่เป็นไร ยังใช้งานในหน้านี้ได้ */
    }
  }

  return (
    <div className="theme-toggle" role="group" aria-label="โหมดสี">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          className={theme === o.value ? 'theme-on' : ''}
          aria-pressed={theme === o.value}
          aria-label={o.label}
          title={o.label}
          onClick={() => choose(o.value)}
        >
          <Icon name={o.icon} size={16} />
        </button>
      ))}
    </div>
  );
}
