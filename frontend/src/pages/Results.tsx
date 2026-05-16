import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../contexts/GameContext';

export default function Results() {
  const { state, playAgain } = useGame();
  const navigate = useNavigate();

  const { leaderboard, isHost, players } = state;

  useEffect(() => {
    if (state.phase === 'lobby' && state.roomCode) {
      navigate(`/room/${state.roomCode}`);
    }
  }, [state.phase, state.roomCode, navigate]);

  const board = leaderboard ?? players
    .slice()
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ rank: i + 1, playerId: p.id, playerName: p.name, score: p.score }));

  const handleLeave = () => {
    navigate('/');
    window.location.reload();
  };

  const medals = ['🥇', '🥈', '🥉'];

  return (
    <div className="results">
      <div className="results-card">
        <h2 className="results-title">Game Over!</h2>

        <div className="leaderboard">
          {board.map(entry => (
            <div
              key={entry.playerId}
              className={`lb-row ${entry.playerId === state.myPlayerId ? 'lb-row--me' : ''}`}
            >
              <span className="lb-rank">{medals[entry.rank - 1] ?? entry.rank}</span>
              <span className="lb-name">{entry.playerName}</span>
              <span className="lb-score">{entry.score} pts</span>
            </div>
          ))}
        </div>

        <div className="results-actions">
          {isHost && (
            <button className="btn btn-primary" onClick={playAgain}>
              Play Again
            </button>
          )}
          <button className="btn btn-secondary" onClick={handleLeave}>
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}
