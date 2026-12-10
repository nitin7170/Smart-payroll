import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Download,
  Filter,
  Image as ImageIcon,
  Receipt,
  RotateCcw,
  Search,
  Share2,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PaymentMethod, SalaryPayment, SalaryPaymentStatus } from '../../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatShortDate,
} from '../../utils/calculations';
import { getPaymentMethodLabel } from '../../services/paymentService';
import {
  exportReportToExcel,
  generatePaymentReceiptPDF,
  sharePaymentReceiptViaWhatsApp,
} from '../../utils/exports';
import { SalaryPaymentReceiptPreviewModal } from './SalaryPaymentReceiptPreviewModal';

interface PaymentHistoryScreenProps {
  onBack: () => void;
  initialEmployeeId?: string;
}

export const PaymentHistoryScreen: React.FC<PaymentHistoryScreenProps> = ({
  onBack,
  initialEmployeeId = 'all',
}) => {
  const {
    salaryPayments,
    employees,
    settings,
    can,
    notify,
    reverseSalaryPayment,
  } = useApp();

  const canManage = can('manage_payroll');

  const [search, setSearch] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState<string>(initialEmployeeId);
  const [methodFilter, setMethodFilter] = useState<'all' | Exclude<PaymentMethod, ''>>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SalaryPaymentStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Authorized Payment Reversal Modal
  const [reversingPayment, setReversingPayment] = useState<SalaryPayment | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversingBusy, setReversingBusy] = useState(false);
  const [previewReceiptPayment, setPreviewReceiptPayment] = useState<SalaryPayment | null>(null);

  const employeeMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return salaryPayments.filter((p) => {
      if (employeeFilter !== 'all' && p.employeeId !== employeeFilter) return false;
      if (methodFilter !== 'all' && p.paymentMethod !== methodFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (dateFrom && p.paymentDate < dateFrom) return false;
      if (dateTo && p.paymentDate > dateTo) return false;
      if (!q) return true;
      return (
        p.employeeName.toLowerCase().includes(q) ||
        p.employeeCode.toLowerCase().includes(q) ||
        p.receiptNumber.toLowerCase().includes(q) ||
        p.transactionRef.toLowerCase().includes(q) ||
        p.recordedByName.toLowerCase().includes(q)
      );
    });
  }, [salaryPayments, search, employeeFilter, methodFilter, statusFilter, dateFrom, dateTo]);

  const summaryStats = useMemo(() => {
    const active = filteredPayments.filter((p) => p.status !== 'reversed');
    const reversed = filteredPayments.filter((p) => p.status === 'reversed');
    const totalDisbursed =
      Math.round(active.reduce((s, p) => s + p.amountPaid, 0) * 100) / 100;
    const totalReversed =
      Math.round(reversed.reduce((s, p) => s + p.amountPaid, 0) * 100) / 100;
    return {
      totalDisbursed,
      activeCount: active.length,
      reversedCount: reversed.length,
      totalReversed,
    };
  }, [filteredPayments]);

  const activeFilterCount =
    (employeeFilter !== 'all' ? 1 : 0) +
    (methodFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  const handleExportExcel = () => {
    if (filteredPayments.length === 0) {
      notify('No payment records to export.', 'info');
      return;
    }
    exportReportToExcel({
      sheetName: 'SalaryPayments',
      fileName: `Jain_Salary_Payment_History_${new Date().toISOString().slice(0, 10)}`,
      headers: [
        'Receipt No',
        'Employee ID',
        'Employee Name',
        'Salary Period',
        'Payment Date',
        'Approved Net Salary (INR)',
        'Amount Paid (INR)',
        'Remaining Balance (INR)',
        'Payment Method',
        'Transaction Ref',
        'Status',
        'Recorded By',
        'Remarks',
      ],
      rows: filteredPayments.map((p) => [
        p.receiptNumber,
        p.employeeCode,
        p.employeeName,
        `${formatDateDDMMYYYY(p.payrollStartDate)} - ${formatDateDDMMYYYY(p.payrollEndDate)}`,
        formatDateDDMMYYYY(p.paymentDate),
        p.approvedNetSalary,
        p.amountPaid,
        p.remainingBalanceAfter,
        getPaymentMethodLabel(p.paymentMethod),
        p.transactionRef || '—',
        p.status.toUpperCase(),
        p.recordedByName,
        p.status === 'reversed' ? `REVERSED: ${p.reversalReason}` : p.remarks || '',
      ]),
    });
    notify(`Exported ${filteredPayments.length} payment transaction(s) to Excel.`);
  };

  const handleConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingPayment || reversingBusy) return;
    setReversingBusy(true);
    try {
      const res = await reverseSalaryPayment({
        paymentId: reversingPayment.id,
        reason: reversalReason,
      });
      if (res.ok) {
        setReversingPayment(null);
        setReversalReason('');
      }
    } finally {
      setReversingBusy(false);
    }
  };

  const renderPaymentStatusPill = (status: SalaryPaymentStatus) => {
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#D1FAE5] text-[#047857] dark:bg-emerald-950/70 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          Paid
        </span>
      );
    }
    if (status === 'partial') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FFEDD5] text-[#C2410C] dark:bg-orange-950/70 dark:text-orange-300">
          Partially Paid
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FFE4EA] text-[#BE123C] dark:bg-rose-950/70 dark:text-rose-300">
        <XCircle className="w-3 h-3" />
        Reversed
      </span>
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-6">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-slate-900 dark:text-white font-display font-extrabold text-lg hover:text-[#0062E6] transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Payment History</span>
        </button>

        <button
          type="button"
          onClick={handleExportExcel}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0062E6] dark:text-sky-300 text-xs font-bold shadow-2xs hover:bg-blue-50/60 dark:hover:bg-slate-800"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Excel</span>
        </button>
      </div>

      {/* 3 Pastel Summary Cards */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-3xl bg-gradient-to-br from-[#E2FDE9] to-[#C4F6D4] dark:from-emerald-950/70 dark:to-emerald-900/40 border border-emerald-200/70 dark:border-emerald-800/70 p-3 sm:p-4">
          <div className="text-[11px] font-bold text-emerald-950/80 dark:text-emerald-200">
            Total Disbursed
          </div>
          <div className="font-display tabular-nums text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1 truncate">
            {formatINR(summaryStats.totalDisbursed)}
          </div>
        </div>
        <div className="rounded-3xl bg-gradient-to-br from-[#E4F3FF] to-[#C9E5FF] dark:from-sky-950/70 dark:to-sky-900/40 border border-sky-200/70 dark:border-sky-800/70 p-3 sm:p-4">
          <div className="text-[11px] font-bold text-sky-950/80 dark:text-sky-200">
            Payments Recorded
          </div>
          <div className="font-display tabular-nums text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
            {summaryStats.activeCount}
          </div>
        </div>
        <div className="rounded-3xl bg-gradient-to-br from-[#FFE8EE] to-[#FFCCD8] dark:from-rose-950/70 dark:to-rose-900/40 border border-rose-200/70 dark:border-rose-800/70 p-3 sm:p-4">
          <div className="text-[11px] font-bold text-rose-950/80 dark:text-rose-200">
            Reversed
          </div>
          <div className="font-display tabular-nums text-base sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
            {summaryStats.reversedCount}
          </div>
        </div>
      </div>

      {/* Search + Filter Toggle */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee, ID, receipt #, UTR or admin..."
            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl text-slate-800 dark:text-white shadow-2xs outline-none focus:border-[#0062E6]"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className={`relative h-10 px-3 rounded-2xl border flex items-center gap-1.5 text-xs font-bold shrink-0 transition-colors ${
            showFilters || activeFilterCount > 0
              ? 'bg-[#EEF5FF] dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-[#0062E6] dark:text-sky-300'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Filter className="w-4 h-4" />
          <span className="hidden sm:inline">Filters</span>
          {activeFilterCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0062E6] text-white text-[10px] font-extrabold flex items-center justify-center">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Expandable Filters Panel */}
      {showFilters && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Employee
              </label>
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Payment Method
              </label>
              <select
                value={methodFilter}
                onChange={(e) =>
                  setMethodFilter(e.target.value as 'all' | Exclude<PaymentMethod, ''>)
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">All Methods</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Payment Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | SalaryPaymentStatus)
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">All Statuses</option>
                <option value="completed">Paid (Full)</option>
                <option value="partial">Partially Paid</option>
                <option value="reversed">Reversed</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                From Date
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                To Date
              </label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setEmployeeFilter('all');
                  setMethodFilter('all');
                  setStatusFilter('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="col-span-2 sm:col-span-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      )}

      {/* Payment Transactions List */}
      <div className="space-y-2.5">
        {filteredPayments.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-10 text-center space-y-2 shadow-xs">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
              <Receipt className="w-6 h-6" />
            </div>
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
              No salary payment records found
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Approve an employee&apos;s salary and tap &ldquo;Mark Salary as Paid&rdquo; to record payments and receipts here.
            </p>
          </div>
        ) : (
          filteredPayments.map((payment) => {
            const emp = employeeMap.get(payment.employeeId);
            const isReversed = payment.status === 'reversed';
            return (
              <div
                key={payment.id}
                className={`bg-white dark:bg-slate-900 border rounded-3xl p-4 shadow-[0_4px_14px_rgba(15,23,42,0.04)] space-y-3 ${
                  isReversed
                    ? 'border-rose-200/80 dark:border-rose-900/60 opacity-85'
                    : 'border-slate-100 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white truncate">
                        {payment.employeeName}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                        {payment.employeeCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                      <Calendar className="w-3.5 h-3.5 text-[#1A85FF] shrink-0" />
                      <span>
                        Period: {formatShortDate(payment.payrollStartDate)} –{' '}
                        {formatShortDate(payment.payrollEndDate)}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`font-display tabular-nums text-base font-extrabold ${
                        isReversed
                          ? 'line-through text-rose-500'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {formatINR(payment.amountPaid)}
                    </div>
                    <div className="mt-0.5 flex justify-end">
                      {renderPaymentStatusPill(payment.status)}
                    </div>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-2.5">
                  <div>
                    <div className="text-slate-400">Payment Date</div>
                    <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                      {formatDateDDMMYYYY(payment.paymentDate)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Method</div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">
                      {getPaymentMethodLabel(payment.paymentMethod)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Transaction Ref</div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {payment.transactionRef || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Receipt / Recorded By</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {payment.receiptNumber} · {payment.recordedByName}
                    </div>
                  </div>
                </div>

                {payment.remainingBalanceAfter > 0 && !isReversed && (
                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-3 py-1.5 flex items-center justify-between">
                    <span>Approved Net: {formatINR(payment.approvedNetSalary)}</span>
                    <span>Balance Left: {formatINR(payment.remainingBalanceAfter)}</span>
                  </div>
                )}

                {payment.remarks && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 px-1">
                    <strong>Remarks:</strong> {payment.remarks}
                  </div>
                )}

                {isReversed && (
                  <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3 py-2">
                    Reversed by {payment.reversedByName} ({formatDateDDMMYYYY(payment.reversedAtIso.slice(0, 10))}): {payment.reversalReason}
                  </div>
                )}

                {/* Action Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewReceiptPayment(payment)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-[11px] font-bold hover:opacity-95 shadow-2xs"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Image Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => generatePaymentReceiptPDF(payment, emp, settings)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF5FF] dark:bg-blue-950/60 text-[#0062E6] dark:text-sky-300 text-[11px] font-bold hover:opacity-90"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const mode = await sharePaymentReceiptViaWhatsApp({
                          payment,
                          employee: emp,
                          settings,
                        });
                        if (mode === 'copied') {
                          notify('Receipt copied to clipboard for WhatsApp.', 'info');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E5FAEC] dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:opacity-90"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>WhatsApp Text</span>
                    </button>
                  </div>

                  {canManage && !isReversed && (
                    <button
                      type="button"
                      onClick={() => {
                        setReversingPayment(payment);
                        setReversalReason('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reverse</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Authorized Reversal Modal (Preserves Original Transaction Record) */}
      {reversingPayment && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 pb-24 sm:p-4"
          onClick={() => !reversingBusy && setReversingPayment(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-md p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-300 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                    Reverse Salary Payment
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Receipt #{reversingPayment.receiptNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={reversingBusy}
                onClick={() => setReversingPayment(null)}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReversal} className="space-y-3.5 text-xs">
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-rose-900 dark:text-rose-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5" />
                  <span>
                    {reversingPayment.employeeName} · {formatINR(reversingPayment.amountPaid)}
                  </span>
                </div>
                <p className="text-[11px]">
                  The original payment record will NEVER be deleted. It will be marked{' '}
                  <strong>REVERSED</strong> in the audit log and the payroll balance will reopen for payment.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Authorized Reversal Reason *
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={300}
                  rows={3}
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="e.g., Bank NEFT bounced due to incorrect IFSC; re-issuing via UPI."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-rose-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={reversingBusy}
                  onClick={() => setReversingPayment(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reversingBusy || reversalReason.trim().length < 3}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold"
                >
                  {reversingBusy ? 'Reversing...' : 'Confirm Reversal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {previewReceiptPayment && (
        <SalaryPaymentReceiptPreviewModal
          payment={previewReceiptPayment}
          employee={employeeMap.get(previewReceiptPayment.employeeId)}
          settings={settings}
          onClose={() => setPreviewReceiptPayment(null)}
          onNotify={notify}
        />
      )}
    </div>
  );
};
