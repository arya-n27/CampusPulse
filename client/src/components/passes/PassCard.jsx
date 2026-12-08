import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatDateRange, formatTimeRange } from '../../utils/eventHelpers.js';

const PASS_STATUS_LABELS = Object.freeze({
  valid: 'Valid Pass',
  checked_in: 'Checked In',
  cancelled: 'Cancelled',
});

export default function PassCard({
  pass,
  qrToken,
  onRegenerate,
  regenerating = false,
}) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const isValid = pass.status === 'valid';
  const isCheckedIn = pass.status === 'checked_in';
  const isCancelled = pass.status === 'cancelled';

  useEffect(() => {
    let active = true;

    async function renderQr() {
      if (!isValid || !qrToken) {
        setQrDataUrl('');
        return;
      }

      try {
        const url = await QRCode.toDataURL(qrToken, {
          width: 280,
          margin: 2,
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
        });
        if (active) setQrDataUrl(url);
      } catch {
        if (active) setQrDataUrl('');
      }
    }

    renderQr();
    return () => {
      active = false;
    };
  }, [isValid, qrToken]);

  function handleDownload() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    const safeTitle = (pass.eventTitle || 'campuspulse-pass')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    link.href = qrDataUrl;
    link.download = `${safeTitle}-${pass.passId}.png`;
    link.click();
  }

  function handlePrint() {
    window.print();
  }

  async function handleCopyToken() {
    if (!qrToken) return;
    try {
      await navigator.clipboard.writeText(qrToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission restrictions
    }
  }

  return (
    <article className="pass-card">
      <div className="pass-card-header">
        <div>
          <span className="brand-badge" style={{ marginBottom: '0.5rem' }}>
            CampusPulse Entry Pass
          </span>
          <h2 className="pass-event-title">{pass.eventTitle}</h2>
        </div>

        <span
          className={`event-status-badge ${
            isValid
              ? 'event-status--published'
              : isCheckedIn
                ? 'event-status--completed'
                : 'event-status--cancelled'
          }`}
        >
          {PASS_STATUS_LABELS[pass.status] || pass.status}
        </span>
      </div>

      <div className="pass-layout">
        <div className="pass-qr-box">
          {isCancelled ? (
            <div className="pass-state-box pass-state-box--cancelled">
              <strong>Pass Cancelled</strong>
              <p>
                This registration or event was cancelled. This pass is no longer
                valid for entry.
              </p>
            </div>
          ) : isCheckedIn ? (
            <div className="pass-state-box pass-state-box--checked">
              <strong>Already Checked In</strong>
              <p>
                Checked in on{' '}
                {pass.checkedInAt
                  ? new Date(pass.checkedInAt).toLocaleString()
                  : 'event day'}
                .
              </p>
            </div>
          ) : qrDataUrl ? (
            <>
              <img
                src={qrDataUrl}
                alt={`QR pass for ${pass.eventTitle}`}
                className="pass-qr-img"
              />
              <span className="pass-id-caption mono">Pass ID: {pass.passId}</span>
            </>
          ) : (
            <div className="pass-state-box">
              <strong>QR Code Needs Refresh</strong>
              <p>
                Click below to refresh and display your QR pass on this device.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onRegenerate?.(pass)}
                disabled={regenerating}
              >
                {regenerating ? 'Generating...' : 'Regenerate QR Code'}
              </button>
            </div>
          )}
        </div>

        <div className="pass-details">
          <div className="profile-grid">
            <div className="profile-item">
              <span className="profile-label">Participant</span>
              <span className="profile-value">{pass.participantName}</span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Registration Type</span>
              <span className="profile-value" style={{ textTransform: 'capitalize' }}>
                {pass.registrationType}
                {pass.teamName ? ` (${pass.teamName})` : ''}
              </span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Event Date</span>
              <span className="profile-value">
                {formatDateRange(pass.startDate, pass.endDate)}
              </span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Time & Venue</span>
              <span className="profile-value">
                {formatTimeRange(pass.startTime, pass.endTime)} ·{' '}
                {pass.venue || 'Venue TBD'}
              </span>
            </div>
          </div>

          {isValid && qrDataUrl && (
            <div className="pass-actions no-print">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleDownload}
              >
                Download QR PNG
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePrint}
              >
                Print Pass
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyToken}
              >
                {copied ? 'Token Copied!' : 'Copy Pass Token'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onRegenerate?.(pass)}
                disabled={regenerating}
              >
                {regenerating ? 'Rotating...' : 'Rotate Token'}
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
