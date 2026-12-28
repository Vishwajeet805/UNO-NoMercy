'use client';
import type { CSSProperties } from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { UnoCard, COLOR_HEX } from './UnoCard';
import { ArenaScenery, ArenaIcon } from './ArenaScenery';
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

export function GameTable({ view, act, notify, pendingAction }: { view: RoomView; act: ActFn; notify: (m: string) => void; pendingAction: string | null }) {
  const g = view.game!;
  const me = g.me;
  const isHost = view.me.isHost;
  const over = g.phase === 'over' || g.phase === 'matchOver';
  const myTurn = g.players.find((p) => p.isCurrent)?.id === me.id;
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
  const [showFullscreenPrompt, setShowFullscreenPrompt] = useState(false);
  const previousGamePhase = useRef<string | null>(null);
  const previousGameRound = useRef(g.round);
  const lastEvent = useRef<number>(g.events.length ? g.events[g.events.length - 1].n : 0);
  const prevTurnMine = useRef(false);
  const knownCards = useRef<Set<number> | null>(null);
  // Hand exchanges (7 / 0) replace many card IDs at once; they are not card draws.
  // The event effect sets this before the hand effect runs for the same server update.
  const skipNextHandAnimation = useRef(false);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [pendingCardId, setPendingCardId] = useState<number | null>(null);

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
      if (isFreshInitialStart && document.fullscreenEnabled && !document.fullscreenElement) setShowFullscreenPrompt(true);
      previousGamePhase.current = g.phase;
      previousGameRound.current = g.round;
    }
    previousGamePhase.current = g.phase;
    previousGameRound.current = g.round;
  }, [g.phase, g.round, g.turn, g.events]);

  useEffect(() => {
    if (!showGameIntro) return;
    const timer = setTimeout(() => setShowGameIntro(false), 1150);
    return () => clearTimeout(timer);
  }, [showGameIntro]);

  // ----- react to new server events: sounds, toasts, flashes -----
  useEffect(() => {
    const fresh = g.events.filter((e) => e.n > lastEvent.current);
    if (!fresh.length) return;
    lastEvent.current = fresh[fresh.length - 1].n;
    if (fresh.some((e) => e.type === 'swap' || e.type === 'rotate')) {
      skipNextHandAnimation.current = true;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const e of fresh) {
      switch (e.type) {
        case 'play': sfx.play(); break;
        case 'draw': case 'caught': sfx.draw(); break;
        case 'penalty': sfx.penalty(); break;
        case 'uno': sfx.uno(); break;
        case 'swap': case 'rotate': case 'reverse': sfx.swap(); break;
        case 'eliminated': case 'left': sfx.out(); break;
        case 'win': sfx.win(); break;
      }
      if (e.type === 'swap' || e.type === 'rotate') setFlash({ text: e.type === 'swap' ? 'HANDS SWAPPED!' : 'PASS YOUR HANDS!', kind: e.type });
      if (e.type === 'eliminated') {
        setFlash({ text: e.text, kind: 'out' });
        setShake(true);
        timers.push(setTimeout(() => setShake(false), 600));
      }
      if (e.type === 'roulette') setFlash({ text: 'COLOR ROULETTE!', kind: 'roulette' });
      if (e.type === 'caught') setFlash({ text: e.text, kind: 'caught' });
    }
    const keep = fresh.filter((e) => e.type !== 'start' && e.type !== 'color');
    if (keep.length) {
      setToasts((t) => [...t, ...keep].slice(-4));
      timers.push(setTimeout(() => setToasts((t) => t.filter((x) => !keep.includes(x))), 4200));
    }
    timers.push(setTimeout(() => setFlash(null), 1500));
    return () => void 0;
  }, [g.events]);

  // your-turn ping + haptics
  useEffect(() => {
    if (myTurn && !prevTurnMine.current && !over) {
      sfx.turn();
      try { navigator.vibrate?.(60); } catch {}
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
      setFresh(new Set());
      return;
    }
    if (knownCards.current) {
      const added = new Set([...ids].filter((id) => !knownCards.current!.has(id)));
      if (added.size && added.size <= 12) {
        setFresh(added);
        const t = setTimeout(() => setFresh(new Set()), 700);
        knownCards.current = ids;
        return () => clearTimeout(t);
      }
    }
    knownCards.current = ids;
  }, [me.hand]);

  const myIdx = g.players.findIndex((p) => p.id === me.id);
  const opponents = myIdx >= 0 ? [...g.players.slice(myIdx + 1), ...g.players.slice(0, myIdx)] : g.players;
  const hand = useMemo(() => sortHand(me.hand), [me.hand]);
  const currentName = g.players.find((p) => p.isCurrent)?.name ?? '';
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
      void request.call(document.documentElement).then(() => setShowFullscreenPrompt(false)).catch(() => {
        notify('Fullscreen is blocked by this browser. Use the browser menu or fullscreen control.');
        setShowFullscreenPrompt(false);
      });
    } else {
      notify('Fullscreen is not supported here. You can still play in responsive mode.');
      setShowFullscreenPrompt(false);
    }
  };

  const topColor = COLOR_HEX[g.color];
  const seatPositions = opponents.length === 1 ? ['seat-top-center']
    : opponents.length === 2 ? ['seat-top-left', 'seat-top-right']
    : opponents.length === 3 ? ['seat-top-left', 'seat-top-center', 'seat-top-right']
    : opponents.length === 4 ? ['seat-top-left', 'seat-top-right', 'seat-left', 'seat-right']
    : ['seat-top-left', 'seat-top-center', 'seat-top-right', 'seat-left', 'seat-right'];
  const nickname = view.players.find(p => p.id === me.id)?.nickname ?? 'You';

  return (
    <main className={`game-arena game-arena-3d relative flex flex-col ${shake ? 'animate-shake' : ''}`}>
      {showFullscreenPrompt && !fs && (
        <div className="arena-fullscreen-hint" role="status">
          <ArenaIcon name="expand" size={17}/><span>Fullscreen available</span><button className="arena-text-button" onClick={fullscreen}>Enter fullscreen</button><button className="arena-icon-button" aria-label="Continue without fullscreen" onClick={()=>setShowFullscreenPrompt(false)}><ArenaIcon name="close" size={16}/></button>
        </div>
      )}
      <div className={`game-start-intro ${showGameIntro ? 'is-visible' : ''}`} aria-hidden="true">
        <span className="game-start-burst">✦</span>
        <span className="game-start-title">GAME ON!</span>
        <span className="game-start-subtitle">NO MERCY · LET'S PLAY</span>
      </div>
      <header className="arena-hud">
        <div className="arena-hud-room">
          <span className="arena-hud-label">ROOM</span>
          <button className="arena-room-code" onClick={async () => notify((await copyText(`${location.origin}/room/${view.code}`)) ? 'Invite link copied!' : 'Copy failed')} aria-label="Copy invite link">
            {view.code}<ArenaIcon name="copy" size={16}/>
          </button>
        </div>
        <div className="arena-hud-title"><strong>NO MERCY</strong><span>Round {g.round}{g.settings.scoreTarget > 0 ? ` · to ${g.settings.scoreTarget} pts` : ''}</span></div>
        <div className="arena-hud-tools">
          <button className="arena-icon-button" onClick={() => setShowLog(v => !v)} aria-label="Game log" aria-expanded={showLog}><ArenaIcon name="log"/></button>
          <button className="arena-icon-button" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={!muted} onClick={() => { setMuted(!muted);setMutedState(!muted);sfx.click(); }}><ArenaIcon name={muted ? 'muted' : 'volume'}/></button>
          {canFs && <button className="arena-icon-button arena-fullscreen-button" aria-label={fs?'Exit fullscreen':'Fullscreen'} onClick={fullscreen}><ArenaIcon name={fs?'collapse':'expand'}/></button>}
          <button className="arena-icon-button" aria-label="Menu" onClick={() => setMenu(true)}><ArenaIcon name="menu"/></button>
        </div>
      </header>

      <section className="arena-stage3d" aria-label="Game table">
        <ArenaScenery direction={g.dir} celebrating={showGameIntro}/>
        <section className="opponents-ring" aria-label="Opponents" data-count={opponents.length}>
          {opponents.map((p,i)=><div key={p.id} className={`opponent-seat ${seatPositions[i] ?? 'seat-top-center'}`}><Opponent p={p} showScore={g.settings.scoreTarget > 0} vulnerable={g.unoVuln===p.id}/></div>)}
        </section>
        <section className="game-center">
          <div className="arena-pile-row">
            <div className="arena-pile-group">
              <span className="arena-pile-label">DRAW PILE</span>
              <button className={`arena-draw-stack ${me.canDraw?'can-draw':''}`} onClick={draw} disabled={actionBusy||!me.canDraw} aria-busy={actionBusy&&pendingAction==='draw'} aria-label={`Draw pile, ${g.drawCount} cards`}>
                <div className="arena-pile-tilt draw-tilt">
                  <span className="deck-edge" aria-hidden="true"/>
                  <UnoCard size="pile" className="deck-card deck-card-under"/>
                  <UnoCard size="pile" className="deck-card deck-card-middle"/>
                  <UnoCard size="pile" className="deck-card deck-card-top"/>
                </div>
                {me.canDraw&&<span className="arena-draw-tag">{actionBusy&&pendingAction==='draw'?'DRAWING…':g.pending>0?`DRAW ${g.pending}`:'DRAW'}</span>}
              </button>
              <span className="arena-pile-meta">{g.drawCount} left</span>
            </div>
            <div className="arena-pile-group">
              <span className="arena-pile-label">DISCARD PILE</span>
              <div className="arena-discard-stack" style={{'--discard-accent':topColor} as CSSProperties}>
                <div className="arena-discard-halo" aria-hidden="true"/>
                <div className="arena-pile-tilt discard-tilt"><UnoCard key={g.top.id} card={g.top} size="pile" className="relative animate-popIn"/></div>
                {g.pending>0&&<div className="arena-penalty" aria-label={`Penalty ${g.pending}`}>+{g.pending}</div>}
              </div>
              <div className="arena-pile-meta"><span className="arena-color-swatch" style={{background:topColor}}/>{g.color}</div>
            </div>
          </div>
          <div className="arena-direction-label"><ArenaIcon name="rotate" size={14}/>{g.dir===1?'Clockwise':'Counter-clockwise'}</div>
        </section>

        {/* flash banner */}
        {flash && (
          <div key={flash.text} className={`pointer-events-none absolute inset-x-0 top-1/4 z-30 mx-auto w-fit max-w-[92vw] animate-popIn rounded-2xl px-6 py-3 text-center text-xl font-black shadow-2xl sm:text-3xl ${flash.kind === 'out' ? 'bg-red-700' : flash.kind === 'caught' ? 'bg-orange-600' : 'bg-indigo-600'}`}>
            {flash.text}
          </div>
        )}

        {/* toasts */}
        <div className="pointer-events-none absolute left-1/2 top-1 z-20 flex w-[88vw] max-w-sm -translate-x-1/2 flex-col items-center gap-1 max-sm:[&>div:not(:nth-last-child(-n+2))]:hidden sm:bottom-1 sm:left-5 sm:top-auto sm:w-auto sm:translate-x-0 sm:items-start">
          {toasts.map((t) => (
            <div key={t.n} className="animate-slideUp rounded-xl bg-black/65 px-3 py-1.5 text-xs text-white/90 sm:text-sm">{t.text}</div>
          ))}
        </div>
      </section>

      {/* status + actions */}
      <section className="game-status arena-status">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-2">
          <div className={`arena-turn-indicator ${myTurn&&!over?'your-turn':''}`} aria-live="polite"><ArenaIcon name={g.pending>0?'warning':'bolt'} size={16}/>{actionBusy ? (pendingAction === 'draw' ? 'Drawing card…' : pendingAction === 'play' ? 'Playing card…' : 'Processing move…') : banner}</div>
          {!me.eliminated && me.hand.length <= 2 && !over && (
            <button className={`btn !px-5 !py-2 ${me.hand.length === 1 ? 'btn-yellow animate-glow' : 'btn-ghost'}`} onClick={() => act({ type: 'uno' })}>UNO!</button>
          )}
          {vulnerable && vulnerable.id !== me.id && !me.eliminated && !over && (
            <button className="btn btn-primary animate-glow !px-5 !py-2" onClick={() => act({ type: 'catch' })}>Catch {vulnerable.name}!</button>
          )}
          {isHost && !over && !myTurn && view.idleMs > 20_000 && (
            <button className="btn btn-ghost !px-4 !py-2 text-sm" onClick={() => act({ type: 'forceMove' })}>
              {view.currentConnected ? `Nudge ${currentName}` : `${currentName} is offline — skip`}
            </button>
          )}
        </div>
      </section>

      <section className="player-hand arena-hand" aria-label="Your hand">
        <div className="arena-hand-head">
          <div className="arena-hand-player"><Avatar id={me.id} name={nickname} size={35}/><div><b>{nickname} <small>YOU</small></b><span>{me.hand.length} card{me.hand.length===1?'':'s'} · {me.playable.length} playable</span></div></div>
          {me.hand.length>=g.settings.mercyLimit-5&&!me.eliminated&&<span className="arena-mercy"><ArenaIcon name="warning" size={16}/>{g.settings.mercyLimit-me.hand.length} from knockout</span>}
          <span className="arena-hand-hint">{over?'Round finished':me.eliminated?'Spectating':myTurn?'Choose a playable card':'Waiting for your turn'}</span>
        </div>
        <div className="arena-hand-scroll">
          <div className="arena-hand-cards" data-fan={hand.length<=8?'true':'false'}>
            {hand.map((c,i)=>{
              const can=me.playable.includes(c.id);
              const angle=hand.length<=8?(i-(hand.length-1)/2)*3:0;
              return <UnoCard key={c.id} card={c} size="hand" playable={can&&!actionBusy&&!over} dim={myTurn&&!can&&!over} onClick={()=>onCard(c)}
                className={`${fresh.has(c.id)?'animate-dealIn':''} ${pendingCardId===c.id?'pending-play':''}`}
                style={{'--fan-angle':`${angle}deg`,'--fan-sink':`${Math.abs(angle)*.5}px`,zIndex:i} as CSSProperties}/>;
            })}
            {hand.length===0&&<div className="arena-hand-empty">No cards</div>}
          </div>
        </div>
      </section>

      {/* ---- popups ---- */}
      {picker?.mode === 'color' && (
        <ArenaDialog title="Choose a colour" onClose={() => setPicker(null)}>
          <div className="mb-4 flex justify-center"><UnoCard card={picker.card} size="md" /></div>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="arena-color-choice" style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#222' : '#fff' }} onClick={() => play(picker.card, { color: c })}>{c}</button>
            ))}
          </div>
        </ArenaDialog>
      )}
      {picker?.mode === 'target' && (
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
      {me.mustChooseRouletteColor && (
        <ArenaDialog title="Color Roulette!">
          <p className="arena-dialog-copy">Name a colour. You’ll flip cards until it shows up — and keep them all.</p>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="arena-color-choice" style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#222' : '#fff' }} onClick={() => act({ type: 'roulette', color: c })}>{c}</button>
            ))}
          </div>
        </ArenaDialog>
      )}

      {menu && (
        <ArenaDialog title="Menu" onClose={() => setMenu(false)}>
          <div className="space-y-2">
            <button className="btn btn-ghost w-full" onClick={async () => { setMenu(false); notify((await copyText(`${location.origin}/room/${view.code}`)) ? 'Invite link copied!' : 'Copy failed'); }}>Copy invite link</button>
            {canFs && <button className="btn btn-ghost w-full" onClick={() => { fullscreen(); setMenu(false); }}>{fs ? 'Exit fullscreen' : 'Fullscreen'}</button>}
            {isHost && <button className="btn btn-ghost w-full" onClick={() => { setMenu(false); setConfirm('lobby'); }}>Restart / back to lobby</button>}
            <button className="btn btn-primary w-full" onClick={() => { setMenu(false); setConfirm('leave'); }}>Leave game</button>
          </div>
        </ArenaDialog>
      )}
      {confirm === 'leave' && <ArenaConfirm title="Leave the game?" text="You’ll be knocked out of this round and can’t rejoin it." confirmLabel="Leave" onCancel={() => setConfirm(null)} onConfirm={() => act({ type: 'leave' })} />}
      {confirm === 'lobby' && <ArenaConfirm title="Restart game?" text="This ends the current round for everyone and returns the room to the lobby." confirmLabel="Back to lobby" onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); void act({ type: 'backToLobby' }); }} />}

      {showLog && (
        <div className="arena-log-panel" role="complementary" aria-label="Game events">
          <div className="arena-log-heading"><b>Game log</b><button className="arena-icon-button" aria-label="Close game log" onClick={()=>setShowLog(false)}><ArenaIcon name="close"/></button></div>
          {[...g.events].reverse().map((e) => <p key={e.n} className="border-b border-white/5 py-1 text-white/80">{e.text}</p>)}
        </div>
      )}

      {over && <GameOver view={view} act={act} onLeave={() => setConfirm('leave')} />}
    </main>
  );
}

const Opponent = memo(function Opponent({ p, showScore, vulnerable }: { p: PublicPlayer; showScore: boolean; vulnerable: boolean }) {
  const backs = Math.min(p.count, 5);
  return (
    <div className={`opponent-player arena-seat-plate ${p.isCurrent?'seat-active':''} ${p.eliminated?'seat-out':''}`}>
      <div className="arena-seat-top">
        <div className={`opponent-portrait ${p.isCurrent?'is-active':''}`}><Avatar id={p.id} name={p.name} size={43}/></div>
        <div className="arena-seat-info"><strong title={p.name}>{p.name}</strong><span>{p.eliminated?'OUT':p.isCurrent?'PLAYING':'WAITING'}</span></div>
      </div>
      <div className="arena-seat-cards" aria-hidden="true">
        {!p.eliminated&&Array.from({length:backs},(_,i)=><UnoCard key={i} size="xs" style={{marginLeft:i===0?0:'-12px',transform:`rotate(${(i-(backs-1)/2)*7}deg)`,zIndex:i}}/>)}
      </div>
      <div className="arena-seat-bottom">
        <span className={`arena-count ${p.count>=20?'danger-count':''}`}>{p.eliminated?'OUT':`${p.count} cards`}</span>
        {p.count===1&&!p.eliminated&&<span className={`arena-uno-mark ${vulnerable&&!p.unoCalled?'uno-vulnerable':''}`}>UNO!</span>}
        {showScore&&<span className="arena-score">{p.score}pt</span>}
      </div>
    </div>
  );
}, (prev, next) =>
  prev.showScore === next.showScore &&
  prev.vulnerable === next.vulnerable &&
  prev.p.id === next.p.id &&
  prev.p.name === next.p.name &&
  prev.p.count === next.p.count &&
  prev.p.eliminated === next.p.eliminated &&
  prev.p.isCurrent === next.p.isCurrent &&
  prev.p.unoCalled === next.p.unoCalled &&
  prev.p.score === next.p.score
);

function GameOver({ view, act, onLeave }: { view: RoomView; act: ActFn; onLeave: () => void }) {
  const g = view.game!;
  const winner = g.players.find((p) => p.id === g.winner);
  const iWon = winner?.id === g.me.id;
  const matchOver = g.phase === 'matchOver';
  const isHost = view.me.isHost;
  const confetti = useMemo(
    () => Array.from({ length: 18 }, (_, i) => ({ i, left: (i * 53) % 100, delay: (i % 12) * 0.28, color: ['#e0302b', '#f2c20c', '#1f9d55', '#1f6fd1', '#fff'][i % 5], size: 6 + (i % 4) * 3 })),
    [],
  );
  const ranked = [...g.players].sort((a, b) => Number(b.id === g.winner) - Number(a.id === g.winner) || Number(a.eliminated) - Number(b.eliminated) || b.score - a.score || a.count - b.count);
  const stat = (id: string) => view.players.find((p) => p.id === id);
  useEffect(() => { if (iWon) sfx.win(); }, [iWon]);

  return (
    <ArenaDialog title={iWon ? "You win!" : `${winner?.name ?? "?"} wins!`} wide>
      {iWon && confetti.map((c) => <span key={c.i} className="pointer-events-none absolute top-0 animate-confetti rounded-sm" style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, background: c.color, width: c.size, height: c.size * 1.6 }} />)}
      <div className="relative text-center">
        <div className="arena-result-icon"><ArenaIcon name="trophy" size={42}/></div>
        <p className="mt-1 text-white/60">{matchOver ? `Match over — ${winner?.name} reached ${g.settings.scoreTarget} points!` : `+${g.roundPoints} points this round`}</p>
        <ul className="mt-4 space-y-1.5 text-left">
          {ranked.map((p, i) => (
            <li key={p.id} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${p.id === g.winner ? 'bg-uno-yellow/20 ring-1 ring-uno-yellow' : 'bg-white/5'}`}>
              <span className="w-5 text-center font-black text-white/50">{i + 1}</span>
              <Avatar id={p.id} name={p.name} size={30} />
              <span className="flex-1 truncate font-bold">{p.name}</span>
              <span className="text-xs text-white/60">{p.eliminated ? 'Knocked out' : p.id === g.winner ? '0 cards' : `${p.count} cards`}</span>
              {g.settings.scoreTarget > 0 && <b className="w-14 text-right">{p.score}</b>}
              <span className="hidden text-[10px] text-white/40 sm:inline">{stat(p.id)?.wins ?? 0}W</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 space-y-2">
          {isHost ? (
            <>
              <button className="btn btn-primary w-full text-lg" onClick={() => act({ type: 'rematch' })}>{g.phase === 'over' && g.settings.scoreTarget > 0 ? `Next round (${g.round + 1})` : 'Play again'}</button>
              <button className="btn btn-ghost w-full" onClick={() => act({ type: 'backToLobby' })}>Back to lobby</button>
            </>
          ) : (
            <p className="rounded-xl bg-white/5 py-3 text-sm text-white/60">Waiting for the host to start the next game…</p>
          )}
          <button className="btn btn-ghost w-full !py-2 text-sm text-white/60" onClick={onLeave}>Leave room</button>
        </div>
      </div>
    </ArenaDialog>
  );
}
