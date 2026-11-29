import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  ExternalLink,
  Eye,
  Loader2,
  MapPin,
  Navigation,
  Radar,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  User,
  Warehouse,
  X,
} from 'lucide-react';
import type { AttendanceRecord, BusinessSettings, Employee } from '../../types/models';
import {
  calculateDistanceMeters,
  evaluateWorkplaceGeofence,
  formatDateDDMMYYYY,
} from '../../utils/calculations';

export interface GpsVerificationSnapshot {
  lat: number;
  lng: number;
  distanceMeters: number;
  withinRadius: boolean;
  nearestSiteName: string;
  nearestRadiusMeters: number;
  reason: string;
  checkedAt: string;
}

export interface BlockedGpsAttempt {
  id: string;
  employeeName: string;
  employeeCode: string;
  action: 'checkin' | 'checkout';
  lat: number;
  lng: number;
  distanceMeters: number;
  reason: string;
  timestamp: string;
}

interface GpsAttendancePanelProps {
  canManage: boolean;
  activeEmployees: Employee[];
  selectedEmpId: string;
  onSelectEmpId: (id: string) => void;
  activeEmployee?: Employee;
  settings: BusinessSettings;
  todayEmpRecord?: AttendanceRecord;
  attendance: AttendanceRecord[];
  flaggedGpsRecords: AttendanceRecord[];
  blockedAttempts: BlockedGpsAttempt[];
  gpsLoading: boolean;
  gpsSnapshot: GpsVerificationSnapshot | null;
  gpsErrorMsg: string;
  onVerifyLocation: () => void;
  onGpsPunch: (action: 'checkin' | 'checkout', selfieUrl?: string) => void;
  onOpenLocationSettings?: () => void;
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

function formatTime12Hr(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return '—';
  const [rawH, rawM] = hhmm.split(':').map(Number);
  if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
  const period = rawH >= 12 ? 'PM' : 'AM';
  const h12 = rawH % 12 === 0 ? 12 : rawH % 12;
  return `${String(h12).padStart(2, '0')}:${String(rawM).padStart(2, '0')} ${period}`;
}

export const GpsAttendancePanel: React.FC<GpsAttendancePanelProps> = ({
  canManage,
  activeEmployees,
  selectedEmpId,
  onSelectEmpId,
  activeEmployee,
  settings,
  todayEmpRecord,
  attendance,
  flaggedGpsRecords,
  blockedAttempts,
  gpsLoading,
  gpsSnapshot,
  gpsErrorMsg,
  onVerifyLocation,
  onGpsPunch,
  onOpenLocationSettings,
}) => {
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [capturedSelfie, setCapturedSelfie] = useState<string>('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [proofRecord, setProofRecord] = useState<AttendanceRecord | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoCheckedRef = useRef(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const renderWatermarkedSelfie = (
    source: HTMLVideoElement | HTMLImageElement,
    srcW: number,
    srcH: number
  ): string => {
    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(srcW || 1, srcH || 1));
    const w = Math.max(120, Math.round(srcW * scale));
    const h = Math.max(120, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(source, 0, 0, w, h);

    // Stamp verification footer watermark
    const stampTime = new Date().toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const stampDate = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const coordStr = gpsSnapshot
      ? `${gpsSnapshot.lat.toFixed(4)}, ${gpsSnapshot.lng.toFixed(4)} (${gpsSnapshot.distanceMeters}m)`
      : 'GPS Verified';

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, h - 30, w, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(`${stampDate} · ${stampTime}`, 8, h - 17);
    ctx.fillStyle = '#86efac';
    ctx.font = '9px monospace';
    ctx.fillText(coordStr.slice(0, 38), 8, h - 6);

    return canvas.toDataURL('image/jpeg', 0.68).slice(0, 120000);
  };

  const startLiveCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError('Camera unavailable in this view — choose or capture a photo instead.');
      fileInputRef.current?.click();
    }
  };

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const dataUrl = renderWatermarkedSelfie(video, video.videoWidth, video.videoHeight);
    if (dataUrl) {
      setCapturedSelfie(dataUrl);
    }
    stopCamera();
  };

  const handleSelfieFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const dataUrl = renderWatermarkedSelfie(img, img.width, img.height);
        if (dataUrl) setCapturedSelfie(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const triggerGpsPunchWithSelfie = (action: 'checkin' | 'checkout') => {
    const photo = capturedSelfie || undefined;
    onGpsPunch(action, photo);
    if (photo) setCapturedSelfie('');
  };

  useEffect(() => {
    if (autoCheckedRef.current || gpsSnapshot || gpsLoading) return;
    autoCheckedRef.current = true;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((perm) => {
          if (perm.state === 'granted') {
            onVerifyLocation();
          }
        })
        .catch(() => {
          // Ignore permissions API errors on older browsers
        });
    }
  }, [gpsSnapshot, gpsLoading, onVerifyLocation]);

  const totalAlertsCount = blockedAttempts.length + flaggedGpsRecords.length;

  const gpsHistory = useMemo(() => {
    const list = attendance
      .filter((a) => a.method === 'gps' || a.checkInLat !== 0 || a.checkOutLat !== 0)
      .sort((a, b) => b.date.localeCompare(a.date) || b.clientUpdatedAt - a.clientUpdatedAt);
    return showAllHistory ? list.slice(0, 30) : list.slice(0, 5);
  }, [attendance, showAllHistory]);

  const resolveSiteLabel = (rec: AttendanceRecord): string => {
    const lat = rec.checkInLat || rec.checkOutLat;
    const lng = rec.checkInLng || rec.checkOutLng;
    if (lat && lng && settings.workplaceLocations.length > 0) {
      const geo = evaluateWorkplaceGeofence(
        lat,
        lng,
        settings.workplaceLocations,
        settings.defaultRadiusMeters
      );
      if (geo.nearestLocation?.name) return geo.nearestLocation.name;
    }
    return settings.workplaceLocations[0]?.name || settings.businessName || 'Workplace';
  };

  // Distance ratio for visual geofence meter bar
  const distanceRatioPct = useMemo(() => {
    if (!gpsSnapshot || gpsSnapshot.nearestRadiusMeters <= 0) return 0;
    return Math.min(
      100,
      Math.round((gpsSnapshot.distanceMeters / gpsSnapshot.nearestRadiusMeters) * 100)
    );
  }, [gpsSnapshot]);

  return (
    <div className="space-y-4">
      {/* Screen Header */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-full bg-[#E6F2FF] dark:bg-blue-950/70 text-[#1A85FF] dark:text-blue-400 flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight">
              GPS Attendance
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Geofenced check-in and check-out with location verification
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onVerifyLocation}
          disabled={gpsLoading}
          title="Verify live GPS coordinates"
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-full bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-[11px] font-bold text-[#1A85FF] shadow-2xs hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0"
        >
          {gpsLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Crosshair className="w-3.5 h-3.5" />
          )}
          <span>Verify GPS</span>
        </button>
      </div>

      {/* Card-Based Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* LEFT COLUMN: Card 1 (Workplace Verification) + Card 2 (Distance Tracking & Workplaces) */}
        <div className="space-y-4">
          {/* CARD 1: WORKPLACE VERIFICATION & GPS PUNCH */}
          <section className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                <h3 className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white">
                  Workplace Verification
                </h3>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                  gpsErrorMsg || (gpsSnapshot && !gpsSnapshot.withinRadius)
                    ? 'bg-[#FFE4EA] text-[#C81E3D] dark:bg-rose-950/70 dark:text-rose-300'
                    : gpsSnapshot?.withinRadius
                    ? 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-[#EEF6FF] text-[#1A85FF] dark:bg-blue-950/70 dark:text-blue-300'
                }`}
              >
                {gpsLoading
                  ? 'Checking...'
                  : gpsErrorMsg
                  ? 'Unavailable'
                  : gpsSnapshot?.withinRadius
                  ? 'In Range'
                  : gpsSnapshot
                  ? 'Blocked · Out of Range'
                  : 'Ready to Verify'}
              </span>
            </div>

            {/* Interactive Live Range Status Banner */}
            <button
              type="button"
              onClick={onVerifyLocation}
              disabled={gpsLoading}
              className={`w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
                gpsLoading
                  ? 'bg-[#EEF6FF] dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/60'
                  : gpsErrorMsg
                  ? 'bg-[#FFF1F2] dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60'
                  : gpsSnapshot?.withinRadius
                  ? 'bg-[#E7F8EC] dark:bg-emerald-950/45 border-[#BFECCB] dark:border-emerald-800/60'
                  : gpsSnapshot && !gpsSnapshot.withinRadius
                  ? 'bg-[#FFF1F2] dark:bg-rose-950/45 border-rose-200 dark:border-rose-800/60'
                  : 'bg-[#EEF6FF] dark:bg-blue-950/40 border-blue-200/80 dark:border-blue-800/60'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    gpsLoading
                      ? 'bg-[#1A85FF] text-white'
                      : gpsErrorMsg || (gpsSnapshot && !gpsSnapshot.withinRadius)
                      ? 'bg-rose-600 text-white'
                      : gpsSnapshot?.withinRadius
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#1A85FF] text-white'
                  }`}
                >
                  {gpsLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : gpsErrorMsg || (gpsSnapshot && !gpsSnapshot.withinRadius) ? (
                    <ShieldAlert className="w-4 h-4" />
                  ) : gpsSnapshot?.withinRadius ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Navigation className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div
                    className={`text-xs sm:text-[13px] font-extrabold leading-tight ${
                      gpsErrorMsg || (gpsSnapshot && !gpsSnapshot.withinRadius)
                        ? 'text-rose-800 dark:text-rose-200'
                        : gpsSnapshot?.withinRadius
                        ? 'text-emerald-900 dark:text-emerald-200'
                        : 'text-[#0F1F3D] dark:text-white'
                    }`}
                  >
                    {gpsLoading
                      ? 'Verifying live GPS location...'
                      : gpsErrorMsg
                      ? 'GPS verification unavailable'
                      : gpsSnapshot?.withinRadius
                      ? 'You are within allowed range'
                      : gpsSnapshot
                      ? 'Outside approved workplace radius'
                      : 'Tap to verify current GPS location'}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 truncate ${
                      gpsErrorMsg || (gpsSnapshot && !gpsSnapshot.withinRadius)
                        ? 'text-rose-700 dark:text-rose-300'
                        : gpsSnapshot?.withinRadius
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {gpsLoading
                      ? 'Measuring Haversine distance to approved sites'
                      : gpsErrorMsg
                      ? gpsErrorMsg
                      : gpsSnapshot
                      ? `${gpsSnapshot.nearestSiteName} (${gpsSnapshot.distanceMeters} metres)`
                      : settings.workplaceLocations.length > 0
                      ? `${settings.workplaceLocations.length} approved workplace geofence(s) active`
                      : 'No workplace geofences configured yet'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Employee Selector with Avatar */}
            {canManage && (
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  <User className="w-3.5 h-3.5 text-[#1A85FF]" />
                  <span>Employee</span>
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
                    className="w-full appearance-none pl-11 pr-9 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white border border-[#DCE6F5] dark:border-slate-700 rounded-2xl bg-[#F8FBFF] dark:bg-slate-800 focus:outline-none focus:border-blue-400 truncate"
                  >
                    {activeEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employeeCode} — {emp.fullName}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3" />
                </div>
              </div>
            )}

            {/* Selfie Verification Capture (Timestamped + Geo-stamped) */}
            <div className="rounded-2xl bg-[#F8FBFF] dark:bg-slate-800/60 border border-[#DCE6F5] dark:border-slate-700/80 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Camera className="w-4 h-4 text-[#1A85FF] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                      Selfie Verification
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      Attach a timestamped photo proof to prevent proxy check-in
                    </div>
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handleSelfieFileUpload}
                  className="hidden"
                />
                {!cameraOpen && !capturedSelfie && (
                  <button
                    type="button"
                    onClick={() => void startLiveCamera()}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF5FF] dark:bg-blue-950/60 border border-[#CBE2FF] dark:border-blue-800 text-[#1A85FF] dark:text-blue-300 text-[11px] font-bold hover:bg-blue-100/70 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Take Selfie</span>
                  </button>
                )}
              </div>

              {cameraError && (
                <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                  {cameraError}
                </p>
              )}

              {cameraOpen && (
                <div className="space-y-2">
                  <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-video max-h-48 flex items-center justify-center">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={captureFromVideo}
                      className="py-2 rounded-xl bg-[#1A85FF] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Capture Photo</span>
                    </button>
                  </div>
                </div>
              )}

              {capturedSelfie && !cameraOpen && (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={capturedSelfie}
                      alt="Check-in selfie preview"
                      className="w-14 h-14 rounded-xl object-cover border border-emerald-300 dark:border-emerald-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#117A37] dark:text-emerald-400">
                        Selfie Ready
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Will attach automatically to your next punch
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void startLiveCamera()}
                      className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#1A85FF]"
                      title="Retake selfie"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCapturedSelfie('')}
                      className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400"
                      title="Remove selfie"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Rounded Pill GPS Check In & GPS Check Out Actions */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-0.5">
              <button
                type="button"
                disabled={gpsLoading || Boolean(todayEmpRecord?.checkInTime)}
                onClick={() => triggerGpsPunchWithSelfie('checkin')}
                className="min-h-[48px] px-4 py-3 rounded-full bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_14px_rgba(20,150,66,0.28)] hover:opacity-95 active:scale-[0.98] disabled:opacity-45 transition-all"
              >
                {gpsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <MapPin className="w-4 h-4 shrink-0" />
                )}
                <span>{gpsLoading ? 'Verifying...' : 'GPS Check In'}</span>
              </button>
              <button
                type="button"
                disabled={
                  gpsLoading ||
                  !todayEmpRecord?.checkInTime ||
                  Boolean(todayEmpRecord?.checkOutTime)
                }
                onClick={() => triggerGpsPunchWithSelfie('checkout')}
                className="min-h-[48px] px-4 py-3 rounded-full bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_14px_rgba(0,98,230,0.28)] hover:opacity-95 active:scale-[0.98] disabled:opacity-45 transition-all"
              >
                {gpsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <MapPin className="w-4 h-4 shrink-0" />
                )}
                <span>{gpsLoading ? 'Verifying...' : 'GPS Check Out'}</span>
              </button>
            </div>
          </section>

          {/* CARD 2: DISTANCE TRACKING & APPROVED WORKPLACES */}
          <section className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radar className="w-4 h-4 text-[#1A85FF] shrink-0" />
                <h3 className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white">
                  Distance Tracking
                </h3>
              </div>
              {canManage && onOpenLocationSettings && (
                <button
                  type="button"
                  onClick={onOpenLocationSettings}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1A85FF] hover:underline"
                >
                  <Settings className="w-3 h-3" />
                  Manage Sites
                </button>
              )}
            </div>

            {/* 2-Column Telemetry Mini-Cards (Current Location & Distance) */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl bg-[#F3F8FF] dark:bg-slate-800/75 border border-[#DCEBFE] dark:border-slate-700 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 text-[#1A85FF] flex items-center justify-center shrink-0 shadow-2xs">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Current Location
                  </div>
                  <div className="font-mono text-[11px] sm:text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate tabular-nums">
                    {gpsSnapshot
                      ? `${gpsSnapshot.lat.toFixed(4)}, ${gpsSnapshot.lng.toFixed(4)}`
                      : 'Not verified'}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#F3F8FF] dark:bg-slate-800/75 border border-[#DCEBFE] dark:border-slate-700 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 text-[#1A85FF] flex items-center justify-center shrink-0 shadow-2xs">
                  <Navigation className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Distance
                  </div>
                  <div className="font-display text-xs sm:text-sm font-extrabold text-[#0F1F3D] dark:text-white truncate tabular-nums">
                    {gpsSnapshot ? `${gpsSnapshot.distanceMeters} metres` : '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Live Geofence Proximity Bar */}
            {gpsSnapshot && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Proximity to {gpsSnapshot.nearestSiteName}
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      gpsSnapshot.withinRadius
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {gpsSnapshot.distanceMeters}m / {gpsSnapshot.nearestRadiusMeters}m limit
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      gpsSnapshot.withinRadius
                        ? 'bg-gradient-to-r from-[#22B55A] to-[#139642]'
                        : 'bg-gradient-to-r from-rose-500 to-red-600'
                    }`}
                    style={{ width: `${Math.max(8, distanceRatioPct)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Live Agency Geofence Radar Map */}
            {settings.workplaceLocations.length > 0 && (() => {
              const primarySite = settings.workplaceLocations[0];
              const maxRadius = Math.max(100, primarySite.radiusMeters || settings.defaultRadiusMeters || 200);
              const cosLat = Math.cos((primarySite.latitude * Math.PI) / 180) || 1;
              const toRadarPoint = (lat: number, lng: number) => {
                const dyMeters = (lat - primarySite.latitude) * 111320;
                const dxMeters = (lng - primarySite.longitude) * 111320 * cosLat;
                const dist = Math.sqrt(dxMeters * dxMeters + dyMeters * dyMeters);
                const maxPlot = maxRadius * 1.45;
                const scale = dist > maxPlot ? maxPlot / dist : 1;
                const px = 110 + ((dxMeters * scale) / maxPlot) * 82;
                const py = 90 - ((dyMeters * scale) / maxPlot) * 70;
                return { x: px, y: py, dist: Math.round(dist) };
              };

              const recentPins = gpsHistory
                .filter((r) => r.checkInLat !== 0 || r.checkOutLat !== 0)
                .slice(0, 8)
                .map((r) => {
                  const pt = toRadarPoint(r.checkInLat || r.checkOutLat, r.checkInLng || r.checkOutLng);
                  return { rec: r, ...pt };
                });

              const livePoint = gpsSnapshot
                ? toRadarPoint(gpsSnapshot.lat, gpsSnapshot.lng)
                : null;

              return (
                <div className="rounded-2xl bg-[#F4F8FF] dark:bg-slate-800/50 border border-[#DCE8FA] dark:border-slate-700/80 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#0F1F3D] dark:text-white truncate">
                      Agency Geofence Radar · {primarySite.name}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {maxRadius}m zone
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 220 180"
                    className="w-full h-40 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
                    role="img"
                    aria-label="Geofence radar plotting workplace radius and GPS punches"
                  >
                    {/* Crosshair grid */}
                    <line x1="110" y1="10" x2="110" y2="170" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                    <line x1="20" y1="90" x2="200" y2="90" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                    {/* Outer boundary ring */}
                    <circle cx="110" cy="90" r="72" fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1" />
                    {/* Approved geofence circle */}
                    <circle cx="110" cy="90" r="52" fill="rgba(22, 163, 74, 0.10)" stroke="#16A34A" strokeWidth="1.5" strokeDasharray="4 3" />
                    {/* Workplace center */}
                    <circle cx="110" cy="90" r="5" fill="#1A85FF" stroke="#ffffff" strokeWidth="1.5" />
                    {/* Recent GPS punch pins */}
                    {recentPins.map((pin) => (
                      <g
                        key={pin.rec.id}
                        className="cursor-pointer"
                        onClick={() => setProofRecord(pin.rec)}
                      >
                        <circle
                          cx={pin.x}
                          cy={pin.y}
                          r={pin.rec.checkInSelfieUrl ? 5.5 : 4}
                          fill={pin.rec.locationSuspicious ? '#E11D48' : '#16A34A'}
                          stroke="#ffffff"
                          strokeWidth="1.5"
                        />
                        <title>
                          {`${pin.rec.employeeName} · ${pin.rec.date} (${pin.dist}m)`}
                        </title>
                      </g>
                    ))}
                    {/* Live verified GPS location */}
                    {livePoint && (
                      <circle
                        cx={livePoint.x}
                        cy={livePoint.y}
                        r="6"
                        fill={gpsSnapshot?.withinRadius ? '#2563EB' : '#E11D48'}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                    )}
                  </svg>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>Blue center: Office · Green dots: Valid punches · Red: Flagged</span>
                    <span>Tap any dot or log to inspect proof</span>
                  </div>
                </div>
              );
            })()}

            {/* Approved Workplace Locations List */}
            <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white">
                Approved Workplace Locations ({settings.workplaceLocations.length})
              </div>

              {settings.workplaceLocations.length === 0 ? (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
                  No approved GPS locations configured. Add a workplace geofence in Settings before using GPS Check-In.
                </div>
              ) : (
                <div className="space-y-2">
                  {settings.workplaceLocations.map((loc, index) => {
                    const liveDist = gpsSnapshot
                      ? Math.round(
                          calculateDistanceMeters(
                            gpsSnapshot.lat,
                            gpsSnapshot.lng,
                            loc.latitude,
                            loc.longitude
                          )
                        )
                      : null;
                    const isMatchedSite =
                      gpsSnapshot?.withinRadius && gpsSnapshot.nearestSiteName === loc.name;
                    return (
                      <div
                        key={loc.id}
                        className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition-colors ${
                          isMatchedSite
                            ? 'bg-[#F1FCF5] dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/60'
                            : 'bg-[#F8FAFF] dark:bg-slate-800/60 border-[#E3ECF8] dark:border-slate-700/80'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#E6F2FF] dark:bg-blue-950/70 text-[#1A85FF] dark:text-blue-400 flex items-center justify-center shrink-0">
                            {index % 2 === 0 ? (
                              <Building2 className="w-4 h-4" />
                            ) : (
                              <Warehouse className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#0F1F3D] dark:text-white truncate">
                              {loc.name}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                              {liveDist !== null ? ` · ${liveDist}m away` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-full bg-[#DDFCE6] dark:bg-emerald-950/80 text-[#117A37] dark:text-emerald-300 font-mono text-[11px] font-bold">
                          Radius: {loc.radiusMeters} m
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Card 3 (Location Alerts) + Card 4 (Recent GPS Attendance) */}
        <div className="space-y-4">
          {/* CARD 3: LOCATION ALERTS */}
          <section className="rounded-3xl border border-rose-200/90 dark:border-rose-900/60 bg-[#FFF4F4] dark:bg-rose-950/35 overflow-hidden shadow-[0_4px_14px_rgba(225,29,72,0.06)]">
            <button
              type="button"
              onClick={() => setAlertsExpanded((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-[13px] font-extrabold text-[#0F1F3D] dark:text-white truncate">
                    Suspicious Location Alerts ({totalAlertsCount})
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-rose-700/80 dark:text-rose-300/80 truncate">
                    {totalAlertsCount === 0
                      ? 'All recorded GPS punches passed geofence security'
                      : 'Tap to inspect blocked or flagged out-of-range events'}
                  </div>
                </div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                  alertsExpanded ? 'rotate-90' : ''
                }`}
              />
            </button>

            {alertsExpanded && (
              <div className="border-t border-rose-200/70 dark:border-rose-900/50 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto text-xs">
                {totalAlertsCount === 0 ? (
                  <div className="p-5 text-center text-slate-500 dark:text-slate-400">
                    No out-of-radius GPS attempts or flagged check-ins recorded.
                  </div>
                ) : (
                  <>
                    {blockedAttempts.map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 space-y-1 bg-rose-50/40 dark:bg-rose-950/20"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0F1F3D] dark:text-white">
                            {item.employeeName} ({item.employeeCode})
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 font-mono text-[10px] font-bold">
                            BLOCKED · {item.distanceMeters}m
                          </span>
                        </div>
                        <div className="text-rose-700 dark:text-rose-300">{item.reason}</div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {item.timestamp} · {item.action === 'checkin' ? 'Check-In' : 'Check-Out'}{' '}
                          · {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                        </div>
                      </div>
                    ))}
                    {flaggedGpsRecords.map((rec) => (
                      <div key={rec.id} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0F1F3D] dark:text-white">
                            {rec.employeeName}
                          </span>
                          <span className="font-mono text-rose-700 dark:text-rose-400 font-bold">
                            {rec.distanceMeters}m away
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">
                          {rec.suspiciousReason || 'Flagged outside workplace geofence'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {formatDateDDMMYYYY(rec.date)} · In {rec.checkInTime || '—'} · Coords:{' '}
                          {rec.checkInLat.toFixed(4)}, {rec.checkInLng.toFixed(4)}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </section>

          {/* CARD 4: RECENT GPS ATTENDANCE */}
          <section className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 className="font-display font-extrabold text-[15px] text-[#0F1F3D] dark:text-white truncate">
                Recent GPS Attendance
              </h3>
              {gpsHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllHistory((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline shrink-0"
                >
                  <span>{showAllHistory ? 'Show Less' : 'View All'}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
              {gpsHistory.length === 0 ? (
                <div className="py-10 px-5 text-center space-y-1.5">
                  <div className="text-xs font-bold text-[#0F1F3D] dark:text-white">
                    No recent GPS punches yet
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Verified GPS check-ins and check-outs will appear here with location status.
                  </p>
                </div>
              ) : (
                gpsHistory.map((rec) => {
                  const hasSelfie = Boolean(rec.checkInSelfieUrl || rec.checkOutSelfieUrl);
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => setProofRecord(rec)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-blue-50/25 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {rec.checkInSelfieUrl ? (
                          <img
                            src={rec.checkInSelfieUrl}
                            alt={`${rec.employeeName} punch selfie`}
                            className="w-10 h-10 rounded-xl object-cover border border-emerald-300 dark:border-emerald-700 shrink-0 mt-0.5"
                          />
                        ) : (
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              rec.locationSuspicious
                                ? 'bg-[#FFE4EA] dark:bg-rose-950/70 text-[#E11D48]'
                                : 'bg-[#E7F8EC] dark:bg-emerald-950/70 text-[#16A34A]'
                            }`}
                          >
                            <MapPin className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs sm:text-[13px] font-extrabold text-[#0F1F3D] dark:text-white truncate">
                            {formatReadableDate(rec.date)}
                            {canManage ? ` · ${rec.employeeName}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                            In: {formatTime12Hr(rec.checkInTime)} | Out:{' '}
                            {formatTime12Hr(rec.checkOutTime)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            Location: {resolveSiteLabel(rec)}
                            {rec.distanceMeters > 0 ? ` (${rec.distanceMeters} m)` : ''}
                            {hasSelfie ? ' · Selfie verified' : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            rec.locationSuspicious
                              ? 'bg-[#FFE4EA] text-[#C81E3D] dark:bg-rose-950/70 dark:text-rose-300'
                              : 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300'
                          }`}
                        >
                          {rec.locationSuspicious ? 'Flagged' : 'Valid'}
                        </span>
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Selfie + Geofence Proof Inspection Modal */}
      {proofRecord && (
        <div className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white truncate">
                  Punch Verification Proof
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {proofRecord.employeeName} · {formatReadableDate(proofRecord.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofRecord(null)}
                aria-label="Close proof modal"
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {(proofRecord.checkInSelfieUrl || proofRecord.checkOutSelfieUrl) ? (
                <div className="grid grid-cols-2 gap-3">
                  {proofRecord.checkInSelfieUrl && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        Check-In Selfie ({formatTime12Hr(proofRecord.checkInTime)})
                      </div>
                      <img
                        src={proofRecord.checkInSelfieUrl}
                        alt="Check-in selfie"
                        className="w-full aspect-square rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  )}
                  {proofRecord.checkOutSelfieUrl && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        Check-Out Selfie ({formatTime12Hr(proofRecord.checkOutTime)})
                      </div>
                      <img
                        src={proofRecord.checkOutSelfieUrl}
                        alt="Check-out selfie"
                        className="w-full aspect-square rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-center text-slate-500 dark:text-slate-400">
                  No selfie photo was attached to this GPS punch.
                </div>
              )}

              <div className="rounded-2xl bg-[#F8FBFF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700 p-3.5 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Location</span>
                  <span className="font-bold text-[#0F1F3D] dark:text-white text-right">
                    {resolveSiteLabel(proofRecord)}
                    {proofRecord.distanceMeters > 0 ? ` (${proofRecord.distanceMeters}m)` : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Check-In / Out</span>
                  <span className="font-bold text-[#0F1F3D] dark:text-white tabular-nums">
                    {formatTime12Hr(proofRecord.checkInTime)} · {formatTime12Hr(proofRecord.checkOutTime)}
                  </span>
                </div>
                {(proofRecord.checkInLat !== 0 || proofRecord.checkInLng !== 0) && (
                  <div className="flex justify-between items-center gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {proofRecord.checkInLat.toFixed(5)}, {proofRecord.checkInLng.toFixed(5)}
                    </span>
                    <a
                      href={`https://www.google.com/maps?q=${proofRecord.checkInLat},${proofRecord.checkInLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#1A85FF] hover:underline"
                    >
                      <span>Open Map</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
