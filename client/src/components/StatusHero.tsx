import type { ReactNode } from 'react';
import type { Tone } from '../stateView';
import { Icon, type IconName } from './Icon';

export interface HeroView {
  tone: Tone;
  icon: IconName;
  title: string;
  detail: ReactNode;
  /** alert = ประกาศทันทีกับ screen reader, status = ประกาศแบบสุภาพ */
  urgent: boolean;
}

/** คำตอบของคำถามเดียวที่ผู้ใช้อยากรู้ก่อนอย่างอื่น: "ตอนนี้บ้านเป็นยังไง" */
export function StatusHero({ view }: { view: HeroView }) {
  return (
    <section className={`hero tone-${view.tone}`} role={view.urgent ? 'alert' : 'status'} aria-live={view.urgent ? 'assertive' : 'polite'}>
      <span className={`hero-icon ${view.urgent ? 'is-pulsing' : ''}`}>
        <Icon name={view.icon} size={30} />
      </span>
      <div className="hero-text">
        <h2 className="hero-title">{view.title}</h2>
        <p className="hero-detail">{view.detail}</p>
      </div>
    </section>
  );
}
