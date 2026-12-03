import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CalendarCheck2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Filter,
  HeartPulse,
  Info,
  LayoutGrid,
  List,
  MapPin,
  QrCode,
  Settings,
  Smartphone,
  Umbrella,
  Upload,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  IndividualAttendanceModal,
  type IndividualAttendanceMode,
} from './attendance/IndividualAttendanceModal';
import { MobilePunchPanel } from './attendance/MobilePunchPanel';
import {
  GpsAttendancePanel,
  type BlockedGpsAttempt,
  type GpsVerificationSnapshot,
} from './attendance/GpsAttendancePanel';
import { QrAttendancePanel } from './attendance/QrAttendancePanel';
import { BiometricImportPanel } from './attendance/BiometricImportPanel';
import { AttendanceCorrectionsPanel } from './attendance/AttendanceCorrectionsPanel';
import { useApp } from '../context/AppContext';
import type {
  AttendanceCorrection,
  AttendanceRecord,
  AttendanceStatus,
  Employee,
} from '../types/models';
import {
  calculateAttendanceMetrics,
  computeShiftDurationHours,
  evaluateWorkplaceGeofence,
  formatDateDDMMYYYY,
  getCurrentTimeHHMM,
  getTodayISO,
} from '../utils/calculations';

type AttendanceSubTab = 'manual' | 'mobile' | 'gps' | 'qr' | 'biometric' | 'corrections';
type AttendanceFilterKey =
  | 'all'
  | 'present'
  | 'late'
  | 'absent'
  | 'leave'
  | 'half_day'
  | 'unmarked';

const STATUS_OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'half_day', label: 'Half Day' },
  { value: 'paid_leave', label: 'Paid Leave' },
  { value: 'medical_leave', label: 'Medical Leave' },
  { value: 'unpaid_leave', label: 'Unpaid Leave' },
  { value: 'weekly_off', label: 'Weekly Off' },
  { value: 'holiday', label: 'Holiday' },
];

const AVATAR_GRADIENTS = [
  'from-sky-400 to-blue-600',
  'from-emerald-400 to-teal-600',
  'from-violet-400 to-purple-600',
  'from-amber-400 to-orange-500',
  'from-rose-400 to-pink-600',
  'from-indigo-400 to-blue-700',
];

function formatLateDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatAttendanceHeaderDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  const weekday = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
  const month = dateObj.toLocaleDateString('en-US', { month: 'short' });
  return `${weekday}, ${String(d).padStart(2, '0')} ${month} ${y}`;
}

function formatTime12Hr(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return '';
  const [rawH, rawM] = hhmm.split(':').map(Number);
  if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
  const period = rawH >= 12 ? 'PM' : 'AM';
  const h12 = rawH % 12 === 0 ? 12 : rawH % 12;
  return `${String(h12).padStart(2, '0')}:${String(rawM).padStart(2, '0')} ${period}`;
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

export const AttendanceView: React.FC = () => {
  const {
    employees,
    attendance,
    corrections,
    auditLogs,
    settings,
    currentUserProfile,
    role,
    navigationIntent,
    clearNavigationIntent,
    navigateTo,
    can,
    notify,
    saveAttendance,
    saveBulkAttendance,
    saveCorrection,
    getAdminEmailsList,
  } = useApp();

  const canManage = can('manage_attendance');
  const canOpenSettings = role === 'SUPER_ADMIN' || role === 'HR_ADMIN';
  const [subTab, setSubTab] = useState<AttendanceSubTab>(canManage ? 'manual' : 'mobile');
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [manualFilter, setManualFilter] = useState<AttendanceFilterKey>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [shiftFilter, setShiftFilter] = useState<string>('all');
  const [showStatusFilters, setShowStatusFilters] = useState(false);
  const [showGraceTooltip, setShowGraceTooltip] = useState(false);
  const [registerViewMode, setRegisterViewMode] = useState<'list' | 'grid'>('list');
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [shiftPreset, setShiftPreset] = useState<'employee_default' | 'general' | 'morning' | 'evening' | 'custom'>('employee_default');
  const [manualShiftStart, setManualShiftStart] = useState(settings.workStartTime || '09:30');
  const [manualShiftEnd, setManualShiftEnd] = useState(settings.workEndTime || '18:30');
  const [customShiftLabel, setCustomShiftLabel] = useState('Custom Shift');
  const [individualModal, setIndividualModal] = useState<{
    open: boolean;
    employee?: Employee;
    mode?: IndividualAttendanceMode;
  }>({ open: false });

  // Respond to deep-link navigation intents from Dashboard Quick Actions & Calendar
  useEffect(() => {
    if (!navigationIntent) return;
    if (navigationIntent.attendanceSubTab) {
      const requested = navigationIntent.attendanceSubTab;
      if ((requested === 'manual' || requested === 'biometric') && !canManage) {
        setSubTab('mobile');
      } else {
        setSubTab(requested);
      }
    }
    if (navigationIntent.attendanceDate) {
      setSelectedDate(navigationIntent.attendanceDate);
    }
    if (navigationIntent.attendanceFilter) {
      setManualFilter(navigationIntent.attendanceFilter);
    }
    if (
      navigationIntent.attendanceSubTab ||
      navigationIntent.attendanceDate ||
      navigationIntent.attendanceFilter
    ) {
      clearNavigationIntent();
    }
  }, [navigationIntent, canManage, clearNavigationIntent]);

  useEffect(() => {
    if (shiftPreset === 'general') {
      setManualShiftStart(settings.workStartTime || '09:30');
      setManualShiftEnd(settings.workEndTime || '18:30');
    } else if (shiftPreset === 'morning') {
      setManualShiftStart('09:00');
      setManualShiftEnd('18:00');
    } else if (shiftPreset === 'evening') {
      setManualShiftStart('13:00');
      setManualShiftEnd('22:00');
    }
  }, [shiftPreset, settings.workStartTime, settings.workEndTime]);

  const resolveShiftForEmployee = (emp: Employee) => {
    if (shiftPreset === 'employee_default') {
      const start = emp.shiftStartTime || settings.workStartTime || '09:30';
      const end = emp.shiftEndTime || settings.workEndTime || '18:30';
      const hours = emp.workingHours || computeShiftDurationHours(start, end) || 9;
      return {
        shiftStartTime: start,
        shiftEndTime: end,
        workingHours: hours,
        shiftName: `Shift (${start}–${end})`.slice(0, 50),
      };
    }
    const start = manualShiftStart || emp.shiftStartTime || settings.workStartTime || '09:30';
    const end = manualShiftEnd || emp.shiftEndTime || settings.workEndTime || '18:30';
    const hours = computeShiftDurationHours(start, end) || emp.workingHours || 9;
    const baseLabel =
      shiftPreset === 'general'
        ? 'General Shift'
        : shiftPreset === 'morning'
        ? 'Morning Shift'
        : shiftPreset === 'evening'
        ? 'Evening Shift'
        : customShiftLabel.trim() || 'Custom Shift';
    return {
      shiftStartTime: start,
      shiftEndTime: end,
      workingHours: hours,
      shiftName: `${baseLabel} (${start}–${end})`.slice(0, 50),
    };
  };

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const uniqueDepartments = useMemo(() => {
    const set = new Set<string>();
    activeEmployees.forEach((e) => {
      if (e.department?.trim()) set.add(e.department.trim());
    });
    return Array.from(set).sort();
  }, [activeEmployees]);

  const uniqueShifts = useMemo(() => {
    const set = new Set<string>();
    activeEmployees.forEach((e) => {
      const start = e.shiftStartTime || settings.workStartTime || '09:30';
      const end = e.shiftEndTime || settings.workEndTime || '18:30';
      set.add(`${start} – ${end}`);
    });
    return Array.from(set).sort();
  }, [activeEmployees, settings.workStartTime, settings.workEndTime]);

  // Employee self-service / selector
  const defaultEmpId = useMemo(() => {
    if (currentUserProfile?.employeeId) return currentUserProfile.employeeId;
    const byEmail = activeEmployees.find(
      (e) => e.email && currentUserProfile?.email && e.email.toLowerCase() === currentUserProfile.email.toLowerCase()
    );
    return byEmail?.id || activeEmployees[0]?.id || '';
  }, [activeEmployees, currentUserProfile]);

  const [selectedEmpId, setSelectedEmpId] = useState(defaultEmpId);
  useEffect(() => {
    if (!selectedEmpId && defaultEmpId) setSelectedEmpId(defaultEmpId);
  }, [defaultEmpId, selectedEmpId]);

  const activeEmployee: Employee | undefined =
    activeEmployees.find((e) => e.id === selectedEmpId) || activeEmployees[0];

  const todayISO = getTodayISO();

  // Map date records
  const dateRecordsByEmp = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    attendance
      .filter((a) => a.date === selectedDate)
      .forEach((a) => map.set(a.employeeId, a));
    return map;
  }, [attendance, selectedDate]);

  const dateSummary = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let leave = 0;
    let unmarked = 0;
    for (const emp of activeEmployees) {
      const rec = dateRecordsByEmp.get(emp.id);
      if (!rec) {
        unmarked++;
      } else {
        if (rec.status === 'present' || rec.status === 'half_day') present++;
        if (rec.isLate) late++;
        if (rec.status === 'absent') absent++;
        if (
          rec.status === 'paid_leave' ||
          rec.status === 'medical_leave' ||
          rec.status === 'unpaid_leave'
        )
          leave++;
      }
    }
    return { present, late, absent, leave, unmarked };
  }, [activeEmployees, dateRecordsByEmp]);

  const filteredManualEmployees = useMemo(() => {
    return activeEmployees.filter((emp) => {
      if (departmentFilter !== 'all' && (emp.department || '').trim() !== departmentFilter) {
        return false;
      }
      const empShift = `${emp.shiftStartTime || settings.workStartTime || '09:30'} – ${
        emp.shiftEndTime || settings.workEndTime || '18:30'
      }`;
      if (shiftFilter !== 'all' && empShift !== shiftFilter) {
        return false;
      }
      const rec = dateRecordsByEmp.get(emp.id);
      if (manualFilter === 'all') return true;
      if (manualFilter === 'present') return rec?.status === 'present' || rec?.status === 'half_day';
      if (manualFilter === 'late') return Boolean(rec?.isLate);
      if (manualFilter === 'absent') return rec?.status === 'absent';
      if (manualFilter === 'leave') {
        return (
          rec?.status === 'paid_leave' ||
          rec?.status === 'medical_leave' ||
          rec?.status === 'unpaid_leave'
        );
      }
      if (manualFilter === 'half_day') return rec?.status === 'half_day';
      if (manualFilter === 'unmarked') return !rec;
      return true;
    });
  }, [
    activeEmployees,
    dateRecordsByEmp,
    manualFilter,
    departmentFilter,
    shiftFilter,
    settings.workStartTime,
    settings.workEndTime,
  ]);

  const hasActiveFilters =
    manualFilter !== 'all' || departmentFilter !== 'all' || shiftFilter !== 'all';

  const todayEmpRecord = useMemo(
    () =>
      activeEmployee
        ? attendance.find((a) => a.employeeId === activeEmployee.id && a.date === todayISO)
        : undefined,
    [attendance, activeEmployee, todayISO]
  );

  // --- A. Manual Attendance Handlers ---
  const handleManualMark = async (
    emp: Employee,
    status: AttendanceStatus,
    customIn?: string,
    customOut?: string
  ) => {
    const existing = dateRecordsByEmp.get(emp.id);
    const shiftConfig = resolveShiftForEmployee(emp);
    const isWorking = status === 'present' || status === 'half_day';
    const checkIn =
      customIn !== undefined
        ? customIn
        : isWorking
        ? existing?.checkInTime || shiftConfig.shiftStartTime
        : '';
    const checkOut =
      customOut !== undefined
        ? customOut
        : status === 'present'
        ? existing?.checkOutTime || shiftConfig.shiftEndTime
        : status === 'half_day'
        ? existing?.checkOutTime || '13:30'
        : '';

    const metrics = calculateAttendanceMetrics({
      checkInTime: checkIn,
      checkOutTime: checkOut,
      employee: {
        shiftStartTime: shiftConfig.shiftStartTime,
        shiftEndTime: shiftConfig.shiftEndTime,
        workingHours: shiftConfig.workingHours,
      },
      settings,
      statusOverride: status,
    });

    const rec: AttendanceRecord = {
      id: `${emp.id}_${selectedDate}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeUid: emp.employeeUid || '',
      date: selectedDate,
      status,
      method: 'manual',
      shiftName: shiftConfig.shiftName,
      checkInTime: checkIn,
      checkOutTime: checkOut,
      workHours: isWorking ? metrics.workHours : 0,
      isLate: isWorking ? metrics.isLate : false,
      lateMinutes: isWorking ? metrics.lateMinutes : 0,
      isEarlyDeparture: status === 'present' ? metrics.isEarlyDeparture : false,
      earlyDepartureMinutes: status === 'present' ? metrics.earlyDepartureMinutes : 0,
      overtimeHours: status === 'present' ? metrics.overtimeHours : 0,
      missingCheckOut: isWorking && Boolean(checkIn) && !checkOut,
      checkInLat: existing?.checkInLat || 0,
      checkInLng: existing?.checkInLng || 0,
      checkOutLat: existing?.checkOutLat || 0,
      checkOutLng: existing?.checkOutLng || 0,
      distanceMeters: existing?.distanceMeters || 0,
      locationSuspicious: existing?.locationSuspicious || false,
      suspiciousReason: existing?.suspiciousReason || '',
      qrTokenUsed: existing?.qrTokenUsed || '',
      notes: existing?.notes || '',
      markedBy: currentUserProfile?.displayName || 'Admin',
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };

    await saveAttendance(rec);
    notify(
      `${emp.fullName} marked ${status.replace('_', ' ')} for ${formatDateDDMMYYYY(selectedDate)}${
        rec.isLate ? ` — Late by ${formatLateDuration(rec.lateMinutes)}` : ''
      }.`,
      rec.isLate ? 'info' : 'success'
    );
  };

  const handleRequestBulkPresent = () => {
    const unmarked = activeEmployees.filter((e) => !dateRecordsByEmp.has(e.id));
    if (unmarked.length === 0) {
      notify('All active employees already have attendance marked for this date.', 'info');
      return;
    }
    setConfirmBulkOpen(true);
  };

  const handleMarkAllRemainingPresent = async () => {
    if (bulkSaving) return;
    const unmarked = activeEmployees.filter((e) => !dateRecordsByEmp.has(e.id));
    if (unmarked.length === 0) {
      setConfirmBulkOpen(false);
      notify('All active employees already have attendance marked for this date.', 'info');
      return;
    }
    setBulkSaving(true);
    try {
      const adminEmails = getAdminEmailsList();
      const now = Date.now();
      const batch: AttendanceRecord[] = unmarked.map((emp) => {
        const shiftConfig = resolveShiftForEmployee(emp);
        const checkIn = shiftConfig.shiftStartTime;
        const checkOut = shiftConfig.shiftEndTime;
        const metrics = calculateAttendanceMetrics({
          checkInTime: checkIn,
          checkOutTime: checkOut,
          employee: {
            shiftStartTime: shiftConfig.shiftStartTime,
            shiftEndTime: shiftConfig.shiftEndTime,
            workingHours: shiftConfig.workingHours,
          },
          settings,
          statusOverride: 'present',
        });
        return {
          id: `${emp.id}_${selectedDate}`,
          employeeId: emp.id,
          employeeName: emp.fullName,
          employeeUid: emp.employeeUid || '',
          date: selectedDate,
          status: 'present',
          method: 'manual',
          shiftName: shiftConfig.shiftName,
          checkInTime: checkIn,
          checkOutTime: checkOut,
          workHours: metrics.workHours,
          isLate: metrics.isLate,
          lateMinutes: metrics.lateMinutes,
          isEarlyDeparture: metrics.isEarlyDeparture,
          earlyDepartureMinutes: metrics.earlyDepartureMinutes,
          overtimeHours: metrics.overtimeHours,
          missingCheckOut: false,
          checkInLat: 0,
          checkInLng: 0,
          checkOutLat: 0,
          checkOutLng: 0,
          distanceMeters: 0,
          locationSuspicious: false,
          suspiciousReason: '',
          qrTokenUsed: '',
          notes: 'Bulk present marking',
          markedBy: currentUserProfile?.displayName || 'Admin',
          adminEmails,
          clientUpdatedAt: now,
        };
      });
      await saveBulkAttendance(batch, `Bulk marked ${batch.length} employees present on ${selectedDate}`);
      setConfirmBulkOpen(false);
    } finally {
      setBulkSaving(false);
    }
  };

  // --- B & C. Mobile + GPS Check-In / Check-Out ---
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsErrorMsg, setGpsErrorMsg] = useState('');
  const [gpsSnapshot, setGpsSnapshot] = useState<GpsVerificationSnapshot | null>(null);
  const [blockedGpsAttempts, setBlockedGpsAttempts] = useState<BlockedGpsAttempt[]>([]);

  const performPunch = async (
    method: 'mobile' | 'gps' | 'qr',
    action: 'checkin' | 'checkout',
    extras?: {
      lat?: number;
      lng?: number;
      distanceMeters?: number;
      locationSuspicious?: boolean;
      suspiciousReason?: string;
      qrTokenUsed?: string;
      selfieUrl?: string;
    }
  ) => {
    if (!activeEmployee) return;
    const nowHHMM = getCurrentTimeHHMM();
    const existing = attendance.find(
      (a) => a.employeeId === activeEmployee.id && a.date === todayISO
    );

    if (action === 'checkin') {
      if (existing && existing.checkInTime) {
        notify(
          `Duplicate check-in blocked: ${activeEmployee.fullName} already checked in at ${existing.checkInTime}.`,
          'error'
        );
        return;
      }

      const metrics = calculateAttendanceMetrics({
        checkInTime: nowHHMM,
        checkOutTime: '',
        employee: activeEmployee,
        settings,
        statusOverride: 'present',
      });

      const rec: AttendanceRecord = {
        id: `${activeEmployee.id}_${todayISO}`,
        employeeId: activeEmployee.id,
        employeeName: activeEmployee.fullName,
        employeeUid: activeEmployee.employeeUid || (role === 'EMPLOYEE' ? currentUserProfile?.uid || '' : ''),
        date: todayISO,
        status: 'present',
        method,
        shiftName: `Shift (${activeEmployee.shiftStartTime || settings.workStartTime}–${activeEmployee.shiftEndTime || settings.workEndTime})`.slice(0, 50),
        checkInTime: nowHHMM,
        checkOutTime: '',
        workHours: 0,
        isLate: metrics.isLate,
        lateMinutes: metrics.lateMinutes,
        isEarlyDeparture: false,
        earlyDepartureMinutes: 0,
        overtimeHours: 0,
        missingCheckOut: false,
        checkInLat: extras?.lat || 0,
        checkInLng: extras?.lng || 0,
        checkOutLat: 0,
        checkOutLng: 0,
        distanceMeters: extras?.distanceMeters || 0,
        locationSuspicious: extras?.locationSuspicious || false,
        suspiciousReason: extras?.suspiciousReason || '',
        qrTokenUsed: extras?.qrTokenUsed || '',
        ...(extras?.selfieUrl
          ? { checkInSelfieUrl: extras.selfieUrl.slice(0, 120000) }
          : {}),
        notes: extras?.locationSuspicious ? extras.suspiciousReason || 'Flagged GPS' : '',
        markedBy: currentUserProfile?.displayName || activeEmployee.fullName,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveAttendance(rec);
      notify(
        `${activeEmployee.fullName} checked in at ${nowHHMM} via ${method.toUpperCase()}${
          metrics.isLate ? ` — Late by ${formatLateDuration(metrics.lateMinutes)}` : ' (On Time)'
        }${extras?.locationSuspicious ? ' · Location Flagged' : ''}.`,
        extras?.locationSuspicious || metrics.isLate ? 'info' : 'success'
      );
    } else {
      if (!existing || !existing.checkInTime) {
        notify('Cannot check out before checking in today.', 'error');
        return;
      }
      if (existing.checkOutTime) {
        notify(`Already checked out today at ${existing.checkOutTime}.`, 'info');
        return;
      }
      const metrics = calculateAttendanceMetrics({
        checkInTime: existing.checkInTime,
        checkOutTime: nowHHMM,
        employee: activeEmployee,
        settings,
      });

      const updated: AttendanceRecord = {
        ...existing,
        checkOutTime: nowHHMM,
        workHours: metrics.workHours,
        isEarlyDeparture: metrics.isEarlyDeparture,
        earlyDepartureMinutes: metrics.earlyDepartureMinutes,
        overtimeHours: metrics.overtimeHours,
        missingCheckOut: false,
        status: metrics.computedStatus,
        checkOutLat: extras?.lat ?? existing.checkOutLat,
        checkOutLng: extras?.lng ?? existing.checkOutLng,
        locationSuspicious: existing.locationSuspicious || Boolean(extras?.locationSuspicious),
        suspiciousReason: existing.suspiciousReason || extras?.suspiciousReason || '',
        ...(extras?.selfieUrl
          ? { checkOutSelfieUrl: extras.selfieUrl.slice(0, 120000) }
          : {}),
        clientUpdatedAt: Date.now(),
      };
      await saveAttendance(updated);
      notify(
        `${activeEmployee.fullName} checked out at ${nowHHMM} (${metrics.workHours} hrs${
          metrics.overtimeHours > 0 ? `, +${metrics.overtimeHours}h OT` : ''
        }).`
      );
    }
  };

  const verifyCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsErrorMsg('Geolocation is not supported by this browser.');
      return;
    }
    setGpsLoading(true);
    setGpsErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const geo = evaluateWorkplaceGeofence(
          lat,
          lng,
          settings.workplaceLocations,
          settings.defaultRadiusMeters
        );
        const nowTime = new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
        setGpsSnapshot({
          lat,
          lng,
          distanceMeters: geo.distanceMeters,
          withinRadius: geo.withinRadius,
          nearestSiteName: geo.nearestLocation?.name || 'Approved Workplace',
          nearestRadiusMeters: geo.nearestLocation?.radiusMeters || settings.defaultRadiusMeters,
          reason: geo.suspiciousReason,
          checkedAt: nowTime,
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        setGpsErrorMsg(`GPS permission error: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleGpsPunch = (action: 'checkin' | 'checkout', selfieUrl?: string) => {
    if (!activeEmployee) return;
    if (settings.workplaceLocations.length === 0) {
      const msg = 'No approved workplace locations configured. Configure GPS sites in Settings first.';
      setGpsErrorMsg(msg);
      notify(msg, 'error');
      return;
    }
    if (!navigator.geolocation) {
      const msg = 'Geolocation is not supported by this browser.';
      setGpsErrorMsg(msg);
      notify(msg, 'error');
      return;
    }
    setGpsLoading(true);
    setGpsErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const geo = evaluateWorkplaceGeofence(
          lat,
          lng,
          settings.workplaceLocations,
          settings.defaultRadiusMeters
        );
        const nowTime = new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });
        setGpsSnapshot({
          lat,
          lng,
          distanceMeters: geo.distanceMeters,
          withinRadius: geo.withinRadius,
          nearestSiteName: geo.nearestLocation?.name || 'Approved Workplace',
          nearestRadiusMeters: geo.nearestLocation?.radiusMeters || settings.defaultRadiusMeters,
          reason: geo.suspiciousReason,
          checkedAt: nowTime,
        });
        setGpsLoading(false);

        // STRICT SECURITY: Never allow unauthorized GPS attendance outside approved geofences
        if (!geo.withinRadius) {
          const reasonText =
            geo.suspiciousReason ||
            `Outside approved workplace geofence (${geo.distanceMeters}m away).`;
          setBlockedGpsAttempts((prev) => [
            {
              id: `BLK_${Date.now()}`,
              employeeName: activeEmployee.fullName,
              employeeCode: activeEmployee.employeeCode,
              action,
              lat,
              lng,
              distanceMeters: geo.distanceMeters,
              reason: reasonText,
              timestamp: `${formatDateDDMMYYYY(todayISO)} · ${nowTime}`,
            },
            ...prev.slice(0, 19),
          ]);
          notify(`GPS attendance blocked: ${reasonText}`, 'error');
          return;
        }

        await performPunch('gps', action, {
          lat,
          lng,
          distanceMeters: geo.distanceMeters,
          locationSuspicious: false,
          suspiciousReason: '',
          selfieUrl,
        });
      },
      (err) => {
        setGpsLoading(false);
        const msg = `GPS permission error: ${err.message}`;
        setGpsErrorMsg(msg);
        notify(msg, 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // --- E. Biometric Import Commit ---
  const commitBiometricImport = async (validRecords: AttendanceRecord[], fileName: string) => {
    if (validRecords.length === 0) {
      notify('No valid non-duplicate rows to import.', 'error');
      return;
    }
    await saveBulkAttendance(
      validRecords,
      `Biometric import (${fileName}): ${validRecords.length} attendance records imported`
    );
  };

  // --- F. Attendance Corrections ---
  const submitCorrection = async (payload: {
    date: string;
    checkIn: string;
    checkOut: string;
    status: AttendanceStatus;
    reason: string;
  }) => {
    if (!activeEmployee || !payload.reason.trim()) return;
    const corr: AttendanceCorrection = {
      id: `CORR_${Date.now()}`,
      attendanceId: `${activeEmployee.id}_${payload.date}`,
      employeeId: activeEmployee.id,
      employeeName: activeEmployee.fullName,
      employeeUid: activeEmployee.employeeUid || currentUserProfile?.uid || '',
      date: payload.date,
      requestedCheckIn: payload.checkIn,
      requestedCheckOut: payload.checkOut,
      requestedStatus: payload.status,
      reason: payload.reason.trim().slice(0, 400),
      status: 'pending',
      reviewedBy: '',
      reviewNote: '',
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveCorrection(corr, true);
  };

  const closeMissingCheckout = async (emp: Employee, rec: AttendanceRecord) => {
    const endTime = emp.shiftEndTime || settings.workEndTime;
    const metrics = calculateAttendanceMetrics({
      checkInTime: rec.checkInTime,
      checkOutTime: endTime,
      employee: emp,
      settings,
      statusOverride: 'present',
    });
    await saveAttendance({
      ...rec,
      status: 'present',
      checkOutTime: endTime,
      workHours: metrics.workHours,
      isLate: metrics.isLate,
      lateMinutes: metrics.lateMinutes,
      isEarlyDeparture: metrics.isEarlyDeparture,
      earlyDepartureMinutes: metrics.earlyDepartureMinutes,
      overtimeHours: metrics.overtimeHours,
      missingCheckOut: false,
      markedBy: currentUserProfile?.displayName || 'Admin',
      clientUpdatedAt: Date.now(),
    });
    notify(`Closed ${emp.fullName}'s attendance on ${formatDateDDMMYYYY(rec.date)} at ${endTime}.`, 'success');
  };

  const reviewCorrection = async (corr: AttendanceCorrection, decision: 'approved' | 'rejected') => {
    await saveCorrection(
      {
        ...corr,
        status: decision,
        reviewedBy: currentUserProfile?.displayName || 'Admin',
        reviewNote: decision === 'approved' ? 'Approved and applied to attendance register' : 'Rejected by administrator',
        clientUpdatedAt: Date.now(),
      },
      false
    );

    if (decision === 'approved') {
      const emp = employees.find((e) => e.id === corr.employeeId);
      if (emp) {
        const metrics = calculateAttendanceMetrics({
          checkInTime: corr.requestedCheckIn,
          checkOutTime: corr.requestedCheckOut,
          employee: emp,
          settings,
          statusOverride: corr.requestedStatus,
        });
        await saveAttendance({
          id: `${emp.id}_${corr.date}`,
          employeeId: emp.id,
          employeeName: emp.fullName,
          employeeUid: emp.employeeUid || '',
          date: corr.date,
          status: corr.requestedStatus,
          method: 'manual',
          shiftName: 'Correction Approved',
          checkInTime: corr.requestedCheckIn,
          checkOutTime: corr.requestedCheckOut,
          workHours: metrics.workHours,
          isLate: metrics.isLate,
          lateMinutes: metrics.lateMinutes,
          isEarlyDeparture: metrics.isEarlyDeparture,
          earlyDepartureMinutes: metrics.earlyDepartureMinutes,
          overtimeHours: metrics.overtimeHours,
          missingCheckOut: metrics.missingCheckOut,
          checkInLat: 0,
          checkInLng: 0,
          checkOutLat: 0,
          checkOutLng: 0,
          distanceMeters: 0,
          locationSuspicious: false,
          suspiciousReason: '',
          qrTokenUsed: '',
          notes: `Correction approved: ${corr.reason}`,
          markedBy: currentUserProfile?.displayName || 'Admin',
          adminEmails: getAdminEmailsList(),
          clientUpdatedAt: Date.now(),
        });
      }
    }
  };

  const flaggedGpsRecords = useMemo(
    () => attendance.filter((a) => a.locationSuspicious).slice(0, 15),
    [attendance]
  );

  const missingCheckoutRecords = useMemo(
    () => attendance.filter((a) => a.missingCheckOut).slice(0, 15),
    [attendance]
  );

  const pendingCorrectionsCount = useMemo(
    () => corrections.filter((c) => c.status === 'pending').length,
    [corrections]
  );

  const allTabs: {
    id: AttendanceSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    show: boolean;
  }[] = [
    { id: 'manual', label: 'Daily Register', icon: CalendarCheck2, show: canManage },
    { id: 'mobile', label: 'Mobile Punch', icon: Smartphone, show: true },
    { id: 'gps', label: 'Check-In (GPS)', icon: MapPin, show: true },
    { id: 'qr', label: 'QR Attendance', icon: QrCode, show: true },
    { id: 'biometric', label: 'Import Biometric', icon: Upload, show: canManage },
    {
      id: 'corrections',
      label: pendingCorrectionsCount > 0 ? `Corrections (${pendingCorrectionsCount})` : 'Corrections',
      icon: AlertTriangle,
      show: true,
    },
  ];
  const tabs = allTabs.filter((t) => t.show);

  const getEmployeeCardVisuals = (rec?: AttendanceRecord) => {
    if (!rec) {
      return {
        accentBar: 'bg-slate-300 dark:bg-slate-600',
        pillBg: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
        label: 'Unmarked',
        icon: <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />,
      };
    }
    if (rec.isLate && (rec.status === 'present' || rec.status === 'half_day')) {
      return {
        accentBar: 'bg-[#F5C542]',
        pillBg: 'bg-[#FFF4CC] text-[#9A5B00] dark:bg-amber-950/70 dark:text-amber-300',
        label: rec.status === 'half_day' ? 'Half Day · Late' : 'Late',
        icon: <Clock className="w-3.5 h-3.5 text-[#E59800] shrink-0" />,
      };
    }
    if (rec.status === 'present') {
      return {
        accentBar: 'bg-[#22C55E]',
        pillBg: 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300',
        label: 'Present',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />,
      };
    }
    if (rec.status === 'half_day') {
      return {
        accentBar: 'bg-orange-400',
        pillBg: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
        label: 'Half Day',
        icon: <Clock className="w-3.5 h-3.5 text-orange-600 shrink-0" />,
      };
    }
    if (rec.status === 'absent') {
      return {
        accentBar: 'bg-rose-500',
        pillBg: 'bg-[#FFE4EA] text-[#C81E3D] dark:bg-rose-950/70 dark:text-rose-300',
        label: 'Absent',
        icon: <XCircle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />,
      };
    }
    if (rec.status === 'medical_leave') {
      return {
        accentBar: 'bg-teal-500',
        pillBg: 'bg-[#DFFAF5] text-[#0F766E] dark:bg-teal-950/70 dark:text-teal-300',
        label: 'Medical Leave',
        icon: <HeartPulse className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />,
      };
    }
    if (rec.status === 'paid_leave' || rec.status === 'unpaid_leave') {
      return {
        accentBar: 'bg-[#B784F6]',
        pillBg: 'bg-[#F0E5FF] text-[#6B21A8] dark:bg-purple-950/70 dark:text-purple-300',
        label: rec.status === 'paid_leave' ? 'Paid Leave' : 'Unpaid Leave',
        icon: <Umbrella className="w-3.5 h-3.5 text-[#9333EA] shrink-0" />,
      };
    }
    return {
      accentBar: 'bg-indigo-400',
      pillBg: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
      label: rec.status === 'weekly_off' ? 'Weekly Off' : 'Holiday',
      icon: <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />,
    };
  };

  const isDedicatedHeaderTab =
    subTab === 'corrections' || subTab === 'qr' || subTab === 'gps';

  return (
    <div className="space-y-3.5">
      {/* 1. Generic Attendance Header + Date Picker (only for Daily Register, Mobile Punch, Biometric) */}
      {!isDedicatedHeaderTab && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.05)] flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5 text-[#0F2C59] dark:text-blue-400" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0F1F3D] dark:text-white tracking-tight leading-tight">
                Attendance
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                Mark, manage and view daily attendance
              </p>
            </div>
          </div>

          {/* White Pill Date Picker (Fri, 21 Nov 2026 v) */}
          <label className="relative inline-flex items-center gap-2 px-3.5 py-2 min-h-[42px] rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 shadow-[0_3px_12px_rgba(15,23,42,0.06)] hover:border-blue-300 dark:hover:border-blue-700 cursor-pointer transition-all active:scale-[0.98] shrink-0">
            <Calendar className="w-4 h-4 text-[#0F3D7A] dark:text-blue-400 shrink-0" />
            <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
            <span className="text-xs sm:text-[13px] font-bold text-[#0F1F3D] dark:text-white whitespace-nowrap tabular-nums">
              {formatAttendanceHeaderDate(selectedDate)}
            </span>
            <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <input
              type="date"
              aria-label="Select attendance date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </label>
        </div>
      )}

      {/* 2. Compact Sub-Navigation Method Pill Bar */}
      <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 -mx-0.5 px-0.5 no-scrollbar">
        {tabs.map((t) => {
          const Icon = t.icon;
          const isActive = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-[11px] sm:text-xs font-bold rounded-full whitespace-nowrap shrink-0 min-h-[38px] transition-all active:scale-95 ${
                isActive
                  ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-[0_5px_12px_rgba(0,98,230,0.26)]'
                  : 'bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-800 text-[#0F1F3D] dark:text-slate-200 shadow-[0_2px_6px_rgba(15,23,42,0.03)] hover:border-blue-300 dark:hover:border-blue-700'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-[#1A85FF] dark:text-blue-400'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* A. MANUAL ATTENDANCE REGISTER */}
      {subTab === 'manual' && canManage && (
        <div className="space-y-3.5">
          {/* 3. Five Colorful Pastel KPI Summary Cards (Single 5-Column Row) */}
          <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
            {[
              {
                id: 'all' as AttendanceFilterKey,
                label: 'Total Staff',
                count: activeEmployees.length,
                bg: 'from-[#E8F4FF] to-[#D4EAFF] dark:from-blue-950/75 dark:to-blue-900/45 border-blue-200/60 dark:border-blue-800/70',
                icon: <Users className="w-5 h-5 sm:w-6 sm:h-6 text-[#0E74F2] dark:text-blue-400" strokeWidth={2.2} />,
              },
              {
                id: 'present' as AttendanceFilterKey,
                label: 'Present',
                count: dateSummary.present,
                bg: 'from-[#E2FBEB] to-[#C6F4D8] dark:from-emerald-950/75 dark:to-emerald-900/45 border-emerald-200/60 dark:border-emerald-800/70',
                icon: (
                  <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#16A34A] text-white flex items-center justify-center shadow-xs">
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={3} />
                  </div>
                ),
              },
              {
                id: 'late' as AttendanceFilterKey,
                label: 'Late',
                count: dateSummary.late,
                bg: 'from-[#FFF7D1] to-[#FFE99E] dark:from-amber-950/75 dark:to-amber-900/45 border-amber-200/70 dark:border-amber-800/70',
                icon: <Clock className="w-5 h-5 sm:w-6 sm:h-6 text-[#D97706] dark:text-amber-400" strokeWidth={2.3} />,
              },
              {
                id: 'absent' as AttendanceFilterKey,
                label: 'Absent',
                count: dateSummary.absent,
                bg: 'from-[#FFE7EC] to-[#FFD0DC] dark:from-rose-950/75 dark:to-rose-900/45 border-rose-200/60 dark:border-rose-800/70',
                icon: (
                  <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#DC2626] text-white flex items-center justify-center shadow-xs">
                    <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" strokeWidth={3} />
                  </div>
                ),
              },
              {
                id: 'leave' as AttendanceFilterKey,
                label: 'Leave',
                count: dateSummary.leave,
                bg: 'from-[#F3E8FF] to-[#E5D2FF] dark:from-purple-950/75 dark:to-purple-900/45 border-purple-200/60 dark:border-purple-800/70',
                icon: <Umbrella className="w-5 h-5 sm:w-6 sm:h-6 text-[#9333EA] dark:text-purple-400" strokeWidth={2.2} />,
              },
            ].map((card) => {
              const selected = manualFilter === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() =>
                    setManualFilter((prev) => (prev === card.id && card.id !== 'all' ? 'all' : card.id))
                  }
                  className={`flex flex-col items-center justify-center text-center py-2.5 px-1 sm:py-3.5 sm:px-2 rounded-2xl border bg-gradient-to-b shadow-[0_3px_10px_rgba(15,23,42,0.04)] transition-all active:scale-95 min-h-[82px] sm:min-h-[96px] ${
                    card.bg
                  } ${
                    selected
                      ? 'ring-2 ring-[#0062E6] ring-offset-1 dark:ring-offset-slate-950 shadow-md'
                      : 'hover:brightness-[0.98]'
                  }`}
                >
                  <div className="mb-1">{card.icon}</div>
                  <div className="font-display tabular-nums text-lg sm:text-2xl font-extrabold text-[#0F1F3D] dark:text-white leading-none">
                    {card.count}
                  </div>
                  <div className="mt-1 text-[10px] sm:text-xs font-bold text-[#1E2E4D] dark:text-slate-200 leading-tight truncate max-w-full">
                    {card.label}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 4. Prominent Action Buttons: Mark Individual, Full Month / Days, Mark Remaining Present */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setIndividualModal({ open: true, mode: 'single' })}
              className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-3 min-h-[46px] rounded-full bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold shadow-[0_6px_16px_rgba(0,98,230,0.32)] hover:opacity-95 active:scale-[0.98] transition-all"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span className="truncate">Mark Individual</span>
            </button>
            <button
              type="button"
              onClick={() => setIndividualModal({ open: true, mode: 'full_month' })}
              className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-3 min-h-[46px] rounded-full bg-white dark:bg-slate-900 border border-[#C6DCF7] dark:border-slate-700 text-[#0052CC] dark:text-sky-300 text-xs sm:text-sm font-bold shadow-2xs hover:bg-blue-50/70 dark:hover:bg-slate-800 active:scale-[0.98] transition-all"
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span className="truncate">Mark Full Month / Days</span>
            </button>
            <button
              type="button"
              onClick={handleRequestBulkPresent}
              className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-3 min-h-[46px] rounded-full bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-xs sm:text-sm font-bold shadow-[0_6px_16px_rgba(20,150,66,0.28)] hover:opacity-95 active:scale-[0.98] transition-all"
            >
              <Check className="w-4 h-4 shrink-0" strokeWidth={2.8} />
              <span className="truncate">Mark Remaining Present</span>
            </button>
          </div>

          {/* 5. Shift Timing Mode + Grace Period + Settings Row */}
          <div className="flex items-stretch gap-2.5">
            <div className="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 sm:p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] space-y-2.5">
              <div className="grid grid-cols-12 gap-2.5 sm:gap-3 items-end">
                {/* Shift Timing Mode */}
                <div className="col-span-7 sm:col-span-7 min-w-0">
                  <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1 truncate">
                    Shift Timing Mode
                  </label>
                  <div className="relative">
                    <select
                      value={shiftPreset}
                      onChange={(e) =>
                        setShiftPreset(
                          e.target.value as 'employee_default' | 'general' | 'morning' | 'evening' | 'custom'
                        )
                      }
                      className="w-full appearance-none pl-3 pr-7 py-2 min-h-[38px] text-xs font-semibold text-[#0F1F3D] dark:text-white border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/60 dark:bg-slate-800 focus:outline-none focus:border-blue-400 truncate"
                    >
                      <option value="employee_default">Employee&apos;s Saved Shift</option>
                      <option value="general">General Shift ({settings.workStartTime}–{settings.workEndTime})</option>
                      <option value="morning">Morning Shift (09:00–18:00)</option>
                      <option value="evening">Evening Shift (13:00–22:00)</option>
                      <option value="custom">Custom Shift Timing</option>
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                {/* Grace Period */}
                <div className="col-span-5 sm:col-span-5 min-w-0 border-l border-slate-100 dark:border-slate-800 pl-2.5 sm:pl-3">
                  <div className="flex items-center gap-1 mb-1">
                    <span className="text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 truncate">
                      Grace Period
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowGraceTooltip((v) => !v)}
                      className="text-[#1A85FF] hover:text-[#0062E6] shrink-0"
                      aria-label="Grace period info"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="px-3 py-2 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 flex items-center text-xs font-bold text-[#0F1F3D] dark:text-white whitespace-nowrap tabular-nums">
                    {settings.gracePeriodMinutes} Minutes
                  </div>
                </div>
              </div>

              {showGraceTooltip && (
                <div className="text-[11px] text-blue-800 dark:text-blue-200 bg-blue-50/80 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-800/70 rounded-xl px-3 py-2">
                  Arrivals more than <strong>{settings.gracePeriodMinutes} minutes</strong> after shift start are automatically flagged as <strong>Late</strong>. Update this value anytime in Settings.
                </div>
              )}

              {shiftPreset !== 'employee_default' && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-end gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      Shift Start
                    </label>
                    <input
                      type="time"
                      value={manualShiftStart}
                      onChange={(e) => {
                        setManualShiftStart(e.target.value);
                        if (shiftPreset !== 'custom') setShiftPreset('custom');
                      }}
                      className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                      Shift End
                    </label>
                    <input
                      type="time"
                      value={manualShiftEnd}
                      onChange={(e) => {
                        setManualShiftEnd(e.target.value);
                        if (shiftPreset !== 'custom') setShiftPreset('custom');
                      }}
                      className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  {shiftPreset === 'custom' && (
                    <div className="flex-1 min-w-[120px]">
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                        Shift Label
                      </label>
                      <input
                        type="text"
                        maxLength={30}
                        value={customShiftLabel}
                        onChange={(e) => setCustomShiftLabel(e.target.value)}
                        placeholder="e.g. Night / Split"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  )}
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pb-1">
                    {computeShiftDurationHours(manualShiftStart, manualShiftEnd) ?? 0}h shift
                  </div>
                </div>
              )}
            </div>

            {/* Settings Quick Square Button */}
            <button
              type="button"
              onClick={() => {
                if (canOpenSettings) {
                  navigateTo('settings');
                } else {
                  notify('Only Super Admin or HR Admin can modify shift & grace period settings.', 'info');
                }
              }}
              className="w-[74px] sm:w-[88px] shrink-0 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_2px_10px_rgba(15,23,42,0.04)] flex flex-col items-center justify-center gap-1 px-2 hover:border-blue-300 dark:hover:border-blue-700 active:scale-95 transition-all"
            >
              <Settings className="w-5 h-5 text-[#1A85FF] dark:text-blue-400" strokeWidth={2.2} />
              <span className="text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200">Settings</span>
            </button>
          </div>

          {/* 6. Filter Bar Row (All Departments | All Shifts | Filter Funnel Button) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <select
                  aria-label="Filter by department"
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="w-full appearance-none pl-4 pr-8 py-2.5 min-h-[42px] text-xs font-bold text-[#0F1F3D] dark:text-white bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-full shadow-[0_2px_8px_rgba(15,23,42,0.04)] focus:outline-none focus:border-blue-400 truncate"
                >
                  <option value="all">All Departments</option>
                  {uniqueDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>

              <div className="relative flex-1 min-w-0">
                <select
                  aria-label="Filter by shift"
                  value={shiftFilter}
                  onChange={(e) => setShiftFilter(e.target.value)}
                  className="w-full appearance-none pl-4 pr-8 py-2.5 min-h-[42px] text-xs font-bold text-[#0F1F3D] dark:text-white bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-full shadow-[0_2px_8px_rgba(15,23,42,0.04)] focus:outline-none focus:border-blue-400 truncate"
                >
                  <option value="all">All Shifts</option>
                  {uniqueShifts.map((sh) => (
                    <option key={sh} value={sh}>
                      {sh}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>

              <button
                type="button"
                onClick={() => setShowStatusFilters((v) => !v)}
                aria-label="Toggle status filters"
                className={`relative w-[42px] h-[42px] rounded-full flex items-center justify-center shrink-0 border transition-all active:scale-95 ${
                  showStatusFilters || hasActiveFilters
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-[#1A85FF] text-[#0062E6] dark:text-blue-400 shadow-xs'
                    : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 text-[#0062E6] dark:text-blue-400 shadow-[0_2px_8px_rgba(15,23,42,0.04)]'
                }`}
              >
                <Filter className="w-4 h-4" />
                {hasActiveFilters && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#0062E6]" />
                )}
              </button>
            </div>

            {showStatusFilters && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 flex flex-wrap items-center gap-1.5 shadow-xs">
                {(
                  [
                    { id: 'all', label: `All (${activeEmployees.length})` },
                    { id: 'present', label: `Present (${dateSummary.present})` },
                    { id: 'late', label: `Late (${dateSummary.late})` },
                    { id: 'absent', label: `Absent (${dateSummary.absent})` },
                    { id: 'leave', label: `Leave (${dateSummary.leave})` },
                    { id: 'half_day', label: 'Half Day' },
                    { id: 'unmarked', label: `Unmarked (${dateSummary.unmarked})` },
                  ] as { id: AttendanceFilterKey; label: string }[]
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setManualFilter(chip.id)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all ${
                      manualFilter === chip.id
                        ? 'bg-[#0062E6] text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualFilter('all');
                      setDepartmentFilter('all');
                      setShiftFilter('all');
                    }}
                    className="ml-auto px-2.5 py-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 7. Section Header + List / Grid Segmented Toggle */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <List className="w-5 h-5 text-[#0F1F3D] dark:text-white shrink-0" strokeWidth={2.4} />
              <h2 className="font-display font-extrabold text-[15px] sm:text-base text-[#0F1F3D] dark:text-white truncate">
                Employee Attendance ({filteredManualEmployees.length})
              </h2>
            </div>

            <div className="inline-flex items-center p-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_8px_rgba(15,23,42,0.04)] shrink-0">
              <button
                type="button"
                aria-label="List view"
                onClick={() => setRegisterViewMode('list')}
                className={`px-3 py-1.5 rounded-full inline-flex items-center justify-center transition-all ${
                  registerViewMode === 'list'
                    ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setRegisterViewMode('grid')}
                className={`px-3 py-1.5 rounded-full inline-flex items-center justify-center transition-all ${
                  registerViewMode === 'grid'
                    ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 8. Individual Employee Attendance Cards (List & Grid Modes) */}
          {filteredManualEmployees.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl py-10 px-5 text-center shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {activeEmployees.length === 0
                  ? 'No active employees registered yet.'
                  : 'No employees match the active filters.'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {activeEmployees.length === 0
                  ? 'Add employees first from the Employees tab to mark daily attendance.'
                  : `Showing 0 staff for ${formatAttendanceHeaderDate(selectedDate)}.`}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setManualFilter('all');
                    setDepartmentFilter('all');
                    setShiftFilter('all');
                  }}
                  className="mt-3 px-4 py-2 rounded-full bg-blue-50 dark:bg-blue-950/60 text-xs font-bold text-[#0062E6] dark:text-blue-400 hover:bg-blue-100 transition-colors"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : registerViewMode === 'list' ? (
            <div className="space-y-2.5">
              {filteredManualEmployees.map((emp, idx) => {
                const rec = dateRecordsByEmp.get(emp.id);
                const visuals = getEmployeeCardVisuals(rec);
                const shiftStart = emp.shiftStartTime || settings.workStartTime || '09:30';
                const shiftEnd = emp.shiftEndTime || settings.workEndTime || '18:30';
                const avatarGrad = AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
                const formattedIn = formatTime12Hr(rec?.checkInTime);

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setIndividualModal({ open: true, employee: emp })}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl px-3 py-3 sm:px-4 sm:py-3.5 shadow-[0_3px_14px_rgba(15,23,42,0.05)] hover:shadow-[0_6px_20px_rgba(15,23,42,0.08)] hover:border-blue-200 dark:hover:border-blue-800/80 flex items-center justify-between gap-2.5 sm:gap-4 text-left transition-all active:scale-[0.99]"
                  >
                    {/* Left Accent Pill + Avatar + Employee Details */}
                    <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                      <span
                        className={`w-1.5 self-stretch min-h-[52px] rounded-full shrink-0 ${visuals.accentBar}`}
                        aria-hidden="true"
                      />

                      {emp.photoUrl ? (
                        <img
                          src={emp.photoUrl}
                          alt={emp.fullName}
                          className="w-12 h-12 rounded-full object-cover border-2 border-slate-100 dark:border-slate-700 shadow-xs shrink-0"
                        />
                      ) : (
                        <div
                          className={`w-12 h-12 rounded-full bg-gradient-to-br ${avatarGrad} text-white font-display font-extrabold text-sm flex items-center justify-center shadow-xs shrink-0`}
                        >
                          {getInitials(emp.fullName)}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="font-display font-extrabold text-[15px] text-[#0F1F3D] dark:text-white truncate leading-snug">
                          {emp.fullName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                          {emp.employeeCode} · {emp.designation || emp.department || 'Staff'}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#1A85FF] shrink-0" />
                          <span>
                            {shiftStart} – {shiftEnd}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right Status Badge + Check-In Time + Disclosure Chevron */}
                    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                      <div className="flex flex-col items-end">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${visuals.pillBg}`}
                        >
                          {visuals.icon}
                          <span>{visuals.label}</span>
                        </span>
                        {formattedIn && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F1F3D] dark:text-slate-200 tabular-nums whitespace-nowrap">
                            <ArrowLeftRight className="w-3 h-3 text-[#1A85FF] shrink-0" />
                            <span>In: {formattedIn}</span>
                          </div>
                        )}
                      </div>
                      <ChevronRight className="w-5 h-5 text-[#0F1F3D] dark:text-slate-400 shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
              {filteredManualEmployees.map((emp, idx) => {
                const rec = dateRecordsByEmp.get(emp.id);
                const visuals = getEmployeeCardVisuals(rec);
                const shiftStart = emp.shiftStartTime || settings.workStartTime || '09:30';
                const shiftEnd = emp.shiftEndTime || settings.workEndTime || '18:30';
                const avatarGrad = AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
                const formattedIn = formatTime12Hr(rec?.checkInTime);

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setIndividualModal({ open: true, employee: emp })}
                    className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5 shadow-[0_3px_14px_rgba(15,23,42,0.05)] hover:shadow-[0_6px_18px_rgba(15,23,42,0.08)] hover:border-blue-200 dark:hover:border-blue-800/80 flex flex-col items-center text-center transition-all active:scale-[0.98]"
                  >
                    <div className="relative">
                      {emp.photoUrl ? (
                        <img
                          src={emp.photoUrl}
                          alt={emp.fullName}
                          className="w-12 h-12 rounded-full object-cover border-2 border-slate-100 dark:border-slate-700 shadow-xs"
                        />
                      ) : (
                        <div
                          className={`w-12 h-12 rounded-full bg-gradient-to-br ${avatarGrad} text-white font-display font-extrabold text-sm flex items-center justify-center shadow-xs`}
                        >
                          {getInitials(emp.fullName)}
                        </div>
                      )}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900 ${visuals.accentBar}`}
                      />
                    </div>

                    <div className="mt-2 font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white truncate w-full">
                      {emp.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate w-full">
                      {emp.employeeCode} · {emp.designation || emp.department || 'Staff'}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3 text-[#1A85FF]" />
                      {shiftStart}–{shiftEnd}
                    </div>

                    <span
                      className={`mt-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${visuals.pillBg}`}
                    >
                      {visuals.icon}
                      <span>{visuals.label}</span>
                    </span>

                    {formattedIn && (
                      <div className="mt-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        In: {formattedIn}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Confirmation Modal for Mark Remaining Present (portaled above bottom nav) */}
          {confirmBulkOpen &&
            createPortal(
              <div
                className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
                onClick={() => {
                  if (!bulkSaving) setConfirmBulkOpen(false);
                }}
              >
                <div
                  className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                          Mark Remaining Present?
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatAttendanceHeaderDate(selectedDate)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={bulkSaving}
                      onClick={() => setConfirmBulkOpen(false)}
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                      aria-label="Close confirmation"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    This will mark{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {dateSummary.unmarked} unmarked employee{dateSummary.unmarked === 1 ? '' : 's'}
                    </strong>{' '}
                    as <strong>Present</strong> using{' '}
                    <strong>
                      {shiftPreset === 'employee_default'
                        ? "each employee's saved shift"
                        : `${manualShiftStart}–${manualShiftEnd}`}
                    </strong>
                    . Already-marked attendance records will not be overwritten.
                  </p>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={bulkSaving}
                      onClick={() => setConfirmBulkOpen(false)}
                      className="min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={bulkSaving}
                      onClick={() => void handleMarkAllRemainingPresent()}
                      className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-xs sm:text-sm font-bold shadow-md hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
                    >
                      {bulkSaving ? 'Marking...' : `Confirm & Mark (${dateSummary.unmarked})`}
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )}
        </div>
      )}

      {/* B. MOBILE ATTENDANCE */}
      {subTab === 'mobile' && (
        <MobilePunchPanel
          canManage={canManage}
          activeEmployees={activeEmployees}
          selectedEmpId={selectedEmpId}
          onSelectEmpId={setSelectedEmpId}
          activeEmployee={activeEmployee}
          todayISO={todayISO}
          todayEmpRecord={todayEmpRecord}
          attendance={attendance}
          onPunch={(action) => performPunch('mobile', action)}
        />
      )}

      {/* C. GPS GEOFENCED ATTENDANCE */}
      {subTab === 'gps' && (
        <GpsAttendancePanel
          canManage={canManage}
          activeEmployees={activeEmployees}
          selectedEmpId={selectedEmpId}
          onSelectEmpId={setSelectedEmpId}
          activeEmployee={activeEmployee}
          settings={settings}
          todayEmpRecord={todayEmpRecord}
          attendance={attendance}
          flaggedGpsRecords={flaggedGpsRecords}
          blockedAttempts={blockedGpsAttempts}
          gpsLoading={gpsLoading}
          gpsSnapshot={gpsSnapshot}
          gpsErrorMsg={gpsErrorMsg}
          onVerifyLocation={verifyCurrentGps}
          onGpsPunch={handleGpsPunch}
          onOpenLocationSettings={
            can('manage_settings') ? () => navigateTo('settings') : undefined
          }
        />
      )}

      {/* D. DAILY ROTATING QR CODE ATTENDANCE */}
      {subTab === 'qr' && (
        <QrAttendancePanel
          canManage={canManage}
          activeEmployees={activeEmployees}
          selectedEmpId={selectedEmpId}
          onSelectEmpId={setSelectedEmpId}
          activeEmployee={activeEmployee}
          settings={settings}
          todayISO={todayISO}
          todayEmpRecord={todayEmpRecord}
          onQrVerifiedPunch={(action, tokenUsed) =>
            performPunch('qr', action, { qrTokenUsed: tokenUsed })
          }
          onNotify={notify}
        />
      )}

      {/* E. BIOMETRIC CSV / EXCEL IMPORT */}
      {subTab === 'biometric' && canManage && (
        <BiometricImportPanel
          employees={employees}
          attendance={attendance}
          auditLogs={auditLogs}
          settings={settings}
          markedBy={currentUserProfile?.displayName || 'Admin'}
          adminEmails={getAdminEmailsList()}
          onCommitImport={commitBiometricImport}
          onNotify={notify}
        />
      )}

      {/* F. CORRECTIONS & MISSING CHECK-OUT ALERTS */}
      {subTab === 'corrections' && (
        <AttendanceCorrectionsPanel
          canManage={canManage}
          activeEmployees={activeEmployees}
          allEmployees={employees}
          selectedEmpId={selectedEmpId}
          onSelectEmpId={setSelectedEmpId}
          activeEmployee={activeEmployee}
          corrections={corrections}
          missingCheckoutRecords={missingCheckoutRecords}
          settings={settings}
          todayISO={todayISO}
          statusOptions={STATUS_OPTIONS}
          onSubmitCorrection={submitCorrection}
          onReviewCorrection={reviewCorrection}
          onCloseMissingCheckout={closeMissingCheckout}
          onNotify={notify}
        />
      )}

      {/* Individual / Full-Month / Multi-Day Attendance Marking Modal */}
      {individualModal.open && canManage && (
        <IndividualAttendanceModal
          initialEmployee={individualModal.employee}
          initialDate={selectedDate}
          initialMode={individualModal.mode || 'single'}
          onClose={() => setIndividualModal({ open: false })}
        />
      )}
    </div>
  );
};
