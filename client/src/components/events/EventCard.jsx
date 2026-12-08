import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  EVENT_STATUSES,
  formatDateRange,
  formatTimeRange,
  STATUS_LABELS,
} from '../../utils/eventHelpers.js';
import SeatAvailabilityBar from './SeatAvailabilityBar.jsx';

export default function EventCard({
  event,
  organizerMode = false,
  onEdit,
  onPublish,
  onCancel,
  actionBusyId = null,
}) {
  const [imageError, setImageError] = useState(false);
  const showBanner = Boolean(event.bannerImage && !imageError);
  const isBusy = actionBusyId === event.eventId;

  const canEdit =
    organizerMode &&
    event.status !== EVENT_STATUSES.CANCELLED &&
    event.status !== EVENT_STATUSES.COMPLETED;
  const canPublish = organizerMode && event.status === EVENT_STATUSES.DRAFT;
  const canCancel =
    organizerMode &&
    event.status !== EVENT_STATUSES.CANCELLED &&
    event.status !== EVENT_STATUSES.COMPLETED;

  return (
    <article className="event-card">
      <div className="event-card-media">
        {showBanner ? (
          <img
            src={event.bannerImage}
            alt={event.title}
            className="event-card-img"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="event-card-placeholder" aria-hidden="true">
            <span>{event.category}</span>
          </div>
        )}
        <span className="event-category-pill">{event.category}</span>
        <span className={`event-status-badge event-status--${event.status}`}>
          {STATUS_LABELS[event.status] || event.status}
        </span>
      </div>

      <div className="event-card-body">
        <h3 className="event-card-title">{event.title}</h3>

        <dl className="event-meta-list">
          <div className="event-meta-row">
            <dt>Date</dt>
            <dd>{formatDateRange(event.startDate, event.endDate)}</dd>
          </div>
          <div className="event-meta-row">
            <dt>Time</dt>
            <dd>{formatTimeRange(event.startTime, event.endTime)}</dd>
          </div>
          <div className="event-meta-row">
            <dt>Venue</dt>
            <dd>{event.venue}</dd>
          </div>
        </dl>

        <SeatAvailabilityBar
          totalSeats={event.totalSeats}
          registeredCount={event.registeredCount}
          compact
        />

        <div className="event-card-actions">
          <Link to={`/events/${event.eventId}`} className="btn btn-primary btn-sm">
            View Details
          </Link>

          {organizerMode && (
            <>
              <Link
                to={`/organizer/events/${event.eventId}/registrations`}
                className="btn btn-secondary btn-sm"
              >
                Registrations
              </Link>
              <Link
                to={`/organizer/events/${event.eventId}/check-in`}
                className="btn btn-secondary btn-sm"
              >
                Check-In
              </Link>
            </>
          )}

          {canEdit && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onEdit?.(event)}
              disabled={isBusy}
            >
              Edit
            </button>
          )}

          {canPublish && (
            <button
              type="button"
              className="btn btn-success btn-sm"
              onClick={() => onPublish?.(event.eventId)}
              disabled={isBusy}
            >
              {isBusy ? 'Working...' : 'Publish'}
            </button>
          )}

          {canCancel && (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => onCancel?.(event.eventId)}
              disabled={isBusy}
            >
              Cancel Event
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
