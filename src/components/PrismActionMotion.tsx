'use client';
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { gsap } from 'gsap';
import type { GameEvent } from '@/lib/engine/types';
import { prismMotion } from '@/lib/prism-motion';
import { UnoCard } from './UnoCard';

type Point = { x:number; y:number };
type Route = { from:Point; to:Point; bend:number; cards:number; delay:number };
type Visual = { kind:'swap'|'rotate'|'penalty-draw'; routes:Route[] }
  | { kind:'stack'; at:Point; deltaAt:Point; added:number };

function center(el:HTMLElement, origin:DOMRect):Point {
  const r=el.getBoundingClientRect();
  return {x:r.left+r.width/2-origin.left,y:r.top+r.height/2-origin.top};
}

/** Only use real public seat anchors. Local/far hand centers are more natural
 * than portrait labels, and the scroll viewport keeps dense hands anchored. */
function targetFor(arena:HTMLElement,id:string):HTMLElement|undefined {
  const seat=Array.from(arena.querySelectorAll<HTMLElement>('[data-prism-player]')).find(el=>el.dataset.prismPlayer===id);
  if(!seat)return;
  if(seat.classList.contains('prism-local-seat'))return arena.querySelector<HTMLElement>('.arena-hand-scroll')??seat;
  return seat.querySelector<HTMLElement>('.prism-opponent-cards')??seat;
}

function makeVisual(event:GameEvent,arena:HTMLElement):Visual|null {
  const motion=event.motion;
  if(!motion)return null;
  const origin=arena.getBoundingClientRect();
  if(motion.kind==='stack'){
    const pile=arena.querySelector<HTMLElement>('.arena-discard-stack .prism-discard-card');
    if(!pile)return null;
    const at=center(pile,origin), bounds=pile.getBoundingClientRect();
    // Keep the transient increment away from the authoritative total badge
    // on the discard's top-right, especially on compact phone screens.
    return {kind:'stack',at,deltaAt:{x:at.x-bounds.width*.43,y:at.y+bounds.height*.17},added:motion.added};
  }
  if(motion.kind==='penalty-draw'){
    const draw=arena.querySelector<HTMLElement>('.arena-draw-stack .deck-card-top');
    const target=targetFor(arena,motion.player);
    if(!draw||!target||motion.count<=0)return null;
    const from=center(draw,origin),to=center(target,origin);
    // Up to five representative cards, not one DOM node per penalty card.
    return {kind:motion.kind,routes:Array.from({length:Math.min(5,motion.count)},(_,i)=>({
      from,to,bend:20+(i%3)*9,cards:1,delay:i*.065,
    }))};
  }
  const routes=motion.transfers.slice(0,6).flatMap(({from,to})=>{
    const a=targetFor(arena,from),b=targetFor(arena,to);
    if(!a||!b||from===to)return [];
    const start=center(a,origin),end=center(b,origin);
    return [{from:start,to:end,bend:Math.min(78,Math.max(27,Math.hypot(end.x-start.x,end.y-start.y)*.18)),cards:3,delay:0}];
  });
  return routes.length?{kind:motion.kind,routes}:null;
}

/** Transient scenery only. It never intercepts input, delays the authoritative
 * hand, or exposes private cards. Old events without motion metadata fall back
 * to the regular animation, and reduced-motion viewers see the result directly. */
export function PrismActionMotion({event,root}:{event:GameEvent;root:RefObject<HTMLElement|null>}) {
  const [visual,setVisual]=useState<Visual|null>(null);
  const overlay=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const arena=root.current;
    if(!arena||document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    setVisual(makeVisual(event,arena));
    const stop=()=>setVisual(null);
    const timer=window.setTimeout(stop,1100);
    window.addEventListener('resize',stop,{passive:true});
    return()=>{window.clearTimeout(timer);window.removeEventListener('resize',stop);};
  },[event,root]);
  useLayoutEffect(()=>{
    const scope=overlay.current,arena=root.current;
    if(!visual||!scope||!arena)return;
    return prismMotion(scope,()=>{
      const sequence=gsap.timeline({onComplete:()=>setVisual(null)});
      if(visual.kind==='stack'){
        const ring=scope.querySelector('.prism-stack-ring'),delta=scope.querySelector('.prism-stack-delta');
        const badge=arena.querySelector('.arena-penalty');
        if(ring)sequence.fromTo(ring,{xPercent:-50,yPercent:-50,scale:.45,opacity:.85},{scale:1.55,opacity:0,duration:.45,ease:'power2.out'},.12);
        if(delta)sequence.fromTo(delta,{xPercent:-50,yPercent:-50,y:4,scale:.7,opacity:0},{y:-23,scale:1.06,opacity:1,duration:.18,ease:'back.out(1.5)'},.1)
          .to(delta,{y:-40,opacity:0,duration:.3,ease:'power1.in'},.35);
        if(badge)sequence.fromTo(badge,{scale:.9},{scale:1.16,duration:.18,ease:'back.out(1.8)'},.2)
          .to(badge,{scale:1,duration:.26,ease:'power2.out',clearProps:'transform'},.38);
        return;
      }
      const bundles=scope.querySelectorAll<HTMLElement>('.prism-action-bundle');
      visual.routes.forEach((route,i)=>{
        const el=bundles[i];
        if(!el)return;
        const dx=route.to.x-route.from.x,dy=route.to.y-route.from.y,len=Math.max(1,Math.hypot(dx,dy));
        // The signed perpendicular gives reciprocal swap bundles opposite
        // arcs without requiring any paid motion-path plugin or canvas loop.
        const bx=-dy/len*route.bend,by=dx/len*route.bend;
        const start=route.delay;
        sequence.set(el,{xPercent:-50,yPercent:-50,x:0,y:0,scale:.76,rotation:-8,opacity:0},start)
          .to(el,{opacity:1,duration:.1},start)
          .to(el,{x:dx*.52+bx,y:dy*.52+by,scale:1.04,rotation:8,duration:.25,ease:'power2.out'},start)
          .to(el,{x:dx,y:dy,scale:.75,rotation:0,duration:.25,ease:'power2.in'},start+.25)
          .to(el,{opacity:0,duration:.12},start+.45);
      });
    });
  },[visual,root]);
  if(!visual)return null;
  return <div ref={overlay} className="prism-action-motion" data-motion-kind={visual.kind} aria-hidden="true">
    {visual.kind==='stack'?<>
      <span className="prism-stack-ring" style={{left:visual.at.x,top:visual.at.y}}/>
      <span className="prism-stack-delta" style={{left:visual.deltaAt.x,top:visual.deltaAt.y}}>+{visual.added}</span>
    </>:visual.routes.map((route,i)=><div key={i} className="prism-action-bundle"
      style={{left:route.from.x,top:route.from.y} as CSSProperties}>
      {Array.from({length:route.cards},(_,j)=><UnoCard key={j} size="xs" className="prism-action-back"
        style={{'--bundle-offset':j-(route.cards-1)/2} as CSSProperties}/>)}
    </div>)}
  </div>;
}
