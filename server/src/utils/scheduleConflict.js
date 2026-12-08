/**
 * Parse a YYYY-MM-DD date and HH:mm time into a Date object.
 */
export function parseEventDateTime(dateStr, timeStr, fallbackTime = '00:00') {
  if (!dateStr) return null;
  const safeTime = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : fallbackTime;
  const dt = new Date(`${dateStr}T${safeTime}:00`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Determine whether two events overlap in date and time (supports multi-day events).
 */
export function eventsOverlap(eventA, eventB) {
  if (!eventA || !eventB) return false;
  if (eventA.eventId && eventB.eventId && eventA.eventId === eventB.eventId) {
    return false;
  }

  const startA = parseEventDateTime(eventA.startDate, eventA.startTime, '00:00');
  const endA = parseEventDateTime(
    eventA.endDate || eventA.startDate,
    eventA.endTime,
    '23:59'
  );
  const startB = parseEventDateTime(eventB.startDate, eventB.startTime, '00:00');
  const endB = parseEventDateTime(
    eventB.endDate || eventB.startDate,
    eventB.endTime,
    '23:59'
  );

  if (!startA || !endA || !startB || !endB) {
    return false;
  }

  return startA < endB && startB < endA;
}

/**
 * Parse an event's registration deadline string into a Date object.
 */
export function parseDeadlineDate(deadlineStr) {
  if (!deadlineStr || typeof deadlineStr !== 'string') return null;
  const trimmed = deadlineStr.trim();
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T23:59:59`
    : trimmed;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
