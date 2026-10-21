import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import { AlertTriangle, CameraOff, CheckCircle2, Clock, ImageUp, Loader2, ScanLine, X, XCircle } from 'lucide-react';
import { IdCardKind, ScanResult, submitAttendanceScan } from '../../services/idCardQrService';
import { getFileContentUrl } from '../../services/apiConfig';

/**
 * Camera scanner that marks today's attendance from an ID card QR code.
 *
 * - Reads QR codes with the browser's BarcodeDetector when it exists, otherwise with jsQR.
 * - The server decides everything (who may mark whom, today's date, holidays,
 *   duplicates); this screen only shows what the server answered.
 * - The same card is ignored for a few seconds after a scan so one card held in
 *   front of the camera is sent once.
 * - If a person is already marked Absent/Leave, the server asks for confirmation;
 *   the change is sent again only when the user confirms.
 * - A photo of the card can be chosen instead when no camera is available.
 */

type Props = {
  open: boolean;
  kind: IdCardKind;
  onClose: () => void;
  /** Called after the server recorded (or already had) attendance for someone. */
  onMarked?: (result: ScanResult) => void;
};

type Feedback =
  | { tone: 'success' | 'info' | 'error'; result: ScanResult; message: string }
  | { tone: 'confirm'; result: ScanResult; message: string; code: string; status: 'PRESENT' | 'LATE' };

const REPEAT_WINDOW_MS = 4000;

function statusLabel(s?: string) {
  return String(s || '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function personLine(r: ScanResult): string {
  const p = r.person;
  if (!p) return '';
  if (r.kind === 'STAFF') return [p.employeeId, p.designation].filter(Boolean).join(' · ');
  const cls = [p.className, p.section].filter(Boolean).join(' ');
  return [cls, p.rollNumber ? `Roll ${p.rollNumber}` : '', p.admissionNumber].filter(Boolean).join(' · ');
}

export const IdCardScanModal: React.FC<Props> = ({ open, kind, onClose, onMarked }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<any>(null);
  const busyRef = useRef(false);
  const lastRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [camera, setCamera] = useState<'starting' | 'on' | 'denied' | 'missing' | 'error'>('starting');
  const [markLate, setMarkLate] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [recent, setRecent] = useState<ScanResult[]>([]);
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => setPhotoFailed(false), [feedback?.result.person?.id]);
  const markLateRef = useRef(markLate);
  markLateRef.current = markLate;
  // Keep callbacks in refs so the camera is not restarted when the parent re-renders.
  const onMarkedRef = useRef(onMarked);
  onMarkedRef.current = onMarked;

  const send = useCallback(
    async (code: string, opts: { status?: 'PRESENT' | 'LATE'; override?: boolean } = {}) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setSending(true);
      const status = opts.status || (markLateRef.current ? 'LATE' : 'PRESENT');
      const r = await submitAttendanceScan({ code, expect: kind, status, override: opts.override });
      busyRef.current = false;
      setSending(false);
      if (r.ok) {
        const name = r.person?.name || 'This person';
        const message = r.alreadyMarked
          ? `${name} is already marked ${statusLabel(r.status)} today.`
          : r.corrected
          ? `${name} changed from ${statusLabel(r.previousStatus)} to ${statusLabel(r.status)}.`
          : `${name} marked ${statusLabel(r.status)}${r.time ? ` at ${r.time}` : ''}.`;
        setFeedback({ tone: r.alreadyMarked ? 'info' : 'success', result: r, message });
        if (!r.alreadyMarked) setRecent((list) => [r, ...list.filter((x) => x.person?.id !== r.person?.id)].slice(0, 8));
        try {
          navigator.vibrate?.(r.alreadyMarked ? 40 : 90);
        } catch {
          /* vibration not supported */
        }
        onMarkedRef.current?.(r);
      } else if (r.code === 'CONFIRM_OVERRIDE') {
        setFeedback({ tone: 'confirm', result: r, message: r.error || 'Already marked today. Change it?', code, status });
      } else {
        setFeedback({ tone: 'error', result: r, message: r.error || 'Attendance could not be marked. Please try again.' });
      }
    },
    [kind]
  );

  const handleDecoded = useCallback(
    (code: string) => {
      const now = Date.now();
      if (!code || busyRef.current) return;
      if (code === lastRef.current.code && now - lastRef.current.at < REPEAT_WINDOW_MS) return;
      lastRef.current = { code, at: now };
      send(code);
    },
    [send]
  );
  const handleDecodedRef = useRef(handleDecoded);
  handleDecodedRef.current = handleDecoded;

  const decodeFrom = useCallback(async (source: HTMLVideoElement | HTMLImageElement, w: number, h: number): Promise<string> => {
    if (detectorRef.current) {
      try {
        const found = await detectorRef.current.detect(source);
        if (found && found[0]?.rawValue) return String(found[0].rawValue);
        return '';
      } catch {
        detectorRef.current = null; // fall back to jsQR
      }
    }
    const canvas = canvasRef.current;
    if (!canvas || !w || !h) return '';
    const scale = Math.min(1, 720 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return '';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const res = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    return res?.data || '';
  }, []);

  // Start / stop the camera with the dialog.
  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    setFeedback(null);
    setCamera('starting');
    lastRef.current = { code: '', at: 0 };

    const BD = (window as any).BarcodeDetector;
    detectorRef.current = null;
    if (BD) {
      try {
        detectorRef.current = new BD({ formats: ['qr_code'] });
      } catch {
        detectorRef.current = null;
      }
    }

    const loop = async () => {
      if (stopped) return;
      const v = videoRef.current;
      if (v && v.readyState >= 2 && !busyRef.current) {
        const code = await decodeFrom(v, v.videoWidth, v.videoHeight);
        if (code && !stopped) handleDecodedRef.current(code);
      }
      timer = setTimeout(loop, 220);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera('missing');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => undefined);
        }
        setCamera('on');
        loop();
      } catch (err: any) {
        const name = err?.name || '';
        setCamera(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'error');
      }
    })();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, decodeFrom]);

  // Escape closes the dialog.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const onPickImage = async (file?: File | null) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('load'));
        img.src = url;
      });
      const code = await decodeFrom(img, img.naturalWidth, img.naturalHeight);
      if (code) {
        lastRef.current = { code: '', at: 0 };
        handleDecoded(code);
      } else {
        setFeedback({ tone: 'error', result: { ok: false, httpStatus: 0 }, message: 'No QR code was found in that photo. Take a clear, close photo of the card back.' });
      }
    } catch {
      setFeedback({ tone: 'error', result: { ok: false, httpStatus: 0 }, message: 'That photo could not be opened.' });
    } finally {
      URL.revokeObjectURL(url);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (!open) return null;

  const title = kind === 'STAFF' ? 'Scan staff ID card' : 'Scan student ID card';
  const fb = feedback;
  const person = fb?.result.person;
  const photo = person?.photo ? getFileContentUrl(person.photo) : '';

  const dialog = (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/70 p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full sm:max-w-lg max-h-[100dvh] overflow-y-auto bg-white sm:rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500">Hold the QR code on the back of the card inside the frame. Today's attendance is marked.</p>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100" aria-label="Close scanner">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="relative w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-900">
            <video ref={videoRef} className="w-full h-full object-cover" playsInline muted aria-hidden="true" />
            {camera === 'on' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-[58%] aspect-square rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]" />
              </div>
            )}
            {camera !== 'on' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-slate-200">
                {camera === 'starting' ? <Loader2 className="w-7 h-7 animate-spin" /> : <CameraOff className="w-7 h-7" />}
                <p className="text-sm">
                  {camera === 'starting'
                    ? 'Starting camera…'
                    : camera === 'denied'
                    ? 'Camera permission was refused. Allow camera access for this site in the browser settings, or choose a photo of the card below.'
                    : camera === 'missing'
                    ? 'No camera was found on this device. Choose a photo of the card below.'
                    : 'The camera could not be started. Close other apps using the camera, or choose a photo of the card below.'}
                </p>
              </div>
            )}
            {sending && (
              <div className="absolute top-2 right-2 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium text-slate-800">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Marking…
              </div>
            )}
          </div>
          <canvas ref={canvasRef} className="hidden" />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none min-h-[44px]">
              <input type="checkbox" className="w-4 h-4 accent-amber-600" checked={markLate} onChange={(e) => setMarkLate(e.target.checked)} />
              <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" /> Mark as Late
            </label>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 h-10 px-3 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ImageUp className="w-4 h-4" aria-hidden="true" /> Use a photo
            </button>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onPickImage(e.target.files?.[0])} />
          </div>

          <div aria-live="polite">
            {fb && (
              <div
                className={`rounded-xl border p-3 flex gap-3 ${
                  fb.tone === 'success'
                    ? 'border-emerald-200 bg-emerald-50'
                    : fb.tone === 'info'
                    ? 'border-sky-200 bg-sky-50'
                    : fb.tone === 'confirm'
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-rose-200 bg-rose-50'
                }`}
              >
                {person ? (
                  photo && !photoFailed ? (
                    <img src={photo} alt="" onError={() => setPhotoFailed(true)} className="w-12 h-12 rounded-full object-cover shrink-0 bg-slate-200" />
                  ) : (
                    <div className="w-12 h-12 rounded-full shrink-0 bg-white border border-slate-200 flex items-center justify-center text-sm font-semibold text-slate-700">
                      {person.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase()}
                    </div>
                  )
                ) : fb.tone === 'error' ? (
                  <XCircle className="w-6 h-6 text-rose-600 shrink-0" aria-hidden="true" />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    {fb.tone === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />}
                    {fb.tone === 'confirm' && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />}
                    <span>{fb.message}</span>
                  </p>
                  {person && <p className="text-xs text-slate-600 mt-0.5">{personLine(fb.result)}</p>}
                  {fb.tone === 'confirm' && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => send(fb.code, { status: fb.status, override: true })}
                        className="h-10 px-3 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
                      >
                        Change to {statusLabel(fb.status)}
                      </button>
                      <button type="button" onClick={() => setFeedback(null)} className="h-10 px-3 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-white">
                        Keep {statusLabel(fb.result.previousStatus)}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
            {!fb && camera === 'on' && (
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <ScanLine className="w-4 h-4" aria-hidden="true" /> Waiting for a card…
              </p>
            )}
          </div>

          {recent.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1.5">Marked in this session</p>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {recent.map((r) => (
                  <li key={r.person?.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate text-slate-800">{r.person?.name}</span>
                    <span className={`shrink-0 text-xs font-semibold ${r.status === 'LATE' ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {statusLabel(r.status)}
                      {r.time ? ` · ${r.time}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
};
