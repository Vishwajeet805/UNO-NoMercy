'use client';
import type { CSSProperties } from 'react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { prismMotion } from '@/lib/prism-motion';
import { nextPlayableCard, planHand } from '@/lib/hand-layout';
import { arenaCursor, readArenaEvents } from '@/lib/arena-events';
import { UnoCard, COLOR_HEX } from './UnoCard';
import { ArenaIcon } from './ArenaScenery';
import { PRISM_ENERGY, PrismScenery, PrismDirection, PrismPortrait, PrismFlight, prismSeats } from './PrismArena';
import { PrismActionMotion } from './PrismActionMotion';
import { PrismCinematic, PrismDangerPulse } from './PrismCinematic';
import { cinematicCue, mercyRisk, mercyRisks, newMercyRisks, type CinematicCue } from '@/lib/prism-cinematic';
import { PrismRoundFinale } from './PrismRoundFinale';
import { Avatar, copyText } from './ui';
import { ArenaDialog, ArenaConfirm } from './ArenaDialog';
import { isMuted, setMuted, sfx } from '@/lib/sound';
import type { ActFn } from './RoomClient';
import type { RoomView } from '@/lib/api-types';
import { COLORS, Card, Color, GameEvent, PublicPlayer, isWild } from '@/lib/engine/types';

const COLOR_ORDER: Record<string, number> = { red: 0, yellow: 1, green: 2, blue: 3 };
const KIND_ORDER: Record<string, number> = { number: 0, skip: 1, reverse: 2, draw2: 3, draw4: 4, skipAll: 5, discardAll: 6, wildRev4: 7, wild6: 8, wild10: 9, roulette: 10 };
const sortHand = (h: Card[]) =>
  [...h].sort((a, b) => (a.color ? COLOR_ORDER[a.color] : 9) - (b.color ? COLOR_ORDER[b.color] : 9) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.value ?? 0) - (b.value ?? 0));

type Picker = null | { card: Card; mode: 'color' | 'target'; color?: Color };

type GameTableProps = { view: RoomView; act: ActFn; notify: (m: string) => void; pendingAction: string | null };
export function GameTable(props: GameTableProps) {
  // Same-number rematches must reset round-local timers, cards and overlays.
  return <ArenaRound key={props.view.gameId ?? props.view.game?.round} {...props}/>;
}
function ArenaRound({ view, act, notify, pendingAction }: GameTableProps) {
  const g = view.game!;
  const me = g.me;
  const isHost = view.me.isHost;
  const over = g.phase === 'over' || g.phase === 'matchOver';
  const currentPlayer = g.players.find((p) => p.isCurrent);
  const currentPlayerId = currentPlayer?.id;
  const myTurn = currentPlayerId === me.id;
  const actionBusy = pendingAction !== null;

  const [picker, setPicker] = useState<Picker>(null);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<null | 'leave' | 'lobby'>(null);
  const [muted, setMutedState] = useState(false);
  const [fs, setFs] = useState(false);
  const [canFs, setCanFs] = useState(false);
  const [toasts, setToasts] = useState<GameEvent[]>([]);
  const [flash, setFlash] = useState<null | { text: string; kind: string }>(null);
  const [shake, setShake] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [showGameIntro, setShowGameIntro] = useState(false);
  const previousGamePhase = useRef<string | null>(null);
  const previousGameRound = useRef(g.round);
  const lastTurnSeat = useRef({ round: g.round, id: currentPlayerId });
  const eventCursor = useRef(arenaCursor(g));
  const previousRisks=useRef(mercyRisks(g));
  const [cinematic,setCinematic]=useState<CinematicCue|null>(null);
  const [dangerPulse,setDangerPulse]=useState<string[]>([]);
  const resultBatch = over ? readArenaEvents(eventCursor.current, g) : null;
  const freshResult = !!resultBatch && !resultBatch.gap && !resultBatch.reset && resultBatch.fresh.some(e=>e.type==='win') && (previousGamePhase.current === 'play' || previousGamePhase.current === 'roulette') && previousGameRound.current === g.round;
  const newestEvent = g.events.at(-1)?.n ?? 0;
  const handKey = me.hand.map(c=>c.id).join(',');
  const prevTurnMine = useRef(false);
  const knownCards = useRef<Set<number> | null>(null);
  // Hand exchanges (7 / 0) replace many card IDs at once; they are not card draws.
  // The event effect sets this before the hand effect runs for the same server update.
  const skipNextHandAnimation = useRef(false);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [pendingCardId, setPendingCardId] = useState<number | null>(null);
  const [flightEvent, setFlightEvent] = useState<GameEvent | null>(null);
  const [actionEvent, setActionEvent] = useState<GameEvent | null>(null);
  const [pulse, setPulse] = useState('');
  const arenaRef = useRef<HTMLElement>(null);
  const handScroll = useRef<HTMLDivElement>(null);
  const lastLocated = useRef<number|null>(null);
  const [handEdges,setHandEdges] = useState({left:false,right:false});
  const flashTimer = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const toastTimer = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const shakeTimer = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const freshTimer = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>{clearTimeout(flashTimer.current);clearTimeout(toastTimer.current);clearTimeout(shakeTimer.current);clearTimeout(freshTimer.current);},[]);

  // Every row shares the same native horizontal scroll, with a readable
  // exposed edge even when all 18 cards cannot fit on a narrow screen.
  useEffect(()=>{
    const el=handScroll.current;
    if(!el)return;
    const sync=()=>{const left=el.scrollLeft>3,right=el.scrollLeft+el.clientWidth<el.scrollWidth-3;setHandEdges(old=>old.left===left&&old.right===right?old:{left,right});};
    sync();
    el.addEventListener('scroll',sync,{passive:true});
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(sync):undefined;
    observer?.observe(el);
    if(el.firstElementChild)observer?.observe(el.firstElementChild);
    return()=>{observer?.disconnect();el.removeEventListener('scroll',sync);};
  },[me.hand.length]);
  function scrollHand(direction:number) {
    const el=handScroll.current;
    if(el)el.scrollBy({left:direction*Math.max(116,el.clientWidth*.65),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }

  useEffect(() => {
    setMutedState(isMuted());
    setCanFs(!!document.fullscreenEnabled);
    const h = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);

  // Play a short decorative intro only when a new round actually starts.
  // Clients joining mid-game won't replay it; rematches and next rounds will.
  useEffect(() => {
    const previousPhase = previousGamePhase.current;
    const isFreshInitialStart = previousPhase === null && g.turn === 0 && g.events.some((event) => event.type === 'start');
    const isNewRound = previousGameRound.current !== g.round;
    const isRematch = previousPhase === 'over' || previousPhase === 'matchOver';
    if (g.phase === 'play' && (isFreshInitialStart || isNewRound || isRematch)) {
      setShowGameIntro(true);
      previousGamePhase.current = g.phase;
      previousGameRound.current = g.round;
    }
    previousGamePhase.current = g.phase;
    previousGameRound.current = g.round;
  }, [g.phase, g.round, g.turn, newestEvent]);

  useEffect(() => {
    if (!showGameIntro) return;
    const timer = setTimeout(() => setShowGameIntro(false), 1150);
    return () => clearTimeout(timer);
  }, [showGameIntro]);

  // ----- react to new server events: sounds, toasts, flashes -----
  useEffect(() => {
    const previous=eventCursor.current;
    const batch = readArenaEvents(previous, g);
    const risks=mercyRisks(g);
    const entering=newMercyRisks(previousRisks.current,risks);
    previousRisks.current=risks;
    eventCursor.current = batch.next;
    if (batch.reset) {
      clearTimeout(flashTimer.current);clearTimeout(toastTimer.current);clearTimeout(shakeTimer.current);clearTimeout(freshTimer.current);
      setFlightEvent(null);setActionEvent(null);setCinematic(null);setDangerPulse([]);setPulse('');setFlash(null);setToasts([]);setShake(false);setFresh(new Set());
      knownCards.current=null;
      setPicker(null);setMenu(false);setConfirm(null);
    }
    const handChanged=knownCards.current!==null&&(knownCards.current.size!==me.hand.length||me.hand.some(c=>!knownCards.current!.has(c.id)));
    if(batch.gap||document.hidden){skipNextHandAnimation.current=handChanged;setFlightEvent(null);setActionEvent(null);setCinematic(null);setDangerPulse([]);return;}
    const fresh = batch.fresh;
    if (!fresh.length) return;
    const cue=cinematicCue(previous,g);
    setCinematic(cue);
    setDangerPulse(over?[]:entering);
    if (fresh.some((e) => e.type === 'swap' || e.type === 'rotate')) {
      skipNextHandAnimation.current = handChanged;
    }
    let latestFlash: {text:string;kind:string}|null=null;
    const sounded=new Set<string>();
    for (const e of fresh.slice(-5)) {
      if(!sounded.has(e.type)) switch (e.type) {
        case 'play': sfx.play(); break;
        case 'draw': case 'caught': sfx.draw(); break;
        case 'penalty': sfx.penalty(); break;
        case 'uno': sfx.uno(); break;
        case 'swap': case 'rotate': case 'reverse': sfx.swap(); break;
        case 'eliminated': case 'left': sfx.out(); break;
        case 'win': sfx.win(); break;
      }
      sounded.add(e.type);
      if (e.type === 'swap' || e.type === 'rotate') latestFlash={ text: e.type === 'swap' ? 'Hands swapped' : 'Pass your hands', kind: e.type };
      if(e.type==='reverse')latestFlash={text:'Direction reversed',kind:'reverse'};
      if(e.type==='skip')latestFlash={text:'Turn skipped',kind:'skip'};
      if(e.type==='uno')latestFlash={text:'UNO!',kind:'uno'};
      if(e.type==='penalty'){
        latestFlash={text:e.text,kind:'caught'};
        if(!cue){setShake(true);clearTimeout(shakeTimer.current);shakeTimer.current=setTimeout(()=>setShake(false),400);}
      }
      if (e.type === 'eliminated') {
        latestFlash={text:e.text,kind:'out'};
        setShake(true);
        clearTimeout(shakeTimer.current);
        shakeTimer.current=setTimeout(()=>setShake(false),400);
      }
      if(e.type==='roulette')latestFlash={text:'Color roulette',kind:'roulette'};
      if(e.type==='caught')latestFlash={text:'UNO caught!',kind:'caught'};
    }
    const moved=batch.movement, action=batch.action;
    if(moved||action){
      setActionEvent(action??null);
      // Stack impact complements the played-card flight; exchanges and
      // penalty draws use their own face-down spatial feedback instead.
      setFlightEvent(action&&action.motion?.kind!=='stack'?null:moved??null);
      setPulse(cue?'':String(action?.n??moved!.n));
    }
    if(latestFlash){setFlash(latestFlash);clearTimeout(flashTimer.current);flashTimer.current=setTimeout(()=>setFlash(null),1500);}
    const keep=fresh.filter(e=>e.type!=='start'&&e.type!=='color');
    if(keep.length){setToasts(keep.slice(-2));clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToasts([]),3400);}
  }, [newestEvent, g.round, g.turn, g.phase]);

  // Highlight only a newly confirmed seat, not repeated polls, reconnect
  // history or an initial snapshot. The static turn label remains authoritative.
  useLayoutEffect(() => {
    const previous=lastTurnSeat.current;
    lastTurnSeat.current={round:g.round,id:currentPlayerId};
    const root=arenaRef.current;
    if(!root||over||!currentPlayerId||previous.round!==g.round||!previous.id||previous.id===currentPlayerId||document.hidden)return;
    const batch=readArenaEvents(eventCursor.current,g);
    if(batch.reset||batch.gap||!batch.fresh.length)return;
    const seat=Array.from(root.querySelectorAll<HTMLElement>('[data-prism-player]')).find(el=>el.dataset.prismPlayer===currentPlayerId);
    const portrait=seat?.querySelector('.prism-portrait');
    const dot=root.querySelector('.prism-turn-dot');
    return prismMotion(root,()=>{
      const targets=[portrait,dot].filter((el):el is Element=>!!el);
      gsap.fromTo(targets,{scale:1},{scale:1.13,duration:.16,yoyo:true,repeat:1,ease:'power2.inOut',clearProps:'transform'});
    });
  },[currentPlayerId,g.round,over]);

  // your-turn ping + haptics
  useEffect(() => {
    if (myTurn && !prevTurnMine.current && !over) {
      if(!document.hidden)sfx.turn();
      try { if(!document.hidden&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)navigator.vibrate?.(60); } catch {}
    }
    prevTurnMine.current = myTurn;
  }, [myTurn, over]);

  // animate newly-drawn cards
  useEffect(() => {
    const ids = new Set(me.hand.map((c) => c.id));
    if (skipNextHandAnimation.current) {
      // A 0/7 exchange can make an entire hand look "new". Update the baseline
      // without scheduling dozens of simultaneous deal animations.
      skipNextHandAnimation.current = false;
      knownCards.current = ids;
      clearTimeout(freshTimer.current);
      setFresh(new Set());
      return;
    }
    if (knownCards.current) {
      const added = new Set([...ids].filter((id) => !knownCards.current!.has(id)));
      if (added.size && added.size <= 12) {
        setFresh(added);
        clearTimeout(freshTimer.current);
        freshTimer.current=setTimeout(()=>setFresh(new Set()),550);
      }
    }
    knownCards.current = ids;
  }, [handKey]);

  useEffect(()=>{
    if(picker&&(!myTurn||over||!me.playable.includes(picker.card.id)))setPicker(null);
  },[myTurn,over,me.playable,picker]);
  const myIdx = g.players.findIndex((p) => p.id === me.id);
  const opponents = myIdx >= 0 ? [...g.players.slice(myIdx + 1), ...g.players.slice(0, myIdx)] : g.players;
  const hand = useMemo(() => sortHand(me.hand), [handKey]);
  const handPlan = useMemo(() => planHand(hand.length), [hand.length]);
  // Only the server-provided legal IDs are navigable. Keep the fan order,
  // including rear layers, and never send an action from the locator itself.
  const legalIds=hand.filter(c=>me.playable.includes(c.id)).map(c=>c.id);
  const canLocate=myTurn&&!over&&!me.eliminated&&g.phase==='play'&&!actionBusy&&!picker&&legalIds.length>0;
  useEffect(()=>{lastLocated.current=null;},[g.round,g.turn,currentPlayerId]);
  function locatePlayable(step:1|-1|'first'|'last', anchor=lastLocated.current) {
    const scroll=handScroll.current;
    if(!canLocate||!scroll)return;
    const id=nextPlayableCard(legalIds,anchor,step);
    if(id===null)return;
    const slot=scroll.querySelector<HTMLElement>(`[data-card-id="${id}"]`);
    const card=slot?.querySelector<HTMLElement>('.ucard.playable');
    if(!slot||!card)return;
    lastLocated.current=id;
    card.focus({preventScroll:true});
    // Center the hand's horizontal viewport; reveal vertically only when
    // a short screen actually clips the focused card.
    const rect=slot.getBoundingClientRect(),clip=scroll.getBoundingClientRect();
    if(rect.left<clip.left+8||rect.right>clip.right-8){
      scroll.scrollTo({left:scroll.scrollLeft+rect.left-clip.left-(clip.width-rect.width)/2,behavior:'instant'});
    }
    const visible=card.getBoundingClientRect();
    if(visible.top<0||visible.bottom>window.innerHeight)card.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }
  const previousHandLayout = useRef<{width:number;height:number;positions:Map<string,{x:number;y:number}>}|null>(null);
  // Keep DOM keys across layer boundaries (18/19 and 36/37). Animate only
  // surviving slots that actually moved; the existing deal effect handles new cards.
  useLayoutEffect(()=>{
    const scroll=handScroll.current, track=scroll?.firstElementChild as HTMLElement|undefined;
    if(!scroll||!track)return;
    const slots=Array.from(track.querySelectorAll<HTMLElement>('.prism-hand-slot'));
    const positions=new Map(slots.map(slot=>[slot.dataset.cardId!,{
      x:slot.offsetLeft,y:slot.offsetTop+slot.offsetHeight-track.clientHeight,
    }]));
    const previous=previousHandLayout.current;
    previousHandLayout.current={width:scroll.clientWidth,height:window.innerHeight,positions};
    if(!previous||previous.width!==scroll.clientWidth||previous.height!==window.innerHeight)return;
    const moves=slots.flatMap(slot=>{
      const old=previous.positions.get(slot.dataset.cardId!),next=positions.get(slot.dataset.cardId!)!;
      if(!old)return [];
      const x=old.x-next.x,y=old.y-next.y;
      return Math.abs(x)+Math.abs(y)>1?[{slot,x,y}]:[];
    });
    if(!moves.length)return;
    return prismMotion(track,()=>{
      for(const {slot,x,y} of moves)gsap.fromTo(slot,{x,y},{x:0,y:0,duration:.24,ease:'power2.out',clearProps:'transform'});
    });
  },[handKey]);
  useLayoutEffect(()=>{
    const root=arenaRef.current, overlay=root?.querySelector('.game-start-intro'), title=root?.querySelector('.game-start-title');
    if(!root||!overlay||!title||!showGameIntro)return;
    return prismMotion(root,()=>{
      gsap.timeline().fromTo(overlay,{opacity:0},{opacity:1,duration:.17,ease:'power2.out'})
        .fromTo(title,{scale:.72,opacity:0},{scale:1,opacity:1,duration:.38,ease:'back.out(1.45)'},'<')
        .to(overlay,{opacity:0,duration:.28,ease:'power2.in'},'+=.34');
    });
  },[showGameIntro]);
  useLayoutEffect(()=>{
    const root=arenaRef.current;
    if(!root||!fresh.size)return;
    const cards=root.querySelectorAll('.arena-hand .ucard.animate-dealIn');
    return prismMotion(root,()=>{
      gsap.fromTo(cards,{opacity:.22,y:-20,scale:.91},{opacity:1,y:0,scale:1,duration:.28,stagger:.025,ease:'power2.out',clearProps:'transform,opacity'});
    });
  },[fresh]);
  useLayoutEffect(()=>{
    const root=arenaRef.current, el=root?.querySelector('.prism-event-banner');
    if(!root||!el||!flash)return;
    return prismMotion(root,()=>{gsap.fromTo(el,{opacity:0,scale:.85},{opacity:1,scale:1,duration:.23,ease:'back.out(1.3)',clearProps:'transform,opacity'});});
  },[flash]);
  const currentName = currentPlayer?.name ?? '';
  const vulnerable = g.players.find((p) => p.id === g.unoVuln);

  function onCard(c: Card) {
    if (actionBusy || picker) return;
    if (!me.playable.includes(c.id)) {
      sfx.error();
      notify(!myTurn ? `It's ${currentName}'s turn` : g.pending > 0 ? `Stack a +${g.pendingMin} or bigger — or draw ${g.pending}` : 'That card doesn’t match');
      return;
    }
    if (isWild(c) && c.kind !== 'roulette') return setPicker({ card: c, mode: 'color' });
    if (g.settings.sevenZero && c.kind === 'number' && c.value === 7 && me.hand.length > 1) return setPicker({ card: c, mode: 'target' });
    void submitPlay(c, {});
  }
  async function submitPlay(card: Card, extra: { color?: Color; target?: string }) {
    if (actionBusy) return;
    // Give immediate visual acknowledgement while the authoritative action is in flight.
    setPendingCardId(card.id);
    try {
      await act({ type: 'play', cardId: card.id, ...extra });
    } finally {
      setPendingCardId(null);
    }
  }
  const play = (card: Card, extra: { color?: Color; target?: string }) => {
    setPicker(null);
    void submitPlay(card, extra);
  };
  const draw = () => {
    if (actionBusy) return;
    if (!me.canDraw) {
      sfx.error();
      notify(myTurn ? 'You have a playable card — play it!' : `It's ${currentName}'s turn`);
      return;
    }
    void act({ type: 'draw' });
  };

  const banner = (() => {
    if (over) return '';
    if (g.phase === 'roulette') return me.mustChooseRouletteColor ? 'Pick a colour — you’ll draw until it appears!' : `${currentName} is spinning the roulette…`;
    if (me.eliminated) return 'You’re out — spectating';
    if (!myTurn) return `${currentName}’s turn`;
    if (g.pending > 0) return `Stack a +${g.pendingMin} or bigger, or draw ${g.pending}`;
    return me.canDraw ? 'Your turn — nothing to play, draw!' : 'Your turn';
  })();

  const fullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    const request = document.documentElement.requestFullscreen;
    if (request) {
      void request.call(document.documentElement).catch(() => {
        notify('Fullscreen is blocked by this browser. Use the browser menu or fullscreen control.');
      });
    } else {
      notify('Fullscreen is not supported here. You can still play in responsive mode.');
    }
  };

  const topColor = COLOR_HEX[g.color];
  const energy = g.pending ? '#ff7188' : PRISM_ENERGY[g.color];
  const seatPositions = prismSeats(opponents.length);
  const nickname = view.players.find(p => p.id === me.id)?.nickname ?? 'You';
  const turnText=over?'Round finished':me.eliminated?'Spectating':myTurn?'Your turn':`${currentName || 'Opponent'}’s turn`;

  return (
    <main ref={arenaRef} className={`game-arena game-arena-prism ${shake ? 'prism-impact' : ''}`} data-turn={myTurn&&!over?'mine':'other'} style={{'--prism-energy':energy} as CSSProperties}>
      <PrismScenery color={g.color} pending={g.pending} pulse={pulse} impact={shake}/>
      <div className={`game-start-intro ${showGameIntro ? 'is-visible' : ''}`} aria-hidden="true">
        <span className="game-start-title">GAME ON</span>
        <span className="game-start-subtitle">ROUND {g.round}</span>
      </div>
      <header className="arena-hud">
        <div className="prism-brand"><div className="prism-brand-mark" aria-hidden="true"><i/><i/><i/></div><div><strong>NO <em>MERCY</em></strong><span>Round {g.round}{g.settings.scoreTarget>0?` · ${g.settings.scoreTarget} pts`:''}</span></div></div>
        <button className="arena-room-code" onClick={async () => notify((await copyText(`${location.origin}/room/${view.code}`)) ? 'Invite link copied!' : 'Copy failed')} aria-label="Copy invite link">
          <span className="prism-room-label">Room</span><b>{view.code}</b><ArenaIcon name="copy" size={16}/>
        </button>
        <div className="arena-hud-tools">
          <button className="arena-icon-button" onClick={() => setShowLog(v => !v)} aria-label="Game log" aria-expanded={showLog}><ArenaIcon name="log"/></button>
          <button className="arena-icon-button" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={!muted} onClick={() => {setMuted(!muted);setMutedState(!muted);sfx.click();}}><ArenaIcon name={muted?'muted':'volume'}/></button>
          {canFs&&<button className="arena-icon-button" aria-label={fs?'Exit fullscreen':'Fullscreen'} title={fs?'Exit fullscreen':'Play in fullscreen'} onClick={fullscreen}><ArenaIcon name={fs?'collapse':'expand'}/></button>}
          <button className="arena-icon-button" aria-label="Menu" onClick={()=>setMenu(true)}><ArenaIcon name="menu"/></button>
        </div>
      </header>

      <section className="prism-stage" aria-label="Game arena">
        <div className="prism-field">
          <PrismDirection direction={g.dir}/>
          {cinematic&&<PrismCinematic key={cinematic.n} cue={cinematic}/>}
          <section className="opponents-ring" aria-label="Opponents" data-count={opponents.length}>
            {opponents.map((p,i)=><div key={p.id} className={`opponent-seat prism-seat-${seatPositions[i]}`} data-prism-player={p.id}>
              <Opponent p={p} showScore={g.settings.scoreTarget>0} vulnerable={g.unoVuln===p.id} mercyLimit={g.settings.mercyLimit} portraitIndex={g.players.findIndex(player=>player.id===p.id)}/>
            </div>)}
          </section>

          <section className="game-center" aria-label="Draw and discard piles">
            <div className="prism-pile-row">
              <div className="prism-pile-group prism-stock-group">
                <button className={`arena-draw-stack ${me.canDraw?'can-draw':''}`} onClick={draw} disabled={actionBusy||!me.canDraw} aria-busy={actionBusy&&pendingAction==='draw'} aria-label={`Draw pile, ${g.drawCount} cards`}>
                  <div className="prism-deck-ground" aria-hidden="true"/>
                  <div className="arena-pile-tilt draw-tilt">
                    <span className="deck-edge" aria-hidden="true"/>
                    <UnoCard size="pile" className="deck-card deck-card-under"/>
                    <UnoCard size="pile" className="deck-card deck-card-middle"/>
                    <UnoCard size="pile" className="deck-card deck-card-top"/>
                  </div>
                  {me.canDraw&&<span className="prism-draw-cta">{actionBusy&&pendingAction==='draw'?'Drawing…':g.pending>0?`Draw ${g.pending}`:'Draw'}</span>}
                </button>
                <div className="prism-pile-caption"><b>DRAW PILE</b><span>{g.drawCount} left</span></div>
              </div>

              <div className="prism-pile-group prism-discard-group">
                <div className="arena-discard-stack" style={{'--discard-accent':topColor} as CSSProperties}>
                  <div className="prism-discard-ground" aria-hidden="true"/>
                  <div className="arena-pile-tilt discard-tilt">
                    <span className="prism-discard-edge" aria-hidden="true"/>
                    <UnoCard key={g.top.id} card={g.top} size="pile" className="prism-discard-card"/>
                  </div>
                  {g.pending>0&&<div className="arena-penalty" aria-label={`Penalty ${g.pending}`}>+{g.pending}<small>STACK</small></div>}
                </div>
                <div className="prism-pile-caption"><b>DISCARD</b><span className="prism-match-color"><i style={{background:topColor}}/>{g.color}</span></div>
              </div>
            </div>
            <div className="arena-direction-label"><ArenaIcon name="rotate" size={15}/>{g.dir===1?'Clockwise':'Counter-clockwise'}</div>
            {flash&&<div key={flash.text} className={`prism-event-banner event-${flash.kind}`} role="status">{flash.text}</div>}
          </section>
          {toasts.length>0&&<div className="prism-event-feed" aria-hidden="true">{toasts.map(t=><div key={t.n}>{t.text}</div>)}</div>}
        </div>

        {/* Foreground layer: status and cards share the same continuous environment. */}
        <section className="game-status arena-status" aria-label="Turn and game actions">
          <div className={`arena-turn-indicator ${myTurn&&!over?'your-turn':''} ${g.pending?'has-penalty':''}`} aria-live="polite">
            <span className="prism-turn-dot"><ArenaIcon name={g.pending>0?'warning':'bolt'} size={19}/></span>
            <div><b>{turnText}</b><span>{actionBusy?(pendingAction==='draw'?'Drawing card…':pendingAction==='play'?'Playing card…':'Processing move…'):banner===turnText||!banner?(myTurn&&!over?'Choose a matching card':''):banner}</span></div>
          </div>
          {myTurn&&!over&&!me.eliminated&&g.phase==='play'&&legalIds.length>0&&(hand.length>18||handEdges.left||handEdges.right)&&<button
            className="prism-action prism-locate" disabled={!canLocate} onClick={()=>locatePlayable(1)}
            aria-label="Find playable card" title="Find next playable card; use arrow keys to cycle"><ArenaIcon name="cards" size={17}/>Find playable <span>{legalIds.length}</span></button>}
          {!me.eliminated&&me.hand.length<=2&&!over&&<button disabled={actionBusy||g.players.some(p=>p.id===me.id&&p.unoCalled)} className={`prism-action ${me.hand.length===1?'prism-action-uno':'prism-action-secondary'}`} onClick={()=>act({type:'uno'})}>{g.players.some(p=>p.id===me.id&&p.unoCalled)?'UNO called':'UNO!'}</button>}
          {vulnerable&&vulnerable.id!==me.id&&!me.eliminated&&!over&&<button disabled={actionBusy} className="prism-action prism-action-catch" onClick={()=>act({type:'catch'})}>Catch {vulnerable.name}!</button>}
          {isHost&&!over&&!myTurn&&view.idleMs>20_000&&<button disabled={actionBusy} className="prism-action prism-action-secondary" onClick={()=>act({type:'forceMove'})}>{view.currentConnected?`Nudge ${currentName}`:`${currentName} is offline — skip`}</button>}
        </section>

        <section className="player-hand arena-hand" aria-label="Your hand">
          <div className={`prism-local-seat ${myTurn&&!over?'is-active':''}`} data-prism-player={me.id} data-mercy-risk={mercyRisk(me.hand.length,me.eliminated,g.settings.mercyLimit)}>
            <span className="prism-mercy-aura" aria-hidden="true"/>
            <PrismPortrait name={nickname} index={myIdx}/>
            <div className="prism-local-info"><b title={nickname}>{nickname} <small>YOU</small></b><span>{me.hand.length} card{me.hand.length===1?'':'s'} · {me.playable.length} playable</span>
            {me.hand.length>=g.settings.mercyLimit-5&&!me.eliminated&&<span className="arena-mercy"><ArenaIcon name="warning" size={14}/>{g.settings.mercyLimit-me.hand.length} from knockout</span>}</div>
          </div>
          <div className="arena-hand-scroll" ref={handScroll}
            onFocusCapture={e=>{
              const slot=(e.target as HTMLElement).closest<HTMLElement>('[data-card-id]');
              if(slot&&legalIds.includes(Number(slot.dataset.cardId)))lastLocated.current=Number(slot.dataset.cardId);
            }}
            onKeyDown={e=>{
              const slot=(e.target as HTMLElement).closest<HTMLElement>('[data-card-id]');
              if(!slot||!canLocate)return;
              const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='Home'?'first':e.key==='End'?'last':null;
              if(step===null)return;
              e.preventDefault();
              locatePlayable(step,Number(slot.dataset.cardId));
            }}>
            <div className="arena-hand-cards" data-fan="true" data-layers={handPlan.layers}
                 style={{'--fan-largest-gaps':handPlan.largestGaps,'--fan-extra-layers':handPlan.layers-1} as CSSProperties}>
              {hand.map((c,i)=>{
                const can=me.playable.includes(c.id);
                const slot=handPlan.slots[i];
                return <div key={c.id} className="prism-hand-slot" data-card-id={c.id} data-layer={slot.layer}
                  style={{'--fan-layer':slot.layer,'--fan-index':slot.indexInLayer,'--fan-gaps':slot.gaps,
                    '--fan-divisor':Math.max(1,slot.gaps),'--fan-angle':`${slot.angle}deg`,
                    '--fan-sink':`${slot.sink}px`,'--fan-z':slot.z} as CSSProperties}>
                  <UnoCard card={c} size="hand" playable={can&&!actionBusy&&!over} dim={myTurn&&!can&&!over} onClick={()=>onCard(c)}
                    className={`${fresh.has(c.id)?'animate-dealIn':''} ${pendingCardId===c.id?'pending-play':''}`}/>
                </div>;
              })}
              {hand.length===0&&<div className="arena-hand-empty">No cards</div>}
            </div>
          </div>
          <div className="prism-hand-controls">
            {(handEdges.left||handEdges.right)&&<>
              <button className="arena-icon-button" aria-label="Scroll hand left" disabled={!handEdges.left} onClick={()=>scrollHand(-1)}><ArenaIcon name="left"/></button>
              <button className="arena-icon-button" aria-label="Scroll hand right" disabled={!handEdges.right} onClick={()=>scrollHand(1)}><ArenaIcon name="right"/></button>
            </>}
          </div>
        </section>
      </section>
      <PrismDangerPulse ids={dangerPulse} root={arenaRef}/>
      {flightEvent&&<PrismFlight key={flightEvent.n} event={flightEvent} root={arenaRef}/>}
      {actionEvent&&<PrismActionMotion key={actionEvent.n} event={actionEvent} root={arenaRef}/>}

      {/* ---- popups ---- */}
      {!over && picker?.mode === 'color' && (
        <ArenaDialog title="Choose a colour" onClose={() => setPicker(null)}>
          <div className="mb-4 flex justify-center"><UnoCard card={picker.card} size="md" /></div>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="arena-color-choice" style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#222' : '#fff' }} onClick={() => play(picker.card, { color: c })}>{c}</button>
            ))}
          </div>
        </ArenaDialog>
      )}
      {!over && picker?.mode === 'target' && (
        <ArenaDialog title="Swap hands with…" onClose={() => setPicker(null)}>
          <p className="arena-dialog-copy">Your 7 lets you trade your remaining {me.hand.length - 1} cards with anyone.</p>
          <div className="space-y-2">
            {opponents.filter((p) => !p.eliminated).map((p) => (
              <button key={p.id} className="flex w-full items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5 text-left hover:bg-white/20" onClick={() => play(picker.card, { target: p.id })}>
                <Avatar id={p.id} name={p.name} size={36} />
                <span className="flex-1 font-bold">{p.name}</span>
                <span className="rounded-full bg-black/40 px-3 py-1 text-sm font-bold">{p.count} cards</span>
              </button>
            ))}
          </div>
        </ArenaDialog>
      )}
      {!over && me.mustChooseRouletteColor && (
        <ArenaDialog title="Color Roulette!">
          <p className="arena-dialog-copy">Name a colour. You’ll flip cards until it shows up — and keep them all.</p>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="arena-color-choice" style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#222' : '#fff' }} onClick={() => act({ type: 'roulette', color: c })}>{c}</button>
            ))}
          </div>
        </ArenaDialog>
      )}

      {!over && menu && (
        <ArenaDialog title="Menu" onClose={() => setMenu(false)}>
          <div className="space-y-2">
            <button className="btn btn-ghost w-full" onClick={async () => { setMenu(false); notify((await copyText(`${location.origin}/room/${view.code}`)) ? 'Invite link copied!' : 'Copy failed'); }}>Copy invite link</button>
            {canFs && <button className="btn btn-ghost w-full" onClick={() => { fullscreen(); setMenu(false); }}>{fs ? 'Exit fullscreen' : 'Fullscreen'}</button>}
            {isHost && <button className="btn btn-ghost w-full" onClick={() => { setMenu(false); setConfirm('lobby'); }}>Restart / back to lobby</button>}
            <button className="btn btn-primary w-full" onClick={() => { setMenu(false); setConfirm('leave'); }}>Leave game</button>
          </div>
        </ArenaDialog>
      )}
      {!over && confirm === 'lobby' && <ArenaConfirm title="Restart game?" text="This ends the current round for everyone and returns the room to the lobby." confirmLabel="Back to lobby" onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); void act({ type: 'backToLobby' }); }} />}

      {showLog && (
        <div className="arena-log-panel" role="complementary" aria-label="Game events">
          <div className="arena-log-heading"><b>Game log</b><button className="arena-icon-button" aria-label="Close game log" onClick={()=>setShowLog(false)}><ArenaIcon name="close"/></button></div>
          {[...g.events].reverse().map((e) => <p key={e.n} className="border-b border-white/5 py-1 text-white/80">{e.text}</p>)}
        </div>
      )}

      {over && <PrismRoundFinale view={view} act={act} pendingAction={pendingAction} celebrate={freshResult} onLeave={() => setConfirm('leave')} />}
      {confirm === 'leave' && <ArenaConfirm key={over?'leave-final':'leave-play'} title="Leave the game?" text={over?"You’ll leave this room and return to the home screen.":"You’ll be knocked out of this round and can’t rejoin it."} confirmLabel="Leave" onCancel={() => setConfirm(null)} onConfirm={() => act({ type: 'leave' })} />}

    </main>
  );
}

const Opponent=memo(function Opponent({p,showScore,vulnerable,portraitIndex,mercyLimit}:{p:PublicPlayer;showScore:boolean;vulnerable:boolean;portraitIndex:number;mercyLimit:number}) {
  const backs=Math.min(p.count,5);
  const risk=mercyRisk(p.count,p.eliminated,mercyLimit);
  return <div className={`opponent-player prism-opponent ${p.isCurrent?'seat-active':''} ${p.eliminated?'seat-out':''}`}>
    <div className="prism-opponent-label" data-mercy-risk={risk}>
      <span className="prism-mercy-aura" aria-hidden="true"/>
      <PrismPortrait name={p.name} index={portraitIndex}/>
      <div className="prism-opponent-info">
        <strong title={p.name}>{p.name}</strong>
        <span className="prism-player-state">{p.eliminated?'OUT':p.isCurrent?'PLAYING':'WAITING'}</span>
        {showScore&&<span className="prism-score">{p.score} pts</span>}
      </div>
      <div className="prism-opponent-count" title={risk?`${p.count} cards · ${mercyLimit-p.count} from knockout`:undefined}><b>{p.count}</b><small>{risk?<><span aria-hidden="true">{mercyLimit-p.count} to out</span><span className="sr-only">cards, {mercyLimit-p.count} from knockout</span></>: "cards"}</small></div>
    </div>
    <div className="prism-opponent-cards" aria-hidden="true">
      {!p.eliminated&&Array.from({length:backs},(_,i)=><UnoCard key={i} size="xs" className="prism-opponent-card" style={{'--mini-angle':`${(i-(backs-1)/2)*8}deg`,'--mini-drop':`${Math.abs(i-(backs-1)/2)*1.9}px`,zIndex:i} as CSSProperties}/>)}
    </div>
    {p.count===1&&!p.eliminated&&<span className={`prism-uno-mark ${vulnerable&&!p.unoCalled?'uno-vulnerable':''}`}>UNO!</span>}
  </div>;
},(prev,next)=>prev.mercyLimit===next.mercyLimit&&prev.showScore===next.showScore&&prev.vulnerable===next.vulnerable&&prev.portraitIndex===next.portraitIndex&&prev.p.id===next.p.id&&prev.p.name===next.p.name&&prev.p.count===next.p.count&&prev.p.eliminated===next.p.eliminated&&prev.p.isCurrent===next.p.isCurrent&&prev.p.unoCalled===next.p.unoCalled&&prev.p.score===next.p.score);
