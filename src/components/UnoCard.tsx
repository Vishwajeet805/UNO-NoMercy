'use client';
import type { CSSProperties } from 'react';
import { cardLabel, type Card } from '@/lib/engine/types';
import { Icon, type IconName } from './Icon';

export function symbolOf(c: Card): { main: string; corner: string; caption?: string; scale?: number } {
  switch (c.kind) {
    case 'number': return { main: String(c.value), corner: String(c.value) };
    case 'skip': return { main: '⊘', corner: '⊘', caption:'SKIP' };
    case 'reverse': return { main: '⇄', corner: '⇄', caption:'REVERSE' };
    case 'draw2': return { main: '+2', corner: '+2', caption:'DRAW' };
    case 'draw4': return { main: '+4', corner: '+4', caption:'DRAW' };
    case 'skipAll': return { main: '⊘', corner: '⊘', caption: 'SKIP ALL' };
    case 'discardAll': return { main: '×', corner: '×', caption: 'DISCARD ALL' };
    case 'wildRev4': return { main: '+4', corner: '+4', caption:'REVERSE' };
    case 'wild6': return { main: '+6', corner: '+6', caption:'WILD DRAW' };
    case 'wild10': return { main: '+10', corner: '+10', caption:'WILD DRAW', scale:0.33 };
    case 'roulette': return { main: '?', corner: '?', caption: 'ROULETTE' };
  }
}
const colorCode = {red:'R', yellow:'Y', green:'G', blue:'B', wild:'W'};
const cardIcons: Partial<Record<Card['kind'],IconName>> = {skip:'skip',reverse:'swap',skipAll:'skip',discardAll:'cards',roulette:'target'};
interface Props {
  card?: Card;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hand' | 'pile';
  playable?: boolean;
  dim?: boolean;
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
  title?: string;
}
export function UnoCard({ card, size = 'md', playable, dim, onClick, className = '', style, title }: Props) {
  if (!card) return <div className={`ucard back sz-${size} ${className}`} style={style} aria-hidden="true">
    <div className="back-art"><Icon name="bolt" size={32}/><span>NM<span>.</span></span></div>
  </div>;
  const s = symbolOf(card);
  const color = card.color ?? 'wild';
  const name = `${color} ${cardLabel(card)}`;
  const classes = `ucard sz-${size} c-${color} ${playable ? 'playable':''} ${dim ? 'dim':''} ${className}`;
  const icon = cardIcons[card.kind];
  const content = <>
    <span className="cn tl" aria-hidden="true">{s.corner}<small>{colorCode[color]}</small></span>
    <span className="card-figure" aria-hidden="true">
      <span className="ctr" style={s.scale ? {fontSize:`calc(var(--w) * ${s.scale})`}:undefined}>{icon ? <Icon name={icon} size={32}/> : s.main}</span>
      {s.caption && <span className="cap">{s.caption}</span>}
    </span>
    <span className="cn br" aria-hidden="true">{s.corner}<small>{colorCode[color]}</small></span>
    {playable && <span className="card-play-mark" aria-hidden="true"><Icon name="check" size={12}/></span>}
  </>;
  // Illegal-card taps retain the existing explanatory feedback; aria-disabled identifies them as unavailable.
  if (onClick) return <button type="button" aria-label={name} aria-disabled={!playable} className={classes} style={style} title={title ?? name} onClick={onClick}>{content}</button>;
  return <div role="img" aria-label={name} title={title} className={classes} style={style}>{content}</div>;
}
export const COLOR_HEX: Record<string, string> = {red:'#D62942',yellow:'#F9C846',green:'#148156',blue:'#216FD2'};
