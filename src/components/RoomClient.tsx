'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Logo } from './Logo';
import { Lobby } from './Lobby';
import { GameTable } from './GameTable';
import { ApiFail, Session, api, clearSession, loadSession, saveSession, savedNick } from '@/lib/client';
import { sfx } from '@/lib/sound';
import { RoomSync } from '@/lib/room-sync';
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
  const syncRef = useRef<RoomSync | null>(null);
  const actionController = useRef<AbortController | null>(null);
  const connected = useRef(false);
  const actionInFlight = useRef(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((m: string) => {
    setNotice(m);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 3600);
  }, []);

  useEffect(() => setSession(loadSession(code)), [code]);

  // Polls and actions share a revision gate. A poll started before a move
  // cannot roll back the move, even if its response arrives late.
  useEffect(() => {
    if (!session || gone) return;
    connected.current = false;
    const sync = new RoomSync({
      read: (rev, force, signal) => api<StateResponse>(
        `/api/rooms/${code}/state?rev=${rev ?? ''}${force ? '&force=1' : ''}`,
        { token: session.token, signal },
      ),
      onView: setView,
      onHealthy: () => { connected.current = true; setOffline(false); },
      onFailure: (error) => {
        connected.current = false;
        if (error instanceof ApiFail && (error.status === 401 || error.status === 404)) {
          clearSession(code);
          setGone(error.status === 404 ? 'notfound' : 'removed');
          return false;
        }
        setOffline(true);
        return true;
      },
      hidden: () => document.hidden,
    });
    syncRef.current = sync;
    sync.wake();
    const wake = () => { if (!document.hidden) sync.wake(); };
    const disconnected = () => { connected.current = false; setOffline(true); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', disconnected);
    return () => {
      sync.stop();
      if (syncRef.current === sync) syncRef.current = null;
      actionController.current?.abort();
      connected.current = false;
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', disconnected);
    };
  }, [session, code, gone]);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  useEffect(() => {
    if (view?.status === 'closed') setGone('closed');
  }, [view?.status]);

  const act: ActFn = useCallback(
    async (action) => {
      const sync = syncRef.current;
      if (!session || !sync || actionInFlight.current) return false;
      if (!connected.current) { notify('Reconnecting — wait for the latest game state.'); return false; }
      const controller = new AbortController();
      actionController.current = controller;
      sync.pause();
      let forceRefresh = false;
      let terminal = false;
      const actionStartedAt = performance.now();
      actionInFlight.current = true;
      setPendingAction(String(action.type ?? 'action'));
      try {
        const r = await api<{ view: RoomView }>(`/api/rooms/${code}/action`, { token: session.token, body: action, signal: controller.signal });
        if (syncRef.current !== sync || controller.signal.aborted) return false;
        if (!r?.view || !Number.isSafeInteger(r.view.rev)) throw new ApiFail(0, 'Invalid move response.');
        sync.accept(r.view);
        connected.current = true;
        setOffline(false);
        reportActionMetric(String(action.type ?? 'unknown'), actionStartedAt, true, 200);
        if (action.type === 'leave') {
          terminal = true; sync.stop();
          clearSession(code);
          router.push('/');
        }
        return true;
      } catch (e) {
        if (syncRef.current !== sync) return false;
        reportActionMetric(String(action.type ?? 'unknown'), actionStartedAt, false, e instanceof ApiFail ? e.status : 0);
        if (e instanceof ApiFail) {
          if (e.status === 401 || e.status === 404) {
            terminal = true; sync.stop();
            clearSession(code);
            setGone(e.status === 404 ? 'notfound' : 'removed');
          } else if (e.status === 0 || e.status >= 500) {
            // A failed response doesn't prove the move failed on the server.
            // Never resend it: force a state refresh before accepting another.
            forceRefresh = true;
            connected.current = false;
            setOffline(true);
            notify('Move not confirmed. Resyncing with the server…');
          } else {
            forceRefresh = true;
            sfx.error();
            notify(e.message);
          }
        } else { forceRefresh = true; connected.current = false; setOffline(true); notify('Move not confirmed. Resyncing…'); }
        return false;
      } finally {
        actionInFlight.current = false;
        actionController.current = null;
        if (syncRef.current === sync) {
          setPendingAction(null);
          if (!terminal) sync.resume(forceRefresh);
        }
      }
    },
    [session, code, router, notify],
  );

  if (session === undefined) return <Center>Loading…</Center>;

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
            <button className="btn btn-yellow" onClick={() => { setGone(null); setSession(null); setView(null); setOffline(false); }}>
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
          setSession(s);
        }}
      />
    );
  }

  if (!view) return <Center><span role="status">{offline ? 'Connection interrupted. Reconnecting…' : 'Joining room'} <b className="font-mono">{code}</b></span></Center>;

  return (
    <>
      {view.status === 'playing' && view.game ? (
        <GameTable view={view} act={act} notify={notify} pendingAction={pendingAction ?? (offline ? 'reconnecting' : null)} />
      ) : (
        <Lobby view={view} act={act} notify={notify} />
      )}
      {offline && (
        <div role="status" className="fixed left-1/2 top-3 z-[90] -translate-x-1/2 rounded-full bg-yellow-500 px-4 py-1.5 text-sm font-bold text-black shadow-lg">
          Reconnecting…
        </div>
      )}
      {notice && (
        <div className="fixed bottom-24 left-1/2 z-[90] max-w-[92vw] -translate-x-1/2 animate-slideUp rounded-2xl bg-white px-4 py-2.5 text-center text-sm font-bold text-black shadow-2xl" role="status">
          {notice}
        </div>
      )}
    </>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-[100dvh] flex-col items-center justify-center px-4 text-center text-white/90">{children}</main>;
}

function JoinGate({ code, onJoined }: { code: string; onJoined: (s: Session) => void }) {
  const [info, setInfo] = useState<PublicRoomInfo | null | 'none'>(null);
  const [nick, setNick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => setNick(savedNick()), []);
  useEffect(() => {
    api<PublicRoomInfo>(`/api/rooms/${code}`).then(setInfo).catch(() => setInfo('none'));
  }, [code]);

  async function join() {
    setErr('');
    if (busy) return;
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

  const blocked = info === 'none' || (info && info.status !== 'lobby');
  return (
    <Center>
      <Logo size="lg" />
      <div className="panel mt-8 w-full max-w-sm p-6 text-left">
        {info === null && <p className="text-center text-white/60">Looking for room {code}…</p>}
        {info === 'none' && <p className="text-center text-red-400">Room <b className="font-mono">{code}</b> doesn’t exist or has expired.</p>}
        {info && info !== 'none' && (
          <>
            <p className="text-center text-white/70">
              <b className="text-white">{info.hostName ?? 'Someone'}</b> invited you to room <b className="font-mono text-uno-yellow">{code}</b>
            </p>
            <p className="mt-1 text-center text-sm text-white/50">{info.playerCount}/{info.maxPlayers} players</p>
            {info.status !== 'lobby' ? (
              <p className="mt-4 text-center text-red-400">{info.status === 'closed' ? 'This room is closed.' : 'This game has already started. If you were playing, open the link on the device you joined from.'}</p>
            ) : (
              <>
                <label className="mt-5 block text-xs font-bold uppercase tracking-wider text-white/60" htmlFor="jn">Your nickname</label>
                <input id="jn" autoFocus className="input mt-1" maxLength={16} value={nick} placeholder="Enter a nickname" onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && join()} />
                <button className="btn btn-primary mt-4 w-full text-lg" onClick={join} disabled={busy}>{busy ? 'Joining…' : 'Join Game'}</button>
              </>
            )}
          </>
        )}
        {err && <p className="mt-3 text-center text-red-400" role="alert">{err}</p>}
      </div>
      {blocked && <Link href="/" className="btn btn-ghost mt-5">Back to home</Link>}
    </Center>
  );
}
