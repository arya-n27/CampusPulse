import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  STATUS_LABELS,
} from '../../utils/eventHelpers.js';

export default function EventFilters({
  filters,
  onChange,
  onClear,
  showStatusFilter = false,
  allowedStatuses = [
    EVENT_STATUSES.DRAFT,
    EVENT_STATUSES.PUBLISHED,
    EVENT_STATUSES.COMPLETED,
    EVENT_STATUSES.CANCELLED,
  ],
}) {
  const hasActiveFilters = Boolean(
    filters.search ||
      (filters.category && filters.category !== 'all') ||
      filters.date ||
      filters.venue ||
      (showStatusFilter && filters.status && filters.status !== 'all')
  );

  function updateField(field, value) {
    onChange({
      ...filters,
      [field]: value,
    });
  }

  return (
    <section className="filter-panel" aria-label="Search and Filter Events">
      <div className="filter-grid">
        <div className="filter-field filter-field--search">
          <label htmlFor="filter-search" className="filter-label">
            Search Title
          </label>
          <input
            id="filter-search"
            type="search"
            className="form-input"
            placeholder="Search events by title..."
            value={filters.search}
            onChange={(e) => updateField('search', e.target.value)}
          />
        </div>

        <div className="filter-field">
          <label htmlFor="filter-category" className="filter-label">
            Category
          </label>
          <select
            id="filter-category"
            className="form-input"
            value={filters.category}
            onChange={(e) => updateField('category', e.target.value)}
          >
            <option value="all">All Categories</option>
            {EVENT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-date" className="filter-label">
            Date
          </label>
          <input
            id="filter-date"
            type="date"
            className="form-input"
            value={filters.date}
            onChange={(e) => updateField('date', e.target.value)}
          />
        </div>

        <div className="filter-field">
          <label htmlFor="filter-venue" className="filter-label">
            Venue
          </label>
          <input
            id="filter-venue"
            type="text"
            className="form-input"
            placeholder="Filter by venue..."
            value={filters.venue}
            onChange={(e) => updateField('venue', e.target.value)}
          />
        </div>

        {showStatusFilter && (
          <div className="filter-field">
            <label htmlFor="filter-status" className="filter-label">
              Status
            </label>
            <select
              id="filter-status"
              className="form-input"
              value={filters.status}
              onChange={(e) => updateField('status', e.target.value)}
            >
              <option value="all">All Statuses</option>
              {allowedStatuses.map((statusKey) => (
                <option key={statusKey} value={statusKey}>
                  {STATUS_LABELS[statusKey] || statusKey}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="filter-footer">
        <span className="filter-sort-note">Sorted by upcoming date</span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onClear}
          disabled={!hasActiveFilters}
        >
          Clear Filters
        </button>
      </div>
    </section>
  );
}
