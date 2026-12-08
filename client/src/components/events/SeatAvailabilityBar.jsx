import { computeSeatMetrics } from '../../utils/eventHelpers.js';

export default function SeatAvailabilityBar({
  totalSeats,
  registeredCount,
  compact = false,
}) {
  const metrics = computeSeatMetrics(totalSeats, registeredCount);
  const fillPercent =
    metrics.totalSeats > 0
      ? Math.round((metrics.registeredCount / metrics.totalSeats) * 100)
      : 0;
  const isFull = metrics.availableSeats === 0 && metrics.totalSeats > 0;

  if (compact) {
    return (
      <div className="seat-compact">
        <div className="seat-compact-row">
          <span className="seat-compact-label">
            {isFull ? 'Sold Out' : `${metrics.availableSeats} seats available`}
          </span>
          <span className="seat-compact-ratio">
            {metrics.registeredCount}/{metrics.totalSeats} registered
          </span>
        </div>
        <div className="seat-progress-track" aria-hidden="true">
          <div
            className={`seat-progress-fill ${isFull ? 'seat-progress-fill--full' : ''}`}
            style={{ width: `${fillPercent}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="seat-panel" aria-label="Live Seat Availability">
      <div className="seat-stats-grid">
        <div className="seat-stat">
          <span className="seat-stat-label">Total Seats</span>
          <span className="seat-stat-value">{metrics.totalSeats}</span>
        </div>
        <div className="seat-stat">
          <span className="seat-stat-label">Registered Seats</span>
          <span className="seat-stat-value">{metrics.registeredCount}</span>
        </div>
        <div className="seat-stat">
          <span className="seat-stat-label">Available Seats</span>
          <span
            className={`seat-stat-value ${isFull ? 'seat-stat-value--full' : 'seat-stat-value--open'}`}
          >
            {metrics.availableSeats}
          </span>
        </div>
      </div>

      <div className="seat-progress-track" aria-hidden="true">
        <div
          className={`seat-progress-fill ${isFull ? 'seat-progress-fill--full' : ''}`}
          style={{ width: `${fillPercent}%` }}
        />
      </div>
    </div>
  );
}
