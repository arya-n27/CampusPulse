export const EVENT_CATEGORIES = Object.freeze([
  'Technical',
  'Cultural',
  'Sports',
  'Workshop',
  'Seminar',
  'Hackathon',
  'Other',
]);

export const EVENT_STATUSES = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

export const STATUS_LABELS = Object.freeze({
  draft: 'Draft',
  published: 'Published',
  completed: 'Completed',
  cancelled: 'Cancelled',
});

export const PARTICIPATION_MODES = Object.freeze({
  INDIVIDUAL: 'individual',
  TEAM: 'team',
  BOTH: 'both',
});

export const PARTICIPATION_LABELS = Object.freeze({
  individual: 'Individual Only',
  team: 'Team Only',
  both: 'Individual & Team',
});

/**
 * Compute consistent non-negative seat metrics capped at totalSeats.
 */
export function computeSeatMetrics(totalSeats, registeredCount = 0) {
  const safeTotal = Math.max(0, Math.floor(Number(totalSeats) || 0));
  const safeRegistered = Math.max(
    0,
    Math.min(safeTotal, Math.floor(Number(registeredCount) || 0))
  );
  const availableSeats = Math.max(
    0,
    Math.min(safeTotal, safeTotal - safeRegistered)
  );

  return {
    totalSeats: safeTotal,
    registeredCount: safeRegistered,
    availableSeats,
  };
}

export function normalizeEventDoc(id, data = {}) {
  const seatMetrics = computeSeatMetrics(data.totalSeats, data.registeredCount);
  const mode = Object.values(PARTICIPATION_MODES).includes(data.participationMode)
    ? data.participationMode
    : PARTICIPATION_MODES.INDIVIDUAL;

  return {
    eventId: data.eventId || id,
    title: data.title || '',
    description: data.description || '',
    category: data.category || 'Other',
    bannerImage: data.bannerImage || '',
    venue: data.venue || '',
    startDate: data.startDate || '',
    endDate: data.endDate || '',
    startTime: data.startTime || '',
    endTime: data.endTime || '',
    registrationDeadline: data.registrationDeadline || '',
    totalSeats: seatMetrics.totalSeats,
    registeredCount: seatMetrics.registeredCount,
    availableSeats: seatMetrics.availableSeats,
    participationMode: mode,
    minTeamSize: Math.max(2, Number(data.minTeamSize) || 2),
    maxTeamSize: Math.max(2, Number(data.maxTeamSize) || 4),
    organizerId: data.organizerId || '',
    organizerName: data.organizerName || 'Campus Organizer',
    status: data.status || EVENT_STATUSES.DRAFT,
  };
}

export function filterAndSortEvents(events = [], filters = {}, { onlyPublished = false } = {}) {
  const search = (filters.search || '').trim().toLowerCase();
  const category = (filters.category || '').trim().toLowerCase();
  const date = (filters.date || '').trim();
  const venue = (filters.venue || '').trim().toLowerCase();
  const status = (filters.status || '').trim().toLowerCase();

  return events
    .filter((event) => {
      if (onlyPublished && event.status !== EVENT_STATUSES.PUBLISHED) {
        return false;
      }

      if (search && !(event.title || '').toLowerCase().includes(search)) {
        return false;
      }

      if (category && category !== 'all' && (event.category || '').toLowerCase() !== category) {
        return false;
      }

      if (date) {
        const startsOnOrBefore = (event.startDate || '') <= date;
        const endsOnOrAfter = (event.endDate || event.startDate || '') >= date;
        if (!startsOnOrBefore || !endsOnOrAfter) {
          return false;
        }
      }

      if (venue && !(event.venue || '').toLowerCase().includes(venue)) {
        return false;
      }

      if (status && status !== 'all' && (event.status || '').toLowerCase() !== status) {
        return false;
      }

      return true;
    })
    .sort((a, b) => {
      const dateCmp = (a.startDate || '').localeCompare(b.startDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });
}

export function formatDateRange(startDate, endDate) {
  if (!startDate) return 'Date TBD';
  const formatSingle = (iso) => {
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };
  if (!endDate || endDate === startDate) {
    return formatSingle(startDate);
  }
  return `${formatSingle(startDate)} – ${formatSingle(endDate)}`;
}

export function formatTimeRange(startTime, endTime) {
  if (!startTime) return 'Time TBD';
  const formatSingle = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
  };
  return endTime ? `${formatSingle(startTime)} – ${formatSingle(endTime)}` : formatSingle(startTime);
}

export function formatDeadline(value) {
  if (!value) return 'No deadline specified';
  const parsed = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59` : value
  );
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function isDeadlinePassed(deadline) {
  if (!deadline) return false;
  const parsed = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? `${deadline}T23:59:59` : deadline
  );
  if (Number.isNaN(parsed.getTime())) return false;
  return new Date() > parsed;
}

export function hasEventStarted(startDate, startTime) {
  if (!startDate) return false;
  const time = startTime && /^\d{2}:\d{2}$/.test(startTime) ? startTime : '00:00';
  const parsed = new Date(`${startDate}T${time}:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  return new Date() >= parsed;
}

export function validateEventForm(values, { minSeats = 1 } = {}) {
  const errors = {};

  if (!values.title || values.title.trim().length < 3) {
    errors.title = 'Title must be at least 3 characters.';
  } else if (values.title.trim().length > 140) {
    errors.title = 'Title must be 140 characters or fewer.';
  }

  if (!values.description || values.description.trim().length < 10) {
    errors.description = 'Description must be at least 10 characters.';
  }

  if (!values.category || !EVENT_CATEGORIES.includes(values.category)) {
    errors.category = 'Please choose a valid category.';
  }

  if (values.bannerImage && values.bannerImage.trim()) {
    try {
      const parsed = new URL(values.bannerImage.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.bannerImage = 'Banner URL must start with http:// or https://.';
      }
    } catch {
      errors.bannerImage = 'Please enter a valid image URL.';
    }
  }

  if (!values.venue || values.venue.trim().length < 2) {
    errors.venue = 'Venue must be at least 2 characters.';
  }

  if (!values.startDate) {
    errors.startDate = 'Start date is required.';
  }

  if (!values.endDate) {
    errors.endDate = 'End date is required.';
  } else if (values.startDate && values.endDate < values.startDate) {
    errors.endDate = 'End date cannot be earlier than start date.';
  }

  if (!values.startTime) {
    errors.startTime = 'Start time is required.';
  }

  if (!values.endTime) {
    errors.endTime = 'End time is required.';
  } else if (
    values.startDate &&
    values.endDate === values.startDate &&
    values.startTime &&
    values.endTime <= values.startTime
  ) {
    errors.endTime = 'End time must be after start time.';
  }

  if (!values.registrationDeadline) {
    errors.registrationDeadline = 'Registration deadline is required.';
  } else if (values.endDate && values.endTime) {
    const deadlineDate = new Date(
      /^\d{4}-\d{2}-\d{2}$/.test(values.registrationDeadline)
        ? `${values.registrationDeadline}T23:59:59`
        : values.registrationDeadline
    );
    const eventEnd = new Date(`${values.endDate}T${values.endTime}:00`);
    if (
      !Number.isNaN(deadlineDate.getTime()) &&
      !Number.isNaN(eventEnd.getTime()) &&
      deadlineDate > eventEnd
    ) {
      errors.registrationDeadline =
        'Registration deadline cannot be after the event ends.';
    }
  }

  const seatsNum = Number(values.totalSeats);
  if (!Number.isInteger(seatsNum) || seatsNum < minSeats) {
    errors.totalSeats = `Total seats must be a whole number of at least ${minSeats}.`;
  }

  const allowsTeam =
    values.participationMode === PARTICIPATION_MODES.TEAM ||
    values.participationMode === PARTICIPATION_MODES.BOTH;

  if (allowsTeam) {
    const minTeam = Number(values.minTeamSize);
    const maxTeam = Number(values.maxTeamSize);
    if (!Number.isInteger(minTeam) || minTeam < 2) {
      errors.minTeamSize = 'Minimum team size must be at least 2.';
    }
    if (!Number.isInteger(maxTeam) || maxTeam < minTeam) {
      errors.maxTeamSize = 'Maximum team size must be >= minimum team size.';
    } else if (Number.isInteger(seatsNum) && maxTeam > seatsNum) {
      errors.maxTeamSize = 'Maximum team size cannot exceed total seats.';
    }
  }

  return errors;
}
