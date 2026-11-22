import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Check,
  CheckCircle2,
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
  calculateAttendanceMetrics,
  formatDateDDMMYYYY,
  getCurrentTimeHHMM,
  getTodayISO,
} from '../../utils/calculations';

interface IndividualAttendanceModalProps {
  /** Pre-selected employee (when opened from an employee card or Employee Profile) */
  initialEmployee?: Employee;
  /** Lock the employee selector when opened from a specific employee's profile */
  lockEmployee?: boolean;
  /** Default date to mark (YYYY-MM-DD) */
  initialDate?: string;
  onClose: () => void;
}

const STATUS_TILES: Array<{
  value: AttendanceStatus;
  label: string;
  sublabel: string;
  activeClass: string;
  idleClass: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    value: 'present',
    label: 'Present',
    sublabel: 'Full day',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
    idleClass:
      'bg-[#E5FAEC] dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100',
    icon: CheckCircle2,
  },
  {
    value: 'half_day',
    label: 'Half Day',
    sublabel: '0.5 day',
    activeClass: 'bg-orange-500 text-white border-orange-500 shadow-sm',
    idleClass:
      'bg-[#FFF3DC] dark:bg-orange-950/50 text-orange-800 dark:text-orange-200 border-orange-200 dark:border-orange-800 hover:bg-orange-100',
    icon: Clock,
  },
  {
    value: 'absent',
    label: 'Absent',
    sublabel: 'Unpaid',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
    idleClass:
      'bg-[#FFE4EA] dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800 hover:bg-rose-100',
    icon: XCircle,
  },
  {
    value: 'paid_leave',
    label: 'Paid Leave',
    sublabel: 'Paid off',
    activeClass: 'bg-purple-600 text-white border-purple-600 shadow-sm',
    idleClass:
      'bg-[#EFE5FF] dark:bg-purple-950/50 text-purple-800 dark:text-purple-200 border-purple-200 dark:border-purple-800 hover:bg-purple-100',
    icon: Umbrella,
  },
  {
    value: 'medical_leave',
    label: 'Medical Leave',
    sublabel: 'Paid medical',
    activeClass: 'bg-teal-600 text-white border-teal-600 shadow-sm',
    idleClass:
      'bg-[#DFFAF5] dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-800 hover:bg-teal-100',
    icon: HeartPulse,
  },
  {
    value: 'unpaid_leave',
    label: 'Unpaid Leave',
    sublabel: 'Loss of pay',
    activeClass: 'bg-pink-600 text-white border-pink-600 shadow-sm',
    idleClass:
      'bg-[#FFE8F3] dark:bg-pink-950/50 text-pink-800 dark:text-pink-200 border-pink-200 dark:border-pink-800 hover:bg-pink-100',
    icon: Umbrella,
  },
  {
    value: 'weekly_off',
    label: 'Weekly Off',
    sublabel: 'Scheduled off',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm',
    idleClass:
      'bg-[#E4F3FF] dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800 hover:bg-sky-100',
    icon: Coffee,
  },
  {
    value: 'holiday',
    label: 'Holiday',
    sublabel: 'Public holiday',
    activeClass: 'bg-amber-600 text-white border-amber-600 shadow-sm',
    idleClass:
      'bg-[#FFF6CC] dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800 hover:bg-amber-100',
    icon: Gift,
  },
];

export const IndividualAttendanceModal: React.FC<IndividualAttendanceModalProps> = ({
  initialEmployee,
  lockEmployee = false,
  initialDate,
  onClose,
}) => {
  const {
    employees,
    attendance,
    settings,
    currentUserProfile,
    saveAttendance,
    notify,
    getAdminEmailsList,
  } = useApp();

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    initialEmployee?.id || activeEmployees[0]?.id || ''
  );
  const [date, setDate] = useState<string>(initialDate || getTodayISO());

  const employee = useMemo(
    () =>
      employees.find((e) => e.id === selectedEmpId) ||
      initialEmployee ||
      activeEmployees[0] ||
      null,
    [employees, selectedEmpId, initialEmployee, activeEmployees]
  );

  const existingRecord = useMemo(
    () =>
      employee
        ? attendance.find((a) => a.employeeId === employee.id && a.date === date) || null
        : null,
    [attendance, employee, date]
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

  // Sync form fields whenever employee or date changes
  useEffect(() => {
    if (!employee) return;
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
  }, [employee?.id, date, existingRecord?.id, existingRecord?.clientUpdatedAt, settings.workStartTime, settings.workEndTime]);

  const isWorkingStatus = status === 'present' || status === 'half_day';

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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee || saving) return;
    setSaving(true);
    try {
      const effectiveIn = isWorkingStatus ? checkInTime : '';
      const effectiveOut = isWorkingStatus ? checkOutTime : '';
      const metrics = calculateAttendanceMetrics({
        checkInTime: effectiveIn,
        checkOutTime: effectiveOut,
        employee,
        settings,
        statusOverride: status,
      });

      const rec: AttendanceRecord = {
        id: `${employee.id}_${date}`,
        employeeId: employee.id,
        employeeName: employee.fullName,
        employeeUid: employee.employeeUid || '',
        date,
        status,
        method: existingRecord?.method || 'manual',
        shiftName:
          existingRecord?.shiftName ||
          `Shift (${employee.shiftStartTime || settings.workStartTime}–${
            employee.shiftEndTime || settings.workEndTime
          })`,
        checkInTime: effectiveIn,
        checkOutTime: effectiveOut,
        workHours: metrics.workHours,
        isLate: metrics.isLate,
        lateMinutes: metrics.lateMinutes,
        isEarlyDeparture: metrics.isEarlyDeparture,
        earlyDepartureMinutes: metrics.earlyDepartureMinutes,
        overtimeHours: metrics.overtimeHours,
        missingCheckOut: metrics.missingCheckOut,
        checkInLat: existingRecord?.checkInLat || 0,
        checkInLng: existingRecord?.checkInLng || 0,
        checkOutLat: existingRecord?.checkOutLat || 0,
        checkOutLng: existingRecord?.checkOutLng || 0,
        distanceMeters: existingRecord?.distanceMeters || 0,
        locationSuspicious: existingRecord?.locationSuspicious || false,
        suspiciousReason: existingRecord?.suspiciousReason || '',
        qrTokenUsed: existingRecord?.qrTokenUsed || '',
        notes: notes.trim().slice(0, 300),
        markedBy: currentUserProfile?.displayName || 'Admin',
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };

      await saveAttendance(rec);
      const label = STATUS_TILES.find((t) => t.value === status)?.label || status;
      notify(`Marked ${employee.fullName} as ${label} for ${formatDateDDMMYYYY(date)}.`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-slate-950/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 overflow-y-auto"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Blue Branded Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base leading-tight truncate">
                Mark Individual Attendance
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
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
            aria-label="Close individual attendance modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Employee & Date Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  className="w-full px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold outline-none focus:border-[#0062E6]"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.fullName} ({emp.department})
                    </option>
                  ))}
                </select>
              )}
            </div>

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
                  className="w-full pl-9 pr-3 py-2.5 font-mono font-semibold rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                />
              </div>
            </div>
          </div>

          {existingRecord && (
            <div className="rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800 px-3.5 py-2 text-[11px] font-semibold text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2">
              <span>
                Currently marked:{' '}
                <strong className="capitalize">{existingRecord.status.replace('_', ' ')}</strong>
                {existingRecord.checkInTime ? ` · In ${existingRecord.checkInTime}` : ''}
                {existingRecord.checkOutTime ? ` · Out ${existingRecord.checkOutTime}` : ''}
              </span>
              <span className="text-[10px] opacity-80">Editing updates record</span>
            </div>
          )}

          {/* Large Selectable Status Tiles */}
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-2">
              Select Attendance Status *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                    className={`p-2.5 rounded-2xl border text-left transition-all active:scale-95 flex items-center gap-2 ${
                      active ? tile.activeClass : tile.idleClass
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-bold text-xs leading-tight truncate">{tile.label}</div>
                      <div className={`text-[10px] truncate ${active ? 'opacity-90' : 'opacity-70'}`}>
                        {dynamicSublabel}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Check-In & Check-Out Time (for Present / Half Day) */}
          {isWorkingStatus && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">
                      Check-In Time
                    </label>
                    <button
                      type="button"
                      onClick={() => setCheckInTime(getCurrentTimeHHMM())}
                      className="text-[10px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                    >
                      Set Now
                    </button>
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
                    <button
                      type="button"
                      onClick={() => setCheckOutTime(getCurrentTimeHHMM())}
                      className="text-[10px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                    >
                      Set Now
                    </button>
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
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-700 dark:text-slate-200">
                    Work: {liveMetrics.workHours}h
                  </span>
                  {liveMetrics.isLate ? (
                    <span className="px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                      Late by {liveMetrics.lateMinutes}m
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold">
                      On Time
                    </span>
                  )}
                  {liveMetrics.overtimeHours > 0 && (
                    <span className="px-2.5 py-1 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 font-bold">
                      +{liveMetrics.overtimeHours}h OT
                    </span>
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
              placeholder="Optional note (e.g., Field visit, Late approved, Half day)..."
              className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !employee}
              className="px-5 py-2.5 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-bold shadow-[0_4px_12px_rgba(22,163,74,0.28)] inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4 stroke-[2.6]" />
              <span>{saving ? 'Saving...' : 'Save Attendance'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
