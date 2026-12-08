import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/common/ProtectedRoute.jsx';
import useAuth from './hooks/useAuth.js';
import EventDetailsPage from './pages/EventDetailsPage.jsx';
import FestConciergePage from './pages/FestConciergePage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MyPassesPage from './pages/MyPassesPage.jsx';
import MyRegistrationsPage from './pages/MyRegistrationsPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import OrganizerCheckInPage from './pages/OrganizerCheckInPage.jsx';
import OrganizerDashboardPage from './pages/OrganizerDashboardPage.jsx';
import OrganizerRegistrationsPage from './pages/OrganizerRegistrationsPage.jsx';
import StudentDashboardPage from './pages/StudentDashboardPage.jsx';
import UnauthorizedPage from './pages/UnauthorizedPage.jsx';
import VolunteerDashboardPage from './pages/VolunteerDashboardPage.jsx';
import { getRoleHomePath, ROLES } from './utils/roleRoutes.js';

function RootRedirect() {
  const { loading, isAuthenticated, role } = useAuth();

  if (loading) {
    return (
      <main className="page-shell">
        <section className="hero-card status-card" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p className="env-ready-text" style={{ marginBottom: 0 }}>
            Loading CampusPulse...
          </p>
        </section>
      </main>
    );
  }

  if (isAuthenticated && role) {
    return <Navigate to={getRoleHomePath(role)} replace />;
  }

  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute allowedRoles={[ROLES.STUDENT]} />}>
        <Route path="/student" element={<StudentDashboardPage />} />
        <Route path="/student/registrations" element={<MyRegistrationsPage />} />
        <Route path="/student/passes" element={<MyPassesPage />} />
        <Route path="/student/concierge" element={<FestConciergePage />} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={[ROLES.ORGANIZER]} />}>
        <Route path="/organizer" element={<OrganizerDashboardPage />} />
        <Route
          path="/organizer/events/:eventId/registrations"
          element={<OrganizerRegistrationsPage />}
        />
        <Route
          path="/organizer/events/:eventId/check-in"
          element={<OrganizerCheckInPage />}
        />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={[ROLES.VOLUNTEER]} />}>
        <Route path="/volunteer" element={<VolunteerDashboardPage />} />
      </Route>

      <Route
        element={
          <ProtectedRoute
            allowedRoles={[ROLES.STUDENT, ROLES.ORGANIZER, ROLES.VOLUNTEER]}
          />
        }
      >
        <Route path="/events/:id" element={<EventDetailsPage />} />
      </Route>

      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      <Route path="/not-found" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/not-found" replace />} />
    </Routes>
  );
}
