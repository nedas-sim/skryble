import { useGame } from '../contexts/GameContext';

export default function Scoreboard() {
  const { state } = useGame();
  const { players, currentTurn, myPlayerId } = state;

  const sorted = [...players].sort((a, b) => b.score - a.score);

  return (
    <div className="scoreboard">
      {currentTurn && (
        <div className="turn-info">
          <div className="round-label">
            Round {currentTurn.round} / {currentTurn.totalRounds}
          </div>
          <div className="drawer-label">
            {currentTurn.drawerId === myPlayerId ? 'You are drawing!' : `${currentTurn.drawerName} is drawing`}
          </div>
        </div>
      )}

      <div className="score-list">
        {sorted.map((p, i) => (
          <div
            key={p.id}
            className={`score-row ${p.id === myPlayerId ? 'score-row--me' : ''} ${!p.isConnected ? 'score-row--offline' : ''} ${p.id === currentTurn?.drawerId ? 'score-row--drawer' : ''}`}
          >
            <span className="score-rank">#{i + 1}</span>
            <span className="score-name">
              {p.name}
              {p.id === myPlayerId && ' (you)'}
              {!p.isConnected && ' 💤'}
              {p.id === currentTurn?.drawerId && ' ✏️'}
            </span>
            <span className="score-pts">{p.score}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
