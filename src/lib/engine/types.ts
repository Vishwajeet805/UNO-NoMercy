// Shared types + pure helpers. No Node-only imports here: this file is bundled into the browser.

export const COLORS = ['red', 'yellow', 'green', 'blue'] as const;
export type Color = (typeof COLORS)[number];

export type Kind =
  | 'number'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'draw4'
  | 'skipAll'
  | 'discardAll'
  | 'wildRev4'
  | 'wild6'
  | 'wild10'
  | 'roulette';

export interface Card {
  id: number;
  kind: Kind;
  color: Color | null; // null for wild cards
  value: number | null; // only for number cards
}

export interface Settings {
  sevenZero: boolean; // official: 7 swaps hands, 0 passes hands
  stacking: boolean; // official: draw cards stack with equal or higher value
  mercyLimit: number; // official: 25
  handSize: number; // official: 7
  unoPenalty: number; // official: 2
  scoreTarget: number; // 0 = single round; official optional scoring = 1000
}

export const DEFAULT_SETTINGS: Settings = {
  sevenZero: true,
  stacking: true,
  mercyLimit: 25,
  handSize: 7,
  unoPenalty: 2,
  scoreTarget: 0,
};

export const WILD_KINDS: Kind[] = ['wildRev4', 'wild6', 'wild10', 'roulette'];

export function isWild(c: Card): boolean {
  return c.color === null;
}

/** Penalty value of a draw card, 0 for everything else. */
export function drawValue(c: Card): number {
  switch (c.kind) {
    case 'draw2':
      return 2;
    case 'draw4':
    case 'wildRev4':
      return 4;
    case 'wild6':
      return 6;
    case 'wild10':
      return 10;
    default:
      return 0;
  }
}

export function cardPoints(c: Card): number {
  if (c.kind === 'number') return c.value ?? 0;
  return isWild(c) ? 50 : 20;
}

export function cardLabel(c: Card): string {
  switch (c.kind) {
    case 'number':
      return String(c.value);
    case 'skip':
      return 'Skip';
    case 'reverse':
      return 'Reverse';
    case 'draw2':
      return '+2';
    case 'draw4':
      return '+4';
    case 'skipAll':
      return 'Skip All';
    case 'discardAll':
      return 'Discard All';
    case 'wildRev4':
      return 'Rev +4';
    case 'wild6':
      return '+6';
    case 'wild10':
      return '+10';
    case 'roulette':
      return 'Roulette';
  }
}

export type Phase = 'play' | 'roulette' | 'over' | 'matchOver';

/** Public visual metadata. Transfers contain seat IDs only, never card IDs
 * or private hand contents. Older stored events can omit this field. */
export type HandTransfer = { from: string; to: string };
export type GameMotion =
  | { kind: 'swap' | 'rotate'; transfers: HandTransfer[] }
  | { kind: 'stack'; added: number; total: number }
  | { kind: 'penalty-draw'; count: number; player: string };

export interface GameEvent {
  n: number;
  type: string;
  text: string;
  player?: string;
  card?: Card;
  motion?: GameMotion;
}

export interface PublicPlayer {
  id: string;
  name: string;
  count: number;
  eliminated: boolean;
  unoCalled: boolean;
  score: number;
  isCurrent: boolean;
}

/** What one specific player is allowed to see. Other players' hands never appear here. */
export interface GameView {
  me: {
    id: string;
    hand: Card[];
    playable: number[];
    canDraw: boolean;
    mustChooseRouletteColor: boolean;
    eliminated: boolean;
  };
  players: PublicPlayer[];
  top: Card;
  color: Color;
  dir: 1 | -1;
  pending: number;
  pendingMin: number;
  drawCount: number;
  phase: Phase;
  rouletteTarget: string | null;
  winner: string | null;
  unoVuln: string | null;
  round: number;
  turn: number;
  settings: Settings;
  events: GameEvent[];
  roundPoints: number;
}
