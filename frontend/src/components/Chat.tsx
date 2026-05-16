import { useEffect, useRef, useState } from 'react';
import { useGame } from '../contexts/GameContext';

export default function Chat() {
  const { state, submitGuess, sendChatMessage } = useGame();
  const { chatMessages, currentTurn, myPlayerId } = state;

  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const isDrawer = currentTurn?.drawerId === myPlayerId;
  const alreadyGuessed = state.guessedCorrectlyThisTurn;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleSend = async () => {
    if (!input.trim()) return;
    const msg = input.trim();
    setInput('');

    if (isDrawer || alreadyGuessed || state.phase !== 'inProgress') {
      await sendChatMessage(msg);
    } else {
      await submitGuess(msg);
    }
  };

  const canGuess = !isDrawer && !alreadyGuessed && state.phase === 'inProgress';

  return (
    <div className="chat">
      <div className="chat-messages">
        {chatMessages.map(msg => (
          <div key={msg.id} className={`chat-msg chat-msg--${msg.type}`}>
            {msg.type === 'chat' && (
              <>
                <span className="chat-name">{msg.playerName}:</span>{' '}
                <span>{msg.message}</span>
              </>
            )}
            {msg.type === 'correct-guess' && (
              <span className="chat-correct">{msg.message}</span>
            )}
            {msg.type === 'own-word-guess' && (
              <span className="chat-own-word">{msg.message}</span>
            )}
            {msg.type === 'system' && (
              <span className="chat-system">{msg.message}</span>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="chat-input-row">
        <input
          className="input"
          placeholder={
            isDrawer ? 'Chat (you\'re drawing)' :
            alreadyGuessed ? 'Chat (already guessed)' :
            state.phase !== 'inProgress' ? 'Chat' :
            'Type your guess…'
          }
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleSend(); }}
          maxLength={100}
        />
        <button className="btn btn-primary btn-sm" onClick={handleSend} disabled={!input.trim()}>
          Send
        </button>
      </div>
      {canGuess && <div className="guess-hint">Press Enter to guess the word</div>}
    </div>
  );
}
