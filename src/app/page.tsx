'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { UnoCard } from '@/components/UnoCard';
import { ApiFail, api, saveSession, savedNick } from '@/lib/client';
import type { PublicRoomInfo } from '@/lib/api-types';
import type { Card } from '@/lib/engine/types';

const demo = (id: number, kind: Card['kind'], color: Card['color'], value: number | null = null): Card => ({ id, kind, color, value });

const RULES: { card: Card; title: string; text: string }[] = [
  { card: demo(1, 'draw2', 'red'), title: 'Draw 2 / Draw 4', text: 'Next player draws — or stacks an equal-or-bigger draw card onto it. The penalty snowballs.' },
  { card: demo(2, 'wild6', null), title: 'Wild Draw 6 / 10', text: 'Pick a colour and hit the next player with +6 or +10. Stackable on anything smaller or equal.' },
  { card: demo(3, 'wildRev4', null), title: 'Wild Reverse +4', text: 'Reverses direction, picks the colour and sends +4 the other way. In a 2-player game it bounces back to you.' },
  { card: demo(4, 'roulette', null), title: 'Color Roulette', text: 'Next player names a colour, then flips cards until it appears — and keeps every one. Turn lost.' },
  { card: demo(5, 'discardAll', 'blue'), title: 'Discard All', text: 'Dump every card of that colour from your hand in one go.' },
  { card: demo(6, 'skipAll', 'green'), title: 'Skip Everyone', text: 'Everyone else is skipped — you play again.' },
  { card: demo(7, 'number', 'yellow', 7), title: '7 swaps · 0 passes', text: 'Play a 7 to swap hands with anyone. Play a 0 and every hand moves one seat along. (Host can switch off.)' },
  { card: demo(8, 'skip', 'red'), title: 'Skip & Reverse', text: 'Classic: Skip loses a turn; Reverse flips direction (acts as a Skip with 2 players).' },
];

export default function Home() {
  const router = useRouter();
  const [nick, setNick] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState<PublicRoomInfo | null | 'none'>(null);

  useEffect(() => setNick(savedNick()), []);

  useEffect(() => {
    const c = code.trim().toUpperCase();
    setInfo(null);
    if (c.length !== 6) return;
    let dead = false;
    api<PublicRoomInfo>(`/api/rooms/${c}`)
      .then((r) => !dead && setInfo(r))
      .catch(() => !dead && setInfo('none'));
    return () => { dead = true; };
  }, [code]);

  async function create() {
    setErr('');
    if (!nick.trim()) return setErr('Enter a nickname first.');
    setBusy(true);
    try {
      const r = await api<{ code: string; token: string; playerId: string }>('/api/rooms', { body: { nickname: nick } });
      saveSession(r.code, { token: r.token, playerId: r.playerId, nickname: nick.trim() });
      router.push(`/room/${r.code}`);
    } catch (e) {
      setErr(e instanceof ApiFail ? e.message : 'Could not create the room.');
      setBusy(false);
    }
  }

  function join() {
    const c = code.trim().toUpperCase();
    if (c.length !== 6) return setErr('Room codes are 6 characters.');
    router.push(`/room/${c}`);
  }

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:pt-16">
      <section className="relative text-center">
        <div className="pointer-events-none absolute inset-x-0 -top-6 hidden justify-between px-2 opacity-90 md:flex">
          <UnoCard card={demo(13, 'roulette', null)} size="lg" className="-rotate-12 translate-y-24 animate-floaty [animation-delay:1s]" />
          <UnoCard card={demo(14, 'skipAll', 'green')} size="lg" className="rotate-12 translate-y-24 animate-floaty [animation-delay:.3s]" />
        </div>
        <Logo />
        <p className="mx-auto mt-6 max-w-xl text-lg text-white/75">
          The cruellest card game, online. Make a private room, send the link to your friends and play in seconds —
          <span className="text-white"> no accounts, no downloads.</span>
        </p>
      </section>

      <section className="mx-auto mt-10 grid max-w-4xl gap-5 md:grid-cols-2">
        <div className="panel p-6">
          <h2 className="text-xl font-extrabold">Create a room</h2>
          <p className="mt-1 text-sm text-white/60">You become the host and get an invite link to share.</p>
          <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-white/60" htmlFor="nick">Your nickname</label>
          <input id="nick" className="input mt-1" maxLength={16} placeholder="e.g. Vishwajeet" value={nick} onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
          <button className="btn btn-primary mt-5 w-full text-lg" onClick={create} disabled={busy}>
            {busy ? 'Creating…' : 'Create Room'}
          </button>
        </div>
        <div className="panel p-6">
          <h2 className="text-xl font-extrabold">Join a room</h2>
          <p className="mt-1 text-sm text-white/60">Got a code? Or just open the link your friend sent.</p>
          <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-white/60" htmlFor="code">Room code</label>
          <input id="code" className="input mt-1 text-center font-mono text-2xl font-bold uppercase tracking-[.4em]" maxLength={6} placeholder="ABC123" value={code} onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && join()} />
          <div className="mt-2 h-6 text-sm">
            {info && info !== 'none' && (
              <span className="text-uno-yellow">
                {info.status === 'closed' ? 'This room has been closed.' : `${info.hostName}’s room · ${info.playerCount}/${info.maxPlayers} players · ${info.status === 'lobby' ? 'waiting in lobby' : 'game in progress'}`}
              </span>
            )}
            {info === 'none' && <span className="text-red-400">No room with that code.</span>}
          </div>
          <button className="btn btn-yellow mt-2 w-full text-lg" onClick={join}>Join Room</button>
        </div>
        {err && <p className="text-center text-red-400 md:col-span-2" role="alert">{err}</p>}
      </section>

      <section className="mt-20">
        <h2 className="text-center text-3xl font-black italic">How to play</h2>
        <ol className="mx-auto mt-8 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['1', 'Create', 'Hit Create Room, pick a nickname. A private room and invite link appear.'],
            ['2', 'Invite', 'Copy the link or share it on WhatsApp. Friends open it and type a nickname.'],
            ['3', 'Start', 'Host presses Start once 2–6 players are in the lobby. Everyone gets 7 cards.'],
            ['4', 'Survive', 'Empty your hand first. Reach 25 cards and you’re knocked out — no mercy!'],
          ].map(([n, t, d]) => (
            <li key={n} className="panel p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-uno-red text-xl font-black">{n}</div>
              <h3 className="mt-3 text-lg font-extrabold">{t}</h3>
              <p className="mt-1 text-sm text-white/65">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-20">
        <h2 className="text-center text-3xl font-black italic">Rules at a glance</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-white/60">
          Match the top card by colour, number or symbol. Can’t play? Draw until you can. Under a penalty? Stack a draw card worth the same or more — or swallow it. Hit the Mercy limit and you’re out.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {RULES.map((r) => (
            <div key={r.title} className="panel flex items-center gap-4 p-4">
              <UnoCard card={r.card} size="md" />
              <div>
                <h3 className="font-extrabold">{r.title}</h3>
                <p className="mt-1 text-sm text-white/65">{r.text}</p>
              </div>
            </div>
          ))}
        </div>
        <ul className="mx-auto mt-8 grid max-w-4xl gap-2 text-sm text-white/70 sm:grid-cols-2">
          <li className="panel px-4 py-3">⚠️ <b>Mercy rule:</b> 25+ cards in hand = knocked out (host can change the limit).</li>
          <li className="panel px-4 py-3">📣 <b>UNO!</b> Press UNO with one card left. Get caught and draw 2.</li>
          <li className="panel px-4 py-3">🏆 <b>Winning:</b> be first to empty your hand, or be the last player standing.</li>
          <li className="panel px-4 py-3">🔌 <b>Disconnected?</b> Reopen the link — you’ll slide straight back into your seat.</li>
        </ul>
      </section>

      <footer className="mt-20 text-center text-xs text-white/40">
        Fan-made for friends. UNO® is a trademark of Mattel. Not affiliated with or endorsed by Mattel.
      </footer>
    </main>
  );
}
