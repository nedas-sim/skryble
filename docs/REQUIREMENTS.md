# Skryble — Requirements

## Stack

- **Frontend:** React (TypeScript), Canvas API, React Router
- **Backend:** ASP.NET Core (C#), SignalR for WebSockets
- **Persistence:** None — all game state is in-memory on the server

---

## Frontend Requirements

### Routing

| Route | Description |
|---|---|
| `/` | Home — create or join a Room |
| `/room/:code` | Lobby (pre-game), Game (in-progress), or End-of-Game Leaderboard (ended) — all on the same route |

### Home Page (`/`)

- Input field for display name (required)
- Button: **Create Room** — creates a Room, redirects Host to `/room/:code`
- Input field for room code + Button: **Join Room** — joins existing Room, redirects to `/room/:code`
- Show error if room code is invalid or game already in progress

### Lobby (`/room/:code` — pre-game state)

- Display room code prominently with a copy button
- List of Players currently in the Room (updates live via SignalR)
- Word submission form: Player submits N words (N configured by Host, default 3)
- Submission state: show which Players have submitted (not the words themselves)
- **Host only:** configuration panel
  - Number of Rounds (default: 3)
  - Turn duration in seconds (default: 80)
  - Words per Player (default: 3)
  - **Start Game** button — enabled only when ≥ 2 Players are present and all have submitted their words

### Game Page (`/room/:code` — in-progress state)

#### Canvas (visible to all, interactive for Drawer only)

- Freehand brush tool with adjustable size
- Eraser tool with adjustable size
- Color picker (palette of ~20 preset colors)
- Fill bucket (flood fill)
- Clear canvas button
- Canvas is read-only for Guessers — stream incoming strokes in real-time

#### Drawer UI

- Target Word displayed clearly at top
- Current tool selection highlighted
- Canvas is interactive

#### Guesser UI

- Hint displayed (`_ _ _ _ _` with revealed letters filling in every 20 s); at least one letter is always kept hidden until the Turn ends
- Canvas is view-only

#### Chat / Guess Panel

- Text input for guesses (disabled for Drawer, disabled for Players who have already guessed correctly)
- Message stream:
  - Incorrect guesses: shown as `[Name]: [guess]` to all
  - Correct guess (not own word): shown as `✓ [Name] guessed correctly!` to all (actual word hidden)
  - Own-word guess: shown as `⚠ [Name] guessed their own word! (+[pts])` to all
  - System messages: turn start/end, player join/disconnect
- Players who have guessed correctly can still send plain chat messages (not treated as guesses)

#### Status Bar

- Current Round / Total Rounds (e.g. `Round 2 / 3`)
- Current Drawer's name
- Turn Timer countdown
- Live scoreboard (all Players + current scores), sorted by score

#### Between-Turn Breather

- After each Turn ends (including before the very first Turn), a 4-second countdown is shown before the next Turn starts
- The first countdown (after the Host starts the game) shows **"Game starting…"**; subsequent ones show **"Next turn starting…"**
- The server delays 3 s after broadcasting `GameStarted` before broadcasting the first `TurnStarted`, and 4 s between all subsequent turns

#### End-of-Game Leaderboard (inline, same page)

- After the last Turn ends, a 3-second countdown ("Winner incoming…") is shown, then the leaderboard fades in
- Chat remains visible alongside the leaderboard throughout
- **Host only:** **Play Again** button — resets to Lobby, same Players, prompts new word submissions
- All Players: **Leave** button — returns to Home

### Real-time Behaviour

- All state changes driven by SignalR events (no polling)
- On disconnect: Player is removed from active list; game continues
- On reconnect within the same session: Player rejoins their Room and receives current game state
- If the Drawer disconnects mid-turn: turn ends immediately, no points awarded, next Player's turn begins

---

## Backend Requirements

### SignalR Hub: `GameHub`

All real-time communication goes through a single SignalR Hub. Clients join a SignalR group keyed by room code.

#### Client → Server (invocations)

| Method | Payload | Description |
|---|---|---|
| `CreateRoom` | `{ displayName }` | Creates Room, assigns caller as Host, returns room code |
| `JoinRoom` | `{ roomCode, displayName }` | Adds Player to Room; error if in-progress |
| `SubmitWords` | `{ words: string[] }` | Player submits N words to Word Pool |
| `UpdateSettings` | `{ rounds, turnDuration, wordsPerPlayer }` | Host-only; updates Room config |
| `StartGame` | — | Host-only; begins game if ≥ 2 Players and all submitted |
| `SubmitGuess` | `{ guess }` | Guesser submits a guess |
| `SendChatMessage` | `{ message }` | Sends plain chat (available to all including Drawer and already-guessed Players) |
| `DrawStroke` | `{ stroke }` | Drawer streams canvas stroke data to all Guessers |
| `FillCanvas` | `{ x, y, color }` | Drawer triggers flood fill |
| `ClearCanvas` | — | Drawer clears canvas |
| `PlayAgain` | — | Host-only; resets Room to Lobby |

#### Server → Client (broadcasts)

| Event | Payload | Description |
|---|---|---|
| `RoomCreated` | `{ roomCode, settings }` | Sent to Host on room creation |
| `PlayerJoined` | `{ player }` | Broadcast to Room when a Player joins |
| `PlayerLeft` | `{ playerId }` | Broadcast when a Player disconnects |
| `WordsSubmitted` | `{ playerId }` | Broadcast (no words) when a Player submits — updates submission status UI |
| `SettingsUpdated` | `{ settings, players }` | Broadcast to Room when Host changes settings; includes updated player list (all submissions cleared) |
| `GameStarted` | `{ totalRounds, turnDuration }` | Broadcast to all; first `TurnStarted` follows after a 3-second server delay |
| `TurnStarted` | `{ drawerId, drawerName, round, turnIndex, hint, turnDuration, totalRounds }` | Broadcast; Drawer also receives `DrawerWord { word }` in a separate targeted message |
| `HintRevealed` | `{ hint }` | Broadcast every 20 s with updated hint string |
| `StrokeReceived` | `{ stroke }` | Broadcast canvas stroke to all Guessers |
| `FillReceived` | `{ x, y, color }` | Broadcast fill event to all Guessers |
| `CanvasCleared` | — | Broadcast to all Guessers |
| `GuessResult` | `{ playerId, playerName, correct, ownWord, points, hint? }` | Broadcast on each guess; `hint` only populated on correct guess for reveal |
| `ChatMessage` | `{ playerId, playerName, message }` | Broadcast plain chat message |
| `TurnEnded` | `{ word, scores }` | Broadcast when turn ends (timer or all guessed); reveals word |
| `GameEnded` | `{ leaderboard }` | Broadcast after final turn; leaderboard is ranked score list |
| `LobbyReset` | `{ settings }` | Broadcast on Play Again; clients return to Lobby state |

### Game State Machine (server-side)

```
Lobby → InProgress → Ended
         ↑               |
         └── PlayAgain ──┘ (→ Lobby)
```

- State lives in a `RoomManager` singleton (in-memory dictionary keyed by room code)
- Each Room tracks: Players, Word Pool, current Turn, scores, Round index
- Turn sequencing: shuffle Player order at game start; cycle through all Players once per Round
- Word assignment: draw from Word Pool excluding the Drawer's own submitted words; track used words to avoid repeats
- On Drawer disconnect mid-turn: immediately fire `TurnEnded` with 0 drawer points, advance to next Turn
- Rooms are cleaned up from memory after all Players disconnect

### Scoring Logic

```
speedPoints(guessTimeSeconds, turnDuration):
  ratio = 1 - (guessTimeSeconds / turnDuration)
  return floor(50 + ratio * 50)  // range: 50–100

onCorrectGuess(guesser, word, guessTimeSeconds, turnDuration):
  base = speedPoints(guessTimeSeconds, turnDuration)
  if guesser submitted word:
    award base / 2 to guesser
    broadcast own-word callout
  else:
    award base to guesser
  award +10 to Drawer
```

### REST Endpoints (minimal, for initial page load only)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/room/:code` | Returns Room state (phase, player list, settings) for reconnect/page refresh |

---

## Out of Scope (not in v1)

- User accounts or persistent profiles
- Spectator mode
- Custom word lists uploaded by Host
- Mobile touch drawing optimisation
- Rejoin mid-game with restored canvas state
- Word repeat prevention across multiple Play Again sessions
