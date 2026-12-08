import AppNavbar from '../components/common/AppNavbar.jsx';
import FestConciergePanel from '../components/ai/FestConciergePanel.jsx';

export default function FestConciergePage() {
  return (
    <div className="dashboard-shell">
      <AppNavbar />

      <main className="page-container" style={{ maxWidth: '940px' }}>
        <FestConciergePanel />
      </main>
    </div>
  );
}
