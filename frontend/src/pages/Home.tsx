import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../contexts/GameContext';

export default function Home() {
  const { createRoom, joinRoom, state, connected } = useGame();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'create' | 'join' | null>(null);
  const [loading, setLoading] = useState(false);

  const prevCode = state.roomCode;

  const handleCreate = async () => {
    if (!name.trim()) return;
    setLoading(true);
    await createRoom(name.trim());
  };

  const handleJoin = async () => {
    if (!name.trim() || !code.trim()) return;
    setLoading(true);
    await joinRoom(code.trim().toUpperCase(), name.trim());
  };

  // Navigate when room is assigned
  if (state.roomCode && state.roomCode !== prevCode) {
    navigate(`/room/${state.roomCode}`);
  }

  if (state.roomCode) {
    navigate(`/room/${state.roomCode}`);
    return null;
  }

  return (
    <div className="home">
      <div className="home-card">
        <h1 className="logo">Skryble</h1>
        <p className="tagline">Draw. Guess. Laugh.</p>

        {state.error && <div className="error-banner">{state.error}</div>}

        <div className="name-row">
          <input
            className="input"
            placeholder="Your name"
            value={name}
            maxLength={20}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && mode === 'create') handleCreate(); }}
          />
        </div>

        {!mode && (
          <div className="btn-group">
            <button className="btn btn-primary" onClick={() => setMode('create')} disabled={!connected}>
              Create Room
            </button>
            <button className="btn btn-secondary" onClick={() => setMode('join')} disabled={!connected}>
              Join Room
            </button>
          </div>
        )}

        {mode === 'create' && (
          <div className="mode-panel">
            <button
              className="btn btn-primary"
              onClick={handleCreate}
              disabled={!name.trim() || loading}
            >
              {loading ? 'Creating…' : 'Create & Enter'}
            </button>
            <button className="btn btn-ghost" onClick={() => { setMode(null); setLoading(false); }}>Back</button>
          </div>
        )}

        {mode === 'join' && (
          <div className="mode-panel">
            <input
              className="input input-code"
              placeholder="Room code"
              value={code}
              maxLength={6}
              onChange={e => setCode(e.target.value.toUpperCase())}
              onKeyDown={e => { if (e.key === 'Enter') handleJoin(); }}
            />
            <button
              className="btn btn-primary"
              onClick={handleJoin}
              disabled={!name.trim() || !code.trim() || loading}
            >
              {loading ? 'Joining…' : 'Join'}
            </button>
            <button className="btn btn-ghost" onClick={() => { setMode(null); setLoading(false); }}>Back</button>
          </div>
        )}

        {!connected && <p className="connecting">Connecting to server…</p>}
      </div>
    </div>
  );
}
