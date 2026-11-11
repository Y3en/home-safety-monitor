import { useEffect, useState } from 'react';
import type { Settings, WaterTrigger } from '../types';

interface Props {
  settings: Settings | null;
  /** ใช้ไม่ได้เมื่อยังไม่มี settings หรือ backend ไม่พร้อม */
  disabled: boolean;
  onSave: (patch: Partial<Settings>) => Promise<void>;
}

interface Draft {
  armed: boolean;
  distance: string;
  heat: string;
  water: string; // ว่าง = ยังไม่ตั้ง
  trigger: WaterTrigger;
}

function toDraft(s: Settings): Draft {
  return {
    armed: s.armed,
    distance: String(s.intrusion_distance_cm),
    heat: String(s.heat_threshold_c),
    water: s.water_threshold_raw === null ? '' : String(s.water_threshold_raw),
    trigger: s.water_trigger,
  };
}

/** แปลงฟอร์มเป็นค่าที่ส่ง API; คืน error เป็นข้อความถ้าไม่ถูกต้อง */
function parseDraft(d: Draft): { ok: true; value: Settings } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const distance = Number(d.distance);
  if (d.distance.trim() === '' || !Number.isFinite(distance) || distance < 1 || distance > 600) {
    errors.distance = 'ใส่ตัวเลข 1–600 cm';
  }
  const heat = Number(d.heat);
  if (d.heat.trim() === '' || !Number.isFinite(heat) || heat < -55 || heat > 125) {
    errors.heat = 'ใส่ตัวเลข -55 ถึง 125 °C';
  }
  let water: number | null = null;
  if (d.water.trim() !== '') {
    water = Number(d.water);
    if (!Number.isInteger(water) || water < 0 || water > 4095) errors.water = 'ใส่จำนวนเต็ม 0–4095 หรือเว้นว่างถ้ายังไม่ตั้ง';
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      armed: d.armed,
      intrusion_distance_cm: distance,
      heat_threshold_c: heat,
      water_threshold_raw: water,
      water_trigger: d.trigger,
    },
  };
}

export function SettingsPanel({ settings, disabled, onSave }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // ซิงก์ค่าจาก backend เฉพาะตอนที่ผู้ใช้ไม่ได้กำลังแก้ (เช่น เปิด/ปิดเฝ้าระวังจากปุ่มด้านบน)
  useEffect(() => {
    if (settings && !dirty) setDraft(toDraft(settings));
  }, [settings, dirty]);

  if (!settings || !draft) {
    return (
      <section className="card" aria-labelledby="settings-title">
        <h2 id="settings-title">ตั้งค่า</h2>
        <p className="muted">ยังไม่ได้โหลดค่าตั้งค่า</p>
      </section>
    );
  }

  const parsed = parseDraft(draft);
  const errors = parsed.ok ? {} : parsed.errors;

  function update(patch: Partial<Draft>) {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
    setMessage(null);
  }

  async function save() {
    if (!parsed.ok || !settings) return;
    // ส่งเฉพาะค่าที่เปลี่ยน เพื่อไม่รีเซ็ตการยืนยันของสิ่งที่ไม่ได้แตะ
    const patch: Partial<Settings> = {};
    (Object.keys(parsed.value) as (keyof Settings)[]).forEach((k) => {
      if (parsed.value[k] !== settings[k]) (patch as Record<string, unknown>)[k] = parsed.value[k];
    });
    if (Object.keys(patch).length === 0) {
      setDirty(false);
      return;
    }
    setBusy(true);
    try {
      await onSave(patch);
      setDirty(false);
      setMessage({ tone: 'ok', text: 'บันทึกแล้ว (เริ่มนับยืนยันสถานะใหม่จากข้อมูลถัดไป)' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ' });
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    if (settings) setDraft(toDraft(settings));
    setDirty(false);
    setMessage(null);
  }

  return (
    <section className="card" aria-labelledby="settings-title">
      <h2 id="settings-title">ตั้งค่า</h2>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="check">
          <input
            type="checkbox"
            checked={draft.armed}
            onChange={(e) => update({ armed: e.target.checked })}
            disabled={disabled || busy}
          />
          <span>เปิดเฝ้าระวังทางเข้า (ตรวจวัตถุใกล้ด้วย Ultrasonic)</span>
        </label>

        <label className="field">
          <span>ระยะแจ้งเตือนทางเข้า (cm)</span>
          <input
            type="number"
            inputMode="decimal"
            min={1}
            max={600}
            step="any"
            value={draft.distance}
            onChange={(e) => update({ distance: e.target.value })}
            disabled={disabled || busy}
            aria-invalid={Boolean(errors.distance)}
          />
          <small className={errors.distance ? 'err' : 'muted'}>
            {errors.distance ?? 'แจ้งเมื่อระยะ ≤ ค่านี้ (ขณะเปิดเฝ้าระวัง)'}
          </small>
        </label>

        <label className="field">
          <span>เกณฑ์ความร้อน (°C)</span>
          <input
            type="number"
            inputMode="decimal"
            min={-55}
            max={125}
            step="any"
            value={draft.heat}
            onChange={(e) => update({ heat: e.target.value })}
            disabled={disabled || busy}
            aria-invalid={Boolean(errors.heat)}
          />
          <small className={errors.heat ? 'err' : 'muted'}>
            {errors.heat ?? 'แจ้งเมื่ออุณหภูมิ ≥ ค่านี้ ค่าเริ่มต้น 50 °C เป็นค่าสำหรับทดลอง ปรับตามงานจริง ไม่ใช่มาตรฐานแจ้งเหตุเพลิงไหม้'}
          </small>
        </label>

        <label className="field">
          <span>เกณฑ์น้ำ (ค่า ADC raw 0–4095)</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={4095}
            step={1}
            placeholder="ยังไม่ตั้ง"
            value={draft.water}
            onChange={(e) => update({ water: e.target.value })}
            disabled={disabled || busy}
            aria-invalid={Boolean(errors.water)}
          />
          <small className={errors.water ? 'err' : 'muted'}>{errors.water ?? 'เว้นว่าง = ยังไม่สอบเทียบ (ไม่แจ้งเตือนน้ำ)'}</small>
        </label>

        <label className="field">
          <span>ทิศทางของโมดูลน้ำ</span>
          <select
            value={draft.trigger}
            onChange={(e) => update({ trigger: e.target.value as WaterTrigger })}
            disabled={disabled || busy}
          >
            <option value="above">above — แจ้งเมื่อ raw ≥ เกณฑ์ (โมดูลที่ค่าสูงขึ้นเมื่อเปียก)</option>
            <option value="below">below — แจ้งเมื่อ raw ≤ เกณฑ์ (โมดูลที่ค่าต่ำลงเมื่อเปียก)</option>
          </select>
        </label>

        <details className="help">
          <summary>วิธีสอบเทียบเซนเซอร์น้ำ</summary>
          <ol>
            <li>ดูค่า raw ในการ์ด "น้ำ" ตอนเซนเซอร์แห้ง แล้วจดไว้</li>
            <li>จุ่มเซนเซอร์ให้เปียกตามที่ต้องการตรวจ แล้วจดค่า raw อีกครั้ง</li>
            <li>ตั้งเกณฑ์ไว้ระหว่างสองค่านั้น</li>
            <li>ถ้าเปียกแล้วค่าสูงขึ้นเลือก above ถ้าต่ำลงเลือก below</li>
          </ol>
          <p className="small muted">
            ค่า raw ยังไม่ได้สอบเทียบเป็นความสูงน้ำ จึงไม่แสดงเป็น cm หรือเปอร์เซ็นต์น้ำท่วม
          </p>
        </details>

        <div className="form-actions">
          <button type="submit" className="btn primary" disabled={disabled || busy || !dirty || !parsed.ok}>
            {busy ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
          </button>
          <button type="button" className="btn" onClick={cancel} disabled={busy || !dirty}>
            ยกเลิกการแก้ไข
          </button>
        </div>
        {message && (
          <p className={`notice ${message.tone === 'ok' ? 'notice-ok' : 'notice-danger'}`} role="status">
            {message.text}
          </p>
        )}
        <p className="small muted">การตั้งค่าบันทึกในฐานข้อมูลเท่านั้น ไม่ได้ส่งคำสั่งไปควบคุมอุปกรณ์</p>
      </form>
    </section>
  );
}
