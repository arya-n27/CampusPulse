import { Link } from 'react-router-dom';
import useAuth from '../hooks/useAuth.js';
import { getRoleHomePath } from '../utils/roleRoutes.js';

export default function NotFoundPage() {
  const { isAuthenticated, role } = useAuth();
  const targetPath = isAuthenticated && role ? getRoleHomePath(role) : '/login';

  return (
    <main className="page-shell">
      <section className="hero-card" aria-label="Page Not Found">
        <span className="brand-badge">404 · Not Found</span>
        <h1 className="brand-title">Page Not Found</h1>
        <p className="env-ready-text">
          The CampusPulse route you requested does not exist.
        </p>

        <div className="action-row">
          <Link to={targetPath} className="btn btn-primary">
            {isAuthenticated ? 'Return to My Portal' : 'Go to Login'}
          </Link>
        </div>
      </section>
    </main>
  );
}
