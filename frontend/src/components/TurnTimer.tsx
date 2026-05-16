import { useEffect, useState } from 'react';
import { useGame } from '../contexts/GameContext';

export default function TurnTimer() {
  const { state } = useGame();
  const { currentTurn } = state;

  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!currentTurn) { setSecondsLeft(0); return; }

    const update = () => {
      const elapsed = (Date.now() - currentTurn.startedAt) / 1000;
      const left = Math.max(0, Math.ceil(currentTurn.turnDuration - elapsed));
      setSecondsLeft(left);
    };

    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [currentTurn]);

  if (!currentTurn) return null;

  const pct = secondsLeft / currentTurn.turnDuration;
  const color = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#ef4444';

  return (
    <div className="timer">
      <div className="timer-bar-bg">
        <div
          className="timer-bar-fill"
          style={{ width: `${pct * 100}%`, backgroundColor: color, transition: 'width 0.5s linear, background-color 0.5s' }}
        />
      </div>
      <span className="timer-label" style={{ color }}>{secondsLeft}s</span>
    </div>
  );
}
