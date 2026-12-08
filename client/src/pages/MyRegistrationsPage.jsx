import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppNavbar from '../components/common/AppNavbar.jsx';
import useAuth from '../hooks/useAuth.js';
import { getIdToken } from '../services/authService.js';
import {
  cancelRegistration,
  fetchMyRegistrations,
} from '../services/registrationService.js';
import {
  formatDateRange,
  formatTimeRange,
  hasEventStarted,
} from '../utils/eventHelpers.js';

export default function MyRegistrationsPage() {
  const { firebaseUser, userProfile } = useAuth();
  const [registrations, setRegistrations] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadRegistrations = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const list = await fetchMyRegistrations(token);
      setRegistrations(list);
    } catch (err) {
      setError(err.message || 'Failed to load your registrations.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  const visibleRegistrations = useMemo(() => {
    if (statusFilter === 'all') return registrations;
    return registrations.filter((r) => r.registrationStatus === statusFilter);
  }, [registrations, statusFilter]);

  async function handleCancel(reg) {
    if (
      !window.confirm(
        `Cancel registration for "${reg.eventTitle}"? Reserved seat(s) will be released.`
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
          item.registrationId === updated.registrationId
            ? { ...item, ...updated }
            : item
        )
      );
      setFeedback(`Cancelled registration for "${reg.eventTitle}".`);
    } catch (err) {
      setError(err.message || 'Unable to cancel registration.');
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
            <span className="brand-badge">CampusPulse · Registrations</span>
            <h1 className="dashboard-heading">My Registrations</h1>
            <p className="dashboard-subtitle" style={{ marginBottom: 0 }}>
              View your confirmed and cancelled individual or team event registrations.
            </p>
          </div>

          <div className="action-row">
            {['all', 'confirmed', 'cancelled'].map((statusKey) => (
              <button
                key={statusKey}
                type="button"
                className={`btn btn-sm ${statusFilter === statusKey ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setStatusFilter(statusKey)}
              >
                {statusKey.charAt(0).toUpperCase() + statusKey.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div className="success-alert" role="status">
            {feedback}
          </div>
        )}

        {error && (
          <div className="error-alert" role="alert">
            <strong>Registration Error</strong>
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="state-box" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>Loading your registrations...</p>
          </div>
        ) : visibleRegistrations.length === 0 ? (
          <div className="state-box">
            <h2 className="state-title">No registrations found</h2>
            <p className="state-text">
              {registrations.length === 0
                ? 'You have not registered for any campus events yet.'
                : 'No registrations match the selected status filter.'}
            </p>
            <Link to="/student" className="btn btn-primary btn-sm">
              Browse Upcoming Events
            </Link>
          </div>
        ) : (
          <div className="reg-list">
            {visibleRegistrations.map((reg) => {
              const eventStarted = reg.event
                ? hasEventStarted(reg.event.startDate, reg.event.startTime)
                : false;
              const canCancel =
                reg.registrationStatus === 'confirmed' &&
                reg.userId === userProfile?.uid &&
                !eventStarted &&
                reg.event?.status !== 'completed';

              return (
                <article key={reg.registrationId} className="reg-card">
                  <div className="reg-card-top">
                    <div>
                      <div className="details-badges" style={{ marginBottom: '0.45rem' }}>
                        <span
                          className={`event-status-badge ${reg.registrationStatus === 'confirmed' ? 'event-status--published' : 'event-status--cancelled'}`}
                        >
                          {reg.registrationStatus}
                        </span>
                        <span className="role-badge">
                          {reg.registrationType === 'team' ? 'Team' : 'Individual'}
                        </span>
                        {reg.conflictAcknowledged && (
                          <span className="event-status-badge event-status--draft">
                            Conflict Acknowledged
                          </span>
                        )}
                      </div>
                      <h2 className="event-card-title" style={{ marginBottom: '0.2rem' }}>
                        <Link to={`/events/${reg.eventId}`} className="inline-link">
                          {reg.eventTitle || reg.event?.title || 'Campus Event'}
                        </Link>
                      </h2>
                      {reg.event && (
                        <p className="status-detail" style={{ marginTop: 0 }}>
                          {formatDateRange(reg.event.startDate, reg.event.endDate)} ·{' '}
                          {formatTimeRange(reg.event.startTime, reg.event.endTime)} ·{' '}
                          {reg.event.venue}
                        </p>
                      )}
                    </div>

                    <div className="action-row">
                      <Link
                        to={`/events/${reg.eventId}`}
                        className="btn btn-secondary btn-sm"
                      >
                        Event Details
                      </Link>
                      {canCancel && (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => handleCancel(reg)}
                          disabled={busyId === reg.registrationId}
                        >
                          {busyId === reg.registrationId
                            ? 'Cancelling...'
                            : 'Cancel'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="profile-grid" style={{ marginTop: '0.9rem' }}>
                    <div className="profile-item">
                      <span className="profile-label">Registration ID</span>
                      <span className="profile-value mono">{reg.registrationId}</span>
                    </div>
                    <div className="profile-item">
                      <span className="profile-label">Seats Reserved</span>
                      <span className="profile-value">{reg.participantCount}</span>
                    </div>
                    <div className="profile-item">
                      <span className="profile-label">Registered On</span>
                      <span className="profile-value">
                        {reg.registeredAt
                          ? new Date(reg.registeredAt).toLocaleString()
                          : '—'}
                      </span>
                    </div>
                    {reg.registrationType === 'team' && (
                      <div className="profile-item">
                        <span className="profile-label">Team Name</span>
                        <span className="profile-value">{reg.teamName}</span>
                      </div>
                    )}
                  </div>

                  {reg.registrationType === 'team' &&
                    reg.teamMembers?.length > 0 && (
                      <div className="reg-members-list">
                        <span className="profile-label" style={{ marginBottom: '0.35rem' }}>
                          Team Members
                        </span>
                        <ul>
                          {reg.teamMembers.map((member) => (
                            <li key={member.uid}>
                              <strong>{member.name}</strong> ({member.email})
                              {member.isLeader ? ' — Leader' : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
