'use client';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { UnoCard, COLOR_HEX } from './UnoCard';
import { Icon } from './Icon';
import { Logo } from './Logo';
import { DirectionRing } from './DirectionRing';
import { Avatar, Confirm, Modal, copyText } from './ui';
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
  const nickname = view.players.find(p => p.id === me.id)?.nickname ?? 'You';

  return (
    <main className="game-arena" id="main-content">
      <header className="game-header">
        <Logo size="sm"/>
        <button className="room-chip" onClick={async () => notify((await copyText(`${location.origin}/room/${view.code}`)) ? 'Invite link copied!' : 'Copy failed')} aria-label="Copy invite link"><span>ROOM</span><b>{view.code}</b><Icon name="copy" size={16}/></button>
        <div className="game-controls">
          {g.settings.scoreTarget > 0 && <span className="round-label">Round {g.round} / {g.settings.scoreTarget} pts</span>}
          <button className="icon-btn" onClick={() => setShowLog(v=>!v)} aria-label="Game log" aria-expanded={showLog}><Icon name="log"/></button>
          <button className="icon-btn" aria-label={muted?'Unmute':'Mute'} aria-pressed={!muted} onClick={()=>{setMuted(!muted);setMutedState(!muted);sfx.click()}}><Icon name={muted?'muted':'volume'}/></button>
          {canFs && <button className="icon-btn fullscreen-control" aria-label={fs?'Exit fullscreen':'Fullscreen'} onClick={fullscreen}><Icon name={fs?'collapse':'expand'}/></button>}
          <button className="icon-btn" aria-label="Menu" onClick={()=>setMenu(true)}><Icon name="menu"/></button>
        </div>
      </header>
      {showFullscreenPrompt && canFs && !fs && !over && <div className="fullscreen-hint"><span><Icon name="expand" size={16}/> Play in fullscreen</span><button className="text-action" onClick={fullscreen}>Enter fullscreen</button><button className="icon-btn" aria-label="Continue without fullscreen" onClick={()=>setShowFullscreenPrompt(false)}><Icon name="close" size={16}/></button></div>}
      <section className={`arena-stage ${shake?'arena-shake':''}`} aria-label="Game table">
        <div className="arena-table-surface" aria-hidden="true"/>
        <section className="opponents-ring" data-count={opponents.length} aria-label="Opponents">
          {opponents.map(p=><div key={p.id} className="opponent-seat"><Opponent p={p} showScore={g.settings.scoreTarget>0} vulnerable={g.unoVuln===p.id}/></div>)}
        </section>
        <div className="game-center">
          <DirectionRing direction={g.dir} celebrating={showGameIntro}/>
          <div className="table-piles">
            <div className="pile-group">
              <span className="pile-label">DRAW PILE</span>
              <button className={`draw-pile ${me.canDraw?'can-draw':''}`} onClick={draw} disabled={actionBusy||!me.canDraw} aria-busy={actionBusy&&pendingAction==='draw'} aria-label={`Draw pile, ${g.drawCount} cards`}>
                <UnoCard size="pile" className="pile-back-layer"/><UnoCard size="pile" className="pile-back-layer second"/><UnoCard size="pile"/>
                {me.canDraw&&<span className="draw-badge">{pendingAction==='draw'?'DRAWING…':g.pending>0?`DRAW ${g.pending}`:'DRAW'}</span>}
              </button>
              <span className="pile-meta">{g.drawCount} left</span>
            </div>
            <div className="pile-group">
              <span className="pile-label">DISCARD PILE</span>
              <div className="discard-pile" style={{'--active-color':topColor} as React.CSSProperties}>
                <UnoCard key={g.top.id} card={g.top} size="pile"/>
                {g.pending>0&&<span className="penalty-badge" aria-label={`Penalty ${g.pending}`}>+{g.pending}</span>}
              </div>
              <span className="pile-meta"><span className="color-swatch" style={{background:topColor}}/>{g.color}</span>
            </div>
          </div>
          <div className="direction-label"><Icon name="rotate" size={15}/>{g.dir===1?'Clockwise':'Counter-clockwise'}</div>
        </div>
        {showGameIntro && <div className="game-start-intro" aria-hidden="true">GAME ON!</div>}
        {flash && <div className="arena-flash" role="status"><Icon name={flash.kind==='swap'?'swap':flash.kind==='rotate'?'rotate':'warning'}/>{flash.text}</div>}
        <div className="arena-events" aria-hidden="true">{toasts.slice(-2).map(t=><div key={t.n}>{t.text}</div>)}</div>
      </section>
      <section className="game-status">
        <div className={`turn-banner ${myTurn&&!over?'is-my-turn':''}`} aria-live="polite"><Icon name={g.pending>0?'warning':myTurn?'bolt':'target'} size={18}/><span>{actionBusy?(pendingAction==='draw'?'Drawing card…':pendingAction==='play'?'Playing card…':'Processing move…'):banner||'Round complete'}</span></div>
        {!me.eliminated&&me.hand.length<=2&&!over&&<button className={`btn ${me.hand.length===1?'btn-yellow':'btn-ghost'}`} disabled={actionBusy} onClick={()=>act({type:'uno'})}>UNO!</button>}
        {vulnerable&&vulnerable.id!==me.id&&!me.eliminated&&!over&&<button className="btn btn-primary" disabled={actionBusy} onClick={()=>act({type:'catch'})}>Catch {vulnerable.name}!</button>}
        {isHost&&!over&&!myTurn&&view.idleMs>20000&&<button className="btn btn-ghost" disabled={actionBusy} onClick={()=>act({type:'forceMove'})}>{view.currentConnected?`Nudge ${currentName}`:`${currentName} is offline — skip`}</button>}
      </section>
      <section className="player-hand" aria-label="Your hand">
        <div className="hand-heading">
          <div className="hand-player"><Avatar id={me.id} name={nickname} size={40}/><div><strong>{nickname} <span className="you-tag">YOU</span></strong><span>{me.hand.length} card{me.hand.length===1?'':'s'} · {me.playable.length} playable</span></div></div>
          {me.hand.length>=g.settings.mercyLimit-5&&!me.eliminated&&<span className="mercy-warning"><Icon name="warning" size={16}/>{g.settings.mercyLimit-me.hand.length} from knockout</span>}
          <span className="hand-hint">{myTurn?'Select a playable card':'Waiting for your turn'}</span>
        </div>
        <div className="hand-scroll"><div className="hand-cards">
          {hand.map(c=><UnoCard key={c.id} card={c} size="hand" playable={me.playable.includes(c.id)&&!actionBusy&&!over} dim={myTurn&&!me.playable.includes(c.id)&&!over} onClick={()=>onCard(c)} className={`${fresh.has(c.id)?'card-fresh':''} ${pendingCardId===c.id?'pending-play':''}`}/>)}
          {hand.length===0&&<div className="hand-empty">No cards remaining</div>}
        </div></div>
      </section>

      {/* ---- popups ---- */}
      {picker?.mode === 'color' && (
        <Modal title="Choose a colour" onClose={() => setPicker(null)}>
          <div className="mb-4 flex justify-center"><UnoCard card={picker.card} size="md" /></div>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="color-choice" disabled={actionBusy} style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#0B1018' : '#fff' }} onClick={() => play(picker.card, { color: c })}>{c}</button>
            ))}
          </div>
        </Modal>
      )}
      {picker?.mode === 'target' && (
        <Modal title="Swap hands with…" onClose={() => setPicker(null)}>
          <p className="mb-3 text-center text-sm text-muted">Your 7 lets you trade your remaining {me.hand.length - 1} cards with anyone.</p>
          <div className="space-y-2">
            {opponents.filter((p) => !p.eliminated).map((p) => (
              <button key={p.id} className="target-row" disabled={actionBusy} onClick={() => play(picker.card, { target: p.id })}>
                <Avatar id={p.id} name={p.name} size={36} />
                <span className="flex-1 font-bold">{p.name}</span>
                <span className="rounded-full bg-black/40 px-3 py-1 text-sm font-bold">{p.count} cards</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {me.mustChooseRouletteColor && (
        <Modal title="Color Roulette!">
          <p className="mb-4 text-center text-sm text-white/70">Name a colour. You’ll flip cards until it shows up — and keep them all.</p>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="color-choice" disabled={actionBusy} style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#0B1018' : '#fff' }} onClick={() => act({ type: 'roulette', color: c })}>{c}</button>
            ))}
          </div>
        </Modal>
      )}

      {menu && (
        <Modal title="Menu" onClose={() => setMenu(false)}>
          <div className="space-y-2">
            <button className="btn btn-ghost w-full" onClick={async () => { setMenu(false); notify((await copyText(`${location.origin}/room/${view.code}`)) ? 'Invite link copied!' : 'Copy failed'); }}>Copy invite link</button>
            {canFs && <button className="btn btn-ghost w-full" onClick={() => { fullscreen(); setMenu(false); }}>{fs ? 'Exit fullscreen' : 'Fullscreen'}</button>}
            {isHost && <button className="btn btn-ghost w-full" onClick={() => { setMenu(false); setConfirm('lobby'); }}>Restart / back to lobby</button>}
            <button className="btn btn-danger w-full" onClick={() => { setMenu(false); setConfirm('leave'); }}>Leave game</button>
          </div>
        </Modal>
      )}
      {confirm === 'leave' && <Confirm title="Leave the game?" text="You’ll be knocked out of this round and can’t rejoin it." confirmLabel="Leave" danger onCancel={() => setConfirm(null)} onConfirm={() => act({ type: 'leave' })} />}
      {confirm === 'lobby' && <Confirm title="Restart game?" text="This ends the current round for everyone and returns the room to the lobby." confirmLabel="Back to lobby" danger onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); void act({ type: 'backToLobby' }); }} />}

      {showLog && (
        <aside className="game-log" aria-label="Game events"><div className="panel-title"><h2>Game log</h2><button className="icon-btn" aria-label="Close game log" onClick={()=>setShowLog(false)}><Icon name="close"/></button></div>{[...g.events].reverse().map(e=><p key={e.n}>{e.text}</p>)}</aside>
      )}

      {over && <GameOver view={view} act={act} pendingAction={pendingAction} onLeave={() => setConfirm('leave')} />}
    </main>
  );
}

const Opponent = memo(function Opponent({ p, showScore, vulnerable }: { p: PublicPlayer; showScore: boolean; vulnerable: boolean }) {
  const backs = Math.min(p.count, 5);
  return (
    <div className={`opponent-player ${p.isCurrent?'is-current':''} ${p.eliminated?'is-out':''}`}>
      <div className="opponent-portrait"><Avatar id={p.id} name={p.name} size={52}/>{p.isCurrent&&<span className="active-arrow"><Icon name="bolt" size={13}/></span>}</div>
      <strong className="opponent-name" title={p.name}>{p.name}</strong>
      <div className="opponent-backs">{!p.eliminated&&Array.from({length:backs},(_,i)=><UnoCard key={i} size="xs" style={{marginLeft:i===0?0:'-15px',transform:`rotate(${(i-(backs-1)/2)*6}deg)`}}/>)}</div>
      <div className="opponent-details"><span className={`count-badge ${p.count>=20?'count-danger':''}`}>{p.eliminated?'OUT':`${p.count} cards`}</span>{p.count===1&&!p.eliminated&&<span className={`uno-badge ${vulnerable&&!p.unoCalled?'vulnerable':''}`}>UNO!</span>}{showScore&&<span>{p.score}pt</span>}</div>
      {p.isCurrent&&<span className="active-label">PLAYING</span>}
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

function GameOver({ view, act, onLeave, pendingAction }: { view: RoomView; act: ActFn; onLeave: () => void; pendingAction:string|null }) {
  const g = view.game!;
  const winner = g.players.find((p) => p.id === g.winner);
  const iWon = winner?.id === g.me.id;
  const matchOver = g.phase === 'matchOver';
  const isHost = view.me.isHost;
  const ranked = [...g.players].sort((a, b) => Number(b.id === g.winner) - Number(a.id === g.winner) || Number(a.eliminated) - Number(b.eliminated) || b.score - a.score || a.count - b.count);
  const stat = (id: string) => view.players.find((p) => p.id === id);
  useEffect(() => { if (iWon) sfx.win(); }, [iWon]);

  return (
    <Modal title={iWon?'YOU WIN!':`${winner?.name??'?'} wins!`} wide>
        <div className="result-medal"><Icon name="trophy" size={44}/></div>
        <p className="mt-1 text-muted">{matchOver ? `Match over — ${winner?.name} reached ${g.settings.scoreTarget} points!` : `+${g.roundPoints} points this round`}</p>
        <ul className="mt-4 space-y-1.5 text-left">
          {ranked.map((p, i) => (
            <li key={p.id} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${p.id === g.winner ? 'result-winner' : 'bg-white/5'}`}>
              <span className="w-5 text-center font-black text-muted">{i + 1}</span>
              <Avatar id={p.id} name={p.name} size={30} />
              <span className="flex-1 truncate font-bold">{p.name}</span>
              <span className="text-xs text-muted">{p.eliminated ? 'knocked out' : `${p.count} cards`}</span>
              {g.settings.scoreTarget > 0 && <b className="w-14 text-right">{p.score}</b>}
              <span className="hidden text-xs text-muted sm:inline">{stat(p.id)?.wins ?? 0}W</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 space-y-2">
          {isHost ? (
            <>
              <button className="btn btn-primary w-full text-lg" disabled={!!pendingAction} onClick={() => act({ type: 'rematch' })}>{g.phase === 'over' && g.settings.scoreTarget > 0 ? `Next round (${g.round + 1})` : 'Play again'}</button>
              <button className="btn btn-ghost w-full" disabled={!!pendingAction} onClick={() => act({ type: 'backToLobby' })}>Back to lobby</button>
            </>
          ) : (
            <p className="rounded-xl bg-white/5 py-3 text-sm text-muted">Waiting for the host to start the next game…</p>
          )}
          <button className="btn btn-ghost w-full !py-2 text-sm text-muted" onClick={onLeave}>Leave room</button>
        </div>
    </Modal>
  );
}
