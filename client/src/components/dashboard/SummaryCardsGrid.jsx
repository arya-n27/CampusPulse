export default function SummaryCardsGrid({ summary }) {
  const cards = [
    { label: 'Total Events Created', value: summary?.totalEvents ?? 0 },
    { label: 'Published Events', value: summary?.publishedEvents ?? 0, tone: 'accent' },
    { label: 'Draft Events', value: summary?.draftEvents ?? 0 },
    { label: 'Cancelled Events', value: summary?.cancelledEvents ?? 0 },
    { label: 'Total Registrations', value: summary?.totalRegistrations ?? 0 },
    {
      label: 'Confirmed Participants',
      value: summary?.totalConfirmedParticipants ?? 0,
      tone: 'accent',
    },
    {
      label: 'Checked-In Participants',
      value: summary?.totalCheckedInParticipants ?? 0,
      tone: 'success',
    },
  ];

  return (
    <section className="summary-cards-grid" aria-label="Dashboard Summary">
      {cards.map((card) => (
        <div key={card.label} className="stat-box">
          <span className="stat-box-label">{card.label}</span>
          <span
            className={`stat-box-value ${
              card.tone === 'success'
                ? 'stat-value--success'
                : card.tone === 'accent'
                  ? 'stat-value--accent'
                  : ''
            }`}
          >
            {card.value}
          </span>
        </div>
      ))}
    </section>
  );
}
