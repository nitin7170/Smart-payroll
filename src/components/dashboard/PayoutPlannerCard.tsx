import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  ChevronDown,
  ChevronRight,
  Smartphone,
  Wallet,
} from 'lucide-react';
import type {
  AttendanceRecord,
  BusinessSettings,
  Employee,
  LeaveRequest,
  PayrollRecord,
  SalaryAdvance,
  SalaryPayment,
} from '../../types/models';
import {
  buildEmployeeCycleSchedules,
  calculatePayrollWithBreakdown,
} from '../../services/payrollService';
import { formatINR } from '../../utils/calculations';

interface PayoutPlannerCardProps {
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
  settings: BusinessSettings;
  todayISO: string;
  onUpdatePayoutMode?: (emp: Employee, mode: 'cash' | 'upi') => Promise<void>;
  onOpenAdvances: () => void;
  onOpenPayroll: () => void;
}

const DENOMINATIONS = [500, 200, 100, 50, 20, 10] as const;

interface PayoutEmployeeRow {
  employee: Employee;
  payableAmount: number;
  mode: 'cash' | 'upi';
  isFinalized: boolean;
}

interface AdvanceRiskRow {
  employee: Employee;
  outstandingAdvance: number;
  monthlySalary: number;
  ratioPct: number;
}

function computeDenominationsForPayouts(amounts: number[]) {
  const counts: Record<number, number> = {
    500: 0,
    200: 0,
    100: 0,
    50: 0,
    20: 0,
    10: 0,
  };
  let coinsRemainder = 0;

  for (const rawAmt of amounts) {
    let rem = Math.round(Math.max(0, rawAmt));
    for (const note of DENOMINATIONS) {
      const qty = Math.floor(rem / note);
      if (qty > 0) {
        counts[note] += qty;
        rem -= qty * note;
      }
    }
    coinsRemainder += rem;
  }

  const totalNotes = Object.values(counts).reduce((s, n) => s + n, 0);
  return { counts, coinsRemainder, totalNotes };
}

export const PayoutPlannerCard: React.FC<PayoutPlannerCardProps> = ({
  employees,
  attendance,
  leaves,
  payrolls,
  salaryPayments,
  advances,
  settings,
  todayISO,
  onUpdatePayoutMode,
  onOpenAdvances,
  onOpenPayroll,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [localModes, setLocalModes] = useState<Record<string, 'cash' | 'upi'>>({});
  const riskThresholdPct =
    typeof settings.advanceRiskThresholdPct === 'number' &&
    settings.advanceRiskThresholdPct >= 10
      ? settings.advanceRiskThresholdPct
      : 40;

  const plannerData = useMemo(() => {
    const schedules = buildEmployeeCycleSchedules({
      employees,
      attendance,
      payrolls,
      settings,
      referenceDateISO: todayISO,
    });

    const paidByPayrollId = new Map<string, number>();
    for (const p of salaryPayments) {
      if (p.payrollId && p.status !== 'reversed') {
        paidByPayrollId.set(
          p.payrollId,
          (paidByPayrollId.get(p.payrollId) || 0) + (p.amountPaid || 0)
        );
      }
    }

    const rows: PayoutEmployeeRow[] = [];
    for (const sched of schedules) {
      const emp = sched.employee;
      let remainingPayable = 0;
      let isFinalized = false;

      if (sched.currentPayroll) {
        isFinalized = true;
        const net = Math.max(0, sched.currentPayroll.netSalary || 0);
        const paid =
          sched.currentPayroll.status === 'paid'
            ? net
            : paidByPayrollId.get(sched.currentPayroll.id) || 0;
        remainingPayable = Math.max(0, Math.round((net - paid) * 100) / 100);
      } else {
        const calc = calculatePayrollWithBreakdown({
          employee: emp,
          payrollStartDate: sched.currentCycle.startDate,
          payrollEndDate: sched.currentCycle.endDate,
          cycleNumber: sched.currentCycle.cycleNumber,
          attendanceRecords: attendance,
          approvedLeaves: leaves,
          activeAdvances: advances,
          existingPayrolls: payrolls,
          settings,
          referenceDateISO: todayISO,
          adminEmails: [],
        });
        remainingPayable = Math.max(0, Math.round((calc.record.netSalary || 0) * 100) / 100);
      }

      const defaultMode: 'cash' | 'upi' =
        emp.preferredPayoutMode === 'cash'
          ? 'cash'
          : emp.preferredPayoutMode === 'upi' || emp.preferredPayoutMode === 'bank_transfer'
          ? 'upi'
          : emp.upiId && emp.upiId.trim().length > 0
          ? 'upi'
          : 'cash';

      const mode = localModes[emp.id] || defaultMode;
      rows.push({
        employee: emp,
        payableAmount: remainingPayable,
        mode,
        isFinalized,
      });
    }

    const cashRows = rows.filter((r) => r.mode === 'cash' && r.payableAmount > 0);
    const upiRows = rows.filter((r) => r.mode === 'upi' && r.payableAmount > 0);

    const totalCash = Math.round(cashRows.reduce((s, r) => s + r.payableAmount, 0) * 100) / 100;
    const totalUpi = Math.round(upiRows.reduce((s, r) => s + r.payableAmount, 0) * 100) / 100;
    const totalOutflow = Math.round((totalCash + totalUpi) * 100) / 100;
    const cashSharePct = totalOutflow > 0 ? Math.round((totalCash / totalOutflow) * 100) : 0;

    const denominations = computeDenominationsForPayouts(cashRows.map((r) => r.payableAmount));

    // Advance-to-salary risk alerts
    const outstandingByEmp = new Map<string, number>();
    for (const adv of advances) {
      if (adv.status === 'active' && adv.outstandingBalance > 0) {
        outstandingByEmp.set(
          adv.employeeId,
          (outstandingByEmp.get(adv.employeeId) || 0) + adv.outstandingBalance
        );
      }
    }

    const activeEmployees = employees.filter((e) => e.status === 'active');
    const advanceRisks: AdvanceRiskRow[] = [];
    for (const emp of activeEmployees) {
      const outstandingAdvance = Math.round((outstandingByEmp.get(emp.id) || 0) * 100) / 100;
      const monthlyBase =
        emp.monthlySalary > 0 ? emp.monthlySalary : Math.round((emp.dailyWage || 0) * 26);
      if (outstandingAdvance > 0 && monthlyBase > 0) {
        const ratioPct = Math.round((outstandingAdvance / monthlyBase) * 100);
        if (ratioPct >= riskThresholdPct) {
          advanceRisks.push({
            employee: emp,
            outstandingAdvance,
            monthlySalary: monthlyBase,
            ratioPct,
          });
        }
      }
    }
    advanceRisks.sort((a, b) => b.ratioPct - a.ratioPct);

    return {
      rows: rows.sort((a, b) => b.payableAmount - a.payableAmount),
      cashStaffCount: cashRows.length,
      upiStaffCount: upiRows.length,
      totalCash,
      totalUpi,
      totalOutflow,
      cashSharePct,
      denominations,
      advanceRisks,
    };
  }, [
    employees,
    attendance,
    leaves,
    payrolls,
    salaryPayments,
    advances,
    settings,
    todayISO,
    localModes,
    riskThresholdPct,
  ]);

  const toggleEmployeeMode = (row: PayoutEmployeeRow) => {
    const nextMode: 'cash' | 'upi' = row.mode === 'cash' ? 'upi' : 'cash';
    setLocalModes((prev) => ({ ...prev, [row.employee.id]: nextMode }));
    if (onUpdatePayoutMode) {
      void onUpdatePayoutMode(row.employee, nextMode);
    }
  };

  return (
    <section
      aria-label="Payout Day Cash and UPI Planner"
      className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3.5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <Wallet className="w-4 h-4 text-[#16A34A] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white leading-tight truncate">
              Payout Day Cash &amp; UPI Planner
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
              Cash drawer denomination sheet &amp; advance risk guard
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenPayroll}
          className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline shrink-0"
        >
          <span>Disburse</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Cash vs UPI Split */}
      <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-slate-800">
        <div className="pr-3 sm:pr-4 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Banknote className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
            <span className="truncate">Cash Needed</span>
          </div>
          <div className="mt-1 font-display font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-[#0F1F3D] dark:text-white tabular-nums truncate">
            {formatINR(plannerData.totalCash)}
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {plannerData.cashStaffCount}{' '}
            {plannerData.cashStaffCount === 1 ? 'person' : 'people'} ·{' '}
            {plannerData.denominations.totalNotes} notes
          </div>
        </div>

        <div className="pl-3 sm:pl-4 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Smartphone className="w-3.5 h-3.5 text-[#1A85FF] shrink-0" />
            <span className="truncate">UPI / Bank</span>
          </div>
          <div className="mt-1 font-display font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-[#0F1F3D] dark:text-white tabular-nums truncate">
            {formatINR(plannerData.totalUpi)}
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {plannerData.upiStaffCount}{' '}
            {plannerData.upiStaffCount === 1 ? 'person' : 'people'} · instant transfer
          </div>
        </div>
      </div>

      {/* Split Ratio Bar */}
      {plannerData.totalOutflow > 0 && (
        <div className="space-y-1">
          <div className="w-full h-1.5 rounded-full bg-[#1A85FF]/25 dark:bg-blue-950/70 overflow-hidden flex">
            <div
              className="h-full bg-[#16A34A] dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${plannerData.cashSharePct}%` }}
            />
            <div
              className="h-full bg-[#1A85FF] dark:bg-blue-500 transition-all duration-300"
              style={{ width: `${100 - plannerData.cashSharePct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Cash {plannerData.cashSharePct}%</span>
            <span>UPI / Bank {100 - plannerData.cashSharePct}%</span>
          </div>
        </div>
      )}

      {/* Exact Cash Note Denomination Strip (Per-employee optimal change) */}
      {plannerData.totalCash > 0 && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200">
              Cash Denomination Sheet
            </span>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Sized per employee payout
            </span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center tabular-nums">
            {DENOMINATIONS.map((note) => {
              const qty = plannerData.denominations.counts[note];
              return (
                <div
                  key={note}
                  className={`rounded-xl py-1.5 px-2 ${
                    qty > 0
                      ? 'bg-[#F0FDF4] dark:bg-emerald-950/40 text-[#0F1F3D] dark:text-emerald-100'
                      : 'bg-slate-50 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <div className="text-[10px] font-bold">₹{note}</div>
                  <div className="font-display font-extrabold text-xs sm:text-sm leading-tight mt-0.5">
                    ×{qty}
                  </div>
                </div>
              );
            })}
          </div>
          {plannerData.denominations.coinsRemainder > 0 && (
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              + ₹{plannerData.denominations.coinsRemainder} in coins / loose change
            </p>
          )}
        </div>
      )}

      {/* High Advance-to-Salary Risk Warnings */}
      {plannerData.advanceRisks.length > 0 && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#B45309] dark:text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Advance Risk Alert ({plannerData.advanceRisks.length} staff &ge; {riskThresholdPct}%
                of salary)
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAdvances}
              className="text-[11px] font-bold text-[#1A85FF] hover:underline shrink-0"
            >
              Review
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {plannerData.advanceRisks.slice(0, 3).map((risk) => (
              <button
                key={risk.employee.id}
                type="button"
                onClick={onOpenAdvances}
                className="w-full py-1.5 flex items-center justify-between gap-2 text-left text-xs hover:bg-amber-50/40 dark:hover:bg-amber-950/20 rounded-lg px-1 -mx-1 transition-colors"
              >
                <span className="font-bold text-[#0F1F3D] dark:text-white truncate">
                  {risk.employee.fullName}
                </span>
                <span className="shrink-0 tabular-nums text-[11px] font-bold text-[#BE123C] dark:text-rose-400">
                  {formatINR(risk.outstandingAdvance)} ({risk.ratioPct}%)
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Expandable Employee Mode Switcher */}
      {plannerData.rows.length > 0 && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1F3D] dark:text-slate-200 hover:text-[#1A85FF] transition-colors"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#1A85FF] transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
            />
            <span>
              {expanded ? 'Hide Employee Split' : 'Adjust Cash / UPI per Employee'}
            </span>
          </button>

          {expanded && (
            <div className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto pr-0.5">
              {plannerData.rows.map((row) => (
                <div
                  key={row.employee.id}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#0F1F3D] dark:text-white truncate">
                      {row.employee.fullName}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {formatINR(row.payableAmount)} ·{' '}
                      {row.isFinalized ? 'Finalized due' : 'Live accrued'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleEmployeeMode(row)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      row.mode === 'cash'
                        ? 'bg-[#F0FDF4] dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-[#117A37] dark:text-emerald-300'
                        : 'bg-[#EEF5FF] dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-[#1A85FF] dark:text-blue-300'
                    }`}
                  >
                    {row.mode === 'cash' ? 'Cash' : 'UPI / Bank'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
