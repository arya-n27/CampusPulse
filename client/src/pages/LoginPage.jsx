import { Navigate } from 'react-router-dom';
import useAuth from '../hooks/useAuth.js';
import { getRoleHomePath } from '../utils/roleRoutes.js';

export default function LoginPage() {
  const {
    isAuthenticated,
    role,
    loading,
    authActionLoading,
    error,
    clearError,
    isFirebaseConfigured,
    signInWithGoogle,
  } = useAuth();

  if (!loading && isAuthenticated && role) {
    return <Navigate to={getRoleHomePath(role)} replace />;
  }

  async function handleGoogleLogin() {
    clearError();
    try {
      await signInWithGoogle();
    } catch {
      // Error state is already stored in AuthContext
    }
  }

  const isBusy = loading || authActionLoading;

  return (
    <main className="page-shell">
      <section className="hero-card" aria-label="CampusPulse Login">
        <span className="brand-badge">CampusPulse · Campus Events</span>
        <h1 className="brand-title">CampusPulse</h1>
        <p className="brand-tagline">Your Campus. Your Events. One Pulse.</p>
        <p className="env-ready-text">
          Sign in with your Google account to discover campus events, register
          for seats, and access your digital passes.
        </p>

        {!isFirebaseConfigured && (
          <div className="config-warning" role="alert">
            <strong>Sign-In Temporarily Unavailable</strong>
            <span>
              Authentication service is not configured yet. Please try again
              later or contact your campus administrator.
            </span>
          </div>
        )}

        {error && (
          <div className="error-alert" role="alert">
            <strong>Authentication Error</strong>
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          className="btn-google"
          onClick={handleGoogleLogin}
          disabled={!isFirebaseConfigured || isBusy}
        >
          {isBusy ? (
            <>
              <span className="spinner spinner--sm" aria-hidden="true" />
              <span>
                {authActionLoading
                  ? 'Signing in with Google...'
                  : 'Checking session...'}
              </span>
            </>
          ) : (
            <>
              <svg
                className="google-icon"
                viewBox="0 0 24 24"
                width="20"
                height="20"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              <span>Continue with Google</span>
            </>
          )}
        </button>
      </section>
    </main>
  );
}
