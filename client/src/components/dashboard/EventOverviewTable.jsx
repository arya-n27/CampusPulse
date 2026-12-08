import { Link } from 'react-router-dom';
import {
  EVENT_STATUSES,
  formatDateRange,
  STATUS_LABELS,
} from '../../utils/eventHelpers.js';

export default function EventOverviewTable({
  events = [],
  onEdit,
  onExportEventRegistrations,
  onExportEventAttendance,
  exportingKey = null,
}) {
  if (events.length === 0) {
    return (
      <div className="state-box">
        <h3 className="state-title">No events match your filters</h3>
        <p className="state-text">
          Create an event or adjust your dashboard filters to view event metrics.
        </p>
      </div>
    );
  }

  return (
    <div className="table-card">
      <div className="table-scroll">
        <table className="reg-table">
          <thead>
            <tr>
              <th>Event Title</th>
              <th>Category</th>
              <th>Event Date</th>
              <th>Status</th>
              <th>Capacity</th>
              <th>Registered</th>
              <th>Available</th>
              <th>Checked In</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {events.map((evt) => {
              const canEdit =
                evt.status !== EVENT_STATUSES.CANCELLED &&
                evt.status !== EVENT_STATUSES.COMPLETED;

              return (
                <tr key={evt.eventId}>
                  <td>
                    <Link to={`/events/${evt.eventId}`} className="inline-link">
                      <strong>{evt.title}</strong>
                    </Link>
                  </td>
                  <td>{evt.category}</td>
                  <td>{formatDateRange(evt.startDate, evt.endDate)}</td>
                  <td>
                    <span className={`event-status-badge event-status--${evt.status}`}>
                      {STATUS_LABELS[evt.status] || evt.status}
                    </span>
                  </td>
                  <td>{evt.totalSeats}</td>
                  <td>{evt.registeredCount}</td>
                  <td>{evt.availableSeats}</td>
                  <td>{evt.checkedInCount}</td>
                  <td>
                    {evt.createdAt
                      ? new Date(evt.createdAt).toLocaleDateString()
                      : '—'}
                  </td>
                  <td>
                    <div className="table-actions">
                      <Link
                        to={`/events/${evt.eventId}`}
                        className="btn btn-secondary btn-sm"
                      >
                        Details
                      </Link>
                      {canEdit && onEdit && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onEdit(evt)}
                        >
                          Edit
                        </button>
                      )}
                      <Link
                        to={`/organizer/events/${evt.eventId}/registrations`}
                        className="btn btn-secondary btn-sm"
                      >
                        Registrations
                      </Link>
                      <Link
                        to={`/organizer/events/${evt.eventId}/check-in`}
                        className="btn btn-secondary btn-sm"
                      >
                        Check-In
                      </Link>
                      {onExportEventRegistrations && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onExportEventRegistrations(evt.eventId)}
                          disabled={exportingKey === `reg-${evt.eventId}`}
                        >
                          {exportingKey === `reg-${evt.eventId}`
                            ? 'Exporting...'
                            : 'Reg CSV'}
                        </button>
                      )}
                      {onExportEventAttendance && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onExportEventAttendance(evt.eventId)}
                          disabled={exportingKey === `att-${evt.eventId}`}
                        >
                          {exportingKey === `att-${evt.eventId}`
                            ? 'Exporting...'
                            : 'Att CSV'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
