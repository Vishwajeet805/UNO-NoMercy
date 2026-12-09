'use client';
import { useEffect, useState } from 'react';
import { Logo } from './Logo';
import { Avatar, Confirm, copyText } from './ui';
import { isMuted, setMuted, sfx } from '@/lib/sound';
import type { ActFn } from './RoomClient';
import type { RoomView } from '@/lib/api-types';
import type { Settings } from '@/lib/engine/types';

export function Lobby({ view, act, notify }: { view: RoomView; act: ActFn; notify: (m: string) => void }) {
  const [origin, setOrigin] = useState('');
  const [muted, setMutedState] = useState(false);
  const [confirm, setConfirm] = useState<null | 'leave' | 'close'>(null);
  useEffect(() => {
    setOrigin(window.location.origin);
    setMutedState(isMuted());
  }, []);
  const link = `${origin}/room/${view.code}`;
  const me = view.players.find((p) => p.id === view.me.id);
  const isHost = view.me.isHost;
  const readyCount = view.players.filter((p) => p.ready || p.isHost).length;
  const canStart = view.players.length >= 2;

  const copy = async (text: string, what: string) => {
    sfx.click();
    notify((await copyText(text)) ? `${what} copied!` : 'Copy failed — select and copy manually.');
  };
  const wa = `https://wa.me/?text=${encodeURIComponent(`Join my UNO No Mercy game! 🔥\n${link}\n(Room code: ${view.code})`)}`;
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  const set = (patch: Partial<Settings>) => act({ type: 'settings', settings: patch });
  const S = view.settings;

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-6">
      <header className="flex items-center justify-between">
        <Logo size="sm" />
        <div className="flex gap-2">
          <button className="btn btn-ghost !px-3 !py-2" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => { setMuted(!muted); setMutedState(!muted); sfx.click(); }}>{muted ? '🔇' : '🔊'}</button>
          <button className="btn btn-ghost !py-2" onClick={() => setConfirm('leave')}>Leave</button>
        </div>
      </header>

      <section className="panel mt-6 p-5 text-center sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[.25em] text-white/50">Room code</p>
        <button className="mt-1 font-mono text-5xl font-black tracking-[.3em] text-uno-yellow sm:text-6xl" onClick={() => copy(view.code, 'Room code')} aria-label="Copy room code">
          {view.code}
        </button>
        <div className="mx-auto mt-4 flex max-w-xl items-center gap-2 rounded-2xl border border-white/10 bg-black/30 p-2">
          <input readOnly value={link} className="min-w-0 flex-1 bg-transparent px-2 text-sm text-white/80 outline-none" onFocus={(e) => e.currentTarget.select()} aria-label="Invitation link" />
          <button className="btn btn-yellow !px-4 !py-2 text-sm" onClick={() => copy(link, 'Invitation link')}>Copy link</button>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <a className="btn btn-green !py-2.5" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => sfx.click()}>
            <span aria-hidden>💬</span> Share on WhatsApp
          </a>
          <button className="btn btn-ghost !py-2.5" onClick={() => copy(view.code, 'Room code')}>Copy code</button>
          {canShare && (
            <button className="btn btn-ghost !py-2.5" onClick={() => navigator.share({ title: 'UNO No Mercy', text: 'Join my UNO No Mercy game!', url: link }).catch(() => {})}>Share…</button>
          )}
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="panel p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-extrabold">Players <span className="text-white/50">({view.players.length}/6)</span></h2>
            <span className="text-sm text-white/55">{readyCount}/{view.players.length} ready</span>
          </div>
          <ul className="space-y-2">
            {view.players.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2.5 animate-slideUp">
                <Avatar id={p.id} name={p.nickname} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-bold">{p.nickname}</span>
                    {p.id === view.me.id && <span className="rounded-full bg-white/15 px-2 text-[10px] font-bold uppercase">you</span>}
                    {p.isHost && <span className="rounded-full bg-uno-yellow px-2 text-[10px] font-black uppercase text-black">host</span>}
                  </div>
                  <div className="text-xs text-white/50">
                    {p.games > 0 ? `${p.wins} win${p.wins === 1 ? '' : 's'} · ${p.games} game${p.games === 1 ? '' : 's'}` : 'new player'}
                    {!p.connected && <span className="ml-2 text-yellow-400">● offline</span>}
                  </div>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${p.ready || p.isHost ? 'bg-uno-green text-white' : 'bg-white/10 text-white/50'}`}>
                  {p.isHost ? 'HOST' : p.ready ? 'READY' : 'NOT READY'}
                </span>
                {isHost && p.id !== view.me.id && (
                  <button className="rounded-lg px-2 py-1 text-white/40 hover:bg-red-500/20 hover:text-red-400" aria-label={`Remove ${p.nickname}`} onClick={() => act({ type: 'kick', playerId: p.id })}>✕</button>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-5 space-y-3">
            {isHost ? (
              <>
                <button className="btn btn-primary w-full text-lg" disabled={!canStart} onClick={() => act({ type: 'start' })}>
                  {canStart ? (readyCount < view.players.length ? 'Start Game (not everyone is ready)' : 'Start Game') : 'Waiting for at least 1 more player…'}
                </button>
                <button className="btn btn-ghost w-full !py-2 text-sm text-red-300" onClick={() => setConfirm('close')}>Close room</button>
              </>
            ) : (
              <>
                <button className={`btn w-full text-lg ${me?.ready ? 'btn-ghost' : 'btn-green'}`} onClick={() => act({ type: 'ready', ready: !me?.ready })}>
                  {me?.ready ? '✓ Ready — tap to cancel' : "I'm ready!"}
                </button>
                <p className="text-center text-sm text-white/55">Waiting for the host to start the game…</p>
              </>
            )}
          </div>
        </section>

        <div className="space-y-6">
          <section className="panel p-5">
            <h2 className="mb-1 text-lg font-extrabold">Game settings {!isHost && <span className="text-xs font-normal text-white/50">(host only)</span>}</h2>
            <p className="mb-3 text-xs text-white/50">Defaults follow the official rules.</p>
            <div className="space-y-3 text-sm">
              <Toggle label="7 swaps hands · 0 passes hands" hint="Official No Mercy rule" value={S.sevenZero} disabled={!isHost} onChange={(v) => set({ sevenZero: v })} />
              <Toggle label="Stack draw cards" hint="Equal or higher penalty stacks" value={S.stacking} disabled={!isHost} onChange={(v) => set({ stacking: v })} />
              <Select label="Mercy limit (knocked out at)" value={S.mercyLimit} disabled={!isHost} options={[[15, '15 cards'], [20, '20 cards'], [25, '25 cards (official)'], [30, '30 cards'], [35, '35 cards']]} onChange={(v) => set({ mercyLimit: v })} />
              <Select label="Starting hand" value={S.handSize} disabled={!isHost} options={[[5, '5 cards'], [7, '7 cards (official)'], [10, '10 cards']]} onChange={(v) => set({ handSize: v })} />
              <Select label="Missed-UNO penalty" value={S.unoPenalty} disabled={!isHost} options={[[0, 'None'], [2, 'Draw 2 (official)'], [4, 'Draw 4']]} onChange={(v) => set({ unoPenalty: v })} />
              <Select label="Scoring" value={S.scoreTarget} disabled={!isHost} options={[[0, 'Single round'], [500, 'First to 500 points'], [1000, 'First to 1000 (official)']]} onChange={(v) => set({ scoreTarget: v })} />
            </div>
          </section>

          {(view.history.length > 0 || view.players.some((p) => p.games > 0)) && (
            <section className="panel p-5">
              <h2 className="mb-3 text-lg font-extrabold">Room stats</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-white/45">
                  <tr><th className="pb-1">Player</th><th>Wins</th><th>Games</th><th>Pts</th><th title="Times knocked out">💀</th></tr>
                </thead>
                <tbody>
                  {[...view.players].sort((a, b) => b.wins - a.wins || b.points - a.points).map((p) => (
                    <tr key={p.id} className="border-t border-white/5">
                      <td className="py-1.5 font-semibold">{p.nickname}</td><td>{p.wins}</td><td>{p.games}</td><td>{p.points}</td><td>{p.knockouts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {view.history.length > 0 && (
                <p className="mt-3 text-xs text-white/50">Last round: <b className="text-white/80">{view.history[0].winner}</b> won (+{view.history[0].points} pts)</p>
              )}
            </section>
          )}
        </div>
      </div>

      {confirm === 'leave' && <Confirm title="Leave room?" text={isHost && view.players.length > 1 ? 'The host role will pass to another player.' : 'You can rejoin with the invite link while the game hasn’t started.'} confirmLabel="Leave" danger onCancel={() => setConfirm(null)} onConfirm={() => act({ type: 'leave' })} />}
      {confirm === 'close' && <Confirm title="Close this room?" text="Everyone will be disconnected and the invite link stops working." confirmLabel="Close room" danger onCancel={() => setConfirm(null)} onConfirm={() => act({ type: 'close' })} />}
    </main>
  );
}

function Toggle({ label, hint, value, disabled, onChange }: { label: string; hint?: string; value: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="font-semibold">{label}</div>
        {hint && <div className="text-xs text-white/45">{hint}</div>}
      </div>
      <button role="switch" aria-checked={value} aria-label={label} disabled={disabled} onClick={() => onChange(!value)} className={`relative h-7 w-12 flex-none rounded-full transition ${value ? 'bg-uno-green' : 'bg-white/20'} ${disabled ? 'opacity-60' : ''}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

function Select({ label, value, options, disabled, onChange }: { label: string; value: number; options: [number, string][]; disabled: boolean; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="font-semibold">{label}</span>
      <select disabled={disabled} value={value} onChange={(e) => onChange(Number(e.target.value))} className="rounded-xl border border-white/15 bg-ink-800 px-2 py-1.5 text-sm disabled:opacity-60">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
