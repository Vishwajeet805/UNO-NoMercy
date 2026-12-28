'use client';
import { memo, useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { UnoCard } from './UnoCard';
import type { Card, Color, GameEvent } from '@/lib/engine/types';

export const PRISM_ENERGY: Record<Color, string> = { red:'#ff647f', yellow:'#ffde72', green:'#6ef7b4', blue:'#85c8ff' };

/** Clockwise arrangement from the local (near-camera) seat. No private cards. */
export function prismSeats(count: number): string[] {
  switch(count) {
    case 1: return ['far-center'];
    case 2: return ['left','right'];
    case 3: return ['left','far-center','right'];
    case 4: return ['left','far-left','far-right','right'];
    default:return ['left','far-left','far-center','far-right','right'];
  }
}

/** Original character illustrations on one 3x2 atlas. Stable global seat index. */
export function PrismPortrait({ name, index }: { name:string;index:number }) {
  const slot=((index%6)+6)%6;
  return <span className="prism-portrait" aria-hidden="true"
    style={{'--portrait-x':`${(slot%3)*50}%`,'--portrait-y':`${slot<3?0:100}%`} as CSSProperties}>
    <span className="prism-portrait-initial">{name.slice(0,1).toUpperCase()}</span>
    <span className="prism-portrait-art"/>
  </span>;
}

/** Environment is authored art plus a live, direction-aware projection.
 * All decoration is separate from normal accessible UI.
 */
export const PrismScenery = memo(function PrismScenery({ color, pending, pulse }: {color:Color;pending:number;pulse:string}) {
  const energy=pending>0?'#ff7188':PRISM_ENERGY[color];
  return <div className="prism-scene" aria-hidden="true" style={{'--scene-energy':energy} as CSSProperties}>
    <div className="prism-environment"/>
    <div className="prism-ambient"/>
    <div className="prism-vignette"/>
    {pulse&&<div className="prism-energy-wave" key={pulse}/>}
  </div>;
});

/** The track is an original chamfered energy circuit, not a copy of another game.
 * Fixed directional arrows stay clear even when animations are disabled.
 */
export const PrismDirection = memo(function PrismDirection({direction}: {direction:1|-1}) {
  const angle=direction===1?0:180;
  const track='M 300 48 H 500 Q 548 48 580 72 L 704 154 Q 732 176 732 213 V 247 Q 732 283 704 306 L 580 388 Q 548 412 500 412 H 300 Q 252 412 220 388 L 96 306 Q 68 283 68 247 V 213 Q 68 176 96 154 L 220 72 Q 252 48 300 48 Z';
  return <div className="prism-direction" aria-hidden="true">
    <svg viewBox="0 0 800 460" preserveAspectRatio="none" className={`prism-track ${direction===1?'clockwise':'counter-clockwise'}`}>
      <path d={track} className="prism-track-outer"/>
      <path d={track} className="prism-track-base"/>
      <path d={track} className="prism-track-flow" pathLength="100"/>
      <g className="prism-arrows">
        <path d="M-14 -11 L 8 0 -14 11 -7 0 Z" transform={`translate(400 48) rotate(${angle})`}/>
        <path d="M-14 -11 L 8 0 -14 11 -7 0 Z" transform={`translate(732 230) rotate(${90+angle})`}/>
        <path d="M-14 -11 L 8 0 -14 11 -7 0 Z" transform={`translate(400 412) rotate(${180+angle})`}/>
        <path d="M-14 -11 L 8 0 -14 11 -7 0 Z" transform={`translate(68 230) rotate(${270+angle})`}/>
      </g>
    </svg>
  </div>;
});

type Flight = {fromX:number;fromY:number;dx:number;dy:number;fromScale:number;toScale:number;card?:Card};
/**
 * A single short spatial acknowledgement of a server-confirmed play/draw.
 * Measure once, animate transform/opacity only. Draws are always face-down.
 * Missing endpoints and reduced motion deliberately skip the animation.
 */
export function PrismFlight({event, root}: {event:GameEvent;root:RefObject<HTMLElement|null>}) {
  const [flight,setFlight]=useState<Flight|null>(null);
  useEffect(()=>{
    const arena=root.current;
    if(!arena||!event.player||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const seat=Array.from(arena.querySelectorAll<HTMLElement>('[data-prism-player]')).find(el=>el.dataset.prismPlayer===event.player);
    const pile=arena.querySelector<HTMLElement>(event.type==='draw'?'.arena-draw-stack .deck-card-top':'.arena-discard-stack .ucard');
    if(!seat||!pile)return;
    const r=arena.getBoundingClientRect(), a=seat.getBoundingClientRect(), b=pile.getBoundingClientRect();
    const sx=a.left+a.width/2-r.left,sy=a.top+a.height/2-r.top;
    const px=b.left+b.width/2-r.left,py=b.top+b.height/2-r.top;
    const from=event.type==='draw'?{x:px,y:py}:{x:sx,y:sy};
    const to=event.type==='draw'?{x:sx,y:sy}:{x:px,y:py};
    setFlight({fromX:from.x,fromY:from.y,dx:to.x-from.x,dy:to.y-from.y,fromScale:event.type==='draw'?0.9:0.54,toScale:event.type==='draw'?0.55:0.96,card:event.type==='play'?event.card:undefined});
    const timer=window.setTimeout(()=>setFlight(null),620);
    return ()=>window.clearTimeout(timer);
  },[event,root]);
  if(!flight)return null;
  return <div className="prism-card-flight" aria-hidden="true"
      style={{'--flight-x':`${flight.fromX}px`,'--flight-y':`${flight.fromY}px`,'--flight-dx':`${flight.dx}px`,'--flight-dy':`${flight.dy}px`,'--flight-from':flight.fromScale,'--flight-to':flight.toScale} as CSSProperties}
      onAnimationEnd={()=>setFlight(null)}>
    <UnoCard card={flight.card} size="pile"/>
  </div>;
}
