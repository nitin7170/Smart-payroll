import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  HandCoins,
  Languages,
  MessageCircle,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Wallet,
  X,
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
  formatDateDDMMYYYY,
  formatINR,
  formatShortDate,
  getPayrollPeriodLabel,
} from '../../utils/calculations';
import {
  buildBilingualSalaryDigestText,
  type DigestLanguage,
} from '../../utils/bilingualDigest';
import {
  buildPaymentWhatsAppText,
  getPaymentMethodLabel,
} from '../../services/paymentService';
import { computeEmployeePreviousBalance } from '../../services/payrollService';

export type DispatchMode = 'payslip' | 'receipt' | 'advance';

export interface CurrentCycleDispatchRow {
  employee: Employee;
  payroll: PayrollRecord | null;
  previewRecord: PayrollRecord;
}

interface WhatsAppDispatchModalProps {
  currentCycleRows: CurrentCycleDispatchRow[];
  allPayrolls: PayrollRecord[];
  employees: Employee[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  settings: BusinessSettings;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatYearMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

interface DispatchQueueItem {
  id: string;
  employee: Employee;
  titleAmount: number;
  amountLabel: string;
  subDetail: string;
  statusTag: string;
  message: string;
  waUrl: string;
  hasMobile: boolean;
}

function buildWhatsAppUrl(mobile: string | undefined, text: string): { url: string; hasMobile: boolean } {
  const cleanDigits = (mobile || '').replace(/\D/g, '');
  const phonePrefix =
    cleanDigits.length === 10
      ? `91${cleanDigits}`
      : cleanDigits.length >= 11
      ? cleanDigits
      : '';
  return {
    hasMobile: Boolean(phonePrefix),
    url: phonePrefix
      ? `https://wa.me/${phonePrefix}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`,
  };
}

function buildHindiPaymentReceiptText(params: {
  payment: SalaryPayment;
  businessName: string;
}): string {
  const { payment, businessName } = params;
  const period = `${formatShortDate(payment.payrollStartDate)} – ${formatShortDate(
    payment.payrollEndDate
  )}`;
  const statusText =
    payment.status === 'reversed'
      ? 'निरस्त (Reversed)'
      : payment.remainingBalanceAfter > 0
      ? `आंशिक भुगतान (शेष: ${formatINR(payment.remainingBalanceAfter)})`
      : 'पूर्ण भुगतान (Paid in Full)';

  const lines = [
    `*${businessName} — वेतन भुगतान रसीद*`,
    `━━━━━━━━━━━━━━━━━━`,
    `रसीद क्र.: ${payment.receiptNumber}`,
    `कर्मचारी: *${payment.employeeName}* (${payment.employeeCode})`,
    `वेतन अवधि: ${period}`,
    `स्वीकृत शुद्ध वेतन: ${formatINR(payment.approvedNetSalary)}`,
    `भुगतान राशि: *${formatINR(payment.amountPaid)}*`,
    `भुगतान दिनांक: ${formatDateDDMMYYYY(payment.paymentDate)}`,
    `माध्यम: ${getPaymentMethodLabel(payment.paymentMethod)}`,
  ];
  if (payment.transactionRef) {
    lines.push(`संदर्भ / UTR: ${payment.transactionRef}`);
  }
  lines.push(`स्थिति: ${statusText}`);
  if (payment.remarks) {
    lines.push(`टिप्पणी: ${payment.remarks}`);
  }
  lines.push(`धन्यवाद — ${businessName}`);
  return lines.join('\n');
}

function buildActiveAdvanceSummaryText(params: {
  employee: Employee;
  activeAdvances: SalaryAdvance[];
  businessName: string;
  lang: DigestLanguage;
}): string {
  const { employee, activeAdvances, businessName, lang } = params;
  const totalGiven = activeAdvances.reduce((s, a) => s + (a.amount || 0), 0);
  const totalRecovered = activeAdvances.reduce((s, a) => s + (a.recoveredAmount || 0), 0);
  const totalOutstanding = activeAdvances.reduce(
    (s, a) => s + (a.outstandingBalance || 0),
    0
  );

  if (lang === 'hi') {
    const lines = [
      `*${businessName}*`,
      `वेतन एडवांस बकाया विवरण (Advance Balance)`,
      `━━━━━━━━━━━━━━━━━━`,
      `कर्मचारी: *${employee.fullName}* (${employee.employeeCode})`,
      `सक्रिय एडवांस संख्या: ${activeAdvances.length}`,
      `कुल दिया गया: ${formatINR(totalGiven)}`,
      `वसूल राशि: ${formatINR(totalRecovered)}`,
      `*कुल शेष बकाया (Outstanding): ${formatINR(totalOutstanding)}*`,
      ``,
      `*तिथि अनुसार विवरण:*`,
    ];
    activeAdvances.forEach((a) => {
      lines.push(
        `• ${formatDateDDMMYYYY(a.advanceDate)}: शेष ${formatINR(a.outstandingBalance)} (दिया ${formatINR(
          a.amount
        )}${a.reason ? ` · ${a.reason}` : ''})`
      );
    });
    lines.push(``, `धन्यवाद — ${businessName}`);
    return lines.join('\n');
  }

  const lines = [
    `*${businessName}*`,
    `Salary Advance Balance Summary`,
    `━━━━━━━━━━━━━━━━━━`,
    `Employee: *${employee.fullName}* (${employee.employeeCode})`,
    `Active Advances: ${activeAdvances.length}`,
    `Total Given: ${formatINR(totalGiven)}`,
    `Recovered: ${formatINR(totalRecovered)}`,
    `*Total Outstanding Balance: ${formatINR(totalOutstanding)}*`,
    ``,
    `*Datewise Breakdown:*`,
  ];
  activeAdvances.forEach((a) => {
    lines.push(
      `• ${formatDateDDMMYYYY(a.advanceDate)}: Bal ${formatINR(a.outstandingBalance)} (Given ${formatINR(
        a.amount
      )}${a.reason ? ` · ${a.reason}` : ''})`
    );
  });
  lines.push(``, `Regards — ${businessName}`);
  return lines.join('\n');
}

function readSentMap(storageKey: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSentMap(storageKey: string, map: Record<string, string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export const WhatsAppDispatchModal: React.FC<WhatsAppDispatchModalProps> = ({
  currentCycleRows,
  allPayrolls,
  employees,
  salaryPayments,
  advances,
  attendance,
  leaves,
  settings,
  onClose,
  onNotify,
}) => {
  const [mode, setMode] = useState<DispatchMode>('payslip');
  const [lang, setLang] = useState<DigestLanguage>('hi');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('current');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'sent'>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    allPayrolls.forEach((p) => {
      if (p.month) set.add(p.month);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allPayrolls]);

  const periodStorageKey = `jain_wa_dispatch_v1_${selectedPeriod}_${mode}`;
  const [sentMap, setSentMap] = useState<Record<string, string>>(() =>
    readSentMap(periodStorageKey)
  );

  useEffect(() => {
    setSentMap(readSentMap(periodStorageKey));
  }, [periodStorageKey]);

  const markSent = (itemId: string) => {
    setSentMap((prev) => {
      const next = { ...prev, [itemId]: new Date().toISOString() };
      writeSentMap(periodStorageKey, next);
      return next;
    });
  };

  const toggleSent = (itemId: string) => {
    setSentMap((prev) => {
      const next = { ...prev };
      if (next[itemId]) {
        delete next[itemId];
      } else {
        next[itemId] = new Date().toISOString();
      }
      writeSentMap(periodStorageKey, next);
      return next;
    });
  };

  const handleResetChecklist = () => {
    setSentMap({});
    writeSentMap(periodStorageKey, {});
    onNotify?.('Dispatch checklist reset for this tab.', 'info');
  };

  const queueItems = useMemo<DispatchQueueItem[]>(() => {
    const empById = new Map<string, Employee>();
    employees.forEach((e) => empById.set(e.id, e));

    if (mode === 'advance') {
      const activeAdvByEmp = new Map<string, SalaryAdvance[]>();
      advances.forEach((a) => {
        if (a.status === 'active' && (a.outstandingBalance || 0) > 0) {
          const list = activeAdvByEmp.get(a.employeeId) || [];
          list.push(a);
          activeAdvByEmp.set(a.employeeId, list);
        }
      });

      const items: DispatchQueueItem[] = [];
      for (const [empId, empAdvs] of activeAdvByEmp.entries()) {
        const emp = empById.get(empId);
        if (!emp) continue;
        const sorted = [...empAdvs].sort((a, b) =>
          b.advanceDate.localeCompare(a.advanceDate)
        );
        const totalOut = Math.round(
          sorted.reduce((s, a) => s + (a.outstandingBalance || 0), 0) * 100
        ) / 100;
        const message = buildActiveAdvanceSummaryText({
          employee: emp,
          activeAdvances: sorted,
          businessName: settings.businessName,
          lang,
        });
        const { url, hasMobile } = buildWhatsAppUrl(emp.mobile, message);
        items.push({
          id: emp.id,
          employee: emp,
          titleAmount: totalOut,
          amountLabel: 'Outstanding',
          subDetail: `${sorted.length} active advance${sorted.length === 1 ? '' : 's'} · Latest ${formatShortDate(
            sorted[0].advanceDate
          )}`,
          statusTag: 'Active Advance',
          message,
          waUrl: url,
          hasMobile,
        });
      }
      return items.sort((a, b) => b.titleAmount - a.titleAmount);
    }

    if (mode === 'receipt') {
      const activePayments = salaryPayments.filter((p) => p.status !== 'reversed');
      const filteredPayments =
        selectedPeriod === 'current'
          ? activePayments
          : activePayments.filter((p) => p.month === selectedPeriod);

      // Pick the latest payment per employee within the scope
      const latestByEmp = new Map<string, SalaryPayment>();
      for (const pay of filteredPayments) {
        const prev = latestByEmp.get(pay.employeeId);
        if (
          !prev ||
          pay.paymentDate > prev.paymentDate ||
          (pay.paymentDate === prev.paymentDate &&
            (pay.clientUpdatedAt || 0) > (prev.clientUpdatedAt || 0))
        ) {
          latestByEmp.set(pay.employeeId, pay);
        }
      }

      const items: DispatchQueueItem[] = [];
      for (const pay of latestByEmp.values()) {
        const emp = empById.get(pay.employeeId);
        if (!emp) continue;
        const message =
          lang === 'hi'
            ? buildHindiPaymentReceiptText({
                payment: pay,
                businessName: settings.businessName,
              })
            : buildPaymentWhatsAppText({
                payment: pay,
                businessName: settings.businessName,
              });
        const { url, hasMobile } = buildWhatsAppUrl(emp.mobile, message);
        items.push({
          id: `${emp.id}_${pay.id}`,
          employee: emp,
          titleAmount: pay.amountPaid,
          amountLabel: 'Paid',
          subDetail: `${pay.receiptNumber} · ${formatShortDate(pay.paymentDate)} · ${getPaymentMethodLabel(
            pay.paymentMethod
          )}`,
          statusTag: pay.remainingBalanceAfter > 0 ? 'Partial' : 'Paid',
          message,
          waUrl: url,
          hasMobile,
        });
      }
      return items.sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName));
    }

    // Mode === 'payslip'
    const recordsToDispatch: Array<{
      employee: Employee;
      payroll: PayrollRecord;
      isPreview: boolean;
    }> = [];

    if (selectedPeriod === 'current') {
      currentCycleRows.forEach((row) => {
        recordsToDispatch.push({
          employee: row.employee,
          payroll: row.payroll || row.previewRecord,
          isPreview: !row.payroll,
        });
      });
    } else {
      allPayrolls
        .filter((p) => p.month === selectedPeriod)
        .forEach((p) => {
          const emp = empById.get(p.employeeId);
          if (!emp) return;
          recordsToDispatch.push({
            employee: emp,
            payroll: p,
            isPreview: false,
          });
        });
    }

    return recordsToDispatch
      .map(({ employee, payroll, isPreview }) => {
        const prevBal = computeEmployeePreviousBalance({
          employee,
          targetCycleStartDate: payroll.payrollStartDate || `${payroll.month}-01`,
          payrolls: allPayrolls,
          salaryPayments,
          attendanceRecords: attendance,
          approvedLeaves: leaves,
          settings,
        }).totalBalance;

        const adjustedNet = Math.round((payroll.netSalary + prevBal) * 100) / 100;
        const message = buildBilingualSalaryDigestText({
          payroll,
          employee,
          settings,
          advances,
          previousMonthBalance: prevBal,
          lang,
        });
        const { url, hasMobile } = buildWhatsAppUrl(employee.mobile, message);
        return {
          id: `${employee.id}_${payroll.payrollStartDate || payroll.month}`,
          employee,
          titleAmount: adjustedNet,
          amountLabel: adjustedNet < 0 ? 'Extra Paid' : 'Net Payable',
          subDetail: `${getPayrollPeriodLabel(payroll)} · ${payroll.payableWorkingDays}d payable${
            prevBal !== 0
              ? ` · Prev ${prevBal > 0 ? '+' : '−'}${formatINR(Math.abs(prevBal))}`
              : ''
          }`,
          statusTag: isPreview
            ? 'Live Preview'
            : payroll.status.replace(/_/g, ' '),
          message,
          waUrl: url,
          hasMobile,
        };
      })
      .sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName));
  }, [
    mode,
    selectedPeriod,
    lang,
    currentCycleRows,
    allPayrolls,
    employees,
    salaryPayments,
    advances,
    attendance,
    leaves,
    settings,
  ]);

  const counts = useMemo(() => {
    let sent = 0;
    for (const item of queueItems) {
      if (sentMap[item.id]) sent += 1;
    }
    return {
      total: queueItems.length,
      sent,
      pending: queueItems.length - sent,
    };
  }, [queueItems, sentMap]);

  const nextPendingItem = useMemo(
    () => queueItems.find((item) => !sentMap[item.id]) || null,
    [queueItems, sentMap]
  );

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queueItems.filter((item) => {
      const isSent = Boolean(sentMap[item.id]);
      if (filterStatus === 'pending' && isSent) return false;
      if (filterStatus === 'sent' && !isSent) return false;
      if (!q) return true;
      return (
        item.employee.fullName.toLowerCase().includes(q) ||
        (item.employee.employeeCode || '').toLowerCase().includes(q) ||
        (item.employee.mobile || '').includes(q)
      );
    });
  }, [queueItems, sentMap, filterStatus, search]);

  const handleCopy = async (item: DispatchQueueItem) => {
    try {
      await navigator.clipboard?.writeText(item.message);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
      onNotify?.(`Copied ${item.employee.fullName}'s message.`, 'success');
    } catch {
      onNotify?.('Could not copy to clipboard.', 'error');
    }
  };

  const progressPct = counts.total > 0 ? Math.round((counts.sent / counts.total) * 100) : 0;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="WhatsApp Bulk Dispatch Queue"
    >
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white truncate">
                WhatsApp Bulk Dispatch Queue
              </h3>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                Send payslips, receipts &amp; advance balances one by one with live sent tracking
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close WhatsApp Dispatch Queue"
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs + Period & Language Controls */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'payslip', label: 'Payslip Summary', icon: Wallet },
                { id: 'receipt', label: 'Payment Receipt', icon: Receipt },
                { id: 'advance', label: 'Advance Balance', icon: HandCoins },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setExpandedId(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-bold transition-all ${
                    active
                      ? 'bg-[#0062E6] text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Period Selector (hidden on Advance mode since advances are current active balances) */}
            {mode !== 'advance' ? (
              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                aria-label="Select Pay Period"
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              >
                <option value="current">
                  {mode === 'receipt' ? 'Latest Payment per Staff' : 'Current Active Cycle'}
                </option>
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatYearMonth(m)}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                Active Outstanding Advances
              </span>
            )}

            {/* Language Switcher */}
            <div className="inline-flex items-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5">
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  lang === 'hi'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Languages className="w-3 h-3" />
                <span>हिंदी</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  lang === 'en'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* Progress Strip + 1-Tap Send Next Pending */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                Sent{' '}
                <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">
                  {counts.sent}
                </span>{' '}
                of {counts.total} ·{' '}
                <span className="text-amber-600 dark:text-amber-400 font-extrabold">
                  {counts.pending} Pending
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {counts.sent > 0 && (
                  <button
                    type="button"
                    onClick={handleResetChecklist}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Reset sent checkmarks for this period and mode"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
                {nextPendingItem && (
                  <a
                    href={nextPendingItem.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => markSent(nextPendingItem.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold shadow-xs transition-colors"
                  >
                    <Send className="w-3 h-3" />
                    <span>Send Next ({nextPendingItem.employee.fullName.split(' ')[0]})</span>
                  </a>
                )}
              </div>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Search & Status Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search staff name, code or mobile..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              />
            </div>
            <div className="inline-flex items-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-bold">
              {(
                [
                  { id: 'all', label: `All (${counts.total})` },
                  { id: 'pending', label: `Pending (${counts.pending})` },
                  { id: 'sent', label: `Sent (${counts.sent})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterStatus(f.id)}
                  className={`px-2 py-1 rounded-lg transition-colors tabular-nums ${
                    filterStatus === f.id
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Queue List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {visibleItems.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {counts.total === 0
                  ? mode === 'receipt'
                    ? 'No salary payments recorded for this period yet.'
                    : mode === 'advance'
                    ? 'No staff currently have active advance balances.'
                    : 'No payroll statements found for this period.'
                  : filterStatus === 'pending'
                  ? 'All messages in this queue have been dispatched!'
                  : 'No matching employees found.'}
              </div>
            </div>
          ) : (
            visibleItems.map((item) => {
              const sentAt = sentMap[item.id];
              const isSent = Boolean(sentAt);
              const isExpanded = expandedId === item.id;
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-3 sm:p-3.5 transition-colors ${
                    isSent
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/15 border-emerald-200/80 dark:border-emerald-900/50'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white truncate">
                          {item.employee.fullName}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          ({item.employee.employeeCode})
                        </span>
                        {isSent && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            Sent
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {item.subDetail}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.hasMobile ? (
                          <span className="tabular-nums">Mobile: {item.employee.mobile}</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            No mobile saved — opens WhatsApp contact picker
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {item.amountLabel}
                      </div>
                      <div
                        className={`font-display font-extrabold text-sm sm:text-base tabular-nums ${
                          item.titleAmount < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {formatINR(Math.abs(item.titleAmount))}
                      </div>
                      <div className="text-[10px] font-bold capitalize text-slate-500 dark:text-slate-400">
                        {item.statusTag}
                      </div>
                    </div>
                  </div>

                  {/* Action Strip */}
                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span>Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopy(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSent(item.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                          isSent
                            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            : 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSent ? 'Mark Pending' : 'Mark Sent'}</span>
                      </button>
                    </div>

                    <a
                      href={item.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markSent(item.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                        isSent
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200/80'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                      }`}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{isSent ? 'Resend WhatsApp' : 'Send WhatsApp'}</span>
                    </a>
                  </div>

                  {/* Expandable Message Preview */}
                  {isExpanded && (
                    <pre className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-sans overflow-x-auto">
                      {item.message}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
