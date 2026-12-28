/** Server-render smoke coverage. No DB, browser or additional dependencies. */
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameTable } from '../src/components/GameTable';
import { Lobby } from '../src/components/Lobby';
import { newGame, viewFor } from '../src/lib/engine/engine';
import { DEFAULT_SETTINGS } from '../src/lib/engine/types';
import type { RoomView } from '../src/lib/api-types';

const noop = async () => true;
const notify = () => {};
const settings = {...DEFAULT_SETTINGS, scoreTarget:500};
for (let count=2; count<=6; count++) {
  const players=Array.from({length:count},(_,i)=>({
    id:`p${i}`, nickname:`Player ${i+1}`, ready:true, isHost:i===0,
    connected:true, seat:i, games:2,wins:1,points:0,knockouts:0,
  }));
  const state = newGame({players: players.map(p=>({id:p.id,name:p.nickname})),settings});
  const view: RoomView={code:'ARENA2',status:'lobby',hostId:'p0',settings,rev:1,players,me:{id:'p0',isHost:true},game:null,history:[],idleMs:0,currentConnected:true};
  const lobby=renderToStaticMarkup(<Lobby view={view} act={noop} notify={notify}/>);
  assert.match(lobby,/Gather your crew/);
  assert.match(lobby,/Room code/);
  assert.equal((lobby.match(/class="player-row empty-seat"/g)||[]).length,6-count);
  assert.match(lobby,/Start Game/);
  const current=state.players[state.cur].id;
  view.status='playing';view.me={id:current,isHost:current==='p0'};view.game=viewFor(state,current);
  const table=renderToStaticMarkup(<GameTable view={view} act={noop} notify={notify} pendingAction={null}/>);
  assert.equal((table.match(/class="opponent-seat"/g)||[]).length,count-1);
  assert.equal((table.match(/<button type="button" aria-label="[^"]+" aria-disabled=/g)||[]).length,settings.handSize);
  assert.match(table,/Your hand/);
  assert.match(table,/Draw pile,/);
  assert.match(table,/Clockwise/);
  assert.match(table,/Your turn/);
  view.game.phase='over';view.game.winner=current;
  const result=renderToStaticMarkup(<GameTable view={view} act={noop} notify={notify} pendingAction={null}/>);
  assert.match(result,/YOU WIN!/);
  assert.match(result,/role="dialog"/);
  console.log(`PASS ${count} players: lobby, seats, live table, hand, round result`);
}
