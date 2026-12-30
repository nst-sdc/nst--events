'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

interface BarcodeResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: HTMLVideoElement): Promise<BarcodeResult[]>;
}

interface BarcodeDetectorCtor {
  new (options: { formats: string[] }): BarcodeDetectorInstance;
}

interface CheckInScannerProps {
  disabled?: boolean;
  processing?: boolean;
  onScanToken: (token: string) => Promise<void> | void;
}

export function CheckInScanner({ disabled, processing, onScanToken }: CheckInScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRequest = useRef(0);
  const [starting, setStarting] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [decoderMode, setDecoderMode] = useState<'native' | 'zxing' | null>(null);
  const [manualToken, setManualToken] = useState('');
  const streamRef = useRef<MediaStream | null>(null);
  const processingRef = useRef(false);
  const lastScanRef = useRef<{ token: string; at: number }>({ token: '', at: 0 });
  const onScanRef = useRef(onScanToken);

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || torch === null) return;
    const next = !torch;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      if (streamRef.current?.getVideoTracks?.()[0] === track) setTorch(next);
    } catch {
      setCameraError('Torch unavailable. Check device permissions.');
      setTorch(null);
    }
  }

  useEffect(() => {
    processingRef.current = Boolean(processing);
  }, [processing]);

  useEffect(() => {
    onScanRef.current = onScanToken;
  }, [onScanToken]);

  const handleDecodedValue = useCallback(async (rawValue: string | undefined) => {
    const raw = rawValue?.trim();
    if (!raw || processingRef.current) return;
    const now = Date.now();
    const isRecentDup = lastScanRef.current.token === raw && now - lastScanRef.current.at < 3000;
    if (isRecentDup) return;
    lastScanRef.current = { token: raw, at: now };
    await onScanRef.current(raw);
  }, []);

  const stopCamera = useCallback(() => {
    cameraRequest.current += 1;
    setStarting(false);
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorch(null);
    setCameraActive(false);
    setDecoderMode(null);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!cameraActive || disabled) return;
    if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play()?.catch?.(() => {});
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let zxingControls: { stop: () => void } | null = null;

    const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (ctor) {
      const modeTimer = window.setTimeout(() => {
        if (!cancelled) setDecoderMode('native');
      }, 0);
      const detector = new ctor({ formats: ['qr_code'] });
      const tick = async () => {
        if (cancelled) return;
        const video = videoRef.current;
        if (video && video.readyState >= 2 && !processingRef.current) {
          try {
            const results = await detector.detect(video);
            if (!cancelled) await handleDecodedValue(results[0]?.rawValue);
          } catch {
            // Ignore single-frame decode errors
          }
        }
        if (!cancelled) {
          timer = setTimeout(() => void tick(), 250);
        }
      };
      timer = setTimeout(() => void tick(), 250);
      return () => {
        cancelled = true;
        window.clearTimeout(modeTimer);
        if (timer) clearTimeout(timer);
      };
    } else {
      const modeTimer = window.setTimeout(() => {
        if (!cancelled) setDecoderMode('zxing');
      }, 0);
      import('@zxing/browser')
        .then(async ({ BrowserQRCodeReader }) => {
          if (cancelled || !videoRef.current) return;
          const reader = new BrowserQRCodeReader();
          zxingControls = await reader.decodeFromVideoElement(videoRef.current, (result) => {
            if (!cancelled && result) {
              void handleDecodedValue(result.getText());
            }
          });
          if (cancelled) zxingControls.stop();
        })
        .catch(() => {
          if (!cancelled) {
            setCameraError(
              'Unable to initialize cross-browser QR decoder. Use the QR token input or manual search below.',
            );
          }
        });
      return () => {
        cancelled = true;
        window.clearTimeout(modeTimer);
        if (zxingControls) {
          try {
            zxingControls.stop();
          } catch {
            // Ignore cleanup errors
          }
        }
      };
    }
  }, [cameraActive, disabled, handleDecodedValue]);

  const startCamera = async () => {
    setCameraError(null);
    const host = window.location.hostname;
    const isLocalhost = host === 'localhost' || host === '127.0.0.1';
    if (window.isSecureContext === false && !isLocalhost) {
      setCameraError(
        'Camera access requires HTTPS (a secure context). Open this page over HTTPS or use manual QR token / ticket search below.',
      );
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not supported in this browser.');
      return;
    }
    if (starting || cameraActive) return;
    const request = ++cameraRequest.current;
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      if (request !== cameraRequest.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;
      const capabilities = stream.getVideoTracks?.()[0]?.getCapabilities?.() as
        (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      if (capabilities?.torch) setTorch(false);
      setStarting(false);
      setCameraActive(true);
    } catch (err: unknown) {
      if (request !== cameraRequest.current) return;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError(
          'Camera permission was denied. Allow camera access in browser settings or use manual QR token / ticket search below.',
        );
      } else if (name === 'NotFoundError') {
        setCameraError('No camera was found on this device. Use manual QR token or ticket search.');
      } else if (name === 'NotReadableError') {
        setCameraError('Camera is in use by another application. Close it and retry.');
      } else {
        setCameraError('Unable to start camera. Use manual QR token or ticket search.');
      }
      stopCamera();
    }
  };

  const handleManualTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualToken.trim();
    if (!trimmed || processing || disabled) return;
    setManualToken('');
    await onScanToken(trimmed);
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">QR Ticket Scanner</h2>
          <p className="text-xs text-zinc-400">
            Scan participant&apos;s Tekron entry pass QR or use a USB QR reader.
            {decoderMode === 'zxing' ? ' (Cross-browser ZXing decoder active)' : ''}
          </p>
        </div>
        {cameraActive && torch !== null && (
          <button
            type="button"
            onClick={() => void toggleTorch()}
            aria-pressed={torch}
            className="rounded border px-4 py-2"
          >
            {torch ? 'Turn off torch' : 'Turn on torch'}
          </button>
        )}
        {!cameraActive && !starting ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void startCamera()}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            Start Camera
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-zinc-700"
          >
            Stop Camera
          </button>
        )}
      </div>

      {cameraError && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200"
        >
          {cameraError}
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
        {cameraActive ? (
          <div className="relative aspect-video w-full bg-black">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
            {processing && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm font-bold text-white">
                Verifying ticket…
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-48 items-center justify-center px-4 text-center text-xs text-zinc-500">
            Camera is off. Tap &ldquo;Start Camera&rdquo; to begin scanning tickets.
          </div>
        )}
      </div>

      <form onSubmit={handleManualTokenSubmit} className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          value={manualToken}
          onChange={(e) => setManualToken(e.target.value)}
          disabled={disabled || processing}
          placeholder="Paste or scan ticket token"
          aria-label="QR token input"
          className="min-w-[220px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={disabled || processing || !manualToken.trim()}
          className="rounded-lg bg-zinc-800 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
        >
          Verify QR
        </button>
      </form>
    </div>
  );
}
