import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Gift,
  HeartPulse,
  Umbrella,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AttendanceRecord, AttendanceStatus, Employee } from '../../types/models';
import {
  addDaysISO,
  calculateAttendanceMetrics,
  diffDaysISO,
  formatDateDDMMYYYY,
  formatShortDate,
  getCurrentMonthYYYYMM,
  getCurrentTimeHHMM,
  getDaysInMonth,
  getMonthLabel,
  getSelectableEmployeePayrollCycles,
  getTodayISO,
} from '../../utils/calculations';

export type IndividualAttendanceMode = 'single' | 'full_month' | 'date_range';

interface IndividualAttendanceModalProps {
  /** Pre-selected employee (when opened from an employee card or Employee Profile) */
  initialEmployee?: Employee;
  /** Lock the employee selector when opened from a specific employee's profile */
  lockEmployee?: boolean;
  /** Default date to mark (YYYY-MM-DD) */
  initialDate?: string;
  /** Default marking mode */
  initialMode?: IndividualAttendanceMode;
  onClose: () => void;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STATUS_TILES: Array<{
  value: AttendanceStatus;
  label: string;
  sublabel: string;
  shortCode: string;
  activeClass: string;
  idleClass: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    value: 'present',
    label: 'Present',
    sublabel: 'Full day',
    shortCode: 'P',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
    idleClass:
      'bg-[#E5FAEC] dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100',
    icon: CheckCircle2,
  },
  {
    value: 'half_day',
    label: 'Half Day',
    sublabel: '0.5 day',
    shortCode: 'HD',
    activeClass: 'bg-orange-500 text-white border-orange-500 shadow-sm',
    idleClass:
      'bg-[#FFF3DC] dark:bg-orange-950/50 text-orange-800 dark:text-orange-200 border-orange-200 dark:border-orange-800 hover:bg-orange-100',
    icon: Clock,
  },
  {
    value: 'absent',
    label: 'Absent',
    sublabel: 'Unpaid',
    shortCode: 'A',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
    idleClass:
      'bg-[#FFE4EA] dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800 hover:bg-rose-100',
    icon: XCircle,
  },
  {
    value: 'paid_leave',
    label: 'Paid Leave',
    sublabel: 'Paid off',
    shortCode: 'PL',
    activeClass: 'bg-purple-600 text-white border-purple-600 shadow-sm',
    idleClass:
      'bg-[#EFE5FF] dark:bg-purple-950/50 text-purple-800 dark:text-purple-200 border-purple-200 dark:border-purple-800 hover:bg-purple-100',
    icon: Umbrella,
  },
  {
    value: 'medical_leave',
    label: 'Medical Leave',
    sublabel: 'Paid medical',
    shortCode: 'ML',
    activeClass: 'bg-teal-600 text-white border-teal-600 shadow-sm',
    idleClass:
      'bg-[#DFFAF5] dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-800 hover:bg-teal-100',
    icon: HeartPulse,
  },
  {
    value: 'unpaid_leave',
    label: 'Unpaid Leave',
    sublabel: 'Loss of pay',
    shortCode: 'UL',
    activeClass: 'bg-pink-600 text-white border-pink-600 shadow-sm',
    idleClass:
      'bg-[#FFE8F3] dark:bg-pink-950/50 text-pink-800 dark:text-pink-200 border-pink-200 dark:border-pink-800 hover:bg-pink-100',
    icon: Umbrella,
  },
  {
    value: 'weekly_off',
    label: 'Weekly Off',
    sublabel: 'Scheduled off',
    shortCode: 'WO',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm',
    idleClass:
      'bg-[#E4F3FF] dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800 hover:bg-sky-100',
    icon: Coffee,
  },
  {
    value: 'holiday',
    label: 'Holiday',
    sublabel: 'Public holiday',
    shortCode: 'HL',
    activeClass: 'bg-amber-600 text-white border-amber-600 shadow-sm',
    idleClass:
      'bg-[#FFF6CC] dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800 hover:bg-amber-100',
    icon: Gift,
  },
];

function shiftMonthYYYYMM(yyyymm: string, delta: number): string {
  const [y, m] = yyyymm.split('-').map(Number);
  if (!y || !m) return getCurrentMonthYYYYMM();
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

function getShortMonthChip(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number);
  if (!y || !m) return yyyymm;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function getWeekdayIndexUTC(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function getStatusShortCode(st: AttendanceStatus): string {
  return STATUS_TILES.find((t) => t.value === st)?.shortCode || '?';
}

export const IndividualAttendanceModal: React.FC<IndividualAttendanceModalProps> = ({
  initialEmployee,
  lockEmployee = false,
  initialDate,
  initialMode = 'single',
  onClose,
}) => {
  const {
    employees,
    attendance,
    settings,
    currentUserProfile,
    saveAttendance,
    saveBulkAttendance,
    notify,
    getAdminEmailsList,
  } = useApp();

  const todayISO = getTodayISO();
  const defaultDate = initialDate || todayISO;

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'active')
        .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode)),
    [employees]
  );

  const [mode, setMode] = useState<IndividualAttendanceMode>(initialMode);
  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    initialEmployee?.id || activeEmployees[0]?.id || ''
  );

  // Single day state
  const [date, setDate] = useState<string>(defaultDate);

  // Full month state
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultDate.slice(0, 7));

  // Few days / custom range state
  const [rangeStart, setRangeStart] = useState<string>(() => addDaysISO(defaultDate, -6));
  const [rangeEnd, setRangeEnd] = useState<string>(defaultDate);

  // Bulk options
  const [autoWeeklyOff, setAutoWeeklyOff] = useState<boolean>(true);
  const [overwriteExisting, setOverwriteExisting] = useState<boolean>(false);
  const [skipFutureDates, setSkipFutureDates] = useState<boolean>(true);
  const [excludedDates, setExcludedDates] = useState<Set<string>>(() => new Set());

  const employee = useMemo(
    () =>
      employees.find((e) => e.id === selectedEmpId) ||
      initialEmployee ||
      activeEmployees[0] ||
      null,
    [employees, selectedEmpId, initialEmployee, activeEmployees]
  );

  // Existing attendance lookup for the chosen employee
  const empAttendanceByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    if (!employee) return map;
    attendance.forEach((a) => {
      if (a.employeeId === employee.id) {
        map.set(a.date, a);
      }
    });
    return map;
  }, [attendance, employee]);

  const existingRecord = useMemo(
    () => (employee ? empAttendanceByDate.get(date) || null : null),
    [empAttendanceByDate, employee, date]
  );

  const [status, setStatus] = useState<AttendanceStatus>(
    existingRecord?.status || 'present'
  );
  const [checkInTime, setCheckInTime] = useState<string>(
    existingRecord?.checkInTime ||
      employee?.shiftStartTime ||
      settings.workStartTime ||
      '09:30'
  );
  const [checkOutTime, setCheckOutTime] = useState<string>(
    existingRecord?.checkOutTime ||
      employee?.shiftEndTime ||
      settings.workEndTime ||
      '18:30'
  );
  const [notes, setNotes] = useState<string>(existingRecord?.notes || '');
  const [saving, setSaving] = useState(false);

  // Sync form fields whenever employee or date changes in single mode
  useEffect(() => {
    if (!employee) return;
    if (mode === 'single') {
      if (existingRecord) {
        setStatus(existingRecord.status);
        setCheckInTime(existingRecord.checkInTime || '');
        setCheckOutTime(existingRecord.checkOutTime || '');
        setNotes(existingRecord.notes || '');
      } else {
        setStatus('present');
        setCheckInTime(employee.shiftStartTime || settings.workStartTime || '09:30');
        setCheckOutTime(employee.shiftEndTime || settings.workEndTime || '18:30');
        setNotes('');
      }
    } else {
      setCheckInTime(employee.shiftStartTime || settings.workStartTime || '09:30');
      setCheckOutTime(employee.shiftEndTime || settings.workEndTime || '18:30');
    }
  }, [
    employee?.id,
    date,
    mode,
    existingRecord?.id,
    existingRecord?.clientUpdatedAt,
    settings.workStartTime,
    settings.workEndTime,
  ]);

  // Reset manually excluded dates when switching employee, month, range, or mode
  useEffect(() => {
    setExcludedDates(new Set());
  }, [selectedEmpId, selectedMonth, rangeStart, rangeEnd, mode]);

  const isWorkingStatus = status === 'present' || status === 'half_day';

  const publicHolidayMap = useMemo(() => {
    const map = new Map<string, string>();
    (settings.publicHolidays || []).forEach((h) => {
      if (h.date) map.set(h.date.slice(0, 10), h.name || 'Holiday');
    });
    return map;
  }, [settings.publicHolidays]);

  const employeeWeeklyOffIndex = useMemo(() => {
    const raw = (employee?.weeklyOff || '').trim().toLowerCase();
    const idx = WEEKDAY_NAMES.findIndex((d) => d.toLowerCase() === raw);
    if (idx >= 0) return idx;
    if (settings.weeklyOffDays && settings.weeklyOffDays.length > 0) {
      return settings.weeklyOffDays[0];
    }
    return 0; // Sunday
  }, [employee?.weeklyOff, settings.weeklyOffDays]);

  const employeeWeeklyOffName = WEEKDAY_NAMES[employeeWeeklyOffIndex] || 'Sunday';

  // Recent 5 months quick chips (4 prior months + current month)
  const quickMonths = useMemo(() => {
    const cur = getCurrentMonthYYYYMM();
    return [-4, -3, -2, -1, 0].map((offset) => shiftMonthYYYYMM(cur, offset));
  }, []);

  // Joining-date cycle presets for Few Days mode
  const joiningCyclePresets = useMemo(() => {
    if (!employee?.joiningDate) return null;
    const cycles = getSelectableEmployeePayrollCycles(
      employee.joiningDate,
      { ...settings, payrollCycleMode: 'joining_date' },
      todayISO,
      3
    );
    const curIdx = cycles.findIndex((c) => c.isCurrent);
    const effIdx = curIdx >= 0 ? curIdx : cycles.length - 1;
    return {
      current: cycles[effIdx] || null,
      previous: effIdx > 0 ? cycles[effIdx - 1] : null,
    };
  }, [employee?.joiningDate, settings, todayISO]);

  // All dates in the active bulk span (Full Month or Few Days range)
  const bulkDates = useMemo(() => {
    if (mode === 'full_month') {
      const daysCount = getDaysInMonth(selectedMonth);
      const list: string[] = [];
      for (let d = 1; d <= daysCount; d++) {
        list.push(`${selectedMonth}-${String(d).padStart(2, '0')}`);
      }
      return list;
    }
    if (mode === 'date_range') {
      if (!rangeStart || !rangeEnd) return [];
      const start = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
      const end = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
      const span = diffDaysISO(start, end);
      if (span < 0) return [];
      const cappedSpan = Math.min(span, 61); // up to 62 days at once
      const list: string[] = [];
      for (let i = 0; i <= cappedSpan; i++) {
        list.push(addDaysISO(start, i));
      }
      return list;
    }
    return [];
  }, [mode, selectedMonth, rangeStart, rangeEnd]);

  const rangeWasCapped = useMemo(() => {
    if (mode !== 'date_range' || !rangeStart || !rangeEnd) return false;
    const start = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
    const end = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
    return diffDaysISO(start, end) > 61;
  }, [mode, rangeStart, rangeEnd]);

  const spanIncludesFuture = useMemo(
    () => bulkDates.some((d) => d > todayISO),
    [bulkDates, todayISO]
  );

  // Compute per-day bulk plan
  const bulkPlan = useMemo(() => {
    const items = bulkDates.map((isoDate) => {
      const existing = empAttendanceByDate.get(isoDate) || null;
      const isFuture = isoDate > todayISO;
      const isExcluded = excludedDates.has(isoDate);
      const weekdayIdx = getWeekdayIndexUTC(isoDate);
      const isWeeklyOff = weekdayIdx === employeeWeeklyOffIndex;
      const holidayName = publicHolidayMap.get(isoDate) || '';

      let skipReason: '' | 'excluded' | 'future' | 'already_marked' = '';
      if (isExcluded) {
        skipReason = 'excluded';
      } else if (skipFutureDates && isFuture) {
        skipReason = 'future';
      } else if (existing && !overwriteExisting) {
        skipReason = 'already_marked';
      }

      let targetStatus: AttendanceStatus = status;
      if (autoWeeklyOff && status === 'present') {
        if (holidayName) {
          targetStatus = 'holiday';
        } else if (isWeeklyOff) {
          targetStatus = 'weekly_off';
        }
      }

      return {
        isoDate,
        dayNum: Number(isoDate.slice(8, 10)),
        weekdayIdx,
        existing,
        isFuture,
        isExcluded,
        isWeeklyOff,
        holidayName,
        skipReason,
        willMark: skipReason === '',
        targetStatus,
      };
    });

    const toMark = items.filter((i) => i.willMark);
    const primaryCount = toMark.filter((i) => i.targetStatus === status).length;
    const weeklyOffCount = toMark.filter(
      (i) => i.targetStatus === 'weekly_off' && status !== 'weekly_off'
    ).length;
    const holidayCount = toMark.filter(
      (i) => i.targetStatus === 'holiday' && status !== 'holiday'
    ).length;
    const skippedExistingCount = items.filter((i) => i.skipReason === 'already_marked').length;
    const skippedFutureCount = items.filter((i) => i.skipReason === 'future').length;
    const excludedCount = items.filter((i) => i.skipReason === 'excluded').length;

    return {
      items,
      toMark,
      primaryCount,
      weeklyOffCount,
      holidayCount,
      skippedExistingCount,
      skippedFutureCount,
      excludedCount,
    };
  }, [
    bulkDates,
    empAttendanceByDate,
    todayISO,
    excludedDates,
    employeeWeeklyOffIndex,
    publicHolidayMap,
    skipFutureDates,
    overwriteExisting,
    autoWeeklyOff,
    status,
  ]);

  const monthLeadingBlanks = useMemo(() => {
    if (mode !== 'full_month' || bulkDates.length === 0) return 0;
    return getWeekdayIndexUTC(bulkDates[0]);
  }, [mode, bulkDates]);

  const liveMetrics = useMemo(() => {
    if (!employee) return null;
    return calculateAttendanceMetrics({
      checkInTime: isWorkingStatus ? checkInTime : '',
      checkOutTime: isWorkingStatus ? checkOutTime : '',
      employee,
      settings,
      statusOverride: status,
    });
  }, [employee, isWorkingStatus, checkInTime, checkOutTime, settings, status]);

  const handleSelectStatus = (nextStatus: AttendanceStatus) => {
    setStatus(nextStatus);
    if ((nextStatus === 'present' || nextStatus === 'half_day') && employee) {
      if (!checkInTime) {
        setCheckInTime(employee.shiftStartTime || settings.workStartTime || '09:30');
      }
      if (!checkOutTime) {
        setCheckOutTime(employee.shiftEndTime || settings.workEndTime || '18:30');
      }
    }
  };

  const toggleExcludeDate = (isoDate: string) => {
    setExcludedDates((prev) => {
      const next = new Set(prev);
      if (next.has(isoDate)) next.delete(isoDate);
      else next.add(isoDate);
      return next;
    });
  };

  const buildRecordForDay = (
    emp: Employee,
    isoDate: string,
    dayStatus: AttendanceStatus,
    existing: AttendanceRecord | null,
    nowTs: number,
    adminEmails: string[]
  ): AttendanceRecord => {
    const working = dayStatus === 'present' || dayStatus === 'half_day';
    const effectiveIn = working ? checkInTime : '';
    const effectiveOut = working ? checkOutTime : '';
    const metrics = calculateAttendanceMetrics({
      checkInTime: effectiveIn,
      checkOutTime: effectiveOut,
      employee: emp,
      settings,
      statusOverride: dayStatus,
    });

    return {
      id: `${emp.id}_${isoDate}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeUid: emp.employeeUid || '',
      date: isoDate,
      status: dayStatus,
      method: existing?.method || 'manual',
      shiftName:
        existing?.shiftName ||
        `Shift (${emp.shiftStartTime || settings.workStartTime}–${
          emp.shiftEndTime || settings.workEndTime
        })`.slice(0, 50),
      checkInTime: effectiveIn,
      checkOutTime: effectiveOut,
      workHours: metrics.workHours,
      isLate: metrics.isLate,
      lateMinutes: metrics.lateMinutes,
      isEarlyDeparture: metrics.isEarlyDeparture,
      earlyDepartureMinutes: metrics.earlyDepartureMinutes,
      overtimeHours: metrics.overtimeHours,
      missingCheckOut: metrics.missingCheckOut,
      checkInLat: existing?.checkInLat || 0,
      checkInLng: existing?.checkInLng || 0,
      checkOutLat: existing?.checkOutLat || 0,
      checkOutLng: existing?.checkOutLng || 0,
      distanceMeters: existing?.distanceMeters || 0,
      locationSuspicious: existing?.locationSuspicious || false,
      suspiciousReason: existing?.suspiciousReason || '',
      qrTokenUsed: existing?.qrTokenUsed || '',
      notes: notes.trim().slice(0, 300),
      markedBy: currentUserProfile?.displayName || 'Admin',
      adminEmails,
      clientUpdatedAt: nowTs,
    };
  };

  const commitBulkSave = async (advanceToNextMonth: boolean) => {
    if (!employee || saving) return;
    if (bulkPlan.toMark.length === 0) {
      notify(
        'No days selected to mark. Enable "Overwrite already marked days" or adjust your selection.',
        'info'
      );
      return;
    }

    setSaving(true);
    try {
      const nowTs = Date.now();
      const adminEmails = getAdminEmailsList();
      const records: AttendanceRecord[] = bulkPlan.toMark.map((item) =>
        buildRecordForDay(
          employee,
          item.isoDate,
          item.targetStatus,
          item.existing,
          nowTs,
          adminEmails
        )
      );

      const periodDesc =
        mode === 'full_month'
          ? getMonthLabel(selectedMonth)
          : `${formatShortDate(bulkDates[0])} – ${formatShortDate(bulkDates[bulkDates.length - 1])}`;

      await saveBulkAttendance(
        records,
        `Bulk marked ${records.length} day(s) for ${employee.fullName} (${periodDesc})`
      );

      if (advanceToNextMonth && mode === 'full_month') {
        const nextMonth = shiftMonthYYYYMM(selectedMonth, 1);
        setSelectedMonth(nextMonth);
        setExcludedDates(new Set());
        notify(
          `Saved ${records.length} days for ${getMonthLabel(selectedMonth)}. Ready for ${getMonthLabel(nextMonth)}.`,
          'success'
        );
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee || saving) return;

    if (mode !== 'single') {
      await commitBulkSave(false);
      return;
    }

    setSaving(true);
    try {
      const rec = buildRecordForDay(
        employee,
        date,
        status,
        existingRecord,
        Date.now(),
        getAdminEmailsList()
      );
      await saveAttendance(rec);
      const label = STATUS_TILES.find((t) => t.value === status)?.label || status;
      notify(`Marked ${employee.fullName} as ${label} for ${formatDateDDMMYYYY(date)}.`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const activeStatusLabel = STATUS_TILES.find((t) => t.value === status)?.label || status;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-slate-950/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 overflow-y-auto"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Blue Branded Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              {mode === 'full_month' ? (
                <CalendarDays className="w-5 h-5" />
              ) : mode === 'date_range' ? (
                <CalendarRange className="w-5 h-5" />
              ) : (
                <UserCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base leading-tight truncate">
                {mode === 'full_month'
                  ? 'Mark Full Month Attendance'
                  : mode === 'date_range'
                  ? 'Mark Multiple Days'
                  : 'Mark Individual Attendance'}
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                {employee
                  ? `${employee.fullName} (${employee.employeeCode}) · Shift ${employee.shiftStartTime}–${employee.shiftEndTime}`
                  : 'Select an employee and status'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0"
            aria-label="Close attendance modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher Bar */}
        <div className="px-5 pt-3.5 pb-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 shrink-0">
          <div
            role="tablist"
            aria-label="Attendance marking mode"
            className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800"
          >
            {(
              [
                { id: 'single', label: 'Single Day', icon: Calendar },
                { id: 'full_month', label: 'Full Month', icon: CalendarDays },
                { id: 'date_range', label: 'Few Days', icon: CalendarRange },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMode(tab.id)}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Employee Selector */}
          <div className={mode === 'single' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3'}>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Employee *
              </label>
              {lockEmployee && employee ? (
                <div className="px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white truncate">
                  {employee.employeeCode} — {employee.fullName}
                </div>
              ) : (
                <select
                  required
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[42px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold outline-none focus:border-[#0062E6]"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.fullName} ({emp.department})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {mode === 'single' && (
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Attendance Date *
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 min-h-[42px] font-mono font-semibold rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* SINGLE DAY: Existing record indicator */}
          {mode === 'single' && existingRecord && (
            <div className="rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800 px-3.5 py-2 text-[11px] font-semibold text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
              <span>
                Currently marked:{' '}
                <strong className="capitalize">{existingRecord.status.replace('_', ' ')}</strong>
                {existingRecord.checkInTime ? ` · In ${existingRecord.checkInTime}` : ''}
                {existingRecord.checkOutTime ? ` · Out ${existingRecord.checkOutTime}` : ''}
              </span>
              <span className="text-[10px] opacity-80 shrink-0">Editing updates record</span>
            </div>
          )}

          {/* FULL MONTH MODE: Month Picker + Quick Month Chips + Interactive Calendar */}
          {mode === 'full_month' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-slate-800 dark:text-slate-100">
                  Select Month
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedMonth((m) => shiftMonthYYYYMM(m, -1))}
                    aria-label="Previous month"
                    className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                    aria-label="Select month to mark"
                    className="px-2.5 py-1.5 min-h-[34px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white text-xs outline-none focus:border-[#0062E6]"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedMonth((m) => shiftMonthYYYYMM(m, 1))}
                    aria-label="Next month"
                    className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Quick Month Jump Buttons (e.g., Aug / Sep / Oct / Nov / Dec) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {quickMonths.map((ym) => {
                  const active = selectedMonth === ym;
                  return (
                    <button
                      key={ym}
                      type="button"
                      onClick={() => setSelectedMonth(ym)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 border ${
                        active
                          ? 'bg-[#0062E6] text-white border-[#0062E6]'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                      }`}
                    >
                      {getShortMonthChip(ym)}
                    </button>
                  );
                })}
              </div>

              {/* Interactive Month Calendar Grid (Tap any day to exclude/include) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Tap any date to exclude / include it</span>
                  {excludedDates.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setExcludedDates(new Set())}
                      className="font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                    >
                      Include all ({excludedDates.size} excluded)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAY_SHORT.map((wd) => (
                    <div
                      key={wd}
                      className="text-[10px] font-bold text-slate-400 dark:text-slate-500 py-0.5"
                    >
                      {wd}
                    </div>
                  ))}
                  {Array.from({ length: monthLeadingBlanks }).map((_, idx) => (
                    <div key={`blank-${idx}`} />
                  ))}
                  {bulkPlan.items.map((item) => {
                    const cellStyle = item.isExcluded
                      ? 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 border-dashed border-slate-300 dark:border-slate-700 line-through'
                      : !item.willMark
                      ? 'bg-slate-100/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      : item.targetStatus === 'weekly_off'
                      ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800'
                      : item.targetStatus === 'holiday'
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800'
                      : item.targetStatus === 'absent'
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800';

                    const tagText = item.isExcluded
                      ? 'Skip'
                      : item.skipReason === 'future'
                      ? 'Fut'
                      : item.skipReason === 'already_marked' && item.existing
                      ? getStatusShortCode(item.existing.status)
                      : getStatusShortCode(item.targetStatus);

                    return (
                      <button
                        key={item.isoDate}
                        type="button"
                        onClick={() => toggleExcludeDate(item.isoDate)}
                        title={`${formatDateDDMMYYYY(item.isoDate)}${
                          item.existing ? ` (Currently: ${item.existing.status.replace('_', ' ')})` : ''
                        }${item.holidayName ? ` · ${item.holidayName}` : ''}`}
                        className={`min-h-[38px] rounded-xl border flex flex-col items-center justify-center py-0.5 transition-all active:scale-95 tabular-nums ${cellStyle}`}
                      >
                        <span className="text-[11px] font-extrabold leading-none">
                          {item.dayNum}
                        </span>
                        <span className="text-[9px] font-semibold leading-tight opacity-85 mt-0.5">
                          {tagText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* FEW DAYS / CUSTOM DATE RANGE MODE */}
          {mode === 'date_range' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={rangeStart}
                    onChange={(e) => e.target.value && setRangeStart(e.target.value)}
                    className="w-full px-2.5 py-2 min-h-[40px] font-mono text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={rangeEnd}
                    onChange={(e) => e.target.value && setRangeEnd(e.target.value)}
                    className="w-full px-2.5 py-2 min-h-[40px] font-mono text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                  />
                </div>
              </div>

              {/* Quick Range Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRangeStart(addDaysISO(todayISO, -6));
                    setRangeEnd(todayISO);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-blue-400"
                >
                  Last 7 Days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ym = todayISO.slice(0, 7);
                    setRangeStart(`${ym}-01`);
                    setRangeEnd(`${ym}-15`);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-blue-400"
                >
                  1st–15th
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ym = todayISO.slice(0, 7);
                    const lastDay = getDaysInMonth(ym);
                    setRangeStart(`${ym}-16`);
                    setRangeEnd(`${ym}-${String(lastDay).padStart(2, '0')}`);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-blue-400"
                >
                  16th–End
                </button>
                {joiningCyclePresets?.previous && (
                  <button
                    type="button"
                    onClick={() => {
                      setRangeStart(joiningCyclePresets.previous!.startDate);
                      setRangeEnd(joiningCyclePresets.previous!.endDate);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0052CC] dark:text-sky-400 hover:border-blue-400"
                  >
                    Prev Joining Cycle
                  </button>
                )}
                {joiningCyclePresets?.current && (
                  <button
                    type="button"
                    onClick={() => {
                      setRangeStart(joiningCyclePresets.current!.startDate);
                      setRangeEnd(joiningCyclePresets.current!.endDate);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0052CC] dark:text-sky-400 hover:border-blue-400"
                  >
                    Current Joining Cycle
                  </button>
                )}
              </div>

              {rangeWasCapped && (
                <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Date range capped at 62 days per batch for fast saving.
                </div>
              )}

              {/* Clickable Day Chips in Selected Range */}
              {bulkPlan.items.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {bulkPlan.items.length} day{bulkPlan.items.length === 1 ? '' : 's'} in range · tap to skip
                    </span>
                    {excludedDates.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setExcludedDates(new Set())}
                        className="font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                      >
                        Reset skipped ({excludedDates.size})
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                    {bulkPlan.items.map((item) => {
                      const chipStyle = item.isExcluded
                        ? 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 border-dashed border-slate-300 dark:border-slate-700 line-through'
                        : !item.willMark
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                        : item.targetStatus === 'weekly_off'
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800';
                      return (
                        <button
                          key={item.isoDate}
                          type="button"
                          onClick={() => toggleExcludeDate(item.isoDate)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-bold tabular-nums transition-colors ${chipStyle}`}
                        >
                          {item.isoDate.slice(8, 10)}/{item.isoDate.slice(5, 7)}{' '}
                          <span className="font-normal opacity-75">
                            {WEEKDAY_SHORT[item.weekdayIdx]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Large Selectable Status Tiles */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-2">
              {mode === 'single' ? 'Select Attendance Status *' : 'Mark Selected Days As *'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STATUS_TILES.map((tile) => {
                const Icon = tile.icon;
                const active = status === tile.value;
                const dynamicSublabel =
                  tile.value === 'medical_leave'
                    ? settings.medicalLeavePayMode === 'unpaid'
                      ? 'Unpaid medical'
                      : settings.medicalLeavePayMode === 'half_paid'
                      ? '50% paid'
                      : 'Paid medical'
                    : tile.sublabel;
                return (
                  <button
                    key={tile.value}
                    type="button"
                    onClick={() => handleSelectStatus(tile.value)}
                    className={`p-2 rounded-2xl border text-left transition-all active:scale-95 flex items-center gap-2 ${
                      active ? tile.activeClass : tile.idleClass
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-[11px] leading-tight truncate">{tile.label}</div>
                      <div className={`text-[10px] truncate ${active ? 'opacity-90' : 'opacity-70'}`}>
                        {dynamicSublabel}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bulk Smart Rules (Full Month & Few Days modes) */}
          {mode !== 'single' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-3 space-y-2">
              {status === 'present' && (
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoWeeklyOff}
                    onChange={(e) => setAutoWeeklyOff(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#0062E6]"
                  />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Auto-mark <strong>{employeeWeeklyOffName}s</strong> as Weekly Off (and saved holidays)
                  </span>
                </label>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#0062E6]"
                />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Overwrite already marked days
                  {bulkPlan.skippedExistingCount > 0 && !overwriteExisting
                    ? ` (${bulkPlan.skippedExistingCount} currently kept)`
                    : ''}
                </span>
              </label>

              {spanIncludesFuture && (
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipFutureDates}
                    onChange={(e) => setSkipFutureDates(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#0062E6]"
                  />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Skip future dates after today ({formatDateDDMMYYYY(todayISO)})
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Check-In & Check-Out Time (for Present / Half Day) */}
          {isWorkingStatus && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">
                      Check-In Time
                    </label>
                    {mode === 'single' && (
                      <button
                        type="button"
                        onClick={() => setCheckInTime(getCurrentTimeHHMM())}
                        className="text-[10px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                      >
                        Set Now
                      </button>
                    )}
                  </div>
                  <input
                    type="time"
                    value={checkInTime}
                    onChange={(e) => setCheckInTime(e.target.value)}
                    className="w-full px-3 py-2 font-mono font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">
                      Check-Out Time
                    </label>
                    {mode === 'single' && (
                      <button
                        type="button"
                        onClick={() => setCheckOutTime(getCurrentTimeHHMM())}
                        className="text-[10px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                      >
                        Set Now
                      </button>
                    )}
                  </div>
                  <input
                    type="time"
                    value={checkOutTime}
                    onChange={(e) => setCheckOutTime(e.target.value)}
                    className="w-full px-3 py-2 font-mono font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {liveMetrics && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>Work: {liveMetrics.workHours}h</span>
                  <span aria-hidden="true">·</span>
                  <span className={liveMetrics.isLate ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                    {liveMetrics.isLate ? `Late by ${liveMetrics.lateMinutes}m` : 'On Time'}
                  </span>
                  {liveMetrics.overtimeHours > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#0062E6] dark:text-sky-400">
                        +{liveMetrics.overtimeHours}h OT
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Remarks */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
              Remarks / Notes
            </label>
            <input
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                mode === 'single'
                  ? 'Optional note (e.g., Field visit, Late approved, Half day)...'
                  : 'Optional note applied to all marked days (e.g., Backdated register)...'
              }
              className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
            />
          </div>

          {/* Bulk Live Summary Line */}
          {mode !== 'single' && (
            <div className="rounded-2xl bg-[#F4F8FF] dark:bg-slate-800/80 border border-[#D8E7FF] dark:border-slate-700 px-3.5 py-2.5 text-[11px] text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
              <strong className="text-[#0F1F3D] dark:text-white">
                {bulkPlan.toMark.length} day{bulkPlan.toMark.length === 1 ? '' : 's'} will be marked:
              </strong>
              <span>
                {bulkPlan.primaryCount} {activeStatusLabel}
              </span>
              {bulkPlan.weeklyOffCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{bulkPlan.weeklyOffCount} Weekly Off</span>
                </>
              )}
              {bulkPlan.holidayCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{bulkPlan.holidayCount} Holiday</span>
                </>
              )}
              {bulkPlan.skippedExistingCount + bulkPlan.skippedFutureCount + bulkPlan.excludedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {bulkPlan.skippedExistingCount + bulkPlan.skippedFutureCount + bulkPlan.excludedCount} skipped
                  </span>
                </>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2.5 min-h-[42px] rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>

            {mode === 'full_month' && (
              <button
                type="button"
                disabled={saving || !employee || bulkPlan.toMark.length === 0}
                onClick={() => void commitBulkSave(true)}
                className="px-4 py-2.5 min-h-[42px] rounded-2xl bg-[#EEF5FF] dark:bg-blue-950/60 border border-[#C6DCF7] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 font-bold hover:bg-blue-100/80 dark:hover:bg-blue-900/60 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Save &amp; Next Month</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}

            <button
              type="submit"
              disabled={saving || !employee || (mode !== 'single' && bulkPlan.toMark.length === 0)}
              className="px-5 py-2.5 min-h-[42px] rounded-2xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-bold shadow-[0_4px_12px_rgba(22,163,74,0.28)] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Check className="w-4 h-4 stroke-[2.6]" />
              <span>
                {saving
                  ? 'Saving...'
                  : mode === 'single'
                  ? 'Save Attendance'
                  : mode === 'full_month'
                  ? `Mark ${getShortMonthChip(selectedMonth)} (${bulkPlan.toMark.length}d)`
                  : `Mark ${bulkPlan.toMark.length} Day${bulkPlan.toMark.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
