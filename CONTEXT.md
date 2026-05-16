# Skryble — Domain Context

## Glossary

**Room**
A game session identified by a short shareable code (e.g. `XKCD-42`). Created by a Host. Holds all Players, configuration, and game state. Rooms are ephemeral — no persistence beyond the server process.

**Host**
The Player who created the Room. Configures game settings (rounds, turn duration, words-per-player) and starts the game. Has no special drawing privileges.

**Player**
A participant in a Room, identified by a display name (no account required). Every Player is both a potential Drawer and a Guesser across the game.

**Lobby**
The pre-game state of a Room where Players join and submit their Words. The Host can start the game once at least 2 Players are present and all have submitted.

**Word Pool**
The collection of all Words submitted by all Players in a Room. A Drawer is never assigned their own Word.

**Turn**
One Drawer draws one Word. Ends when all active Players have guessed correctly or the Turn Timer expires. Each Player takes exactly one Turn per Round.

**Round**
A full cycle where every Player has had one Turn as Drawer. The game runs for a configured number of Rounds (default: 3).

**Drawer**
The Player currently drawing. Sees the target Word. Cannot submit guesses during their Turn.

**Guesser**
Any Player who is not the current Drawer. Submits guesses via the Chat.

**Chat**
The shared message stream where Guessers type guesses and send messages. Correct guesses are hidden from other Guessers and replaced with a system notice.

**Correct Guess**
A guess that exactly matches the target Word (case-insensitive). Earns the Guesser speed-based points. Hidden from other Players.

**Own-Word Guess**
A Correct Guess where the Guesser originally submitted that Word. Earns reduced points (half of normal) and triggers a public callout visible to all Players.

**Turn Timer**
Countdown per Turn, configured by the Host (default: 80 seconds). One random letter of the Word is revealed every ~20 seconds.

**Hint**
A partial reveal of the target Word shown to Guessers as underscores (`_ _ _ _ _`). One random letter is revealed every 20 seconds.

**Score**
- Correct Guess (not own word): speed-based, 100 pts for first guesser down to 50 pts minimum.
- Own-Word Guess: half of the speed-based amount + public callout.
- Drawer: +10 pts per Player who guesses correctly.
- No correct guesses: Drawer earns 0.

**End-of-Game Leaderboard**
Shown inline in the Game Page after all Rounds complete (no navigation to a separate route). Displays final ranked standings. The Chat remains visible alongside it. Preceded by a short countdown. Host can trigger Play Again; all Players can Leave.

**Play Again**
Resets the Room to Lobby state: clears scores, clears Word Pool, prompts all Players to submit new Words. Same Players remain.

**Disconnect**
When a Player loses connection mid-game. They are removed from the active Player list but their submitted Words remain in the Word Pool.
