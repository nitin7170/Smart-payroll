import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  FileCode2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  normalizeAadhaarDigits,
  parseAadhaarQrPayload,
  parseUidaiOfflineKycXml,
  verifyUidaiMobileHash,
  type ParsedAadhaarOfflineData,
} from '../../utils/aadhaarOffline';

interface AadhaarOfflineVerifyModalProps {
  currentName: string;
  currentMobile: string;
  currentAddress: string;
  currentAadhaarNumber: string;
  onApplyVerified: (payload: {
    data: ParsedAadhaarOfflineData;
    applyName: boolean;
    applyAddress: boolean;
    applyAadhaarNumber: boolean;
    applyPhoto: boolean;
  }) => void;
  onClose: () => void;
}

type VerifyTab = 'qr_scan' | 'xml_upload';

export const AadhaarOfflineVerifyModal: React.FC<AadhaarOfflineVerifyModalProps> = ({
  currentName,
  currentMobile,
  currentAddress,
  currentAadhaarNumber,
  onApplyVerified,
  onClose,
}) => {
  const [tab, setTab] = useState<VerifyTab>('qr_scan');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [parseError, setParseError] = useState('');
  const [parsed, setParsed] = useState<ParsedAadhaarOfflineData | null>(null);

  // Mobile SHA-256 hash verification (when XML contains mobile hash)
  const [shareCode, setShareCode] = useState('');
  const [mobileCheckResult, setMobileCheckResult] = useState<'idle' | 'matched' | 'mismatch'>('idle');

  // Auto-fill checkboxes
  const [applyName, setApplyName] = useState(!currentName.trim());
  const [applyAddress, setApplyAddress] = useState(!currentAddress.trim());
  const [applyAadhaarNumber, setApplyAadhaarNumber] = useState(!currentAadhaarNumber.trim());
  const [applyPhoto, setApplyPhoto] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [onClose, stopCamera]);

  const handleDecodedQrText = useCallback(
    async (rawText: string) => {
      const result = await parseAadhaarQrPayload(rawText);
      if (!result) {
        setParseError(
          'QR code detected, but it is not a recognized UIDAI Aadhaar QR format. Please scan the official QR on the Aadhaar card or mAadhaar app.'
        );
        return false;
      }
      stopCamera();
      setParseError('');
      setParsed(result);
      setApplyName(!currentName.trim() || result.fullName.toLowerCase() !== currentName.trim().toLowerCase());
      setApplyAddress(!currentAddress.trim() && Boolean(result.address));
      setApplyAadhaarNumber(!currentAadhaarNumber.trim() && Boolean(result.aadhaarNumber));
      setApplyPhoto(false);
      return true;
    },
    [stopCamera, currentName, currentAddress, currentAadhaarNumber]
  );

  const startQrScanner = async () => {
    stopCamera();
    setCameraError('');
    setParseError('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera scanning is unavailable here. Use "Upload QR Photo" below instead.');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      streamRef.current = stream;
      setCameraActive(true);

      // Wait a tick for videoRef mount
      window.setTimeout(async () => {
        const video = videoRef.current;
        if (!video || !streamRef.current) return;
        video.srcObject = streamRef.current;
        try {
          await video.play();
        } catch {
          // Ignore autoplay interruption
        }

        const scanFrame = async () => {
          if (!videoRef.current || !streamRef.current) return;
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            if (!canvasRef.current) {
              canvasRef.current = document.createElement('canvas');
            }
            const c = canvasRef.current;
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const qr = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'attemptBoth',
              });
              if (qr?.data) {
                const ok = await handleDecodedQrText(qr.data);
                if (ok) return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(() => {
            void scanFrame();
          });
        };

        rafRef.current = requestAnimationFrame(() => {
          void scanFrame();
        });
      }, 60);
    } catch {
      setCameraError(
        'Could not access the camera. Allow camera permissions or upload a photo of the Aadhaar QR code below.'
      );
      setCameraActive(false);
    }
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParseError('');

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!qr?.data) {
          setParseError(
            'Could not detect a readable QR code in that image. Try cropping closer to the QR square in bright lighting.'
          );
          return;
        }
        await handleDecodedQrText(qr.data);
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleXmlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParseError('');

    try {
      const text = await file.text();
      const result = parseUidaiOfflineKycXml(text);
      if (!result) {
        setParseError(
          'This file is not a valid UIDAI Offline Paperless e-KYC XML. Download the .xml (extracted from the ZIP) from myaadhaar.uidai.gov.in.'
        );
        return;
      }
      setParsed(result);
      setMobileCheckResult('idle');
      setApplyName(!currentName.trim());
      setApplyAddress(!currentAddress.trim() && Boolean(result.address));
      setApplyAadhaarNumber(false);
      setApplyPhoto(Boolean(result.photoDataUrl));
    } catch {
      setParseError('Could not read the selected XML file.');
    }
  };

  const handleVerifyMobileHash = async () => {
    if (!parsed?.mobileHash) return;
    const digits = normalizeAadhaarDigits(currentAadhaarNumber);
    const lastDigitStr = digits.length === 12 ? digits[11] : parsed.last4Digits?.[3] || '1';
    const ok = await verifyUidaiMobileHash({
      mobileNumber: currentMobile,
      shareCode,
      expectedHash: parsed.mobileHash,
      aadhaarLastDigit: Number(lastDigitStr) || 1,
    });
    setMobileCheckResult(ok ? 'matched' : 'mismatch');
  };

  const enteredDigits = normalizeAadhaarDigits(currentAadhaarNumber);
  const last4Matches =
    parsed?.last4Digits && enteredDigits.length >= 4
      ? enteredDigits.slice(-4) === parsed.last4Digits
      : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          stopCamera();
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="aadhaar-offline-verify-title"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="aadhaar-offline-verify-title"
                className="font-display font-extrabold text-base text-slate-900 dark:text-white leading-tight truncate"
              >
                UIDAI Offline Aadhaar Verification
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                Zero API key required · Scan official Aadhaar QR or import Offline e-KYC XML
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close Aadhaar verification"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs (hidden once parsed so user focuses on review) */}
        {!parsed && (
          <div className="px-5 pt-3.5 pb-1 shrink-0">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setTab('qr_scan');
                  setParseError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition ${
                  tab === 'qr_scan'
                    ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Scan Aadhaar QR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setTab('xml_upload');
                  setParseError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition ${
                  tab === 'xml_upload'
                    ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>Offline e-KYC XML</span>
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {parseError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {!parsed ? (
            tab === 'qr_scan' ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Scan the official <strong>UIDAI Secure QR</strong> or legacy QR printed on the
                  back of the Aadhaar card (or inside the <strong>mAadhaar</strong> app) to decode
                  verified name, address, DOB, and last 4 digits offline.
                </p>

                {cameraActive ? (
                  <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full max-h-[300px] object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-52 h-52 rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
                    </div>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="absolute bottom-3 right-3 px-3 py-1.5 rounded-xl bg-slate-900/85 text-white text-xs font-bold hover:bg-slate-900"
                    >
                      Stop Camera
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 p-6 text-center space-y-3">
                    <QrCode className="w-10 h-10 text-[#0052CC] dark:text-sky-400 mx-auto" />
                    <div className="space-y-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        Ready to Scan Aadhaar QR Code
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                        Works completely offline in your browser — no UIDAI API key or paid KYC gateway needed.
                      </p>
                    </div>

                    {cameraError && (
                      <p className="text-xs text-amber-700 dark:text-amber-400 max-w-sm mx-auto">
                        {cameraError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void startQrScanner()}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0052CC] hover:bg-[#0041A3] text-white text-xs font-extrabold transition"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Open Live QR Camera</span>
                      </button>
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                        <Upload className="w-4 h-4" />
                        <span>Upload QR Photo</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleQrImageUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs text-slate-700 dark:text-slate-200">
                  <div className="font-bold text-slate-900 dark:text-white">
                    How to get the free OTP-verified Offline e-KYC XML:
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    <li>
                      Employee logs into <span className="font-mono font-bold">myaadhaar.uidai.gov.in</span> using their Aadhaar-registered mobile OTP.
                    </li>
                    <li>
                      Selects <strong>Offline e-KYC</strong>, sets a 4-digit Share Code, downloads &amp; extracts the <span className="font-mono font-bold">.xml</span> file.
                    </li>
                    <li>
                      Upload that signed <span className="font-mono font-bold">.xml</span> file below to verify name, address, photo, and registered mobile hash.
                    </li>
                  </ol>
                </div>

                <label className="cursor-pointer block rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/40 hover:bg-slate-50 dark:hover:bg-slate-800/60 p-7 text-center space-y-2.5 transition">
                  <FileCode2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Choose UIDAI Offline e-KYC XML File
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Select <span className="font-mono">.xml</span> file downloaded from myAadhaar
                  </div>
                  <input
                    type="file"
                    accept=".xml,text/xml,application/xml"
                    onChange={(e) => void handleXmlFileUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>
            )
          ) : (
            /* Parsed Verified Result Review */
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 truncate">
                      Decoded {parsed.formatLabel}
                    </div>
                    <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 truncate">
                      {parsed.hasDigitalSignature
                        ? 'UIDAI digital signature block present'
                        : 'UIDAI QR demographic record decoded'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setParsed(null);
                    setMobileCheckResult('idle');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:underline shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Scan Again</span>
                </button>
              </div>

              {/* Extracted Details Card */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="p-3.5 flex items-center gap-3">
                  {parsed.photoDataUrl && (
                    <img
                      src={parsed.photoDataUrl}
                      alt="UIDAI e-KYC portrait"
                      className="w-14 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-display font-extrabold text-sm text-slate-900 dark:text-white truncate">
                      {parsed.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {parsed.aadhaarNumber
                        ? `UID: ${parsed.aadhaarNumber.replace(/(\d{4})(?=\d)/g, '$1 ')}`
                        : parsed.last4Digits
                        ? `Aadhaar Ending: XXXX XXXX ${parsed.last4Digits}`
                        : 'Offline Verified Record'}
                      {parsed.dob ? ` · DOB: ${parsed.dob}` : ''}
                      {parsed.gender ? ` · ${parsed.gender}` : ''}
                    </div>
                    {last4Matches !== null && (
                      <div
                        className={`text-[11px] font-bold ${
                          last4Matches
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {last4Matches
                          ? 'Last 4 digits match the Aadhaar number entered in this form.'
                          : `Note: Entered Aadhaar ends in ${enteredDigits.slice(-4)}, while QR/XML ends in ${parsed.last4Digits}.`}
                      </div>
                    )}
                  </div>
                </div>

                {parsed.address && (
                  <div className="p-3.5">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                      Verified Address
                    </div>
                    <div className="text-slate-800 dark:text-slate-200 leading-relaxed">
                      {parsed.address}
                    </div>
                  </div>
                )}

                {/* Optional Registered Mobile Hash Check (for Offline XML) */}
                {parsed.mobileHash && currentMobile.trim() && (
                  <div className="p-3.5 space-y-2 bg-slate-50/60 dark:bg-slate-950/30">
                    <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Optional: Confirm Mobile ({currentMobile}) against UIDAI Hash
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        maxLength={4}
                        value={shareCode}
                        onChange={(e) => {
                          setShareCode(e.target.value.slice(0, 4));
                          setMobileCheckResult('idle');
                        }}
                        placeholder="4-digit Share Code"
                        className="w-36 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs font-bold text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={shareCode.length < 4}
                        onClick={() => void handleVerifyMobileHash()}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold disabled:opacity-40"
                      >
                        Verify Mobile
                      </button>
                      {mobileCheckResult === 'matched' && (
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          Mobile Matched
                        </span>
                      )}
                      {mobileCheckResult === 'mismatch' && (
                        <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                          Hash Mismatch
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Auto-Fill Selection */}
              <div className="space-y-2 text-xs">
                <div className="font-bold text-slate-700 dark:text-slate-200">
                  Apply verified details to Employee Form:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={applyName}
                      onChange={(e) => setApplyName(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                    />
                    <span>Fill Full Name ({parsed.fullName})</span>
                  </label>
                  {parsed.address && (
                    <label className="flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={applyAddress}
                        onChange={(e) => setApplyAddress(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                      />
                      <span>Fill Residential Address</span>
                    </label>
                  )}
                  {parsed.aadhaarNumber && (
                    <label className="flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={applyAadhaarNumber}
                        onChange={(e) => setApplyAadhaarNumber(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                      />
                      <span>Fill 12-Digit Aadhaar Number</span>
                    </label>
                  )}
                  {parsed.photoDataUrl && (
                    <label className="flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={applyPhoto}
                        onChange={(e) => setApplyPhoto(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                      />
                      <span>Use UIDAI Photo as Avatar</span>
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          {parsed && (
            <button
              type="button"
              onClick={() =>
                onApplyVerified({
                  data: parsed,
                  applyName,
                  applyAddress,
                  applyAadhaarNumber,
                  applyPhoto,
                })
              }
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition"
            >
              <Check className="w-4 h-4" />
              <span>Mark Aadhaar Verified</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
