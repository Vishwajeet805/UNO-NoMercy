import type { GameView, Settings } from './engine/types';

export interface LobbyPlayer {
  id: string;
  nickname: string;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  seat: number;
  games: number;
  wins: number;
  points: number;
  knockouts: number;
}

export interface HistoryItem {
  round: number;
  winner: string;
  points: number;
  at: string;
}

export interface RoomView {
  code: string;
  status: 'lobby' | 'playing' | 'closed';
  hostId: string | null;
  settings: Settings;
  rev: number;
  players: LobbyPlayer[];
  me: { id: string; isHost: boolean };
  game: GameView | null;
  gameId?: string; // stable public round identity, optional for older fixtures
  history: HistoryItem[];
  idleMs: number; // ms since the game last changed (lets the host nudge a stuck player)
  currentConnected: boolean;
}

export type StateResponse = { unchanged: true; rev: number } | { unchanged?: false; view: RoomView };

export interface PublicRoomInfo {
  code: string;
  status: 'lobby' | 'playing' | 'closed';
  playerCount: number;
  maxPlayers: number;
  hostName: string | null;
}
