import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppNavbar from '../components/common/AppNavbar.jsx';
import useAuth from '../hooks/useAuth.js';
import { getIdToken } from '../services/authService.js';
import {
  assignEventVolunteer,
  fetchEventCheckInStats,
  removeEventVolunteer,
} from '../services/checkInService.js';

export default function OrganizerCheckInPage() {
  const { eventId } = useParams();
  const { firebaseUser } = useAuth();

  const [data, setData] = useState(null);
  const [volunteerEmail, setVolunteerEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const loadStats = useCallback(async () => {
    if (!firebaseUser || !eventId) return;
    setLoading(true);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const res = await fetchEventCheckInStats(eventId, token);
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load check-in dashboard.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, eventId]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  async function handleAssignVolunteer(e) {
    e.preventDefault();
    if (!volunteerEmail.trim()) return;

    setBusy(true);
    setError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      await assignEventVolunteer(eventId, volunteerEmail.trim(), token);
      setFeedback(`Assigned ${volunteerEmail.trim()} to this event.`);
      setVolunteerEmail('');
      await loadStats();
    } catch (err) {
      setError(err.message || 'Unable to assign volunteer.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveVolunteer(vol) {
    setBusy(true);
    setError(null);
    setFeedback(null);

    try {
      const token = await getIdToken(firebaseUser);
      await removeEventVolunteer(eventId, vol.uid, token);
      setFeedback(`Removed ${vol.email} from check-in volunteers.`);
      await loadStats();
    } catch (err) {
      setError(err.message || 'Unable to remove volunteer.');
    } finally {
      setBusy(false);
    }
  }

  const event = data?.event;
  const stats = data?.stats || {
    totalExpected: 0,
    checkedInCount: 0,
    remainingCount: 0,
    progressPercent: 0,
  };
  const recentCheckIns = data?.recentCheckIns || [];
  const volunteers = event?.assignedVolunteers || [];

  return (
    <div className="dashboard-shell">
      <AppNavbar />

      <main className="page-container">
        <div className="page-header">
          <div>
            <Link
              to="/organizer"
              className="btn btn-secondary btn-sm"
              style={{ marginBottom: '0.85rem' }}
            >
              ← Back to My Events
            </Link>
            <h1 className="dashboard-heading">
              {event ? `Check-In Progress: ${event.title}` : 'Check-In Progress'}
            </h1>
            <p className="dashboard-subtitle" style={{ marginBottom: 0 }}>
              Monitor live attendance check-ins and assign authorized volunteers.
            </p>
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

        {loading ? (
          <div className="state-box" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>Loading check-in progress...</p>
          </div>
        ) : event && (
          <>
            <section className="dashboard-card" style={{ marginBottom: '1.5rem' }}>
              <div className="stats-strip" style={{ marginBottom: '0.85rem' }}>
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

            <section className="dashboard-card" style={{ marginBottom: '1.5rem' }}>
              <h2 className="section-title">Assigned Check-In Volunteers</h2>
              <p className="status-detail" style={{ marginTop: 0, marginBottom: '1rem' }}>
                Only assigned volunteers with an active CampusPulse volunteer account can
                scan passes for this event.
              </p>

              <form onSubmit={handleAssignVolunteer} className="teammate-row" style={{ marginBottom: '1rem' }}>
                <input
                  type="email"
                  className="form-input"
                  placeholder="Enter volunteer CampusPulse email..."
                  value={volunteerEmail}
                  onChange={(e) => setVolunteerEmail(e.target.value)}
                  disabled={busy}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || !volunteerEmail.trim()}
                >
                  {busy ? 'Assigning...' : 'Assign Volunteer'}
                </button>
              </form>

              {volunteers.length === 0 ? (
                <p className="status-detail" style={{ marginTop: 0 }}>
                  No volunteers assigned to this event yet.
                </p>
              ) : (
                <div className="volunteer-chips">
                  {volunteers.map((vol) => (
                    <div key={vol.uid} className="volunteer-chip">
                      <span>
                        <strong>{vol.name}</strong> ({vol.email})
                      </span>
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => handleRemoveVolunteer(vol)}
                        disabled={busy}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="dashboard-card">
              <h2 className="section-title">Recent Check-In Activity</h2>
              {recentCheckIns.length === 0 ? (
                <p className="status-detail" style={{ marginTop: 0 }}>
                  No participants have checked in yet.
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
      </main>
    </div>
  );
}
