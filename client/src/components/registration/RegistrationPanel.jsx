import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useAuth from '../../hooks/useAuth.js';
import { getIdToken } from '../../services/authService.js';
import { generatePasses } from '../../services/passService.js';
import {
  cancelRegistration,
  checkRegistrationConflicts,
  createRegistration,
  fetchMyRegistrations,
} from '../../services/registrationService.js';
import {
  EVENT_STATUSES,
  formatDateRange,
  formatTimeRange,
  hasEventStarted,
  isDeadlinePassed,
  PARTICIPATION_MODES,
} from '../../utils/eventHelpers.js';

export default function RegistrationPanel({
  event,
  availableSeats,
  onRegistrationUpdated,
}) {
  const { firebaseUser, userProfile } = useAuth();
  const [existingReg, setExistingReg] = useState(null);
  const [loadingExisting, setLoadingExisting] = useState(true);

  const defaultMode =
    event.participationMode === PARTICIPATION_MODES.TEAM ? 'team' : 'individual';
  const [regType, setRegType] = useState(defaultMode);

  const [teamName, setTeamName] = useState('');
  const [memberEmails, setMemberEmails] = useState(['']);

  const [step, setStep] = useState('form'); // 'form' | 'confirm'
  const [previewData, setPreviewData] = useState(null);
  const [conflictConfirmed, setConflictConfirmed] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const loadExistingRegistration = useCallback(async () => {
    if (!firebaseUser || !event?.eventId) return;
    setLoadingExisting(true);
    try {
      const token = await getIdToken(firebaseUser);
      const list = await fetchMyRegistrations(token);
      const match = list.find(
        (r) =>
          r.eventId === event.eventId && r.registrationStatus === 'confirmed'
      );
      setExistingReg(match || null);
    } catch {
      // Non-fatal; student can still see registration form
    } finally {
      setLoadingExisting(false);
    }
  }, [firebaseUser, event?.eventId]);

  useEffect(() => {
    loadExistingRegistration();
  }, [loadExistingRegistration]);

  useEffect(() => {
    setRegType(
      event.participationMode === PARTICIPATION_MODES.TEAM ? 'team' : 'individual'
    );
    setStep('form');
    setPreviewData(null);
    setConflictConfirmed(false);
    setError(null);
  }, [event.eventId, event.participationMode]);

  const minTeammates = Math.max(1, (event.minTeamSize || 2) - 1);
  const maxTeammates = Math.max(minTeammates, (event.maxTeamSize || 4) - 1);

  useEffect(() => {
    setMemberEmails((prev) => {
      if (prev.length >= minTeammates && prev.length <= maxTeammates) {
        return prev;
      }
      return Array.from({ length: minTeammates }, (_, idx) => prev[idx] || '');
    });
  }, [minTeammates, maxTeammates]);

  const deadlineExpired = isDeadlinePassed(event.registrationDeadline);
  const eventStarted = hasEventStarted(event.startDate, event.startTime);
  const isPublished = event.status === EVENT_STATUSES.PUBLISHED;
  const requiredSeats =
    regType === 'team' ? 1 + memberEmails.length : 1;

  function handleEmailChange(index, value) {
    setMemberEmails((prev) =>
      prev.map((item, idx) => (idx === index ? value : item))
    );
  }

  function addTeammateField() {
    if (memberEmails.length >= maxTeammates) return;
    setMemberEmails((prev) => [...prev, '']);
  }

  function removeTeammateField(index) {
    if (memberEmails.length <= minTeammates) return;
    setMemberEmails((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleCheckAndReview(e) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setConflictConfirmed(false);

    if (regType === 'team') {
      if (teamName.trim().length < 2) {
        setError('Please enter a team name (at least 2 characters).');
        return;
      }
      if (memberEmails.some((em) => !em.trim())) {
        setError('Please enter an email address for every teammate slot.');
        return;
      }
    }

    setBusy(true);
    try {
      const token = await getIdToken(firebaseUser);
      const payload = {
        eventId: event.eventId,
        registrationType: regType,
        ...(regType === 'team'
          ? {
              teamName: teamName.trim(),
              memberEmails: memberEmails.map((em) => em.trim()),
            }
          : {}),
      };
      const result = await checkRegistrationConflicts(payload, token);
      setPreviewData(result);
      setStep('confirm');
    } catch (err) {
      setError(err.message || 'Unable to verify registration details.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmRegistration() {
    if (previewData?.hasConflicts && !conflictConfirmed) {
      setError(
        'Please acknowledge the schedule conflict warning before confirming.'
      );
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const token = await getIdToken(firebaseUser);
      const payload = {
        eventId: event.eventId,
        registrationType: regType,
        confirmScheduleConflict: Boolean(
          previewData?.hasConflicts && conflictConfirmed
        ),
        ...(regType === 'team'
          ? {
              teamName: teamName.trim(),
              memberEmails: memberEmails.map((em) => em.trim()),
            }
          : {}),
      };
      const created = await createRegistration(payload, token);
      await generatePasses(
        { registrationId: created.registrationId },
        token,
        userProfile?.uid
      ).catch(() => {});
      setExistingReg(created);
      setStep('form');
      setPreviewData(null);
      setSuccessMsg(
        created.registrationType === 'team'
          ? `Team "${created.teamName}" registered successfully (${created.participantCount} seats reserved)!`
          : 'Your individual registration is confirmed!'
      );
      onRegistrationUpdated?.();
    } catch (err) {
      setError(err.message || 'Failed to complete registration.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelOwnRegistration() {
    if (!existingReg) return;
    if (
      !window.confirm(
        'Cancel this registration? Your reserved seat(s) will be released.'
      )
    ) {
      return;
    }

    setBusy(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const token = await getIdToken(firebaseUser);
      await cancelRegistration(existingReg.registrationId, token);
      setExistingReg(null);
      setSuccessMsg('Registration cancelled and seat(s) released.');
      onRegistrationUpdated?.();
    } catch (err) {
      setError(err.message || 'Unable to cancel registration.');
    } finally {
      setBusy(false);
    }
  }

  if (loadingExisting) {
    return (
      <div className="reg-box">
        <p className="status-detail" style={{ marginTop: 0 }}>
          Checking your registration status...
        </p>
      </div>
    );
  }

  return (
    <section className="reg-box" aria-label="Event Registration">
      <div className="reg-header">
        <div>
          <h2 className="section-title" style={{ marginBottom: '0.2rem' }}>
            Event Registration
          </h2>
          <p className="status-detail" style={{ marginTop: 0 }}>
            {event.participationMode === PARTICIPATION_MODES.TEAM
              ? `Team event (${event.minTeamSize}–${event.maxTeamSize} members)`
              : event.participationMode === PARTICIPATION_MODES.BOTH
                ? `Supports Individual or Team (${event.minTeamSize}–${event.maxTeamSize} members)`
                : 'Individual registration (1 seat per student)'}
          </p>
        </div>

        <Link to="/student/registrations" className="btn btn-secondary btn-sm">
          My Registrations
        </Link>
      </div>

      {successMsg && (
        <div className="success-alert" role="status" style={{ marginTop: '1rem' }}>
          {successMsg}
        </div>
      )}

      {error && (
        <div className="error-alert" role="alert" style={{ marginTop: '1rem' }}>
          <strong>Registration Notice</strong>
          <span>{error}</span>
        </div>
      )}

      {existingReg ? (
        <div className="reg-confirmed-card">
          <div className="reg-confirmed-top">
            <span className="status-pill status-pill--connected">
              <span className="status-dot" aria-hidden="true" />
              Registration Confirmed
            </span>
            <span className="role-badge">
              {existingReg.registrationType === 'team' ? 'Team' : 'Individual'}
            </span>
          </div>

          <div className="profile-grid" style={{ marginTop: '0.9rem' }}>
            <div className="profile-item">
              <span className="profile-label">Registration ID</span>
              <span className="profile-value mono">{existingReg.registrationId}</span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Seats Reserved</span>
              <span className="profile-value">{existingReg.participantCount}</span>
            </div>
            {existingReg.registrationType === 'team' && (
              <div className="profile-item">
                <span className="profile-label">Team Name</span>
                <span className="profile-value">{existingReg.teamName}</span>
              </div>
            )}
          </div>

          {existingReg.registrationType === 'team' &&
            existingReg.teamMembers?.length > 0 && (
              <div className="reg-members-list">
                <span className="profile-label" style={{ marginBottom: '0.4rem' }}>
                  Verified Team Members
                </span>
                <ul>
                  {existingReg.teamMembers.map((m) => (
                    <li key={m.uid}>
                      <strong>{m.name}</strong> ({m.email})
                      {m.isLeader ? ' — Leader' : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

          {existingReg.conflictAcknowledged && (
            <p className="status-detail">
              Schedule conflict was acknowledged during registration.
            </p>
          )}

          <div className="action-row" style={{ marginTop: '1rem' }}>
            <Link to="/student/passes" className="btn btn-primary btn-sm">
              View QR Pass
            </Link>
            {existingReg.userId === userProfile?.uid && !eventStarted && (
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={handleCancelOwnRegistration}
                disabled={busy}
              >
                {busy ? 'Cancelling...' : 'Cancel Registration'}
              </button>
            )}
          </div>
        </div>
      ) : !isPublished ? (
        <div className="config-warning" style={{ marginTop: '1rem', marginBottom: 0 }}>
          Registrations are currently closed because this event is {event.status}.
        </div>
      ) : deadlineExpired ? (
        <div className="config-warning" style={{ marginTop: '1rem', marginBottom: 0 }}>
          The registration deadline for this event has passed.
        </div>
      ) : availableSeats < 1 ? (
        <div className="error-alert" style={{ marginTop: '1rem', marginBottom: 0 }}>
          This event is currently full (0 seats available).
        </div>
      ) : step === 'confirm' && previewData ? (
        <div className="reg-confirm-box">
          <h3 className="section-title" style={{ marginBottom: '0.5rem' }}>
            Confirm Your Registration
          </h3>

          <div className="profile-grid">
            <div className="profile-item">
              <span className="profile-label">Event</span>
              <span className="profile-value">{event.title}</span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Schedule</span>
              <span className="profile-value">
                {formatDateRange(event.startDate, event.endDate)} ·{' '}
                {formatTimeRange(event.startTime, event.endTime)}
              </span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Registration Type</span>
              <span className="profile-value">
                {regType === 'team' ? `Team (${teamName})` : 'Individual'}
              </span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Seats to Reserve</span>
              <span className="profile-value">{previewData.participantCount}</span>
            </div>
          </div>

          {previewData.verifiedMembers?.length > 0 && (
            <div className="reg-members-list">
              <span className="profile-label" style={{ marginBottom: '0.35rem' }}>
                Verified Participant{previewData.verifiedMembers.length > 1 ? 's' : ''}
              </span>
              <ul>
                {previewData.verifiedMembers.map((member) => (
                  <li key={member.uid}>
                    <strong>{member.name}</strong> ({member.email})
                    {member.isLeader ? ' — Leader' : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {previewData.hasConflicts && (
            <div className="config-warning" role="alert" style={{ marginTop: '1rem' }}>
              <strong>Schedule Conflict Warning</strong>
              <p style={{ marginBottom: '0.5rem' }}>
                This event overlaps with the following confirmed registration(s):
              </p>
              <ul className="conflict-list">
                {previewData.conflicts.map((conflict) => (
                  <li key={conflict.eventId}>
                    <strong>{conflict.title}</strong> (
                    {formatDateRange(conflict.startDate, conflict.endDate)} ·{' '}
                    {formatTimeRange(conflict.startTime, conflict.endTime)}) —{' '}
                    Affected:{' '}
                    {conflict.affectedMembers.map((m) => m.name).join(', ')}
                  </li>
                ))}
              </ul>
              <label className="conflict-checkbox">
                <input
                  type="checkbox"
                  checked={conflictConfirmed}
                  onChange={(e) => setConflictConfirmed(e.target.checked)}
                />
                <span>
                  I acknowledge this schedule conflict and want to proceed with
                  registration anyway.
                </span>
              </label>
            </div>
          )}

          <div className="action-row" style={{ marginTop: '1.1rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setStep('form');
                setError(null);
              }}
              disabled={busy}
            >
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmRegistration}
              disabled={busy || (previewData.hasConflicts && !conflictConfirmed)}
            >
              {busy ? 'Confirming...' : 'Confirm Registration'}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleCheckAndReview} className="reg-form">
          {event.participationMode === PARTICIPATION_MODES.BOTH && (
            <div className="reg-mode-tabs" role="tablist" aria-label="Registration Type">
              <button
                type="button"
                role="tab"
                aria-selected={regType === 'individual'}
                className={`btn btn-sm ${regType === 'individual' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setRegType('individual')}
              >
                Individual (1 seat)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={regType === 'team'}
                className={`btn btn-sm ${regType === 'team' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setRegType('team')}
              >
                Team ({event.minTeamSize}–{event.maxTeamSize} seats)
              </button>
            </div>
          )}

          <div className="profile-grid" style={{ marginTop: '0.85rem' }}>
            <div className="profile-item">
              <span className="profile-label">
                {regType === 'team' ? 'Team Leader' : 'Student Name'}
              </span>
              <span className="profile-value">{userProfile?.name}</span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Account Email</span>
              <span className="profile-value">{userProfile?.email}</span>
            </div>
          </div>

          {regType === 'team' && (
            <div className="team-fields">
              <div className="form-field">
                <label htmlFor="reg-team-name" className="form-label">
                  Team Name *
                </label>
                <input
                  id="reg-team-name"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Pulse Builders"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                />
              </div>

              <div>
                <div className="teammates-header">
                  <span className="form-label" style={{ marginBottom: 0 }}>
                    Verified Teammate Emails ({1 + memberEmails.length}/
                    {event.maxTeamSize} total members)
                  </span>
                  {memberEmails.length < maxTeammates && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={addTeammateField}
                    >
                      + Add Teammate
                    </button>
                  )}
                </div>
                <p className="field-hint" style={{ marginBottom: '0.6rem' }}>
                  Every teammate must already have an active CampusPulse student
                  account.
                </p>

                <div className="teammate-inputs">
                  {memberEmails.map((emailVal, idx) => (
                    <div key={idx} className="teammate-row">
                      <input
                        type="email"
                        className="form-input"
                        placeholder={`Teammate ${idx + 1} CampusPulse email`}
                        value={emailVal}
                        onChange={(e) => handleEmailChange(idx, e.target.value)}
                      />
                      {memberEmails.length > minTeammates && (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => removeTeammateField(idx)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {availableSeats < requiredSeats && (
            <div className="error-alert" style={{ marginTop: '1rem', marginBottom: 0 }}>
              This registration requires {requiredSeats} seat(s), but only{' '}
              {availableSeats} seat(s) remain.
            </div>
          )}

          <div className="action-row" style={{ marginTop: '1.15rem' }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || availableSeats < requiredSeats}
            >
              {busy
                ? 'Checking Eligibility & Schedule...'
                : regType === 'team'
                  ? 'Verify Team & Review Registration'
                  : 'Register for Event'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
