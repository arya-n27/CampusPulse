import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  STATUS_LABELS,
} from '../../utils/eventHelpers.js';

export default function DashboardFilters({
  filters,
  availableEvents = [],
  onChange,
  onReset,
}) {
  const hasFilters = Boolean(
    (filters.eventId && filters.eventId !== 'all') ||
      (filters.category && filters.category !== 'all') ||
      (filters.status && filters.status !== 'all') ||
      filters.startDate ||
      filters.endDate
  );

  function updateField(field, value) {
    onChange({
      ...filters,
      [field]: value,
    });
  }

  return (
    <section className="filter-panel" aria-label="Dashboard Filters">
      <div className="filter-grid">
        <div className="filter-field">
          <label htmlFor="dash-event" className="filter-label">
            Event
          </label>
          <select
            id="dash-event"
            className="form-input"
            value={filters.eventId}
            onChange={(e) => updateField('eventId', e.target.value)}
          >
            <option value="all">All My Events</option>
            {availableEvents.map((evt) => (
              <option key={evt.eventId} value={evt.eventId}>
                {evt.title}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="dash-category" className="filter-label">
            Category
          </label>
          <select
            id="dash-category"
            className="form-input"
            value={filters.category}
            onChange={(e) => updateField('category', e.target.value)}
          >
            <option value="all">All Categories</option>
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="dash-status" className="filter-label">
            Status
          </label>
          <select
            id="dash-status"
            className="form-input"
            value={filters.status}
            onChange={(e) => updateField('status', e.target.value)}
          >
            <option value="all">All Statuses</option>
            {Object.values(EVENT_STATUSES).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st] || st}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="dash-start-date" className="filter-label">
            From Date
          </label>
          <input
            id="dash-start-date"
            type="date"
            className="form-input"
            value={filters.startDate}
            onChange={(e) => updateField('startDate', e.target.value)}
          />
        </div>

        <div className="filter-field">
          <label htmlFor="dash-end-date" className="filter-label">
            To Date
          </label>
          <input
            id="dash-end-date"
            type="date"
            className="form-input"
            value={filters.endDate}
            onChange={(e) => updateField('endDate', e.target.value)}
          />
        </div>
      </div>

      <div className="filter-footer">
        <span className="filter-sort-note">
          Filters apply to summary stats, analytics charts, event table, and CSV exports.
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onReset}
          disabled={!hasFilters}
        >
          Reset Filters
        </button>
      </div>
    </section>
  );
}
