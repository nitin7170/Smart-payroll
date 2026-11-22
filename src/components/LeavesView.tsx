import React, { useMemo, useState } from 'react';
import { CalendarDays, Check, Plus, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord, LeaveRequest, LeaveType } from '../types/models';
import {
  calculateLeaveBalance,
  countDaysInclusive,
  formatDateDDMMYYYY,
  getDateRangeISO,
  getTodayISO,
} from '../utils/calculations';

const LEAVE_TYPES: { value: LeaveType; label: string }[] = [
  { value: 'casual', label: 'Casual Leave (Paid)' },
  { value: 'sick', label: 'Sick Leave (Paid)' },
  { value: 'paid', label: 'Paid Earned Leave' },
  { value: 'unpaid', label: 'Unpaid Leave (LWP)' },
  { value: 'emergency', label: 'Emergency Leave' },
];

export const LeavesView: React.FC = () => {
  const {
    employees,
    leaves,
    settings,
    currentUserProfile,
    can,
    saveLeave,
    saveBulkAttendance,
    getAdminEmailsList,
  } = useApp();

  const canApprove = can('manage_leaves');
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [empId, setEmpId] = useState(activeEmployees[0]?.id || '');
  const [leaveType, setLeaveType] = useState<LeaveType>('casual');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [endDate, setEndDate] = useState(getTodayISO());
  const [reason, setReason] = useState('');

  const filteredLeaves = useMemo(
    () =>
      leaves.filter((l) =>
        statusFilter === 'all' ? true : l.status === statusFilter
      ),
    [leaves, statusFilter]
  );

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = activeEmployees.find((item) => item.id === (empId || activeEmployees[0]?.id));
    if (!emp) return;

    const days = countDaysInclusive(startDate, endDate);
    const req: LeaveRequest = {
      id: `LV_${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeUid: emp.employeeUid || currentUserProfile?.uid || '',
      leaveType,
      startDate,
      endDate,
      days,
      reason: reason.trim().slice(0, 400),
      status: 'pending',
      approvedBy: '',
      rejectionReason: '',
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveLeave(req, true);
    setModalOpen(false);
    setReason('');
  };

  const handleReviewLeave = async (leave: LeaveRequest, decision: 'approved' | 'rejected') => {
    await saveLeave(
      {
        ...leave,
        status: decision,
        approvedBy: currentUserProfile?.displayName || 'Admin',
        rejectionReason: decision === 'rejected' ? 'Declined by manager' : '',
        clientUpdatedAt: Date.now(),
      },
      false
    );

    // Automatic attendance & payroll adjustment when leave is approved
    if (decision === 'approved') {
      const emp = employees.find((e) => e.id === leave.employeeId);
      if (emp) {
        const dates = getDateRangeISO(leave.startDate, leave.endDate);
        const attStatus: AttendanceRecord['status'] =
          leave.leaveType === 'unpaid'
            ? 'unpaid_leave'
            : leave.leaveType === 'sick'
            ? 'medical_leave'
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
          shiftName: 'Approved Leave',
          checkInTime: '',
          checkOutTime: '',
          workHours: 0,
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
          notes: `Approved ${leave.leaveType} leave: ${leave.reason}`,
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
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl self-start">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl capitalize transition-all ${
                statusFilter === st
                  ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setEmpId(activeEmployees[0]?.id || '');
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold hover:opacity-95 shadow-[0_4px_12px_rgba(0,98,230,0.28)] whitespace-nowrap active:scale-95 transition-all"
        >
          <Plus className="w-4 h-4" />
          Apply Leave
        </button>
      </div>

      {/* Leave Applications Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
            Leave Applications &amp; Approvals ({filteredLeaves.length})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Approved leaves automatically sync to attendance &amp; payroll deductions
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-3">Leave Type</th>
                <th className="py-3 px-3">Dates &amp; Days</th>
                <th className="py-3 px-3">Reason</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLeaves.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No leave applications found.
                  </td>
                </tr>
              ) : (
                filteredLeaves.map((lv) => (
                  <tr key={lv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{lv.employeeName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{lv.employeeId}</div>
                    </td>
                    <td className="py-3 px-3 capitalize font-medium text-slate-800 whitespace-nowrap">
                      {lv.leaveType} Leave
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDateDDMMYYYY(lv.startDate)} to {formatDateDDMMYYYY(lv.endDate)}
                      <div className="text-[11px] text-slate-500">{lv.days} day(s)</div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 max-w-xs">{lv.reason}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`uppercase font-semibold ${
                          lv.status === 'approved'
                            ? 'text-emerald-700'
                            : lv.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewLeave(lv, 'rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold"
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

      {/* Annual Leave Balance Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-emerald-700" />
            <h3 className="font-display font-bold text-sm text-slate-900">
              Employee Leave Balances ({new Date().getFullYear()})
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            Quotas: Casual {settings.casualLeaveQuotaPerYear}d · Sick {settings.sickLeaveQuotaPerYear}d · Paid {settings.paidLeaveQuotaPerYear}d
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-3 text-right">Casual (Rem / Quota)</th>
                <th className="py-2.5 px-3 text-right">Sick (Rem / Quota)</th>
                <th className="py-2.5 px-3 text-right">Paid (Rem / Quota)</th>
                <th className="py-2.5 px-3 text-right">Unpaid Taken</th>
                <th className="py-2.5 px-4 text-right">Emergency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {activeEmployees.map((emp) => {
                const bal = calculateLeaveBalance(emp.id, leaves, settings);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-sans">
                      <span className="font-medium text-slate-900">{emp.fullName}</span>
                      <span className="text-slate-500 ml-1.5 font-mono text-[11px]">{emp.employeeCode}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-800">
                      {bal.casualRemaining} / {bal.casualQuota}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-800">
                      {bal.sickRemaining} / {bal.sickQuota}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-700 font-semibold">
                      {bal.paidRemaining} / {bal.paidQuota}
                    </td>
                    <td className="py-2.5 px-3 text-right text-orange-700">{bal.unpaidUsed}d</td>
                    <td className="py-2.5 px-4 text-right text-slate-600">{bal.emergencyUsed}d</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Apply Leave Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-display font-bold text-base text-slate-900">Apply for Leave</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleApplyLeave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Employee</label>
                <select
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Leave Type</label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {LEAVE_TYPES.map((lt) => (
                    <option key={lt.value} value={lt.value}>
                      {lt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (e.target.value > endDate) setEndDate(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="text-xs text-slate-600 font-mono">
                Duration: <strong>{countDaysInclusive(startDate, endDate)} day(s)</strong>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason *</label>
                <textarea
                  rows={3}
                  required
                  maxLength={400}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                >
                  Submit Leave Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
