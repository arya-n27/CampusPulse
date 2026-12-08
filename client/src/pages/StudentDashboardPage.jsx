import { useCallback, useEffect, useMemo, useState } from 'react';
import FestConciergePanel from '../components/ai/FestConciergePanel.jsx';
import AppNavbar from '../components/common/AppNavbar.jsx';
import EventCard from '../components/events/EventCard.jsx';
import EventFilters from '../components/events/EventFilters.jsx';
import useAuth from '../hooks/useAuth.js';
import { getIdToken } from '../services/authService.js';
import {
  fetchPublishedEvents,
  subscribeToPublishedEvents,
} from '../services/eventService.js';
import { filterAndSortEvents } from '../utils/eventHelpers.js';

const INITIAL_FILTERS = {
  search: '',
  category: 'all',
  date: '',
  venue: '',
  status: 'published',
};

export default function StudentDashboardPage() {
  const { firebaseUser } = useAuth();
  const [events, setEvents] = useState([]);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showConcierge, setShowConcierge] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const token = firebaseUser ? await getIdToken(firebaseUser) : null;
      const list = await fetchPublishedEvents({}, token);
      setEvents(list);
    } catch (err) {
      setError(err.message || 'Failed to load published events.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  // Real-time Firestore listener keeps seat counts and newly published events live
  useEffect(() => {
    const unsubscribe = subscribeToPublishedEvents(
      (liveList) => {
        setEvents(liveList);
        setLoading(false);
      },
      () => {
        // If Firestore rules/client are unconfigured, REST API data remains active
      }
    );

    return () => unsubscribe();
  }, []);

  const visibleEvents = useMemo(
    () => filterAndSortEvents(events, filters, { onlyPublished: true }),
    [events, filters]
  );

  return (
    <div className="dashboard-shell">
      <AppNavbar />

      <main className="page-container">
        <div className="page-header">
          <div>
            <span className="brand-badge">CampusPulse · Events</span>
            <h1 className="dashboard-heading">Upcoming Campus Events</h1>
            <p className="dashboard-subtitle" style={{ marginBottom: 0 }}>
              Discover upcoming campus events, check live seat availability, and
              register in seconds.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowConcierge((prev) => !prev)}
          >
            {showConcierge ? 'Hide Fest Concierge' : 'Ask Fest Concierge (AI)'}
          </button>
        </div>

        {showConcierge && (
          <div style={{ marginBottom: '1.5rem' }}>
            <FestConciergePanel onClose={() => setShowConcierge(false)} />
          </div>
        )}

        <EventFilters
          filters={filters}
          onChange={setFilters}
          onClear={() => setFilters(INITIAL_FILTERS)}
          showStatusFilter={false}
        />

        {loading ? (
          <div className="state-box" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>Loading upcoming events...</p>
          </div>
        ) : error && events.length === 0 ? (
          <div className="error-alert" role="alert">
            <strong>Unable to Load Events</strong>
            <p style={{ margin: '0.35rem 0 0.75rem' }}>{error}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadEvents}>
              Retry
            </button>
          </div>
        ) : visibleEvents.length === 0 ? (
          <div className="state-box">
            <h2 className="state-title">No matching events found</h2>
            <p className="state-text">
              {events.length === 0
                ? 'There are no published events available right now. Check back soon!'
                : 'Try adjusting or clearing your search and filter criteria.'}
            </p>
            {events.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFilters(INITIAL_FILTERS)}
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <section className="events-grid" aria-label="Published Events">
            {visibleEvents.map((event) => (
              <EventCard key={event.eventId} event={event} />
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
