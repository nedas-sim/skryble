import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../contexts/GameContext';
import Lobby from '../components/Lobby';
import Game from '../components/Game';

export default function Room() {
  const { state } = useGame();
  const navigate = useNavigate();

  useEffect(() => {
    if (!state.roomCode) navigate('/');
  }, [state.roomCode, navigate]);

  if (!state.roomCode) return null;
  if (state.phase === 'lobby') return <Lobby />;
  if (state.phase === 'inProgress' || state.phase === 'ended') return <Game />;

  return null;
}
