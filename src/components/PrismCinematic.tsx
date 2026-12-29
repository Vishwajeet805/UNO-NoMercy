'use client';
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { gsap } from 'gsap';
import { prismMotion } from '@/lib/prism-motion';
import type { CinematicCue } from '@/lib/prism-cinematic';
import { PRISM_ENERGY } from './PrismArena';

const spectrum=['#ff647f','#ffde72','#6ef7b4','#85c8ff'];
/** Projected arena-floor energy. A bounded SVG, no render loop or input layer. */
export function PrismCinematic({cue}:{cue:CinematicCue}) {
  const root=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(true);
  const wild=cue.kind!=='penalty';
  const open=cue.kind==='roulette-open';
  const strength=cue.strength;
  const streaks=strength>=10?14:strength>=6?10:strength>=4?8:6;
  useLayoutEffect(()=>{
    const scope=root.current;
    if(!scope||!visible)return;
    if(document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setVisible(false);return;}
    let started=false;
    const finish=()=>setVisible(false);
    const stop=()=>{if(document.hidden)finish();};
    const timer=window.setTimeout(finish,1100);
    document.addEventListener('visibilitychange',stop);
    window.addEventListener('resize',finish,{passive:true});
    const cleanup=prismMotion(scope,()=>{
      if(started)return;
      started=true;
      const rings=scope.querySelectorAll('.prism-cine-wave');
      const rays=scope.querySelectorAll('.prism-cine-ray');
      const sectors=scope.querySelector('.prism-cine-spectrum');
      const light=scope.querySelector('.prism-cine-light');
      const seal=scope.querySelector('.prism-cine-seal');
      const tl=gsap.timeline({onComplete:finish});
      tl.fromTo(light,{svgOrigin:"400 210",scale:.28,opacity:0},{scale:1.12,opacity:strength>=10?.6:.42,duration:.18,ease:'power2.out'},0)
        .to(light,{opacity:0,scale:1.28,duration:.52,ease:'power2.out'},.18);
      if(strength>0)rings.forEach((ring,i)=>{
        const start=.08+i*.065;
        tl.fromTo(ring,{svgOrigin:"400 210",scale:.28,opacity:0},{scale:.55,opacity:strength>=10?.82:.54,duration:.15,ease:'power2.out'},start)
          .to(ring,{scale:1,opacity:0,duration:.47,ease:'power2.out'},start+.15);
      });
      if(strength>0)rays.forEach((ray,i)=>{
        const angle=i/rays.length*Math.PI*2;
        tl.fromTo(ray,{x:0,y:0,opacity:0,scale:.7},{x:Math.cos(angle)*84,y:Math.sin(angle)*45,scale:1.2,opacity:.8,duration:.23,ease:'power2.out'},.12+i%3*.025)
          .to(ray,{opacity:0,duration:.27,ease:'power1.in'},.38);
      });
      if(sectors)tl.fromTo(sectors,{svgOrigin:"400 210",scale:.44,rotation:-55,opacity:0},{scale:1,rotation:open?45:10,opacity:.85,duration:.38,ease:'power2.out'},0)
        .to(sectors,{scale:1.14,opacity:0,duration:.3,ease:'power1.in'},.42);
      if(seal)tl.fromTo(seal,{svgOrigin:"400 210",scale:.52,opacity:0},{scale:1,opacity:.8,duration:.21,ease:'power2.out'},.24)
        .to(seal,{scale:1.2,opacity:0,duration:.32,ease:'power1.in'},.45);
    });
    return()=>{cleanup();clearTimeout(timer);document.removeEventListener('visibilitychange',stop);window.removeEventListener('resize',finish);};
  },[cue,visible,strength,open]);
  if(!visible)return null;
  return <div ref={root} className="prism-cinematic" aria-hidden="true" data-cinematic-kind={cue.kind} data-cinematic-strength={strength}
      data-cinematic-color={cue.color} style={{'--cine-color':PRISM_ENERGY[cue.color]} as CSSProperties}>
    <svg viewBox="0 0 800 420" preserveAspectRatio="none">
      <defs><radialGradient id="prism-cine-glow"><stop offset="0" stopColor={strength?'#ff527d':PRISM_ENERGY[cue.color]} stopOpacity=".7"/><stop offset="1" stopColor={strength?'#ff527d':PRISM_ENERGY[cue.color]} stopOpacity="0"/></radialGradient></defs>
      <ellipse className="prism-cine-light" cx="400" cy="210" rx="340" ry="170" fill="url(#prism-cine-glow)"/>
      {strength>0&&Array.from({length:strength>=10?3:strength>=6?2:1},(_,i)=><g className="prism-cine-wave" key={i}>
        <ellipse cx="400" cy="210" rx={340-i*24} ry={171-i*12} stroke="#ff7898" strokeWidth={strength>=10?5:3} fill="none"/>
        <ellipse cx="400" cy="210" rx={328-i*24} ry={164-i*12} stroke="#ffd3b4" strokeWidth="1" strokeDasharray="11 19" fill="none"/>
      </g>)}
      {strength>0&&Array.from({length:streaks},(_,i)=>{
        const a=i/streaks*Math.PI*2,x=Math.cos(a),y=Math.sin(a);
        return <path className="prism-cine-ray" key={i} d={`M ${400+x*140} ${210+y*72} L ${400+x*245} ${210+y*126}`} stroke={i%3===0?'#ffdeb0':'#ff6688'} strokeWidth="3" strokeLinecap="round"/>;
      })}
      {wild&&<g className="prism-cine-spectrum">{spectrum.map((color,i)=><ellipse key={color} cx="400" cy="210" rx="287" ry="144" pathLength="100" stroke={color} strokeWidth="10" strokeDasharray="20 80" strokeDashoffset={-i*25} strokeLinecap="round" fill="none"/>)}</g>}
      {wild&&!open&&<g className="prism-cine-seal"><ellipse cx="400" cy="210" rx="323" ry="163" stroke={PRISM_ENERGY[cue.color]} strokeWidth="7" fill="none"/><ellipse cx="400" cy="210" rx="309" ry="156" stroke={PRISM_ENERGY[cue.color]} strokeWidth="2" strokeDasharray="5 11" fill="none"/></g>}
    </svg>
  </div>;
}

/** One brief pulse for a player entering danger, not on subsequent polls. */
export function PrismDangerPulse({ids,root}:{ids:readonly string[];root:RefObject<HTMLElement|null>}) {
  useLayoutEffect(()=>{
    const arena=root.current;
    if(!arena||!ids.length||document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const nodes=Array.from(arena.querySelectorAll<HTMLElement>('[data-prism-player]')).filter(el=>ids.includes(el.dataset.prismPlayer!)).flatMap(el=>Array.from(el.querySelectorAll('.prism-mercy-aura')));
    if(!nodes.length)return;
    let started=false;
    return prismMotion(arena,()=>{
      if(started)return; started=true;
      gsap.fromTo(nodes,{opacity:.72,scale:.94},{opacity:0,scale:1.15,duration:.65,ease:'power2.out',clearProps:'opacity,transform'});
    });
  },[ids,root]);
  return null;
}
