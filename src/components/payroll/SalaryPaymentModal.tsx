import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  MoreHorizontal,
  Receipt,
  Share2,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Employee, PayrollRecord, SalaryPayment } from '../../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatShortDate,
  getTodayISO,
} from '../../utils/calculations';
import {
  getPaymentMethodLabel,
  getPayrollPaymentSummary,
  type ActivePaymentMethod,
} from '../../services/paymentService';
import {
  generatePaymentReceiptPDF,
  sharePaymentReceiptViaWhatsApp,
} from '../../utils/exports';
import { UpiPayPanel } from './UpiPayPanel';

interface SalaryPaymentModalProps {
  payroll: PayrollRecord;
  employee: Employee | undefined;
  previousMonthBalance?: number;
  suggestedPayableAmount?: number;
  onClose: () => void;
  onPaymentRecorded?: (payment: SalaryPayment, updatedPayroll: PayrollRecord) => void;
}

const METHOD_OPTIONS: Array<{
  id: ActivePaymentMethod;
  label: string;
  sublabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'upi', label: 'UPI (Direct Pay)', sublabel: 'GPay / PhonePe / Paytm', icon: Smartphone },
  { id: 'bank_transfer', label: 'Bank Transfer', sublabel: 'NEFT / IMPS / RTGS', icon: Building2 },
  { id: 'cash', label: 'Cash', sublabel: 'Hand / Petty cash', icon: Banknote },
  { id: 'cheque', label: 'Cheque', sublabel: 'Bank cheque', icon: CreditCard },
  { id: 'other', label: 'Other', sublabel: 'Other mode', icon: MoreHorizontal },
];

export const SalaryPaymentModal: React.FC<SalaryPaymentModalProps> = ({
  payroll,
  employee,
  previousMonthBalance = 0,
  suggestedPayableAmount,
  onClose,
  onPaymentRecorded,
}) => {
  const { salaryPayments, settings, recordSalaryPayment, notify } = useApp();

  const summary = useMemo(
    () => getPayrollPaymentSummary(payroll, salaryPayments),
    [payroll, salaryPayments]
  );

  const hasPreviousCarry = Math.abs(previousMonthBalance) >= 0.5;
  const effectiveDue =
    suggestedPayableAmount !== undefined
      ? Math.max(0, Math.round(suggestedPayableAmount * 100) / 100)
      : summary.remainingBalance;

  // Unique idempotency key per modal session so double-clicks or offline retries never duplicate
  const [idempotencyKey] = useState(
    () => `IDEM_${payroll.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );

  const [step, setStep] = useState<'form' | 'confirm' | 'receipt'>('form');
  const [amountInput, setAmountInput] = useState<string>(() =>
    String(
      suggestedPayableAmount !== undefined
        ? Math.max(0, Math.round(suggestedPayableAmount * 100) / 100)
        : summary.remainingBalance > 0
          ? summary.remainingBalance
          : Math.max(0, payroll.netSalary)
    )
  );
  const [paymentDate, setPaymentDate] = useState<string>(() => getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<ActivePaymentMethod>('upi');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [recordedPayment, setRecordedPayment] = useState<SalaryPayment | null>(null);
  const [updatedPayrollSnap, setUpdatedPayrollSnap] = useState<PayrollRecord | null>(null);

  const parsedAmount = Math.round((Number(amountInput) || 0) * 100) / 100;
  const remainingAfterThis = Math.max(
    0,
    Math.round((effectiveDue - parsedAmount) * 100) / 100
  );
  const extraPaidThisTime = Math.max(
    0,
    Math.round((parsedAmount - effectiveDue) * 100) / 100
  );
  const isPartialInstallment =
    effectiveDue > 0 && parsedAmount > 0 && remainingAfterThis > 0.005;
  const isExtraOverpayment = extraPaidThisTime > 0.005;

  const handleProceedToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) {
      setFormError('Please select a valid payment date.');
      return;
    }

    if (effectiveDue > 0) {
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setFormError('Payment amount must be greater than ₹0.');
        return;
      }
    } else if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setFormError('Payment amount cannot be negative.');
      return;
    }

    setStep('confirm');
  };

  const handleConfirmPayment = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFormError('');
    try {
      const outcome = await recordSalaryPayment({
        payroll,
        amountPaid: parsedAmount,
        paymentDate,
        paymentMethod,
        transactionRef,
        remarks,
        idempotencyKey,
      });

      if (!outcome.ok) {
        setFormError(outcome.message);
        setStep('form');
        return;
      }

      setRecordedPayment(outcome.payment);
      setUpdatedPayrollSnap(outcome.updatedPayroll);
      setStep('receipt');
      onPaymentRecorded?.(outcome.payment, outcome.updatedPayroll);
    } finally {
      setSubmitting(false);
    }
  };

  const handleShareWhatsApp = async () => {
    if (!recordedPayment) return;
    const mode = await sharePaymentReceiptViaWhatsApp({
      payment: recordedPayment,
      employee,
      settings,
    });
    if (mode === 'copied') {
      notify('Payment receipt copied to clipboard for WhatsApp sharing.', 'info');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-slate-950/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 overflow-y-auto"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              {step === 'receipt' ? (
                <Receipt className="w-5 h-5" />
              ) : (
                <Wallet className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base leading-tight truncate">
                {step === 'form'
                  ? 'Mark Salary as Paid'
                  : step === 'confirm'
                  ? 'Confirm Salary Payment'
                  : 'Payment Recorded'}
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                {payroll.employeeName} · {employee?.employeeCode || payroll.employeeId}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
            aria-label="Close payment dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ============================================================ */}
        {/* STEP 1: PAYMENT DETAILS FORM                                 */}
        {/* ============================================================ */}
        {step === 'form' && (
          <form onSubmit={handleProceedToConfirm} className="p-5 overflow-y-auto space-y-4 text-xs">
            {/* Employee & Period Read-Only Summary */}
            <div className="rounded-2xl bg-[#F4F8FF] dark:bg-slate-800/80 border border-blue-100 dark:border-slate-700 p-3.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Employee Name
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
                    {payroll.employeeName}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Employee ID
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white text-sm">
                    {employee?.employeeCode || payroll.employeeId}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Payroll Start Date
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {formatDateDDMMYYYY(payroll.payrollStartDate)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Payroll End Date
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {formatDateDDMMYYYY(payroll.payrollEndDate)}
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-blue-200/70 dark:border-slate-700 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-white dark:bg-slate-900 p-2">
                  <div className="text-[10px] font-semibold text-slate-500">Approved Net</div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white">
                    {formatINR(payroll.netSalary)}
                  </div>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 p-2">
                  <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Already Paid
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                    {formatINR(summary.totalPaid)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#E6F3FF] dark:bg-blue-950/60 p-2">
                  <div className="text-[10px] font-bold text-[#0052CC] dark:text-sky-300">
                    {hasPreviousCarry ? 'Total Payable' : 'Remaining Due'}
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-[#0052CC] dark:text-white">
                    {formatINR(effectiveDue)}
                  </div>
                </div>
              </div>
              {hasPreviousCarry && (
                <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>Includes previous month balance</span>
                  <span className="font-mono font-extrabold">
                    {previousMonthBalance > 0
                      ? `+${formatINR(previousMonthBalance)}`
                      : `−${formatINR(Math.abs(previousMonthBalance))}`}
                  </span>
                </div>
              )}
            </div>

            {formError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3 flex items-start gap-2 text-rose-700 dark:text-rose-300 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Payment Amount (Auto-populated with Approved Remaining Salary, supports Partial Payment) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700 dark:text-slate-200">
                  Payment Amount (₹) *
                </label>
                {effectiveDue > 0 && parsedAmount !== effectiveDue && (
                  <button
                    type="button"
                    onClick={() => setAmountInput(String(effectiveDue))}
                    className="text-[11px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                  >
                    Fill Full ({formatINR(effectiveDue)})
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-base">
                  ₹
                </span>
                <input
                  type="number"
                  required
                  min={effectiveDue > 0 ? 0.01 : 0}
                  step="any"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full pl-8 pr-4 py-2.5 text-base font-display font-extrabold tabular-nums border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-[#0062E6] outline-none"
                />
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                {isPartialInstallment ? (
                  <span className="font-bold text-amber-700 dark:text-amber-300">
                    Partial Payment — Remaining {formatINR(remainingAfterThis)} carries to next month
                  </span>
                ) : isExtraOverpayment ? (
                  <span className="font-bold text-rose-700 dark:text-rose-300">
                    Extra Paid ({formatINR(extraPaidThisTime)}) — carries forward as −{formatINR(extraPaidThisTime)} credit in next month
                  </span>
                ) : (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    Full Payment — Payroll will be marked PAID
                  </span>
                )}
              </div>
            </div>

            {/* Payment Date */}
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Payment Date *
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-[#0062E6] outline-none"
                />
              </div>
            </div>

            {/* Payment Method Selector */}
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Payment Method *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {METHOD_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`p-2.5 rounded-2xl border text-left transition-all flex items-center gap-2 ${
                        active
                          ? 'bg-[#EEF5FF] dark:bg-blue-950/70 border-[#0062E6] text-[#0052CC] dark:text-sky-200 shadow-2xs'
                          : 'bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div
                        className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-[#0062E6] text-white'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs leading-tight truncate">{opt.label}</div>
                        <div className="text-[10px] text-slate-400 truncate">{opt.sublabel}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Direct UPI Pay Button + Scannable QR Code when UPI is selected */}
            {paymentMethod === 'upi' && (
              <UpiPayPanel
                employee={employee}
                payeeName={payroll.employeeName}
                amount={parsedAmount}
                note={`Salary ${formatShortDate(payroll.payrollStartDate)} to ${formatShortDate(payroll.payrollEndDate)}`}
                transactionRef={payroll.id}
              />
            )}

            {/* Transaction / Reference Number */}
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Transaction / Reference Number{' '}
                <span className="text-slate-400 font-normal">
                  ({paymentMethod === 'cash' ? 'Optional voucher no.' : 'UTR / UPI Ref / Cheque No.'})
                </span>
              </label>
              <input
                type="text"
                maxLength={100}
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder={
                  paymentMethod === 'upi'
                    ? 'e.g., UPI432509871234'
                    : paymentMethod === 'cheque'
                    ? 'e.g., CHQ-004812'
                    : paymentMethod === 'cash'
                    ? 'e.g., CASH-VCH-104'
                    : 'e.g., UTR20261121000891'
                }
                className="w-full px-3.5 py-2.5 font-mono border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-[#0062E6] outline-none"
              />
            </div>

            {/* Payment Remarks */}
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                Payment Remarks
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional payment note or installment remarks..."
                className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-[#0062E6] outline-none resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold shadow-[0_4px_12px_rgba(22,163,74,0.28)]"
              >
                Review &amp; Confirm
              </button>
            </div>
          </form>
        )}

        {/* ============================================================ */}
        {/* STEP 2: EXPLICIT PAYMENT CONFIRMATION DIALOG                 */}
        {/* ============================================================ */}
        {step === 'confirm' && (
          <div className="p-5 overflow-y-auto space-y-4 text-xs">
            <div className="rounded-3xl bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5] dark:from-emerald-950/60 dark:to-emerald-900/30 border border-emerald-200 dark:border-emerald-800 p-5 text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#16A34A] text-white flex items-center justify-center shadow-sm">
                <Banknote className="w-6 h-6" />
              </div>
              <h4 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
                Are you sure you have paid {formatINR(parsedAmount)} to {payroll.employeeName}?
              </h4>
              <p className="text-[11px] font-medium text-emerald-900/80 dark:text-emerald-200/80">
                {isPartialInstallment
                  ? `This will record a partial payment. Remaining balance of ${formatINR(remainingAfterThis)} will stay pending.`
                  : 'This will mark the salary period as PAID and lock an official payment receipt.'}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 p-3.5 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Employee</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {payroll.employeeName} ({employee?.employeeCode || payroll.employeeId})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Salary Period</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatShortDate(payroll.payrollStartDate)} – {formatShortDate(payroll.payrollEndDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Approved Net Salary</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatINR(payroll.netSalary)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount Paying Now</span>
                <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                  {formatINR(parsedAmount)}
                </span>
              </div>
              {isPartialInstallment && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Remaining After Payment</span>
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                    {formatINR(remainingAfterThis)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Date</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatDateDDMMYYYY(paymentDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {getPaymentMethodLabel(paymentMethod)}
                </span>
              </div>
              {transactionRef.trim() && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Reference / UTR</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                    {transactionRef.trim()}
                  </span>
                </div>
              )}
              {remarks.trim() && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Remarks</span>
                  <span className="text-slate-700 dark:text-slate-300 text-right">
                    {remarks.trim()}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep('form')}
                className="py-3 px-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmPayment()}
                className="py-3 px-4 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-bold shadow-[0_4px_12px_rgba(22,163,74,0.3)] flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'Recording...' : 'Confirm Payment'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 3: RECEIPT GENERATED (PDF DOWNLOAD + WHATSAPP SHARE)    */}
        {/* ============================================================ */}
        {step === 'receipt' && recordedPayment && (
          <div className="p-5 overflow-y-auto space-y-4 text-xs">
            <div className="rounded-3xl bg-gradient-to-br from-[#E2FDE9] to-[#C4F6D4] dark:from-emerald-950/70 dark:to-emerald-900/40 border border-emerald-200 dark:border-emerald-800 p-5 text-center space-y-1.5">
              <div className="w-12 h-12 mx-auto rounded-full bg-[#16A34A] text-white flex items-center justify-center shadow-sm">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {formatINR(recordedPayment.amountPaid)}
              </div>
              <div className="font-bold text-emerald-900 dark:text-emerald-200">
                {updatedPayrollSnap?.status === 'paid'
                  ? 'Salary Paid in Full!'
                  : `Partial Payment Recorded · Balance ${formatINR(recordedPayment.remainingBalanceAfter)}`}
              </div>
              <div className="text-[11px] font-mono font-semibold text-emerald-800/80 dark:text-emerald-300">
                Receipt #{recordedPayment.receiptNumber}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Employee</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {recordedPayment.employeeName} ({recordedPayment.employeeCode})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Date</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatDateDDMMYYYY(recordedPayment.paymentDate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Method</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {getPaymentMethodLabel(recordedPayment.paymentMethod)}
                </span>
              </div>
              {recordedPayment.transactionRef && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Transaction Ref</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {recordedPayment.transactionRef}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Recorded By</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {recordedPayment.recordedByName}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => generatePaymentReceiptPDF(recordedPayment, employee, settings)}
                className="py-3 px-3 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white font-bold shadow-xs flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download PDF Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShareWhatsApp()}
                className="py-3 px-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold shadow-xs flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>Share WhatsApp</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5"
            >
              <FileText className="w-4 h-4" />
              <span>Done</span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
