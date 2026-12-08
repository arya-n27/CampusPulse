import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppNavbar from '../components/common/AppNavbar.jsx';
import SeatAvailabilityBar from '../components/events/SeatAvailabilityBar.jsx';
import RegistrationPanel from '../components/registration/RegistrationPanel.jsx';
import useAuth from '../hooks/useAuth.js';
import useEventSeats from '../hooks/useEventSeats.js';
import { getIdToken } from '../services/authService.js';
import {
  cancelEvent,
  fetchEventById,
  publishEvent,
} from '../services/eventService.js';
import {
  EVENT_STATUSES,
  formatDateRange,
  formatDeadline,
  formatTimeRange,
  STATUS_LABELS,
} from '../utils/eventHelpers.js';
import { getRoleHomePath, ROLES } from '../utils/roleRoutes.js';

export default function EventDetailsPage() {
  const { id } = useParams();
  const { firebaseUser, userProfile, role } = useAuth();

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [imageError, setImageError] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null);

  const loadEvent = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const token = firebaseUser ? await getIdToken(firebaseUser) : null;
      const fetched = await fetchEventById(id, token);
      setEvent(fetched);
    } catch (err) {
      setError(err.message || 'Unable to load event details.');
    } finally {
      setLoading(false);
    }
  }, [id, firebaseUser]);

  useEffect(() => {
    loadEvent();
  }, [loadEvent]);

  const { liveEvent, totalSeats, registeredCount, availableSeats } = useEventSeats(
    id,
    event
  );

  const displayEvent = liveEvent || event;
  const backPath = getRoleHomePath(role);
  const isOwningOrganizer =
    role === ROLES.ORGANIZER &&
    displayEvent &&
    userProfile?.uid === displayEvent.organizerId;

  async function handlePublish() {
    setActionBusy(true);
    setActionFeedback(null);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const updated = await publishEvent(id, token);
      setEvent(updated);
      setActionFeedback('Event published successfully.');
    } catch (err) {
      setError(err.message || 'Failed to publish event.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCancel() {
    if (!window.confirm('Cancel this event? This action cannot be undone.')) {
      return;
    }

    setActionBusy(true);
    setActionFeedback(null);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const updated = await cancelEvent(id, token);
      setEvent(updated);
      setActionFeedback('Event cancelled.');
    } catch (err) {
      setError(err.message || 'Failed to cancel event.');
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="dashboard-shell">
      <AppNavbar />

      <main className="page-container" style={{ maxWidth: '900px' }}>
        <div style={{ marginBottom: '1.25rem' }}>
          <Link to={backPath} className="btn btn-secondary btn-sm">
            ← Back to {role === ROLES.ORGANIZER ? 'My Events' : 'Events'}
          </Link>
        </div>

        {loading ? (
          <div className="state-box" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>Loading event details...</p>
          </div>
        ) : error && !displayEvent ? (
          <div className="error-alert" role="alert">
            <strong>Event Unavailable</strong>
            <p style={{ margin: '0.35rem 0 0.75rem' }}>{error}</p>
            <Link to={backPath} className="btn btn-secondary btn-sm">
              Return to Portal
            </Link>
          </div>
        ) : (
          <article className="details-card">
            <div className="details-banner">
              {displayEvent.bannerImage && !imageError ? (
                <img
                  src={displayEvent.bannerImage}
                  alt={displayEvent.title}
                  className="details-banner-img"
                  onError={() => setImageError(true)}
                />
              ) : (
                <div className="details-banner-placeholder" aria-hidden="true">
                  <span>{displayEvent.category}</span>
                </div>
              )}
            </div>

            <div className="details-body">
              <div className="details-badges">
                <span className="brand-badge" style={{ marginBottom: 0 }}>
                  {displayEvent.category}
                </span>
                <span className={`event-status-badge event-status--${displayEvent.status}`}>
                  {STATUS_LABELS[displayEvent.status] || displayEvent.status}
                </span>
              </div>

              <h1 className="details-title">{displayEvent.title}</h1>
              <p className="details-organizer">
                Organized by <strong>{displayEvent.organizerName}</strong>
              </p>

              {actionFeedback && (
                <div className="success-alert" role="status">
                  {actionFeedback}
                </div>
              )}

              {error && (
                <div className="error-alert" role="alert">
                  {error}
                </div>
              )}

              <div className="details-meta-grid">
                <div className="profile-item">
                  <span className="profile-label">Date</span>
                  <span className="profile-value">
                    {formatDateRange(displayEvent.startDate, displayEvent.endDate)}
                  </span>
                </div>
                <div className="profile-item">
                  <span className="profile-label">Time</span>
                  <span className="profile-value">
                    {formatTimeRange(displayEvent.startTime, displayEvent.endTime)}
                  </span>
                </div>
                <div className="profile-item">
                  <span className="profile-label">Venue</span>
                  <span className="profile-value">{displayEvent.venue}</span>
                </div>
                <div className="profile-item">
                  <span className="profile-label">Registration Deadline</span>
                  <span className="profile-value">
                    {formatDeadline(displayEvent.registrationDeadline)}
                  </span>
                </div>
              </div>

              <div className="section-divider" />

              <h2 className="section-title">Live Seat Availability</h2>
              <SeatAvailabilityBar
                totalSeats={totalSeats}
                registeredCount={registeredCount}
              />
              <p className="status-detail">
                Real-time seat counter synced with Cloud Firestore ({availableSeats} open of {totalSeats} total).
              </p>

              <div className="section-divider" />

              <h2 className="section-title">About This Event</h2>
              <p className="details-description">{displayEvent.description}</p>

              {role === ROLES.STUDENT && (
                <>
                  <div className="section-divider" />
                  <RegistrationPanel
                    event={displayEvent}
                    availableSeats={availableSeats}
                    onRegistrationUpdated={loadEvent}
                  />
                </>
              )}

              {isOwningOrganizer && (
                <>
                  <div className="section-divider" />
                  <div className="action-row">
                    <Link
                      to={`/organizer/events/${displayEvent.eventId}/registrations`}
                      className="btn btn-primary"
                    >
                      View Registrations
                    </Link>
                    <Link
                      to={`/organizer/events/${displayEvent.eventId}/check-in`}
                      className="btn btn-secondary"
                    >
                      Check-In & Volunteers
                    </Link>
                    {displayEvent.status === EVENT_STATUSES.DRAFT && (
                      <button
                        type="button"
                        className="btn btn-success"
                        onClick={handlePublish}
                        disabled={actionBusy}
                      >
                        {actionBusy ? 'Publishing...' : 'Publish Event'}
                      </button>
                    )}
                    {displayEvent.status !== EVENT_STATUSES.CANCELLED &&
                      displayEvent.status !== EVENT_STATUSES.COMPLETED && (
                        <button
                          type="button"
                          className="btn btn-danger-outline"
                          onClick={handleCancel}
                          disabled={actionBusy}
                        >
                          {actionBusy ? 'Cancelling...' : 'Cancel Event'}
                        </button>
                      )}
                  </div>
                </>
              )}
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
