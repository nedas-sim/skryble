export interface GameSettings {
  rounds: number;
  turnDuration: number;
  wordsPerPlayer: number;
}

export interface Player {
  id: string;
  name: string;
  score: number;
  hasSubmittedWords: boolean;
  isConnected: boolean;
}

export interface CurrentTurn {
  drawerId: string;
  drawerName: string;
  myWord?: string;
  hint: string;
  round: number;
  turnIndex: number;
  startedAt: number;
  turnDuration: number;
  totalRounds: number;
}

export interface ChatMessage {
  id: string;
  type: 'chat' | 'correct-guess' | 'own-word-guess' | 'system';
  playerId?: string;
  playerName?: string;
  message?: string;
  points?: number;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  playerName: string;
  score: number;
}

export type GamePhase = 'lobby' | 'inProgress' | 'ended';

export interface GameState {
  myPlayerId: string;
  myPlayerName: string;
  roomCode: string;
  isHost: boolean;
  phase: GamePhase;
  settings: GameSettings;
  players: Player[];
  currentTurn?: CurrentTurn;
  chatMessages: ChatMessage[];
  guessedCorrectlyThisTurn: boolean;
  turnEverStarted: boolean;
  leaderboard?: LeaderboardEntry[];
  error?: string;
}

export interface StrokeSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
  size: number;
  tool: 'brush' | 'eraser';
}
