import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppNavbar from '../components/common/AppNavbar.jsx';
import SeatAvailabilityBar from '../components/events/SeatAvailabilityBar.jsx';
import useAuth from '../hooks/useAuth.js';
import useEventSeats from '../hooks/useEventSeats.js';
import { getIdToken } from '../services/authService.js';
import {
  cancelRegistration,
  fetchEventRegistrations,
} from '../services/registrationService.js';

export default function OrganizerRegistrationsPage() {
  const { eventId } = useParams();
  const { firebaseUser } = useAuth();

  const [event, setEvent] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadData = useCallback(async () => {
    if (!firebaseUser || !eventId) return;
    setLoading(true);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const data = await fetchEventRegistrations(eventId, token);
      setEvent(data.event);
      setRegistrations(data.registrations || []);
    } catch (err) {
      setError(err.message || 'Unable to load event registrations.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, eventId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const { totalSeats, registeredCount } = useEventSeats(eventId, event);

  async function handleOrganizerCancel(reg) {
    if (
      !window.confirm(
        `Cancel registration for ${reg.studentName}? Reserved seat(s) will be returned to the event capacity.`
      )
    ) {
      return;
    }

    setBusyId(reg.registrationId);
    setError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      const updated = await cancelRegistration(reg.registrationId, token);
      setRegistrations((prev) =>
        prev.map((item) =>
          item.registrationId === updated.registrationId ? updated : item
        )
      );
      setFeedback(`Cancelled registration ${updated.registrationId}.`);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to cancel registration.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="dashboard-shell">
      <AppNavbar />

      <main className="page-container">
        <div className="page-header">
          <div>
            <Link to="/organizer" className="btn btn-secondary btn-sm" style={{ marginBottom: '0.85rem' }}>
              ← Back to My Events
            </Link>
            <h1 className="dashboard-heading">
              {event ? `Registrations: ${event.title}` : 'Event Registrations'}
            </h1>
            <p className="dashboard-subtitle" style={{ marginBottom: 0 }}>
              Inspect participant details, team memberships, and manage cancellations.
            </p>
          </div>
        </div>

        {feedback && (
          <div className="success-alert" role="status">
            {feedback}
          </div>
        )}

        {error && (
          <div className="error-alert" role="alert">
            <strong>Access / Load Error</strong>
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="state-box" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>Loading registrations...</p>
          </div>
        ) : event && (
          <>
            <section className="dashboard-card" style={{ marginBottom: '1.5rem' }}>
              <SeatAvailabilityBar
                totalSeats={totalSeats}
                registeredCount={registeredCount}
              />
            </section>

            {registrations.length === 0 ? (
              <div className="state-box">
                <h2 className="state-title">No registrations yet</h2>
                <p className="state-text">
                  Confirmed and cancelled registrations for this event will appear here.
                </p>
              </div>
            ) : (
              <div className="table-card">
                <div className="table-scroll">
                  <table className="reg-table">
                    <thead>
                      <tr>
                        <th>Participant / Leader</th>
                        <th>Email</th>
                        <th>Type</th>
                        <th>Team Name</th>
                        <th>Team Members</th>
                        <th>Registered Date</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {registrations.map((reg) => (
                        <tr key={reg.registrationId}>
                          <td>
                            <strong>{reg.studentName}</strong>
                            <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {reg.participantCount} seat(s)
                            </div>
                          </td>
                          <td>{reg.studentEmail}</td>
                          <td style={{ textTransform: 'capitalize' }}>
                            {reg.registrationType}
                          </td>
                          <td>{reg.teamName || '—'}</td>
                          <td>
                            {reg.registrationType === 'team' &&
                            reg.teamMembers?.length > 0 ? (
                              <ul className="table-members">
                                {reg.teamMembers.map((m) => (
                                  <li key={m.uid}>
                                    {m.name} ({m.email})
                                    {m.isLeader ? ' [Leader]' : ''}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>
                            {reg.registeredAt
                              ? new Date(reg.registeredAt).toLocaleString()
                              : '—'}
                          </td>
                          <td>
                            <span
                              className={`event-status-badge ${reg.registrationStatus === 'confirmed' ? 'event-status--published' : 'event-status--cancelled'}`}
                            >
                              {reg.registrationStatus}
                            </span>
                          </td>
                          <td>
                            {reg.registrationStatus === 'confirmed' ? (
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-sm"
                                onClick={() => handleOrganizerCancel(reg)}
                                disabled={busyId === reg.registrationId}
                              >
                                {busyId === reg.registrationId ? 'Cancelling...' : 'Cancel'}
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                Cancelled
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
