'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { Icon } from '@/components/Icon';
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
  const [joinErr, setJoinErr] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [info, setInfo] = useState<PublicRoomInfo | null | 'none'>(null);

  useEffect(() => setNick(savedNick()), []);

  useEffect(() => {
    const c = code.trim().toUpperCase();
    setInfo(null);
    setLookupBusy(c.length === 6);
    if (c.length !== 6) return;
    let dead = false;
    api<PublicRoomInfo>(`/api/rooms/${c}`)
      .then((r) => !dead && setInfo(r))
      .catch((e) => { if (!dead) { if (e instanceof ApiFail && e.status === 404) setInfo('none'); else setJoinErr('Could not check this room. You can try joining again.'); } })
      .finally(() => !dead && setLookupBusy(false));
    return () => { dead = true; };
  }, [code]);

  async function create() {
    if (busy) return;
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
    setJoinErr('');
    if (c.length !== 6) return setJoinErr('Room codes are 6 characters.');
    router.push(`/room/${c}`);
  }

  return (
    <main className="home-shell" id="main-content">
      <header className="site-header">
        <Logo size="sm"/>
        <nav aria-label="Main navigation"><a href="#play">Play now</a><a href="#rules"><Icon name="book" size={18}/> Rules</a></nav>
      </header>
      <section className="home-hero" id="play">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot"/> PRIVATE MULTIPLAYER · 2–6 PLAYERS</p>
          <h1>Play harder.<br/><span>Show no mercy.</span></h1>
          <p className="hero-subtitle">A fast, chaotic card game for friends. Make a private room, share the invite, and see who survives.</p>
          <div className="hero-illustration" aria-hidden="true">
            <div className="hero-orbit"/>
            <UnoCard card={demo(14,'skipAll','green')} size="xl" className="hero-card card-a"/>
            <UnoCard card={demo(13,'wild10',null)} size="xl" className="hero-card card-b"/>
            <UnoCard card={demo(15,'draw4','red')} size="xl" className="hero-card card-c"/>
            <UnoCard card={demo(16,'number','blue',7)} size="xl" className="hero-card card-d"/>
            <div className="hero-stamp"><Icon name="bolt" size={24}/> NO MERCY</div>
          </div>
          <div className="hero-meta"><span><Icon name="users" size={18}/> 2–6 friends</span><span><Icon name="check" size={18}/> No accounts</span><span><Icon name="wifi" size={18}/> Browser play</span></div>
        </div>
        <div className="entry-panel">
          <div className="entry-title"><span className="eyebrow">PLAY WITH FRIENDS</span><h2>Get in the game.</h2></div>
          <form className="entry-form" onSubmit={e=>{e.preventDefault();void create();}}>
            <label htmlFor="nick">Your nickname</label>
            <input id="nick" className="input" maxLength={16} autoComplete="nickname" placeholder="Enter nickname" value={nick} onChange={e=>{setNick(e.target.value);setErr('');}} aria-invalid={!!err} aria-describedby={err?'create-error':undefined}/>
            {err&&<p id="create-error" className="field-error" role="alert"><Icon name="warning" size={16}/>{err}</p>}
            <button type="submit" className="btn btn-primary w-full" disabled={busy} aria-busy={busy}>{busy?'Creating…':'Create Room'}<Icon name="arrow"/></button>
            <p className="helper">Start a private game and invite your friends.</p>
          </form>
          <div className="entry-divider"><span>OR JOIN A ROOM</span></div>
          <form className="entry-form" onSubmit={e=>{e.preventDefault();join();}}>
            <label htmlFor="code">Room code</label>
            <input id="code" className="input code-input" maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABC123" value={code} onChange={e=>{setCode(e.target.value.replace(/[^a-zA-Z0-9]/g,'').toUpperCase());setJoinErr('');}} aria-invalid={!!joinErr||info==='none'} aria-describedby="room-lookup"/>
            <div id="room-lookup" className="room-lookup" role="status">
              {lookupBusy?'Checking room…':info==='none'?'No room with that code.':info?info.status==='closed'?'This room has been closed.':`${info.hostName??'Friend'}’s room · ${info.playerCount}/${info.maxPlayers} players · ${info.status==='lobby'?'waiting in lobby':'game in progress'}`:'Enter the six-character invite code.'}
            </div>
            {joinErr&&<p className="field-error" role="alert">{joinErr}</p>}
            <button type="submit" className="btn btn-secondary w-full">Join Room<Icon name="arrow"/></button>
          </form>
        </div>
      </section>
      <section className="how-section" aria-labelledby="how-title">
        <div className="section-title"><h2 id="how-title">Four moves to start.</h2><p>Invite. Deal. Survive.</p></div>
        <ol className="steps">
          {[
            ['1','Create','Set your nickname and open a private room.'],
            ['2','Invite','Share the room link or code with friends.'],
            ['3','Start','Host starts with 2–6 players; each gets 7 cards by default.'],
            ['4','Survive','Empty your hand or be last standing.'],
          ].map(([n,t,d])=><li key={n}><span className="step-no">{n}</span><h3>{t}</h3><p>{d}</p></li>)}
        </ol>
      </section>
      <section className="rules-section" id="rules" aria-labelledby="rules-title">
        <div className="section-title"><div><p className="eyebrow">KNOW THE TABLE</p><h2 id="rules-title">Every card changes the game.</h2></div><p>Match the active color, number or symbol. Draw when you can’t play. Stack a penalty or take it.</p></div>
        <div className="rules-grid">{RULES.map(r=><article key={r.title} className="rule-item"><UnoCard card={r.card} size="md"/><div><h3>{r.title}</h3><p>{r.text}</p></div></article>)}</div>
        <div className="rule-notes">
          <p><Icon name="warning"/><span><b>Mercy limit:</b> reach the configured hand size (25 by default) and you’re out.</span></p>
          <p><Icon name="bolt"/><span><b>One card left:</b> call UNO before you’re caught; default penalty is drawing 2 cards.</span></p>
          <p><Icon name="trophy"/><span><b>Winning:</b> empty your hand or be the last player standing.</span></p>
          <p><Icon name="wifi"/><span><b>Disconnected?</b> reopen the invite link on your original device.</span></p>
        </div>
      </section>
      <footer className="site-footer"><Logo size="sm"/><p>Independent fan project. UNO® is a trademark of Mattel. Not affiliated with or endorsed by Mattel.</p></footer>
    </main>
  );
}
