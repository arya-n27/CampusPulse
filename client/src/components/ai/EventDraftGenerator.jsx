import { useState } from 'react';
import useAuth from '../../hooks/useAuth.js';
import { generateEventDraft } from '../../services/aiService.js';
import { getIdToken } from '../../services/authService.js';
import { EVENT_CATEGORIES } from '../../utils/eventHelpers.js';

export default function EventDraftGenerator({
  onTransferToForm,
  onClose,
}) {
  const { firebaseUser } = useAuth();

  const [inputs, setInputs] = useState({
    idea: '',
    category: EVENT_CATEGORIES[0],
    targetAudience: '',
    venue: '',
    eventDate: '',
    duration: '',
    additionalInstructions: '',
  });

  const [editableDraft, setEditableDraft] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  function updateInput(field, value) {
    setInputs((prev) => ({ ...prev, [field]: value }));
  }

  function updateDraftField(field, value) {
    setEditableDraft((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  async function runGeneration() {
    if (inputs.idea.trim().length < 5) {
      setError('Please describe your event idea in at least 5 characters.');
      return;
    }

    setGenerating(true);
    setError(null);
    setCopied(false);

    try {
      const idToken = await getIdToken(firebaseUser);
      const result = await generateEventDraft(
        {
          idea: inputs.idea.trim(),
          category: inputs.category,
          targetAudience: inputs.targetAudience.trim(),
          venue: inputs.venue.trim(),
          eventDate: inputs.eventDate,
          duration: inputs.duration.trim(),
          additionalInstructions: inputs.additionalInstructions.trim(),
        },
        idToken
      );

      const d = result.draft;
      setEditableDraft({
        suggestedTitle: d.suggestedTitle || '',
        shortSummary: d.shortSummary || '',
        detailedDescription: d.detailedDescription || '',
        suggestedAgendaText: (d.suggestedAgenda || []).join('\n'),
        targetAudienceDescription: d.targetAudienceDescription || '',
        participantRequirementsText: (d.participantRequirements || []).join('\n'),
      });
    } catch (err) {
      setError(
        err.message || 'Unable to generate event draft. Please try again.'
      );
    } finally {
      setGenerating(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    runGeneration();
  }

  function buildCombinedDescription() {
    if (!editableDraft) return '';
    const sections = [
      editableDraft.shortSummary.trim(),
      editableDraft.detailedDescription.trim(),
    ];

    if (editableDraft.targetAudienceDescription.trim()) {
      sections.push(
        `Target Audience:\n${editableDraft.targetAudienceDescription.trim()}`
      );
    }

    if (editableDraft.suggestedAgendaText.trim()) {
      sections.push(
        `Suggested Agenda:\n${editableDraft.suggestedAgendaText.trim()}`
      );
    }

    if (editableDraft.participantRequirementsText.trim()) {
      sections.push(
        `Participant Requirements:\n${editableDraft.participantRequirementsText.trim()}`
      );
    }

    return sections.filter(Boolean).join('\n\n');
  }

  async function handleCopy() {
    if (!editableDraft) return;
    const text = `Title: ${editableDraft.suggestedTitle}\n\n${buildCombinedDescription()}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  function handleTransfer() {
    if (!editableDraft) return;
    onTransferToForm?.({
      title: editableDraft.suggestedTitle.trim(),
      description: buildCombinedDescription(),
      category: inputs.category,
      venue: inputs.venue.trim(),
      startDate: inputs.eventDate || '',
      endDate: inputs.eventDate || '',
    });
  }

  return (
    <section
      className="dashboard-card event-form-card"
      aria-label="AI Event Draft Generator"
    >
      <div className="form-header">
        <div>
          <div className="details-badges" style={{ marginBottom: '0.4rem' }}>
            <span className="brand-badge" style={{ marginBottom: 0 }}>
              Organizer AI Assistant
            </span>
            <span className="event-status-badge event-status--draft">
              Draft Only · Review Required
            </span>
          </div>
          <h2 className="section-title" style={{ marginBottom: '0.2rem', fontSize: '1.25rem' }}>
            AI Event Draft Generator
          </h2>
          <p className="status-detail" style={{ marginTop: 0 }}>
            Describe your event idea. Generated suggestions stay in draft form
            until you review and explicitly save or publish.
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            disabled={generating}
          >
            Close
          </button>
        )}
      </div>

      {error && (
        <div className="error-alert" role="alert">
          <strong>Generation Error</strong>
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="event-form-grid">
        <div className="form-field form-field--full">
          <label htmlFor="ai-idea" className="form-label">
            Event Idea / Topic *
          </label>
          <textarea
            id="ai-idea"
            rows="3"
            className="form-input form-textarea"
            placeholder="e.g. A hands-on workshop introducing first-year students to building REST APIs with Node.js and Express"
            value={inputs.idea}
            onChange={(e) => updateInput('idea', e.target.value)}
            maxLength={600}
          />
        </div>

        <div className="form-field">
          <label htmlFor="ai-category" className="form-label">
            Category
          </label>
          <select
            id="ai-category"
            className="form-input"
            value={inputs.category}
            onChange={(e) => updateInput('category', e.target.value)}
          >
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="ai-audience" className="form-label">
            Target Audience
          </label>
          <input
            id="ai-audience"
            type="text"
            className="form-input"
            placeholder="e.g. 1st & 2nd year CS students"
            value={inputs.targetAudience}
            onChange={(e) => updateInput('targetAudience', e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="ai-venue" className="form-label">
            Venue
          </label>
          <input
            id="ai-venue"
            type="text"
            className="form-input"
            placeholder="e.g. Innovation Lab 2"
            value={inputs.venue}
            onChange={(e) => updateInput('venue', e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="ai-date" className="form-label">
            Event Date
          </label>
          <input
            id="ai-date"
            type="date"
            className="form-input"
            value={inputs.eventDate}
            onChange={(e) => updateInput('eventDate', e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="ai-duration" className="form-label">
            Duration
          </label>
          <input
            id="ai-duration"
            type="text"
            className="form-input"
            placeholder="e.g. 3 hours"
            value={inputs.duration}
            onChange={(e) => updateInput('duration', e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="ai-instructions" className="form-label">
            Additional Instructions
          </label>
          <input
            id="ai-instructions"
            type="text"
            className="form-input"
            placeholder="e.g. Include beginner-friendly laptop prerequisites"
            value={inputs.additionalInstructions}
            onChange={(e) => updateInput('additionalInstructions', e.target.value)}
          />
        </div>

        <div className="form-actions form-field--full">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={generating || inputs.idea.trim().length < 5}
          >
            {generating
              ? 'Generating Draft...'
              : editableDraft
                ? 'Regenerate Draft'
                : 'Generate Draft'}
          </button>
        </div>
      </form>

      {editableDraft && (
        <div className="ai-draft-output">
          <div className="section-divider" />
          <div className="reg-header" style={{ marginBottom: '1rem' }}>
            <div>
              <h3 className="section-title" style={{ marginBottom: '0.15rem' }}>
                Editable AI-Generated Draft
              </h3>
              <p className="status-detail" style={{ marginTop: 0 }}>
                Review and refine any field below before transferring it to the
                event creation form.
              </p>
            </div>
            <div className="action-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopy}
              >
                {copied ? 'Copied!' : 'Copy Content'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleTransfer}
              >
                Transfer to Event Form
              </button>
            </div>
          </div>

          <div className="event-form-grid">
            <div className="form-field form-field--full">
              <label htmlFor="draft-title" className="form-label">
                Suggested Event Title
              </label>
              <input
                id="draft-title"
                type="text"
                className="form-input"
                value={editableDraft.suggestedTitle}
                onChange={(e) =>
                  updateDraftField('suggestedTitle', e.target.value)
                }
              />
            </div>

            <div className="form-field form-field--full">
              <label htmlFor="draft-summary" className="form-label">
                Short Summary
              </label>
              <textarea
                id="draft-summary"
                rows="2"
                className="form-input form-textarea"
                value={editableDraft.shortSummary}
                onChange={(e) => updateDraftField('shortSummary', e.target.value)}
              />
            </div>

            <div className="form-field form-field--full">
              <label htmlFor="draft-description" className="form-label">
                Detailed Event Description
              </label>
              <textarea
                id="draft-description"
                rows="5"
                className="form-input form-textarea"
                value={editableDraft.detailedDescription}
                onChange={(e) =>
                  updateDraftField('detailedDescription', e.target.value)
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="draft-agenda" className="form-label">
                Suggested Agenda
              </label>
              <textarea
                id="draft-agenda"
                rows="4"
                className="form-input form-textarea"
                value={editableDraft.suggestedAgendaText}
                onChange={(e) =>
                  updateDraftField('suggestedAgendaText', e.target.value)
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="draft-requirements" className="form-label">
                Suggested Participant Requirements
              </label>
              <textarea
                id="draft-requirements"
                rows="4"
                className="form-input form-textarea"
                value={editableDraft.participantRequirementsText}
                onChange={(e) =>
                  updateDraftField('participantRequirementsText', e.target.value)
                }
              />
            </div>

            <div className="form-field form-field--full">
              <label htmlFor="draft-audience-desc" className="form-label">
                Target Audience Description
              </label>
              <textarea
                id="draft-audience-desc"
                rows="2"
                className="form-input form-textarea"
                value={editableDraft.targetAudienceDescription}
                onChange={(e) =>
                  updateDraftField('targetAudienceDescription', e.target.value)
                }
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
