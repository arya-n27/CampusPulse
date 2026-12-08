import { useCallback, useEffect, useState } from 'react';
import AppNavbar from '../components/common/AppNavbar.jsx';
import QrScannerPanel from '../components/scanner/QrScannerPanel.jsx';
import useAuth from '../hooks/useAuth.js';
import { getIdToken } from '../services/authService.js';
import {
  fetchCheckInEvents,
  fetchEventCheckInStats,
  verifyCheckInToken,
} from '../services/checkInService.js';
import { formatDateRange, formatTimeRange } from '../utils/eventHelpers.js';

export default function VolunteerDashboardPage() {
  const { firebaseUser } = useAuth();
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [statsData, setStatsData] = useState(null);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingStats, setLoadingStats] = useState(false);
  const [error, setError] = useState(null);
  const [scanOutcome, setScanOutcome] = useState(null);

  const loadAuthorizedEvents = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingEvents(true);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const list = await fetchCheckInEvents(token);
      setEvents(list);
      if (list.length > 0) {
        setSelectedEventId((prev) =>
          prev && list.some((e) => e.eventId === prev) ? prev : list[0].eventId
        );
      }
    } catch (err) {
      setError(err.message || 'Unable to load assigned check-in events.');
    } finally {
      setLoadingEvents(false);
    }
  }, [firebaseUser]);

  const loadEventStats = useCallback(
    async (eventId) => {
      if (!firebaseUser || !eventId) return;
      setLoadingStats(true);
      try {
        const token = await getIdToken(firebaseUser);
        const data = await fetchEventCheckInStats(eventId, token);
        setStatsData(data);
      } catch (err) {
        setError(err.message || 'Unable to load check-in statistics.');
      } finally {
        setLoadingStats(false);
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    loadAuthorizedEvents();
  }, [loadAuthorizedEvents]);

  useEffect(() => {
    if (selectedEventId) {
      setScanOutcome(null);
      loadEventStats(selectedEventId);
    } else {
      setStatsData(null);
    }
  }, [selectedEventId, loadEventStats]);

  async function handleVerifyToken(rawToken) {
    if (!firebaseUser || !selectedEventId) return;
    setScanOutcome(null);

    try {
      const idToken = await getIdToken(firebaseUser);
      const result = await verifyCheckInToken(
        { eventId: selectedEventId, token: rawToken },
        idToken
      );
      setScanOutcome({
        kind: 'success',
        title: 'Check-In Confirmed',
        message: result.message,
        pass: result.pass,
        registration: result.registration,
      });
      await loadEventStats(selectedEventId);
    } catch (err) {
      const isDuplicate = err.data?.code === 'ALREADY_CHECKED_IN';
      setScanOutcome({
        kind: isDuplicate ? 'duplicate' : 'error',
        title: isDuplicate ? 'Duplicate Scan Detected' : 'Invalid / Rejected Pass',
        message: err.message || 'Pass verification failed.',
        pass: err.data?.pass || null,
      });
    }
  }

  const selectedEvent =
    statsData?.event || events.find((e) => e.eventId === selectedEventId) || null;
  const stats = statsData?.stats || {
    totalExpected: 0,
    checkedInCount: 0,
    remainingCount: 0,
    progressPercent: 0,
  };
  const recentCheckIns = statsData?.recentCheckIns || [];

  return (
    <div className="dashboard-shell">
      <AppNavbar />

      <main className="page-container">
        <div className="page-header">
          <div>
            <span className="brand-badge">CampusPulse · Check-In</span>
            <h1 className="dashboard-heading">Event Check-In & Pass Verification</h1>
            <p className="dashboard-subtitle" style={{ marginBottom: 0 }}>
              Select an assigned event, scan participant QR passes, and monitor
              live attendance.
            </p>
          </div>
        </div>

        {error && (
          <div className="error-alert" role="alert">
            <strong>Check-In Error</strong>
            <span>{error}</span>
          </div>
        )}

        {loadingEvents ? (
          <div className="state-box" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>Loading your assigned events...</p>
          </div>
        ) : events.length === 0 ? (
          <div className="state-box">
            <h2 className="state-title">No assigned events yet</h2>
            <p className="state-text">
              An event organizer must assign your CampusPulse volunteer email to
              an event before you can check in participants.
            </p>
          </div>
        ) : (
          <>
            <section className="filter-panel" aria-label="Select Assigned Event">
              <label htmlFor="volunteer-event-select" className="form-label">
                Assigned Event
              </label>
              <select
                id="volunteer-event-select"
                className="form-input"
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
              >
                {events.map((evt) => (
                  <option key={evt.eventId} value={evt.eventId}>
                    {evt.title} — {formatDateRange(evt.startDate, evt.endDate)} ({evt.venue})
                  </option>
                ))}
              </select>
            </section>

            {selectedEvent && (
              <>
                <section className="dashboard-card" style={{ marginBottom: '1.5rem' }}>
                  <div className="reg-card-top">
                    <div>
                      <h2 className="section-title" style={{ fontSize: '1.3rem', marginBottom: '0.2rem' }}>
                        {selectedEvent.title}
                      </h2>
                      <p className="status-detail" style={{ marginTop: 0 }}>
                        {formatDateRange(selectedEvent.startDate, selectedEvent.endDate)} ·{' '}
                        {formatTimeRange(selectedEvent.startTime, selectedEvent.endTime)} ·{' '}
                        {selectedEvent.venue}
                      </p>
                    </div>
                    {loadingStats && <div className="spinner spinner--sm" aria-label="Refreshing stats" />}
                  </div>

                  <div className="stats-strip" style={{ marginTop: '1.1rem', marginBottom: '0.85rem' }}>
                    <div className="stat-box">
                      <span className="stat-box-label">Expected Attendees</span>
                      <span className="stat-box-value">{stats.totalExpected}</span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Checked In</span>
                      <span className="stat-box-value" style={{ color: 'var(--status-ok-text)' }}>
                        {stats.checkedInCount}
                      </span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Remaining</span>
                      <span className="stat-box-value">{stats.remainingCount}</span>
                    </div>
                    <div className="stat-box">
                      <span className="stat-box-label">Progress</span>
                      <span className="stat-box-value">{stats.progressPercent}%</span>
                    </div>
                  </div>

                  <div className="seat-progress-track" aria-hidden="true">
                    <div
                      className="seat-progress-fill"
                      style={{ width: `${stats.progressPercent}%` }}
                    />
                  </div>
                </section>

                {scanOutcome && (
                  <div
                    role="alert"
                    className={
                      scanOutcome.kind === 'success'
                        ? 'success-alert'
                        : scanOutcome.kind === 'duplicate'
                          ? 'config-warning'
                          : 'error-alert'
                    }
                  >
                    <strong>{scanOutcome.title}</strong>
                    <p>{scanOutcome.message}</p>
                    {scanOutcome.pass && (
                      <p style={{ marginTop: '0.4rem', fontSize: '0.85rem' }}>
                        Participant: <strong>{scanOutcome.pass.participantName}</strong> (
                        {scanOutcome.pass.participantEmail})
                        {scanOutcome.registration?.teamName
                          ? ` · Team: ${scanOutcome.registration.teamName}`
                          : ''}
                        {scanOutcome.pass.checkedInAt
                          ? ` · Checked in at ${new Date(scanOutcome.pass.checkedInAt).toLocaleTimeString()}`
                          : ''}
                      </p>
                    )}
                  </div>
                )}

                <QrScannerPanel
                  eventId={selectedEventId}
                  onVerifyToken={handleVerifyToken}
                />

                <section className="dashboard-card" style={{ marginTop: '1.5rem' }}>
                  <h2 className="section-title">Recent Check-In Activity</h2>
                  {recentCheckIns.length === 0 ? (
                    <p className="status-detail" style={{ marginTop: 0 }}>
                      No participants checked in for this event yet.
                    </p>
                  ) : (
                    <div className="table-scroll">
                      <table className="reg-table">
                        <thead>
                          <tr>
                            <th>Participant</th>
                            <th>Email</th>
                            <th>Type / Team</th>
                            <th>Checked In At</th>
                            <th>Checked In By</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentCheckIns.map((item) => (
                            <tr key={item.passId}>
                              <td>
                                <strong>{item.participantName}</strong>
                              </td>
                              <td>{item.participantEmail}</td>
                              <td style={{ textTransform: 'capitalize' }}>
                                {item.registrationType}
                                {item.teamName ? ` (${item.teamName})` : ''}
                              </td>
                              <td>
                                {item.checkedInAt
                                  ? new Date(item.checkedInAt).toLocaleString()
                                  : '—'}
                              </td>
                              <td>{item.checkedInByName || item.checkedInBy || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
