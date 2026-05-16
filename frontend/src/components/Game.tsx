import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../contexts/GameContext';
import DrawingCanvas from './DrawingCanvas';
import Chat from './Chat';
import Scoreboard from './Scoreboard';
import TurnTimer from './TurnTimer';

const BREATHER_SECONDS = 4;
const END_COUNTDOWN_SECONDS = 3;
const MEDALS = ['🥇', '🥈', '🥉'];

export default function Game() {
  const { state, playAgain } = useGame();
  const { currentTurn, myPlayerId, phase, leaderboard, isHost, turnEverStarted } = state;
  const navigate = useNavigate();

  const isDrawer = currentTurn?.drawerId === myPlayerId;

  // Between-turn breather countdown
  const [breather, setBreather] = useState<number | null>(null);
  const breatherRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // End-of-game countdown before leaderboard reveal
  const [endCountdown, setEndCountdown] = useState<number | null>(null);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const endRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Breather: fires whenever we're in-progress but have no current turn
  useEffect(() => {
    if (breatherRef.current) clearInterval(breatherRef.current);

    if (phase === 'inProgress' && !currentTurn) {
      setBreather(BREATHER_SECONDS);
      let count = BREATHER_SECONDS;
      breatherRef.current = setInterval(() => {
        count -= 1;
        if (count <= 0) {
          clearInterval(breatherRef.current!);
          breatherRef.current = null;
          setBreather(null);
        } else {
          setBreather(count);
        }
      }, 1000);
    } else {
      setBreather(null);
    }

    return () => { if (breatherRef.current) clearInterval(breatherRef.current); };
  }, [phase, currentTurn]);

  // End-of-game countdown
  useEffect(() => {
    if (endRef.current) clearInterval(endRef.current);

    if (phase === 'ended') {
      setShowLeaderboard(false);
      setEndCountdown(END_COUNTDOWN_SECONDS);
      let count = END_COUNTDOWN_SECONDS;
      endRef.current = setInterval(() => {
        count -= 1;
        if (count <= 0) {
          clearInterval(endRef.current!);
          endRef.current = null;
          setEndCountdown(null);
          setShowLeaderboard(true);
        } else {
          setEndCountdown(count);
        }
      }, 1000);
    } else {
      setEndCountdown(null);
      setShowLeaderboard(false);
    }

    return () => { if (endRef.current) clearInterval(endRef.current); };
  }, [phase]);

  const handleLeave = () => {
    navigate('/');
    window.location.reload();
  };

  return (
    <div className="game">
      <div className="game-header">
        <Scoreboard />
        <div className="hint-area">
          {phase === 'inProgress' && currentTurn && (
            <>
              {isDrawer ? (
                <div className="word-display">
                  Draw: <strong>{currentTurn.myWord}</strong>
                </div>
              ) : (
                <div className="hint-display">
                  {currentTurn.hint.split('').map((ch, i) => (
                    <span
                      key={i}
                      className={ch === '_' ? 'hint-blank' : ch === ' ' ? 'hint-space' : 'hint-letter'}
                    >
                      {ch === ' ' ? '  ' : ch}
                    </span>
                  ))}
                </div>
              )}
              <TurnTimer />
            </>
          )}
          {phase === 'inProgress' && !currentTurn && (
            <div className="turn-breather">
              {breather !== null && (
                <div className="breather-count" key={breather}>{breather}</div>
              )}
              <div className="turn-transition">{turnEverStarted ? 'Next turn starting…' : 'Game starting…'}</div>
            </div>
          )}
          {phase === 'ended' && (
            <div className="game-over-header">
              {!showLeaderboard
                ? <span className="game-over-label">Winner incoming…</span>
                : <span className="game-over-label">Game over!</span>
              }
            </div>
          )}
        </div>
      </div>

      <div className="game-body">
        {phase === 'ended' ? (
          <div className="game-over-panel">
            {!showLeaderboard && endCountdown !== null && (
              <div className="game-over-countdown">
                <div className="game-over-tagline">Game Over!</div>
                <div className="game-over-count" key={endCountdown}>{endCountdown}</div>
                <div className="game-over-subtext">Winner incoming…</div>
              </div>
            )}

            {showLeaderboard && (
              <div className="game-over-leaderboard">
                <h2 className="game-over-title">Final Standings</h2>
                <div className="leaderboard">
                  {(leaderboard ?? []).map(entry => (
                    <div
                      key={entry.playerId}
                      className={`lb-row ${entry.playerId === myPlayerId ? 'lb-row--me' : ''}`}
                    >
                      <span className="lb-rank">{MEDALS[entry.rank - 1] ?? `#${entry.rank}`}</span>
                      <span className="lb-name">{entry.playerName}</span>
                      <span className="lb-score">{entry.score} pts</span>
                    </div>
                  ))}
                </div>
                <div className="game-over-actions">
                  {isHost && (
                    <button className="btn btn-primary" onClick={playAgain}>Play Again</button>
                  )}
                  <button className="btn btn-secondary" onClick={handleLeave}>Leave</button>
                  {!isHost && <p className="waiting-host">Waiting for the host to play again…</p>}
                </div>
              </div>
            )}
          </div>
        ) : (
          <DrawingCanvas isDrawer={isDrawer} />
        )}
        <Chat />
      </div>
    </div>
  );
}
