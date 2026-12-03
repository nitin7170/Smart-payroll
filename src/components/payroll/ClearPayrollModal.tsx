import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  FileText,
  HandCoins,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Employee,
  PayrollRecord,
  SalaryAdvance,
  SalaryPayment,
} from '../../types/models';
import type { ClearSelectedPayrollOptions } from '../../services/syncEngine';
import {
  formatDateDDMMYYYY,
  formatINR,
  getPayrollPeriodLabel,
} from '../../utils/calculations';
import {
  getPaymentMethodLabel,
  getPayrollStatusLabel,
} from '../../services/paymentService';

type ClearTab = 'statements' | 'payments' | 'advances';

interface ClearPayrollModalProps {
  employees: Employee[];
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
  onClose: () => void;
  onConfirmClear: (options: ClearSelectedPayrollOptions) => Promise<void>;
}

export const ClearPayrollModal: React.FC<ClearPayrollModalProps> = ({
  employees,
  payrolls,
  salaryPayments,
  advances,
  onClose,
  onConfirmClear,
}) => {
  const defaultTab: ClearTab =
    payrolls.length > 0
      ? 'statements'
      : salaryPayments.length > 0
      ? 'payments'
      : 'advances';

  const [activeTab, setActiveTab] = useState<ClearTab>(defaultTab);
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [selectedPayrollIds, setSelectedPayrollIds] = useState<Set<string>>(() => new Set());
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<Set<string>>(() => new Set());
  const [selectedAdvanceIds, setSelectedAdvanceIds] = useState<Set<string>>(() => new Set());
  const [isClearing, setIsClearing] = useState(false);

  const empMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  // Map payrollId -> linked salary payment IDs
  const paymentsByPayrollId = useMemo(() => {
    const map = new Map<string, SalaryPayment[]>();
    for (const pm of salaryPayments) {
      if (!pm.payrollId) continue;
      const list = map.get(pm.payrollId) || [];
      list.push(pm);
      map.set(pm.payrollId, list);
    }
    return map;
  }, [salaryPayments]);

  // Distinct employees appearing across statements, payments, or advances
  const filterEmployees = useMemo(() => {
    const ids = new Set<string>();
    for (const p of payrolls) ids.add(p.employeeId);
    for (const pm of salaryPayments) ids.add(pm.employeeId);
    for (const adv of advances) ids.add(adv.employeeId);

    return Array.from(ids)
      .map((id) => {
        const emp = empMap.get(id);
        const fallbackName =
          payrolls.find((p) => p.employeeId === id)?.employeeName ||
          salaryPayments.find((pm) => pm.employeeId === id)?.employeeName ||
          advances.find((a) => a.employeeId === id)?.employeeName ||
          id;
        return {
          id,
          name: emp?.fullName || fallbackName,
          code: emp?.employeeCode || '',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [advances, empMap, payrolls, salaryPayments]);

  const sortedPayrolls = useMemo(() => {
    return payrolls
      .filter((p) => employeeFilter === 'all' || p.employeeId === employeeFilter)
      .sort(
        (a, b) =>
          (b.payrollStartDate || b.month).localeCompare(a.payrollStartDate || a.month) ||
          a.employeeName.localeCompare(b.employeeName)
      );
  }, [employeeFilter, payrolls]);

  const sortedPayments = useMemo(() => {
    return salaryPayments
      .filter((pm) => employeeFilter === 'all' || pm.employeeId === employeeFilter)
      .sort(
        (a, b) =>
          (b.paymentDate || '').localeCompare(a.paymentDate || '') ||
          (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)
      );
  }, [employeeFilter, salaryPayments]);

  const sortedAdvances = useMemo(() => {
    return advances
      .filter((a) => employeeFilter === 'all' || a.employeeId === employeeFilter)
      .sort(
        (a, b) =>
          (b.advanceDate || '').localeCompare(a.advanceDate || '') ||
          (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)
      );
  }, [advances, employeeFilter]);

  const togglePayroll = (payroll: PayrollRecord) => {
    const linked = paymentsByPayrollId.get(payroll.id) || [];
    const nextPayrolls = new Set(selectedPayrollIds);
    const nextPayments = new Set(selectedPaymentIds);

    if (nextPayrolls.has(payroll.id)) {
      nextPayrolls.delete(payroll.id);
      for (const pm of linked) nextPayments.delete(pm.id);
    } else {
      nextPayrolls.add(payroll.id);
      for (const pm of linked) nextPayments.add(pm.id);
    }

    setSelectedPayrollIds(nextPayrolls);
    setSelectedPaymentIds(nextPayments);
  };

  const togglePayment = (paymentId: string) => {
    const next = new Set(selectedPaymentIds);
    if (next.has(paymentId)) {
      next.delete(paymentId);
    } else {
      next.add(paymentId);
    }
    setSelectedPaymentIds(next);
  };

  const toggleAdvance = (advanceId: string) => {
    const next = new Set(selectedAdvanceIds);
    if (next.has(advanceId)) {
      next.delete(advanceId);
    } else {
      next.add(advanceId);
    }
    setSelectedAdvanceIds(next);
  };

  const handleSelectAllVisible = () => {
    if (activeTab === 'statements') {
      const nextPayrolls = new Set(selectedPayrollIds);
      const nextPayments = new Set(selectedPaymentIds);
      for (const p of sortedPayrolls) {
        nextPayrolls.add(p.id);
        for (const pm of paymentsByPayrollId.get(p.id) || []) {
          nextPayments.add(pm.id);
        }
      }
      setSelectedPayrollIds(nextPayrolls);
      setSelectedPaymentIds(nextPayments);
    } else if (activeTab === 'payments') {
      const next = new Set(selectedPaymentIds);
      for (const pm of sortedPayments) next.add(pm.id);
      setSelectedPaymentIds(next);
    } else {
      const next = new Set(selectedAdvanceIds);
      for (const adv of sortedAdvances) next.add(adv.id);
      setSelectedAdvanceIds(next);
    }
  };

  const handleUnselectVisible = () => {
    if (activeTab === 'statements') {
      const nextPayrolls = new Set(selectedPayrollIds);
      const nextPayments = new Set(selectedPaymentIds);
      for (const p of sortedPayrolls) {
        nextPayrolls.delete(p.id);
        for (const pm of paymentsByPayrollId.get(p.id) || []) {
          nextPayments.delete(pm.id);
        }
      }
      setSelectedPayrollIds(nextPayrolls);
      setSelectedPaymentIds(nextPayments);
    } else if (activeTab === 'payments') {
      const next = new Set(selectedPaymentIds);
      for (const pm of sortedPayments) next.delete(pm.id);
      setSelectedPaymentIds(next);
    } else {
      const next = new Set(selectedAdvanceIds);
      for (const adv of sortedAdvances) next.delete(adv.id);
      setSelectedAdvanceIds(next);
    }
  };

  const visibleCount =
    activeTab === 'statements'
      ? sortedPayrolls.length
      : activeTab === 'payments'
      ? sortedPayments.length
      : sortedAdvances.length;

  const visibleSelectedCount =
    activeTab === 'statements'
      ? sortedPayrolls.filter((p) => selectedPayrollIds.has(p.id)).length
      : activeTab === 'payments'
      ? sortedPayments.filter((pm) => selectedPaymentIds.has(pm.id)).length
      : sortedAdvances.filter((a) => selectedAdvanceIds.has(a.id)).length;

  const totalSelectedCount =
    selectedPayrollIds.size + selectedPaymentIds.size + selectedAdvanceIds.size;

  // Detect if any selected payment belongs to a statement that is NOT being deleted
  const willReopenParentPayroll = useMemo(() => {
    for (const pmId of selectedPaymentIds) {
      const pm = salaryPayments.find((item) => item.id === pmId);
      if (pm?.payrollId && !selectedPayrollIds.has(pm.payrollId)) {
        return true;
      }
    }
    return false;
  }, [salaryPayments, selectedPaymentIds, selectedPayrollIds]);

  const selectionSummaryParts = useMemo(() => {
    const parts: string[] = [];
    if (selectedPayrollIds.size > 0) {
      parts.push(
        `${selectedPayrollIds.size} statement${selectedPayrollIds.size === 1 ? '' : 's'}`
      );
    }
    if (selectedPaymentIds.size > 0) {
      parts.push(
        `${selectedPaymentIds.size} payment${selectedPaymentIds.size === 1 ? '' : 's'}`
      );
    }
    if (selectedAdvanceIds.size > 0) {
      parts.push(
        `${selectedAdvanceIds.size} advance${selectedAdvanceIds.size === 1 ? '' : 's'}`
      );
    }
    return parts;
  }, [selectedAdvanceIds.size, selectedPaymentIds.size, selectedPayrollIds.size]);

  const handleConfirm = async () => {
    if (totalSelectedCount === 0 || isClearing) return;
    setIsClearing(true);
    try {
      await onConfirmClear({
        payrollIds: Array.from(selectedPayrollIds),
        paymentIds: Array.from(selectedPaymentIds),
        advanceIds: Array.from(selectedAdvanceIds),
      });
      onClose();
    } finally {
      setIsClearing(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-2.5 sm:p-4"
      onClick={() => !isClearing && onClose()}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-600 to-red-600 px-5 py-4 flex items-center justify-between gap-3 text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <Trash2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-sm sm:text-base truncate">
                Clear Payroll Entries
              </h3>
              <p className="text-[11px] text-rose-100 truncate">
                Choose the exact statements or payments to remove
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isClearing}
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Tabs Toolbar */}
        <div className="px-4 pt-3.5 pb-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
          {filterEmployees.length > 1 && (
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="clear-payroll-emp-filter"
                className="text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                Employee
              </label>
              <select
                id="clear-payroll-emp-filter"
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="flex-1 max-w-[260px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              >
                <option value="all">All Employees ({filterEmployees.length})</option>
                {filterEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                    {emp.code ? ` (${emp.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Segmented Tab Control */}
          <div
            className={`grid gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 ${
              advances.length > 0 ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveTab('statements')}
              className={`px-2.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === 'statements'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Statements</span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                {selectedPayrollIds.size > 0
                  ? `${selectedPayrollIds.size}/${payrolls.length}`
                  : payrolls.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className={`px-2.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === 'payments'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              <span>Payments</span>
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                {selectedPaymentIds.size > 0
                  ? `${selectedPaymentIds.size}/${salaryPayments.length}`
                  : salaryPayments.length}
              </span>
            </button>

            {advances.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('advances')}
                className={`px-2.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'advances'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <HandCoins className="w-3.5 h-3.5 shrink-0" />
                <span>Advances</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  {selectedAdvanceIds.size > 0
                    ? `${selectedAdvanceIds.size}/${advances.length}`
                    : advances.length}
                </span>
              </button>
            )}
          </div>

          {/* Select All / Unselect Bar */}
          {visibleCount > 0 && (
            <div className="flex items-center justify-between text-[11px] pt-0.5">
              <span className="text-slate-500 dark:text-slate-400 font-medium tabular-nums">
                {visibleSelectedCount} of {visibleCount} selected
              </span>
              <div className="flex items-center gap-3">
                {visibleSelectedCount < visibleCount && (
                  <button
                    type="button"
                    onClick={handleSelectAllVisible}
                    className="font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                  >
                    Select All
                  </button>
                )}
                {visibleSelectedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleUnselectVisible}
                    className="font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:underline whitespace-nowrap"
                  >
                    Unselect
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Selectable List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 min-h-[180px] max-h-[42vh]">
          {activeTab === 'statements' &&
            (sortedPayrolls.length === 0 ? (
              <div className="py-10 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
                No payroll statements found for this filter.
              </div>
            ) : (
              sortedPayrolls.map((payroll) => {
                const checked = selectedPayrollIds.has(payroll.id);
                const emp = empMap.get(payroll.employeeId);
                const linkedPayments = paymentsByPayrollId.get(payroll.id) || [];
                const isExtraPaid = payroll.netSalary < 0;

                return (
                  <button
                    key={payroll.id}
                    type="button"
                    onClick={() => togglePayroll(payroll)}
                    className={`w-full px-4 py-3 text-left flex items-center gap-3 transition-colors min-h-[56px] ${
                      checked
                        ? 'bg-rose-50/75 dark:bg-rose-950/35'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {payroll.employeeName}
                          {emp?.employeeCode ? (
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              {' '}
                              · {emp.employeeCode}
                            </span>
                          ) : null}
                        </span>
                        <span
                          className={`font-mono text-xs font-extrabold tabular-nums shrink-0 ${
                            isExtraPaid
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {isExtraPaid
                            ? `−${formatINR(Math.abs(payroll.netSalary))}`
                            : formatINR(payroll.netSalary)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="tabular-nums">{getPayrollPeriodLabel(payroll)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            payroll.status === 'paid'
                              ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                              : payroll.status === 'approved' || payroll.status === 'payment_pending'
                              ? 'font-semibold text-blue-700 dark:text-blue-400'
                              : 'font-medium'
                          }
                        >
                          {getPayrollStatusLabel(payroll.status)}
                        </span>
                        {linkedPayments.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              {linkedPayments.length} linked payment
                              {linkedPayments.length === 1 ? '' : 's'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            ))}

          {activeTab === 'payments' &&
            (sortedPayments.length === 0 ? (
              <div className="py-10 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
                No salary payments recorded for this filter.
              </div>
            ) : (
              sortedPayments.map((payment) => {
                const checked = selectedPaymentIds.has(payment.id);
                const parentSelected = Boolean(
                  payment.payrollId && selectedPayrollIds.has(payment.payrollId)
                );

                return (
                  <button
                    key={payment.id}
                    type="button"
                    onClick={() => togglePayment(payment.id)}
                    className={`w-full px-4 py-3 text-left flex items-center gap-3 transition-colors min-h-[56px] ${
                      checked
                        ? 'bg-rose-50/75 dark:bg-rose-950/35'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {payment.employeeName}
                        </span>
                        <span className="font-mono text-xs font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                          {formatINR(payment.amountPaid)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">{payment.receiptNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatDateDDMMYYYY(payment.paymentDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getPaymentMethodLabel(payment.paymentMethod)}</span>
                        {payment.status === 'reversed' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              Reversed
                            </span>
                          </>
                        )}
                        {parentSelected && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-400 font-semibold">
                              Linked to selected statement
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            ))}

          {activeTab === 'advances' &&
            (sortedAdvances.length === 0 ? (
              <div className="py-10 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
                No salary advances found for this filter.
              </div>
            ) : (
              sortedAdvances.map((adv) => {
                const checked = selectedAdvanceIds.has(adv.id);

                return (
                  <button
                    key={adv.id}
                    type="button"
                    onClick={() => toggleAdvance(adv.id)}
                    className={`w-full px-4 py-3 text-left flex items-center gap-3 transition-colors min-h-[56px] ${
                      checked
                        ? 'bg-rose-50/75 dark:bg-rose-950/35'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {adv.employeeName}
                        </span>
                        <span className="font-mono text-xs font-extrabold tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                          {formatINR(adv.amount)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="tabular-nums">
                          {formatDateDDMMYYYY(adv.advanceDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {adv.status === 'settled'
                            ? 'Settled'
                            : `Balance ${formatINR(adv.outstandingBalance)}`}
                        </span>
                        {adv.reason ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[160px]">{adv.reason}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })
            ))}
        </div>

        {/* Footer */}
        <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/95 space-y-2.5 shrink-0">
          {willReopenParentPayroll && (
            <div className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/70 rounded-xl px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Clearing a payment without its statement will reopen that payroll statement&apos;s balance for payment.
              </span>
            </div>
          )}

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-semibold">
              {totalSelectedCount > 0
                ? `Selected: ${selectionSummaryParts.join(' · ')}`
                : 'Select one or more items above to clear'}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isClearing}
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isClearing || totalSelectedCount === 0}
              onClick={() => void handleConfirm()}
              className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 text-white text-xs font-extrabold shadow-md shadow-rose-600/25 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>
                {isClearing
                  ? 'Clearing...'
                  : totalSelectedCount > 0
                  ? `Clear Selected (${totalSelectedCount})`
                  : 'Clear Selected'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
