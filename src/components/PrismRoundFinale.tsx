'use client';
import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { prismMotion } from '@/lib/prism-motion';
import type { RoomView } from '@/lib/api-types';
import type { ActFn } from './RoomClient';
import { ArenaDialog } from './ArenaDialog';
import { ArenaIcon } from './ArenaScenery';
import { PrismPortrait } from './PrismArena';

type Props = { view:RoomView; act:ActFn; pendingAction:string|null; celebrate:boolean; onLeave:()=>void };

/** Every metric comes directly from the final server view. The order is display
 * only, not a fabricated finishing position for the other players. */
export function PrismRoundFinale({view,act,pendingAction,celebrate,onLeave}:Props) {
  const g=view.game!;
  const winner=g.players.find(p=>p.id===g.winner);
  const iWon=winner?.id===g.me.id;
  const matchOver=g.phase==='matchOver';
  const target=g.settings.scoreTarget;
  const busy=pendingAction!==null;
  const [animate]=useState(celebrate);
  const root=useRef<HTMLDivElement>(null);
  const ranked=[...g.players].sort((a,b)=>Number(b.id===g.winner)-Number(a.id===g.winner)||Number(a.eliminated)-Number(b.eliminated)||b.score-a.score||a.count-b.count);
  const title=iWon?(matchOver?'Match victory!':'You win!'):(winner?winner.name+' wins!':'Round complete');
  const primaryLabel=!matchOver&&target>0?`Next round (${g.round+1})`:'Play again';
  const score=winner?.score??0;

  useEffect(()=>{
    const scope=root.current;
    if(!scope||!animate||document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    return prismMotion(scope,()=>{
      const timeline=gsap.timeline();
      timeline.fromTo(scope.querySelector('.prism-finale-emblem'),{scale:.72,rotation:-8},{scale:1,rotation:0,duration:.48,ease:'back.out(1.55)'},0)
        .fromTo(scope.querySelectorAll('.prism-finale-row'),{y:7,opacity:.72},{y:0,opacity:1,duration:.22,stagger:.045,ease:'power2.out',clearProps:'transform,opacity'},.06);
      if(iWon)timeline.fromTo(scope.querySelectorAll('.prism-finale-spark'),{scale:.45,opacity:0,y:8},{scale:1,opacity:1,y:-14,duration:.28,stagger:.014,ease:'power2.out'},.04)
        .to(scope.querySelectorAll('.prism-finale-spark'),{opacity:0,y:-32,duration:.36,ease:'power1.in'},.48);
    });
  },[animate,iWon]);

  return <ArenaDialog title={title} wide>
    <div ref={root} className="prism-finale" data-outcome={iWon?'victory':g.me.eliminated?'knocked-out':'finished'}>
      <div className="prism-finale-hero">
        <div className="prism-finale-emblem" aria-hidden="true"><ArenaIcon name="trophy" size={38}/></div>
        {iWon&&animate&&<div className="prism-finale-sparks" aria-hidden="true">{Array.from({length:12},(_,i)=><i className="prism-finale-spark" key={i} style={{left:`${10+(i*37)%80}%`,top:`${12+(i*19)%55}%`,rotate:`${i*37}deg`}}/>)}</div>}
        <div className="prism-finale-winner">
          <span>{matchOver?'MATCH COMPLETE':`ROUND ${g.round} COMPLETE`}</span>
          {winner&&<strong title={winner.name}>{winner.name}{iWon&&' · You'}</strong>}
          {!iWon&&g.me.eliminated&&<small>You were knocked out</small>}
        </div>
        <div className="prism-finale-points">
          <strong>+{g.roundPoints}</strong>
          <span>{winner?'Winner’s round points':'Round points'}</span>
        </div>
      </div>
      {target>0&&winner&&<div className="prism-finale-progress">
        <div><span>Winner’s match score</span><b>{score} / {target} pts</b></div>
        <div role="meter" aria-label="Winner’s match score" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(score,target)} aria-valuetext={`${score} of ${target} points`} className="prism-finale-meter"><i style={{width:`${Math.min(100,score/target*100)}%`}}/></div>
      </div>}
      <div className="prism-finale-table-label"><span>ROUND STANDINGS</span><span>{target>0?'MATCH SCORE':'CARDS LEFT'}</span></div>
      <ul className="prism-finale-rows" aria-label="Round standings">
        {ranked.map(p=>{
          const won=p.id===g.winner;
          const stats=view.players.find(player=>player.id===p.id);
          const status=won?'Winner':p.eliminated?'Knocked out':`${p.count} card${p.count===1?'':'s'} left`;
          return <li key={p.id} className="prism-finale-row" data-winner={won?'true':'false'}>
            <PrismPortrait name={p.name} index={g.players.findIndex(player=>player.id===p.id)}/>
            <div className="prism-finale-name"><strong title={p.name}>{p.name}{p.id===g.me.id&&<small> YOU</small>}</strong><span>{target>0?status:won?'Winner':p.eliminated?'Knocked out':stats?`${stats.wins} room win${stats.wins===1?'':'s'}`:'Finished'}</span></div>
            <div className="prism-finale-stat">{target>0?<><b>{p.score}</b><small>pts</small></>:p.eliminated?<span>OUT</span>:<><b>{p.count}</b><small>cards</small></>}</div>
          </li>;
        })}
      </ul>
      <div className="prism-finale-actions">
        {view.me.isHost?<><button className="btn btn-primary w-full prism-finale-main" disabled={busy} aria-busy={pendingAction==='rematch'} onClick={()=>void act({type:'rematch'})}>{pendingAction==='rematch'?'Starting…':primaryLabel}<ArenaIcon name="right" size={17}/></button>
          <button className="btn btn-ghost w-full" disabled={busy} onClick={()=>void act({type:'backToLobby'})}>{pendingAction==='backToLobby'?'Returning…':'Back to lobby'}</button></>
        :<p className="prism-finale-wait" role="status">Waiting for the host to {matchOver?'start a new match':'start the next game'}…</p>}
        <button className="prism-finale-leave" disabled={busy} onClick={onLeave}>Leave room</button>
      </div>
    </div>
  </ArenaDialog>;
}
