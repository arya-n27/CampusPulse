import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const CHART_COLORS = [
  '#4f46e5',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#64748b',
];

function EmptyChartMessage({ message }) {
  return <div className="chart-empty">{message}</div>;
}

export default function AnalyticsCharts({
  registrationAnalytics,
  attendanceAnalytics,
}) {
  const eventWiseRegs = (registrationAnalytics?.eventWiseDistribution || []).map(
    (item) => ({
      name:
        item.eventTitle.length > 18
          ? `${item.eventTitle.slice(0, 16)}…`
          : item.eventTitle,
      Confirmed: item.confirmedRegistrations,
      Cancelled: item.cancelledRegistrations,
      Participants: item.confirmedParticipants,
    })
  );

  const categoryDist = (registrationAnalytics?.categoryDistribution || []).filter(
    (c) => c.registrations > 0
  );

  const indVsTeam = (registrationAnalytics?.individualVsTeam || []).map((item) => ({
    name: item.type,
    Registrations: item.registrations,
    Participants: item.participants,
  }));
  const hasIndOrTeam = indVsTeam.some(
    (i) => i.Registrations > 0 || i.Participants > 0
  );

  const eventAttendance = (attendanceAnalytics?.eventWiseAttendance || []).map(
    (item) => ({
      name:
        item.eventTitle.length > 18
          ? `${item.eventTitle.slice(0, 16)}…`
          : item.eventTitle,
      'Checked In': item.checkedInCount,
      Pending: item.pendingCount,
    })
  );
  const hasAttendanceData = eventAttendance.some(
    (i) => i['Checked In'] > 0 || i.Pending > 0
  );

  const trends = registrationAnalytics?.registrationTrends || [];

  return (
    <section className="charts-grid" aria-label="Analytics Visualizations">
      {/* 1. Event-wise Registrations */}
      <div className="chart-card">
        <h3 className="chart-title">Event-Wise Registrations</h3>
        {eventWiseRegs.length === 0 ? (
          <EmptyChartMessage message="No events match the current filters." />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={eventWiseRegs}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Confirmed" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Cancelled" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 2. Registration Distribution by Category */}
      <div className="chart-card">
        <h3 className="chart-title">Registrations by Category</h3>
        {categoryDist.length === 0 ? (
          <EmptyChartMessage message="No registration records available for category breakdown." />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie
                  data={categoryDist}
                  dataKey="registrations"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={88}
                  paddingAngle={3}
                  label
                >
                  {categoryDist.map((entry, idx) => (
                    <Cell
                      key={entry.category}
                      fill={CHART_COLORS[idx % CHART_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 3. Individual vs Team Registrations */}
      <div className="chart-card">
        <h3 className="chart-title">Individual vs Team Registrations</h3>
        {!hasIndOrTeam ? (
          <EmptyChartMessage message="No individual or team registrations recorded yet." />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={indVsTeam}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Registrations" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Participants" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 4. Attendance & Check-In Comparison */}
      <div className="chart-card">
        <h3 className="chart-title">Attendance & Check-In Comparison</h3>
        {!hasAttendanceData ? (
          <EmptyChartMessage message="No valid EventPasses issued yet for attendance comparison." />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={eventAttendance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Checked In" stackId="a" fill="#10b981" />
                <Bar
                  dataKey="Pending"
                  stackId="a"
                  fill="#cbd5e1"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* 5. Registration Trends Over Time */}
      <div className="chart-card chart-card--wide">
        <h3 className="chart-title">Registration Trends Over Time</h3>
        {trends.length === 0 ? (
          <EmptyChartMessage message="Registration trend chart will appear once timestamped registration records exist." />
        ) : (
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="registrations"
                  name="Registrations"
                  stroke="#4f46e5"
                  fill="#eef2ff"
                />
                <Area
                  type="monotone"
                  dataKey="participants"
                  name="Confirmed Participants"
                  stroke="#10b981"
                  fill="#ecfdf5"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
