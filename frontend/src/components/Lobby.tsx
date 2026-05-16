import { useEffect, useState } from 'react';
import { useGame } from '../contexts/GameContext';
import type { GameSettings } from '../types/game';

export default function Lobby() {
  const { state, submitWords, updateSettings, startGame } = useGame();
  const { players, settings, isHost, myPlayerId, roomCode } = state;

  const [words, setWords] = useState<string[]>(Array(settings.wordsPerPlayer).fill(''));
  const [submitted, setSubmitted] = useState(false);
  const [localSettings, setLocalSettings] = useState<GameSettings>(settings);
  const [copied, setCopied] = useState(false);

  const connectedPlayers = players.filter(p => p.isConnected);
  const allSubmitted = connectedPlayers.length >= 2 && connectedPlayers.every(p => p.hasSubmittedWords);
  const myPlayer = players.find(p => p.id === myPlayerId);

  const handleCopy = () => {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    setWords(Array(settings.wordsPerPlayer).fill(''));
    setSubmitted(false);
  }, [settings.wordsPerPlayer]);

  const handleWordChange = (i: number, val: string) => {
    const next = [...words];
    next[i] = val;
    setWords(next);
  };

  const handleSubmitWords = async () => {
    const trimmed = words.map(w => w.trim());
    if (trimmed.some(w => !w)) return;
    await submitWords(trimmed);
    setSubmitted(true);
  };

  const handleSettingsChange = (key: keyof GameSettings, val: number) => {
    const next = { ...localSettings, [key]: val };
    setLocalSettings(next);
  };

  const handleSettingsSave = () => {
    updateSettings(localSettings);
    setWords(Array(localSettings.wordsPerPlayer).fill(''));
    setSubmitted(false);
  };

  return (
    <div className="lobby">
      <div className="lobby-header">
        <h2>Waiting for players…</h2>
        <div className="room-code-row">
          <span className="room-code">{roomCode}</span>
          <button className="btn btn-ghost btn-sm" onClick={handleCopy}>
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>

      {state.error && <div className="error-banner">{state.error}</div>}

      <div className="lobby-body">
        <div className="lobby-players">
          <h3>Players ({connectedPlayers.length})</h3>
          <ul className="player-list">
            {players.filter(p => p.isConnected).map(p => (
              <li key={p.id} className="player-item">
                <span className="player-name">
                  {p.name}
                  {p.id === myPlayerId && ' (you)'}
                  {state.isHost && p.id === state.myPlayerId && ' 👑'}
                </span>
                <span className={`submit-badge ${p.hasSubmittedWords ? 'submit-badge--done' : ''}`}>
                  {p.hasSubmittedWords ? 'Ready' : 'Pending'}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lobby-right">
          {isHost && (
            <div className="settings-panel">
              <h3>Settings</h3>
              <label>
                Rounds
                <input
                  type="number"
                  className="input input-sm"
                  min={1} max={10}
                  value={localSettings.rounds}
                  onChange={e => handleSettingsChange('rounds', +e.target.value)}
                />
              </label>
              <label>
                Turn duration (s)
                <input
                  type="number"
                  className="input input-sm"
                  min={20} max={180}
                  value={localSettings.turnDuration}
                  onChange={e => handleSettingsChange('turnDuration', +e.target.value)}
                />
              </label>
              <label>
                Words per player
                <input
                  type="number"
                  className="input input-sm"
                  min={1} max={5}
                  value={localSettings.wordsPerPlayer}
                  onChange={e => handleSettingsChange('wordsPerPlayer', +e.target.value)}
                />
              </label>
              <button className="btn btn-ghost btn-sm" onClick={handleSettingsSave}>
                Apply
              </button>
            </div>
          )}

          <div className="word-submission">
            <h3>Your words</h3>
            {submitted || myPlayer?.hasSubmittedWords ? (
              <p className="submitted-msg">Words submitted! Waiting for others…</p>
            ) : (
              <>
                {words.map((w, i) => (
                  <input
                    key={i}
                    className="input"
                    placeholder={`Word ${i + 1}`}
                    value={w}
                    maxLength={30}
                    onChange={e => handleWordChange(i, e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && i === words.length - 1) handleSubmitWords(); }}
                  />
                ))}
                <button
                  className="btn btn-primary"
                  onClick={handleSubmitWords}
                  disabled={words.some(w => !w.trim())}
                >
                  Submit Words
                </button>
              </>
            )}
          </div>

          {isHost && (
            <button
              className="btn btn-start"
              onClick={startGame}
              disabled={!allSubmitted || connectedPlayers.length < 2}
              title={!allSubmitted ? 'All players must submit words first' : ''}
            >
              Start Game
            </button>
          )}
          {!isHost && <p className="waiting-host">Waiting for the host to start…</p>}
        </div>
      </div>
    </div>
  );
}
