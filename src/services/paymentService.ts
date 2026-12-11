import type {
  Employee,
  PaymentMethod,
  PayrollRecord,
  PayrollStatus,
  SalaryPayment,
  UserRole,
} from '../types/models';
import { formatShortDate, getPayrollPeriodLabel } from '../utils/calculations';

export type ActivePaymentMethod = Exclude<PaymentMethod, ''>;

export interface PayrollPaymentSummary {
  approvedAmount: number;
  priorCreditApplied: number;
  effectiveTargetAmount: number;
  totalPaid: number;
  remainingBalance: number;
  extraPaidAmount: number;
  activePayments: SalaryPayment[];
  reversedPayments: SalaryPayment[];
  allPayments: SalaryPayment[];
  isFullyPaid: boolean;
  isPartiallyPaid: boolean;
  effectiveStatus: PayrollStatus;
  lastPaymentDate: string;
  lastPaymentMethod: PaymentMethod;
  lastTransactionRef: string;
}

export interface RecordPaymentInput {
  payroll: PayrollRecord;
  employee?: Employee;
  existingPayments: SalaryPayment[];
  /** Signed prior-period carry-forward balance (negative = extra paid credit from earlier cycles) */
  previousMonthBalance?: number;
  amountPaid: number;
  paymentDate: string;
  paymentMethod: ActivePaymentMethod;
  transactionRef: string;
  remarks: string;
  idempotencyKey: string;
  actor: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
  };
  adminEmails: string[];
  nowMs?: number;
}

export type RecordPaymentOutcome =
  | {
      ok: true;
      payment: SalaryPayment;
      updatedPayroll: PayrollRecord;
      shouldSettleAdvances: boolean;
    }
  | {
      ok: false;
      code:
        | 'UNAUTHORIZED'
        | 'NOT_APPROVED'
        | 'ALREADY_PAID'
        | 'INVALID_AMOUNT'
        | 'OVERPAYMENT'
        | 'DUPLICATE_PAYMENT'
        | 'INVALID_METHOD'
        | 'INVALID_DATE';
      message: string;
    };

export interface ReversePaymentInput {
  payment: SalaryPayment;
  payroll: PayrollRecord;
  existingPayments: SalaryPayment[];
  previousMonthBalance?: number;
  reason: string;
  actor: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
  };
  nowMs?: number;
}

export type ReversePaymentOutcome =
  | {
      ok: true;
      reversedPayment: SalaryPayment;
      updatedPayroll: PayrollRecord;
    }
  | {
      ok: false;
      code: 'UNAUTHORIZED' | 'ALREADY_REVERSED' | 'REASON_REQUIRED';
      message: string;
    };

const VALID_METHODS: ActivePaymentMethod[] = [
  'cash',
  'bank_transfer',
  'upi',
  'cheque',
  'other',
];

const PAYMENT_AUTHORIZED_ROLES: UserRole[] = ['SUPER_ADMIN', 'ACCOUNTS_ADMIN'];

function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function canRecordSalaryPayment(role: UserRole): boolean {
  return PAYMENT_AUTHORIZED_ROLES.includes(role);
}

export function isPayrollEditableStatus(status: PayrollStatus): boolean {
  return status === 'draft' || status === 'under_review';
}

export function isPayrollApprovedForPayment(status: PayrollStatus): boolean {
  return status === 'approved' || status === 'payment_pending' || status === 'partially_paid';
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'upi':
      return 'UPI';
    case 'cheque':
      return 'Cheque';
    case 'other':
      return 'Other';
    default:
      return '—';
  }
}

export function getPayrollStatusLabel(status: PayrollStatus): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'under_review':
      return 'Under Review';
    case 'approved':
      return 'Approved';
    case 'payment_pending':
      return 'Payment Pending';
    case 'partially_paid':
      return 'Partially Paid';
    case 'paid':
      return 'Paid';
    default:
      return status;
  }
}

/**
 * Computes authoritative payment summary for a single PayrollRecord from the separate SalaryPayment ledger.
 * Gracefully supports legacy payrolls that were marked `paid` before the separate ledger existed.
 */
export function getPayrollPaymentSummary(
  payroll: PayrollRecord,
  allPayments: SalaryPayment[],
  previousMonthBalance = 0
): PayrollPaymentSummary {
  const matching = allPayments
    .filter((p) => p.payrollId === payroll.id)
    .sort((a, b) => (a.clientUpdatedAt || 0) - (b.clientUpdatedAt || 0));

  const activePayments = matching.filter((p) => p.status !== 'reversed');
  const reversedPayments = matching.filter((p) => p.status === 'reversed');

  const approvedAmount = Math.max(0, round2(payroll.netSalary));
  const priorCreditApplied =
    previousMonthBalance < -0.005 ? round2(Math.abs(previousMonthBalance)) : 0;
  const effectiveTargetAmount = Math.max(0, round2(payroll.netSalary + previousMonthBalance));
  const isCarriedForwardSettled = payroll.transactionRef === 'CARRIED_FWD_SETTLED';
  let totalPaid = round2(activePayments.reduce((sum, p) => sum + (p.amountPaid || 0), 0));

  // Legacy compatibility: if payroll was marked paid before SalaryPayment ledger existed
  // (skip for CARRIED_FWD_SETTLED cycles whose balance was settled in a later month's payout)
  if (
    activePayments.length === 0 &&
    payroll.status === 'paid' &&
    !isCarriedForwardSettled &&
    effectiveTargetAmount > 0
  ) {
    totalPaid = effectiveTargetAmount;
  }

  const remainingBalance = isCarriedForwardSettled
    ? 0
    : Math.max(0, round2(effectiveTargetAmount - totalPaid));
  const signedTarget = round2(payroll.netSalary + previousMonthBalance);
  const extraPaidAmount = isCarriedForwardSettled
    ? 0
    : Math.max(0, round2(totalPaid - signedTarget));
  const isFullyPaid =
    payroll.status === 'paid' ||
    (effectiveTargetAmount > 0 && totalPaid >= effectiveTargetAmount - 0.005) ||
    (effectiveTargetAmount === 0 &&
      (totalPaid > 0 || (priorCreditApplied > 0 && payroll.status === 'partially_paid')));
  const isPartiallyPaid = !isFullyPaid && totalPaid > 0 && remainingBalance > 0.005;

  let effectiveStatus: PayrollStatus = payroll.status;
  if (isFullyPaid) {
    effectiveStatus = 'paid';
  } else if (isPartiallyPaid) {
    effectiveStatus = 'partially_paid';
  }

  const lastActive = activePayments[activePayments.length - 1];

  return {
    approvedAmount,
    priorCreditApplied,
    effectiveTargetAmount,
    totalPaid,
    remainingBalance,
    extraPaidAmount,
    activePayments,
    reversedPayments,
    allPayments: matching,
    isFullyPaid,
    isPartiallyPaid,
    effectiveStatus,
    lastPaymentDate: lastActive?.paymentDate || payroll.paymentDate || '',
    lastPaymentMethod: lastActive?.paymentMethod || payroll.paymentMethod || '',
    lastTransactionRef: lastActive?.transactionRef || payroll.transactionRef || '',
  };
}

/**
 * Validates business & accounting rules and constructs a new immutable SalaryPayment record
 * plus the status-only PayrollRecord update (NEVER mutating approved salary calculation amounts).
 */
export function validateAndBuildSalaryPayment(
  input: RecordPaymentInput
): RecordPaymentOutcome {
  const {
    payroll,
    employee,
    existingPayments,
    previousMonthBalance = 0,
    amountPaid,
    paymentDate,
    paymentMethod,
    transactionRef,
    remarks,
    idempotencyKey,
    actor,
    adminEmails,
    nowMs = Date.now(),
  } = input;

  if (!canRecordSalaryPayment(actor.role)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      message: 'Only Super Admin or Accounts Admin can record salary payments.',
    };
  }

  if (!isPayrollApprovedForPayment(payroll.status)) {
    if (payroll.status === 'paid') {
      return {
        ok: false,
        code: 'ALREADY_PAID',
        message: `Payroll for ${payroll.employeeName} (${getPayrollPeriodLabel(payroll)}) is already fully paid.`,
      };
    }
    return {
      ok: false,
      code: 'NOT_APPROVED',
      message: 'Salary must be approved before recording a payment.',
    };
  }

  if (!VALID_METHODS.includes(paymentMethod)) {
    return {
      ok: false,
      code: 'INVALID_METHOD',
      message: 'Select a valid payment method (Cash, Bank Transfer, UPI, Cheque, or Other).',
    };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
    return {
      ok: false,
      code: 'INVALID_DATE',
      message: 'Enter a valid payment date (YYYY-MM-DD).',
    };
  }

  const summary = getPayrollPaymentSummary(payroll, existingPayments, previousMonthBalance);
  const targetAmount = summary.effectiveTargetAmount;
  if (summary.isFullyPaid && targetAmount > 0 && payroll.status === 'paid') {
    return {
      ok: false,
      code: 'ALREADY_PAID',
      message: `Full payable salary of ₹${targetAmount.toLocaleString('en-IN')} has already been paid.`,
    };
  }

  const cleanAmount = round2(amountPaid);
  if (summary.remainingBalance > 0.005) {
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return {
        ok: false,
        code: 'INVALID_AMOUNT',
        message: 'Payment amount must be greater than ₹0.',
      };
    }
  } else if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      message: 'Payment amount cannot be negative.',
    };
  }

  const cleanRef = transactionRef.trim().slice(0, 100);
  const cleanKey = idempotencyKey.trim().slice(0, 128);

  // Duplicate payment protection #1: exact idempotency key match
  if (cleanKey && existingPayments.some((p) => p.idempotencyKey === cleanKey)) {
    return {
      ok: false,
      code: 'DUPLICATE_PAYMENT',
      message: 'Duplicate payment prevented: this payment request has already been recorded.',
    };
  }

  // Duplicate payment protection #2: identical transaction reference on the same payroll (non-reversed)
  if (
    cleanRef &&
    summary.activePayments.some(
      (p) => p.transactionRef.trim().toLowerCase() === cleanRef.toLowerCase()
    )
  ) {
    return {
      ok: false,
      code: 'DUPLICATE_PAYMENT',
      message: `Duplicate transaction reference "${cleanRef}" already recorded for this salary period.`,
    };
  }

  const seq = summary.allPayments.length + 1;
  const cumulativePaidAfter = round2(summary.totalPaid + cleanAmount);
  const remainingBalanceAfter = Math.max(0, round2(targetAmount - cumulativePaidAfter));
  const becomesFullyPaid =
    targetAmount <= 0 ? true : remainingBalanceAfter <= 0.005;

  const dateCompact = paymentDate.replace(/-/g, '');
  const uniqueSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const safePayrollSlug = payroll.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  const paymentId = `PAY_${safePayrollSlug}_${seq}_${nowMs.toString(36)}`.slice(0, 128);
  const receiptNumber = `RCP-${dateCompact}-${String(seq).padStart(2, '0')}-${uniqueSuffix}`.slice(
    0,
    40
  );

  const payment: SalaryPayment = {
    id: paymentId,
    receiptNumber,
    payrollId: payroll.id,
    employeeId: payroll.employeeId,
    employeeCode: (employee?.employeeCode || payroll.employeeId).slice(0, 32),
    employeeName: payroll.employeeName.slice(0, 120),
    employeeUid: (payroll.employeeUid || employee?.employeeUid || '').slice(0, 128),
    payrollStartDate: payroll.payrollStartDate,
    payrollEndDate: payroll.payrollEndDate,
    month: payroll.month,
    approvedNetSalary: payroll.netSalary,
    amountPaid: cleanAmount,
    cumulativePaidAfter,
    remainingBalanceAfter: becomesFullyPaid ? 0 : remainingBalanceAfter,
    paymentDate,
    paymentMethod,
    transactionRef: cleanRef,
    remarks: remarks.trim().slice(0, 300),
    status: becomesFullyPaid ? 'completed' : 'partial',
    recordedByUid: actor.uid,
    recordedByEmail: actor.email,
    recordedByName: actor.displayName.slice(0, 120),
    reversedAtIso: '',
    reversedByName: '',
    reversalReason: '',
    idempotencyKey: cleanKey || paymentId,
    adminEmails: adminEmails.slice(0, 10),
    clientUpdatedAt: nowMs,
  };

  // IMPORTANT ACCOUNTING RULE: Never modify approved salary calculation fields!
  // Only update payment tracking status & latest payment summary metadata.
  const updatedPayroll: PayrollRecord = {
    ...payroll,
    status: becomesFullyPaid ? 'paid' : 'partially_paid',
    paymentDate,
    paymentMethod,
    transactionRef: cleanRef,
    clientUpdatedAt: nowMs,
  };

  // Settle recovered salary advances in FIFO order once disbursement begins (first partial or full payout).
  // Subsequent installments on a partially_paid payroll will NOT re-settle advances.
  const shouldSettleAdvances =
    payroll.advanceRecovery > 0 &&
    payroll.status !== 'paid' &&
    payroll.status !== 'partially_paid';

  return {
    ok: true,
    payment,
    updatedPayroll,
    shouldSettleAdvances,
  };
}

/**
 * Reverses a payment transaction WITHOUT deleting it.
 * Marks the original SalaryPayment as `reversed`, records audit metadata, and recalculates the parent payroll's payment status.
 */
export function buildPaymentReversal(input: ReversePaymentInput): ReversePaymentOutcome {
  const {
    payment,
    payroll,
    existingPayments,
    previousMonthBalance = 0,
    reason,
    actor,
    nowMs = Date.now(),
  } = input;

  if (!canRecordSalaryPayment(actor.role)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      message: 'Only authorized administrators (Super Admin / Accounts Admin) can reverse payments.',
    };
  }

  if (payment.status === 'reversed') {
    return {
      ok: false,
      code: 'ALREADY_REVERSED',
      message: 'This payment transaction has already been reversed.',
    };
  }

  const cleanReason = reason.trim().slice(0, 300);
  if (cleanReason.length < 3) {
    return {
      ok: false,
      code: 'REASON_REQUIRED',
      message: 'Please provide a clear reason for reversing this payment.',
    };
  }

  const reversedPayment: SalaryPayment = {
    ...payment,
    status: 'reversed',
    reversedAtIso: new Date(nowMs).toISOString(),
    reversedByName: actor.displayName.slice(0, 120),
    reversalReason: cleanReason,
    clientUpdatedAt: nowMs,
  };

  const remainingActive = existingPayments
    .map((p) => (p.id === payment.id ? reversedPayment : p))
    .filter((p) => p.payrollId === payroll.id && p.status !== 'reversed')
    .sort((a, b) => (a.clientUpdatedAt || 0) - (b.clientUpdatedAt || 0));

  const newTotalPaid = round2(remainingActive.reduce((s, p) => s + p.amountPaid, 0));
  const effectiveTarget = Math.max(0, round2(payroll.netSalary + previousMonthBalance));
  const lastRemaining = remainingActive[remainingActive.length - 1];

  const nextStatus: PayrollStatus =
    effectiveTarget > 0 && newTotalPaid >= effectiveTarget - 0.005
      ? 'paid'
      : newTotalPaid > 0
      ? 'partially_paid'
      : 'payment_pending';

  const updatedPayroll: PayrollRecord = {
    ...payroll,
    status: nextStatus,
    paymentDate: lastRemaining?.paymentDate || '',
    paymentMethod: lastRemaining?.paymentMethod || '',
    transactionRef: lastRemaining?.transactionRef || '',
    clientUpdatedAt: nowMs,
  };

  return {
    ok: true,
    reversedPayment,
    updatedPayroll,
  };
}

export function buildPaymentWhatsAppText(params: {
  payment: SalaryPayment;
  businessName: string;
}): string {
  const { payment, businessName } = params;
  const period = `${formatShortDate(payment.payrollStartDate)} – ${formatShortDate(payment.payrollEndDate)}`;
  const statusText =
    payment.status === 'reversed'
      ? 'REVERSED'
      : payment.remainingBalanceAfter > 0
      ? `PARTIALLY PAID (Balance: ₹${payment.remainingBalanceAfter.toLocaleString('en-IN')})`
      : 'PAID IN FULL';

  const lines = [
    `*${businessName} — Salary Payment Receipt*`,
    `Receipt No: ${payment.receiptNumber}`,
    `Employee: ${payment.employeeName} (${payment.employeeCode})`,
    `Salary Period: ${period}`,
    `Approved Net Salary: ₹${payment.approvedNetSalary.toLocaleString('en-IN')}`,
    `Amount Paid: ₹${payment.amountPaid.toLocaleString('en-IN')}`,
    `Payment Date: ${formatShortDate(payment.paymentDate)}`,
    `Payment Method: ${getPaymentMethodLabel(payment.paymentMethod)}`,
  ];
  if (payment.transactionRef) {
    lines.push(`Reference / UTR: ${payment.transactionRef}`);
  }
  lines.push(`Status: ${statusText}`);
  if (payment.remarks) {
    lines.push(`Remarks: ${payment.remarks}`);
  }
  return lines.join('\n');
}

export function computePayrollDashboardTotals(params: {
  payrolls: PayrollRecord[];
  payments: SalaryPayment[];
  currentCyclePreviewAmounts: Array<{
    payroll: PayrollRecord | null;
    previewNetSalary: number;
    effectivePayable?: number;
  }>;
}): {
  totalPayroll: number;
  pendingSalary: number;
  approvedSalary: number;
  salaryPaid: number;
  extraGivenTotal: number;
  draftCount: number;
  approvedCount: number;
  partiallyPaidCount: number;
  paidCount: number;
} {
  const { payrolls, payments, currentCyclePreviewAmounts } = params;

  const totalPayroll = round2(
    currentCyclePreviewAmounts.reduce(
      (sum, row) =>
        sum +
        (row.effectivePayable !== undefined
          ? row.effectivePayable
          : row.payroll
            ? row.payroll.netSalary
            : row.previewNetSalary),
      0
    )
  );

  // Evaluate each employee's payrolls chronologically so prior-month extra-paid credits
  // (e.g. Oct net -₹999) automatically offset Nov payable (₹11,100 -> ₹10,101) across KPIs and counts.
  const payrollsByEmp = new Map<string, PayrollRecord[]>();
  for (const p of payrolls) {
    const list = payrollsByEmp.get(p.employeeId) || [];
    list.push(p);
    payrollsByEmp.set(p.employeeId, list);
  }

  let salaryPaid = 0;
  let approvedSalary = 0;
  let pendingSalary = 0;
  let draftCount = 0;
  let approvedCount = 0;
  let partiallyPaidCount = 0;
  let paidCount = 0;

  for (const empList of payrollsByEmp.values()) {
    const sorted = [...empList].sort((a, b) =>
      (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
    );

    // Pre-pass: find the latest cycle where the employee's cumulative balance was settled (paid & <= 0)
    // so earlier cycles absorbed into that payout (e.g. Oct -₹999 absorbed into Paid Nov) are treated as settled.
    let runningPrior = 0;
    const perCycle = sorted.map((p) => {
      const summary = getPayrollPaymentSummary(p, payments, runningPrior);
      const signedRemaining = round2(p.netSalary - summary.totalPaid);
      const cumulativeAfter = round2(runningPrior + signedRemaining);
      runningPrior = cumulativeAfter;
      return { p, summary, signedRemaining, cumulativeAfter };
    });

    let settledThroughIndex = -1;
    for (let i = 0; i < perCycle.length; i++) {
      if (perCycle[i].summary.effectiveStatus === 'paid' && perCycle[i].cumulativeAfter <= 0.005) {
        settledThroughIndex = i;
      }
    }

    let empHasApprovedOpen = false;
    let empHasAnyOpen = false;
    let empApprovedPlusPaidResidual = 0;
    let empAllSignedRemaining = 0;

    for (let i = 0; i < perCycle.length; i++) {
      const { summary, signedRemaining } = perCycle[i];
      const effective: PayrollStatus =
        i <= settledThroughIndex ? 'paid' : summary.effectiveStatus;

      empAllSignedRemaining = round2(empAllSignedRemaining + signedRemaining);

      if (effective === 'draft' || effective === 'under_review') {
        draftCount++;
        empHasAnyOpen = true;
      } else if (effective === 'approved' || effective === 'payment_pending') {
        approvedCount++;
        empHasApprovedOpen = true;
        empHasAnyOpen = true;
        empApprovedPlusPaidResidual = round2(empApprovedPlusPaidResidual + signedRemaining);
      } else if (effective === 'partially_paid') {
        partiallyPaidCount++;
        empHasApprovedOpen = true;
        empHasAnyOpen = true;
        empApprovedPlusPaidResidual = round2(empApprovedPlusPaidResidual + signedRemaining);
        salaryPaid += summary.totalPaid;
      } else if (effective === 'paid') {
        paidCount++;
        salaryPaid += summary.totalPaid;
        empApprovedPlusPaidResidual = round2(empApprovedPlusPaidResidual + signedRemaining);
      }
    }

    if (empHasApprovedOpen) {
      approvedSalary += Math.max(0, empApprovedPlusPaidResidual);
    }
    if (empHasAnyOpen) {
      pendingSalary += Math.max(0, empAllSignedRemaining);
    }
  }

  const extraGivenTotal = round2(
    payrolls
      .filter((p) => p.netSalary < 0)
      .reduce((sum, p) => sum + Math.abs(p.netSalary), 0)
  );

  return {
    totalPayroll,
    pendingSalary: round2(pendingSalary),
    approvedSalary: round2(approvedSalary),
    salaryPaid: round2(salaryPaid),
    extraGivenTotal,
    draftCount,
    approvedCount,
    partiallyPaidCount,
    paidCount,
  };
}
