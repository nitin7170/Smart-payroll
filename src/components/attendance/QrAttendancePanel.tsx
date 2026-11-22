import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  QrCode,
  RefreshCw,
  ScanLine,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AttendanceRecord, BusinessSettings, Employee } from '../../types/models';
import {
  formatDateDDMMYYYY,
  generateDailyQrToken,
  verifyDailyQrToken,
} from '../../utils/calculations';

interface QrAttendancePanelProps {
  canManage: boolean;
  activeEmployees: Employee[];
  selectedEmpId: string;
  onSelectEmpId: (id: string) => void;
  activeEmployee?: Employee;
  settings: BusinessSettings;
  todayISO: string;
  todayEmpRecord?: AttendanceRecord;
  onQrVerifiedPunch: (action: 'checkin' | 'checkout', tokenUsed: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const mon = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

export const QrAttendancePanel: React.FC<QrAttendancePanelProps> = ({
  canManage,
  activeEmployees,
  selectedEmpId,
  onSelectEmpId,
  activeEmployee,
  settings,
  todayISO,
  todayEmpRecord,
  onQrVerifiedPunch,
  onNotify,
}) => {
  const workplaceOptions = settings.workplaceLocations;
  const [selectedWorkplaceId, setSelectedWorkplaceId] = useState<string>(
    () => workplaceOptions[0]?.id || 'default'
  );

  useEffect(() => {
    if (
      workplaceOptions.length > 0 &&
      !workplaceOptions.some((w) => w.id === selectedWorkplaceId)
    ) {
      setSelectedWorkplaceId(workplaceOptions[0].id);
    }
  }, [workplaceOptions, selectedWorkplaceId]);

  const selectedWorkplaceName = useMemo(() => {
    const found = workplaceOptions.find((w) => w.id === selectedWorkplaceId);
    return found?.name || settings.businessName || 'Main Workplace';
  }, [workplaceOptions, selectedWorkplaceId, settings.businessName]);

  const dailyQrToken = useMemo(
    () => generateDailyQrToken(todayISO, settings.qrRotationSecret, settings.businessName),
    [todayISO, settings.qrRotationSecret, settings.businessName]
  );

  const [qrDataUrl, setQrDataUrl] = useState('');
  const [manualQrInput, setManualQrInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [qrFeedback, setQrFeedback] = useState<{ text: string; tone: 'ok' | 'err' | 'info' } | null>(
    null
  );
  const [copiedToken, setCopiedToken] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);

  useEffect(() => {
    void QRCode.toDataURL(dailyQrToken, {
      width: 320,
      margin: 2,
      color: { dark: '#0B192C', light: '#FFFFFF' },
    }).then(setQrDataUrl);
  }, [dailyQrToken]);

  const stopCamera = () => {
    if (scanRafRef.current) cancelAnimationFrame(scanRafRef.current);
    scanRafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const buildPosterDataUrl = async (): Promise<string> => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 980;
    const ctx = canvas.getContext('2d');
    if (!ctx) return qrDataUrl;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const grad = ctx.createLinearGradient(0, 0, canvas.width, 190);
    grad.addColorStop(0, '#1A85FF');
    grad.addColorStop(1, '#005AD6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, 190);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(settings.businessName || 'Jain Gases Agency', 360, 78);

    ctx.fillStyle = '#DBEAFE';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(`Workplace: ${selectedWorkplaceName}`, 360, 124);

    ctx.fillStyle = '#E0F2FE';
    ctx.font = '500 18px sans-serif';
    ctx.fillText('Secure Daily Rotating Attendance QR', 360, 160);

    ctx.fillStyle = '#EEF6FF';
    ctx.fillRect(160, 220, 400, 48);
    ctx.fillStyle = '#0F1F3D';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(`Valid for Today Only: ${formatReadableDate(todayISO)}`, 360, 252);

    if (qrDataUrl) {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = qrDataUrl;
      });
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.strokeRect(150, 296, 420, 420);
      ctx.drawImage(img, 170, 316, 380, 380);
    }

    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(80, 752, 560, 58);
    ctx.fillStyle = '#0F1F3D';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(dailyQrToken, 360, 789);

    ctx.fillStyle = '#475569';
    ctx.font = '600 18px sans-serif';
    ctx.fillText('Auto Rotates At 12:00 AM (Daily)', 360, 862);
    ctx.fillStyle = '#64748B';
    ctx.font = '500 16px sans-serif';
    ctx.fillText('Scan via Attendance → QR Attendance to mark Check-In / Check-Out', 360, 898);

    return canvas.toDataURL('image/png');
  };

  const handleDownloadPoster = async () => {
    try {
      const posterUrl = await buildPosterDataUrl();
      const a = document.createElement('a');
      a.href = posterUrl;
      a.download = `${selectedWorkplaceName.replace(/[^a-zA-Z0-9]+/g, '_')}_QR_${todayISO}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onNotify('Workplace QR poster downloaded.', 'success');
    } catch {
      onNotify('Unable to generate QR poster PNG.', 'error');
    }
  };

  const handleSharePoster = async () => {
    try {
      const posterUrl = await buildPosterDataUrl();
      if (typeof navigator !== 'undefined' && navigator.share) {
        try {
          const res = await fetch(posterUrl);
          const blob = await res.blob();
          const file = new File([blob], `Workplace_QR_${todayISO}.png`, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `${settings.businessName} — ${selectedWorkplaceName} QR`,
              text: `Attendance QR for ${formatDateDDMMYYYY(todayISO)} (${selectedWorkplaceName}) · Token: ${dailyQrToken}`,
              files: [file],
            });
            return;
          }
        } catch {
          // Fallback to text share
        }
        await navigator.share({
          title: `${settings.businessName} — ${selectedWorkplaceName} QR`,
          text: `Attendance QR Token for ${formatDateDDMMYYYY(todayISO)}: ${dailyQrToken}`,
        });
        return;
      }

      await navigator.clipboard.writeText(dailyQrToken);
      onNotify('QR token copied to clipboard for sharing.', 'info');
    } catch {
      try {
        await navigator.clipboard.writeText(dailyQrToken);
        onNotify('QR token copied to clipboard.', 'info');
      } catch {
        onNotify('Share cancelled or unavailable on this browser.', 'info');
      }
    }
  };

  const handleCopyToken = async () => {
    try {
      await navigator.clipboard.writeText(dailyQrToken);
      setCopiedToken(true);
      onNotify('Active daily QR token copied.', 'success');
      window.setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      onNotify('Could not copy token to clipboard.', 'error');
    }
  };

  const handleTokenSubmission = async (rawToken: string) => {
    const cleaned = rawToken.trim();
    if (!cleaned) {
      setQrFeedback({ text: 'Please enter or scan a valid QR token.', tone: 'err' });
      return;
    }

    const check = verifyDailyQrToken(
      cleaned,
      todayISO,
      settings.qrRotationSecret,
      settings.businessName
    );
    if (!check.valid) {
      setQrFeedback({ text: check.reason, tone: 'err' });
      onNotify(check.reason, 'error');
      return;
    }

    if (todayEmpRecord?.checkInTime && todayEmpRecord?.checkOutTime) {
      const msg = `Duplicate scan blocked: ${activeEmployee?.fullName || 'Employee'} already completed Check-In (${todayEmpRecord.checkInTime}) and Check-Out (${todayEmpRecord.checkOutTime}) today.`;
      setQrFeedback({ text: msg, tone: 'err' });
      onNotify(msg, 'error');
      stopCamera();
      return;
    }

    const action: 'checkin' | 'checkout' =
      todayEmpRecord?.checkInTime && !todayEmpRecord?.checkOutTime ? 'checkout' : 'checkin';

    await onQrVerifiedPunch(action, cleaned);
    setQrFeedback({
      text: `${check.reason} Recorded ${action === 'checkin' ? 'Check-In' : 'Check-Out'} for ${
        activeEmployee?.fullName || 'employee'
      }.`,
      tone: 'ok',
    });
    setManualQrInput('');
    stopCamera();
  };

  const startCameraScanner = async () => {
    setQrFeedback(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setQrFeedback({
        text: 'Camera access requires a secure browser context (HTTPS). Use manual token entry below.',
        tone: 'err',
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
          const tick = () => {
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (!video || !canvas || !streamRef.current) return;
            if (video.readyState === video.HAVE_ENOUGH_DATA) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height);
                if (decoded?.data) {
                  void handleTokenSubmission(decoded.data);
                  return;
                }
              }
            }
            scanRafRef.current = requestAnimationFrame(tick);
          };
          scanRafRef.current = requestAnimationFrame(tick);
        }
      }, 150);
    } catch (err) {
      setQrFeedback({
        text: `Camera unavailable (${err instanceof Error ? err.message : 'permission denied'}). Enter or paste the QR token below.`,
        tone: 'err',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Screen Header matching reference */}
      <div className="flex items-center gap-3 px-0.5">
        <div className="w-11 h-11 rounded-2xl bg-[#E6F2FF] dark:bg-blue-950/70 text-[#1A85FF] dark:text-blue-400 flex items-center justify-center shrink-0">
          <QrCode className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight">
            QR Attendance
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Secure, daily rotating QR for workplace attendance
          </p>
        </div>
      </div>

      {/* Workplace Selector Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-3.5 py-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] flex items-center gap-2.5">
        <Building2 className="w-4 h-4 text-[#1A85FF] shrink-0" />
        <span className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">
          Workplace
        </span>
        <div className="relative flex-1 min-w-0 flex items-center">
          <select
            value={selectedWorkplaceId}
            onChange={(e) => setSelectedWorkplaceId(e.target.value)}
            aria-label="Select Workplace"
            className="w-full appearance-none pl-2 pr-7 py-1 text-xs sm:text-sm font-extrabold text-[#0F1F3D] dark:text-white bg-transparent focus:outline-none truncate"
          >
            {workplaceOptions.length === 0 ? (
              <option value="default">{settings.businessName || 'Main Workplace'}</option>
            ) : (
              workplaceOptions.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))
            )}
          </select>
          <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-1" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Active Rotating QR Display Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
          {/* Active QR Green Pill */}
          <div className="flex justify-center">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#E7F8EC] dark:bg-emerald-950/70 text-[#117A37] dark:text-emerald-300 text-xs font-bold">
              <RefreshCw className="w-3.5 h-3.5" />
              Active QR (Rotating Daily)
            </span>
          </div>

          {/* Crisp QR Image */}
          <div className="flex flex-col items-center">
            <div className="p-2 rounded-2xl bg-white">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Daily Rotating Workplace QR Code"
                  className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                  Generating QR...
                </div>
              )}
            </div>

            {/* Inline Token + Copy Icon */}
            <div className="mt-2.5 flex items-center justify-center gap-2 max-w-full">
              <span className="font-mono text-xs font-bold text-[#0F1F3D] dark:text-slate-100 truncate">
                {dailyQrToken}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                title="Copy QR token"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#1A85FF] hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                {copiedToken ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* 2-Column Metadata Strip (Valid for Today Only | Auto Rotates At) */}
          <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#F4F8FF] dark:bg-slate-800/70">
              <Calendar className="w-4 h-4 text-[#1A85FF] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 leading-tight">
                  Valid for Today Only
                </div>
                <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                  {formatReadableDate(todayISO)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#F4F8FF] dark:bg-slate-800/70">
              <Clock className="w-4 h-4 text-[#1A85FF] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 leading-tight">
                  Auto Rotates At
                </div>
                <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                  12:00 AM (Daily)
                </div>
              </div>
            </div>
          </div>

          {/* Download QR Poster & Share QR Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleDownloadPoster()}
              className="min-h-[44px] px-3 py-2.5 rounded-full border border-[#DCE6F5] dark:border-slate-700 bg-[#F7FAFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors"
            >
              <Download className="w-4 h-4 text-[#1A85FF] shrink-0" />
              <span>Download QR Poster</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSharePoster()}
              className="min-h-[44px] px-3 py-2.5 rounded-full border border-[#DCE6F5] dark:border-slate-700 bg-[#F7FAFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors"
            >
              <Share2 className="w-4 h-4 text-[#1A85FF] shrink-0" />
              <span>Share QR</span>
            </button>
          </div>
        </div>

        {/* Scan Workplace QR to Mark Attendance Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E7F8EC] dark:bg-emerald-950/70 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <h3 className="font-display font-extrabold text-[15px] sm:text-base text-[#0F1F3D] dark:text-white leading-snug">
              Scan Workplace QR to Mark Attendance
            </h3>
          </div>

          {/* Employee Selector with Avatar */}
          {canManage && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                Employee
              </label>
              <div className="relative flex items-center">
                <div className="pointer-events-none absolute left-2.5 flex items-center">
                  {activeEmployee?.photoUrl ? (
                    <img
                      src={activeEmployee.photoUrl}
                      alt={activeEmployee.fullName}
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1A85FF] to-[#0062E6] text-white text-[10px] font-extrabold flex items-center justify-center">
                      {activeEmployee ? getInitials(activeEmployee.fullName) : 'ST'}
                    </div>
                  )}
                </div>
                <select
                  value={selectedEmpId}
                  onChange={(e) => onSelectEmpId(e.target.value)}
                  className="w-full appearance-none pl-11 pr-9 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50/70 dark:bg-slate-800 focus:outline-none focus:border-blue-400 truncate"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.fullName} ({emp.designation || emp.department})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3" />
              </div>
            </div>
          )}

          {/* Live Status Chip */}
          {todayEmpRecord?.checkInTime && (
            <div className="px-3.5 py-2 rounded-2xl bg-[#F4F8FF] dark:bg-slate-800/70 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-600 dark:text-slate-300 font-semibold">Today&apos;s Status</span>
              {todayEmpRecord.checkOutTime ? (
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Completed ({todayEmpRecord.checkInTime} – {todayEmpRecord.checkOutTime})
                </span>
              ) : (
                <span className="font-bold text-[#1A85FF]">
                  Checked In {todayEmpRecord.checkInTime} · Ready for Check-Out
                </span>
              )}
            </div>
          )}

          {/* Open Camera QR Scanner & Verify Active QR Buttons */}
          <div className="space-y-2.5">
            {!cameraActive ? (
              <button
                type="button"
                onClick={() => void startCameraScanner()}
                className="w-full min-h-[48px] px-4 py-3 rounded-full bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_14px_rgba(20,150,66,0.28)] hover:opacity-95 active:scale-[0.98] transition-all"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>Open Camera QR Scanner</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="w-full min-h-[48px] px-4 py-3 rounded-full bg-rose-600 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-rose-700 active:scale-[0.98] transition-all"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>Stop Camera Scanner</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleTokenSubmission(dailyQrToken)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F1F3D] dark:text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <RefreshCw className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span>Verify Today&apos;s Active QR</span>
            </button>
          </div>

          {/* Live Camera Viewfinder */}
          {cameraActive && (
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-700">
              <video ref={videoRef} className="w-full h-56 object-cover" playsInline muted />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-40 h-40 rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
              </div>
              <div className="absolute bottom-2 inset-x-0 text-center text-[11px] font-semibold text-white">
                Point camera at today&apos;s workplace QR poster
              </div>
              <canvas ref={canvasRef} className="hidden" />
            </div>
          )}

          {/* Manual Token Entry */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleTokenSubmission(manualQrInput);
            }}
            className="pt-1 space-y-1.5"
          >
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Or Enter / Paste Scanned QR Token
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualQrInput}
                onChange={(e) => setManualQrInput(e.target.value)}
                placeholder="JAIN-ATT-YYYY-MM-DD-XXXXXXXX"
                className="flex-1 min-w-0 px-3 py-2.5 min-h-[44px] text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50/70 dark:bg-slate-800 text-[#0F1F3D] dark:text-white focus:outline-none focus:border-blue-400"
              />
              <button
                type="submit"
                className="px-5 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-[0_4px_10px_rgba(0,98,230,0.25)] hover:opacity-95 shrink-0"
              >
                Submit
              </button>
            </div>
          </form>

          {/* Verification Feedback */}
          {qrFeedback && (
            <div
              className={`p-3 rounded-2xl border text-xs flex items-start gap-2 ${
                qrFeedback.tone === 'ok'
                  ? 'bg-[#E7F8EC] dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                  : qrFeedback.tone === 'err'
                  ? 'bg-[#FFF1F2] dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{qrFeedback.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
