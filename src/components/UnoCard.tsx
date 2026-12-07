'use client';
import type { CSSProperties } from 'react';
import type { Card } from '@/lib/engine/types';

export function symbolOf(c: Card): { main: string; corner: string; caption?: string; scale?: number } {
  switch (c.kind) {
    case 'number': return { main: String(c.value), corner: String(c.value) };
    case 'skip': return { main: '⊘', corner: '⊘' };
    case 'reverse': return { main: '⇄', corner: '⇄' };
    case 'draw2': return { main: '+2', corner: '+2' };
    case 'draw4': return { main: '+4', corner: '+4' };
    case 'skipAll': return { main: '⊘⊘', corner: '⊘⊘', scale: 0.34 };
    case 'discardAll': return { main: '✕', corner: '✕', caption: 'ALL', scale: 0.4 };
    case 'wildRev4': return { main: '⇄+4', corner: '+4', scale: 0.33 };
    case 'wild6': return { main: '+6', corner: '+6' };
    case 'wild10': return { main: '+10', corner: '+10', scale: 0.4 };
    case 'roulette': return { main: '?', corner: '?', caption: 'ROULETTE', scale: 0.46 };
  }
}

interface Props {
  card?: Card; // omit for a face-down card
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hand' | 'pile';
  playable?: boolean;
  dim?: boolean;
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

export function UnoCard({ card, size = 'md', playable, dim, onClick, className = '', style, title }: Props) {
  if (!card) {
    return (
      <div className={`ucard back sz-${size} ${className}`} style={style} aria-label="Face-down card">
        <div className="oval"><span className="ctr">UNO</span></div>
      </div>
    );
  }
  const s = symbolOf(card);
  const label = `${card.color ?? 'wild'} ${s.main}`;
  const interactive = !!onClick;
  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={`${label} card${playable === false ? ', not playable right now' : playable ? ', playable' : ''}`}
      aria-disabled={interactive && playable === false}
      title={title}
      onClick={interactive ? onClick : undefined}
      onKeyDown={interactive ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      } : undefined}
      className={`ucard sz-${size} c-${card.color ?? 'wild'} ${playable ? 'playable' : ''} ${dim ? 'dim' : ''} ${className}`}
      style={style}
    >
      <span className="cn tl">{s.corner}</span>
      <div className="oval">
        <span className="ctr" style={s.scale ? { fontSize: `calc(var(--w) * ${s.scale})`, textAlign: 'center' } : undefined}>
          {s.main}
          {s.caption && <span className="cap">{s.caption}</span>}
        </span>
      </div>
      <span className="cn br">{s.corner}</span>
    </div>
  );
}

export const COLOR_HEX: Record<string, string> = { red: '#e0302b', yellow: '#f2c20c', green: '#1f9d55', blue: '#1f6fd1' };
