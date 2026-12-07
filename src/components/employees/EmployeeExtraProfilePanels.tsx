import React, { useMemo, useState } from 'react';
import {
  Archive,
  Briefcase,
  CalendarOff,
  CheckCircle2,
  HandCoins,
  Plus,
  Receipt,
  TrendingUp,
  UserMinus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Employee } from '../../types/models';
import {
  calculateLeaveBalance,
  formatDateDDMMYYYY,
  formatINR,
  getTodayISO,
} from '../../utils/calculations';

export type ExtraEmployeeProfileTab = 'leave' | 'advances' | 'work_history' | 'expenses';

export const EmployeeExtraProfilePanels: React.FC<{
  employee: Employee;
  activeTab: ExtraEmployeeProfileTab;
}> = ({ employee, activeTab }) => {
  const { leaves, advances, workTasks, expenses, settings, navigateTo } = useApp();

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
              <div>
                <div className="font-bold text-slate-900 dark:text-white">
                  {formatINR(a.amount)} · {a.reason || 'Salary Advance'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {formatDateDDMMYYYY(a.advanceDate)} · Recovered: {formatINR(a.recoveredAmount)}
                </div>
              </div>
              <div className="text-right">
                <div className="font-bold text-rose-600">{formatINR(a.outstandingBalance)} due</div>
                <div className="text-[10px] uppercase font-bold text-slate-400">{a.status}</div>
              </div>
            </div>
          ))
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
            <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[10px] font-bold uppercase shrink-0">
              {e.status.replace('_', ' ')}
            </span>
          </div>
        ))
      )}
    </div>
  );
};

export const EmployeeLifecyclePanel: React.FC<{
  employee: Employee;
  canManage: boolean;
}> = ({ employee, canManage }) => {
  const { saveEmployee, currentUserProfile, notify } = useApp();

  const [revSalary, setRevSalary] = useState(String(employee.monthlySalary));
  const [revDate, setRevDate] = useState(getTodayISO());
  const [revReason, setRevReason] = useState('');
  const [showRevForm, setShowRevForm] = useState(false);

  const [showResignForm, setShowResignForm] = useState(false);
  const [resignDate, setResignDate] = useState(employee.resignationDate || getTodayISO());
  const [lwd, setLwd] = useState(employee.lastWorkingDate || getTodayISO());
  const [settlementAmt, setSettlementAmt] = useState(String(employee.finalSettlementAmount || 0));
  const [settlementStatus, setSettlementStatus] = useState<'pending' | 'settled'>(
    employee.finalSettlementStatus === 'settled' ? 'settled' : 'pending'
  );
  const [settlementNotes, setSettlementNotes] = useState(employee.finalSettlementNotes || '');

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
    await saveEmployee(
      {
        ...employee,
        status: settlementStatus === 'settled' ? 'archived' : 'inactive',
        resignationDate: resignDate,
        lastWorkingDate: lwd,
        finalSettlementStatus: settlementStatus,
        finalSettlementAmount: Math.max(0, Number(settlementAmt) || 0),
        finalSettlementNotes: settlementNotes.trim(),
        clientUpdatedAt: Date.now(),
      },
      false
    );
    setShowResignForm(false);
  };

  const handleArchiveToggle = async () => {
    const nextStatus = employee.status === 'archived' ? 'active' : 'archived';
    await saveEmployee(
      {
        ...employee,
        status: nextStatus,
        clientUpdatedAt: Date.now(),
      },
      false
    );
  };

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

      {/* Resignation, Final Settlement & Archive (Preserves all historical records) */}
      {canManage && (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <UserMinus className="w-4 h-4 text-amber-600" />
              Exit, Final Settlement &amp; Archive
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowResignForm((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold"
              >
                {employee.resignationDate ? 'Update Settlement' : 'Resignation / Exit'}
              </button>
              <button
                type="button"
                onClick={() => void handleArchiveToggle()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
              >
                <Archive className="w-3.5 h-3.5" />
                {employee.status === 'archived' ? 'Restore Active' : 'Archive Employee'}
              </button>
            </div>
          </div>

          {employee.resignationDate && !showResignForm && (
            <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800 space-y-1">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                Resigned: {formatDateDDMMYYYY(employee.resignationDate)} · Last Working Day:{' '}
                {employee.lastWorkingDate ? formatDateDDMMYYYY(employee.lastWorkingDate) : '—'}
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                Final Settlement: <strong>{formatINR(employee.finalSettlementAmount || 0)}</strong> (
                {(employee.finalSettlementStatus || 'pending').toUpperCase()})
              </div>
              {employee.finalSettlementNotes && (
                <div className="text-[11px] text-slate-500">{employee.finalSettlementNotes}</div>
              )}
            </div>
          )}

          {showResignForm && (
            <form onSubmit={handleSaveResignation} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold mb-1">Resignation Date</label>
                  <input
                    type="date"
                    required
                    value={resignDate}
                    onChange={(e) => setResignDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Last Working Date</label>
                  <input
                    type="date"
                    required
                    value={lwd}
                    onChange={(e) => setLwd(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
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
                    <option value="pending">Pending Settlement</option>
                    <option value="settled">Settled &amp; Archive</option>
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={settlementNotes}
                onChange={(e) => setSettlementNotes(e.target.value)}
                placeholder="Notes (gratuity, notice pay, advance adjustment, handover...)"
                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowResignForm(false)} className="px-3 py-1.5 rounded-xl text-slate-500 font-bold">
                  Cancel
                </button>
                <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 text-white font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Save Exit &amp; Settlement
                </button>
              </div>
            </form>
          )}

          <p className="text-[11px] text-slate-500">
            Archiving keeps all past attendance, payslips, advances, and documents safely preserved instead of permanently deleting records.
          </p>
        </div>
      )}
    </div>
  );
};
