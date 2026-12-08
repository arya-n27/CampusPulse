import { useState } from 'react';
import { Link } from 'react-router-dom';
import useAuth from '../../hooks/useAuth.js';
import { askFestConcierge } from '../../services/aiService.js';
import { getIdToken } from '../../services/authService.js';
import { formatDateRange, formatTimeRange } from '../../utils/eventHelpers.js';

const SUGGESTED_PROMPTS = [
  'What events are happening this week?',
  'Which technical events are available?',
  'Which events have available seats?',
  'Show upcoming workshops and their deadlines',
];

export default function FestConciergePanel({ onClose }) {
  const { firebaseUser } = useAuth();
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hi! I am Fest Concierge. Ask me about published CampusPulse events—categories, dates, venues, registration deadlines, or open seats.',
      matchedEvents: [],
      followUpSuggestions: SUGGESTED_PROMPTS.slice(0, 3),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function sendQuestion(rawText) {
    const text = String(rawText || '').trim();
    if (!text || loading || !firebaseUser) return;

    setError(null);
    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const idToken = await getIdToken(firebaseUser);
      const response = await askFestConcierge(
        { message: text, history: historyForApi },
        idToken
      );

      const assistantMsg = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: response.answer,
        matchedEvents: response.matchedEvents || [],
        followUpSuggestions: response.followUpSuggestions || [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(
        err.message ||
          'Fest Concierge is temporarily unavailable. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendQuestion(input);
  }

  function handleClear() {
    setError(null);
    setMessages((prev) => [prev[0]]);
  }

  return (
    <section className="concierge-card" aria-label="Fest Concierge AI Assistant">
      <div className="concierge-header">
        <div>
          <div className="details-badges" style={{ marginBottom: '0.35rem' }}>
            <span className="brand-badge" style={{ marginBottom: 0 }}>
              AI Assistant
            </span>
            <span className="status-pill status-pill--connected">
              Grounded in Published Events
            </span>
          </div>
          <h2 className="section-title" style={{ marginBottom: '0.15rem', fontSize: '1.25rem' }}>
            Fest Concierge
          </h2>
          <p className="status-detail" style={{ marginTop: 0 }}>
            AI responses are grounded strictly in published CampusPulse events.
          </p>
        </div>

        <div className="action-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleClear}
            disabled={loading}
          >
            Clear Chat
          </button>
          {onClose && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClose}
            >
              Close
            </button>
          )}
        </div>
      </div>

      <div className="prompt-chips" aria-label="Suggested questions">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="prompt-chip"
            onClick={() => sendQuestion(prompt)}
            disabled={loading}
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="chat-thread" aria-live="polite">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`chat-bubble chat-bubble--${msg.role}`}
          >
            <div className="chat-role-label">
              {msg.role === 'user' ? 'You' : 'Fest Concierge (AI)'}
            </div>
            <p className="chat-text">{msg.content}</p>

            {msg.matchedEvents && msg.matchedEvents.length > 0 && (
              <div className="chat-events-block">
                <span className="profile-label" style={{ marginBottom: '0.4rem' }}>
                  Verified Published Events
                </span>
                <div className="chat-events-grid">
                  {msg.matchedEvents.map((evt) => (
                    <div key={evt.eventId} className="chat-event-mini">
                      <div className="chat-event-mini-top">
                        <strong>{evt.title}</strong>
                        <span className="role-badge">{evt.category}</span>
                      </div>
                      <p className="chat-event-mini-meta">
                        {formatDateRange(evt.startDate, evt.endDate)} ·{' '}
                        {formatTimeRange(evt.startTime, evt.endTime)}
                      </p>
                      <p className="chat-event-mini-meta">
                        {evt.venue} · {evt.availableSeats} seats open
                      </p>
                      <Link
                        to={`/events/${evt.eventId}`}
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: '0.45rem' }}
                      >
                        View Event Details
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
              <div className="chat-followups">
                {msg.followUpSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="prompt-chip prompt-chip--sm"
                    onClick={() => sendQuestion(s)}
                    disabled={loading}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="chat-bubble chat-bubble--assistant chat-loading">
            <div className="spinner spinner--sm" aria-hidden="true" />
            <span>Fest Concierge is checking published events...</span>
          </div>
        )}
      </div>

      {error && (
        <div className="error-alert" role="alert" style={{ marginTop: '0.9rem' }}>
          <strong>AI Assistant Error</strong>
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="chat-input-row">
        <input
          type="text"
          className="form-input"
          placeholder="Ask about events, deadlines, venues, or available seats..."
          maxLength={500}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          aria-label="Message Fest Concierge"
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={loading || !input.trim()}
        >
          {loading ? 'Sending...' : 'Send'}
        </button>
      </form>
    </section>
  );
}
