import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Download,
  Gift,
  RotateCcw,
  Search,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  BusinessSettings,
  Employee,
  LeaveRequest,
  PayrollRecord,
  SalaryAdvance,
} from '../../types/models';
import {
  diffDaysISO,
  formatINR,
  getCurrentEmployeePayrollCycle,
  getTodayISO,
} from '../../utils/calculations';
import {
  applyPayrollManualAdjustments,
  generateEmployeePayrollStatement,
} from '../../services/payrollService';
import { isPayrollEditableStatus } from '../../services/paymentService';

interface BonusIncrementPlannerScreenProps {
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  payrolls: PayrollRecord[];
  advances: SalaryAdvance[];
  settings: BusinessSettings;
  canManagePayroll: boolean;
  canManageEmployees: boolean;
  adminEmails: string[];
  onBack: () => void;
  onApplyBonusBatch: (recordsToSave: PayrollRecord[], summaryLabel: string) => Promise<void>;
  onApplyIncrementBatch: (updatedEmployees: Employee[]) => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type PlannerMode = 'bonus' | 'increment';
type BonusFormula = 'flat' | 'percent_monthly' | 'days_pay';
type BonusApplyStrategy = 'add' | 'replace';
type IncrementFormula = 'percent' | 'flat' | 'by_department';

interface BonusRow {
  employee: Employee;
  monthlyEquivalent: number;
  dailyEquivalent: number;
  tenureMonths: number;
  tenureLabel: string;
  meetsTenure: boolean;
  proRataFactor: number;
  computedBonus: number;
  finalBonus: number;
  isOverridden: boolean;
  selected: boolean;
  currentCyclePayroll: PayrollRecord | null;
  targetState: 'update_draft' | 'create_draft' | 'locked';
}

interface IncrementRow {
  employee: Employee;
  isDaily: boolean;
  tenureMonths: number;
  tenureLabel: string;
  meetsTenure: boolean;
  currentPay: number;
  currentMonthlyEquivalent: number;
  computedNewPay: number;
  finalNewPay: number;
  newMonthlyEquivalent: number;
  monthlyDelta: number;
  hikePct: number;
  isOverridden: boolean;
  selected: boolean;
  newOvertimeRate: number;
}

const OCCASION_PRESETS = [
  'Diwali Bonus',
  'Holi Bonus',
  'Annual Bonus',
  'Festival Gift',
];

function computeTenureMonths(joiningDate: string, todayISO: string): number {
  if (!joiningDate) return 12;
  const days = diffDaysISO(joiningDate, todayISO);
  if (!Number.isFinite(days) || days <= 0) return 0;
  return Math.max(0, Math.floor(days / 30.4375));
}

function formatTenure(months: number): string {
  if (months < 1) return '<1m';
  if (months < 12) return `${months}m`;
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  return rem === 0 ? `${yrs}y` : `${yrs}y ${rem}m`;
}

function roundToStep(value: number, step: number): number {
  if (step <= 1) return Math.round(value);
  return Math.round(value / step) * step;
}

function getMonthlyEquivalent(emp: Employee): number {
  if (emp.monthlySalary > 0) return emp.monthlySalary;
  if (emp.dailyWage > 0) return Math.round(emp.dailyWage * 26);
  return 0;
}

function getDailyEquivalent(emp: Employee): number {
  if (emp.dailyWage > 0 && (!emp.monthlySalary || emp.monthlySalary <= 0)) {
    return emp.dailyWage;
  }
  return Math.round((emp.monthlySalary || 0) / 30);
}

function clampNonNegative(raw: string, max = 10000000): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

export const BonusIncrementPlannerScreen: React.FC<BonusIncrementPlannerScreenProps> = ({
  employees,
  attendance,
  leaves,
  payrolls,
  advances,
  settings,
  canManagePayroll,
  canManageEmployees,
  adminEmails,
  onBack,
  onApplyBonusBatch,
  onApplyIncrementBatch,
  onNotify,
}) => {
  const todayISO = getTodayISO();
  const [mode, setMode] = useState<PlannerMode>('bonus');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');

  // --- Festival Bonus State ---
  const [occasionName, setOccasionName] = useState('Diwali Bonus');
  const [bonusFormula, setBonusFormula] = useState<BonusFormula>('percent_monthly');
  const [bonusValue, setBonusValue] = useState<number>(8.33); // Statutory 8.33% default
  const [bonusMinTenureMonths, setBonusMinTenureMonths] = useState<number>(0);
  const [bonusProRataUnderYear, setBonusProRataUnderYear] = useState<boolean>(true);
  const [bonusCapAmount, setBonusCapAmount] = useState<number>(0);
  const [bonusRounding, setBonusRounding] = useState<number>(50);
  const [bonusApplyStrategy, setBonusApplyStrategy] = useState<BonusApplyStrategy>('add');
  const [bonusExcludedIds, setBonusExcludedIds] = useState<Record<string, boolean>>({});
  const [bonusOverrides, setBonusOverrides] = useState<Record<string, number>>({});
  const [confirmBonusModalOpen, setConfirmBonusModalOpen] = useState(false);
  const [applyingBonus, setApplyingBonus] = useState(false);

  // --- Bulk Increment State ---
  const [incrementFormula, setIncrementFormula] = useState<IncrementFormula>('percent');
  const [incrementPercent, setIncrementPercent] = useState<number>(10);
  const [incrementFlatMonthly, setIncrementFlatMonthly] = useState<number>(1500);
  const [incrementFlatDaily, setIncrementFlatDaily] = useState<number>(50);
  const [deptPercentMap, setDeptPercentMap] = useState<Record<string, number>>({});
  const [incrementMinTenureMonths, setIncrementMinTenureMonths] = useState<number>(0);
  const [incrementRounding, setIncrementRounding] = useState<number>(100);
  const [scaleOvertimeRate, setScaleOvertimeRate] = useState<boolean>(true);
  const [incrementExcludedIds, setIncrementExcludedIds] = useState<Record<string, boolean>>({});
  const [incrementOverrides, setIncrementOverrides] = useState<Record<string, number>>({});
  const [confirmIncrementModalOpen, setConfirmIncrementModalOpen] = useState(false);
  const [applyingIncrement, setApplyingIncrement] = useState(false);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'active')
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [employees]
  );

  const departments = useMemo(() => {
    const set = new Set<string>();
    activeEmployees.forEach((e) => {
      if (e.department?.trim()) set.add(e.department.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeEmployees]);

  // Map employee -> current cycle payroll record (if any)
  const currentPayrollByEmployee = useMemo(() => {
    const map = new Map<string, PayrollRecord | null>();
    for (const emp of activeEmployees) {
      const cycle = getCurrentEmployeePayrollCycle(emp.joiningDate, settings, todayISO);
      const exactId = `${emp.id}_${cycle.startDate}_${cycle.endDate}`;
      const matched =
        payrolls.find((p) => p.id === exactId) ||
        payrolls
          .filter((p) => p.employeeId === emp.id && p.payrollStartDate === cycle.startDate)
          .sort((a, b) => (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0))[0] ||
        null;
      map.set(emp.id, matched);
    }
    return map;
  }, [activeEmployees, payrolls, settings, todayISO]);

  // --- Computed Festival Bonus Rows ---
  const bonusRows: BonusRow[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeEmployees
      .filter((emp) => {
        if (deptFilter !== 'all' && emp.department !== deptFilter) return false;
        if (q) {
          const hay = `${emp.fullName} ${emp.employeeCode} ${emp.designation} ${emp.department}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((emp) => {
        const monthlyEquivalent = getMonthlyEquivalent(emp);
        const dailyEquivalent = getDailyEquivalent(emp);
        const tenureMonths = computeTenureMonths(emp.joiningDate, todayISO);
        const meetsTenure = tenureMonths >= bonusMinTenureMonths;

        let rawBonus = 0;
        if (bonusFormula === 'flat') {
          rawBonus = bonusValue;
        } else if (bonusFormula === 'percent_monthly') {
          rawBonus = (monthlyEquivalent * bonusValue) / 100;
        } else {
          rawBonus = dailyEquivalent * bonusValue;
        }

        const proRataFactor =
          bonusProRataUnderYear && tenureMonths < 12 ? Math.max(0, tenureMonths / 12) : 1;

        let computed = meetsTenure ? rawBonus * proRataFactor : 0;
        if (bonusCapAmount > 0 && computed > bonusCapAmount) {
          computed = bonusCapAmount;
        }
        computed = Math.max(0, roundToStep(computed, bonusRounding));

        const hasOverride = Object.prototype.hasOwnProperty.call(bonusOverrides, emp.id);
        const finalBonus = hasOverride ? bonusOverrides[emp.id] : computed;
        const selected = meetsTenure && !bonusExcludedIds[emp.id];

        const currentRec = currentPayrollByEmployee.get(emp.id) || null;
        const targetState: BonusRow['targetState'] = !currentRec
          ? 'create_draft'
          : isPayrollEditableStatus(currentRec.status)
          ? 'update_draft'
          : 'locked';

        return {
          employee: emp,
          monthlyEquivalent,
          dailyEquivalent,
          tenureMonths,
          tenureLabel: formatTenure(tenureMonths),
          meetsTenure,
          proRataFactor,
          computedBonus: computed,
          finalBonus,
          isOverridden: hasOverride,
          selected,
          currentCyclePayroll: currentRec,
          targetState,
        };
      });
  }, [
    activeEmployees,
    search,
    deptFilter,
    todayISO,
    bonusMinTenureMonths,
    bonusFormula,
    bonusValue,
    bonusProRataUnderYear,
    bonusCapAmount,
    bonusRounding,
    bonusOverrides,
    bonusExcludedIds,
    currentPayrollByEmployee,
  ]);

  const bonusTotals = useMemo(() => {
    const selectedRows = bonusRows.filter((r) => r.selected && r.finalBonus > 0);
    const applicableRows = selectedRows.filter((r) => r.targetState !== 'locked');
    const lockedRows = selectedRows.filter((r) => r.targetState === 'locked');
    const updateDraftCount = applicableRows.filter((r) => r.targetState === 'update_draft').length;
    const createDraftCount = applicableRows.filter((r) => r.targetState === 'create_draft').length;
    const totalBonus = selectedRows.reduce((s, r) => s + r.finalBonus, 0);
    const applicableBonus = applicableRows.reduce((s, r) => s + r.finalBonus, 0);
    const totalMonthlyBase = activeEmployees.reduce((s, e) => s + getMonthlyEquivalent(e), 0);
    const avgBonus = selectedRows.length > 0 ? Math.round(totalBonus / selectedRows.length) : 0;
    const shareOfPayrollPct = totalMonthlyBase > 0 ? (totalBonus / totalMonthlyBase) * 100 : 0;

    return {
      selectedCount: selectedRows.length,
      applicableRows,
      lockedCount: lockedRows.length,
      updateDraftCount,
      createDraftCount,
      totalBonus,
      applicableBonus,
      avgBonus,
      shareOfPayrollPct,
    };
  }, [bonusRows, activeEmployees]);

  // --- Computed Bulk Increment Rows ---
  const incrementRows: IncrementRow[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeEmployees
      .filter((emp) => {
        if (deptFilter !== 'all' && emp.department !== deptFilter) return false;
        if (q) {
          const hay = `${emp.fullName} ${emp.employeeCode} ${emp.designation} ${emp.department}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((emp) => {
        const isDaily = (!emp.monthlySalary || emp.monthlySalary <= 0) && (emp.dailyWage || 0) > 0;
        const currentPay = isDaily ? emp.dailyWage || 0 : emp.monthlySalary || 0;
        const currentMonthlyEquivalent = getMonthlyEquivalent(emp);
        const tenureMonths = computeTenureMonths(emp.joiningDate, todayISO);
        const meetsTenure = tenureMonths >= incrementMinTenureMonths;

        let computedNewPay = currentPay;
        if (meetsTenure && currentPay > 0) {
          if (incrementFormula === 'percent') {
            const raw = currentPay * (1 + incrementPercent / 100);
            computedNewPay = roundToStep(raw, isDaily ? Math.min(incrementRounding, 10) : incrementRounding);
          } else if (incrementFormula === 'by_department') {
            const pct = deptPercentMap[emp.department] ?? incrementPercent;
            const raw = currentPay * (1 + pct / 100);
            computedNewPay = roundToStep(raw, isDaily ? Math.min(incrementRounding, 10) : incrementRounding);
          } else {
            const add = isDaily ? incrementFlatDaily : incrementFlatMonthly;
            computedNewPay = Math.round(currentPay + add);
          }
        }

        const hasOverride = Object.prototype.hasOwnProperty.call(incrementOverrides, emp.id);
        const finalNewPay = hasOverride ? incrementOverrides[emp.id] : computedNewPay;
        const selected = meetsTenure && !incrementExcludedIds[emp.id] && finalNewPay !== currentPay;

        const newMonthlyEquivalent = isDaily ? Math.round(finalNewPay * 26) : finalNewPay;
        const monthlyDelta = newMonthlyEquivalent - currentMonthlyEquivalent;
        const hikePct = currentPay > 0 ? ((finalNewPay - currentPay) / currentPay) * 100 : 0;

        const newOvertimeRate =
          scaleOvertimeRate && emp.overtimeRatePerHour > 0 && currentPay > 0
            ? Math.round(emp.overtimeRatePerHour * (finalNewPay / currentPay))
            : emp.overtimeRatePerHour;

        return {
          employee: emp,
          isDaily,
          tenureMonths,
          tenureLabel: formatTenure(tenureMonths),
          meetsTenure,
          currentPay,
          currentMonthlyEquivalent,
          computedNewPay,
          finalNewPay,
          newMonthlyEquivalent,
          monthlyDelta,
          hikePct,
          isOverridden: hasOverride,
          selected,
          newOvertimeRate,
        };
      });
  }, [
    activeEmployees,
    search,
    deptFilter,
    todayISO,
    incrementMinTenureMonths,
    incrementFormula,
    incrementPercent,
    incrementFlatMonthly,
    incrementFlatDaily,
    deptPercentMap,
    incrementRounding,
    incrementOverrides,
    incrementExcludedIds,
    scaleOvertimeRate,
  ]);

  const incrementTotals = useMemo(() => {
    const selectedRows = incrementRows.filter((r) => r.selected);
    const currentMonthlyOutflow = incrementRows.reduce((s, r) => s + r.currentMonthlyEquivalent, 0);
    const newMonthlyOutflow = incrementRows.reduce(
      (s, r) => s + (r.selected ? r.newMonthlyEquivalent : r.currentMonthlyEquivalent),
      0
    );
    const monthlyDelta = newMonthlyOutflow - currentMonthlyOutflow;
    const annualizedImpact = monthlyDelta * 12;
    const avgHikePct =
      currentMonthlyOutflow > 0 ? (monthlyDelta / currentMonthlyOutflow) * 100 : 0;

    // Department summary breakdown
    const deptMap = new Map<
      string,
      { department: string; headcount: number; currentCost: number; newCost: number; delta: number }
    >();
    for (const row of incrementRows) {
      const dept = row.employee.department || 'General';
      const existing = deptMap.get(dept) || {
        department: dept,
        headcount: 0,
        currentCost: 0,
        newCost: 0,
        delta: 0,
      };
      existing.headcount += 1;
      existing.currentCost += row.currentMonthlyEquivalent;
      const next = row.selected ? row.newMonthlyEquivalent : row.currentMonthlyEquivalent;
      existing.newCost += next;
      existing.delta += next - row.currentMonthlyEquivalent;
      deptMap.set(dept, existing);
    }

    return {
      selectedRows,
      selectedCount: selectedRows.length,
      currentMonthlyOutflow,
      newMonthlyOutflow,
      monthlyDelta,
      annualizedImpact,
      avgHikePct,
      deptBreakdown: Array.from(deptMap.values()).sort((a, b) => b.delta - a.delta),
    };
  }, [incrementRows]);

  // --- Handlers ---
  const handleToggleBonusRow = (empId: string) => {
    setBonusExcludedIds((prev) => ({ ...prev, [empId]: !prev[empId] }));
  };

  const handleToggleIncrementRow = (empId: string) => {
    setIncrementExcludedIds((prev) => ({ ...prev, [empId]: !prev[empId] }));
  };

  const handleExportCSV = () => {
    let csvLines: string[] = [];
    let filename = '';

    if (mode === 'bonus') {
      filename = `${(occasionName || 'festival_bonus').toLowerCase().replace(/\s+/g, '_')}_plan_${todayISO}.csv`;
      csvLines = [
        ['Employee Code', 'Full Name', 'Department', 'Designation', 'Tenure', 'Monthly Base (INR)', 'Included', 'Bonus Amount (INR)', 'Payroll Status'].join(','),
        ...bonusRows.map((r) =>
          [
            `"${r.employee.employeeCode}"`,
            `"${r.employee.fullName.replace(/"/g, '""')}"`,
            `"${r.employee.department}"`,
            `"${r.employee.designation}"`,
            `"${r.tenureLabel}"`,
            r.monthlyEquivalent,
            r.selected ? 'Yes' : 'No',
            r.selected ? r.finalBonus : 0,
            r.targetState === 'update_draft'
              ? 'Update Open Draft'
              : r.targetState === 'create_draft'
              ? 'Generate Draft'
              : 'Locked / Paid',
          ].join(',')
        ),
      ];
    } else {
      filename = `bulk_increment_plan_${todayISO}.csv`;
      csvLines = [
        ['Employee Code', 'Full Name', 'Department', 'Designation', 'Pay Basis', 'Current Pay (INR)', 'New Pay (INR)', 'Monthly Delta (INR)', 'Hike %', 'Included'].join(','),
        ...incrementRows.map((r) =>
          [
            `"${r.employee.employeeCode}"`,
            `"${r.employee.fullName.replace(/"/g, '""')}"`,
            `"${r.employee.department}"`,
            `"${r.employee.designation}"`,
            r.isDaily ? 'Daily Wage' : 'Monthly',
            r.currentPay,
            r.selected ? r.finalNewPay : r.currentPay,
            r.selected ? r.monthlyDelta : 0,
            r.selected ? `${r.hikePct.toFixed(1)}%` : '0.0%',
            r.selected ? 'Yes' : 'No',
          ].join(',')
        ),
      ];
    }

    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${mode === 'bonus' ? 'festival bonus' : 'salary increment'} plan as CSV.`, 'success');
  };

  const handleConfirmApplyBonus = async () => {
    if (!canManagePayroll || bonusTotals.applicableRows.length === 0) return;
    setApplyingBonus(true);
    try {
      const recordsToSave: PayrollRecord[] = [];
      const tag = `${(occasionName || 'Festival Bonus').trim()}: ${formatINR(0).slice(0, 1)}`;

      for (const row of bonusTotals.applicableRows) {
        const emp = row.employee;
        let baseRecord = row.currentCyclePayroll;

        if (!baseRecord) {
          const cycle = getCurrentEmployeePayrollCycle(emp.joiningDate, settings, todayISO);
          const outcome = generateEmployeePayrollStatement({
            employee: emp,
            cycle,
            existingPayrolls: payrolls,
            attendanceRecords: attendance,
            approvedLeaves: leaves,
            activeAdvances: advances,
            settings,
            adminEmails,
          });
          if (!outcome.ok) continue;
          baseRecord = outcome.record;
        }

        const nextBonus =
          bonusApplyStrategy === 'add'
            ? (baseRecord.bonus || 0) + row.finalBonus
            : row.finalBonus;

        const noteLine = `${(occasionName || 'Festival Bonus').trim()} (${formatINR(row.finalBonus)})`;
        const existingNotes = (baseRecord.notes || '').trim();
        const nextNotes = existingNotes
          ? existingNotes.includes(noteLine)
            ? existingNotes
            : `${existingNotes} · ${noteLine}`
          : noteLine;

        void tag;
        const adjusted = applyPayrollManualAdjustments(baseRecord, {
          allowances: baseRecord.allowances || 0,
          bonus: nextBonus,
          advanceRecovery: baseRecord.advanceRecovery || 0,
          otherDeductions: baseRecord.otherDeductions || 0,
          notes: nextNotes,
        });
        recordsToSave.push(adjusted);
      }

      if (recordsToSave.length === 0) {
        onNotify('No editable payroll statements were available to update.', 'info');
        setConfirmBonusModalOpen(false);
        return;
      }

      await onApplyBonusBatch(
        recordsToSave,
        `${occasionName || 'Festival Bonus'} (${recordsToSave.length} staff · ${formatINR(bonusTotals.applicableBonus)})`
      );
      setConfirmBonusModalOpen(false);
    } finally {
      setApplyingBonus(false);
    }
  };

  const handleConfirmApplyIncrement = async () => {
    if (!canManageEmployees || incrementTotals.selectedRows.length === 0) return;
    setApplyingIncrement(true);
    try {
      const updatedEmployees: Employee[] = incrementTotals.selectedRows.map((row) => ({
        ...row.employee,
        ...(row.isDaily
          ? { dailyWage: row.finalNewPay }
          : { monthlySalary: row.finalNewPay }),
        overtimeRatePerHour: row.newOvertimeRate,
      }));
      await onApplyIncrementBatch(updatedEmployees);
      setIncrementOverrides({});
      setConfirmIncrementModalOpen(false);
    } finally {
      setApplyingIncrement(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition shrink-0"
            aria-label="Back to Payroll"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight truncate">
              Bonus &amp; Increment Planner
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              Simulate festival bonuses or bulk salary hikes with live budget impact before applying
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Mode Switcher */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setMode('bonus')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                mode === 'bonus'
                  ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Gift className="w-3.5 h-3.5" />
              <span>Festival Bonus</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('increment')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                mode === 'increment'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Bulk Increment</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={activeEmployees.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Budget Impact KPI Strip */}
      {mode === 'bonus' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Selected Staff
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-slate-900 dark:text-white tabular-nums">
              {bonusTotals.selectedCount}{' '}
              <span className="text-xs font-semibold text-slate-400">
                / {activeEmployees.length}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Bonus Pool
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-[#0052CC] dark:text-sky-400 tabular-nums">
              {formatINR(bonusTotals.totalBonus)}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Average per Staff
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-slate-900 dark:text-white tabular-nums">
              {formatINR(bonusTotals.avgBonus)}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Share of Monthly Payroll
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-amber-700 dark:text-amber-400 tabular-nums">
              {bonusTotals.shareOfPayrollPct.toFixed(1)}%
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Staff Receiving Hike
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-slate-900 dark:text-white tabular-nums">
              {incrementTotals.selectedCount}{' '}
              <span className="text-xs font-semibold text-slate-400">
                / {activeEmployees.length}
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Current Monthly Payroll
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-slate-900 dark:text-white tabular-nums">
              {formatINR(incrementTotals.currentMonthlyOutflow)}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Projected Monthly Payroll
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(incrementTotals.newMonthlyOutflow)}
            </div>
            <div className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
              +{formatINR(incrementTotals.monthlyDelta)}/mo · +{incrementTotals.avgHikePct.toFixed(1)}%
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Annualized Cost Increase
            </div>
            <div className="mt-1.5 font-mono font-extrabold text-xl text-amber-700 dark:text-amber-400 tabular-nums">
              +{formatINR(incrementTotals.annualizedImpact)}
            </div>
          </div>
        </div>
      )}

      {/* Configuration Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
        {mode === 'bonus' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  Bonus Formula &amp; Eligibility Rules
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Configure festival payout rules or override individual amounts in the table below
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '8.33% Statutory', formula: 'percent_monthly' as const, val: 8.33 },
                  { label: 'Half Month', formula: 'percent_monthly' as const, val: 50 },
                  { label: '1 Month', formula: 'percent_monthly' as const, val: 100 },
                  { label: 'Flat ₹2,100', formula: 'flat' as const, val: 2100 },
                  { label: 'Flat ₹5,100', formula: 'flat' as const, val: 5100 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBonusFormula(preset.formula);
                      setBonusValue(preset.val);
                      setBonusOverrides({});
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition whitespace-nowrap ${
                      bonusFormula === preset.formula && bonusValue === preset.val
                        ? 'bg-[#EBF5FF] dark:bg-blue-950/60 border-[#0052CC] text-[#0052CC] dark:text-sky-400'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Occasion Name */}
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Occasion / Label
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={occasionName}
                  onChange={(e) => setOccasionName(e.target.value)}
                  placeholder="Diwali Bonus"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                />
                <div className="flex flex-wrap gap-2 mt-1.5">
                  {OCCASION_PRESETS.map((occ) => (
                    <button
                      key={occ}
                      type="button"
                      onClick={() => setOccasionName(occ)}
                      className={`text-[11px] font-semibold hover:underline ${
                        occasionName === occ
                          ? 'text-[#0052CC] dark:text-sky-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {occ.replace(' Bonus', '')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Formula & Amount */}
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Calculation Method
                </label>
                <select
                  value={bonusFormula}
                  onChange={(e) => {
                    const next = e.target.value as BonusFormula;
                    setBonusFormula(next);
                    if (next === 'flat' && bonusValue <= 100) setBonusValue(2100);
                    if (next === 'percent_monthly' && bonusValue > 200) setBonusValue(8.33);
                    if (next === 'days_pay' && bonusValue > 60) setBonusValue(15);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-[#0052CC]"
                >
                  <option value="percent_monthly">% of Monthly Salary</option>
                  <option value="flat">Flat Amount (₹)</option>
                  <option value="days_pay">Days of Daily Pay</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {bonusFormula === 'flat'
                    ? 'Bonus Amount (₹)'
                    : bonusFormula === 'percent_monthly'
                    ? 'Percentage (%)'
                    : 'Number of Days'}
                </label>
                <input
                  type="number"
                  min={0}
                  step={bonusFormula === 'flat' ? 100 : bonusFormula === 'percent_monthly' ? 0.5 : 1}
                  value={bonusValue || ''}
                  onChange={(e) => setBonusValue(clampNonNegative(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Minimum Tenure
                </label>
                <select
                  value={bonusMinTenureMonths}
                  onChange={(e) => setBonusMinTenureMonths(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-[#0052CC]"
                >
                  <option value={0}>All Active Staff (0m+)</option>
                  <option value={3}>3+ Months Served</option>
                  <option value={6}>6+ Months Served</option>
                  <option value={12}>1+ Year Served</option>
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-5">
                <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={bonusProRataUnderYear}
                    onChange={(e) => setBonusProRataUnderYear(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0052CC]"
                  />
                  <span>Pro-rate staff under 1 year</span>
                </label>

                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Cap (₹)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={bonusCapAmount || ''}
                    onChange={(e) => setBonusCapAmount(clampNonNegative(e.target.value))}
                    placeholder="No cap"
                    className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Round</span>
                  <select
                    value={bonusRounding}
                    onChange={(e) => setBonusRounding(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100"
                  >
                    <option value={1}>Exact</option>
                    <option value={10}>Nearest ₹10</option>
                    <option value={50}>Nearest ₹50</option>
                    <option value={100}>Nearest ₹100</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-500 dark:text-slate-400">Draft Bonus:</span>
                <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setBonusApplyStrategy('add')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                      bonusApplyStrategy === 'add'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Add on Top
                  </button>
                  <button
                    type="button"
                    onClick={() => setBonusApplyStrategy('replace')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                      bonusApplyStrategy === 'replace'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Replace
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  Bulk Salary Increment Rules
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Simulate company-wide or department-wise raises before updating employee pay profiles
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[5, 8, 10, 12, 15].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setIncrementFormula('percent');
                      setIncrementPercent(pct);
                      setIncrementOverrides({});
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold border transition whitespace-nowrap ${
                      incrementFormula === 'percent' && incrementPercent === pct
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-600 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    +{pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Hike Method
                </label>
                <select
                  value={incrementFormula}
                  onChange={(e) => {
                    setIncrementFormula(e.target.value as IncrementFormula);
                    setIncrementOverrides({});
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-600"
                >
                  <option value="percent">Uniform Percentage (%)</option>
                  <option value="flat">Flat Raise (₹)</option>
                  <option value="by_department">Department-Wise (%)</option>
                </select>
              </div>

              {incrementFormula === 'percent' && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Hike Percentage (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={incrementPercent || ''}
                    onChange={(e) => setIncrementPercent(clampNonNegative(e.target.value, 100))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-600"
                  />
                </div>
              )}

              {incrementFormula === 'flat' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Monthly Staff (+₹/mo)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={250}
                      value={incrementFlatMonthly || ''}
                      onChange={(e) => setIncrementFlatMonthly(clampNonNegative(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Daily Wage Staff (+₹/day)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10}
                      value={incrementFlatDaily || ''}
                      onChange={(e) => setIncrementFlatDaily(clampNonNegative(e.target.value, 5000))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-600"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Minimum Tenure
                </label>
                <select
                  value={incrementMinTenureMonths}
                  onChange={(e) => setIncrementMinTenureMonths(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-600"
                >
                  <option value={0}>All Active Staff (0m+)</option>
                  <option value={6}>6+ Months Served</option>
                  <option value={12}>1+ Year Served</option>
                </select>
              </div>

              {incrementFormula !== 'flat' && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Salary Rounding
                  </label>
                  <select
                    value={incrementRounding}
                    onChange={(e) => setIncrementRounding(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-600"
                  >
                    <option value={1}>Exact ₹</option>
                    <option value={50}>Nearest ₹50</option>
                    <option value={100}>Nearest ₹100</option>
                    <option value={500}>Nearest ₹500</option>
                  </select>
                </div>
              )}
            </div>

            {/* Department-Wise % Controls */}
            {incrementFormula === 'by_department' && departments.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Hike % by Department
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {departments.map((dept) => (
                    <div
                      key={dept}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/70"
                    >
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                        {dept}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={deptPercentMap[dept] ?? incrementPercent}
                          onChange={(e) =>
                            setDeptPercentMap((prev) => ({
                              ...prev,
                              [dept]: clampNonNegative(e.target.value, 100),
                            }))
                          }
                          className="w-14 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono font-bold tabular-nums text-right text-slate-900 dark:text-white"
                        />
                        <span className="text-xs font-bold text-slate-400">%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={scaleOvertimeRate}
                  onChange={(e) => setScaleOvertimeRate(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                />
                <span>Also scale per-employee overtime rate proportionally</span>
              </label>

              {Object.keys(incrementOverrides).length > 0 && (
                <button
                  type="button"
                  onClick={() => setIncrementOverrides({})}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset {Object.keys(incrementOverrides).length} manual edit(s)</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Department Budget Summary (Increment mode, when >1 department) */}
      {mode === 'increment' && deptFilter === 'all' && incrementTotals.deptBreakdown.length > 1 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="font-display font-extrabold text-xs text-slate-900 dark:text-white">
              Department Budget Impact
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Monthly outflow comparison
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
            {incrementTotals.deptBreakdown.map((d) => {
              const pct = d.currentCost > 0 ? (d.delta / d.currentCost) * 100 : 0;
              return (
                <div key={d.department} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {d.department}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {d.headcount} staff · {formatINR(d.currentCost)} → {formatINR(d.newCost)}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                      +{formatINR(d.delta)}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-400">
                      +{pct.toFixed(1)}%
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search, Department Filter & Staff Allocation Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* Table Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee or role..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-[#0052CC]"
            >
              <option value="all">All Departments ({activeEmployees.length})</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            {mode === 'bonus' ? (
              <button
                type="button"
                disabled={!canManagePayroll || bonusTotals.applicableRows.length === 0}
                onClick={() => setConfirmBonusModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-[#0041A3] disabled:opacity-45 text-white text-xs font-bold transition whitespace-nowrap"
                title={
                  !canManagePayroll
                    ? 'Payroll management permission required to apply bonuses'
                    : 'Apply simulated bonus amounts to current cycle payrolls'
                }
              >
                <Gift className="w-3.5 h-3.5" />
                <span>
                  Apply Bonus ({bonusTotals.applicableRows.length} · {formatINR(bonusTotals.applicableBonus)})
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!canManageEmployees || incrementTotals.selectedCount === 0}
                onClick={() => setConfirmIncrementModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold transition whitespace-nowrap"
                title={
                  !canManageEmployees
                    ? 'Employee management permission required to update salaries'
                    : 'Apply simulated salary increments to selected staff'
                }
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>
                  Apply Raises ({incrementTotals.selectedCount} · +{formatINR(incrementTotals.monthlyDelta)}/mo)
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Empty State */}
        {activeEmployees.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
            <div className="font-display font-bold text-sm text-slate-800 dark:text-slate-200">
              No active employees found
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add active staff in Employees to simulate festival bonuses and salary increments.
            </p>
          </div>
        ) : mode === 'bonus' ? (
          /* Festival Bonus Data Grid */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-2 w-10">Include</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3 text-right">Monthly Base</th>
                  <th className="py-2.5 px-3 text-right">Tenure Factor</th>
                  <th className="py-2.5 px-3 text-right">Bonus (₹)</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Cycle Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {bonusRows.map((row) => {
                  const emp = row.employee;
                  return (
                    <tr
                      key={emp.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                        !row.selected ? 'opacity-55' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          disabled={!row.meetsTenure}
                          onChange={() => handleToggleBonusRow(emp.id)}
                          aria-label={`Include ${emp.fullName}`}
                          className="w-4 h-4 rounded border-slate-300 text-[#0052CC] disabled:opacity-40"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 dark:text-white leading-tight">
                          {emp.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {emp.designation || 'Staff'} · {emp.department || 'General'} · {row.tenureLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {formatINR(row.monthlyEquivalent)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {!row.meetsTenure
                          ? `Below ${bonusMinTenureMonths}m`
                          : row.proRataFactor < 1
                          ? `${Math.round(row.proRataFactor * 100)}% pro-rata`
                          : '100%'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step={50}
                            disabled={!row.selected}
                            value={row.finalBonus}
                            onChange={(e) =>
                              setBonusOverrides((prev) => ({
                                ...prev,
                                [emp.id]: clampNonNegative(e.target.value),
                              }))
                            }
                            className="w-24 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:border-[#0052CC] disabled:bg-slate-100 dark:disabled:bg-slate-900"
                          />
                          {row.isOverridden && (
                            <button
                              type="button"
                              onClick={() =>
                                setBonusOverrides((prev) => {
                                  const next = { ...prev };
                                  delete next[emp.id];
                                  return next;
                                })
                              }
                              title="Reset to formula value"
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                        {row.targetState === 'update_draft' ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            Open Draft
                          </span>
                        ) : row.targetState === 'create_draft' ? (
                          <span className="font-semibold text-[#0052CC] dark:text-sky-400">
                            Will Create Draft
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            Locked ({row.currentCyclePayroll?.status})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Bulk Increment Data Grid */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-2 w-10">Include</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3 text-right">Current Pay</th>
                  <th className="py-2.5 px-3 text-right">New Pay (₹)</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Monthly Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {incrementRows.map((row) => {
                  const emp = row.employee;
                  return (
                    <tr
                      key={emp.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                        !row.selected ? 'opacity-55' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          disabled={!row.meetsTenure || row.currentPay <= 0}
                          onChange={() => handleToggleIncrementRow(emp.id)}
                          aria-label={`Include ${emp.fullName}`}
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 disabled:opacity-40"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 dark:text-white leading-tight">
                          {emp.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {emp.designation || 'Staff'} · {emp.department || 'General'} ·{' '}
                          {row.isDaily ? 'Daily Wage' : 'Monthly'} · {row.tenureLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {formatINR(row.currentPay)}
                        <span className="text-[11px] font-normal text-slate-400">
                          {row.isDaily ? '/day' : '/mo'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step={row.isDaily ? 10 : 100}
                            disabled={!row.meetsTenure || incrementExcludedIds[emp.id]}
                            value={row.finalNewPay}
                            onChange={(e) =>
                              setIncrementOverrides((prev) => ({
                                ...prev,
                                [emp.id]: clampNonNegative(e.target.value),
                              }))
                            }
                            className="w-28 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:border-emerald-600 disabled:bg-slate-100 dark:disabled:bg-slate-900"
                          />
                          {row.isOverridden && (
                            <button
                              type="button"
                              onClick={() =>
                                setIncrementOverrides((prev) => {
                                  const next = { ...prev };
                                  delete next[emp.id];
                                  return next;
                                })
                              }
                              title="Reset to calculated salary"
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.selected ? (
                          <div>
                            <span
                              className={`font-extrabold ${
                                row.monthlyDelta >= 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {row.monthlyDelta >= 0
                                ? `+${formatINR(row.monthlyDelta)}`
                                : formatINR(row.monthlyDelta)}
                            </span>
                            <span className="text-[11px] text-slate-400 ml-1.5">
                              ({row.hikePct >= 0 ? '+' : ''}
                              {row.hikePct.toFixed(1)}%)
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">No change</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CONFIRM FESTIVAL BONUS MODAL */}
      {confirmBonusModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !applyingBonus) setConfirmBonusModalOpen(false);
            }}
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                  Confirm Festival Bonus Batch
                </h3>
                <button
                  type="button"
                  disabled={applyingBonus}
                  onClick={() => setConfirmBonusModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  You are about to apply <strong>{occasionName || 'Festival Bonus'}</strong> to{' '}
                  <strong>{bonusTotals.applicableRows.length} employee(s)</strong> in the current
                  payroll cycle (
                  {bonusApplyStrategy === 'add'
                    ? 'added on top of existing draft bonuses'
                    : 'replacing existing draft bonuses'}
                  ).
                </p>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  <div className="px-3.5 py-2.5 flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      Total Bonus Payout
                    </span>
                    <span className="font-extrabold text-[#0052CC] dark:text-sky-400 text-sm">
                      {formatINR(bonusTotals.applicableBonus)}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      Open Drafts Updated
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {bonusTotals.updateDraftCount}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      New Drafts Generated
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {bonusTotals.createDraftCount}
                    </span>
                  </div>
                  {bonusTotals.lockedCount > 0 && (
                    <div className="px-3.5 py-2 flex items-center justify-between text-amber-700 dark:text-amber-400">
                      <span className="font-sans">Skipped (Already Approved/Paid)</span>
                      <span className="font-bold">{bonusTotals.lockedCount}</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={applyingBonus}
                    onClick={() => setConfirmBonusModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={applyingBonus}
                    onClick={() => void handleConfirmApplyBonus()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0052CC] hover:bg-[#0041A3] disabled:opacity-50 text-white text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{applyingBonus ? 'Applying...' : 'Confirm & Apply Bonus'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* CONFIRM BULK INCREMENT MODAL */}
      {confirmIncrementModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !applyingIncrement) {
                setConfirmIncrementModalOpen(false);
              }
            }}
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                  Confirm Bulk Salary Increment
                </h3>
                <button
                  type="button"
                  disabled={applyingIncrement}
                  onClick={() => setConfirmIncrementModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Updating pay profiles for <strong>{incrementTotals.selectedCount} staff member(s)</strong>
                  {scaleOvertimeRate ? ' (with proportional overtime rate adjustment)' : ''}. Any open
                  draft payroll statements will recalculate automatically while already approved or
                  paid statements remain untouched.
                </p>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  <div className="px-3.5 py-2.5 flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      Monthly Payroll Change
                    </span>
                    <span className="font-extrabold text-emerald-700 dark:text-emerald-400 text-sm">
                      +{formatINR(incrementTotals.monthlyDelta)}/mo
                    </span>
                  </div>
                  <div className="px-3.5 py-2 flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      New Monthly Outflow
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {formatINR(incrementTotals.newMonthlyOutflow)}
                    </span>
                  </div>
                  <div className="px-3.5 py-2 flex items-center justify-between">
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      Annualized Impact
                    </span>
                    <span className="font-bold text-amber-700 dark:text-amber-400">
                      +{formatINR(incrementTotals.annualizedImpact)}/yr
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={applyingIncrement}
                    onClick={() => setConfirmIncrementModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={applyingIncrement}
                    onClick={() => void handleConfirmApplyIncrement()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{applyingIncrement ? 'Updating...' : 'Confirm & Apply Raises'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
