'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Icon } from './Icon';
import { Logo } from './Logo';
import { NoticeContext } from './ui';
import { Lobby } from './Lobby';
import { GameTable } from './GameTable';
import { ApiFail, Session, api, clearSession, loadSession, saveSession, savedNick } from '@/lib/client';
import { sfx } from '@/lib/sound';
import type { PublicRoomInfo, RoomView, StateResponse } from '@/lib/api-types';

export type ActFn = (action: Record<string, unknown>) => Promise<boolean>;

function reportActionMetric(actionType: string, startedAt: number, ok: boolean, status: number) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('uno:game-action-metric', {
    detail: { actionType, durationMs: Math.round((performance.now() - startedAt) * 10) / 10, ok, status },
  }));
}

export default function RoomClient({ code }: { code: string }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [view, setView] = useState<RoomView | null>(null);
  const [gone, setGone] = useState<null | 'closed' | 'removed' | 'notfound'>(null);
  const [notice, setNotice] = useState('');
  const [offline, setOffline] = useState(false);
  const revRef = useRef<number | null>(null);
  const actionInFlight = useRef(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const lastFull = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((m: string) => {
    setNotice(m);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 3600);
  }, []);

  useEffect(() => setSession(loadSession(code)), [code]);

  // ----- polling loop (server is the single source of truth) -----
  useEffect(() => {
    if (!session) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        // Avoid competing with an in-flight move: its POST response contains
        // the authoritative state and will update the UI immediately.
        if (!actionInFlight.current) {
          const force = Date.now() - lastFull.current > 30_000;
          const q = `rev=${revRef.current ?? ''}${force ? '&force=1' : ''}`;
          const r = await api<StateResponse>(`/api/rooms/${code}/state?${q}`, { token: session.token });
          if (!stop && !actionInFlight.current) {
            if ('view' in r && r.view && (revRef.current === null || r.view.rev > revRef.current)) {
              setView(r.view);
              revRef.current = r.view.rev;
              lastFull.current = Date.now();
            }
            setOffline(false);
          }
        }
      } catch (e) {
        if (stop) return;
        if (e instanceof ApiFail && (e.status === 401 || e.status === 404)) {
          clearSession(code);
          setGone(e.status === 404 ? 'notfound' : 'removed');
          return;
        }
        setOffline(true);
      }
      if (!stop) timer = setTimeout(tick, document.hidden ? 4000 : 1000);
    };
    tick();
    const wake = () => !document.hidden && (lastFull.current = 0);
    document.addEventListener('visibilitychange', wake);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [session, code]);

  useEffect(() => {
    if (view?.status === 'closed') setGone('closed');
  }, [view?.status]);

  const act: ActFn = useCallback(
    async (action) => {
      if (!session || actionInFlight.current) return false;
      const actionStartedAt = performance.now();
      actionInFlight.current = true;
      setPendingAction(String(action.type ?? 'action'));
      try {
        const r = await api<{ view: RoomView }>(`/api/rooms/${code}/action`, { token: session.token, body: action });
        if (revRef.current === null || r.view.rev >= revRef.current) {
          setView(r.view);
          revRef.current = r.view.rev;
        }
        lastFull.current = Date.now();
        reportActionMetric(String(action.type ?? 'unknown'), actionStartedAt, true, 200);
        if (action.type === 'leave') {
          clearSession(code);
          router.push('/');
        }
        return true;
      } catch (e) {
        reportActionMetric(String(action.type ?? 'unknown'), actionStartedAt, false, e instanceof ApiFail ? e.status : 0);
        if (e instanceof ApiFail) {
          if (e.status === 401) {
            clearSession(code);
            setGone('removed');
          } else {
            sfx.error();
            notify(e.message);
          }
        } else notify('Something went wrong.');
        return false;
      } finally {
        actionInFlight.current = false;
        setPendingAction(null);
      }
    },
    [session, code, router, notify],
  );

  if (session === undefined) return <Center><Logo size="sm"/><div className="loading-indicator" role="status">Loading…</div></Center>;

  if (gone) {
    const msg = {
      closed: 'The host closed this room.',
      removed: 'You are no longer part of this room.',
      notfound: 'This room no longer exists (rooms expire after 24 hours of inactivity).',
    }[gone];
    return (
      <Center>
        <Logo size="sm" />
        <p className="mt-6 text-lg">{msg}</p>
        <div className="mt-6 flex justify-center gap-3">
          {gone === 'removed' && (
            <button className="btn btn-yellow" onClick={() => { setGone(null); setSession(null); revRef.current = null; setView(null); }}>
              Try joining again
            </button>
          )}
          <Link href="/" className="btn btn-primary">Back to home</Link>
        </div>
      </Center>
    );
  }

  if (!session) {
    return (
      <JoinGate
        code={code}
        onJoined={(s) => {
          saveSession(code, s);
          revRef.current = null;
          lastFull.current = 0;
          setSession(s);
        }}
      />
    );
  }

  if (!view) return <Center><Logo size="sm"/><div className="loading-indicator" role="status">{offline?"Connection lost — retrying…":`Joining room ${code}…`}</div><Link className="btn btn-ghost" href="/">Back to home</Link></Center>;

  return (
    <NoticeContext.Provider value={notice}>
      {view.status === 'playing' && view.game ? (
        <GameTable view={view} act={act} notify={notify} pendingAction={pendingAction} />
      ) : (
        <Lobby view={view} act={act} notify={notify} pendingAction={pendingAction} />
      )}
      {offline && (
        <div className="connection-notice" role="status">
          <Icon name="wifi" size={18}/> Reconnecting…
        </div>
      )}
      {notice && (
        <div className="notice-toast" role="status">
          {notice}
        </div>
      )}
    </NoticeContext.Provider>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <main className="center-shell" id="main-content">{children}</main>;
}

function JoinGate({ code, onJoined }: { code: string; onJoined: (s: Session) => void }) {
  const [info, setInfo] = useState<PublicRoomInfo | null | 'none' | 'network'>(null);
  const [nick, setNick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => setNick(savedNick()), []);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let canceled=false;
    setInfo(null);
    api<PublicRoomInfo>(`/api/rooms/${code}`).then(r=>{if(!canceled)setInfo(r)}).catch(e=>{if(!canceled)setInfo(e instanceof ApiFail&&e.status===404?'none':'network')});
    return ()=>{canceled=true};
  }, [code,retry]);

  async function join() {
    if (busy) return;
    setErr('');
    if (!nick.trim()) return setErr('Pick a nickname first.');
    setBusy(true);
    try {
      const r = await api<{ token: string; playerId: string }>(`/api/rooms/${code}/join`, { body: { nickname: nick } });
      sfx.unlock();
      onJoined({ token: r.token, playerId: r.playerId, nickname: nick.trim() });
    } catch (e) {
      setErr(e instanceof ApiFail ? e.message : 'Could not join.');
      setBusy(false);
    }
  }

  const blocked = info === 'none' || info === 'network' || (info && info.status !== 'lobby');
  return (
    <Center>
      <Logo size="lg" />
      <div className="panel join-panel">
        {info === null && <p className="text-center text-white/60">Looking for room {code}…</p>}
        {info === 'none' && <p className="text-center text-red-400">Room <b className="font-mono">{code}</b> doesn’t exist or has expired.</p>}
        {info === 'network' && <div role="alert"><p className="field-error">Could not connect to the room.</p><button className="btn btn-ghost w-full mt-3" onClick={()=>setRetry(x=>x+1)}>Retry</button></div>}
        {info && info !== 'none' && info !== 'network' && (
          <>
            <p className="text-center text-white/70">
              <b className="text-white">{info.hostName ?? 'Someone'}</b> invited you to room <b className="font-mono text-uno-yellow">{code}</b>
            </p>
            <p className="mt-1 text-center text-sm text-white/50">{info.playerCount}/{info.maxPlayers} players</p>
            {info.status !== 'lobby' ? (
              <p className="mt-4 text-center text-red-400">{info.status === 'closed' ? 'This room is closed.' : 'This game has already started. If you were playing, open the link on the device you joined from.'}</p>
            ) : (
              <form onSubmit={e=>{e.preventDefault();void join()}}>
                <label className="mt-5 block text-xs font-bold uppercase tracking-wider text-white/60" htmlFor="jn">Your nickname</label>
                <input id="jn" autoFocus className="input mt-1" maxLength={16} value={nick} placeholder="Enter a nickname" onChange={(e) => setNick(e.target.value)} aria-invalid={!!err} aria-describedby={err?"join-error":undefined} />
                <button className="btn btn-primary mt-4 w-full text-lg" type="submit" disabled={busy}>{busy ? 'Joining…' : 'Join Game'}</button>
              </form>
            )}
          </>
        )}
        {err && <p className="field-error mt-3" id="join-error" role="alert">{err}</p>}
      </div>
      {blocked && <Link href="/" className="btn btn-ghost mt-5">Back to home</Link>}
    </Center>
  );
}
