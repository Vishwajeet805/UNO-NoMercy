'use client';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { UnoCard, COLOR_HEX } from './UnoCard';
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
  const lastEvent = useRef<number>(g.events.length ? g.events[g.events.length - 1].n : 0);
  const prevTurnMine = useRef(false);
  const knownCards = useRef<Set<number> | null>(null);
  // Hand exchanges (7 / 0) replace many card IDs at once; they are not card draws.
  // The event effect sets this before the hand effect runs for the same server update.
  const skipNextHandAnimation = useRef(false);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [pendingCardId, setPendingCardId] = useState<number | null>(null);
  const [directionFlip, setDirectionFlip] = useState(false);
  const [flipFromDirection, setFlipFromDirection] = useState<1 | -1>(g.dir);
  const previousDirection = useRef<1 | -1>(g.dir);

  // On Reverse, finish one lap in the old direction before switching paths.
  useEffect(() => {
    if (previousDirection.current === g.dir) return;
    const oldDirection = previousDirection.current;
    previousDirection.current = g.dir;
    setFlipFromDirection(oldDirection);
    setDirectionFlip(true);
  }, [g.dir]);

  useEffect(() => {
    if (!directionFlip) return;
    const timer = window.setTimeout(() => setDirectionFlip(false), 1200);
    return () => window.clearTimeout(timer);
  }, [directionFlip]);


  useEffect(() => {
    setMutedState(isMuted());
    setCanFs(!!document.fullscreenEnabled);
    const h = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);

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
      if (e.type === 'swap' || e.type === 'rotate') setFlash({ text: e.type === 'swap' ? '🔄 HANDS SWAPPED!' : '🔁 PASS YOUR HANDS!', kind: e.type });
      if (e.type === 'eliminated') {
        setFlash({ text: '💀 ' + e.text, kind: 'out' });
        setShake(true);
        timers.push(setTimeout(() => setShake(false), 600));
      }
      if (e.type === 'roulette') setFlash({ text: '🎰 COLOR ROULETTE!', kind: 'roulette' });
      if (e.type === 'caught') setFlash({ text: '📣 ' + e.text, kind: 'caught' });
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
    if (g.phase === 'roulette') return me.mustChooseRouletteColor ? '🎰 Pick a colour — you’ll draw until it appears!' : `🎰 ${currentName} is spinning the roulette…`;
    if (me.eliminated) return '💀 You’re out — spectating';
    if (!myTurn) return `${currentName}’s turn`;
    if (g.pending > 0) return `⚠️ Stack a +${g.pendingMin} or bigger, or draw ${g.pending}`;
    return me.canDraw ? 'Your turn — nothing to play, draw!' : '✨ Your turn';
  })();

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  const topColor = COLOR_HEX[g.color];
  // Keep the top-middle of the oval clear: opponents sit around its outer perimeter.
  const seatPositions = opponents.length === 1
    ? ['seat-top-right']
    : opponents.length === 2
      ? ['seat-top-left', 'seat-top-right']
      : opponents.length === 3
        ? ['seat-top-left', 'seat-top-right', 'seat-bottom']
        : opponents.length === 4
          ? ['seat-top-left', 'seat-top-right', 'seat-left', 'seat-right']
          : ['seat-top-left', 'seat-top-right', 'seat-left', 'seat-right', 'seat-bottom'];

  return (
    <main className={`game-arena relative flex h-[100dvh] flex-col overflow-hidden ${shake ? 'animate-shake' : ''}`}>
      {/* top bar */}
      <header className="z-20 flex items-center justify-between gap-2 px-3 pt-2 sm:px-5">
        <button className="rounded-full bg-black/40 px-3 py-1.5 font-mono text-sm font-bold tracking-widest text-uno-yellow" onClick={async () => notify((await copyText(`${location.origin}/room/${view.code}`)) ? 'Invite link copied!' : 'Copy failed')} title="Copy invite link">
          {view.code} <span className="text-white/50">⧉</span>
        </button>
        <div className="flex items-center gap-1.5 text-sm text-white/60">
          {g.settings.scoreTarget > 0 && <span className="hidden rounded-full bg-black/40 px-3 py-1.5 sm:inline">Round {g.round} · to {g.settings.scoreTarget}</span>}
          <button className="rounded-full bg-black/40 px-3 py-1.5 hover:bg-black/60" onClick={() => setShowLog((v) => !v)} aria-label="Game log">📜</button>
          <button className="rounded-full bg-black/40 px-3 py-1.5 hover:bg-black/60" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => { setMuted(!muted); setMutedState(!muted); sfx.click(); }}>{muted ? '🔇' : '🔊'}</button>
          {canFs && <button className="hidden rounded-full bg-black/40 px-3 py-1.5 hover:bg-black/60 sm:block" aria-label="Fullscreen" onClick={fullscreen}>{fs ? '🗗' : '⛶'}</button>}
          <button className="rounded-full bg-black/40 px-3 py-1.5 hover:bg-black/60" aria-label="Menu" onClick={() => setMenu(true)}>☰</button>
        </div>
      </header>

      {/* opponents arranged around the arena */}
      <section className="opponents-ring pointer-events-none absolute inset-0 z-10" aria-label={`Opponents, ${opponents.length} seated`}>
        {opponents.map((p, i) => (
          <div key={p.id} className={`opponent-seat ${seatPositions[i] ?? 'seat-top'}`} aria-label={`${p.name}, ${p.eliminated ? 'eliminated' : `${p.count} cards`}`}>
            <Opponent p={p} showScore={g.settings.scoreTarget > 0} vulnerable={g.unoVuln === p.id} />
          </div>
        ))}
      </section>

      {/* table centre */}
      <section className="game-center relative flex min-h-0 flex-1 items-center justify-center">
        <div className="felt arena-table pointer-events-none absolute inset-x-0 top-1/2 mx-auto h-[min(60vh,420px)] w-[min(96vw,820px)] -translate-y-1/2 rounded-[50%]" />
        <div
          className="direction-orbit pointer-events-none absolute left-1/2 top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2"
          role="img"
          aria-label={`Turn direction indicator, currently ${g.dir === 1 ? 'clockwise' : 'counter-clockwise'}`}
        >
          <svg viewBox="0 0 800 460" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="directionTrack" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#f4eaff" stopOpacity=".18" />
                <stop offset="42%" stopColor="#c58aff" stopOpacity=".62" />
                <stop offset="100%" stopColor="#8d42e8" stopOpacity=".22" />
              </linearGradient>
              <linearGradient id="directionHead" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fff" />
                <stop offset="55%" stopColor="#e0bdff" />
                <stop offset="100%" stopColor="#9b54ed" />
              </linearGradient>
              <filter id="directionGlow" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            <path d="M400 46 C596 46 755 118 755 230 C755 342 596 414 400 414 C204 414 45 342 45 230 C45 118 204 46 400 46" className="direction-track-shadow" />
            <path d="M400 46 C596 46 755 118 755 230 C755 342 596 414 400 414 C204 414 45 342 45 230 C45 118 204 46 400 46" className="direction-track" />
            <path d="M400 46 C596 46 755 118 755 230 C755 342 596 414 400 414 C204 414 45 342 45 230 C45 118 204 46 400 46" className="direction-track-highlight" />
            <g filter="url(#directionGlow)">
              <path d="M-15 -11 L15 0 L-15 11 L-7 0 Z" fill="url(#directionHead)" stroke="#fff" strokeOpacity=".9" strokeWidth="1.5">
                <animateMotion
                  key={directionFlip ? `reverse-lap-${flipFromDirection}` : `continuous-${g.dir}`}
                  path={directionFlip
                    ? (flipFromDirection === 1
                      ? "M400 46 C596 46 755 118 755 230 C755 342 596 414 400 414 C204 414 45 342 45 230 C45 118 204 46 400 46"
                      : "M400 46 C204 46 45 118 45 230 C45 342 204 414 400 414 C596 414 755 342 755 230 C755 118 596 46 400 46")
                    : (g.dir === 1
                      ? "M400 46 C596 46 755 118 755 230 C755 342 596 414 400 414 C204 414 45 342 45 230 C45 118 204 46 400 46"
                      : "M400 46 C204 46 45 118 45 230 C45 342 204 414 400 414 C596 414 755 342 755 230 C755 118 596 46 400 46")}
                  dur={directionFlip ? "1.2s" : "24s"}
                  repeatCount={directionFlip ? "1" : "indefinite"}
                  rotate="auto"
                  fill="freeze"
                />
              </path>
            </g>
          </svg>
        </div>
        <div className="arena-table-caption pointer-events-none absolute left-1/2 top-[16%] z-[1] -translate-x-1/2 text-center">
          <span className="block text-[10px] font-black uppercase tracking-[.42em] text-violet-100/45 sm:text-xs">UNO NO MERCY</span>
          <span className="mt-1 block text-[9px] font-bold uppercase tracking-[.28em] text-violet-200/30">Last player standing</span>
        </div>
        <div className="relative z-10 flex items-center gap-5 sm:gap-10">
          {/* draw pile */}
          <button className={`relative ${me.canDraw ? 'animate-glow rounded-xl' : ''}`} onClick={draw} disabled={actionBusy || !me.canDraw} aria-busy={actionBusy && pendingAction === 'draw'} aria-label={`Draw pile, ${g.drawCount} cards`}>
            <UnoCard size="pile" className="absolute left-1.5 top-1.5 opacity-60" />
            <UnoCard size="pile" className="absolute left-0.5 top-0.5 opacity-80" />
            <UnoCard size="pile" className="relative" />
            <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs text-white/55">{g.drawCount} left</span>
            {me.canDraw && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-white px-2.5 py-0.5 text-xs font-black text-black">{actionBusy && pendingAction === 'draw' ? 'DRAWING…' : g.pending > 0 ? `DRAW ${g.pending}` : 'DRAW'}</span>}
          </button>

          {/* discard pile */}
          <div className="relative">
            <div className="absolute -inset-3 rounded-2xl opacity-80 blur-xl transition-colors duration-500" style={{ background: topColor }} />
            <UnoCard key={g.top.id} card={g.top} size="pile" className="relative animate-popIn" style={{ boxShadow: `0 0 0 4px ${topColor}, 0 12px 30px rgba(0,0,0,.6)` }} />
            {g.pending > 0 && (
              <div key={g.pending} className="absolute -right-4 -top-5 z-20 flex h-14 w-14 animate-popIn items-center justify-center rounded-full border-4 border-white bg-red-600 text-xl font-black shadow-xl sm:h-16 sm:w-16 sm:text-2xl" aria-label={`Penalty ${g.pending}`}>
                +{g.pending}
              </div>
            )}
            <div className="absolute -bottom-7 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-black/55 px-3 py-0.5 text-xs font-bold uppercase tracking-wide">
              <span className="inline-block h-3 w-3 rounded-full border border-white" style={{ background: topColor }} />
              {g.color}
            </div>
          </div>
        </div>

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
      <section className="game-status z-20 px-3 pb-1">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-2">
          <div className={`rounded-full px-4 py-1.5 text-sm font-extrabold sm:text-base ${myTurn && !over ? 'bg-white text-black animate-glow' : 'bg-black/50 text-white/80'}`} aria-live="polite">{actionBusy ? (pendingAction === 'draw' ? 'Drawing card…' : pendingAction === 'play' ? 'Playing card…' : 'Processing move…') : banner}</div>
          {!me.eliminated && me.hand.length <= 2 && !over && (
            <button className={`btn !px-5 !py-2 ${me.hand.length === 1 ? 'btn-yellow animate-glow' : 'btn-ghost'}`} onClick={() => act({ type: 'uno' })}>UNO!</button>
          )}
          {vulnerable && vulnerable.id !== me.id && !me.eliminated && !over && (
            <button className="btn btn-primary animate-glow !px-5 !py-2" onClick={() => act({ type: 'catch' })}>📣 Catch {vulnerable.name}!</button>
          )}
          {isHost && !over && !myTurn && view.idleMs > 20_000 && (
            <button className="btn btn-ghost !px-4 !py-2 text-sm" onClick={() => act({ type: 'forceMove' })}>
              {view.currentConnected ? `Nudge ${currentName}` : `${currentName} is offline — skip`}
            </button>
          )}
        </div>
      </section>

      {/* my hand */}
      <section className="player-hand relative z-20 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-5" aria-label="Your hand">
        <div className="mb-1 flex items-center justify-center gap-2 text-xs text-white/60">
          <Avatar id={me.id} name={view.players.find((p) => p.id === me.id)?.nickname ?? '?'} size={22} />
          <span className="font-bold text-white/80">{view.players.find((p) => p.id === me.id)?.nickname}</span>
          <span>· {me.hand.length} card{me.hand.length === 1 ? '' : 's'}</span>
          {me.hand.length >= g.settings.mercyLimit - 5 && !me.eliminated && <span className="font-bold text-red-400">⚠ {g.settings.mercyLimit - me.hand.length} from knockout</span>}
        </div>
        <div className="hand-viewport overflow-x-auto overflow-y-visible pb-2 pt-4" aria-label={`Your cards, ${hand.length} total`}>
          <div className="hand-fan flex w-max min-w-full items-end justify-center px-4">
            {hand.map((c, i) => {
              const can = me.playable.includes(c.id);
              const n = hand.length;
              const overlap = n <= 6 ? 0.12 : n <= 10 ? 0.38 : n <= 16 ? 0.52 : 0.62;
              return (
                <UnoCard
                  key={c.id}
                  card={c}
                  size="hand"
                  playable={can}
                  dim={myTurn && !can && !over}
                  onClick={() => onCard(c)}
                  className={`hand-card ${can ? 'is-playable' : ''} ${fresh.has(c.id) ? 'animate-dealIn' : ''} ${pendingCardId === c.id ? 'pending-play' : ''}`}
                  title={can ? 'Playable card' : 'Not playable on the current turn'}
                  style={{ marginLeft: i === 0 ? 0 : `calc(var(--w) * -${overlap})`, zIndex: i }}
                />
              );
            })}
            {hand.length === 0 && <div className="py-10 text-white/50">No cards</div>}
          </div>
        </div>
      </section>

      {/* ---- popups ---- */}
      {picker?.mode === 'color' && (
        <Modal title="Choose a colour" onClose={() => setPicker(null)}>
          <div className="mb-4 flex justify-center"><UnoCard card={picker.card} size="md" /></div>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="h-20 rounded-2xl border-4 border-white/80 text-lg font-black capitalize shadow-lg transition hover:scale-105 active:scale-95" style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#222' : '#fff' }} onClick={() => play(picker.card, { color: c })}>{c}</button>
            ))}
          </div>
        </Modal>
      )}
      {picker?.mode === 'target' && (
        <Modal title="Swap hands with…" onClose={() => setPicker(null)}>
          <p className="mb-3 text-center text-sm text-white/60">Your 7 lets you trade your remaining {me.hand.length - 1} cards with anyone.</p>
          <div className="space-y-2">
            {opponents.filter((p) => !p.eliminated).map((p) => (
              <button key={p.id} className="flex w-full items-center gap-3 rounded-2xl bg-white/10 px-3 py-2.5 text-left hover:bg-white/20" onClick={() => play(picker.card, { target: p.id })}>
                <Avatar id={p.id} name={p.name} size={36} />
                <span className="flex-1 font-bold">{p.name}</span>
                <span className="rounded-full bg-black/40 px-3 py-1 text-sm font-bold">{p.count} cards</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {me.mustChooseRouletteColor && (
        <Modal title="🎰 Color Roulette!">
          <p className="mb-4 text-center text-sm text-white/70">Name a colour. You’ll flip cards until it shows up — and keep them all.</p>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map((c) => (
              <button key={c} className="h-20 rounded-2xl border-4 border-white/80 text-lg font-black capitalize shadow-lg transition hover:scale-105 active:scale-95" style={{ background: COLOR_HEX[c], color: c === 'yellow' ? '#222' : '#fff' }} onClick={() => act({ type: 'roulette', color: c })}>{c}</button>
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
            <button className="btn btn-primary w-full" onClick={() => { setMenu(false); setConfirm('leave'); }}>Leave game</button>
          </div>
        </Modal>
      )}
      {confirm === 'leave' && <Confirm title="Leave the game?" text="You’ll be knocked out of this round and can’t rejoin it." confirmLabel="Leave" danger onCancel={() => setConfirm(null)} onConfirm={() => act({ type: 'leave' })} />}
      {confirm === 'lobby' && <Confirm title="Restart game?" text="This ends the current round for everyone and returns the room to the lobby." confirmLabel="Back to lobby" danger onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); void act({ type: 'backToLobby' }); }} />}

      {showLog && (
        <div className="absolute right-3 top-14 z-40 max-h-[55vh] w-72 overflow-y-auto rounded-2xl border border-white/10 bg-ink-900/95 p-3 text-xs shadow-2xl">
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
    <div className={`opponent-player relative flex w-[5.2rem] flex-col items-center sm:w-28 ${p.eliminated ? 'opacity-40 grayscale' : ''}`}>
      <div className={`opponent-portrait relative rounded-full ${p.isCurrent ? 'is-active animate-glow ring-4 ring-yellow-300' : ''}`}>
        <Avatar id={p.id} name={p.name} size={48} />
        {p.isCurrent && <><span className="absolute -right-3 -top-2 text-lg">▶</span><span className="opponent-bam">BAM!</span></>}
        {p.eliminated && <span className="absolute inset-0 flex items-center justify-center text-2xl">💀</span>}
      </div>
      <div className="mt-1 max-w-full truncate text-center text-[11px] font-extrabold leading-tight sm:text-sm">{p.name}</div>
      <div className="mt-1.5 flex h-[3.1rem] items-center justify-center">
        {!p.eliminated && Array.from({ length: backs }).map((_, i) => (
          <UnoCard key={i} size="xs" className="!h-[2.9rem] !w-[1.95rem] shrink-0" style={{ marginLeft: i === 0 ? 0 : '-1.3rem', transform: `rotate(${(i - (backs - 1) / 2) * 6}deg)`, zIndex: i }} />
        ))}
      </div>
      <div className="mt-0.5 flex items-center gap-1">
        <span key={p.count} className={`min-w-[2rem] animate-popIn rounded-full border border-white/15 px-2 py-0.5 text-center text-xs font-black tabular-nums ${p.count >= 20 ? 'bg-red-600' : p.count >= 12 ? 'bg-orange-500' : 'bg-slate-950/75'}`}>{p.eliminated ? 'OUT' : p.count}</span>
        {p.count === 1 && !p.eliminated && <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${p.unoCalled ? 'bg-uno-yellow text-black' : vulnerable ? 'animate-pulse bg-red-600' : 'bg-uno-yellow text-black'}`}>UNO!</span>}
        {showScore && <span className="rounded-full bg-black/40 px-1.5 py-0.5 text-[10px] font-bold">{p.score}pt</span>}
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
    () => Array.from({ length: 46 }, (_, i) => ({ i, left: (i * 53) % 100, delay: (i % 12) * 0.28, color: ['#e0302b', '#f2c20c', '#1f9d55', '#1f6fd1', '#fff'][i % 5], size: 6 + (i % 4) * 3 })),
    [],
  );
  const ranked = [...g.players].sort((a, b) => Number(b.id === g.winner) - Number(a.id === g.winner) || Number(a.eliminated) - Number(b.eliminated) || b.score - a.score || a.count - b.count);
  const stat = (id: string) => view.players.find((p) => p.id === id);
  useEffect(() => { if (iWon) sfx.win(); }, [iWon]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
      {iWon && confetti.map((c) => <span key={c.i} className="pointer-events-none absolute top-0 animate-confetti rounded-sm" style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, background: c.color, width: c.size, height: c.size * 1.6 }} />)}
      <div className="panel relative w-full max-w-md animate-popIn p-6 text-center">
        <div className="text-6xl">{iWon ? '🏆' : '🎉'}</div>
        <h2 className="mt-2 text-3xl font-black italic">{iWon ? 'YOU WIN!' : `${winner?.name ?? '?'} wins!`}</h2>
        <p className="mt-1 text-white/60">{matchOver ? `Match over — ${winner?.name} reached ${g.settings.scoreTarget} points!` : `+${g.roundPoints} points this round`}</p>
        <ul className="mt-4 space-y-1.5 text-left">
          {ranked.map((p, i) => (
            <li key={p.id} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${p.id === g.winner ? 'bg-uno-yellow/20 ring-1 ring-uno-yellow' : 'bg-white/5'}`}>
              <span className="w-5 text-center font-black text-white/50">{i + 1}</span>
              <Avatar id={p.id} name={p.name} size={30} />
              <span className="flex-1 truncate font-bold">{p.name}</span>
              <span className="text-xs text-white/60">{p.eliminated ? '💀 knocked out' : p.id === g.winner ? '0 cards' : `${p.count} cards`}</span>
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
    </div>
  );
}
