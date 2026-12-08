import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

function mapCameraError(err) {
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();

  if (
    lower.includes('permission') ||
    lower.includes('notallowederror') ||
    lower.includes('denied')
  ) {
    return 'Camera permission was denied. Please allow camera access in your browser settings or use manual token entry below.';
  }
  if (lower.includes('notfounderror') || lower.includes('no camera')) {
    return 'No camera device was detected on this device. Use manual token entry below.';
  }
  if (lower.includes('notreadableerror') || lower.includes('in use')) {
    return 'Camera is currently in use by another application.';
  }
  return msg || 'Unable to start camera scanner. Use manual token entry below.';
}

export default function QrScannerPanel({
  eventId,
  onVerifyToken,
  disabled = false,
}) {
  const readerDomId = useId().replace(/:/g, '_');
  const scannerRef = useRef(null);
  const processingRef = useRef(false);
  const lastScanRef = useRef({ token: '', time: 0 });

  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [cameraError, setCameraError] = useState(null);
  const [manualToken, setManualToken] = useState('');
  const [verifying, setVerifying] = useState(false);

  const stopCameraTracks = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;

    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Ignore stop errors if already stopped
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors
      }
    }

    // Defensive cleanup: stop any MediaStream tracks left inside the reader container
    const container = document.getElementById(readerDomId);
    if (container) {
      const videos = container.querySelectorAll('video');
      videos.forEach((video) => {
        const stream = video.srcObject;
        if (stream && typeof stream.getTracks === 'function') {
          stream.getTracks().forEach((track) => track.stop());
        }
        video.srcObject = null;
      });
    }
  }, [readerDomId]);

  const handleTokenSubmission = useCallback(
    async (rawToken) => {
      const token = String(rawToken || '').trim();
      if (!token || disabled) return;

      const now = Date.now();
      if (
        processingRef.current ||
        (lastScanRef.current.token === token &&
          now - lastScanRef.current.time < 2500)
      ) {
        return;
      }

      processingRef.current = true;
      lastScanRef.current = { token, time: now };
      setVerifying(true);

      try {
        await onVerifyToken(token);
      } finally {
        processingRef.current = false;
        setVerifying(false);
      }
    },
    [disabled, onVerifyToken]
  );

  const startScannerWithCamera = useCallback(
    async (preferredCameraId = '') => {
      setCameraError(null);
      await stopCameraTracks();

      try {
        const detected = await Html5Qrcode.getCameras();
        setCameras(detected || []);

        const chosenId =
          preferredCameraId ||
          selectedCameraId ||
          detected?.[0]?.id ||
          null;

        if (chosenId && !selectedCameraId) {
          setSelectedCameraId(chosenId);
        }

        const scanner = new Html5Qrcode(readerDomId, { verbose: false });
        scannerRef.current = scanner;

        const cameraConfig = chosenId
          ? { deviceId: { exact: chosenId } }
          : { facingMode: 'environment' };

        await scanner.start(
          cameraConfig,
          { fps: 10, qrbox: { width: 230, height: 230 } },
          (decodedText) => {
            handleTokenSubmission(decodedText);
          },
          () => {
            // Ignore per-frame decode misses while scanning
          }
        );
      } catch (err) {
        await stopCameraTracks();
        setScannerOpen(false);
        setCameraError(mapCameraError(err));
      }
    },
    [handleTokenSubmission, readerDomId, selectedCameraId, stopCameraTracks]
  );

  async function handleOpenScanner() {
    setScannerOpen(true);
    setTimeout(() => {
      startScannerWithCamera();
    }, 0);
  }

  async function handleCloseScanner() {
    setScannerOpen(false);
    await stopCameraTracks();
  }

  async function handleCameraSwitch(e) {
    const newCamId = e.target.value;
    setSelectedCameraId(newCamId);
    if (scannerOpen) {
      await startScannerWithCamera(newCamId);
    }
  }

  // Stop camera immediately if event changes or component unmounts
  useEffect(() => {
    return () => {
      stopCameraTracks();
    };
  }, [eventId, stopCameraTracks]);

  async function handleManualSubmit(e) {
    e.preventDefault();
    if (!manualToken.trim()) return;
    await handleTokenSubmission(manualToken.trim());
    setManualToken('');
  }

  return (
    <section className="scanner-card" aria-label="QR Check-In Scanner">
      <div className="scanner-header">
        <div>
          <h2 className="section-title" style={{ marginBottom: '0.2rem' }}>
            QR Pass Scanner
          </h2>
          <p className="status-detail" style={{ marginTop: 0 }}>
            Camera permission is requested only when you open the scanner. No
            images or video are stored.
          </p>
        </div>

        <div className="action-row">
          {!scannerOpen ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleOpenScanner}
              disabled={disabled}
            >
              Open Camera Scanner
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={handleCloseScanner}
            >
              Close Scanner
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="error-alert" role="alert" style={{ marginTop: '0.9rem' }}>
          <strong>Camera Unavailable</strong>
          <span>{cameraError}</span>
        </div>
      )}

      {scannerOpen && (
        <div className="scanner-stage">
          {cameras.length > 1 && (
            <div className="scanner-camera-select">
              <label htmlFor="camera-select" className="form-label">
                Switch Camera
              </label>
              <select
                id="camera-select"
                className="form-input"
                value={selectedCameraId}
                onChange={handleCameraSwitch}
              >
                {cameras.map((cam, idx) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div id={readerDomId} className="qr-reader-region" />
        </div>
      )}

      <form onSubmit={handleManualSubmit} className="manual-token-form">
        <label htmlFor="manual-pass-token" className="form-label">
          Manual Pass Token Fallback
        </label>
        <div className="teammate-row">
          <input
            id="manual-pass-token"
            type="text"
            className="form-input mono"
            placeholder="Paste QR pass token..."
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            disabled={disabled || verifying}
          />
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={disabled || verifying || !manualToken.trim()}
          >
            {verifying ? 'Verifying...' : 'Verify & Check In'}
          </button>
        </div>
      </form>
    </section>
  );
}
