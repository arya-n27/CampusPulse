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

export const VALID_EVENT_STATUSES = Object.freeze(Object.values(EVENT_STATUSES));

export const PARTICIPATION_MODES = Object.freeze({
  INDIVIDUAL: 'individual',
  TEAM: 'team',
  BOTH: 'both',
});

export const VALID_PARTICIPATION_MODES = Object.freeze(
  Object.values(PARTICIPATION_MODES)
);

export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    if (details) {
      this.details = details;
    }
  }
}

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

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return false;
  }
  const date = new Date(`${value.trim()}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value.trim());
}

function isValidTimeString(value) {
  return (
    typeof value === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim())
  );
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeCategory(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().toLowerCase();
  const match = EVENT_CATEGORIES.find((cat) => cat.toLowerCase() === trimmed);
  return match || '';
}

/**
 * Validate and sanitize incoming event payloads from the client.
 * Never reads organizerId, organizerName, registeredCount, or availableSeats from input.
 */
export function validateEventInput(
  payload,
  { isUpdate = false, existingRegisteredCount = 0 } = {}
) {
  const errors = [];
  const input = payload && typeof payload === 'object' ? payload : {};

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length < 3 || title.length > 140) {
    errors.push('Event title must be between 3 and 140 characters.');
  }

  const description =
    typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length < 10 || description.length > 4000) {
    errors.push('Event description must be between 10 and 4000 characters.');
  }

  const category = normalizeCategory(input.category);
  if (!category) {
    errors.push(
      `Category must be one of: ${EVENT_CATEGORIES.join(', ')}.`
    );
  }

  const bannerImage =
    typeof input.bannerImage === 'string' ? input.bannerImage.trim() : '';
  if (bannerImage && !isValidHttpUrl(bannerImage)) {
    errors.push('Banner image must be a valid http:// or https:// URL.');
  }

  const venue = typeof input.venue === 'string' ? input.venue.trim() : '';
  if (venue.length < 2 || venue.length > 200) {
    errors.push('Venue must be between 2 and 200 characters.');
  }

  const startDate =
    typeof input.startDate === 'string' ? input.startDate.trim() : '';
  const endDate = typeof input.endDate === 'string' ? input.endDate.trim() : '';

  if (!isValidDateString(startDate)) {
    errors.push('Start date must be a valid date in YYYY-MM-DD format.');
  }
  if (!isValidDateString(endDate)) {
    errors.push('End date must be a valid date in YYYY-MM-DD format.');
  }
  if (isValidDateString(startDate) && isValidDateString(endDate) && endDate < startDate) {
    errors.push('End date cannot be earlier than start date.');
  }

  const startTime =
    typeof input.startTime === 'string' ? input.startTime.trim() : '';
  const endTime = typeof input.endTime === 'string' ? input.endTime.trim() : '';

  if (!isValidTimeString(startTime)) {
    errors.push('Start time must be a valid 24-hour time (HH:MM).');
  }
  if (!isValidTimeString(endTime)) {
    errors.push('End time must be a valid 24-hour time (HH:MM).');
  }
  if (
    isValidDateString(startDate) &&
    isValidDateString(endDate) &&
    isValidTimeString(startTime) &&
    isValidTimeString(endTime) &&
    endDate === startDate &&
    endTime <= startTime
  ) {
    errors.push('End time must be after start time on single-day events.');
  }

  const rawDeadline =
    typeof input.registrationDeadline === 'string'
      ? input.registrationDeadline.trim()
      : '';
  let registrationDeadline = '';

  if (!rawDeadline) {
    errors.push('Registration deadline is required.');
  } else {
    const parsedDeadline = new Date(
      /^\d{4}-\d{2}-\d{2}$/.test(rawDeadline)
        ? `${rawDeadline}T23:59:59`
        : rawDeadline
    );
    if (Number.isNaN(parsedDeadline.getTime())) {
      errors.push('Registration deadline must be a valid date/time.');
    } else {
      registrationDeadline = rawDeadline;
      if (isValidDateString(endDate) && isValidTimeString(endTime)) {
        const eventEnd = new Date(`${endDate}T${endTime}:00`);
        if (!Number.isNaN(eventEnd.getTime()) && parsedDeadline > eventEnd) {
          errors.push('Registration deadline cannot be after the event ends.');
        }
      }
    }
  }

  const parsedSeats = Number(input.totalSeats);
  if (!Number.isInteger(parsedSeats) || parsedSeats < 1) {
    errors.push('Total seats must be a whole number of at least 1.');
  } else if (isUpdate && parsedSeats < existingRegisteredCount) {
    errors.push(
      `Total seats cannot be less than the current registered count (${existingRegisteredCount}).`
    );
  }

  let participationMode = PARTICIPATION_MODES.INDIVIDUAL;
  if (input.participationMode !== undefined) {
    if (!VALID_PARTICIPATION_MODES.includes(input.participationMode)) {
      errors.push(
        `Participation mode must be one of: ${VALID_PARTICIPATION_MODES.join(', ')}.`
      );
    } else {
      participationMode = input.participationMode;
    }
  }

  const allowsTeam =
    participationMode === PARTICIPATION_MODES.TEAM ||
    participationMode === PARTICIPATION_MODES.BOTH;

  let minTeamSize = 2;
  let maxTeamSize = 4;

  if (allowsTeam) {
    minTeamSize = input.minTeamSize !== undefined ? Number(input.minTeamSize) : 2;
    maxTeamSize = input.maxTeamSize !== undefined ? Number(input.maxTeamSize) : 4;

    if (!Number.isInteger(minTeamSize) || minTeamSize < 2) {
      errors.push('Minimum team size must be a whole number of at least 2.');
    }
    if (!Number.isInteger(maxTeamSize) || maxTeamSize < minTeamSize) {
      errors.push('Maximum team size must be a whole number >= minimum team size.');
    }
    if (
      Number.isInteger(parsedSeats) &&
      Number.isInteger(maxTeamSize) &&
      maxTeamSize > parsedSeats
    ) {
      errors.push('Maximum team size cannot exceed total event seats.');
    }
  }

  let initialStatus = EVENT_STATUSES.DRAFT;
  if (!isUpdate && input.status !== undefined) {
    if (
      input.status !== EVENT_STATUSES.DRAFT &&
      input.status !== EVENT_STATUSES.PUBLISHED
    ) {
      errors.push('New events can only be created with status "draft" or "published".');
    } else {
      initialStatus = input.status;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    data: {
      title,
      description,
      category,
      bannerImage,
      venue,
      startDate,
      endDate,
      startTime,
      endTime,
      registrationDeadline,
      totalSeats: parsedSeats,
      participationMode,
      minTeamSize,
      maxTeamSize,
      ...(isUpdate ? {} : { status: initialStatus }),
    },
  };
}
