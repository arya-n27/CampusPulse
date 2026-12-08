import { Link, useLocation } from 'react-router-dom';
import useAuth from '../../hooks/useAuth.js';
import { getRoleHomePath, ROLE_LABELS, ROLES } from '../../utils/roleRoutes.js';

export default function AppNavbar() {
  const { userProfile, role, signOut, authActionLoading } = useAuth();
  const location = useLocation();
  const homePath = getRoleHomePath(role);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <Link to={homePath} className="topbar-brand topbar-brand-link">
          <span className="brand-dot" aria-hidden="true" />
          <span className="topbar-title">CampusPulse</span>
          {role && <span className="role-badge">{ROLE_LABELS[role] || role}</span>}
        </Link>

        {role === ROLES.STUDENT && (
          <nav className="topbar-nav" aria-label="Student Navigation">
            <Link
              to="/student"
              className={`nav-link ${location.pathname === '/student' ? 'nav-link--active' : ''}`}
            >
              Browse Events
            </Link>
            <Link
              to="/student/registrations"
              className={`nav-link ${location.pathname === '/student/registrations' ? 'nav-link--active' : ''}`}
            >
              My Registrations
            </Link>
            <Link
              to="/student/passes"
              className={`nav-link ${location.pathname === '/student/passes' ? 'nav-link--active' : ''}`}
            >
              My Passes
            </Link>
            <Link
              to="/student/concierge"
              className={`nav-link ${location.pathname === '/student/concierge' ? 'nav-link--active' : ''}`}
            >
              Fest Concierge
            </Link>
          </nav>
        )}

        {role === ROLES.ORGANIZER && (
          <nav className="topbar-nav" aria-label="Organizer Navigation">
            <Link
              to="/organizer"
              className={`nav-link ${location.pathname === '/organizer' ? 'nav-link--active' : ''}`}
            >
              Manage Events
            </Link>
          </nav>
        )}
      </div>

      <div className="topbar-actions">
        <div className="user-chip">
          {userProfile?.photoURL ? (
            <img
              src={userProfile.photoURL}
              alt={userProfile.name}
              className="user-avatar"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="user-avatar-fallback" aria-hidden="true">
              {(userProfile?.name || 'C').charAt(0).toUpperCase()}
            </span>
          )}
          <div className="user-meta">
            <span className="user-name">{userProfile?.name}</span>
            <span className="user-email">{userProfile?.email}</span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={signOut}
          disabled={authActionLoading}
        >
          {authActionLoading ? 'Signing out...' : 'Sign Out'}
        </button>
      </div>
    </header>
  );
}
