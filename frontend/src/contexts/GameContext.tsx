import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import * as signalR from '@microsoft/signalr';
import type { ChatMessage, GameSettings, GameState, LeaderboardEntry, Player, StrokeSegment } from '../types/game';

const HUB_URL = 'http://localhost:5000/hub';

const initialState: GameState = {
  myPlayerId: '',
  myPlayerName: '',
  roomCode: '',
  isHost: false,
  phase: 'lobby',
  settings: { rounds: 3, turnDuration: 80, wordsPerPlayer: 3 },
  players: [],
  chatMessages: [],
  guessedCorrectlyThisTurn: false,
  turnEverStarted: false,
};

type Action =
  | { type: 'ROOM_CREATED' | 'ROOM_JOINED'; payload: Omit<GameState, 'chatMessages' | 'currentTurn' | 'leaderboard' | 'guessedCorrectlyThisTurn' | 'turnEverStarted'> }
  | { type: 'PLAYER_JOINED'; payload: Player }
  | { type: 'PLAYER_LEFT'; payload: { playerId: string } }
  | { type: 'WORDS_SUBMITTED'; payload: { playerId: string; allSubmitted: boolean } }
  | { type: 'SETTINGS_UPDATED'; payload: { settings: GameSettings; players: Player[] } }
  | { type: 'GAME_STARTED'; payload: { totalRounds: number; turnDuration: number } }
  | { type: 'TURN_STARTED'; payload: { drawerId: string; drawerName: string; round: number; turnIndex: number; hint: string; turnDuration: number; totalRounds: number } }
  | { type: 'DRAWER_WORD'; payload: { word: string } }
  | { type: 'HINT_REVEALED'; payload: { hint: string } }
  | { type: 'GUESS_RESULT'; payload: { playerId: string; playerName: string; correct: boolean; ownWord: boolean; points: number } }
  | { type: 'CHAT_MESSAGE'; payload: { playerId: string; playerName: string; message: string; isGuess: boolean } }
  | { type: 'TURN_ENDED'; payload: { word: string; scores: { playerId: string; playerName: string; score: number }[] } }
  | { type: 'GAME_ENDED'; payload: { leaderboard: LeaderboardEntry[] } }
  | { type: 'LOBBY_RESET'; payload: { settings: GameSettings } }
  | { type: 'SET_ERROR'; payload: string }
  | { type: 'CLEAR_ERROR' };

function newMsg(partial: Omit<ChatMessage, 'id'>): ChatMessage {
  return { ...partial, id: crypto.randomUUID() };
}

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'ROOM_CREATED':
    case 'ROOM_JOINED':
      return { ...state, ...action.payload, chatMessages: [], phase: 'lobby' };

    case 'PLAYER_JOINED': {
      const exists = state.players.find(p => p.id === action.payload.id);
      const players = exists
        ? state.players.map(p => p.id === action.payload.id ? { ...p, isConnected: true } : p)
        : [...state.players, action.payload];
      return {
        ...state,
        players,
        chatMessages: [...state.chatMessages, newMsg({
          type: 'system',
          message: `${action.payload.name} joined the room`,
        })],
      };
    }

    case 'PLAYER_LEFT':
      return {
        ...state,
        players: state.players.map(p =>
          p.id === action.payload.playerId ? { ...p, isConnected: false } : p
        ),
        chatMessages: [...state.chatMessages, newMsg({
          type: 'system',
          message: `${state.players.find(p => p.id === action.payload.playerId)?.name ?? 'Someone'} left`,
        })],
      };

    case 'WORDS_SUBMITTED':
      return {
        ...state,
        players: state.players.map(p =>
          p.id === action.payload.playerId ? { ...p, hasSubmittedWords: true } : p
        ),
      };

    case 'SETTINGS_UPDATED':
      return {
        ...state,
        settings: action.payload.settings,
        players: action.payload.players,
      };

    case 'GAME_STARTED':
      return { ...state, phase: 'inProgress', chatMessages: [], guessedCorrectlyThisTurn: false, turnEverStarted: false };

    case 'TURN_STARTED':
      return {
        ...state,
        turnEverStarted: true,
        currentTurn: {
          drawerId: action.payload.drawerId,
          drawerName: action.payload.drawerName,
          hint: action.payload.hint,
          round: action.payload.round,
          turnIndex: action.payload.turnIndex,
          startedAt: Date.now(),
          turnDuration: action.payload.turnDuration,
          totalRounds: action.payload.totalRounds,
        },
        guessedCorrectlyThisTurn: false,
        chatMessages: [...state.chatMessages, newMsg({
          type: 'system',
          message: `Round ${action.payload.round}/${action.payload.totalRounds} — ${action.payload.drawerName} is drawing!`,
        })],
      };

    case 'DRAWER_WORD':
      if (!state.currentTurn) return state;
      return { ...state, currentTurn: { ...state.currentTurn, myWord: action.payload.word } };

    case 'HINT_REVEALED':
      if (!state.currentTurn) return state;
      return { ...state, currentTurn: { ...state.currentTurn, hint: action.payload.hint } };

    case 'GUESS_RESULT': {
      const { playerId, playerName, ownWord, points } = action.payload;
      const msg = ownWord
        ? newMsg({ type: 'own-word-guess', playerId, playerName, points, message: `${playerName} guessed their own word! (+${points} pts)` })
        : newMsg({ type: 'correct-guess', playerId, playerName, points, message: `${playerName} guessed correctly! (+${points} pts)` });
      return {
        ...state,
        guessedCorrectlyThisTurn: state.guessedCorrectlyThisTurn || playerId === state.myPlayerId,
        players: state.players.map(p => {
          if (p.id === playerId) return { ...p, score: p.score + points };
          const drawerBonus = state.currentTurn?.drawerId === p.id ? 10 : 0;
          return drawerBonus > 0 ? { ...p, score: p.score + drawerBonus } : p;
        }),
        chatMessages: [...state.chatMessages, msg],
      };
    }

    case 'CHAT_MESSAGE':
      return {
        ...state,
        chatMessages: [...state.chatMessages, newMsg({
          type: 'chat',
          playerId: action.payload.playerId,
          playerName: action.payload.playerName,
          message: action.payload.message,
        })],
      };

    case 'TURN_ENDED': {
      const updated = state.players.map(p => {
        const s = action.payload.scores.find(x => x.playerId === p.id);
        return s ? { ...p, score: s.score } : p;
      });
      return {
        ...state,
        players: updated,
        currentTurn: undefined,
        chatMessages: [...state.chatMessages, newMsg({
          type: 'system',
          message: `The word was: ${action.payload.word}`,
        })],
      };
    }

    case 'GAME_ENDED':
      return { ...state, phase: 'ended', leaderboard: action.payload.leaderboard };

    case 'LOBBY_RESET':
      return {
        ...state,
        phase: 'lobby',
        settings: action.payload.settings,
        currentTurn: undefined,
        leaderboard: undefined,
        chatMessages: [],
        guessedCorrectlyThisTurn: false,
        turnEverStarted: false,
        players: state.players.map(p => ({ ...p, score: 0, hasSubmittedWords: false })),
      };

    case 'SET_ERROR':
      return { ...state, error: action.payload };

    case 'CLEAR_ERROR':
      return { ...state, error: undefined };

    default:
      return state;
  }
}

interface GameContextValue {
  state: GameState;
  connected: boolean;
  createRoom: (displayName: string) => Promise<void>;
  joinRoom: (roomCode: string, displayName: string) => Promise<void>;
  submitWords: (words: string[]) => Promise<void>;
  updateSettings: (settings: GameSettings) => Promise<void>;
  startGame: () => Promise<void>;
  submitGuess: (guess: string) => Promise<void>;
  sendChatMessage: (message: string) => Promise<void>;
  drawStroke: (stroke: StrokeSegment) => Promise<void>;
  fillCanvas: (x: number, y: number, color: string) => Promise<void>;
  clearCanvas: () => Promise<void>;
  playAgain: () => Promise<void>;
  onStrokeReceived: (cb: (stroke: StrokeSegment) => void) => () => void;
  onFillReceived: (cb: (x: number, y: number, color: string) => void) => () => void;
  onCanvasCleared: (cb: () => void) => () => void;
  onTurnEnded: (cb: () => void) => () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [connected, setConnected] = useState(false);
  const connRef = useRef<signalR.HubConnection | null>(null);

  const strokeListeners = useRef<Set<(s: StrokeSegment) => void>>(new Set());
  const fillListeners = useRef<Set<(x: number, y: number, c: string) => void>>(new Set());
  const clearListeners = useRef<Set<() => void>>(new Set());
  const turnEndedListeners = useRef<Set<() => void>>(new Set());

  useEffect(() => {
    const conn = new signalR.HubConnectionBuilder()
      .withUrl(HUB_URL)
      .withAutomaticReconnect()
      .build();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mapRoom = (payload: any) => ({
      myPlayerId: payload.playerId,
      myPlayerName: payload.playerName,
      roomCode: payload.roomCode,
      isHost: payload.isHost,
      settings: payload.settings,
      players: payload.players,
      phase: 'lobby' as const,
    });

    conn.on('RoomCreated', payload => dispatch({ type: 'ROOM_CREATED', payload: mapRoom(payload) }));
    conn.on('RoomJoined', payload => dispatch({ type: 'ROOM_JOINED', payload: mapRoom(payload) }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    conn.on('PlayerJoined', (payload: any) => dispatch({
      type: 'PLAYER_JOINED',
      payload: { id: payload.playerId, name: payload.playerName, score: 0, hasSubmittedWords: false, isConnected: true },
    }));
    conn.on('PlayerLeft', payload => dispatch({ type: 'PLAYER_LEFT', payload }));
    conn.on('WordsSubmitted', payload => dispatch({ type: 'WORDS_SUBMITTED', payload }));
    conn.on('SettingsUpdated', payload => dispatch({ type: 'SETTINGS_UPDATED', payload }));
    conn.on('GameStarted', payload => dispatch({ type: 'GAME_STARTED', payload }));
    conn.on('TurnStarted', payload => dispatch({ type: 'TURN_STARTED', payload }));
    conn.on('DrawerWord', payload => dispatch({ type: 'DRAWER_WORD', payload }));
    conn.on('HintRevealed', payload => dispatch({ type: 'HINT_REVEALED', payload }));
    conn.on('GuessResult', payload => dispatch({ type: 'GUESS_RESULT', payload }));
    conn.on('ChatMessage', payload => dispatch({ type: 'CHAT_MESSAGE', payload }));
    conn.on('TurnEnded', payload => {
      dispatch({ type: 'TURN_ENDED', payload });
      turnEndedListeners.current.forEach(cb => cb());
    });
    conn.on('GameEnded', payload => dispatch({ type: 'GAME_ENDED', payload }));
    conn.on('LobbyReset', payload => dispatch({ type: 'LOBBY_RESET', payload }));
    conn.on('Error', (msg: string) => dispatch({ type: 'SET_ERROR', payload: msg }));
    conn.on('StrokeReceived', stroke => strokeListeners.current.forEach(cb => cb(stroke)));
    conn.on('FillReceived', ({ x, y, color }) => fillListeners.current.forEach(cb => cb(x, y, color)));
    conn.on('CanvasCleared', () => clearListeners.current.forEach(cb => cb()));

    conn.onreconnected(() => setConnected(true));
    conn.onclose(() => setConnected(false));

    conn.start().then(() => setConnected(true)).catch(console.error);
    connRef.current = conn;

    return () => { conn.stop(); };
  }, []);

  const invoke = useCallback(async (method: string, ...args: unknown[]) => {
    if (!connRef.current) return;
    try {
      await connRef.current.invoke(method, ...args);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const onStrokeReceived = useCallback((cb: (s: StrokeSegment) => void) => {
    strokeListeners.current.add(cb);
    return () => { strokeListeners.current.delete(cb); };
  }, []);

  const onFillReceived = useCallback((cb: (x: number, y: number, c: string) => void) => {
    fillListeners.current.add(cb);
    return () => { fillListeners.current.delete(cb); };
  }, []);

  const onCanvasCleared = useCallback((cb: () => void) => {
    clearListeners.current.add(cb);
    return () => { clearListeners.current.delete(cb); };
  }, []);

  const onTurnEnded = useCallback((cb: () => void) => {
    turnEndedListeners.current.add(cb);
    return () => { turnEndedListeners.current.delete(cb); };
  }, []);

  const value: GameContextValue = {
    state,
    connected,
    createRoom: (d) => invoke('CreateRoom', d),
    joinRoom: (c, d) => invoke('JoinRoom', c, d),
    submitWords: (w) => invoke('SubmitWords', w),
    updateSettings: (s) => invoke('UpdateSettings', s),
    startGame: () => invoke('StartGame'),
    submitGuess: (g) => invoke('SubmitGuess', g),
    sendChatMessage: (m) => invoke('SendChatMessage', m),
    drawStroke: (s) => invoke('DrawStroke', s),
    fillCanvas: (x, y, c) => invoke('FillCanvas', x, y, c),
    clearCanvas: () => invoke('ClearCanvas'),
    playAgain: () => invoke('PlayAgain'),
    onStrokeReceived,
    onFillReceived,
    onCanvasCleared,
    onTurnEnded,
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used within GameProvider');
  return ctx;
}
