import { Link } from 'react-router-dom';
import useAuth from '../hooks/useAuth.js';
import { getRoleHomePath, ROLE_LABELS } from '../utils/roleRoutes.js';

export default function UnauthorizedPage() {
  const { isAuthenticated, role, signOut } = useAuth();
  const homePath = role ? getRoleHomePath(role) : '/login';

  return (
    <main className="page-shell">
      <section className="hero-card" aria-label="Unauthorized Access">
        <span className="brand-badge">403 · Access Restricted</span>
        <h1 className="brand-title">Unauthorized</h1>
        <p className="env-ready-text">
          You do not have permission to view this page.
          {role ? ` Your current verified role is ${ROLE_LABELS[role] || role}.` : ''}
        </p>

        <div className="action-row">
          <Link to={homePath} className="btn btn-primary">
            {isAuthenticated ? 'Go to My Portal' : 'Go to Login'}
          </Link>
          {isAuthenticated && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={signOut}
            >
              Sign Out
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
