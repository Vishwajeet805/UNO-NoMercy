import { boolean, integer, jsonb, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { Settings } from '../engine/types';

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const rooms = pgTable('rooms', {
  code: text('code').primaryKey(),
  hostId: uuid('host_id'),
  status: text('status').notNull().default('lobby'),
  settings: jsonb('settings').$type<Settings>().notNull(),
  rev: integer('rev').notNull().default(0),
  createdAt: ts('created_at').notNull().defaultNow(),
  lastActivity: ts('last_activity').notNull().defaultNow(),
});

export const players = pgTable('players', {
  id: uuid('id').primaryKey().defaultRandom(),
  roomCode: text('room_code').notNull(),
  nickname: text('nickname').notNull(),
  tokenHash: text('token_hash').notNull(),
  seat: integer('seat').notNull(),
  ready: boolean('ready').notNull().default(false),
  isHost: boolean('is_host').notNull().default(false),
  left: boolean('left').notNull().default(false),
  joinedAt: ts('joined_at').notNull().defaultNow(),
  lastSeen: ts('last_seen').notNull().defaultNow(),
});

export const games = pgTable('games', {
  id: uuid('id').primaryKey().defaultRandom(),
  roomCode: text('room_code').notNull(),
  state: jsonb('state').notNull(),
  status: text('status').notNull().default('active'),
  round: integer('round').notNull().default(1),
  startedAt: ts('started_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  endedAt: ts('ended_at'),
});

export const gameHistory = pgTable('game_history', {
  id: serial('id').primaryKey(),
  roomCode: text('room_code').notNull(),
  gameId: uuid('game_id'),
  round: integer('round').notNull(),
  winnerName: text('winner_name').notNull(),
  points: integer('points').notNull().default(0),
  playerCount: integer('player_count').notNull(),
  summary: jsonb('summary'),
  finishedAt: ts('finished_at').notNull().defaultNow(),
});

export const playerStats = pgTable('player_stats', {
  playerId: uuid('player_id').primaryKey(),
  roomCode: text('room_code').notNull(),
  nickname: text('nickname').notNull(),
  gamesPlayed: integer('games_played').notNull().default(0),
  wins: integer('wins').notNull().default(0),
  points: integer('points').notNull().default(0),
  knockouts: integer('knockouts').notNull().default(0),
});
