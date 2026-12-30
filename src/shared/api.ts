import type { SeasonChoice } from './seasons';
import type { Takeback } from './takeback';
import type { GameEvent, GameView, ScenarioId } from './types';

export interface SeatInfo {
  idx: number;
  name: string | null;
  color: string;
  claimed: boolean;
  online?: boolean;
  lastSeen: number | null;
  bot: 'easy' | 'medium' | 'hard' | null;
  /** Points visibles de tous, une fois la partie commencée. */
  points: number | null;
}

export interface RoomSummary {
  id: string;
  name: string;
  status: 'waiting' | 'playing' | 'ended';
  mode: 'live' | 'async';
  turnSeconds: number;
  board: 'random' | 'classic' | 'small';
  vp: number;
  dice: 'dice' | 'deck';
  scenario: ScenarioId | null;
  /** Protégé par un mot de passe. */
  locked: boolean;
  /** Extension Cités et Remparts. */
  ck: boolean;
  /** Variante Brume clémente. */
  gentle: boolean;
  /** Saison demandée ; au hasard, elle se découvre au départ. */
  season: SeasonChoice;
  seats: SeatInfo[];
  /** Une seule personne contre des bots : ni chrono, ni pause, ni notification. */
  solo: boolean;
  createdAt: number;
  updatedAt: number;
  /** Nom du joueur attendu, si la partie est en cours. */
  waitingFor: string[];
  turnNumber: number;
  paused: boolean;
  /** Fin du délai ; null en solo, où rien ne presse. */
  deadline: number | null;
  mySeat?: number | null;
  /** Partie terminée : celle qui la suit, si quelqu'un a relancé la table, et les joueurs déjà assis. */
  next: { id: string; status: 'waiting' | 'playing' | 'ended'; names: string[] } | null;
  /** Ce salon reprend la table d'une partie terminée. */
  rematch: boolean;
}

export interface ChatMessage {
  id: number;
  seat: number | null;
  author: string;
  text: string;
  at: number;
}

export interface StatePayload {
  view: GameView;
  events: GameEvent[];
  /** Mon dernier coup, s'il peut encore être annulé. */
  undo?: Takeback | null;
}

export interface ServerToClient {
  room: (r: RoomSummary) => void;
  state: (p: StatePayload) => void;
  chat: (m: ChatMessage) => void;
  chatHistory: (m: ChatMessage[]) => void;
  presence: (seats: number[]) => void;
}

export interface Ack {
  ok: boolean;
  error?: string;
}

export interface ClientToServer {
  action: (a: unknown, ack: (r: Ack) => void) => void;
  /** Annule mon dernier coup, tant qu'il n'a rien révélé. */
  undo: (ack: (r: Ack) => void) => void;
  chat: (text: string, ack: (r: Ack) => void) => void;
  /** La page est-elle à l'écran ? (sinon on prévient par notification push) */
  presence: (visible: boolean) => void;
  /** Pause d'une partie en direct, par n'importe quel joueur assis. */
  pause: (paused: boolean, ack: (r: Ack) => void) => void;
}
