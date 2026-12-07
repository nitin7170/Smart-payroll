import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Link2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { OvertimeDutyType, OvertimeEntry } from '../types/models';
import { formatDateDDMMYYYY, formatINR, getTodayISO } from '../utils/calculations';

const DUTY_TYPES: { value: OvertimeDutyType; label: string; multiplier: number }[] = [
  { value: 'regular_ot', label: 'Regular Overtime', multiplier: 1 },
  { value: 'sunday_duty', label: 'Sunday Duty', multiplier: 1.5 },
  { value: 'holiday_duty', label: 'Holiday Duty', multiplier: 2 },
  { value: 'night_duty', label: 'Night Duty', multiplier: 1.5 },
];

export const OvertimeView: React.FC = () => {
  const {
    employees,
    overtimeEntries,
    payrolls,
    settings,
    currentUserProfile,
    role,
    can,
    saveOvertimeEntry,
    deleteOvertimeEntry,
    savePayroll,
    getAdminEmailsList,
    notify,
  } = useApp();

  const isAdmin = role !== 'EMPLOYEE';
  const canApprove = can('manage_payroll') || can('manage_attendance');
  const canDelete = can('delete_records');
  const todayISO = getTodayISO();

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

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [modalOpen, setModalOpen] = useState(false);

  // Form
  const [empId, setEmpId] = useState(ownEmployee?.id || '');
  const [date, setDate] = useState(todayISO);
  const [dutyType, setDutyType] = useState<OvertimeDutyType>('regular_ot');
  const [additionalHours, setAdditionalHours] = useState('2');
  const [reason, setReason] = useState('');

  const selectedEmp = activeEmployees.find((e) => e.id === (isAdmin ? empId : ownEmployee?.id));
  const computedRate = useMemo(() => {
    if (!selectedEmp) return 0;
    const baseHourly =
      selectedEmp.overtimeRatePerHour > 0
        ? selectedEmp.overtimeRatePerHour
        : Math.round(((selectedEmp.monthlySalary / 30) / (selectedEmp.workingHours || 8)) * (settings.overtimeMultiplier || 1.5) * 100) / 100;
    const mult = DUTY_TYPES.find((d) => d.value === dutyType)?.multiplier ?? 1;
    return Math.round(baseHourly * mult * 100) / 100;
  }, [selectedEmp, dutyType, settings.overtimeMultiplier]);

  const computedPayable = Math.round((Number(additionalHours) || 0) * computedRate * 100) / 100;

  const visibleEntries = useMemo(() => {
    return overtimeEntries.filter((entry) => {
      if (!isAdmin && ownEmployee && entry.employeeId !== ownEmployee.id) return false;
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      return true;
    });
  }, [overtimeEntries, isAdmin, ownEmployee, statusFilter]);

  const totals = useMemo(() => {
    const scoped = isAdmin ? overtimeEntries : overtimeEntries.filter((e) => e.employeeId === ownEmployee?.id);
    return {
      pending: scoped.filter((e) => e.status === 'pending').length,
      approvedHours: Math.round(scoped.filter((e) => e.status === 'approved').reduce((s, e) => s + e.additionalHours, 0) * 10) / 10,
      approvedPay: scoped.filter((e) => e.status === 'approved').reduce((s, e) => s + e.payableAmount, 0),
      unlinkedApproved: scoped.filter((e) => e.status === 'approved' && !e.linkedPayrollId).length,
    };
  }, [overtimeEntries, isAdmin, ownEmployee]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = isAdmin ? activeEmployees.find((x) => x.id === empId) : ownEmployee;
    const hrs = Number(additionalHours);
    if (!emp || !Number.isFinite(hrs) || hrs <= 0 || hrs > 24) {
      notify('Enter valid additional hours between 0.5 and 24.', 'error');
      return;
    }

    const entry: OvertimeEntry = {
      id: `OT_${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeUid: emp.employeeUid || currentUserProfile?.uid || '',
      date,
      regularShift: `${emp.shiftStartTime || settings.workStartTime} - ${emp.shiftEndTime || settings.workEndTime}`,
      additionalHours: Math.round(hrs * 100) / 100,
      dutyType,
      reason: reason.trim().slice(0, 400) || 'Extra duty work',
      hourlyRate: computedRate,
      payableAmount: computedPayable,
      status: isAdmin ? 'approved' : 'pending',
      approvedBy: isAdmin ? currentUserProfile?.displayName || 'Admin' : '',
      reviewNote: '',
      linkedPayrollId: '',
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveOvertimeEntry(entry, true);
    setModalOpen(false);
    setReason('');
  };

  const handleDecision = async (entry: OvertimeEntry, decision: 'approved' | 'rejected') => {
    await saveOvertimeEntry(
      {
        ...entry,
        status: decision,
        approvedBy: currentUserProfile?.displayName || 'Admin',
        reviewNote: decision === 'rejected' ? 'Rejected by administrator' : 'Approved for payroll',
      },
      false
    );
  };

  // Link approved overtime entry to matching Draft / Under Review payroll cycle EXACTLY ONCE
  const handleLinkToPayroll = async (entry: OvertimeEntry) => {
    if (entry.status !== 'approved') return;
    if (entry.linkedPayrollId) {
      notify('This overtime entry is already linked to a payroll statement.', 'error');
      return;
    }

    const targetPayroll = payrolls.find(
      (p) =>
        p.employeeId === entry.employeeId &&
        p.payrollStartDate <= entry.date &&
        p.payrollEndDate >= entry.date &&
        (p.status === 'draft' || p.status === 'under_review')
    );

    if (!targetPayroll) {
      notify(
        `No open Draft/Under Review payroll cycle covers ${formatDateDDMMYYYY(entry.date)} for ${entry.employeeName}. Generate the payroll cycle first.`,
        'error'
      );
      return;
    }

    const updatedPayroll = {
      ...targetPayroll,
      overtimeHours: Math.round((targetPayroll.overtimeHours + entry.additionalHours) * 100) / 100,
      overtimePay: Math.round((targetPayroll.overtimePay + entry.payableAmount) * 100) / 100,
      grossEarnings: Math.round((targetPayroll.grossEarnings + entry.payableAmount) * 100) / 100,
      netSalary: Math.round((targetPayroll.netSalary + entry.payableAmount) * 100) / 100,
      notes: `${targetPayroll.notes ? `${targetPayroll.notes} | ` : ''}Linked Extra Duty ${entry.dutyType.replace('_', ' ')} (${entry.additionalHours}h on ${entry.date})`.slice(0, 300),
    };

    await savePayroll(updatedPayroll, false);
    await saveOvertimeEntry(
      {
        ...entry,
        linkedPayrollId: targetPayroll.id,
        reviewNote: `Linked once to payroll ${targetPayroll.payrollStartDate}–${targetPayroll.payrollEndDate}`,
      },
      false
    );
    notify(`Linked ${formatINR(entry.payableAmount)} extra duty to ${entry.employeeName}'s payroll (locked against duplicate linking).`);
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#FFF4DB] dark:bg-amber-950/35 border border-amber-200/60 dark:border-amber-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">Pending Approvals</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-amber-950 dark:text-white">
            {totals.pending}
          </div>
        </div>
        <div className="bg-[#E3F0FF] dark:bg-blue-950/35 border border-blue-200/60 dark:border-blue-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">Approved Hours</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-blue-950 dark:text-white">
            {totals.approvedHours}h
          </div>
        </div>
        <div className="bg-[#DDF8E8] dark:bg-emerald-950/35 border border-emerald-200/60 dark:border-emerald-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Approved Payable</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-emerald-950 dark:text-white">
            {formatINR(totals.approvedPay)}
          </div>
        </div>
        <div className="bg-[#EFE6FF] dark:bg-purple-950/35 border border-purple-200/60 dark:border-purple-800/50 rounded-2xl p-4">
          <div className="text-xs font-semibold text-purple-800 dark:text-purple-300">Ready to Link</div>
          <div className="mt-1 font-display font-extrabold text-2xl tabular-nums text-purple-950 dark:text-white">
            {totals.unlinkedApproved}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl self-start">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl capitalize ${
                statusFilter === st
                  ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setEmpId(ownEmployee?.id || activeEmployees[0]?.id || '');
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold shadow-[0_4px_12px_rgba(0,98,230,0.28)]"
        >
          <Plus className="w-4 h-4" />
          Log Overtime / Extra Duty
        </button>
      </div>

      {/* Overtime Register Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
            Overtime &amp; Extra Duty Register ({visibleEntries.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Approved entries link to Payroll once and are permanently locked against duplicate payouts.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-3">Date &amp; Shift</th>
                <th className="py-3 px-3">Duty Type</th>
                <th className="py-3 px-3">Hours &amp; Payable</th>
                <th className="py-3 px-3">Reason</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No overtime or extra duty records found.
                  </td>
                </tr>
              ) : (
                visibleEntries.map((entry) => {
                  const dutyLabel = DUTY_TYPES.find((d) => d.value === entry.dutyType)?.label || entry.dutyType;
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {entry.employeeName}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatDateDDMMYYYY(entry.date)}
                        <div className="text-[11px] text-slate-500">{entry.regularShift}</div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {dutyLabel}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {entry.additionalHours}h · {formatINR(entry.payableAmount)}
                        </div>
                        <div className="text-[11px] text-slate-500">@{formatINR(entry.hourlyRate)}/hr</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 max-w-xs">{entry.reason}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div
                          className={`font-bold capitalize ${
                            entry.status === 'approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : entry.status === 'rejected'
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {entry.status}
                        </div>
                        {entry.linkedPayrollId && (
                          <div className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                            Linked to Payroll
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {entry.status === 'pending' && canApprove && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDecision(entry, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDecision(entry, 'rejected')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 font-semibold"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}
                          {entry.status === 'approved' && !entry.linkedPayrollId && canApprove && (
                            <button
                              type="button"
                              onClick={() => void handleLinkToPayroll(entry)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 text-white font-semibold"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              Link to Payroll
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void deleteOvertimeEntry(entry.id)}
                              className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Overtime Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-blue-600" />
                <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                  Record Overtime / Extra Duty
                </h3>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            {isAdmin && (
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Additional Hours</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="24"
                  value={additionalHours}
                  onChange={(e) => setAdditionalHours(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Extra Duty Type</label>
              <select
                value={dutyType}
                onChange={(e) => setDutyType(e.target.value as OvertimeDutyType)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {DUTY_TYPES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label} ({d.multiplier}x rate)
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                Calculated Payable (@{formatINR(computedRate)}/hr)
              </span>
              <span className="font-mono font-extrabold text-base text-blue-700 dark:text-blue-300 tabular-nums">
                {formatINR(computedPayable)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Reason / Duty Notes</label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder="e.g., Sunday unloading truck arrival / emergency dispatch support"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold"
              >
                {isAdmin ? 'Save & Approve' : 'Submit for Approval'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
