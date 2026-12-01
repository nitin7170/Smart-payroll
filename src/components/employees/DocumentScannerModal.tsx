import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  Check,
  Crop,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

export type KycDocField = 'aadhaarDocUrl' | 'panDocUrl' | 'drivingLicenseDocUrl';
type ScanFilter = 'enhanced' | 'original' | 'bw';

interface DocumentScannerModalProps {
  docField: KycDocField;
  docLabel: string;
  docHint: string;
  onCapture: (dataUrl: string, sizeKb: number) => void;
  onClose: () => void;
}

const MAX_DATA_URL_LENGTH = 175000; // Safely inside 200,000 char Firestore rule limit
const ID_CARD_ASPECT = 1.586; // ISO/IEC 7810 ID-1 standard card ratio (Aadhaar, PAN, DL)

function applyCanvasEnhancement(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filter: ScanFilter
): void {
  if (filter === 'original') return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  if (filter === 'enhanced') {
    // Subtle contrast & clarity boost ideal for laminated Indian ID cards
    const contrast = 1.18;
    const brightness = 6;
    const intercept = 128 * (1 - contrast) + brightness;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.min(255, Math.max(0, data[i] * contrast + intercept));
      data[i + 1] = Math.min(255, Math.max(0, data[i + 1] * contrast + intercept));
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] * contrast + intercept));
    }
  } else if (filter === 'bw') {
    // High-contrast crisp grayscale document photocopy look
    const contrast = 1.45;
    const intercept = 128 * (1 - contrast) + 12;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const adjusted = Math.min(255, Math.max(0, lum * contrast + intercept));
      data[i] = adjusted;
      data[i + 1] = adjusted;
      data[i + 2] = adjusted;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function encodeCompressedJpeg(canvas: HTMLCanvasElement): { dataUrl: string; sizeKb: number } {
  const qualities = [0.84, 0.76, 0.68, 0.58, 0.48, 0.38];
  let best = canvas.toDataURL('image/jpeg', 0.38);

  for (const q of qualities) {
    const candidate = canvas.toDataURL('image/jpeg', q);
    best = candidate;
    if (candidate.length <= MAX_DATA_URL_LENGTH) {
      break;
    }
  }

  // If still above limit on unusually high-detail frames, downscale slightly
  if (best.length > MAX_DATA_URL_LENGTH) {
    const scale = Math.sqrt(MAX_DATA_URL_LENGTH / best.length) * 0.9;
    const smaller = document.createElement('canvas');
    smaller.width = Math.max(320, Math.round(canvas.width * scale));
    smaller.height = Math.max(200, Math.round(canvas.height * scale));
    const sCtx = smaller.getContext('2d');
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, smaller.width, smaller.height);
      best = smaller.toDataURL('image/jpeg', 0.62);
    }
  }

  const approxBytes = Math.round((best.length * 3) / 4);
  return {
    dataUrl: best,
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
  };
}

export const DocumentScannerModal: React.FC<DocumentScannerModalProps> = ({
  docLabel,
  docHint,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rawImageRef = useRef<HTMLImageElement | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cropToFrame, setCropToFrame] = useState(true);
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');

  // Post-capture review state
  const [rawCaptureUrl, setRawCaptureUrl] = useState<string | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [processedSizeKb, setProcessedSizeKb] = useState<number>(0);
  const [scanFilter, setScanFilter] = useState<ScanFilter>('enhanced');
  const [rotationDeg, setRotationDeg] = useState<number>(0);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraState('starting');
      setCameraError('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Live camera preview is not supported in this browser. You can still capture or upload a photo below.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1600 },
              height: { ideal: 1200 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available camera (e.g. desktop webcam without environment facingMode)
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState('ready');
      } catch (err) {
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser settings or upload the document photo directly.'
            : 'Could not open the camera on this device. You can still upload or capture using the fallback picker below.';
        setCameraError(message);
        setCameraState('error');
      }
    },
    [stopCamera]
  );

  // Start camera when live mode is active
  useEffect(() => {
    if (!rawCaptureUrl) {
      void startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [facingMode, rawCaptureUrl, startCamera, stopCamera]);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, stopCamera]);

  // Re-render enhanced/rotated preview whenever filter or rotation changes
  const renderProcessedCapture = useCallback(
    (img: HTMLImageElement, filter: ScanFilter, rotation: number) => {
      const swapDims = rotation === 90 || rotation === 270;
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const maxDim = 1080;
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const drawW = Math.max(1, Math.round(srcW * scale));
      const drawH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = swapDims ? drawH : drawW;
      canvas.height = swapDims ? drawW : drawH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      applyCanvasEnhancement(ctx, canvas.width, canvas.height, filter);
      const { dataUrl, sizeKb } = encodeCompressedJpeg(canvas);
      setProcessedUrl(dataUrl);
      setProcessedSizeKb(sizeKb);
    },
    []
  );

  useEffect(() => {
    if (!rawCaptureUrl) {
      rawImageRef.current = null;
      setProcessedUrl(null);
      setProcessedSizeKb(0);
      return;
    }

    const img = new Image();
    img.onload = () => {
      rawImageRef.current = img;
      renderProcessedCapture(img, scanFilter, rotationDeg);
    };
    img.src = rawCaptureUrl;
  }, [rawCaptureUrl, scanFilter, rotationDeg, renderProcessedCapture]);

  const handleSnapFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (cropToFrame) {
      // Match the central ID-1 card viewfinder (~84% width or height constrained to 1.586:1 ratio)
      const targetW = vw * 0.86;
      const targetH = targetW / ID_CARD_ASPECT;
      if (targetH <= vh * 0.84) {
        sw = targetW;
        sh = targetH;
      } else {
        sh = vh * 0.84;
        sw = sh * ID_CARD_ASPECT;
      }
      sx = (vw - sw) / 2;
      sy = (vh - sh) / 2;
    }

    const canvas = document.createElement('canvas');
    const maxEdge = 1120;
    const scale = Math.min(1, maxEdge / Math.max(sw, sh));
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    const rawUrl = canvas.toDataURL('image/jpeg', 0.92);
    setRotationDeg(0);
    setScanFilter('enhanced');
    setRawCaptureUrl(rawUrl);
  };

  const handleFallbackFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRotationDeg(0);
        setScanFilter('enhanced');
        setRawCaptureUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmUse = () => {
    if (!processedUrl) return;
    stopCamera();
    onCapture(processedUrl, processedSizeKb);
  };

  const handleRetake = () => {
    setRawCaptureUrl(null);
    setProcessedUrl(null);
    setRotationDeg(0);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          stopCamera();
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-scanner-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/70 text-[#0052CC] dark:text-sky-400 flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="doc-scanner-title"
                className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white leading-tight truncate"
              >
                Scan {docLabel}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {docHint}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close document scanner"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport Area */}
        <div className="relative bg-slate-950 flex items-center justify-center overflow-hidden min-h-[300px] sm:min-h-[380px]">
          {!rawCaptureUrl ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full max-h-[56vh] object-cover ${
                  cameraState === 'ready' ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Live Card Alignment Guide Overlay */}
              {cameraState === 'ready' && cropToFrame && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <div
                    className="relative w-[86%] max-w-[460px] rounded-xl border border-white/60 shadow-[0_0_0_9999px_rgba(2,6,23,0.48)]"
                    style={{ aspectRatio: '1.586 / 1' }}
                  >
                    {/* Crisp Corner Brackets */}
                    <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] border-sky-400 rounded-tl-lg" />
                    <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] border-sky-400 rounded-tr-lg" />
                    <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] border-sky-400 rounded-bl-lg" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] border-sky-400 rounded-br-lg" />

                    <div className="absolute -bottom-7 inset-x-0 text-center text-[11px] font-semibold text-white/90 drop-shadow-xs">
                      Place {docLabel} inside the frame and hold steady
                    </div>
                  </div>
                </div>
              )}

              {/* Starting Spinner */}
              {cameraState === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80 p-6 text-center">
                  <Camera className="w-8 h-8 text-sky-400" />
                  <div className="text-xs font-bold">Opening camera...</div>
                </div>
              )}

              {/* Camera Error Fallback */}
              {cameraState === 'error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-slate-900/95">
                  <AlertCircle className="w-9 h-9 text-amber-400" />
                  <div className="max-w-sm space-y-1">
                    <div className="text-sm font-bold text-white">Camera Unavailable</div>
                    <p className="text-xs text-slate-300 leading-relaxed">{cameraError}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void startCamera(facingMode)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 text-xs font-bold text-slate-200 hover:bg-slate-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Camera</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fallbackInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-[#0041A3] text-white text-xs font-bold"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Capture / Choose Photo</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Captured Scan Preview */
            <div className="w-full p-4 sm:p-6 flex flex-col items-center justify-center gap-2.5 bg-slate-950">
              {processedUrl ? (
                <img
                  src={processedUrl}
                  alt={`Scanned ${docLabel}`}
                  className="max-h-[46vh] max-w-full rounded-xl border border-slate-700 shadow-lg object-contain bg-white"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="text-xs text-slate-400 py-16">Processing scan...</div>
              )}
              {processedSizeKb > 0 && (
                <div className="text-[11px] font-mono font-semibold text-slate-300 tabular-nums">
                  Optimized Scan · {processedSizeKb} KB · Ready for Cloud Sync
                </div>
              )}
            </div>
          )}

          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFallbackFilePick}
            className="hidden"
          />
        </div>

        {/* Footer Controls */}
        <div className="px-4 sm:px-5 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
          {!rawCaptureUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                  title="Switch between rear and front camera"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{facingMode === 'environment' ? 'Rear Cam' : 'Front Cam'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCropToFrame((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition whitespace-nowrap ${
                    cropToFrame
                      ? 'bg-[#EBF5FF] dark:bg-blue-950/60 border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                  title="Automatically crop to ID card guide frame"
                >
                  <Crop className="w-3.5 h-3.5" />
                  <span>{cropToFrame ? 'Card Crop On' : 'Full Frame'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Upload File</span>
                </button>
                <button
                  type="button"
                  disabled={cameraState !== 'ready'}
                  onClick={handleSnapFrame}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0052CC] hover:bg-[#0041A3] disabled:opacity-45 text-white text-xs font-extrabold shadow-xs transition whitespace-nowrap"
                >
                  <Camera className="w-4 h-4" />
                  <span>Capture Scan</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Scan Enhancement & Rotate Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {(
                    [
                      { id: 'enhanced', label: 'Auto Enhance' },
                      { id: 'original', label: 'Original' },
                      { id: 'bw', label: 'Crisp B&W' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setScanFilter(opt.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                        scanFilter === opt.id
                          ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.id === 'enhanced' && <Sparkles className="w-3 h-3" />}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setRotationDeg((deg) => (deg + 90) % 360)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate 90°</span>
                </button>
              </div>

              {/* Retake vs Confirm */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake</span>
                </button>
                <button
                  type="button"
                  disabled={!processedUrl}
                  onClick={handleConfirmUse}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold transition whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>Attach {docLabel}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
