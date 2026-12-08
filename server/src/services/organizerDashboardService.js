import { getAdminDb } from '../config/firebaseAdmin.js';
import { buildCsvDocument, buildCsvFilename } from '../utils/csvExport.js';
import { EVENT_STATUSES, HttpError } from '../utils/eventValidation.js';
import { EVENTS_COLLECTION, sanitizeEvent } from './eventService.js';
import {
  EVENT_PASSES_COLLECTION,
  PASS_STATUSES,
  sanitizePass,
} from './passService.js';
import {
  REGISTRATION_STATUSES,
  REGISTRATION_TYPES,
  REGISTRATIONS_COLLECTION,
  sanitizeRegistration,
} from './registrationService.js';

function matchesOrganizerFilters(event, filters = {}) {
  const category =
    typeof filters.category === 'string' ? filters.category.trim().toLowerCase() : '';
  const status =
    typeof filters.status === 'string' ? filters.status.trim().toLowerCase() : '';
  const startDate =
    typeof filters.startDate === 'string' ? filters.startDate.trim() : '';
  const endDate =
    typeof filters.endDate === 'string' ? filters.endDate.trim() : '';

  if (category && category !== 'all' && event.category.toLowerCase() !== category) {
    return false;
  }

  if (status && status !== 'all' && event.status.toLowerCase() !== status) {
    return false;
  }

  if (startDate && (event.endDate || event.startDate) < startDate) {
    return false;
  }

  if (endDate && event.startDate > endDate) {
    return false;
  }

  return true;
}

/**
 * Load and filter events, registrations, and passes strictly owned by organizerUid.
 */
export async function loadFilteredOrganizerDataset(
  organizerUid,
  filters = {},
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const eventIdFilter =
    typeof filters.eventId === 'string' && filters.eventId.trim() !== 'all'
      ? filters.eventId.trim()
      : '';

  let rawEvents = [];
  if (eventIdFilter) {
    const evtSnap = await db
      .collection(EVENTS_COLLECTION)
      .doc(eventIdFilter)
      .get();
    if (!evtSnap.exists) {
      throw new HttpError(404, 'Event not found.');
    }
    const evt = sanitizeEvent({ eventId: evtSnap.id, ...evtSnap.data() });
    if (evt.organizerId !== organizerUid) {
      throw new HttpError(
        403,
        'Forbidden: You can only access dashboard data and exports for your own events.'
      );
    }
    rawEvents = [evt];
  } else {
    const snap = await db
      .collection(EVENTS_COLLECTION)
      .where('organizerId', '==', organizerUid)
      .get();
    rawEvents = snap.docs.map((d) =>
      sanitizeEvent({ eventId: d.id, ...d.data() })
    );
  }

  const events = rawEvents
    .filter((evt) => matchesOrganizerFilters(evt, filters))
    .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));

  const perEventData = await Promise.all(
    events.map(async (event) => {
      const [regSnap, passSnap] = await Promise.all([
        db
          .collection(REGISTRATIONS_COLLECTION)
          .where('eventId', '==', event.eventId)
          .get(),
        db
          .collection(EVENT_PASSES_COLLECTION)
          .where('eventId', '==', event.eventId)
          .get(),
      ]);

      const registrations = regSnap.docs
        .map((d) => sanitizeRegistration({ registrationId: d.id, ...d.data() }))
        .sort((a, b) =>
          (b.registeredAt || '').localeCompare(a.registeredAt || '')
        );

      const passes = passSnap.docs
        .map((d) => sanitizePass({ passId: d.id, ...d.data() }))
        .sort((a, b) => (b.issuedAt || '').localeCompare(a.issuedAt || ''));

      return { event, registrations, passes };
    })
  );

  const allEventsForSelector = rawEvents
    .map((e) => ({ eventId: e.eventId, title: e.title }))
    .sort((a, b) => a.title.localeCompare(b.title));

  return {
    events,
    perEventData,
    allEventsForSelector,
    selectedEventTitle:
      eventIdFilter && rawEvents[0] ? rawEvents[0].title : 'all-events',
  };
}

function buildEventMetricsRow(event, registrations, passes) {
  const confirmedRegs = registrations.filter(
    (r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED
  );
  const confirmedParticipants = confirmedRegs.reduce(
    (sum, r) => sum + (r.participantCount || 0),
    0
  );

  const validPasses = passes.filter(
    (p) =>
      p.status === PASS_STATUSES.VALID ||
      p.status === PASS_STATUSES.CHECKED_IN
  );
  const checkedInCount = passes.filter(
    (p) => p.status === PASS_STATUSES.CHECKED_IN
  ).length;
  const pendingCheckIns = passes.filter(
    (p) => p.status === PASS_STATUSES.VALID
  ).length;

  const totalSeats = Math.max(0, Number(event.totalSeats) || 0);
  const registeredCount = Math.max(confirmedParticipants, Number(event.registeredCount) || 0);
  const availableSeats = Math.max(0, totalSeats - registeredCount);

  return {
    ...event,
    registeredCount,
    availableSeats,
    confirmedParticipants,
    totalRegistrations: registrations.length,
    confirmedRegistrations: confirmedRegs.length,
    cancelledRegistrations: registrations.length - confirmedRegs.length,
    validPassesCount: validPasses.length,
    checkedInCount,
    pendingCheckIns,
  };
}

export async function getOrganizerDashboard(
  organizerUid,
  filters = {},
  db = getAdminDb()
) {
  const { perEventData, allEventsForSelector } =
    await loadFilteredOrganizerDataset(organizerUid, filters, db);

  const eventRows = perEventData.map(({ event, registrations, passes }) =>
    buildEventMetricsRow(event, registrations, passes)
  );

  const summary = {
    totalEvents: eventRows.length,
    publishedEvents: eventRows.filter((e) => e.status === EVENT_STATUSES.PUBLISHED).length,
    draftEvents: eventRows.filter((e) => e.status === EVENT_STATUSES.DRAFT).length,
    cancelledEvents: eventRows.filter((e) => e.status === EVENT_STATUSES.CANCELLED).length,
    completedEvents: eventRows.filter((e) => e.status === EVENT_STATUSES.COMPLETED).length,
    totalRegistrations: eventRows.reduce((sum, e) => sum + e.totalRegistrations, 0),
    totalConfirmedParticipants: eventRows.reduce(
      (sum, e) => sum + e.confirmedParticipants,
      0
    ),
    totalCheckedInParticipants: eventRows.reduce(
      (sum, e) => sum + e.checkedInCount,
      0
    ),
  };

  return {
    summary,
    events: eventRows,
    availableEvents: allEventsForSelector,
  };
}

export async function getOrganizerEventsOverview(
  organizerUid,
  filters = {},
  db = getAdminDb()
) {
  const { perEventData } = await loadFilteredOrganizerDataset(
    organizerUid,
    filters,
    db
  );
  return perEventData.map(({ event, registrations, passes }) =>
    buildEventMetricsRow(event, registrations, passes)
  );
}

export async function getOrganizerRegistrationAnalytics(
  organizerUid,
  filters = {},
  db = getAdminDb()
) {
  const { perEventData } = await loadFilteredOrganizerDataset(
    organizerUid,
    filters,
    db
  );

  const allRegs = perEventData.flatMap(({ registrations }) => registrations);
  const confirmedRegs = allRegs.filter(
    (r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED
  );
  const cancelledRegs = allRegs.filter(
    (r) => r.registrationStatus === REGISTRATION_STATUSES.CANCELLED
  );
  const individualRegs = allRegs.filter(
    (r) => r.registrationType === REGISTRATION_TYPES.INDIVIDUAL
  );
  const teamRegs = allRegs.filter(
    (r) => r.registrationType === REGISTRATION_TYPES.TEAM
  );

  const totalParticipants = confirmedRegs.reduce(
    (sum, r) => sum + (r.participantCount || 0),
    0
  );

  const eventWiseDistribution = perEventData.map(
    ({ event, registrations }) => {
      const confirmed = registrations.filter(
        (r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED
      );
      const cancelled = registrations.filter(
        (r) => r.registrationStatus === REGISTRATION_STATUSES.CANCELLED
      );
      const individual = registrations.filter(
        (r) => r.registrationType === REGISTRATION_TYPES.INDIVIDUAL
      );
      const team = registrations.filter(
        (r) => r.registrationType === REGISTRATION_TYPES.TEAM
      );
      const confirmedParticipants = confirmed.reduce(
        (sum, r) => sum + (r.participantCount || 0),
        0
      );

      return {
        eventId: event.eventId,
        eventTitle: event.title,
        category: event.category,
        totalRegistrations: registrations.length,
        confirmedRegistrations: confirmed.length,
        cancelledRegistrations: cancelled.length,
        individualRegistrations: individual.length,
        teamRegistrations: team.length,
        confirmedParticipants,
      };
    }
  );

  const categoryMap = new Map();
  for (const { event, registrations } of perEventData) {
    const entry = categoryMap.get(event.category) || {
      category: event.category,
      registrations: 0,
      participants: 0,
    };
    entry.registrations += registrations.length;
    entry.participants += registrations
      .filter((r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED)
      .reduce((sum, r) => sum + (r.participantCount || 0), 0);
    categoryMap.set(event.category, entry);
  }

  const individualParticipants = individualRegs
    .filter((r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED)
    .reduce((sum, r) => sum + (r.participantCount || 0), 0);
  const teamParticipants = teamRegs
    .filter((r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED)
    .reduce((sum, r) => sum + (r.participantCount || 0), 0);

  const trendMap = new Map();
  for (const reg of allRegs) {
    if (!reg.registeredAt || typeof reg.registeredAt !== 'string') continue;
    const dateKey = reg.registeredAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;

    const bucket = trendMap.get(dateKey) || {
      date: dateKey,
      registrations: 0,
      participants: 0,
    };
    bucket.registrations += 1;
    if (reg.registrationStatus === REGISTRATION_STATUSES.CONFIRMED) {
      bucket.participants += reg.participantCount || 0;
    }
    trendMap.set(dateKey, bucket);
  }

  const registrationTrends = Array.from(trendMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return {
    totals: {
      totalRegistrations: allRegs.length,
      individualRegistrations: individualRegs.length,
      teamRegistrations: teamRegs.length,
      totalParticipants,
      confirmedRegistrations: confirmedRegs.length,
      cancelledRegistrations: cancelledRegs.length,
    },
    eventWiseDistribution,
    categoryDistribution: Array.from(categoryMap.values()),
    individualVsTeam: [
      {
        type: 'Individual',
        registrations: individualRegs.length,
        participants: individualParticipants,
      },
      {
        type: 'Team',
        registrations: teamRegs.length,
        participants: teamParticipants,
      },
    ],
    registrationTrends,
  };
}

export async function getOrganizerAttendanceAnalytics(
  organizerUid,
  filters = {},
  db = getAdminDb()
) {
  const { perEventData } = await loadFilteredOrganizerDataset(
    organizerUid,
    filters,
    db
  );

  const allPasses = perEventData.flatMap(({ passes }) => passes);
  const validIssuedPasses = allPasses.filter(
    (p) =>
      p.status === PASS_STATUSES.VALID ||
      p.status === PASS_STATUSES.CHECKED_IN
  );
  const checkedInPasses = allPasses.filter(
    (p) => p.status === PASS_STATUSES.CHECKED_IN
  );
  const pendingPasses = allPasses.filter(
    (p) => p.status === PASS_STATUSES.VALID
  );
  const cancelledPasses = allPasses.filter(
    (p) => p.status === PASS_STATUSES.CANCELLED
  );

  const totalValidPassesIssued = validIssuedPasses.length;
  const checkedInParticipants = checkedInPasses.length;
  const pendingCheckIns = pendingPasses.length;
  const checkInPercentage =
    totalValidPassesIssued > 0
      ? Math.round((checkedInParticipants / totalValidPassesIssued) * 100)
      : 0;

  const eventWiseAttendance = perEventData.map(({ event, passes }) => {
    const issued = passes.filter(
      (p) =>
        p.status === PASS_STATUSES.VALID ||
        p.status === PASS_STATUSES.CHECKED_IN
    );
    const checked = passes.filter(
      (p) => p.status === PASS_STATUSES.CHECKED_IN
    ).length;
    const pending = passes.filter(
      (p) => p.status === PASS_STATUSES.VALID
    ).length;
    const pct =
      issued.length > 0 ? Math.round((checked / issued.length) * 100) : 0;

    return {
      eventId: event.eventId,
      eventTitle: event.title,
      category: event.category,
      validPassesIssued: issued.length,
      checkedInCount: checked,
      pendingCount: pending,
      checkInPercentage: pct,
    };
  });

  return {
    totals: {
      totalValidPassesIssued,
      checkedInParticipants,
      pendingCheckIns,
      cancelledPassesExcluded: cancelledPasses.length,
      checkInPercentage,
    },
    eventWiseAttendance,
  };
}

export async function exportOrganizerRegistrationsCsv(
  organizerUid,
  filters = {},
  db = getAdminDb()
) {
  const { perEventData, selectedEventTitle } =
    await loadFilteredOrganizerDataset(organizerUid, filters, db);

  const headers = [
    'Registration ID',
    'Event Title',
    'Student Name',
    'Student Email',
    'Registration Type',
    'Team Name',
    'Team Members',
    'Participant Count',
    'Registration Status',
    'Registration Date',
  ];

  const rows = [];
  for (const { event, registrations } of perEventData) {
    for (const reg of registrations) {
      const membersFormatted =
        reg.registrationType === REGISTRATION_TYPES.TEAM &&
        Array.isArray(reg.teamMembers)
          ? reg.teamMembers
              .map((m) => `${m.name} (${m.email})${m.isLeader ? ' [Leader]' : ''}`)
              .join('; ')
          : '';

      rows.push([
        reg.registrationId,
        reg.eventTitle || event.title,
        reg.studentName,
        reg.studentEmail,
        reg.registrationType,
        reg.teamName || '',
        membersFormatted,
        reg.participantCount,
        reg.registrationStatus,
        reg.registeredAt || '',
      ]);
    }
  }

  return {
    filename: buildCsvFilename('registrations', selectedEventTitle),
    csv: buildCsvDocument(headers, rows),
    rowCount: rows.length,
  };
}

export async function exportOrganizerAttendanceCsv(
  organizerUid,
  filters = {},
  db = getAdminDb()
) {
  const { perEventData, selectedEventTitle } =
    await loadFilteredOrganizerDataset(organizerUid, filters, db);

  const headers = [
    'Event Title',
    'Participant Name',
    'Participant Email',
    'Registration ID',
    'Pass Status',
    'Check-In Timestamp',
    'Checked-In Volunteer',
  ];

  const rows = [];
  for (const { event, passes } of perEventData) {
    for (const pass of passes) {
      rows.push([
        event.title,
        pass.participantName,
        pass.participantEmail,
        pass.registrationId,
        pass.status,
        pass.checkedInAt || '',
        pass.checkedInByName || pass.checkedInBy || '',
      ]);
    }
  }

  return {
    filename: buildCsvFilename('attendance', selectedEventTitle),
    csv: buildCsvDocument(headers, rows),
    rowCount: rows.length,
  };
}
