import { Navigate, Outlet, useLocation } from 'react-router-dom';
import useAuth from '../../hooks/useAuth.js';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { loading, isAuthenticated, role } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <main className="page-shell">
        <section className="hero-card status-card" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p className="env-ready-text" style={{ marginBottom: 0 }}>
            Verifying your CampusPulse session...
          </p>
        </section>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(role)
  ) {
    return (
      <Navigate
        to="/unauthorized"
        replace
        state={{ from: location, requiredRoles: allowedRoles }}
      />
    );
  }

  return children || <Outlet />;
}
