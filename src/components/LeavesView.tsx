import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Umbrella,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord, LeaveRequest, LeaveType } from '../types/models';
import {
  calculateLeaveBalance,
  countDaysInclusive,
  formatDateDDMMYYYY,
  getCurrentMonthYYYYMM,
  getDateRangeISO,
  getDaysInMonth,
  getMonthLabel,
  getTodayISO,
} from '../utils/calculations';

const LEAVE_TYPES: { value: LeaveType; label: string; short: string }[] = [
  { value: 'casual', label: 'Casual Leave (CL)', short: 'CL' },
  { value: 'sick', label: 'Sick Leave (SL)', short: 'SL' },
  { value: 'earned', label: 'Earned Leave (EL)', short: 'EL' },
  { value: 'unpaid', label: 'Leave Without Pay (LWP)', short: 'LWP' },
  { value: 'emergency', label: 'Emergency Leave', short: 'EM' },
];

type LeaveSubTab = 'applications' | 'balances' | 'calendar';

export const LeavesView: React.FC = () => {
  const {
    employees,
    leaves,
    settings,
    currentUserProfile,
    role,
    can,
    saveLeave,
    saveBulkAttendance,
    getAdminEmailsList,
  } = useApp();

  const canApprove = can('manage_leaves');
  const isEmployee = role === 'EMPLOYEE';
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const ownEmployee = useMemo(
    () =>
      activeEmployees.find(
        (e) => e.id === currentUserProfile?.employeeId || e.employeeUid === currentUserProfile?.uid
      ) || activeEmployees[0],
    [activeEmployees, currentUserProfile]
  );

  const [subTab, setSubTab] = useState<LeaveSubTab>('applications');
  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [empId, setEmpId] = useState(ownEmployee?.id || '');
  const [leaveType, setLeaveType] = useState<LeaveType>('casual');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [endDate, setEndDate] = useState(getTodayISO());
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] = useState<'first_half' | 'second_half'>('first_half');
  const [reason, setReason] = useState('');
  const [rejectionDraft, setRejectionDraft] = useState<{ leave: LeaveRequest; note: string } | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(getCurrentMonthYYYYMM());

  const visibleLeaves = useMemo(() => {
    const scoped = isEmployee && ownEmployee
      ? leaves.filter((l) => l.employeeId === ownEmployee.id)
      : leaves;
    return scoped.filter((l) => (statusFilter === 'all' ? true : l.status === statusFilter));
  }, [leaves, statusFilter, isEmployee, ownEmployee]);

  const kpis = useMemo(() => {
    const scoped = isEmployee && ownEmployee ? leaves.filter((l) => l.employeeId === ownEmployee.id) : leaves;
    const todayISO = getTodayISO();
    return {
      pending: scoped.filter((l) => l.status === 'pending').length,
      approved: scoped.filter((l) => l.status === 'approved').length,
      onLeaveToday: scoped.filter((l) => l.status === 'approved' && l.startDate <= todayISO && l.endDate >= todayISO).length,
      totalDaysApproved: scoped.filter((l) => l.status === 'approved').reduce((s, l) => s + l.days, 0),
    };
  }, [leaves, isEmployee, ownEmployee]);

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = isEmployee ? ownEmployee?.id : (empId || activeEmployees[0]?.id);
    const emp = activeEmployees.find((item) => item.id === targetId);
    if (!emp) return;

    const finalEnd = isHalfDay ? startDate : endDate < startDate ? startDate : endDate;
    const days = isHalfDay ? 0.5 : countDaysInclusive(startDate, finalEnd);

    const req: LeaveRequest = {
      id: `LV_${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeUid: emp.employeeUid || currentUserProfile?.uid || '',
      leaveType,
      startDate,
      endDate: finalEnd,
      days,
      isHalfDay,
      halfDaySession: isHalfDay ? halfDaySession : '',
      reason: reason.trim().slice(0, 400) || 'Leave request',
      status: 'pending',
      approvedBy: '',
      rejectionReason: '',
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveLeave(req, true);
    setModalOpen(false);
    setReason('');
    setIsHalfDay(false);
  };

  const handleReviewLeave = async (leave: LeaveRequest, decision: 'approved' | 'rejected', note = '') => {
    await saveLeave(
      {
        ...leave,
        status: decision,
        approvedBy: currentUserProfile?.displayName || 'Admin',
        rejectionReason: decision === 'rejected' ? (note.trim() || 'Declined by administrator') : '',
        clientUpdatedAt: Date.now(),
      },
      false
    );

    if (decision === 'approved') {
      const emp = employees.find((e) => e.id === leave.employeeId);
      if (emp) {
        const dates = getDateRangeISO(leave.startDate, leave.endDate);
        const attStatus: AttendanceRecord['status'] = leave.isHalfDay
          ? 'half_day'
          : leave.leaveType === 'unpaid'
          ? 'unpaid_leave'
          : leave.leaveType === 'sick'
          ? 'sick_leave'
          : leave.leaveType === 'casual'
          ? 'casual_leave'
          : leave.leaveType === 'earned'
          ? 'earned_leave'
          : 'paid_leave';
        const adminEmails = getAdminEmailsList();
        const now = Date.now();
        const records: AttendanceRecord[] = dates.map((d) => ({
          id: `${emp.id}_${d}`,
          employeeId: emp.id,
          employeeName: emp.fullName,
          employeeUid: emp.employeeUid || '',
          date: d,
          status: attStatus,
          method: 'manual',
          shiftName: leave.isHalfDay ? 'Half-Day Leave' : 'Approved Leave',
          checkInTime: '',
          checkOutTime: '',
          workHours: leave.isHalfDay ? Math.round(((emp.workingHours || 8) / 2) * 10) / 10 : 0,
          isLate: false,
          lateMinutes: 0,
          isEarlyDeparture: false,
          earlyDepartureMinutes: 0,
          overtimeHours: 0,
          missingCheckOut: false,
          checkInLat: 0,
          checkInLng: 0,
          checkOutLat: 0,
          checkOutLng: 0,
          distanceMeters: 0,
          locationSuspicious: false,
          suspiciousReason: '',
          qrTokenUsed: '',
          notes: `Approved ${leave.leaveType.toUpperCase()} leave${leave.isHalfDay ? ` (${leave.halfDaySession?.replace('_', ' ')})` : ''}: ${leave.reason}`,
          markedBy: currentUserProfile?.displayName || 'Admin',
          adminEmails,
          clientUpdatedAt: now,
        }));
        await saveBulkAttendance(
          records,
          `Auto-posted ${records.length} ${attStatus} day(s) for ${emp.fullName} from approved leave`
        );
      }
    }
    setRejectionDraft(null);
  };

  // Calendar helpers
  const shiftMonth = (delta: number) => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setCalendarMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  };

  const calendarDays = useMemo(() => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const totalDays = getDaysInMonth(calendarMonth);
    const firstWeekday = new Date(y, m - 1, 1).getDay();
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) {
      cells.push({
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        day: d,
      });
    }
    return cells;
  }, [calendarMonth]);

  const holidayMap = useMemo(
    () => new Map(settings.publicHolidays.map((h) => [h.date, h.name])),
    [settings.publicHolidays]
  );

  const balanceEmployees = isEmployee && ownEmployee ? [ownEmployee] : activeEmployees;

  return (
    <div className="space-y-5">
      {/* Pastel Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFF4DB] dark:bg-amber-950/35 border border-amber-200/60 dark:border-amber-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">Pending Approvals</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-amber-950 dark:text-white">
            {kpis.pending}
          </div>
        </div>
        <div className="bg-[#DDF8E8] dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Approved Requests</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-emerald-950 dark:text-white">
            {kpis.approved}
          </div>
        </div>
        <div className="bg-[#E3F0FF] dark:bg-blue-950/35 border border-blue-200/60 dark:border-blue-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">On Leave Today</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-blue-950 dark:text-white">
            {kpis.onLeaveToday}
          </div>
        </div>
        <div className="bg-[#EFE6FF] dark:bg-purple-950/35 border border-purple-200/60 dark:border-purple-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-purple-800 dark:text-purple-300">Total Leave Days</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-purple-950 dark:text-white">
            {kpis.totalDaysApproved}
          </div>
        </div>
      </div>

      {/* Sub-navigation & Apply Button */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl self-start overflow-x-auto max-w-full">
          {(
            [
              { id: 'applications', label: 'Applications' },
              { id: 'balances', label: 'Leave Balances' },
              { id: 'calendar', label: 'Leave Calendar' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl whitespace-nowrap transition-all ${
                subTab === tab.id
                  ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setEmpId(ownEmployee?.id || activeEmployees[0]?.id || '');
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold hover:opacity-95 shadow-[0_4px_12px_rgba(0,98,230,0.28)] whitespace-nowrap active:scale-95 transition-all"
        >
          <Plus className="w-4 h-4" />
          Apply Leave
        </button>
      </div>

      {/* TAB 1: Leave Applications & History */}
      {subTab === 'applications' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                Leave Applications &amp; History ({visibleLeaves.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Approved leaves sync automatically to Attendance &amp; Payroll
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg capitalize ${
                    statusFilter === st
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Dates &amp; Days</th>
                  <th className="py-3 px-3">Reason</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No leave applications found for this filter.
                    </td>
                  </tr>
                ) : (
                  visibleLeaves.map((lv) => (
                    <tr key={lv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{lv.employeeName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{lv.employeeId}</div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap capitalize">
                        {lv.leaveType} Leave
                        {lv.isHalfDay && (
                          <div className="text-[11px] font-normal text-blue-600 dark:text-blue-400">
                            Half Day ({lv.halfDaySession === 'second_half' ? '2nd Half' : '1st Half'})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatDateDDMMYYYY(lv.startDate)}
                        {lv.endDate !== lv.startDate ? ` to ${formatDateDDMMYYYY(lv.endDate)}` : ''}
                        <div className="text-[11px] text-slate-500">{lv.days} day(s)</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 max-w-xs">
                        {lv.reason}
                        {lv.rejectionReason && (
                          <div className="text-[11px] text-rose-600 mt-0.5">Note: {lv.rejectionReason}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`font-bold capitalize ${
                            lv.status === 'approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : lv.status === 'rejected'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {lv.status}
                        </span>
                        {lv.approvedBy && (
                          <div className="text-[11px] text-slate-500">by {lv.approvedBy}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {lv.status === 'pending' && canApprove ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleReviewLeave(lv, 'approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setRejectionDraft({ leave: lv, note: '' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-100"
                            >
                              <X className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Leave Balances */}
      {subTab === 'balances' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                Annual Leave Balances ({new Date().getFullYear()})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Entitlements: CL {settings.casualLeaveQuotaPerYear} · SL {settings.sickLeaveQuotaPerYear} · EL {settings.earnedLeaveQuotaPerYear ?? settings.paidLeaveQuotaPerYear}
                {settings.leaveCarryForwardEnabled ? ` · Carry-forward enabled (max ${settings.maxCarryForwardDays ?? 10}d)` : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {balanceEmployees.map((emp) => {
              const bal = calculateLeaveBalance(emp.id, leaves, settings);
              return (
                <div
                  key={emp.id}
                  className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-display font-bold text-sm text-slate-900 dark:text-white">
                        {emp.fullName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {emp.employeeCode} · {emp.designation}
                      </div>
                    </div>
                    {bal.carryForwardDays > 0 && (
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        +{bal.carryForwardDays}d carried forward
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-semibold text-slate-500">CL Left</div>
                      <div className="font-mono font-bold text-sm text-blue-700 dark:text-blue-400 tabular-nums">
                        {bal.casualRemaining}/{bal.casualQuota}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-semibold text-slate-500">SL Left</div>
                      <div className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {bal.sickRemaining}/{bal.sickQuota}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-semibold text-slate-500">EL Left</div>
                      <div className="font-mono font-bold text-sm text-purple-700 dark:text-purple-400 tabular-nums">
                        {bal.earnedRemaining}/{bal.earnedQuota}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-semibold text-slate-500">LWP Used</div>
                      <div className="font-mono font-bold text-sm text-rose-700 dark:text-rose-400 tabular-nums">
                        {bal.unpaidUsed}d
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Leave Calendar */}
      {subTab === 'calendar' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-blue-600" />
              <h3 className="font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
                {getMonthLabel(calendarMonth)}
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, idx) => {
              if (!cell) return <div key={`empty_${idx}`} className="min-h-[68px]" />;
              const dayLeaves = leaves.filter(
                (l) =>
                  l.status === 'approved' &&
                  l.startDate <= cell.iso &&
                  l.endDate >= cell.iso &&
                  (!isEmployee || !ownEmployee || l.employeeId === ownEmployee.id)
              );
              const holidayName = holidayMap.get(cell.iso);
              const isToday = cell.iso === getTodayISO();
              return (
                <div
                  key={cell.iso}
                  className={`min-h-[72px] rounded-2xl p-1.5 border text-left transition-colors ${
                    isToday
                      ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/40'
                      : holidayName
                      ? 'border-purple-200 bg-purple-50/40 dark:border-purple-800 dark:bg-purple-950/30'
                      : 'border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30'
                  }`}
                >
                  <div className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
                    {cell.day}
                  </div>
                  {holidayName && (
                    <div className="text-[10px] font-semibold text-purple-700 dark:text-purple-300 truncate mt-0.5">
                      {holidayName}
                    </div>
                  )}
                  <div className="mt-0.5 space-y-0.5">
                    {dayLeaves.slice(0, 2).map((lv) => (
                      <div
                        key={lv.id}
                        className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 truncate"
                        title={`${lv.employeeName} (${lv.leaveType})`}
                      >
                        {lv.employeeName.split(' ')[0]} · {lv.leaveType.slice(0, 2).toUpperCase()}
                      </div>
                    ))}
                    {dayLeaves.length > 2 && (
                      <div className="text-[10px] text-slate-500">+{dayLeaves.length - 2} more</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Apply Leave Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleApplyLeave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Umbrella className="w-5 h-5 text-blue-600" />
                <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                  Apply for Leave
                </h3>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isEmployee && (
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Employee</label>
                <select
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Leave Category</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {LEAVE_TYPES.map((lt) => (
                  <option key={lt.value} value={lt.value}>
                    {lt.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isHalfDay}
                onChange={(e) => {
                  setIsHalfDay(e.target.checked);
                  if (e.target.checked) setEndDate(startDate);
                }}
                className="w-4 h-4 accent-[#0062E6] rounded"
              />
              Half-Day Leave (0.5 day)
            </label>

            {isHalfDay && (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'first_half', label: 'First Half (Morning)' },
                    { id: 'second_half', label: 'Second Half (Afternoon)' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setHalfDaySession(s.id)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                      halfDaySession === s.id
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isHalfDay ? 'Date' : 'Start Date'}
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (isHalfDay || endDate < e.target.value) setEndDate(e.target.value);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              {!isHalfDay && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    required
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Reason</label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                placeholder="Brief reason for leave..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-sm"
              >
                Submit Leave ({isHalfDay ? '0.5' : countDaysInclusive(startDate, endDate)}d)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rejection Reason Modal */}
      {rejectionDraft && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRejectionDraft(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Reject Leave Request
            </h3>
            <p className="text-xs text-slate-500">
              Declining {rejectionDraft.leave.employeeName}&apos;s {rejectionDraft.leave.leaveType} leave ({rejectionDraft.leave.days}d).
            </p>
            <textarea
              value={rejectionDraft.note}
              onChange={(e) => setRejectionDraft({ ...rejectionDraft, note: e.target.value })}
              rows={3}
              placeholder="Optional rejection remark..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectionDraft(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleReviewLeave(rejectionDraft.leave, 'rejected', rejectionDraft.note)}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
