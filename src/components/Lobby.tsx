'use client';
import { useEffect, useState } from 'react';
import { Logo } from './Logo';
import { Icon } from './Icon';
import { Avatar, Confirm, copyText } from './ui';
import { isMuted, setMuted, sfx } from '@/lib/sound';
import type { ActFn } from './RoomClient';
import type { RoomView } from '@/lib/api-types';
import type { Settings } from '@/lib/engine/types';

export function Lobby({ view, act, notify, pendingAction }: { view: RoomView; act: ActFn; notify: (m: string) => void; pendingAction?: string | null }) {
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
  const wa = `https://wa.me/?text=${encodeURIComponent(`Join my UNO No Mercy game!\n${link}\n(Room code: ${view.code})`)}`;
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  const set = (patch: Partial<Settings>) => act({ type: 'settings', settings: patch });
  const S = view.settings;
  const busy = !!pendingAction;

  return (
    <main className="lobby-shell" id="main-content">
      <header className="site-header lobby-header">
        <Logo size="sm"/>
        <div className="flex items-center gap-2">
          <button className="icon-btn" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={!muted} onClick={() => { setMuted(!muted);setMutedState(!muted);sfx.click(); }}><Icon name={muted?'muted':'volume'}/></button>
          <button className="btn btn-ghost" onClick={() => setConfirm('leave')}><Icon name="back" size={17}/> Leave</button>
        </div>
      </header>
      <div className="lobby-intro"><div><p className="eyebrow"><span className="status-dot"/> PRIVATE ROOM</p><h1>Gather your crew.</h1><p className="muted">Invite friends, choose your rules, and get ready to play.</p></div><span className="room-count"><Icon name="users"/> {view.players.length}/6 seats</span></div>
      <section className="invite-panel">
        <div className="invite-code"><span className="eyebrow">Room code</span><button className="room-code" onClick={()=>copy(view.code,'Room code')} aria-label="Copy room code">{view.code}<Icon name="copy" size={22}/></button><p className="muted text-sm">Share this code with your friends.</p></div>
        <div className="invite-tools">
          <label htmlFor="invite-link" className="field-label">Invitation link</label>
          <div className="invite-link"><input id="invite-link" readOnly value={link} className="input" onFocus={e=>e.currentTarget.select()} aria-label="Invitation link"/><button className="btn btn-primary" onClick={()=>copy(link,'Invitation link')}><Icon name="copy" size={18}/> Copy link</button></div>
          <div className="flex flex-wrap gap-2 mt-3">
            <a className="btn btn-ghost" href={wa} target="_blank" rel="noopener noreferrer" onClick={()=>sfx.click()}><Icon name="share" size={18}/> WhatsApp</a>
            <button className="btn btn-ghost" onClick={()=>copy(view.code,'Room code')}>Copy code</button>
            {canShare&&<button className="btn btn-ghost" onClick={()=>navigator.share({title:'UNO No Mercy',text:'Join my game!',url:link}).catch(()=>{})}><Icon name="share" size={18}/> Share…</button>}
          </div>
        </div>
      </section>
      <div className="lobby-grid">
        <section className="panel lobby-players">
          <div className="panel-title"><h2><Icon name="users"/> Players <span className="muted">({view.players.length}/6)</span></h2><span className="readiness" role="status">{readyCount}/{view.players.length} ready</span></div>
          <ul className="player-list">
            {view.players.map((p) => (
              <li key={p.id} className="player-row">
                <Avatar id={p.id} name={p.nickname} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-bold">{p.nickname}</span>
                    {p.id === view.me.id && <span className="rounded-full bg-white/15 px-2 text-[10px] font-bold uppercase">you</span>}
                    {p.isHost && <span className="rounded-full bg-uno-yellow px-2 text-[10px] font-black uppercase text-black">host</span>}
                  </div>
                  <div className="text-xs text-muted">
                    {p.games > 0 ? `${p.wins} win${p.wins === 1 ? '' : 's'} · ${p.games} game${p.games === 1 ? '' : 's'}` : 'new player'}
                    {!p.connected && <span className="ml-2 text-yellow-400">● offline</span>}
                  </div>
                </div>
                <span className={`state-pill ${p.ready || p.isHost ? 'is-ready' : ''}`}>
                  {p.isHost ? 'HOST' : p.ready ? 'READY' : 'NOT READY'}
                </span>
                {isHost && p.id !== view.me.id && (
                  <button className="icon-btn" disabled={busy} aria-label={`Remove ${p.nickname}`} onClick={() => act({ type: 'kick', playerId: p.id })}><Icon name="close" size={18}/></button>
                )}
              </li>
            ))}
          {Array.from({length:6-view.players.length},(_,i)=><li key={`empty-${i}`} className="player-row empty-seat"><span className="empty-avatar"><Icon name="plus" size={20}/></span><span>Open seat</span><span className="ml-auto muted text-sm">Invite a friend</span></li>)}
          </ul>

          <div className="mt-5 space-y-3">
            {isHost ? (
              <>
                <button className="btn btn-primary w-full text-lg" disabled={!canStart || busy} aria-busy={pendingAction==='start'} onClick={() => act({ type: 'start' })}>
                  {pendingAction==='start'?'Starting…':canStart ? (readyCount < view.players.length ? 'Start Game (not everyone is ready)' : 'Start Game') : 'Waiting for at least 1 more player…'}
                </button>
                <button className="btn btn-ghost w-full !py-2 text-sm text-red-300" onClick={() => setConfirm('close')}>Close room</button>
              </>
            ) : (
              <>
                <button className={`btn w-full text-lg ${me?.ready ? 'btn-ghost' : 'btn-green'}`} disabled={busy} aria-pressed={!!me?.ready} onClick={() => act({ type: 'ready', ready: !me?.ready })}>
                  {me?.ready ? 'Ready — tap to cancel' : "I'm ready!"}
                </button>
                <p className="text-center text-sm text-muted">Waiting for the host to start the game…</p>
              </>
            )}
          </div>
        </section>

        <div className="space-y-6">
          <section className="panel settings-panel">
            <h2 className="panel-heading"><Icon name="settings"/> Game settings {!isHost && <span className="text-xs font-normal text-muted">(host only)</span>}</h2>
            <p className="mb-3 text-xs text-muted">Defaults follow the official rules.</p>
            <div className="space-y-3 text-sm">
              <Toggle label="7 swaps hands · 0 passes hands" hint="Official No Mercy rule" value={S.sevenZero} disabled={!isHost || busy} onChange={(v) => set({ sevenZero: v })} />
              <Toggle label="Stack draw cards" hint="Equal or higher penalty stacks" value={S.stacking} disabled={!isHost || busy} onChange={(v) => set({ stacking: v })} />
              <Select label="Mercy limit (knocked out at)" value={S.mercyLimit} disabled={!isHost || busy} options={[[15, '15 cards'], [20, '20 cards'], [25, '25 cards (official)'], [30, '30 cards'], [35, '35 cards']]} onChange={(v) => set({ mercyLimit: v })} />
              <Select label="Starting hand" value={S.handSize} disabled={!isHost || busy} options={[[5, '5 cards'], [7, '7 cards (official)'], [10, '10 cards']]} onChange={(v) => set({ handSize: v })} />
              <Select label="Missed-UNO penalty" value={S.unoPenalty} disabled={!isHost || busy} options={[[0, 'None'], [2, 'Draw 2 (official)'], [4, 'Draw 4']]} onChange={(v) => set({ unoPenalty: v })} />
              <Select label="Scoring" value={S.scoreTarget} disabled={!isHost || busy} options={[[0, 'Single round'], [500, 'First to 500 points'], [1000, 'First to 1000 (official)']]} onChange={(v) => set({ scoreTarget: v })} />
            </div>
          </section>

          {(view.history.length > 0 || view.players.some((p) => p.games > 0)) && (
            <section className="panel settings-panel">
              <h2 className="panel-heading"><Icon name="trophy"/> Room stats</h2>
              <div className="stats-scroll"><table className="stats-table">
                <thead className="text-left text-xs uppercase text-muted">
                  <tr><th className="pb-1">Player</th><th>Wins</th><th>Games</th><th>Pts</th><th title="Times knocked out">KO</th></tr>
                </thead>
                <tbody>
                  {[...view.players].sort((a, b) => b.wins - a.wins || b.points - a.points).map((p) => (
                    <tr key={p.id} className="border-t border-white/5">
                      <td className="py-1.5 font-semibold">{p.nickname}</td><td>{p.wins}</td><td>{p.games}</td><td>{p.points}</td><td>{p.knockouts}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              {view.history.length > 0 && (
                <p className="mt-3 text-xs text-muted">Last round: <b className="text-white/80">{view.history[0].winner}</b> won (+{view.history[0].points} pts)</p>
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
        {hint && <div className="text-xs text-muted">{hint}</div>}
      </div>
      <button role="switch" aria-checked={value} aria-label={label} disabled={disabled} onClick={() => onChange(!value)} className={`switch ${value ? 'switch-on' : ''}`}>
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

function Select({ label, value, options, disabled, onChange }: { label: string; value: number; options: [number, string][]; disabled: boolean; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="font-semibold">{label}</span>
      <select disabled={disabled} value={value} onChange={(e) => onChange(Number(e.target.value))} className="select">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
