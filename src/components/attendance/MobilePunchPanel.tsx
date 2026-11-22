import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  LogIn,
  LogOut,
  Smartphone,
} from 'lucide-react';
import type { AttendanceRecord, Employee } from '../../types/models';

interface MobilePunchPanelProps {
  canManage: boolean;
  activeEmployees: Employee[];
  selectedEmpId: string;
  onSelectEmpId: (id: string) => void;
  activeEmployee?: Employee;
  todayISO: string;
  todayEmpRecord?: AttendanceRecord;
  attendance: AttendanceRecord[];
  onPunch: (action: 'checkin' | 'checkout') => Promise<void>;
}

function formatLateDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatTime12Hr(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return '';
  const [rawH, rawM] = hhmm.split(':').map(Number);
  if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
  const period = rawH >= 12 ? 'PM' : 'AM';
  const h12 = rawH % 12 === 0 ? 12 : rawH % 12;
  return `${String(h12).padStart(2, '0')}:${String(rawM).padStart(2, '0')} ${period}`;
}

function formatShortDayMonth(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const mon = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${String(d).padStart(2, '0')} ${mon}`;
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

export const MobilePunchPanel: React.FC<MobilePunchPanelProps> = ({
  canManage,
  activeEmployees,
  selectedEmpId,
  onSelectEmpId,
  activeEmployee,
  todayEmpRecord,
  attendance,
  onPunch,
}) => {
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [showAllHistory, setShowAllHistory] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const liveDateTimeLabel = useMemo(() => {
    const day = String(nowDate.getDate()).padStart(2, '0');
    const mon = nowDate.toLocaleDateString('en-US', { month: 'short' });
    const yr = nowDate.getFullYear();
    const time = nowDate.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${day} ${mon} ${yr} · ${time}`;
  }, [nowDate]);

  const empHistory = useMemo(() => {
    const list = attendance
      .filter((a) => a.employeeId === activeEmployee?.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    return showAllHistory ? list.slice(0, 30) : list.slice(0, 6);
  }, [attendance, activeEmployee, showAllHistory]);

  const getStatusBadgeClass = (status: AttendanceRecord['status']) => {
    if (status === 'present') {
      return 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300';
    }
    if (status === 'half_day') {
      return 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300';
    }
    if (status === 'absent') {
      return 'bg-[#FFE4EA] text-[#C81E3D] dark:bg-rose-950/70 dark:text-rose-300';
    }
    if (status === 'medical_leave') {
      return 'bg-[#DFFAF5] text-[#0F766E] dark:bg-teal-950/70 dark:text-teal-300';
    }
    if (status === 'paid_leave' || status === 'unpaid_leave') {
      return 'bg-[#F0E5FF] text-[#6B21A8] dark:bg-purple-950/70 dark:text-purple-300';
    }
    return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Main Mobile Self Check-In / Check-Out Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F2FF] dark:bg-blue-950/70 text-[#1A85FF] dark:text-blue-400 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-extrabold text-[15px] sm:text-base text-[#0F1F3D] dark:text-white leading-snug">
              Mobile Self Check-In / Check-Out
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Employees can mark in/out from their mobile device. Works offline and syncs automatically.
            </p>
          </div>
        </div>

        {/* Employee Selector with Avatar */}
        {canManage && (
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
              Select Employee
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

        {/* Live Date & Time Strip */}
        <div className="p-3.5 rounded-2xl bg-[#EEF6FF] dark:bg-blue-950/45 border border-blue-100 dark:border-blue-800/60 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 text-[#1A85FF] flex items-center justify-center shadow-2xs shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Current Date &amp; Time
            </div>
            <div className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white tabular-nums truncate">
              {liveDateTimeLabel}
            </div>
          </div>
        </div>

        {/* Today Check-In & Check-Out Cards */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div className="p-3.5 rounded-2xl bg-[#F1FCF5] dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <span className="w-5 h-5 rounded-full bg-[#DDFCE6] dark:bg-emerald-900/80 text-[#16A34A] flex items-center justify-center shrink-0">
                <ArrowRight className="w-3 h-3" />
              </span>
              <span>Today Check-In</span>
            </div>
            <div className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white tabular-nums">
              {todayEmpRecord?.checkInTime ? formatTime12Hr(todayEmpRecord.checkInTime) : 'Not Punched'}
            </div>
            <div
              className={`text-[11px] font-bold ${
                todayEmpRecord?.isLate
                  ? 'text-rose-600 dark:text-rose-400'
                  : todayEmpRecord?.checkInTime
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {todayEmpRecord?.checkInTime
                ? todayEmpRecord.isLate
                  ? `Late Arrival (+${formatLateDuration(todayEmpRecord.lateMinutes)})`
                  : 'On Time'
                : 'Awaiting punch'}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F5F2FF] dark:bg-purple-950/40 border border-purple-200/70 dark:border-purple-800/60 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-800 dark:text-purple-300">
              <span className="w-5 h-5 rounded-full bg-[#EDE3FF] dark:bg-purple-900/80 text-[#7C3AED] flex items-center justify-center shrink-0">
                <ArrowRight className="w-3 h-3" />
              </span>
              <span>Today Check-Out</span>
            </div>
            <div className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white tabular-nums">
              {todayEmpRecord?.checkOutTime ? formatTime12Hr(todayEmpRecord.checkOutTime) : 'Pending'}
            </div>
            <div
              className={`text-[11px] font-bold ${
                todayEmpRecord?.isEarlyDeparture
                  ? 'text-amber-700 dark:text-amber-400'
                  : todayEmpRecord?.checkOutTime
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {todayEmpRecord?.checkOutTime
                ? todayEmpRecord.isEarlyDeparture
                  ? `Early Exit (-${formatLateDuration(todayEmpRecord.earlyDepartureMinutes)})`
                  : `${todayEmpRecord.workHours}h logged`
                : 'Shift in progress'}
            </div>
          </div>
        </div>

        {/* Large Check In Now & Check Out Now Buttons */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-0.5">
          <button
            type="button"
            onClick={() => void onPunch('checkin')}
            disabled={Boolean(todayEmpRecord?.checkInTime)}
            className="min-h-[48px] px-4 py-3 rounded-2xl bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_14px_rgba(20,150,66,0.28)] hover:opacity-95 active:scale-[0.98] disabled:opacity-45 transition-all"
          >
            <LogIn className="w-4 h-4 shrink-0" />
            <span>Check In Now</span>
          </button>
          <button
            type="button"
            onClick={() => void onPunch('checkout')}
            disabled={!todayEmpRecord?.checkInTime || Boolean(todayEmpRecord?.checkOutTime)}
            className="min-h-[48px] px-4 py-3 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_14px_rgba(0,98,230,0.28)] hover:opacity-95 active:scale-[0.98] disabled:opacity-45 transition-all"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Check Out Now</span>
          </button>
        </div>
      </div>

      {/* Recent Attendance History Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)] flex flex-col">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="font-display font-extrabold text-[15px] text-[#0F1F3D] dark:text-white truncate">
            Recent Attendance History
          </h3>
          <button
            type="button"
            onClick={() => setShowAllHistory((v) => !v)}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline shrink-0"
          >
            <span>{showAllHistory ? 'Show Less' : 'View All'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3.5">Date</th>
                <th className="py-2.5 px-2.5">In / Out</th>
                <th className="py-2.5 px-2.5">Late</th>
                <th className="py-2.5 px-2.5">Hours</th>
                <th className="py-2.5 px-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {empHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                    No punch history recorded yet for {activeEmployee?.fullName || 'this employee'}.
                  </td>
                </tr>
              ) : (
                empHistory.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-blue-50/30 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3 px-3.5 font-bold text-[#0F1F3D] dark:text-white whitespace-nowrap tabular-nums">
                      {formatShortDayMonth(rec.date)}
                    </td>
                    <td className="py-3 px-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {rec.checkInTime || '—'} – {rec.checkOutTime || '—'}
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap tabular-nums">
                      {rec.isLate ? (
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                          +{formatLateDuration(rec.lateMinutes)}
                        </span>
                      ) : rec.checkInTime ? (
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">On Time</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-2.5 font-mono text-[11px] font-semibold text-[#0F1F3D] dark:text-slate-200 whitespace-nowrap tabular-nums">
                      {rec.workHours}h
                      {rec.overtimeHours > 0 ? ` (+${rec.overtimeHours}h)` : ''}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${getStatusBadgeClass(
                          rec.status
                        )}`}
                      >
                        {rec.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
