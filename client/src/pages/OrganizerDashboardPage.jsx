import { useCallback, useEffect, useMemo, useState } from 'react';
import EventDraftGenerator from '../components/ai/EventDraftGenerator.jsx';
import AppNavbar from '../components/common/AppNavbar.jsx';
import AnalyticsCharts from '../components/dashboard/AnalyticsCharts.jsx';
import DashboardFilters from '../components/dashboard/DashboardFilters.jsx';
import EventOverviewTable from '../components/dashboard/EventOverviewTable.jsx';
import SummaryCardsGrid from '../components/dashboard/SummaryCardsGrid.jsx';
import EventCard from '../components/events/EventCard.jsx';
import EventFilters from '../components/events/EventFilters.jsx';
import EventForm from '../components/events/EventForm.jsx';
import useAuth from '../hooks/useAuth.js';
import { getIdToken } from '../services/authService.js';
import {
  cancelEvent,
  createEvent,
  fetchOrganizerEvents,
  publishEvent,
  subscribeToOrganizerEvents,
  updateEvent,
} from '../services/eventService.js';
import {
  downloadAttendanceCsv,
  downloadRegistrationsCsv,
  fetchAttendanceAnalytics,
  fetchOrganizerDashboard,
  fetchRegistrationAnalytics,
} from '../services/organizerService.js';
import { EVENT_STATUSES, filterAndSortEvents } from '../utils/eventHelpers.js';

const INITIAL_DASHBOARD_FILTERS = {
  eventId: 'all',
  category: 'all',
  status: 'all',
  startDate: '',
  endDate: '',
};

const INITIAL_EVENT_FILTERS = {
  search: '',
  category: 'all',
  date: '',
  venue: '',
  status: 'all',
};

const NAV_SECTIONS = [
  { id: 'overview', label: 'Event Management Overview' },
  { id: 'events', label: 'Event Management' },
  { id: 'registrations', label: 'Registration Analytics' },
  { id: 'attendance', label: 'Attendance Analytics' },
  { id: 'exports', label: 'CSV Exports' },
];

export default function OrganizerDashboardPage() {
  const { firebaseUser, userProfile } = useAuth();

  const [activeSection, setActiveSection] = useState('overview');
  const [dashFilters, setDashFilters] = useState(INITIAL_DASHBOARD_FILTERS);
  const [dashboardData, setDashboardData] = useState(null);
  const [regAnalytics, setRegAnalytics] = useState(null);
  const [attAnalytics, setAttAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);

  const [events, setEvents] = useState([]);
  const [eventFilters, setEventFilters] = useState(INITIAL_EVENT_FILTERS);
  const [loadingEvents, setLoadingEvents] = useState(true);

  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [exportingKey, setExportingKey] = useState(null);

  const [showForm, setShowForm] = useState(false);
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [draftSeed, setDraftSeed] = useState(null);
  const [editingEvent, setEditingEvent] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [actionBusyId, setActionBusyId] = useState(null);

  const loadAnalytics = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingAnalytics(true);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const [dash, reg, att] = await Promise.all([
        fetchOrganizerDashboard(dashFilters, token),
        fetchRegistrationAnalytics(dashFilters, token),
        fetchAttendanceAnalytics(dashFilters, token),
      ]);
      setDashboardData(dash);
      setRegAnalytics(reg);
      setAttAnalytics(att);
    } catch (err) {
      setError(err.message || 'Failed to load organizer dashboard analytics.');
    } finally {
      setLoadingAnalytics(false);
    }
  }, [firebaseUser, dashFilters]);

  const loadMyEvents = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingEvents(true);

    try {
      const token = await getIdToken(firebaseUser);
      const list = await fetchOrganizerEvents({}, token);
      setEvents(list);
    } catch (err) {
      setError(err.message || 'Failed to load your events.');
    } finally {
      setLoadingEvents(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    loadMyEvents();
  }, [loadMyEvents]);

  useEffect(() => {
    if (!userProfile?.uid) return undefined;

    const unsubscribe = subscribeToOrganizerEvents(
      userProfile.uid,
      (liveList) => {
        setEvents(liveList);
        setLoadingEvents(false);
      },
      () => {}
    );

    return () => unsubscribe();
  }, [userProfile?.uid]);

  const filteredEvents = useMemo(
    () => filterAndSortEvents(events, eventFilters),
    [events, eventFilters]
  );

  function openCreateForm() {
    setActiveSection('events');
    setEditingEvent(null);
    setDraftSeed(null);
    setFormError(null);
    setShowForm(true);
  }

  function handleTransferDraft(transferred) {
    setActiveSection('events');
    setEditingEvent(null);
    setDraftSeed(transferred);
    setFormError(null);
    setShowAiGenerator(false);
    setShowForm(true);
  }

  function openEditForm(event) {
    setActiveSection('events');
    setEditingEvent(event);
    setDraftSeed(null);
    setFormError(null);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeForm() {
    setShowForm(false);
    setEditingEvent(null);
    setDraftSeed(null);
    setFormError(null);
  }

  async function handleFormSubmit(payload) {
    setSubmitting(true);
    setFormError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      if (editingEvent) {
        const updated = await updateEvent(editingEvent.eventId, payload, token);
        setEvents((prev) =>
          prev.map((item) => (item.eventId === updated.eventId ? updated : item))
        );
        setFeedback(`Updated "${updated.title}".`);
      } else {
        const created = await createEvent(payload, token);
        setEvents((prev) => [...prev, created]);
        setFeedback(
          created.status === EVENT_STATUSES.PUBLISHED
            ? `Published "${created.title}".`
            : `Saved "${created.title}" as a draft.`
        );
      }
      closeForm();
      loadAnalytics();
    } catch (err) {
      setFormError(err.message || 'Unable to save event.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePublish(eventId) {
    setActionBusyId(eventId);
    setError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      const updated = await publishEvent(eventId, token);
      setEvents((prev) =>
        prev.map((item) => (item.eventId === updated.eventId ? updated : item))
      );
      setFeedback(`"${updated.title}" is now published and visible to students.`);
      loadAnalytics();
    } catch (err) {
      setError(err.message || 'Failed to publish event.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleCancel(eventId) {
    const confirmed = window.confirm(
      'Cancel this event? Cancelled events cannot be published again.'
    );
    if (!confirmed) return;

    setActionBusyId(eventId);
    setError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      const updated = await cancelEvent(eventId, token);
      setEvents((prev) =>
        prev.map((item) => (item.eventId === updated.eventId ? updated : item))
      );
      setFeedback(`"${updated.title}" has been cancelled.`);
      loadAnalytics();
    } catch (err) {
      setError(err.message || 'Failed to cancel event.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleExportRegistrations(targetEventId = null) {
    if (!firebaseUser) return;
    const key = targetEventId ? `reg-${targetEventId}` : 'reg-filtered';
    setExportingKey(key);
    setError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      const exportFilters = targetEventId
        ? { eventId: targetEventId }
        : dashFilters;
      const filename = await downloadRegistrationsCsv(exportFilters, token);
      setFeedback(`Exported registrations CSV: ${filename}`);
    } catch (err) {
      setError(err.message || 'Failed to export registrations CSV.');
    } finally {
      setExportingKey(null);
    }
  }

  async function handleExportAttendance(targetEventId = null) {
    if (!firebaseUser) return;
    const key = targetEventId ? `att-${targetEventId}` : 'att-filtered';
    setExportingKey(key);
    setError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      const exportFilters = targetEventId
        ? { eventId: targetEventId }
        : dashFilters;
      const filename = await downloadAttendanceCsv(exportFilters, token);
      setFeedback(`Exported attendance CSV: ${filename}`);
    } catch (err) {
      setError(err.message || 'Failed to export attendance CSV.');
    } finally {
      setExportingKey(null);
    }
  }

  const regTotals = regAnalytics?.totals || {
    totalRegistrations: 0,
    individualRegistrations: 0,
    teamRegistrations: 0,
    totalParticipants: 0,
    confirmedRegistrations: 0,
    cancelledRegistrations: 0,
  };

  const attTotals = attAnalytics?.totals || {
    totalValidPassesIssued: 0,
    checkedInParticipants: 0,
    pendingCheckIns: 0,
    cancelledPassesExcluded: 0,
    checkInPercentage: 0,
  };

  return (
    <div className="dashboard-shell">
      <AppNavbar />

      <div className="organizer-workspace">
        <aside className="organizer-sidebar" aria-label="Organizer Sections">
          <div className="sidebar-heading">Organizer Studio</div>
          <nav className="sidebar-nav">
            {NAV_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                className={`sidebar-link ${activeSection === sec.id ? 'sidebar-link--active' : ''}`}
                onClick={() => setActiveSection(sec.id)}
              >
                {sec.label}
              </button>
            ))}
          </nav>

          <div className="sidebar-cta">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              onClick={openCreateForm}
            >
              + Create Event
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ width: '100%' }}
              onClick={() => {
                setActiveSection('events');
                setShowAiGenerator((prev) => !prev);
              }}
            >
              {showAiGenerator ? 'Hide AI Draft' : 'AI Draft Generator'}
            </button>
          </div>
        </aside>

        <main className="organizer-main">
          <div className="page-header">
            <div>
              <span className="brand-badge">CampusPulse · Event Management</span>
              <h1 className="dashboard-heading">
                {NAV_SECTIONS.find((s) => s.id === activeSection)?.label ||
                  'Organizer Event Management'}
              </h1>
              <p className="dashboard-subtitle" style={{ marginBottom: 0 }}>
                Create and manage campus events, track registrations and
                attendance, and export reports.
              </p>
            </div>

            <div className="action-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  loadAnalytics();
                  loadMyEvents();
                }}
                disabled={loadingAnalytics}
              >
                Refresh Data
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openCreateForm}
              >
                + Create Event
              </button>
            </div>
          </div>

          {feedback && (
            <div className="success-alert" role="status">
              {feedback}
            </div>
          )}

          {error && (
            <div className="error-alert" role="alert">
              <strong>Notice</strong>
              <span>{error}</span>
            </div>
          )}

          {activeSection !== 'events' && (
            <DashboardFilters
              filters={dashFilters}
              availableEvents={dashboardData?.availableEvents || []}
              onChange={setDashFilters}
              onReset={() => setDashFilters(INITIAL_DASHBOARD_FILTERS)}
            />
          )}

          {activeSection === 'overview' && (
            <>
              {loadingAnalytics && !dashboardData ? (
                <div className="state-box" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <p>Loading organizer dashboard metrics...</p>
                </div>
              ) : (
                <>
                  <SummaryCardsGrid summary={dashboardData?.summary} />

                  <section style={{ marginTop: '1.75rem' }}>
                    <div className="reg-header" style={{ marginBottom: '0.9rem' }}>
                      <h2 className="section-title" style={{ marginBottom: 0 }}>
                        Event Overview
                      </h2>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setActiveSection('events')}
                      >
                        Go to Event Management →
                      </button>
                    </div>
                    <EventOverviewTable
                      events={dashboardData?.events || []}
                      onEdit={openEditForm}
                      onExportEventRegistrations={handleExportRegistrations}
                      onExportEventAttendance={handleExportAttendance}
                      exportingKey={exportingKey}
                    />
                  </section>

                  <section style={{ marginTop: '1.75rem' }}>
                    <h2 className="section-title">Analytics Visualizations</h2>
                    <AnalyticsCharts
                      registrationAnalytics={regAnalytics}
                      attendanceAnalytics={attAnalytics}
                    />
                  </section>
                </>
              )}
            </>
          )}

          {activeSection === 'events' && (
            <>
              {showAiGenerator && (
                <EventDraftGenerator
                  onTransferToForm={handleTransferDraft}
                  onClose={() => setShowAiGenerator(false)}
                />
              )}

              {showForm && (
                <EventForm
                  key={
                    editingEvent
                      ? editingEvent.eventId
                      : draftSeed
                        ? `draft-${draftSeed.title}`
                        : 'new-event'
                  }
                  initialEvent={editingEvent}
                  initialDraft={draftSeed}
                  onSubmit={handleFormSubmit}
                  onCancel={closeForm}
                  submitting={submitting}
                  serverError={formError}
                />
              )}

              <EventFilters
                filters={eventFilters}
                onChange={setEventFilters}
                onClear={() => setEventFilters(INITIAL_EVENT_FILTERS)}
                showStatusFilter
              />

              {loadingEvents ? (
                <div className="state-box" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <p>Loading your events...</p>
                </div>
              ) : filteredEvents.length === 0 ? (
                <div className="state-box">
                  <h2 className="state-title">
                    {events.length === 0
                      ? 'No events created yet'
                      : 'No matching events'}
                  </h2>
                  <p className="state-text">
                    {events.length === 0
                      ? 'Create your first event manually or use the AI Draft Generator.'
                      : 'Try adjusting or clearing your filters.'}
                  </p>
                </div>
              ) : (
                <section className="events-grid" aria-label="My Created Events">
                  {filteredEvents.map((event) => (
                    <EventCard
                      key={event.eventId}
                      event={event}
                      organizerMode
                      onEdit={openEditForm}
                      onPublish={handlePublish}
                      onCancel={handleCancel}
                      actionBusyId={actionBusyId}
                    />
                  ))}
                </section>
              )}
            </>
          )}

          {activeSection === 'registrations' && (
            <>
              {loadingAnalytics && !regAnalytics ? (
                <div className="state-box" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <p>Loading registration analytics...</p>
                </div>
              ) : (
                <>
                  <section className="summary-cards-grid" aria-label="Registration Metrics">
                    <div className="stat-box">
                      <span className="stat-box-label">Total Registrations</span>
                      <span className="stat-box-value">{regTotals.totalRegistrations}</span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Individual</span>
                      <span className="stat-box-value">{regTotals.individualRegistrations}</span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Team Registrations</span>
                      <span className="stat-box-value">{regTotals.teamRegistrations}</span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Confirmed Participants</span>
                      <span className="stat-box-value stat-value--accent">
                        {regTotals.totalParticipants}
                      </span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Confirmed Records</span>
                      <span className="stat-box-value stat-value--success">
                        {regTotals.confirmedRegistrations}
                      </span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Cancelled Records</span>
                      <span className="stat-box-value">{regTotals.cancelledRegistrations}</span>
                    </div>
                  </section>

                  <div style={{ marginTop: '1.5rem' }}>
                    <AnalyticsCharts
                      registrationAnalytics={regAnalytics}
                      attendanceAnalytics={attAnalytics}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {activeSection === 'attendance' && (
            <>
              {loadingAnalytics && !attAnalytics ? (
                <div className="state-box" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <p>Loading check-in analytics...</p>
                </div>
              ) : (
                <>
                  <section className="summary-cards-grid" aria-label="Attendance Metrics">
                    <div className="stat-box">
                      <span className="stat-box-label">Valid Passes Issued</span>
                      <span className="stat-box-value">{attTotals.totalValidPassesIssued}</span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Checked-In Participants</span>
                      <span className="stat-box-value stat-value--success">
                        {attTotals.checkedInParticipants}
                      </span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Pending Check-Ins</span>
                      <span className="stat-box-value">{attTotals.pendingCheckIns}</span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Check-In Rate</span>
                      <span className="stat-box-value stat-value--accent">
                        {attTotals.checkInPercentage}%
                      </span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Cancelled Passes Excluded</span>
                      <span className="stat-box-value">
                        {attTotals.cancelledPassesExcluded}
                      </span>
                    </div>
                  </section>

                  <section className="table-card" style={{ marginTop: '1.5rem' }}>
                    <div className="table-scroll">
                      <table className="reg-table">
                        <thead>
                          <tr>
                            <th>Event</th>
                            <th>Category</th>
                            <th>Valid Passes</th>
                            <th>Checked In</th>
                            <th>Pending</th>
                            <th>Check-In %</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(attAnalytics?.eventWiseAttendance || []).map((row) => (
                            <tr key={row.eventId}>
                              <td>
                                <strong>{row.eventTitle}</strong>
                              </td>
                              <td>{row.category}</td>
                              <td>{row.validPassesIssued}</td>
                              <td>{row.checkedInCount}</td>
                              <td>{row.pendingCount}</td>
                              <td>{row.checkInPercentage}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}
            </>
          )}

          {activeSection === 'exports' && (
            <section className="exports-grid" aria-label="CSV Exports">
              <div className="dashboard-card">
                <span className="brand-badge">CSV Export</span>
                <h2 className="section-title" style={{ fontSize: '1.25rem' }}>
                  Event Registrations Export
                </h2>
                <p className="dashboard-subtitle" style={{ marginBottom: '1.25rem' }}>
                  Downloads UTF-8 CSV (Excel compatible with BOM and formula-injection
                  protection) for the selected event or all filtered events.
                </p>
                <p className="status-detail" style={{ marginBottom: '1.25rem' }}>
                  Columns: Registration ID, Event Title, Student Name, Student Email,
                  Registration Type, Team Name, Team Members, Participant Count,
                  Registration Status, Registration Date.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleExportRegistrations()}
                  disabled={exportingKey === 'reg-filtered'}
                >
                  {exportingKey === 'reg-filtered'
                    ? 'Preparing CSV...'
                    : 'Download Registrations CSV'}
                </button>
              </div>

              <div className="dashboard-card">
                <span className="brand-badge">CSV Export</span>
                <h2 className="section-title" style={{ fontSize: '1.25rem' }}>
                  Event Attendance Export
                </h2>
                <p className="dashboard-subtitle" style={{ marginBottom: '1.25rem' }}>
                  Downloads participant-level pass & check-in records for the selected
                  event or across all filtered events.
                </p>
                <p className="status-detail" style={{ marginBottom: '1.25rem' }}>
                  Columns: Event Title, Participant Name, Participant Email,
                  Registration ID, Pass Status, Check-In Timestamp, Checked-In Volunteer.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleExportAttendance()}
                  disabled={exportingKey === 'att-filtered'}
                >
                  {exportingKey === 'att-filtered'
                    ? 'Preparing CSV...'
                    : 'Download Attendance CSV'}
                </button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
