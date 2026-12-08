import { useState } from 'react';
import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  PARTICIPATION_LABELS,
  PARTICIPATION_MODES,
  validateEventForm,
} from '../../utils/eventHelpers.js';

const EMPTY_FORM = {
  title: '',
  description: '',
  category: EVENT_CATEGORIES[0],
  bannerImage: '',
  venue: '',
  startDate: '',
  endDate: '',
  startTime: '10:00',
  endTime: '12:00',
  registrationDeadline: '',
  totalSeats: '100',
  participationMode: PARTICIPATION_MODES.INDIVIDUAL,
  minTeamSize: '2',
  maxTeamSize: '4',
};

function toFormValues(event, draft) {
  if (event) {
    return {
      title: event.title || '',
      description: event.description || '',
      category: event.category || EVENT_CATEGORIES[0],
      bannerImage: event.bannerImage || '',
      venue: event.venue || '',
      startDate: event.startDate || '',
      endDate: event.endDate || '',
      startTime: event.startTime || '10:00',
      endTime: event.endTime || '12:00',
      registrationDeadline: event.registrationDeadline || '',
      totalSeats: String(event.totalSeats ?? 100),
      participationMode:
        event.participationMode || PARTICIPATION_MODES.INDIVIDUAL,
      minTeamSize: String(event.minTeamSize ?? 2),
      maxTeamSize: String(event.maxTeamSize ?? 4),
    };
  }
  if (draft) {
    return {
      ...EMPTY_FORM,
      title: draft.title || '',
      description: draft.description || '',
      category: draft.category || EVENT_CATEGORIES[0],
      venue: draft.venue || '',
      startDate: draft.startDate || '',
      endDate: draft.endDate || draft.startDate || '',
    };
  }
  return { ...EMPTY_FORM };
}

export default function EventForm({
  initialEvent = null,
  initialDraft = null,
  onSubmit,
  onCancel,
  submitting = false,
  serverError = null,
}) {
  const isEditing = Boolean(initialEvent);
  const minSeats = Math.max(1, Number(initialEvent?.registeredCount) || 1);

  const [values, setValues] = useState(() => toFormValues(initialEvent, initialDraft));
  const [errors, setErrors] = useState({});

  const allowsTeam =
    values.participationMode === PARTICIPATION_MODES.TEAM ||
    values.participationMode === PARTICIPATION_MODES.BOTH;

  function handleChange(field, value) {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  async function submitWithStatus(targetStatus) {
    const validationErrors = validateEventForm(values, { minSeats });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      category: values.category,
      bannerImage: values.bannerImage.trim(),
      venue: values.venue.trim(),
      startDate: values.startDate,
      endDate: values.endDate,
      startTime: values.startTime,
      endTime: values.endTime,
      registrationDeadline: values.registrationDeadline,
      totalSeats: Number(values.totalSeats),
      participationMode: values.participationMode,
      ...(allowsTeam
        ? {
            minTeamSize: Number(values.minTeamSize),
            maxTeamSize: Number(values.maxTeamSize),
          }
        : {}),
      ...(isEditing ? {} : { status: targetStatus }),
    };

    await onSubmit(payload);
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    submitWithStatus(EVENT_STATUSES.DRAFT);
  }

  return (
    <section
      className="dashboard-card event-form-card"
      aria-label={isEditing ? 'Edit Event' : 'Create Event'}
    >
      <div className="form-header">
        <div>
          <h2 className="section-title" style={{ marginBottom: '0.2rem', fontSize: '1.25rem' }}>
            {isEditing ? `Edit Event: ${initialEvent.title}` : 'Create New Event'}
          </h2>
          <p className="status-detail" style={{ marginTop: 0 }}>
            {isEditing
              ? 'Update event details. Registered participant counts are preserved automatically.'
              : 'Fill out the event details below. You can save as a draft or publish immediately.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onCancel}
          disabled={submitting}
        >
          Close
        </button>
      </div>

      {serverError && (
        <div className="error-alert" role="alert">
          <strong>Unable to Save Event</strong>
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleFormSubmit} noValidate className="event-form-grid">
        <div className="form-field form-field--full">
          <label htmlFor="event-title" className="form-label">
            Event Title *
          </label>
          <input
            id="event-title"
            type="text"
            className="form-input"
            placeholder="e.g. Campus AI Hackathon 2026"
            value={values.title}
            onChange={(e) => handleChange('title', e.target.value)}
          />
          {errors.title && <span className="field-error">{errors.title}</span>}
        </div>

        <div className="form-field form-field--full">
          <label htmlFor="event-description" className="form-label">
            Description *
          </label>
          <textarea
            id="event-description"
            rows="4"
            className="form-input form-textarea"
            placeholder="Describe the agenda, eligibility, and key highlights..."
            value={values.description}
            onChange={(e) => handleChange('description', e.target.value)}
          />
          {errors.description && (
            <span className="field-error">{errors.description}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="event-category" className="form-label">
            Category *
          </label>
          <select
            id="event-category"
            className="form-input"
            value={values.category}
            onChange={(e) => handleChange('category', e.target.value)}
          >
            {EVENT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          {errors.category && <span className="field-error">{errors.category}</span>}
        </div>

        <div className="form-field">
          <label htmlFor="event-venue" className="form-label">
            Venue *
          </label>
          <input
            id="event-venue"
            type="text"
            className="form-input"
            placeholder="e.g. Main Auditorium, Block B"
            value={values.venue}
            onChange={(e) => handleChange('venue', e.target.value)}
          />
          {errors.venue && <span className="field-error">{errors.venue}</span>}
        </div>

        <div className="form-field form-field--full">
          <label htmlFor="event-banner" className="form-label">
            Banner Image URL (optional)
          </label>
          <input
            id="event-banner"
            type="url"
            className="form-input"
            placeholder="https://example.com/event-banner.jpg"
            value={values.bannerImage}
            onChange={(e) => handleChange('bannerImage', e.target.value)}
          />
          {errors.bannerImage && (
            <span className="field-error">{errors.bannerImage}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="event-start-date" className="form-label">
            Start Date *
          </label>
          <input
            id="event-start-date"
            type="date"
            className="form-input"
            value={values.startDate}
            onChange={(e) => handleChange('startDate', e.target.value)}
          />
          {errors.startDate && (
            <span className="field-error">{errors.startDate}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="event-end-date" className="form-label">
            End Date *
          </label>
          <input
            id="event-end-date"
            type="date"
            className="form-input"
            value={values.endDate}
            onChange={(e) => handleChange('endDate', e.target.value)}
          />
          {errors.endDate && <span className="field-error">{errors.endDate}</span>}
        </div>

        <div className="form-field">
          <label htmlFor="event-start-time" className="form-label">
            Start Time *
          </label>
          <input
            id="event-start-time"
            type="time"
            className="form-input"
            value={values.startTime}
            onChange={(e) => handleChange('startTime', e.target.value)}
          />
          {errors.startTime && (
            <span className="field-error">{errors.startTime}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="event-end-time" className="form-label">
            End Time *
          </label>
          <input
            id="event-end-time"
            type="time"
            className="form-input"
            value={values.endTime}
            onChange={(e) => handleChange('endTime', e.target.value)}
          />
          {errors.endTime && <span className="field-error">{errors.endTime}</span>}
        </div>

        <div className="form-field">
          <label htmlFor="event-deadline" className="form-label">
            Registration Deadline *
          </label>
          <input
            id="event-deadline"
            type="datetime-local"
            className="form-input"
            value={values.registrationDeadline}
            onChange={(e) => handleChange('registrationDeadline', e.target.value)}
          />
          {errors.registrationDeadline && (
            <span className="field-error">{errors.registrationDeadline}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="event-seats" className="form-label">
            Total Seat Capacity *
          </label>
          <input
            id="event-seats"
            type="number"
            min={minSeats}
            step="1"
            className="form-input"
            value={values.totalSeats}
            onChange={(e) => handleChange('totalSeats', e.target.value)}
          />
          {isEditing && initialEvent?.registeredCount > 0 && (
            <span className="field-hint">
              Minimum {minSeats} (currently {initialEvent.registeredCount} registered)
            </span>
          )}
          {errors.totalSeats && (
            <span className="field-error">{errors.totalSeats}</span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor="event-participation-mode" className="form-label">
            Participation Mode *
          </label>
          <select
            id="event-participation-mode"
            className="form-input"
            value={values.participationMode}
            onChange={(e) => handleChange('participationMode', e.target.value)}
          >
            {Object.entries(PARTICIPATION_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {allowsTeam && (
          <>
            <div className="form-field">
              <label htmlFor="event-min-team" className="form-label">
                Minimum Team Size *
              </label>
              <input
                id="event-min-team"
                type="number"
                min="2"
                step="1"
                className="form-input"
                value={values.minTeamSize}
                onChange={(e) => handleChange('minTeamSize', e.target.value)}
              />
              {errors.minTeamSize && (
                <span className="field-error">{errors.minTeamSize}</span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="event-max-team" className="form-label">
                Maximum Team Size *
              </label>
              <input
                id="event-max-team"
                type="number"
                min="2"
                step="1"
                className="form-input"
                value={values.maxTeamSize}
                onChange={(e) => handleChange('maxTeamSize', e.target.value)}
              />
              {errors.maxTeamSize && (
                <span className="field-error">{errors.maxTeamSize}</span>
              )}
            </div>
          </>
        )}

        <div className="form-actions form-field--full">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </button>

          {isEditing ? (
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Saving Changes...' : 'Save Changes'}
            </button>
          ) : (
            <>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={submitting}
              >
                {submitting ? 'Saving...' : 'Save as Draft'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => submitWithStatus(EVENT_STATUSES.PUBLISHED)}
                disabled={submitting}
              >
                {submitting ? 'Publishing...' : 'Create & Publish'}
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
