import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Briefcase,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  Edit3,
  HandCoins,
  Plus,
  Receipt,
  RotateCcw,
  Share2,
  TrendingUp,
  UserMinus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Employee, ExpenseClaim, SalaryAdvance } from '../../types/models';
import {
  calculateLeaveBalance,
  formatDateDDMMYYYY,
  formatINR,
  getTodayISO,
} from '../../utils/calculations';
import { EditAdvanceModal } from '../advances/EditAdvanceModal';
import { AdvanceReceiptPreviewModal } from '../advances/AdvanceReceiptPreviewModal';
import { ExpenseReceiptPreviewModal } from '../expenses/ExpenseReceiptPreviewModal';

const NOTICE_PRESET_DAYS = [
  { days: 15, label: '15 Days' },
  { days: 30, label: '30d (1 Mo)' },
  { days: 45, label: '45 Days' },
  { days: 60, label: '60d (2 Mo)' },
  { days: 90, label: '90d (3 Mo)' },
];

const EXIT_REASON_OPTIONS = [
  'Better Opportunity',
  'Personal / Family',
  'Relocation',
  'Health Reason',
  'Higher Studies',
  'Mutual Separation',
  'Performance / Termination',
  'Other',
];

function addDaysToISO(isoDate: string, days: number): string {
  if (!isoDate || isoDate.length < 10) return getTodayISO();
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return getTodayISO();
  const dt = new Date(Date.UTC(y, m - 1, d + Math.max(0, Math.round(days))));
  return dt.toISOString().slice(0, 10);
}

function diffCalendarDaysISO(fromISO: string, toISO: string): number {
  if (!fromISO || !toISO) return 0;
  const [y1, m1, d1] = fromISO.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = toISO.slice(0, 10).split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export type ExtraEmployeeProfileTab = 'leave' | 'advances' | 'work_history' | 'expenses';

export const EmployeeExtraProfilePanels: React.FC<{
  employee: Employee;
  activeTab: ExtraEmployeeProfileTab;
}> = ({ employee, activeTab }) => {
  const { leaves, advances, workTasks, expenses, settings, can, navigateTo, notify } = useApp();
  const canManageAdvances = can('manage_advances');
  const [editingAdvance, setEditingAdvance] = useState<SalaryAdvance | null>(null);
  const [previewReceiptAdvance, setPreviewReceiptAdvance] = useState<SalaryAdvance | null>(null);
  const [previewReceiptExpense, setPreviewReceiptExpense] = useState<ExpenseClaim | null>(null);

  const empLeaves = useMemo(
    () =>
      leaves
        .filter((l) => l.employeeId === employee.id)
        .sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [leaves, employee.id]
  );

  const leaveBal = useMemo(
    () => calculateLeaveBalance(employee.id, leaves, settings),
    [employee.id, leaves, settings]
  );

  const empAdvances = useMemo(
    () =>
      advances
        .filter((a) => a.employeeId === employee.id)
        .sort((a, b) => b.advanceDate.localeCompare(a.advanceDate)),
    [advances, employee.id]
  );

  const empTasks = useMemo(
    () =>
      workTasks
        .filter(
          (t) =>
            t.employeeId === employee.id ||
            (t.assignedEmployeeIds && t.assignedEmployeeIds.includes(employee.id))
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [workTasks, employee.id]
  );

  const empExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.employeeId === employee.id)
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
    [expenses, employee.id]
  );

  if (activeTab === 'leave') {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="p-3 rounded-2xl bg-[#EEF5FF] dark:bg-blue-950/40 text-center">
            <div className="text-[10px] font-bold text-blue-700 dark:text-blue-300">Casual (CL)</div>
            <div className="font-display font-extrabold text-base text-slate-900 dark:text-white mt-0.5">
              {leaveBal.casualRemaining} / {leaveBal.casualQuota}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#EBFBF2] dark:bg-emerald-950/40 text-center">
            <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">Sick (SL)</div>
            <div className="font-display font-extrabold text-base text-slate-900 dark:text-white mt-0.5">
              {leaveBal.sickRemaining} / {leaveBal.sickQuota}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#F5EEFF] dark:bg-purple-950/40 text-center">
            <div className="text-[10px] font-bold text-purple-700 dark:text-purple-300">Earned (EL)</div>
            <div className="font-display font-extrabold text-base text-slate-900 dark:text-white mt-0.5">
              {leaveBal.earnedRemaining} / {leaveBal.earnedQuota}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <CalendarOff className="w-4 h-4 text-teal-600" />
              Leave History ({empLeaves.length})
            </span>
            <button
              type="button"
              onClick={() => navigateTo('leaves')}
              className="text-blue-600 font-bold hover:underline"
            >
              Open Leave Manager
            </button>
          </div>
          {empLeaves.length === 0 ? (
            <div className="py-6 text-center text-slate-400">No leave applications recorded yet.</div>
          ) : (
            empLeaves.map((l) => (
              <div
                key={l.id}
                className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white uppercase">
                    {l.leaveType} Leave · {l.days}d {l.isHalfDay ? '(Half Day)' : ''}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {formatDateDDMMYYYY(l.startDate)} – {formatDateDDMMYYYY(l.endDate)}
                    {l.reason ? ` · ${l.reason}` : ''}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase ${
                    l.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-700'
                      : l.status === 'rejected'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {l.status}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (activeTab === 'advances') {
    const outstanding = empAdvances.reduce((s, a) => s + a.outstandingBalance, 0);
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-display font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <HandCoins className="w-4 h-4 text-orange-600" />
              Salary Advances ({empAdvances.length})
            </div>
            <div className="text-[11px] text-slate-500">
              Current Outstanding: <strong className="text-rose-600">{formatINR(outstanding)}</strong>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('advances')}
            className="text-blue-600 font-bold hover:underline"
          >
            Manage Advances
          </button>
        </div>
        {empAdvances.length === 0 ? (
          <div className="py-6 text-center text-slate-400">No salary advances taken.</div>
        ) : (
          empAdvances.map((a) => (
            <div
              key={a.id}
              className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                  <span>
                    {formatINR(a.amount)} · {a.reason || 'Salary Advance'}
                  </span>
                  {a.adjustedInPreviousMonth && (
                    <span className="px-1.5 py-0.2 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 text-[9px] font-extrabold">
                      Adjusted in Prev Month{a.targetPayrollLabel ? ` · ${a.targetPayrollLabel}` : ''}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {formatDateDDMMYYYY(a.advanceDate)} · Recovered: {formatINR(a.recoveredAmount)}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                <div className="text-right mr-1">
                  <div className="font-bold text-rose-600">{formatINR(a.outstandingBalance)} due</div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">{a.status}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewReceiptAdvance(a)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#E7F8EE] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[10px] font-bold transition-colors"
                >
                  <Share2 className="w-3 h-3 shrink-0" />
                  <span>Share</span>
                </button>
                {canManageAdvances && (
                  <button
                    type="button"
                    onClick={() => setEditingAdvance(a)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#CFE0F7] dark:border-slate-700 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 text-[10px] font-bold transition-colors"
                  >
                    <Edit3 className="w-3 h-3 shrink-0" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
        {editingAdvance && (
          <EditAdvanceModal
            advance={editingAdvance}
            employee={employee}
            onClose={() => setEditingAdvance(null)}
          />
        )}
        {previewReceiptAdvance && (
          <AdvanceReceiptPreviewModal
            advance={previewReceiptAdvance}
            employee={employee}
            settings={settings}
            mode="preview"
            onClose={() => setPreviewReceiptAdvance(null)}
            onNotify={notify}
          />
        )}
      </div>
    );
  }

  if (activeTab === 'work_history') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
            <Briefcase className="w-4 h-4 text-sky-600" />
            Daily Work History ({empTasks.length})
          </span>
          <button
            type="button"
            onClick={() => navigateTo('daily_work')}
            className="text-blue-600 font-bold hover:underline"
          >
            Open Work Register
          </button>
        </div>
        {empTasks.length === 0 ? (
          <div className="py-6 text-center text-slate-400">No daily work tasks assigned yet.</div>
        ) : (
          empTasks.map((t) => (
            <div
              key={t.id}
              className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-900 dark:text-white truncate">
                  {t.taskCode} · {t.title}
                </div>
                <div className="text-[11px] text-slate-500">
                  {formatDateDDMMYYYY(t.date)} · {t.category.replace('_', ' ')}
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-[10px] font-bold uppercase shrink-0">
                {t.status.replace('_', ' ')}
              </span>
            </div>
          ))
        )}
      </div>
    );
  }

  // expenses tab
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
          <Receipt className="w-4 h-4 text-rose-600" />
          Expense Claims ({empExpenses.length})
        </span>
        <button
          type="button"
          onClick={() => navigateTo('expenses')}
          className="text-blue-600 font-bold hover:underline"
        >
          Open Expenses
        </button>
      </div>
      {empExpenses.length === 0 ? (
        <div className="py-6 text-center text-slate-400">No expense claims submitted yet.</div>
      ) : (
        empExpenses.map((e) => (
          <div
            key={e.id}
            className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="font-bold text-slate-900 dark:text-white truncate">
                {e.claimCode} · {e.category.toUpperCase()} — {formatINR(e.amount)}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {formatDateDDMMYYYY(e.expenseDate)} · {e.description}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {e.status === 'reimbursed' && (
                <button
                  type="button"
                  onClick={() => setPreviewReceiptExpense(e)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#E7F8EE] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-[10px] font-bold transition-colors"
                >
                  <Share2 className="w-3 h-3 shrink-0" />
                  <span>Receipt</span>
                </button>
              )}
              <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[10px] font-bold uppercase shrink-0">
                {e.status.replace('_', ' ')}
              </span>
            </div>
          </div>
        ))
      )}
      {previewReceiptExpense && (
        <ExpenseReceiptPreviewModal
          expense={previewReceiptExpense}
          employee={employee}
          settings={settings}
          mode="preview"
          onClose={() => setPreviewReceiptExpense(null)}
          onNotify={notify}
        />
      )}
    </div>
  );
};

export const EmployeeLifecyclePanel: React.FC<{
  employee: Employee;
  canManage: boolean;
}> = ({ employee, canManage }) => {
  const { saveEmployee, currentUserProfile, settings, notify } = useApp();
  const todayISO = getTodayISO();
  const defaultNoticeDays = Math.max(
    0,
    Math.min(180, employee.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30)
  );

  const [revSalary, setRevSalary] = useState(String(employee.monthlySalary));
  const [revDate, setRevDate] = useState(todayISO);
  const [revReason, setRevReason] = useState('');
  const [showRevForm, setShowRevForm] = useState(false);

  const [showResignForm, setShowResignForm] = useState(false);
  const [exitMode, setExitMode] = useState<'notice' | 'immediate'>('notice');
  const [resignDate, setResignDate] = useState(employee.resignationDate || todayISO);
  const [noticeDays, setNoticeDays] = useState<number>(defaultNoticeDays);
  const [lwd, setLwd] = useState(
    employee.lastWorkingDate || addDaysToISO(employee.resignationDate || todayISO, defaultNoticeDays)
  );
  const [exitReason, setExitReason] = useState(employee.exitReason || 'Better Opportunity');
  const [customReason, setCustomReason] = useState('');
  const [settlementAmt, setSettlementAmt] = useState(String(employee.finalSettlementAmount || 0));
  const [settlementStatus, setSettlementStatus] = useState<'pending' | 'settled'>(
    employee.finalSettlementStatus === 'settled' ? 'settled' : 'pending'
  );
  const [settlementNotes, setSettlementNotes] = useState(employee.finalSettlementNotes || '');

  // Keep form synced when switching to another employee profile
  useEffect(() => {
    const baseNotice = Math.max(
      0,
      Math.min(180, employee.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30)
    );
    const baseResign = employee.resignationDate || getTodayISO();
    setShowResignForm(false);
    setShowRevForm(false);
    setRevSalary(String(employee.monthlySalary));
    setResignDate(baseResign);
    setNoticeDays(baseNotice);
    setLwd(employee.lastWorkingDate || addDaysToISO(baseResign, baseNotice));
    if (employee.exitReason && !EXIT_REASON_OPTIONS.includes(employee.exitReason)) {
      setExitReason('Other');
      setCustomReason(employee.exitReason);
    } else {
      setExitReason(employee.exitReason || 'Better Opportunity');
      setCustomReason('');
    }
    setSettlementAmt(String(employee.finalSettlementAmount || 0));
    setSettlementStatus(employee.finalSettlementStatus === 'settled' ? 'settled' : 'pending');
    setSettlementNotes(employee.finalSettlementNotes || '');
  }, [employee, settings.defaultNoticePeriodDays]);

  const isServingNotice =
    employee.status === 'active' && employee.resignationStatus === 'serving_notice';
  const hasExited = employee.status !== 'active' || employee.resignationStatus === 'left';

  const noticeProgress = useMemo(() => {
    if (!isServingNotice || !employee.lastWorkingDate) return null;
    const startISO = employee.resignationDate || todayISO;
    const total = Math.max(1, diffCalendarDaysISO(startISO, employee.lastWorkingDate));
    const remaining = diffCalendarDaysISO(todayISO, employee.lastWorkingDate);
    const served = Math.max(0, Math.min(total, total - Math.max(0, remaining)));
    const pct = Math.min(100, Math.max(0, Math.round((served / total) * 100)));
    return { total, remaining, served, pct, isDueOrOverdue: remaining <= 0 };
  }, [isServingNotice, employee.resignationDate, employee.lastWorkingDate, todayISO]);

  const openNoticeOrExitForm = (mode: 'notice' | 'immediate', presetSettled = false) => {
    const baseNotice = Math.max(
      0,
      Math.min(180, employee.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30)
    );
    const baseResign = employee.resignationDate || todayISO;
    setExitMode(mode);
    setResignDate(baseResign);
    setNoticeDays(baseNotice);
    setLwd(
      employee.lastWorkingDate ||
        (mode === 'notice' ? addDaysToISO(baseResign, baseNotice) : todayISO)
    );
    if (presetSettled) setSettlementStatus('settled');
    setShowResignForm(true);
  };

  const handleResignDateChange = (nextDate: string) => {
    setResignDate(nextDate);
    if (exitMode === 'notice' && nextDate) {
      setLwd(addDaysToISO(nextDate, noticeDays));
    }
  };

  const handleNoticeDaysChange = (nextDays: number) => {
    const clamped = Math.max(0, Math.min(180, Math.round(nextDays || 0)));
    setNoticeDays(clamped);
    if (resignDate) {
      setLwd(addDaysToISO(resignDate, clamped));
    }
  };

  const handleAddRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextSal = Math.max(0, Number(revSalary) || 0);
    if (!nextSal) {
      notify('Enter a valid revised salary.', 'error');
      return;
    }
    const entry = {
      id: `rev_${Date.now()}`,
      effectiveDate: revDate,
      previousSalary: employee.monthlySalary,
      newSalary: nextSal,
      reason: revReason.trim() || 'Annual / Performance Revision',
      approvedBy: currentUserProfile?.displayName || 'Admin',
    };
    await saveEmployee(
      {
        ...employee,
        monthlySalary: nextSal,
        salaryRevisions: [...(employee.salaryRevisions || []), entry],
        clientUpdatedAt: Date.now(),
      },
      false
    );
    setShowRevForm(false);
    setRevReason('');
  };

  const handleSaveResignation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lwd) {
      notify('Please select a Date of Leaving (Last Working Day).', 'error');
      return;
    }
    if (employee.joiningDate && lwd < employee.joiningDate) {
      notify('Date of Leaving cannot be earlier than the Joining Date.', 'error');
      return;
    }
    const resolvedReason = (
      exitReason === 'Other' ? customReason.trim() || 'Other' : exitReason
    ).slice(0, 200);
    const actualGapDays = resignDate ? diffCalendarDaysISO(resignDate, lwd) : noticeDays;
    const isShortened = noticeDays > 0 && actualGapDays < noticeDays;

    if (exitMode === 'notice') {
      await saveEmployee(
        {
          ...employee,
          status: 'active',
          resignationStatus: 'serving_notice',
          resignationDate: resignDate || todayISO,
          noticePeriodDays: noticeDays,
          lastWorkingDate: lwd,
          exitReason: resolvedReason,
          noticeBuyoutOrWaived: isShortened,
          finalSettlementNotes: settlementNotes.trim().slice(0, 400),
          clientUpdatedAt: Date.now(),
        },
        false
      );
      notify(
        `${employee.fullName} placed on ${noticeDays}-day notice period. Date of Leaving: ${formatDateDDMMYYYY(lwd)}.`,
        'success'
      );
    } else {
      await saveEmployee(
        {
          ...employee,
          status: settlementStatus === 'settled' ? 'archived' : 'inactive',
          resignationStatus: 'left',
          resignationDate: resignDate || lwd,
          noticePeriodDays: noticeDays,
          lastWorkingDate: lwd,
          exitReason: resolvedReason,
          noticeBuyoutOrWaived: isShortened,
          finalSettlementStatus: settlementStatus,
          finalSettlementAmount: Math.max(0, Number(settlementAmt) || 0),
          finalSettlementNotes: settlementNotes.trim().slice(0, 400),
          clientUpdatedAt: Date.now(),
        },
        false
      );
      notify(
        `Exit recorded for ${employee.fullName} (Date of Leaving: ${formatDateDDMMYYYY(lwd)}).`,
        'success'
      );
    }
    setShowResignForm(false);
  };

  const handleWithdrawResignation = async () => {
    await saveEmployee(
      {
        ...employee,
        status: 'active',
        resignationStatus: 'withdrawn',
        lastWorkingDate: '',
        clientUpdatedAt: Date.now(),
      },
      false
    );
    notify(`Resignation withdrawn for ${employee.fullName}. Employee remains Active.`, 'success');
  };

  const handleArchiveToggle = async () => {
    if (employee.status === 'archived') {
      await saveEmployee(
        {
          ...employee,
          status: 'active',
          resignationStatus: '',
          clientUpdatedAt: Date.now(),
        },
        false
      );
      notify(`${employee.fullName} restored to Active status.`, 'success');
      return;
    }
    if (!employee.lastWorkingDate) {
      openNoticeOrExitForm('immediate', true);
      notify('Please enter Date of Leaving (Last Working Day) before archiving.', 'info');
      return;
    }
    await saveEmployee(
      {
        ...employee,
        status: 'archived',
        resignationStatus: 'left',
        clientUpdatedAt: Date.now(),
      },
      false
    );
  };

  const actualGapPreview = resignDate && lwd ? diffCalendarDaysISO(resignDate, lwd) : noticeDays;
  const isNoticeShortenedPreview = noticeDays > 0 && actualGapPreview < noticeDays;

  return (
    <div className="space-y-3 mt-3">
      {/* Salary Revision History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            Salary Revisions ({(employee.salaryRevisions || []).length})
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setRevSalary(String(employee.monthlySalary));
                setShowRevForm((v) => !v);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Revise Salary
            </button>
          )}
        </div>

        {showRevForm && canManage && (
          <form onSubmit={handleAddRevision} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold mb-1">New Monthly Salary (₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={revSalary}
                  onChange={(e) => setRevSalary(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">Effective Date</label>
                <input
                  type="date"
                  required
                  value={revDate}
                  onChange={(e) => setRevDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>
            <input
              type="text"
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
              placeholder="Revision reason (e.g., Annual increment, Promotion)"
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRevForm(false)} className="px-3 py-1 rounded-xl text-slate-500 font-bold">
                Cancel
              </button>
              <button type="submit" className="px-3 py-1 rounded-xl bg-emerald-600 text-white font-bold">
                Save Revision
              </button>
            </div>
          </form>
        )}

        {(employee.salaryRevisions || []).length === 0 ? (
          <div className="text-slate-400">No salary revisions recorded yet.</div>
        ) : (
          <div className="space-y-1.5">
            {(employee.salaryRevisions || []).map((r) => (
              <div
                key={r.id}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {formatINR(r.previousSalary)} → {formatINR(r.newSalary)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {formatDateDDMMYYYY(r.effectiveDate)} · {r.reason} (by {r.approvedBy})
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Resignation, Notice Period & Exit Settlement */}
      {(canManage || isServingNotice || hasExited) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-amber-600" />
              Resignation, Notice Period &amp; Exit
            </span>
            {canManage && (
              <div className="flex flex-wrap items-center gap-1.5">
                {!isServingNotice && !hasExited && (
                  <button
                    type="button"
                    onClick={() => openNoticeOrExitForm('notice')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold hover:bg-amber-100 transition-colors"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    Resignation / Notice
                  </button>
                )}
                {hasExited && (
                  <button
                    type="button"
                    onClick={() => openNoticeOrExitForm('immediate')}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold"
                  >
                    Update Exit / Settlement
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleArchiveToggle()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {employee.status === 'archived' ? 'Restore Active' : 'Archive'}
                </button>
              </div>
            )}
          </div>

          {/* Active Notice Period Tracker */}
          {isServingNotice && noticeProgress && !showResignForm && (
            <div
              className={`p-3.5 rounded-2xl border space-y-2.5 ${
                noticeProgress.isDueOrOverdue
                  ? 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800'
                  : 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display font-extrabold text-xs sm:text-sm text-amber-950 dark:text-amber-200">
                  {noticeProgress.isDueOrOverdue
                    ? 'Last Working Day Reached — Complete Exit'
                    : `Serving Notice Period · ${noticeProgress.remaining} day${
                        noticeProgress.remaining === 1 ? '' : 's'
                      } left`}
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/90 dark:bg-slate-900 text-[10px] font-extrabold text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  Active until LWD
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="p-2 rounded-xl bg-white/80 dark:bg-slate-900/70">
                  <div className="text-[10px] text-slate-500">Resigned On</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {employee.resignationDate ? formatDateDDMMYYYY(employee.resignationDate) : '—'}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-white/80 dark:bg-slate-900/70">
                  <div className="text-[10px] text-slate-500">Notice Period</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {employee.noticePeriodDays ?? defaultNoticeDays} Days
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-white/80 dark:bg-slate-900/70">
                  <div className="text-[10px] text-slate-500">Date of Leaving</div>
                  <div className="font-mono font-extrabold text-rose-700 dark:text-rose-300 mt-0.5">
                    {employee.lastWorkingDate ? formatDateDDMMYYYY(employee.lastWorkingDate) : '—'}
                  </div>
                </div>
              </div>

              {/* Notice Progress Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 dark:text-slate-300">
                  <span>
                    {noticeProgress.served} of {noticeProgress.total} days served
                  </span>
                  <span>{noticeProgress.pct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/90 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      noticeProgress.isDueOrOverdue
                        ? 'bg-rose-500'
                        : 'bg-gradient-to-r from-amber-500 to-orange-500'
                    }`}
                    style={{ width: `${noticeProgress.pct}%` }}
                  />
                </div>
              </div>

              {employee.exitReason && (
                <div className="text-[11px] text-slate-700 dark:text-slate-300">
                  Reason: <strong>{employee.exitReason}</strong>
                  {employee.noticeBuyoutOrWaived && (
                    <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      (Shortened / Waived Notice)
                    </span>
                  )}
                </div>
              )}

              {canManage && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openNoticeOrExitForm('immediate')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold shadow-xs hover:bg-rose-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Complete Exit &amp; Settlement
                  </button>
                  <button
                    type="button"
                    onClick={() => openNoticeOrExitForm('notice')}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-bold"
                  >
                    Edit Notice / LWD
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleWithdrawResignation()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Withdraw
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Exited / Left Summary Card */}
          {hasExited && !showResignForm && (
            <div className="p-3.5 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800 space-y-1.5">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500">Date of Leaving (LWD): </span>
                  <strong className="font-mono text-rose-800 dark:text-rose-200">
                    {employee.lastWorkingDate ? formatDateDDMMYYYY(employee.lastWorkingDate) : 'Not recorded'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Resignation Date: </span>
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {employee.resignationDate ? formatDateDDMMYYYY(employee.resignationDate) : '—'}
                  </strong>
                </div>
              </div>
              {employee.exitReason && (
                <div className="text-[11px] text-slate-700 dark:text-slate-300">
                  Exit Reason: <strong>{employee.exitReason}</strong>
                  {typeof employee.noticePeriodDays === 'number' && (
                    <span className="text-slate-500"> · Notice Policy: {employee.noticePeriodDays}d</span>
                  )}
                </div>
              )}
              <div className="text-slate-700 dark:text-slate-300">
                Final Settlement: <strong>{formatINR(employee.finalSettlementAmount || 0)}</strong> (
                {(employee.finalSettlementStatus || 'pending').toUpperCase()})
              </div>
              {employee.finalSettlementNotes && (
                <div className="text-[11px] text-slate-500">{employee.finalSettlementNotes}</div>
              )}
            </div>
          )}

          {/* Resignation / Notice Period / Exit Form */}
          {showResignForm && canManage && (
            <form
              onSubmit={handleSaveResignation}
              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 space-y-3"
            >
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    setExitMode('notice');
                    setLwd(addDaysToISO(resignDate || todayISO, noticeDays));
                  }}
                  className={`py-2 px-2 rounded-lg text-[11px] font-extrabold transition ${
                    exitMode === 'notice'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Serve Notice Period
                </button>
                <button
                  type="button"
                  onClick={() => setExitMode('immediate')}
                  className={`py-2 px-2 rounded-lg text-[11px] font-extrabold transition ${
                    exitMode === 'immediate'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Complete Exit / Left
                </button>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {exitMode === 'notice'
                  ? 'Employee stays Active during notice period for attendance & payroll until Date of Leaving.'
                  : 'Marks employee Inactive/Archived immediately with Date of Leaving & final settlement.'}
              </p>

              {/* Notice Period Preset Chips */}
              <div>
                <label className="block text-[10px] font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
                  Notice Period (Company Default: {settings.defaultNoticePeriodDays ?? 30} Days)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {NOTICE_PRESET_DAYS.map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => handleNoticeDaysChange(preset.days)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${
                        noticeDays === preset.days
                          ? 'bg-[#0062E6] text-white border-transparent'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-0.5">
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={noticeDays}
                      onChange={(e) => handleNoticeDaysChange(Number(e.target.value))}
                      className="w-11 text-[11px] font-mono font-bold bg-transparent text-slate-900 dark:text-white outline-none text-center"
                    />
                    <span className="text-[10px] text-slate-400 font-bold">days</span>
                  </div>
                </div>
              </div>

              {/* Dates Row */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold mb-1">Resignation Date</label>
                  <input
                    type="date"
                    required
                    value={resignDate}
                    onChange={(e) => handleResignDateChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1 text-rose-700 dark:text-rose-300">
                    Date of Leaving (LWD) *
                  </label>
                  <input
                    type="date"
                    required
                    value={lwd}
                    onChange={(e) => setLwd(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
              </div>

              {isNoticeShortenedPreview && (
                <div className="px-2.5 py-1.5 rounded-xl bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-[11px] font-semibold">
                  Notice shortened to {Math.max(0, actualGapPreview)} days (standard {noticeDays}d) — will be flagged as waived/shortened notice.
                </div>
              )}

              {/* Exit Reason */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold mb-1">Reason for Leaving</label>
                  <select
                    value={exitReason}
                    onChange={(e) => setExitReason(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                  >
                    {EXIT_REASON_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                {exitReason === 'Other' && (
                  <div>
                    <label className="block text-[10px] font-bold mb-1">Specify Reason</label>
                    <input
                      type="text"
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      placeholder="Enter exit reason..."
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                )}
              </div>

              {/* Settlement Details (shown on Complete Exit) */}
              {exitMode === 'immediate' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold mb-1">Final Settlement Amount (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={settlementAmt}
                      onChange={(e) => setSettlementAmt(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold mb-1">Settlement Status</label>
                    <select
                      value={settlementStatus}
                      onChange={(e) => setSettlementStatus(e.target.value as 'pending' | 'settled')}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                    >
                      <option value="pending">Pending Settlement (Inactive)</option>
                      <option value="settled">Settled &amp; Archive</option>
                    </select>
                  </div>
                </div>
              )}

              <input
                type="text"
                value={settlementNotes}
                onChange={(e) => setSettlementNotes(e.target.value)}
                placeholder={
                  exitMode === 'notice'
                    ? 'Handover notes, notice buyout remarks...'
                    : 'Settlement notes (gratuity, notice pay, advance adjustment, handover...)'
                }
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowResignForm(false)}
                  className="px-3 py-1.5 rounded-xl text-slate-500 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-white font-bold ${
                    exitMode === 'notice' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {exitMode === 'notice' ? 'Start Notice Period' : 'Save Exit & Date of Leaving'}
                </button>
              </div>
            </form>
          )}

          <p className="text-[11px] text-slate-500">
            Notice period keeps an employee active for attendance &amp; payroll until their Date of Leaving. Archiving preserves all past attendance, payslips, advances, and documents.
          </p>
        </div>
      )}
    </div>
  );
};
