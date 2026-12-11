import type {
  AttendanceRecord,
  BusinessSettings,
  Employee,
  LeaveRequest,
  MedicalLeavePayMode,
  PayrollRecord,
  SalaryAdvance,
  SalaryPayment,
} from '../types/models';
import {
  dayNameToIndex,
  diffDaysISO,
  formatShortDate,
  getCurrentEmployeePayrollCycle,
  getDateRangeISO,
  getDaysInMonth,
  getEmployeePayrollCycleByNumber,
  getEmployeePayrollCycles,
  getPayrollPeriodLabel,
  getSelectableEmployeePayrollCycles,
  getTodayISO,
  hasOverlappingPayrollPeriod,
  type EmployeePayrollCycle,
} from '../utils/calculations';
import { getPayrollPaymentSummary, isPayrollEditableStatus } from './paymentService';

export type ProrationMode = 'auto' | 'monthly_with_deductions' | 'strict_attendance_prorata';

export type AppliedProrationBasis =
  | 'monthly_with_deductions'
  | 'daily_wage_prorata'
  | 'strict_attendance_prorata';

export interface AdvanceRecoveryAllocation {
  advanceId: string;
  advanceDate: string;
  reason: string;
  scheduledRecovery: number;
  appliedRecovery: number;
  remainingAfter: number;
  adjustedInPreviousMonth?: boolean;
  targetPayrollLabel?: string;
}

export interface AdvanceLedgerSummary {
  /** 1. Total cash/bank money disbursed as advances */
  totalGiven: number;
  /** Cash/bank advances whose actual advanceDate falls inside the inspected cycle (0 if global) */
  givenInCycle: number;
  /** 2. Advances assigned to a salary month/cycle (in-cycle + reassigned, or global active/assigned) */
  assignedToCycle: number;
  /** Subset of assigned advances explicitly pulled in from a later month */
  assignedPrevMonthTotal: number;
  assignedPrevMonthCount: number;
  /** 3. Actual amount deducted from salary payrolls (distinct from cash/UPI manual repayments) */
  deductedFromSalary: number;
  /** Manual cash/UPI/bank repayments recorded outside salary payroll */
  manualRepaid: number;
  /** Combined recovered (deductedFromSalary + manualRepaid) */
  totalRecovered: number;
  /** 4. Remaining unrecovered advance balance */
  remainingBalance: number;
  activeCount: number;
  settledCount: number;
}

export interface AdvancePreviousCycleOption {
  currentCycle: EmployeePayrollCycle | null;
  previousCycle: EmployeePayrollCycle | null;
  lockedPayroll: PayrollRecord | null;
}

/**
 * Returns true if the advance is explicitly assigned to the given salary cycle.
 */
export function isAdvanceAssignedToPeriod(
  adv: SalaryAdvance,
  payrollStartDate?: string,
  payrollEndDate?: string
): boolean {
  const targetEnd = (adv.targetPayrollEndDate || '').trim();
  if (!targetEnd || !payrollEndDate) return false;
  if (targetEnd !== payrollEndDate) return false;
  const targetStart = (adv.targetPayrollStartDate || '').trim();
  if (payrollStartDate && targetStart && targetStart !== payrollStartDate) {
    return false;
  }
  return true;
}

/**
 * Determines whether a SalaryAdvance is eligible to be recovered in [payrollStartDate, payrollEndDate].
 * - If explicitly assigned to a salary cycle (`targetPayrollEndDate`):
 *   - Eligible in that exact cycle (even when `advanceDate > payrollEndDate`, i.e., next-month cash adjusted in prev month).
 *   - Eligible in later cycles ONLY if unpaid balance carries forward (`targetPayrollEndDate < payrollStartDate`).
 *   - NOT eligible in earlier cycles (`targetPayrollEndDate > payrollEndDate`).
 * - Otherwise (Auto mode):
 *   - Eligible when `!advanceDate || advanceDate <= payrollEndDate`.
 */
export function isAdvanceEligibleForPeriod(
  adv: SalaryAdvance,
  payrollStartDate?: string,
  payrollEndDate?: string
): boolean {
  if (adv.approvalStatus === 'rejected') return false;
  const targetEnd = (adv.targetPayrollEndDate || '').trim();
  if (targetEnd) {
    if (!payrollEndDate) return true;
    if (targetEnd === payrollEndDate) return true;
    if (payrollStartDate) {
      return targetEnd < payrollStartDate;
    }
    return targetEnd < payrollEndDate;
  }
  if (!payrollEndDate) return true;
  return !adv.advanceDate || adv.advanceDate <= payrollEndDate;
}

/**
 * Finds an already Paid or Partially Paid payroll matching the target salary cycle for an employee.
 * Used to block assigning a newer advance into a salary month that has already been paid unless reversed first.
 */
export function findLockedPayrollForCycle(
  employeeId: string,
  cycleStartDate: string,
  cycleEndDate: string,
  payrolls: PayrollRecord[]
): PayrollRecord | null {
  if (!employeeId || !cycleEndDate) return null;
  return (
    payrolls.find(
      (p) =>
        p.employeeId === employeeId &&
        (p.status === 'paid' || p.status === 'partially_paid') &&
        ((p.payrollStartDate === cycleStartDate && p.payrollEndDate === cycleEndDate) ||
          p.payrollEndDate === cycleEndDate)
    ) || null
  );
}

/**
 * Resolves the salary cycle containing `advanceDate`, the immediately preceding salary cycle,
 * and whether that previous cycle is already Paid / Partially Paid (locked).
 */
export function getAdvancePreviousCycleOption(params: {
  employee: Employee;
  advanceDate: string;
  settings: BusinessSettings;
  payrolls: PayrollRecord[];
}): AdvancePreviousCycleOption {
  const { employee, advanceDate, settings, payrolls } = params;
  const refDate = advanceDate || getTodayISO();
  const effectiveSettings = employee.salaryCycleModeOverride
    ? {
        ...settings,
        payrollCycleMode: employee.salaryCycleModeOverride,
        payrollCycleDay: employee.salaryCycleDayOverride || settings.payrollCycleDay,
      }
    : settings;

  const cycles = getSelectableEmployeePayrollCycles(
    employee.joiningDate,
    effectiveSettings,
    refDate,
    6
  );

  const currentCycle =
    cycles.find((c) => c.startDate <= refDate && refDate <= c.endDate) ||
    cycles.find((c) => c.isCurrent) ||
    cycles[0] ||
    null;

  if (!currentCycle) {
    return { currentCycle: null, previousCycle: null, lockedPayroll: null };
  }

  const earlierCycles = cycles
    .filter((c) => c.endDate < currentCycle.startDate)
    .sort((a, b) => b.endDate.localeCompare(a.endDate));
  const previousCycle = earlierCycles[0] || null;

  const lockedPayroll = previousCycle
    ? findLockedPayrollForCycle(employee.id, previousCycle.startDate, previousCycle.endDate, payrolls)
    : null;

  return { currentCycle, previousCycle, lockedPayroll };
}

/**
 * Computes the 4-part advance accounting ledger so cash disbursed, cycle assignment,
 * payroll salary deductions, manual cash/UPI repayments, and remaining balance are never confused.
 */
export function computeAdvanceLedgerSummary(params: {
  advances: SalaryAdvance[];
  employeeId?: string;
  payrollStartDate?: string;
  payrollEndDate?: string;
}): AdvanceLedgerSummary {
  const { advances, employeeId, payrollStartDate, payrollEndDate } = params;
  const scoped = advances.filter(
    (a) =>
      a.approvalStatus !== 'rejected' &&
      (!employeeId || a.employeeId === employeeId)
  );

  let totalGiven = 0;
  let givenInCycle = 0;
  let assignedToCycle = 0;
  let assignedPrevMonthTotal = 0;
  let assignedPrevMonthCount = 0;
  let deductedFromSalary = 0;
  let manualRepaid = 0;
  let remainingBalance = 0;
  let activeCount = 0;
  let settledCount = 0;

  for (const adv of scoped) {
    const amount = Math.max(0, round2(Number(adv.amount) || 0));
    const recovered = Math.max(0, round2(Number(adv.recoveredAmount) || 0));
    const outstanding =
      adv.status === 'active'
        ? Math.max(0, round2(Number(adv.outstandingBalance) || 0))
        : 0;

    totalGiven = round2(totalGiven + amount);
    if (adv.status === 'active' && outstanding > 0) {
      activeCount++;
      remainingBalance = round2(remainingBalance + outstanding);
    } else {
      settledCount++;
    }

    const history = Array.isArray(adv.repaymentHistory) ? adv.repaymentHistory : [];
    const manualFromHistory = round2(
      history
        .filter((h) => h.mode !== 'payroll_deduction')
        .reduce((s, h) => s + Math.max(0, Number(h.amount) || 0), 0)
    );
    const payrollFromHistory = round2(
      history
        .filter((h) => h.mode === 'payroll_deduction')
        .reduce((s, h) => s + Math.max(0, Number(h.amount) || 0), 0)
    );

    // If history exists, trust its payroll vs manual split; if legacy record had recoveredAmount without history,
    // attribute the uncategorized remainder to payroll deduction.
    const advManual = Math.min(recovered, manualFromHistory);
    const advSalaryDeducted =
      payrollFromHistory > 0
        ? Math.min(round2(recovered - advManual), payrollFromHistory)
        : Math.max(0, round2(recovered - advManual));

    manualRepaid = round2(manualRepaid + advManual);
    deductedFromSalary = round2(deductedFromSalary + advSalaryDeducted);

    if (payrollStartDate && payrollEndDate) {
      const datedInCycle =
        Boolean(adv.advanceDate) &&
        adv.advanceDate >= payrollStartDate &&
        adv.advanceDate <= payrollEndDate;
      if (datedInCycle) {
        givenInCycle = round2(givenInCycle + amount);
      }

      const explicitlyAssignedHere = isAdvanceAssignedToPeriod(
        adv,
        payrollStartDate,
        payrollEndDate
      );
      const explicitlyAssignedElsewhere =
        Boolean((adv.targetPayrollEndDate || '').trim()) && !explicitlyAssignedHere;

      if (explicitlyAssignedHere) {
        assignedToCycle = round2(assignedToCycle + amount);
        if (adv.adjustedInPreviousMonth || (adv.advanceDate && adv.advanceDate > payrollEndDate)) {
          assignedPrevMonthTotal = round2(assignedPrevMonthTotal + amount);
          assignedPrevMonthCount++;
        }
      } else if (datedInCycle && !explicitlyAssignedElsewhere) {
        assignedToCycle = round2(assignedToCycle + amount);
      }
    } else {
      // Global ledger: track active advances scheduled/assigned to salary cycles + explicit prev-month assignments
      if (adv.status === 'active' && outstanding > 0) {
        assignedToCycle = round2(assignedToCycle + outstanding);
      }
      if (adv.adjustedInPreviousMonth && (adv.targetPayrollEndDate || '').trim()) {
        assignedPrevMonthTotal = round2(assignedPrevMonthTotal + amount);
        assignedPrevMonthCount++;
      }
    }
  }

  return {
    totalGiven,
    givenInCycle,
    assignedToCycle,
    assignedPrevMonthTotal,
    assignedPrevMonthCount,
    deductedFromSalary,
    manualRepaid,
    totalRecovered: round2(deductedFromSalary + manualRepaid),
    remainingBalance,
    activeCount,
    settledCount,
  };
}

export interface PayrollProRataBreakdown {
  prorationBasis: AppliedProrationBasis;
  basisDays: number;
  totalDaysInCycle: number;
  unmarkedWorkingDays: number;
  dailyRate: number;
  hourlyOvertimeRate: number;
  proRataFactor: number;
  presentDaysPay: number;
  halfDaysPay: number;
  paidLeavePay: number;
  medicalLeaveDays: number;
  medicalLeavePay: number;
  medicalLeaveDeduction: number;
  medicalLeavePayMode: MedicalLeavePayMode;
  weeklyOffAndHolidayPay: number;
  earnedBasicPay: number;
  absentDeduction: number;
  unpaidLeaveDeductionPart: number;
  halfDayDeduction: number;
  unmarkedDeduction: number;
  totalUnpaidUnits: number;
  pfWageBase: number;
  pfEmployeeDeduction: number;
  pfEmployerContribution: number;
  esiEligible: boolean;
  esiEmployeeDeduction: number;
  esiEmployerContribution: number;
  advanceAllocations: AdvanceRecoveryAllocation[];
}

export interface PayrollCalculationInput {
  employee: Employee;
  payrollStartDate?: string;
  payrollEndDate?: string;
  cycleNumber?: number;
  monthYYYYMM?: string;
  attendanceRecords: AttendanceRecord[];
  approvedLeaves: LeaveRequest[];
  activeAdvances: SalaryAdvance[];
  /** Existing payroll statements used to avoid double-deducting unsettled advances already allocated to other unpaid cycles */
  existingPayrolls?: PayrollRecord[];
  /** Optional payroll ID to exclude when recalculating an existing statement against `existingPayrolls` */
  excludePayrollId?: string;
  settings: BusinessSettings;
  allowances?: number;
  bonus?: number;
  otherDeductions?: number;
  overrideAdvanceRecovery?: number;
  autoRecoverAdvances?: boolean;
  prorationMode?: ProrationMode;
  referenceDateISO?: string;
  adminEmails: string[];
}

export interface PayrollCalculationResult {
  record: PayrollRecord;
  breakdown: PayrollProRataBreakdown;
}

export type PayrollGenerationOutcome =
  | {
      ok: true;
      record: PayrollRecord;
      breakdown: PayrollProRataBreakdown;
    }
  | {
      ok: false;
      code: 'DUPLICATE' | 'OVERLAP';
      message: string;
      conflictingPayroll?: PayrollRecord;
    };

export interface EmployeeCycleSchedule {
  employee: Employee;
  cycles: EmployeePayrollCycle[];
  currentCycle: EmployeePayrollCycle;
  selectedCycle: EmployeePayrollCycle;
  selectedPayroll?: PayrollRecord;
  currentPayroll?: PayrollRecord;
  attendanceCountInSelected: number;
  nextSalaryDueDate: string;
  endingSoonOrDue: boolean;
  dueLabel: string;
  dueTone: 'red' | 'amber' | 'emerald' | 'slate';
}

export interface PreviousBalanceItem {
  startDate: string;
  endDate: string;
  periodLabel: string;
  netSalary: number;
  paid: number;
  /** Positive = unpaid/partial due from this prior period; Negative = extra paid / overpaid credit */
  balance: number;
  isGenerated: boolean;
  payrollId?: string;
}

export interface EmployeePreviousBalance {
  /** Sum of all prior period balances. Positive = Previous Due (+), Negative = Extra Paid Credit (−) */
  totalBalance: number;
  unpaidDueTotal: number;
  extraPaidTotal: number;
  items: PreviousBalanceItem[];
}

function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function getUtcDayOfWeek(isoDate: string): number {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
}

/**
 * Returns virtual copies of an employee's active advances with their remaining unallocated
 * `outstandingBalance` after subtracting advances ALREADY claimed on other unpaid payroll
 * statements (all strictly earlier unpaid cycles, plus any strictly later locked unpaid cycles).
 *
 * This guarantees an unsettled advance can NEVER be double- or triple-deducted when multiple
 * monthly payroll cycles remain unpaid simultaneously (e.g., Oct + Nov + Dec).
 */
export function getUnallocatedAdvancesForPeriod(params: {
  employeeId: string;
  payrollStartDate: string;
  payrollEndDate: string;
  advances: SalaryAdvance[];
  existingPayrolls?: PayrollRecord[];
  excludePayrollId?: string;
}): SalaryAdvance[] {
  const {
    employeeId,
    payrollStartDate,
    payrollEndDate,
    advances,
    existingPayrolls,
    excludePayrollId,
  } = params;

  const empActive = advances
    .filter(
      (a) =>
        a.employeeId === employeeId &&
        a.status === 'active' &&
        a.outstandingBalance > 0
    )
    .sort((a, b) => (a.advanceDate || '').localeCompare(b.advanceDate || ''));

  if (!existingPayrolls || existingPayrolls.length === 0 || empActive.length === 0) {
    return empActive;
  }

  const remainingById = new Map<string, number>();
  for (const adv of empActive) {
    remainingById.set(adv.id, round2(adv.outstandingBalance));
  }

  // Other unpaid statements that already hold a claim on these unsettled active advances:
  // 1) All strictly earlier unpaid statements (draft, under_review, approved, payment_pending, partially_paid)
  // 2) Any strictly later LOCKED (non-editable) unpaid statements (approved, payment_pending, partially_paid)
  const claimingPayrolls = existingPayrolls
    .filter((p) => {
      if (p.employeeId !== employeeId) return false;
      if (excludePayrollId && p.id === excludePayrollId) return false;
      if (p.status === 'paid' || p.status === 'partially_paid') return false;
      if (!(p.advanceRecovery > 0)) return false;

      const pStart = p.payrollStartDate || `${p.month}-01`;
      const pEnd = p.payrollEndDate || `${p.month}-28`;
      const isStrictlyEarlier = Boolean(payrollStartDate) && pEnd < payrollStartDate;
      const isStrictlyLaterLocked =
        Boolean(payrollEndDate) && pStart > payrollEndDate && !isPayrollEditableStatus(p.status);

      return isStrictlyEarlier || isStrictlyLaterLocked;
    })
    .sort((a, b) =>
      (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
    );

  for (const p of claimingPayrolls) {
    let claimed = round2(p.advanceRecovery);
    const pStart = p.payrollStartDate || `${p.month}-01`;
    const pEnd = p.payrollEndDate || `${p.month}-31`;
    const isLaterLockedPayroll =
      Boolean(payrollEndDate) && pStart > payrollEndDate && !isPayrollEditableStatus(p.status);
    for (const adv of empActive) {
      if (claimed <= 0) break;
      if (!isAdvanceEligibleForPeriod(adv, pStart, pEnd)) continue;
      // Never let a later locked payroll steal an advance explicitly assigned to the target earlier cycle
      if (isLaterLockedPayroll && isAdvanceAssignedToPeriod(adv, payrollStartDate, payrollEndDate)) {
        continue;
      }
      const rem = remainingById.get(adv.id) ?? 0;
      if (rem <= 0) continue;
      const used = round2(Math.min(claimed, rem));
      remainingById.set(adv.id, Math.max(0, round2(rem - used)));
      claimed = round2(claimed - used);
    }
  }

  return empActive
    .map((adv) => ({
      ...adv,
      outstandingBalance: remainingById.get(adv.id) ?? 0,
    }))
    .filter((adv) => adv.outstandingBalance > 0);
}

/**
 * Computes FIFO advance recovery plan for a specific employee and payroll period.
 * Includes auto advances dated on or before `payrollEndDate` AND any later-dated advances
 * explicitly assigned to this salary cycle (`targetPayrollEndDate === payrollEndDate`).
 */
export function computeAdvanceRecoveryPlan(params: {
  employeeId: string;
  payrollStartDate?: string;
  payrollEndDate: string;
  advances: SalaryAdvance[];
  overrideTotalRecovery?: number;
  maxRecoverableCap?: number;
}): {
  totalRecovery: number;
  allocations: AdvanceRecoveryAllocation[];
} {
  const {
    employeeId,
    payrollStartDate,
    payrollEndDate,
    advances,
    overrideTotalRecovery,
    maxRecoverableCap,
  } = params;

  const eligible = advances
    .filter(
      (a) =>
        a.employeeId === employeeId &&
        a.status === 'active' &&
        a.outstandingBalance > 0 &&
        isAdvanceEligibleForPeriod(a, payrollStartDate, payrollEndDate)
    )
    .sort((a, b) => (a.advanceDate || '').localeCompare(b.advanceDate || ''));

  const allocations: AdvanceRecoveryAllocation[] = [];

  if (overrideTotalRecovery !== undefined) {
    let remainingToAllocate = Math.max(0, round2(overrideTotalRecovery));
    for (const adv of eligible) {
      if (remainingToAllocate <= 0) break;
      const applied = round2(Math.min(remainingToAllocate, adv.outstandingBalance));
      allocations.push({
        advanceId: adv.id,
        advanceDate: adv.advanceDate,
        reason: adv.reason || 'Salary Advance',
        scheduledRecovery: round2(
          Math.min(adv.monthlyRecoveryAmount || adv.outstandingBalance, adv.outstandingBalance)
        ),
        appliedRecovery: applied,
        remainingAfter: Math.max(0, round2(adv.outstandingBalance - applied)),
        adjustedInPreviousMonth: Boolean(adv.adjustedInPreviousMonth),
        targetPayrollLabel: adv.targetPayrollLabel,
      });
      remainingToAllocate = round2(remainingToAllocate - applied);
    }
    return {
      totalRecovery: Math.max(0, round2(overrideTotalRecovery)),
      allocations,
    };
  }

  let runningTotal = 0;
  for (const adv of eligible) {
    const scheduled = round2(
      Math.min(adv.monthlyRecoveryAmount || adv.outstandingBalance, adv.outstandingBalance)
    );
    let applied = scheduled;
    if (maxRecoverableCap !== undefined) {
      const remainingHeadroom = Math.max(0, round2(maxRecoverableCap - runningTotal));
      applied = round2(Math.min(scheduled, remainingHeadroom));
    }
    if (applied > 0) {
      allocations.push({
        advanceId: adv.id,
        advanceDate: adv.advanceDate,
        reason: adv.reason || 'Salary Advance',
        scheduledRecovery: scheduled,
        appliedRecovery: applied,
        remainingAfter: Math.max(0, round2(adv.outstandingBalance - applied)),
        adjustedInPreviousMonth: Boolean(adv.adjustedInPreviousMonth),
        targetPayrollLabel: adv.targetPayrollLabel,
      });
      runningTotal = round2(runningTotal + applied);
    }
  }

  return {
    totalRecovery: runningTotal,
    allocations,
  };
}

/**
 * Core Payroll Calculation Engine:
 * - Resolves individual joining-date-based payroll cycle boundaries `[payrollStartDate, payrollEndDate]`.
 * - Links strictly attendance records and approved leaves inside that period.
 * - Computes automated pro-rata earnings for present days, half days, paid leaves, weekly offs, holidays, and overtime.
 * - Supports both salaried monthly-with-deductions, strict attendance pro-rata, and daily-wage pro-rata workers (e.g. Drivers/Labours).
 * - Computes automated FIFO salary advance recovery allocations.
 */
export function calculatePayrollWithBreakdown(
  input: PayrollCalculationInput
): PayrollCalculationResult {
  const {
    employee,
    attendanceRecords,
    approvedLeaves,
    activeAdvances,
    settings,
    allowances = 0,
    bonus = 0,
    otherDeductions = 0,
    overrideAdvanceRecovery,
    autoRecoverAdvances = true,
    prorationMode = 'auto',
    referenceDateISO = getTodayISO(),
    adminEmails,
  } = input;

  let payrollStartDate = input.payrollStartDate || '';
  let payrollEndDate = input.payrollEndDate || '';
  let cycleNumber = input.cycleNumber || 1;

  const effectiveSettings =
    employee.salaryCycleModeOverride
      ? {
          ...settings,
          payrollCycleMode: employee.salaryCycleModeOverride,
          payrollCycleDay: employee.salaryCycleDayOverride || settings.payrollCycleDay,
        }
      : settings;

  if (!payrollStartDate || !payrollEndDate) {
    if (input.monthYYYYMM) {
      const daysInM = getDaysInMonth(input.monthYYYYMM);
      payrollStartDate = `${input.monthYYYYMM}-01`;
      payrollEndDate = `${input.monthYYYYMM}-${String(daysInM).padStart(2, '0')}`;
    } else {
      const activeCycle = getCurrentEmployeePayrollCycle(
        employee.joiningDate,
        effectiveSettings,
        referenceDateISO
      );
      payrollStartDate = activeCycle.startDate;
      payrollEndDate = activeCycle.endDate;
      cycleNumber = activeCycle.cycleNumber;
    }
  }

  const periodDates = getDateRangeISO(payrollStartDate, payrollEndDate);
  const totalDaysInCycle = Math.max(1, periodDates.length);
  const cycleEndMonth = payrollEndDate.slice(0, 7);

  // 1. Filter attendance records strictly within [payrollStartDate, payrollEndDate]
  const recordByDate = new Map<string, AttendanceRecord>();
  for (const rec of attendanceRecords) {
    if (
      rec.employeeId === employee.id &&
      rec.date >= payrollStartDate &&
      rec.date <= payrollEndDate
    ) {
      recordByDate.set(rec.date, rec);
    }
  }

  // 2. Filter approved leaves strictly overlapping [payrollStartDate, payrollEndDate]
  const leaveByDate = new Map<string, LeaveRequest>();
  for (const lv of approvedLeaves) {
    if (lv.employeeId !== employee.id || lv.status !== 'approved') continue;
    if (lv.endDate < payrollStartDate || lv.startDate > payrollEndDate) continue;
    for (const d of getDateRangeISO(lv.startDate, lv.endDate)) {
      if (d >= payrollStartDate && d <= payrollEndDate) {
        leaveByDate.set(d, lv);
      }
    }
  }

  const holidaySet = new Set(settings.publicHolidays.map((h) => h.date));
  const empWeeklyOffDayIndex = dayNameToIndex(employee.weeklyOff);

  const medicalLeavePayMode: MedicalLeavePayMode = settings.medicalLeavePayMode || 'paid';
  const medicalPayFactor =
    medicalLeavePayMode === 'paid' ? 1 : medicalLeavePayMode === 'half_paid' ? 0.5 : 0;

  // Collect all explicitly worked / paid-leave dates in this cycle so unmarked
  // weekly offs & public holidays are ONLY auto-credited when earned (never for future/unworked weeks).
  const markedPayableDates: string[] = [];
  for (const dateISO of periodDates) {
    const rec = recordByDate.get(dateISO);
    if (rec) {
      if (
        rec.status === 'present' ||
        rec.status === 'half_day' ||
        rec.status === 'paid_leave' ||
        rec.status === 'casual_leave' ||
        rec.status === 'earned_leave' ||
        ((rec.status === 'medical_leave' || rec.status === 'sick_leave') && medicalPayFactor > 0)
      ) {
        markedPayableDates.push(dateISO);
      }
    } else if (leaveByDate.has(dateISO)) {
      const lv = leaveByDate.get(dateISO)!;
      if (lv.leaveType === 'sick') {
        if (medicalPayFactor > 0) markedPayableDates.push(dateISO);
      } else if (lv.leaveType !== 'unpaid') {
        markedPayableDates.push(dateISO);
      }
    }
  }

  const isUnmarkedOffEarned = (dateISO: string): boolean => {
    if (dateISO > referenceDateISO) return false;
    let priorWorked = 0;
    let nearbyWorked = 0;
    for (const workedISO of markedPayableDates) {
      const delta = diffDaysISO(workedISO, dateISO);
      if (delta >= 1 && delta <= 6) priorWorked++;
      if (Math.abs(delta) >= 1 && Math.abs(delta) <= 6) nearbyWorked++;
    }
    if (priorWorked >= 3) return true;
    // Start-of-cycle boundary: if an off-day falls before a full 6-day week has elapsed in the cycle, check the surrounding week
    if (diffDaysISO(payrollStartDate, dateISO) < 6 && nearbyWorked >= 3) return true;
    return false;
  };

  let presentDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let paidLeaveDays = 0;
  let medicalLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let weeklyOffDays = 0;
  let holidayDays = 0;
  let unmarkedWorkingDays = 0;
  let scheduledWeeklyOffCount = 0;
  let overtimeHours = 0;

  for (const dateISO of periodDates) {
    const dow = getUtcDayOfWeek(dateISO);
    const isScheduledWeeklyOff =
      settings.weeklyOffDays.includes(dow) || dow === empWeeklyOffDayIndex;
    if (isScheduledWeeklyOff) {
      scheduledWeeklyOffCount++;
    }

    const rec = recordByDate.get(dateISO);

    if (rec) {
      overtimeHours += rec.overtimeHours || 0;
      switch (rec.status) {
        case 'present':
          presentDays++;
          break;
        case 'half_day':
          halfDays++;
          break;
        case 'paid_leave':
        case 'casual_leave':
        case 'earned_leave':
          paidLeaveDays++;
          break;
        case 'medical_leave':
        case 'sick_leave':
          medicalLeaveDays++;
          break;
        case 'unpaid_leave':
          unpaidLeaveDays++;
          break;
        case 'weekly_off':
          weeklyOffDays++;
          break;
        case 'holiday':
          holidayDays++;
          break;
        case 'absent':
          absentDays++;
          break;
      }
    } else if (leaveByDate.has(dateISO)) {
      const lv = leaveByDate.get(dateISO)!;
      const unit = lv.isHalfDay ? 0.5 : 1;
      if (lv.leaveType === 'unpaid') {
        unpaidLeaveDays += unit;
      } else if (lv.leaveType === 'sick') {
        medicalLeaveDays += unit;
      } else {
        paidLeaveDays += unit;
      }
    } else if (holidaySet.has(dateISO)) {
      if (isUnmarkedOffEarned(dateISO)) {
        holidayDays++;
      } else {
        unmarkedWorkingDays++;
      }
    } else if (isScheduledWeeklyOff) {
      if (isUnmarkedOffEarned(dateISO)) {
        weeklyOffDays++;
      } else {
        unmarkedWorkingDays++;
      }
    } else {
      unmarkedWorkingDays++;
    }
  }

  overtimeHours = round2(overtimeHours);

  // 3. Determine basis days denominator and daily / hourly rates
  let basisDays = totalDaysInCycle;
  if (settings.salaryCalculationMethod === 'fixed_30') {
    basisDays = 30;
  } else if (settings.salaryCalculationMethod === 'working_days') {
    basisDays = Math.max(1, totalDaysInCycle - scheduledWeeklyOffCount);
  }

  const isDailyWageWorker = Boolean(employee.dailyWage && employee.dailyWage > 0);
  const prorationBasis: AppliedProrationBasis =
    prorationMode === 'monthly_with_deductions'
      ? 'monthly_with_deductions'
      : isDailyWageWorker && prorationMode === 'auto'
      ? 'daily_wage_prorata'
      : 'strict_attendance_prorata';

  const dailyRate = isDailyWageWorker
    ? employee.dailyWage
    : employee.monthlySalary / basisDays;

  const hourlyOvertimeRate =
    employee.overtimeRatePerHour && employee.overtimeRatePerHour > 0
      ? employee.overtimeRatePerHour
      : (dailyRate / (employee.workingHours || 8)) * (settings.overtimeMultiplier || 1.5);

  // 4. Compute Attendance-Driven Pro-Rata Pay Breakdown
  const weeklyOffCountsAsPayable = settings.salaryCalculationMethod !== 'working_days';
  const medicalPayableUnits = medicalLeaveDays * medicalPayFactor;
  const medicalDeductibleUnits = medicalLeaveDays * (1 - medicalPayFactor);
  const rawPayableDays = isDailyWageWorker
    ? presentDays + halfDays * 0.5 + paidLeaveDays + medicalPayableUnits + holidayDays
    : presentDays +
      halfDays * 0.5 +
      paidLeaveDays +
      medicalPayableUnits +
      holidayDays +
      (weeklyOffCountsAsPayable ? weeklyOffDays : 0);

  const payableWorkingDays = Math.max(0, Math.round(rawPayableDays * 10) / 10);

  const presentDaysPay = round2(presentDays * dailyRate);
  const halfDaysPay = round2(halfDays * 0.5 * dailyRate);
  const paidLeavePay = round2(paidLeaveDays * dailyRate);
  const medicalLeavePay = round2(medicalPayableUnits * dailyRate);
  const medicalLeaveDeduction = round2(medicalDeductibleUnits * dailyRate);
  const weeklyOffAndHolidayPay = round2(
    (holidayDays + (!isDailyWageWorker && weeklyOffCountsAsPayable ? weeklyOffDays : 0)) * dailyRate
  );

  const absentDeduction = round2(absentDays * dailyRate);
  const unpaidLeaveDeductionPart = round2(unpaidLeaveDays * dailyRate);
  const halfDayDeduction = round2(halfDays * 0.5 * dailyRate);

  const explicitDeductibleUnits =
    absentDays + unpaidLeaveDays + halfDays * 0.5 + medicalDeductibleUnits;
  let basicPay = round2(employee.monthlySalary);
  let unpaidLeaveDeduction = 0;
  let unmarkedDeduction = 0;
  let totalUnpaidUnits = explicitDeductibleUnits;
  let earnedBasicPay = 0;

  if (prorationBasis === 'daily_wage_prorata') {
    // Daily-wage staff: earned basic is strictly pro-rata by payable days worked
    basicPay = round2(payableWorkingDays * dailyRate);
    unpaidLeaveDeduction = 0;
    earnedBasicPay = basicPay;
  } else if (prorationBasis === 'strict_attendance_prorata') {
    // Attendance-driven pro-rata salaried mode (DEFAULT):
    // Keep salary math dead-simple and transparent (passbook style):
    // Earned Basic = Payable Days × Daily Rate (never inflate Gross with absent days just to deduct them again).
    const accountedUnits = payableWorkingDays + explicitDeductibleUnits;
    const fullCycleCompleted =
      unmarkedWorkingDays === 0 &&
      payrollEndDate <= referenceDateISO &&
      accountedUnits >= Math.min(totalDaysInCycle, basisDays);

    if (payableWorkingDays <= 0) {
      basicPay = 0;
      unpaidLeaveDeduction = 0;
      earnedBasicPay = 0;
      totalUnpaidUnits = Math.max(0, round2(basisDays));
      unmarkedDeduction = round2(
        Math.max(0, basisDays - explicitDeductibleUnits) * dailyRate
      );
    } else if (fullCycleCompleted && explicitDeductibleUnits === 0) {
      basicPay = round2(employee.monthlySalary);
      unpaidLeaveDeduction = 0;
      earnedBasicPay = basicPay;
      totalUnpaidUnits = 0;
      unmarkedDeduction = 0;
    } else {
      basicPay = Math.min(
        round2(employee.monthlySalary),
        round2(payableWorkingDays * dailyRate)
      );
      unpaidLeaveDeduction = 0;
      earnedBasicPay = basicPay;
      const remainingUnpaid = Math.max(0, round2(basisDays - payableWorkingDays));
      totalUnpaidUnits = remainingUnpaid;
      unmarkedDeduction = round2(
        Math.max(0, remainingUnpaid - explicitDeductibleUnits) * dailyRate
      );
    }
  } else {
    // Legacy explicit monthly-with-deductions mode (only when explicitly requested)
    basicPay = round2(employee.monthlySalary);
    unpaidLeaveDeduction = Math.min(basicPay, round2(explicitDeductibleUnits * dailyRate));
    earnedBasicPay = Math.max(0, round2(basicPay - unpaidLeaveDeduction));
  }

  const overtimePay = settings.overtimeEnabled ? round2(overtimeHours * hourlyOvertimeRate) : 0;
  const cleanAllowances = Math.max(0, round2(allowances));
  const cleanBonus = Math.max(0, round2(bonus));
  const cleanOtherDeductions = Math.max(0, round2(otherDeductions));

  const grossEarnings = round2(basicPay + overtimePay + cleanBonus + cleanAllowances);

  // 5. Salary Advance Recovery (FIFO across active advances dated on/before cycle end,
  // excluding amounts already claimed by other unpaid payroll cycles so advances are never double-deducted)
  const unallocatedAdvances =
    overrideAdvanceRecovery === undefined && input.existingPayrolls
      ? getUnallocatedAdvancesForPeriod({
          employeeId: employee.id,
          payrollStartDate,
          payrollEndDate,
          advances: activeAdvances,
          existingPayrolls: input.existingPayrolls,
          excludePayrollId: input.excludePayrollId,
        })
      : activeAdvances;

  const advancePlan =
    overrideAdvanceRecovery !== undefined || autoRecoverAdvances
      ? computeAdvanceRecoveryPlan({
          employeeId: employee.id,
          payrollStartDate,
          payrollEndDate,
          advances: unallocatedAdvances,
          overrideTotalRecovery: overrideAdvanceRecovery,
        })
      : { totalRecovery: 0, allocations: [] };

  const advanceRecovery = advancePlan.totalRecovery;

  // 6. Optional Statutory PF (EPF) & ESI (ESIC) — off by default unless enabled in BOTH Agency Settings and Employee profile
  const pfActive = Boolean(settings.pfEnabled && employee.pfEnabled) && earnedBasicPay > 0;
  const pfWageCeiling = Math.max(0, Number(settings.pfWageCeiling ?? 15000) || 0);
  const pfWageBase = pfActive
    ? round2(pfWageCeiling > 0 ? Math.min(earnedBasicPay, pfWageCeiling) : earnedBasicPay)
    : 0;
  const pfEmpRate = Math.min(25, Math.max(0, Number(settings.pfEmployeeRatePct ?? 12) || 0));
  const pfErRate = Math.min(25, Math.max(0, Number(settings.pfEmployerRatePct ?? 12) || 0));
  const pfEmployeeDeduction = pfActive ? Math.round(pfWageBase * (pfEmpRate / 100)) : 0;
  const pfEmployerContribution = pfActive ? Math.round(pfWageBase * (pfErRate / 100)) : 0;

  const esiWageCeiling = Math.max(0, Number(settings.esiWageCeiling ?? 21000) || 0);
  const esiEligibilityWage = employee.monthlySalary > 0 ? employee.monthlySalary : grossEarnings;
  const esiEligible =
    Boolean(settings.esiEnabled && employee.esiEnabled) &&
    grossEarnings > 0 &&
    (esiWageCeiling === 0 || esiEligibilityWage <= esiWageCeiling);
  const esiEmpRate = Math.min(10, Math.max(0, Number(settings.esiEmployeeRatePct ?? 0.75) || 0));
  const esiErRate = Math.min(15, Math.max(0, Number(settings.esiEmployerRatePct ?? 3.25) || 0));
  const esiEmployeeDeduction = esiEligible ? Math.ceil(grossEarnings * (esiEmpRate / 100)) : 0;
  const esiEmployerContribution = esiEligible ? Math.ceil(grossEarnings * (esiErRate / 100)) : 0;

  const totalDeductions = round2(
    unpaidLeaveDeduction +
      pfEmployeeDeduction +
      esiEmployeeDeduction +
      advanceRecovery +
      cleanOtherDeductions
  );
  // Keep true signed balance: positive = To Pay Employee, negative = Extra Given (To Recover), 0 = Settled
  const netSalary = round2(grossEarnings - totalDeductions);

  const proRataFactor =
    prorationBasis === 'monthly_with_deductions'
      ? Math.max(0, round2(earnedBasicPay / Math.max(1, basicPay)))
      : Math.max(0, round2(payableWorkingDays / Math.max(1, basisDays)));

  const record: PayrollRecord = {
    id: `${employee.id}_${payrollStartDate}_${payrollEndDate}`,
    employeeId: employee.id,
    employeeName: employee.fullName,
    employeeUid: employee.employeeUid || '',
    designation: employee.designation,
    department: employee.department,
    joiningDate: employee.joiningDate || payrollStartDate,
    payrollStartDate,
    payrollEndDate,
    cycleNumber,
    month: cycleEndMonth,
    monthlyBasicSalary: basicPay,
    totalDaysInMonth: totalDaysInCycle,
    payableWorkingDays,
    presentDays,
    absentDays,
    halfDays,
    paidLeaveDays,
    medicalLeaveDays,
    unpaidLeaveDays,
    weeklyOffDays,
    holidayDays,
    overtimeHours,
    overtimePay,
    allowances: cleanAllowances,
    bonus: cleanBonus,
    grossEarnings,
    unpaidLeaveDeduction,
    pfEmployeeDeduction,
    pfEmployerContribution,
    esiEmployeeDeduction,
    esiEmployerContribution,
    advanceRecovery,
    otherDeductions: cleanOtherDeductions,
    totalDeductions,
    netSalary,
    status: 'draft',
    paymentDate: '',
    paymentMethod: '',
    transactionRef: '',
    approvedBy: '',
    notes: '',
    adminEmails: adminEmails.slice(0, 10),
    clientUpdatedAt: Date.now(),
  };

  const breakdown: PayrollProRataBreakdown = {
    prorationBasis,
    basisDays,
    totalDaysInCycle,
    unmarkedWorkingDays,
    dailyRate: round2(dailyRate),
    hourlyOvertimeRate: round2(hourlyOvertimeRate),
    proRataFactor,
    presentDaysPay,
    halfDaysPay,
    paidLeavePay,
    medicalLeaveDays,
    medicalLeavePay,
    medicalLeaveDeduction,
    medicalLeavePayMode,
    weeklyOffAndHolidayPay,
    earnedBasicPay,
    absentDeduction,
    unpaidLeaveDeductionPart,
    halfDayDeduction,
    unmarkedDeduction,
    totalUnpaidUnits: round2(totalUnpaidUnits),
    pfWageBase,
    pfEmployeeDeduction,
    pfEmployerContribution,
    esiEligible,
    esiEmployeeDeduction,
    esiEmployerContribution,
    advanceAllocations: advancePlan.allocations,
  };

  return { record, breakdown };
}

/**
 * Validates against duplicate and overlapping payroll periods and generates a new PayrollRecord.
 */
export function generateEmployeePayrollStatement(params: {
  employee: Employee;
  cycle: EmployeePayrollCycle;
  existingPayrolls: PayrollRecord[];
  attendanceRecords: AttendanceRecord[];
  approvedLeaves: LeaveRequest[];
  activeAdvances: SalaryAdvance[];
  settings: BusinessSettings;
  prorationMode?: ProrationMode;
  adminEmails: string[];
}): PayrollGenerationOutcome {
  const { employee, cycle, existingPayrolls } = params;
  const exactId = `${employee.id}_${cycle.startDate}_${cycle.endDate}`;

  const duplicate = existingPayrolls.find((p) => p.id === exactId);
  if (duplicate) {
    return {
      ok: false,
      code: 'DUPLICATE',
      message: `Duplicate prevented: Payroll for ${employee.fullName} (${cycle.shortLabel}) is already generated.`,
      conflictingPayroll: duplicate,
    };
  }

  const overlap = hasOverlappingPayrollPeriod(
    employee.id,
    cycle.startDate,
    cycle.endDate,
    existingPayrolls
  );
  if (overlap) {
    return {
      ok: false,
      code: 'OVERLAP',
      message: `Overlap blocked: ${cycle.shortLabel} overlaps existing statement ${getPayrollPeriodLabel(overlap)} for ${employee.fullName}.`,
      conflictingPayroll: overlap,
    };
  }

  const { record, breakdown } = calculatePayrollWithBreakdown({
    employee,
    payrollStartDate: cycle.startDate,
    payrollEndDate: cycle.endDate,
    cycleNumber: cycle.cycleNumber,
    attendanceRecords: params.attendanceRecords,
    approvedLeaves: params.approvedLeaves,
    activeAdvances: params.activeAdvances,
    existingPayrolls: params.existingPayrolls,
    settings: params.settings,
    prorationMode: params.prorationMode,
    adminEmails: params.adminEmails,
  });

  return { ok: true, record, breakdown };
}

/**
 * Recalculates an unpaid draft/approved payroll record while preserving manual adjustments & notes.
 */
export function recalculatePayrollStatement(params: {
  existingRecord: PayrollRecord;
  employee: Employee;
  attendanceRecords: AttendanceRecord[];
  approvedLeaves: LeaveRequest[];
  activeAdvances: SalaryAdvance[];
  existingPayrolls?: PayrollRecord[];
  settings: BusinessSettings;
  prorationMode?: ProrationMode;
  referenceDateISO?: string;
  preserveAdvanceOverride?: boolean;
  adminEmails: string[];
}): PayrollCalculationResult {
  const { existingRecord, employee, preserveAdvanceOverride = true } = params;
  const result = calculatePayrollWithBreakdown({
    employee,
    payrollStartDate: existingRecord.payrollStartDate,
    payrollEndDate: existingRecord.payrollEndDate,
    cycleNumber: existingRecord.cycleNumber,
    monthYYYYMM: existingRecord.month,
    attendanceRecords: params.attendanceRecords,
    approvedLeaves: params.approvedLeaves,
    activeAdvances: params.activeAdvances,
    existingPayrolls: params.existingPayrolls,
    excludePayrollId: existingRecord.id,
    settings: params.settings,
    allowances: existingRecord.allowances,
    bonus: existingRecord.bonus,
    otherDeductions: existingRecord.otherDeductions,
    overrideAdvanceRecovery: preserveAdvanceOverride ? existingRecord.advanceRecovery : undefined,
    autoRecoverAdvances: true,
    prorationMode: params.prorationMode,
    referenceDateISO: params.referenceDateISO,
    adminEmails: params.adminEmails,
  });

  result.record.id = existingRecord.id;
  result.record.notes = existingRecord.notes;
  return result;
}

/**
 * Recomputes gross earnings, total deductions, and net salary after manual adjustments.
 */
export function applyPayrollManualAdjustments(
  record: PayrollRecord,
  adjustments: {
    allowances: number;
    bonus: number;
    advanceRecovery: number;
    otherDeductions: number;
    notes?: string;
  }
): PayrollRecord {
  const allowances = Math.max(0, round2(adjustments.allowances));
  const bonus = Math.max(0, round2(adjustments.bonus));
  const advanceRecovery = Math.max(0, round2(adjustments.advanceRecovery));
  const otherDeductions = Math.max(0, round2(adjustments.otherDeductions));

  const grossEarnings = round2(record.monthlyBasicSalary + record.overtimePay + bonus + allowances);
  const statutoryDeductions = round2(
    (record.pfEmployeeDeduction || 0) + (record.esiEmployeeDeduction || 0)
  );
  const totalDeductions = round2(
    record.unpaidLeaveDeduction + statutoryDeductions + advanceRecovery + otherDeductions
  );
  // Keep true signed balance: positive = To Pay Employee, negative = Extra Given (To Recover), 0 = Settled
  const netSalary = round2(grossEarnings - totalDeductions);

  return {
    ...record,
    allowances,
    bonus,
    advanceRecovery,
    otherDeductions,
    grossEarnings,
    totalDeductions,
    netSalary,
    notes: adjustments.notes !== undefined ? adjustments.notes : record.notes,
    clientUpdatedAt: Date.now(),
  };
}

/**
 * Builds the exact FIFO updated SalaryAdvance documents to persist when a payroll is disbursed (PAID).
 * Strictly scoped to advances dated on or before `payroll.payrollEndDate` so paying an earlier month
 * (e.g. October) can NEVER prematurely settle advances issued in a later month (e.g. November).
 */
export function buildAdvanceSettlementUpdates(
  payroll: PayrollRecord,
  advances: SalaryAdvance[]
): SalaryAdvance[] {
  if (payroll.advanceRecovery <= 0) return [];

  let remainingToRecover = round2(payroll.advanceRecovery);
  const cycleStart = payroll.payrollStartDate || '';
  const cutoffDate = payroll.payrollEndDate || '';
  const empActiveAdvances = advances
    .filter(
      (a) =>
        a.employeeId === payroll.employeeId &&
        a.status === 'active' &&
        a.outstandingBalance > 0 &&
        isAdvanceEligibleForPeriod(a, cycleStart, cutoffDate)
    )
    .sort((a, b) => (a.advanceDate || '').localeCompare(b.advanceDate || ''));

  const updates: SalaryAdvance[] = [];
  const now = Date.now();
  const settleDate = payroll.paymentDate || payroll.payrollEndDate || getTodayISO();
  const periodRef =
    payroll.payrollStartDate && payroll.payrollEndDate
      ? `Payroll ${payroll.payrollStartDate} to ${payroll.payrollEndDate}`
      : `Payroll ${payroll.month}`;

  for (const adv of empActiveAdvances) {
    if (remainingToRecover <= 0) break;
    const deduct = round2(Math.min(remainingToRecover, adv.outstandingBalance));
    const newRecovered = round2(adv.recoveredAmount + deduct);
    const newOutstanding = Math.max(0, round2(adv.outstandingBalance - deduct));
    const existingHistory = Array.isArray(adv.repaymentHistory) ? adv.repaymentHistory : [];
    const alreadyLoggedForPayroll = existingHistory.some(
      (h) => h.mode === 'payroll_deduction' && h.id === `pay_${payroll.id}_${adv.id}`
    );
    const refText = adv.adjustedInPreviousMonth
      ? `${periodRef} (Adjusted in Prev Month)`
      : periodRef;
    const nextHistory = alreadyLoggedForPayroll
      ? existingHistory
      : [
          ...existingHistory,
          {
            id: `pay_${payroll.id}_${adv.id}`,
            date: settleDate,
            amount: deduct,
            mode: 'payroll_deduction' as const,
            reference: refText,
            recordedBy: payroll.approvedBy || 'Payroll Auto-Recovery',
          },
        ].slice(-30);

    updates.push({
      ...adv,
      recoveredAmount: newRecovered,
      outstandingBalance: newOutstanding,
      status: newOutstanding <= 0 ? 'settled' : 'active',
      repaymentHistory: nextHistory,
      clientUpdatedAt: now,
    });

    remainingToRecover = round2(remainingToRecover - deduct);
  }

  return updates;
}

/**
 * Reconciles employees' SalaryAdvance balances against their actual PAID payrolls + manual non-payroll repayments.
 *
 * Fixes two corruption cases safely without ever double-deducting or erasing manual cash/UPI repayments:
 * 1) Orphaned settled advances left behind when a PAID payroll was deleted, cleared, or reversed.
 * 2) Advances dated in a later cycle that were over-settled beyond total paid payroll deductions.
 */
export function reconcileAdvancesAgainstPaidPayrolls(params: {
  employeeIds?: string[];
  advances: SalaryAdvance[];
  payrolls: PayrollRecord[];
}): SalaryAdvance[] {
  const { employeeIds, advances, payrolls } = params;
  const empFilter = employeeIds && employeeIds.length > 0 ? new Set(employeeIds) : null;

  const advancesByEmp = new Map<string, SalaryAdvance[]>();
  for (const adv of advances) {
    if (empFilter && !empFilter.has(adv.employeeId)) continue;
    if (adv.approvalStatus === 'rejected') continue;
    const list = advancesByEmp.get(adv.employeeId) || [];
    list.push(adv);
    advancesByEmp.set(adv.employeeId, list);
  }

  const changed: SalaryAdvance[] = [];
  const now = Date.now();

  for (const [employeeId, empAdvances] of advancesByEmp.entries()) {
    const sortedAdvances = [...empAdvances].sort((a, b) =>
      (a.advanceDate || '').localeCompare(b.advanceDate || '')
    );

    const paidPayrolls = payrolls
      .filter(
        (p) =>
          p.employeeId === employeeId &&
          (p.status === 'paid' || p.status === 'partially_paid') &&
          p.advanceRecovery > 0
      )
      .sort((a, b) =>
        (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
      );

    // Compute each advance's non-payroll manual repayments (cash/upi/bank/other)
    const manualById = new Map<string, number>();
    const manualHistoryById = new Map<string, NonNullable<SalaryAdvance['repaymentHistory']>>();
    let totalCurrentPayrollRecovered = 0;

    for (const adv of sortedAdvances) {
      const manualEntries = (adv.repaymentHistory || []).filter(
        (h) => h.mode !== 'payroll_deduction'
      );
      const manualSum = round2(
        manualEntries.reduce((s, h) => s + Math.max(0, Number(h.amount) || 0), 0)
      );
      manualById.set(adv.id, Math.min(round2(adv.amount), manualSum));
      manualHistoryById.set(adv.id, manualEntries);
      totalCurrentPayrollRecovered = round2(
        totalCurrentPayrollRecovered + Math.max(0, round2(adv.recoveredAmount - manualSum))
      );
    }

    const totalPaidPayrollRecovery = round2(
      paidPayrolls.reduce((s, p) => s + Math.max(0, Number(p.advanceRecovery) || 0), 0)
    );

    // Replay all PAID payrolls FIFO strictly up to each paid payroll's payrollEndDate first;
    // if an older paid payroll historically deducted more than advances <= payrollEndDate,
    // carry overflow FIFO so we never double-deduct an employee who already paid it in an earlier salary.
    const expectedPayrollById = new Map<string, number>();
    const payrollHistoryById = new Map<string, NonNullable<SalaryAdvance['repaymentHistory']>>();
    for (const adv of sortedAdvances) {
      expectedPayrollById.set(adv.id, 0);
      payrollHistoryById.set(adv.id, []);
    }

    const unpaidCycleEndDates = new Set(
      payrolls
        .filter(
          (p) =>
            p.employeeId === employeeId &&
            p.status !== 'paid' &&
            p.status !== 'partially_paid' &&
            Boolean(p.payrollEndDate)
        )
        .map((p) => p.payrollEndDate)
    );

    for (const p of paidPayrolls) {
      let rem = round2(p.advanceRecovery);
      const pStart = p.payrollStartDate || '';
      const cutoff = p.payrollEndDate || '';
      const settleDate = p.paymentDate || p.payrollEndDate || getTodayISO();
      const periodRef =
        p.payrollStartDate && p.payrollEndDate
          ? `Payroll ${p.payrollStartDate} to ${p.payrollEndDate}`
          : `Payroll ${p.month}`;

      const allocatePass = (mode: 'strict_unreserved' | 'strict_all' | 'overflow') => {
        for (const adv of sortedAdvances) {
          if (rem <= 0) break;
          if (mode !== 'overflow' && !isAdvanceEligibleForPeriod(adv, pStart, cutoff)) continue;
          if (mode === 'strict_unreserved') {
            const targetEnd = (adv.targetPayrollEndDate || '').trim();
            const isExplicitlyReservedForEarlierUnpaid =
              Boolean(targetEnd) &&
              Boolean(pStart) &&
              targetEnd < pStart &&
              unpaidCycleEndDates.has(targetEnd);
            if (isExplicitlyReservedForEarlierUnpaid) continue;
          }
          const manual = manualById.get(adv.id) ?? 0;
          const already = expectedPayrollById.get(adv.id) ?? 0;
          const avail = Math.max(0, round2(adv.amount - manual - already));
          if (avail <= 0) continue;
          const used = round2(Math.min(rem, avail));
          expectedPayrollById.set(adv.id, round2(already + used));
          const hist = payrollHistoryById.get(adv.id) || [];
          hist.push({
            id: `pay_${p.id}_${adv.id}`,
            date: settleDate,
            amount: used,
            mode: 'payroll_deduction',
            reference: adv.adjustedInPreviousMonth
              ? `${periodRef} (Adjusted in Prev Month)`
              : periodRef,
            recordedBy: p.approvedBy || 'Payroll Auto-Recovery',
          });
          payrollHistoryById.set(adv.id, hist);
          rem = round2(rem - used);
        }
      };

      // Pass 1A: Strict period cutoff, avoiding advances explicitly reserved for an earlier unpaid cycle
      allocatePass('strict_unreserved');
      // Pass 1B: Remaining strict period cutoff advances (if paid payroll still has unallocated deduction)
      if (rem > 0.005) {
        allocatePass('strict_all');
      }
      // Pass 2: Historical overflow (only if paid payroll actually deducted more than cutoff advances)
      if (rem > 0.005) {
        allocatePass('overflow');
      }
    }

    // Only apply reconciliation updates when payroll-backed recovery actually disagrees with stored balances
    // (preserves any untouched legacy manual settlements when employee has zero paid-payroll discrepancy)
    const hasExcessOrMissingRecovery =
      Math.abs(totalCurrentPayrollRecovered - totalPaidPayrollRecovery) > 0.005;

    for (const adv of sortedAdvances) {
      const manual = manualById.get(adv.id) ?? 0;
      const expectedPayroll = expectedPayrollById.get(adv.id) ?? 0;
      const expectedRecovered = Math.min(round2(adv.amount), round2(manual + expectedPayroll));
      const expectedOutstanding = Math.max(0, round2(adv.amount - expectedRecovered));
      const expectedStatus: 'active' | 'settled' = expectedOutstanding <= 0 ? 'settled' : 'active';

      if (
        hasExcessOrMissingRecovery &&
        (Math.abs(adv.recoveredAmount - expectedRecovered) > 0.005 ||
          Math.abs(adv.outstandingBalance - expectedOutstanding) > 0.005 ||
          adv.status !== expectedStatus)
      ) {
        const mergedHistory = [
          ...(manualHistoryById.get(adv.id) || []),
          ...(payrollHistoryById.get(adv.id) || []),
        ].slice(-30);

        changed.push({
          ...adv,
          recoveredAmount: expectedRecovered,
          outstandingBalance: expectedOutstanding,
          status: expectedStatus,
          repaymentHistory: mergedHistory,
          clientUpdatedAt: now,
        });
      }
    }
  }

  return changed;
}

/**
 * Computes individual joining-date cycle schedules and next salary due dates for every active employee.
 */
export function buildEmployeeCycleSchedules(params: {
  employees: Employee[];
  attendance: AttendanceRecord[];
  payrolls: PayrollRecord[];
  settings: BusinessSettings;
  selectedCycleByEmp?: Record<string, number>;
  referenceDateISO?: string;
}): EmployeeCycleSchedule[] {
  const {
    employees,
    attendance,
    payrolls,
    settings,
    selectedCycleByEmp = {},
    referenceDateISO = getTodayISO(),
  } = params;

  return employees
    .filter((e) => e.status === 'active')
    .map((emp) => {
      const cycles = getEmployeePayrollCycles(emp.joiningDate, settings, referenceDateISO, {
        includeUpcoming: 1,
      });
      const currentCycle =
        cycles.find((c) => c.isCurrent) ||
        getCurrentEmployeePayrollCycle(emp.joiningDate, settings, referenceDateISO);

      const chosenCycleNum = selectedCycleByEmp[emp.id] ?? currentCycle.cycleNumber;
      const selectedCycle =
        cycles.find((c) => c.cycleNumber === chosenCycleNum) || currentCycle;

      const empPayrolls = payrolls.filter((p) => p.employeeId === emp.id);
      const findForCycle = (c: EmployeePayrollCycle) =>
        empPayrolls.find(
          (p) =>
            (p.payrollStartDate === c.startDate && p.payrollEndDate === c.endDate) ||
            p.id === `${emp.id}_${c.startDate}_${c.endDate}`
        );

      const selectedPayroll = findForCycle(selectedCycle);
      const currentPayroll = findForCycle(currentCycle);

      const unpaidEndedCycle = cycles.find((c) => {
        if (!c.isEnded) return false;
        const p = findForCycle(c);
        return !p || p.status !== 'paid';
      });

      const nextCycleAfterCurrent = cycles.find(
        (c) => c.cycleNumber === currentCycle.cycleNumber + 1
      );

      let nextSalaryDueDate = currentCycle.dueDate;
      if (unpaidEndedCycle) {
        nextSalaryDueDate = unpaidEndedCycle.dueDate;
      } else if (currentPayroll?.status === 'paid' && nextCycleAfterCurrent) {
        nextSalaryDueDate = nextCycleAfterCurrent.dueDate;
      }

      const attendanceCountInSelected = attendance.filter(
        (a) =>
          a.employeeId === emp.id &&
          a.date >= selectedCycle.startDate &&
          a.date <= selectedCycle.endDate
      ).length;

      let endingSoonOrDue = false;
      let dueLabel = `${currentCycle.daysRemaining}d left in cycle`;
      let dueTone: EmployeeCycleSchedule['dueTone'] = 'slate';

      if (unpaidEndedCycle) {
        endingSoonOrDue = true;
        dueLabel = `Cycle #${unpaidEndedCycle.cycleNumber} ended — Due ${formatShortDate(unpaidEndedCycle.dueDate)}`;
        dueTone = 'red';
      } else if (currentPayroll?.status === 'paid') {
        dueLabel = 'Current cycle paid';
        dueTone = 'emerald';
      } else if (currentCycle.daysRemaining === 0) {
        endingSoonOrDue = true;
        dueLabel = 'Cycle ends today';
        dueTone = 'red';
      } else if (currentCycle.isEndingSoon) {
        endingSoonOrDue = true;
        dueLabel = `Ends in ${currentCycle.daysRemaining}d`;
        dueTone = 'amber';
      } else if (currentCycle.daysRemaining < 0) {
        endingSoonOrDue = true;
        dueLabel = `Ended ${Math.abs(currentCycle.daysRemaining)}d ago`;
        dueTone = 'red';
      }

      return {
        employee: emp,
        cycles,
        currentCycle,
        selectedCycle,
        selectedPayroll,
        currentPayroll,
        attendanceCountInSelected,
        nextSalaryDueDate,
        endingSoonOrDue,
        dueLabel,
        dueTone,
      };
    });
}

/**
 * Computes carry-forward balance from all pay periods strictly before `targetCycleStartDate`.
 * - Positive balance (+): unpaid or partially paid salary still owed to employee from prior month(s).
 * - Negative balance (-): extra paid / overpaid salary (or excess advance deduction) to be adjusted in current month.
 * Includes both generated payroll statements and any ungenerated prior cycles that have recorded attendance.
 */
export function computeEmployeePreviousBalance(params: {
  employee: Employee;
  targetCycleStartDate: string;
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  attendanceRecords: AttendanceRecord[];
  approvedLeaves: LeaveRequest[];
  settings: BusinessSettings;
  referenceDateISO?: string;
}): EmployeePreviousBalance {
  const {
    employee,
    targetCycleStartDate,
    payrolls,
    salaryPayments,
    attendanceRecords,
    approvedLeaves,
    settings,
    referenceDateISO = getTodayISO(),
  } = params;

  const empPayrolls = payrolls.filter((p) => p.employeeId === employee.id);
  const empPayments = salaryPayments.filter((pm) => pm.employeeId === employee.id);
  const empAttendance = attendanceRecords.filter((a) => a.employeeId === employee.id);

  const items: PreviousBalanceItem[] = [];
  const coveredPeriods = new Set<string>();

  // 1. All saved payroll records strictly before targetCycleStartDate
  const priorPayrolls = empPayrolls
    .filter((p) => {
      const end = p.payrollEndDate || `${p.month}-28`;
      return end < targetCycleStartDate;
    })
    .sort((a, b) => (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month));

  for (const p of priorPayrolls) {
    const periodKey = `${p.payrollStartDate}_${p.payrollEndDate}`;
    coveredPeriods.add(periodKey);
    const pSum = getPayrollPaymentSummary(p, empPayments);
    // True signed carry-forward: netSalary - totalPaid
    // Positive => unpaid/partial due; Negative => extra paid / overpaid
    const balance = round2(p.netSalary - pSum.totalPaid);
    if (Math.abs(balance) >= 0.5) {
      items.push({
        startDate: p.payrollStartDate,
        endDate: p.payrollEndDate,
        periodLabel: getPayrollPeriodLabel(p),
        netSalary: p.netSalary,
        paid: pSum.totalPaid,
        balance,
        isGenerated: true,
        payrollId: p.id,
      });
    }
  }

  // 2. Ungenerated prior cycles that actually have recorded attendance (so unpaid prior attendance isn't invisible)
  const selectableCycles = getSelectableEmployeePayrollCycles(
    employee.joiningDate,
    settings,
    referenceDateISO,
    12
  );
  for (const cycle of selectableCycles) {
    if (cycle.endDate >= targetCycleStartDate) continue;
    const periodKey = `${cycle.startDate}_${cycle.endDate}`;
    if (coveredPeriods.has(periodKey)) continue;

    // Skip if any saved payroll overlaps this period
    const overlapsExisting = priorPayrolls.some(
      (p) =>
        p.payrollStartDate &&
        p.payrollEndDate &&
        cycle.startDate <= p.payrollEndDate &&
        p.payrollStartDate <= cycle.endDate
    );
    if (overlapsExisting) continue;

    const hasAttendanceInCycle = empAttendance.some(
      (a) => a.date >= cycle.startDate && a.date <= cycle.endDate
    );
    if (!hasAttendanceInCycle) continue;

    const live = calculatePayrollWithBreakdown({
      employee,
      payrollStartDate: cycle.startDate,
      payrollEndDate: cycle.endDate,
      cycleNumber: cycle.cycleNumber,
      attendanceRecords: empAttendance,
      approvedLeaves,
      activeAdvances: [], // Avoid double-deducting active advances across ungenerated prior cycles
      autoRecoverAdvances: false,
      settings,
      referenceDateISO,
      adminEmails: [],
    });

    const balance = round2(live.record.netSalary);
    if (Math.abs(balance) >= 0.5) {
      items.push({
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        periodLabel: cycle.shortLabel,
        netSalary: live.record.netSalary,
        paid: 0,
        balance,
        isGenerated: false,
      });
    }
  }

  items.sort((a, b) => b.startDate.localeCompare(a.startDate));

  const totalBalance = round2(items.reduce((sum, it) => sum + it.balance, 0));
  const unpaidDueTotal = round2(
    items.filter((it) => it.balance > 0).reduce((sum, it) => sum + it.balance, 0)
  );
  const extraPaidTotal = round2(
    items.filter((it) => it.balance < 0).reduce((sum, it) => sum + Math.abs(it.balance), 0)
  );

  return {
    totalBalance,
    unpaidDueTotal,
    extraPaidTotal,
    items,
  };
}

/**
 * Audits all unpaid payroll statements per employee in chronological order and removes any
 * mathematically impossible double-counted advance deductions (where a later unpaid statement
 * re-deducted an unsettled advance already claimed by an earlier unpaid statement).
 * Never alters statements that already have recorded salary payments.
 */
export function reconcileDuplicateAdvanceDeductions(params: {
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
}): PayrollRecord[] {
  const { payrolls, salaryPayments, advances } = params;
  const changed: PayrollRecord[] = [];

  const byEmployee = new Map<string, PayrollRecord[]>();
  for (const p of payrolls) {
    if (p.status === 'paid' || p.status === 'partially_paid') continue;
    const list = byEmployee.get(p.employeeId) || [];
    list.push(p);
    byEmployee.set(p.employeeId, list);
  }

  for (const [employeeId, empUnpaid] of byEmployee.entries()) {
    const withAdvance = empUnpaid.filter((p) => p.advanceRecovery > 0);
    if (withAdvance.length < 2) continue;

    const empActive = advances
      .filter(
        (a) =>
          a.employeeId === employeeId &&
          a.status === 'active' &&
          a.outstandingBalance > 0
      )
      .sort((a, b) => (a.advanceDate || '').localeCompare(b.advanceDate || ''));

    const remainingById = new Map<string, number>();
    for (const adv of empActive) {
      remainingById.set(adv.id, round2(adv.outstandingBalance));
    }

    const empPayments = salaryPayments.filter((pm) => pm.employeeId === employeeId);
    const sorted = [...empUnpaid].sort((a, b) =>
      (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
    );

    let earlierClaimedTotal = 0;

    for (const p of sorted) {
      if (!(p.advanceRecovery > 0)) continue;
      const pStart = p.payrollStartDate || `${p.month}-01`;
      const pEnd = p.payrollEndDate || `${p.month}-31`;

      let maxValidRecovery = 0;
      for (const adv of empActive) {
        if (!isAdvanceEligibleForPeriod(adv, pStart, pEnd)) continue;
        maxValidRecovery = round2(maxValidRecovery + (remainingById.get(adv.id) ?? 0));
      }

      const pSum = getPayrollPaymentSummary(p, empPayments);
      let effectiveRecovery = round2(p.advanceRecovery);

      if (
        earlierClaimedTotal > 0 &&
        effectiveRecovery > maxValidRecovery + 0.005 &&
        pSum.totalPaid === 0
      ) {
        effectiveRecovery = maxValidRecovery;
        const fixed = applyPayrollManualAdjustments(p, {
          allowances: p.allowances,
          bonus: p.bonus,
          advanceRecovery: effectiveRecovery,
          otherDeductions: p.otherDeductions,
        });
        changed.push(fixed);
      }

      // Allocate effectiveRecovery FIFO from remaining active advances
      let toConsume = effectiveRecovery;
      for (const adv of empActive) {
        if (toConsume <= 0) break;
        if (!isAdvanceEligibleForPeriod(adv, pStart, pEnd)) continue;
        const rem = remainingById.get(adv.id) ?? 0;
        if (rem <= 0) continue;
        const used = round2(Math.min(toConsume, rem));
        remainingById.set(adv.id, Math.max(0, round2(rem - used)));
        toConsume = round2(toConsume - used);
      }

      earlierClaimedTotal = round2(earlierClaimedTotal + effectiveRecovery);
    }
  }

  return changed;
}

export function calculateEmployeePayroll(input: PayrollCalculationInput): PayrollRecord {
  return calculatePayrollWithBreakdown(input).record;
}

export const payrollService = {
  getCycleByNumber: getEmployeePayrollCycleByNumber,
  getCyclesForEmployee: getEmployeePayrollCycles,
  getCurrentCycleForEmployee: getCurrentEmployeePayrollCycle,
  hasOverlappingPayrollPeriod,
  isAdvanceAssignedToPeriod,
  isAdvanceEligibleForPeriod,
  findLockedPayrollForCycle,
  getAdvancePreviousCycleOption,
  computeAdvanceLedgerSummary,
  getUnallocatedAdvancesForPeriod,
  computeAdvanceRecoveryPlan,
  calculatePayrollWithBreakdown,
  calculateEmployeePayroll,
  generateEmployeePayrollStatement,
  recalculatePayrollStatement,
  applyPayrollManualAdjustments,
  buildAdvanceSettlementUpdates,
  reconcileAdvancesAgainstPaidPayrolls,
  reconcileDuplicateAdvanceDeductions,
  buildEmployeeCycleSchedules,
  computeEmployeePreviousBalance,
};
