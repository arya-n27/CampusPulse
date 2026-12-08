import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AppNavbar from '../components/common/AppNavbar.jsx';
import PassCard from '../components/passes/PassCard.jsx';
import useAuth from '../hooks/useAuth.js';
import { getIdToken } from '../services/authService.js';
import { fetchMyPasses, generatePasses } from '../services/passService.js';
import { getCachedPassToken } from '../utils/passTokenCache.js';

export default function MyPassesPage() {
  const { firebaseUser, userProfile } = useAuth();
  const [passes, setPasses] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [regeneratingId, setRegeneratingId] = useState(null);

  const loadPasses = useCallback(async () => {
    if (!firebaseUser || !userProfile?.uid) return;
    setLoading(true);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      await generatePasses({}, token, userProfile.uid);
      const list = await fetchMyPasses(token);
      setPasses(list);
    } catch (err) {
      setError(err.message || 'Unable to load your event passes.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, userProfile?.uid]);

  useEffect(() => {
    loadPasses();
  }, [loadPasses]);

  async function handleRegenerate(pass) {
    if (!firebaseUser || !userProfile?.uid) return;
    setRegeneratingId(pass.passId);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      await generatePasses(
        { registrationId: pass.registrationId, reissue: true },
        token,
        userProfile.uid
      );
      const updatedList = await fetchMyPasses(token);
      setPasses(updatedList);
    } catch (err) {
      setError(err.message || 'Unable to regenerate QR code.');
    } finally {
      setRegeneratingId(null);
    }
  }

  const visiblePasses = useMemo(() => {
    if (statusFilter === 'all') return passes;
    return passes.filter((p) => p.status === statusFilter);
  }, [passes, statusFilter]);

  return (
    <div className="dashboard-shell">
      <div className="no-print">
        <AppNavbar />
      </div>

      <main className="page-container">
        <div className="page-header no-print">
          <div>
            <span className="brand-badge">CampusPulse · Event Passes</span>
            <h1 className="dashboard-heading">My Passes</h1>
            <p className="dashboard-subtitle" style={{ marginBottom: 0 }}>
              Present your QR pass at the event venue for volunteer check-in.
            </p>
          </div>

          <div className="action-row">
            {[
              { key: 'all', label: 'All' },
              { key: 'valid', label: 'Valid' },
              { key: 'checked_in', label: 'Checked In' },
              { key: 'cancelled', label: 'Cancelled' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`btn btn-sm ${statusFilter === tab.key ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setStatusFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="error-alert no-print" role="alert">
            <strong>Pass Error</strong>
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="state-box" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <p>Loading your digital passes...</p>
          </div>
        ) : visiblePasses.length === 0 ? (
          <div className="state-box">
            <h2 className="state-title">No passes found</h2>
            <p className="state-text">
              {passes.length === 0
                ? 'Confirmed event registrations automatically generate QR entry passes here.'
                : 'No passes match the selected filter.'}
            </p>
            <Link to="/student" className="btn btn-primary btn-sm">
              Browse Upcoming Events
            </Link>
          </div>
        ) : (
          <div className="passes-list">
            {visiblePasses.map((pass) => (
              <PassCard
                key={pass.passId}
                pass={pass}
                qrToken={getCachedPassToken(userProfile?.uid, pass.passId)}
                onRegenerate={handleRegenerate}
                regenerating={regeneratingId === pass.passId}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
