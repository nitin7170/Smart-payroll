import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Lock, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Employee, SalaryAdvance } from '../../types/models';
import { formatINR } from '../../utils/calculations';
import {
  findLockedPayrollForCycle,
  getAdvancePreviousCycleOption,
} from '../../services/payrollService';

const ADVANCE_REASON_PRESETS = ['Salary Advance', 'Mobile Recharge', 'Food'] as const;
type AdvanceReasonOption = (typeof ADVANCE_REASON_PRESETS)[number] | 'Others';

export interface EditAdvanceModalProps {
  advance: SalaryAdvance | null;
  employee?: Employee;
  onClose: () => void;
}

export const EditAdvanceModal: React.FC<EditAdvanceModalProps> = ({
  advance,
  employee,
  onClose,
}) => {
  const {
    employees,
    payrolls,
    settings,
    can,
    saveAdvance,
    deleteAdvance,
    getAdminEmailsList,
    notify,
  } = useApp();

  const canDelete = can('delete_records');

  const [draftDate, setDraftDate] = useState('');
  const [draftAmount, setDraftAmount] = useState<number>(0);
  const [draftMonthlyRecovery, setDraftMonthlyRecovery] = useState<number>(0);
  const [reasonOption, setReasonOption] = useState<AdvanceReasonOption>('Salary Advance');
  const [customReason, setCustomReason] = useState('');
  const [assignCycleMode, setAssignCycleMode] = useState<'auto' | 'prev_month'>('auto');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!advance) return;
    setDraftDate(advance.advanceDate || '');
    setDraftAmount(Number(advance.amount) || 0);
    setDraftMonthlyRecovery(Number(advance.monthlyRecoveryAmount) || 0);
    const trimmed = (advance.reason || '').trim();
    const matched = ADVANCE_REASON_PRESETS.find(
      (preset) => preset.toLowerCase() === trimmed.toLowerCase()
    );
    if (matched) {
      setReasonOption(matched);
      setCustomReason('');
    } else {
      setReasonOption('Others');
      setCustomReason(trimmed);
    }
    setAssignCycleMode(
      advance.targetPayrollEndDate && advance.adjustedInPreviousMonth ? 'prev_month' : 'auto'
    );
    setConfirmDelete(false);
    setSaving(false);
    setDeleting(false);
  }, [advance]);

  const resolvedEmployee = useMemo(
    () => employee || (advance ? employees.find((e) => e.id === advance.employeeId) : undefined),
    [employee, employees, advance]
  );

  const cycleInfo = useMemo(() => {
    if (!resolvedEmployee || !draftDate) {
      return { currentCycle: null, previousCycle: null, lockedPayroll: null };
    }
    return getAdvancePreviousCycleOption({
      employee: resolvedEmployee,
      advanceDate: draftDate,
      settings,
      payrolls,
    });
  }, [resolvedEmployee, draftDate, settings, payrolls]);

  if (!advance) return null;

  const isSettled = advance.status === 'settled' && advance.outstandingBalance <= 0;
  const minAllowedAmount = Math.max(1, Math.round(advance.recoveredAmount * 100) / 100);
  const previewOutstanding = Math.max(
    0,
    Math.round(((Number(draftAmount) || 0) - advance.recoveredAmount) * 100) / 100
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || draftAmount < minAllowedAmount) return;
    const finalReason = reasonOption === 'Others' ? customReason.trim() : reasonOption;
    if (!finalReason) return;

    let targetPayrollStartDate = advance.targetPayrollStartDate || '';
    let targetPayrollEndDate = advance.targetPayrollEndDate || '';
    let targetPayrollLabel = advance.targetPayrollLabel || '';
    let adjustedInPreviousMonth = Boolean(advance.adjustedInPreviousMonth);

    if (!isSettled) {
      if (assignCycleMode === 'prev_month') {
        const targetStart = cycleInfo.previousCycle?.startDate || advance.targetPayrollStartDate || '';
        const targetEnd = cycleInfo.previousCycle?.endDate || advance.targetPayrollEndDate || '';
        const targetLabel = cycleInfo.previousCycle?.shortLabel || advance.targetPayrollLabel || '';
        if (!targetEnd) {
          notify('No previous salary cycle found for this employee to adjust against.', 'error');
          return;
        }
        const locked = findLockedPayrollForCycle(
          advance.employeeId,
          targetStart,
          targetEnd,
          payrolls
        );
        if (locked) {
          notify(
            `Previous cycle (${targetLabel}) is already ${
              locked.status === 'paid' ? 'Paid' : 'Partially Paid'
            }. Reverse that payout first to assign this advance to the previous month.`,
            'error'
          );
          return;
        }
        targetPayrollStartDate = targetStart;
        targetPayrollEndDate = targetEnd;
        targetPayrollLabel = targetLabel;
        adjustedInPreviousMonth = draftDate > targetEnd;
      } else {
        targetPayrollStartDate = '';
        targetPayrollEndDate = '';
        targetPayrollLabel = '';
        adjustedInPreviousMonth = false;
      }
    }

    const cleanAmount = Math.round(draftAmount * 100) / 100;
    const cleanMonthly = Math.min(
      cleanAmount,
      Math.max(0, Math.round((Number(draftMonthlyRecovery) || 0) * 100) / 100)
    );
    const outstandingBalance = Math.max(
      0,
      Math.round((cleanAmount - advance.recoveredAmount) * 100) / 100
    );

    setSaving(true);
    try {
      await saveAdvance(
        {
          ...advance,
          advanceDate: draftDate,
          amount: cleanAmount,
          monthlyRecoveryAmount: cleanMonthly,
          outstandingBalance,
          reason: finalReason.slice(0, 300),
          status: outstandingBalance <= 0 ? 'settled' : 'active',
          targetPayrollStartDate,
          targetPayrollEndDate,
          targetPayrollLabel,
          adjustedInPreviousMonth,
          adminEmails: getAdminEmailsList(),
          clientUpdatedAt: Date.now(),
        },
        false
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteAdvance(advance.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-24 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-3xl w-full max-w-md max-h-[86vh] overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#1A85FF] to-[#0062E6] px-5 py-4 flex items-center justify-between gap-3 text-white shrink-0">
          <div className="min-w-0">
            <h3 className="font-display font-extrabold text-base leading-tight">
              Edit Salary Advance
            </h3>
            <p className="text-[11px] text-blue-100 truncate mt-0.5">
              {resolvedEmployee?.fullName || advance.employeeName} (
              {resolvedEmployee?.employeeCode || advance.employeeId})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit advance modal"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                Advance Date *
              </label>
              <input
                type="date"
                required
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="w-full px-3 py-2.5 font-mono font-bold border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                Advance Amount (₹) *
              </label>
              <input
                type="number"
                required
                min={minAllowedAmount}
                value={draftAmount === 0 ? '' : draftAmount}
                onChange={(e) =>
                  setDraftAmount(e.target.value === '' ? 0 : Number(e.target.value))
                }
                className="w-full px-3 py-2.5 font-display font-extrabold text-sm tabular-nums border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
              />
            </div>
          </div>

          <div className="rounded-2xl bg-[#FFF8E6] dark:bg-amber-950/35 border border-[#FCE1A0] dark:border-amber-800/60 p-3 space-y-1.5">
            <label className="block text-[11px] font-bold text-[#92400E] dark:text-amber-200">
              Monthly Recovery Cap (₹ — 0 = Full in Cycle)
            </label>
            <input
              type="number"
              required
              min={0}
              max={draftAmount || undefined}
              value={draftMonthlyRecovery}
              onChange={(e) => setDraftMonthlyRecovery(Math.max(0, Number(e.target.value)))}
              className="w-full px-3 py-2 font-mono font-bold border border-[#F5D27D] dark:border-amber-700 rounded-xl bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white"
            />
            <p className="text-[11px] text-amber-900/80 dark:text-amber-300">
              Recovered: <strong>{formatINR(advance.recoveredAmount)}</strong> · New Balance:{' '}
              <strong>{formatINR(previewOutstanding)}</strong>
            </p>
          </div>

          {!isSettled && (
            <div className="rounded-2xl bg-[#F5F3FF] dark:bg-indigo-950/30 border border-[#DDD6FE] dark:border-indigo-800/60 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-[#4C1D95] dark:text-indigo-200">
                  Adjust Against Salary Month
                </span>
                <span className="text-[10px] font-semibold text-indigo-700/80 dark:text-indigo-300">
                  Keeps real date
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAssignCycleMode('auto')}
                  className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                    assignCycleMode === 'auto'
                      ? 'bg-[#1A85FF] border-[#1A85FF] text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border-[#D4C4FF] dark:border-indigo-800 text-[#0F1F3D] dark:text-slate-200'
                  }`}
                >
                  <div className="text-[11px] font-extrabold leading-tight">Auto (Current)</div>
                  <div
                    className={`text-[9px] mt-0.5 truncate ${
                      assignCycleMode === 'auto'
                        ? 'text-blue-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {cycleInfo.currentCycle?.shortLabel || 'Same / next unpaid'}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!cycleInfo.previousCycle || Boolean(cycleInfo.lockedPayroll)}
                  onClick={() => setAssignCycleMode('prev_month')}
                  className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                    assignCycleMode === 'prev_month' && !cycleInfo.lockedPayroll
                      ? 'bg-[#6D28D9] border-[#6D28D9] text-white shadow-xs'
                      : !cycleInfo.previousCycle || cycleInfo.lockedPayroll
                      ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-white dark:bg-slate-900 border-[#D4C4FF] dark:border-indigo-800 text-[#0F1F3D] dark:text-slate-200'
                  }`}
                >
                  <div className="text-[11px] font-extrabold leading-tight flex items-center gap-1">
                    {cycleInfo.lockedPayroll && <Lock className="w-3 h-3 shrink-0" />}
                    <span>Previous Month</span>
                  </div>
                  <div
                    className={`text-[9px] mt-0.5 truncate ${
                      assignCycleMode === 'prev_month' && !cycleInfo.lockedPayroll
                        ? 'text-purple-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {cycleInfo.previousCycle
                      ? cycleInfo.lockedPayroll
                        ? `Locked (${cycleInfo.lockedPayroll.status === 'paid' ? 'Paid' : 'Partial'})`
                        : cycleInfo.previousCycle.shortLabel
                      : 'No prior cycle'}
                  </div>
                </button>
              </div>
              {cycleInfo.lockedPayroll && cycleInfo.previousCycle && (
                <div className="flex items-start gap-1.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl px-2.5 py-1.5">
                  <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                  <span>
                    {cycleInfo.previousCycle.shortLabel} is already{' '}
                    {cycleInfo.lockedPayroll.status === 'paid' ? 'Paid' : 'Partially Paid'}. Reverse that payout first to assign this advance to the previous month.
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                Remarks / Reason *
              </label>
              <div className="relative flex items-center">
                <select
                  value={reasonOption}
                  onChange={(e) => setReasonOption(e.target.value as AdvanceReasonOption)}
                  className="w-full appearance-none pl-3.5 pr-9 py-2.5 text-sm font-bold border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
                >
                  <option value="Salary Advance">Salary Advance</option>
                  <option value="Mobile Recharge">Mobile Recharge</option>
                  <option value="Food">Food</option>
                  <option value="Others">Others (Specify)</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3" />
              </div>
            </div>
            {reasonOption === 'Others' && (
              <div className="rounded-2xl bg-[#F6F2FF] dark:bg-purple-950/35 border border-[#DFCEFF] dark:border-purple-800/60 p-3">
                <label className="block text-[11px] font-bold text-[#6D28D9] dark:text-purple-300 mb-1">
                  Specify Reason *
                </label>
                <input
                  type="text"
                  required
                  maxLength={300}
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  placeholder="Enter custom reason..."
                  className="w-full px-3 py-2 border border-[#D4BFFF] dark:border-purple-700 rounded-xl bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={saving || deleting}
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || deleting}
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white font-extrabold shadow-md hover:opacity-95 disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>

          {canDelete && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full min-h-[40px] px-4 py-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-[#BE123C] dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete This Advance Entry</span>
                </button>
              ) : (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 space-y-2">
                  <p className="text-[11px] font-bold text-rose-800 dark:text-rose-200">
                    Delete this ₹{advance.amount.toLocaleString('en-IN')} advance permanently? Draft payrolls will recalculate automatically.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold"
                    >
                      Keep
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => void handleDelete()}
                      className="py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold disabled:opacity-60"
                    >
                      {deleting ? 'Deleting…' : 'Confirm Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>,
    document.body
  );
};
