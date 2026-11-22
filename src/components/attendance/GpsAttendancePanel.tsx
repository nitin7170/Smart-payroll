import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Radar,
  Settings,
  ShieldAlert,
  ShieldCheck,
  User,
  Warehouse,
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
  onGpsPunch: (action: 'checkin' | 'checkout') => void;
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
  const autoCheckedRef = useRef(false);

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

            {/* Rounded Pill GPS Check In & GPS Check Out Actions */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-0.5">
              <button
                type="button"
                disabled={gpsLoading || Boolean(todayEmpRecord?.checkInTime)}
                onClick={() => onGpsPunch('checkin')}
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
                onClick={() => onGpsPunch('checkout')}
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
                gpsHistory.map((rec) => (
                  <div
                    key={rec.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-blue-50/25 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                          rec.locationSuspicious
                            ? 'bg-[#FFE4EA] dark:bg-rose-950/70 text-[#E11D48]'
                            : 'bg-[#E7F8EC] dark:bg-emerald-950/70 text-[#16A34A]'
                        }`}
                      >
                        <MapPin className="w-4 h-4" />
                      </div>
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
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold ${
                        rec.locationSuspicious
                          ? 'bg-[#FFE4EA] text-[#C81E3D] dark:bg-rose-950/70 dark:text-rose-300'
                          : 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300'
                      }`}
                    >
                      {rec.locationSuspicious ? 'Flagged' : 'Valid'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
