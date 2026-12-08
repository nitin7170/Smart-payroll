import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Coins,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  HandCoins,
  IndianRupee,
  Languages,
  ListFilter,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Employee, SalaryAdvance } from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRPlain,
  getTodayISO,
} from '../utils/calculations';
import {
  computeAdvanceLedgerSummary,
  findLockedPayrollForCycle,
  getAdvancePreviousCycleOption,
} from '../services/payrollService';
import {
  exportReportToExcel,
  exportReportToPDF,
  generateAdvanceReceiptPDF,
  shareAdvanceReceipt,
} from '../utils/exports';
import {
  buildBilingualAdvanceText,
  shareTextToWhatsAppOrDevice,
  type DigestLanguage,
} from '../utils/bilingualDigest';
import { UpiPayPanel } from './payroll/UpiPayPanel';

const ADVANCE_REASON_PRESETS = ['Salary Advance', 'Mobile Recharge', 'Food'] as const;
type AdvanceReasonOption = (typeof ADVANCE_REASON_PRESETS)[number] | 'Others';
type AdvanceStatusTab = 'all' | 'active' | 'completed' | 'overdue';

const AVATAR_STYLES = [
  'bg-[#E3F0FF] text-[#1D6CE0] dark:bg-blue-950/70 dark:text-blue-300',
  'bg-[#EFE6FF] text-[#7C3AED] dark:bg-purple-950/70 dark:text-purple-300',
  'bg-[#DDF8E8] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300',
  'bg-[#FFF2D6] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300',
  'bg-[#FFE4EC] text-[#BE123C] dark:bg-rose-950/70 dark:text-rose-300',
];

function formatReadableDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const mon = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

function formatMonthPill(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number);
  if (!y || !m) return yyyymm;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function isAdvanceOverdue(adv: SalaryAdvance, todayISO: string): boolean {
  if (adv.status !== 'active' || adv.outstandingBalance <= 0) return false;
  if (!adv.advanceDate) return false;
  const advTime = new Date(`${adv.advanceDate.slice(0, 10)}T00:00:00`).getTime();
  const todayTime = new Date(`${todayISO}T00:00:00`).getTime();
  if (!Number.isFinite(advTime) || !Number.isFinite(todayTime)) return false;
  const diffDays = (todayTime - advTime) / (1000 * 60 * 60 * 24);
  return diffDays > 30 && adv.recoveredAmount === 0;
}

const AdvanceAvatar: React.FC<{ emp?: Employee; name: string; index: number }> = ({
  emp,
  name,
  index,
}) => {
  const [imgErr, setImgErr] = useState(false);
  const initial = (name || 'E').trim().charAt(0).toUpperCase();

  if (emp?.photoUrl && !imgErr) {
    return (
      <img
        src={emp.photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
      />
    );
  }

  return (
    <div
      className={`w-10 h-10 rounded-full font-display font-extrabold text-sm flex items-center justify-center shrink-0 ${
        AVATAR_STYLES[index % AVATAR_STYLES.length]
      }`}
    >
      {initial}
    </div>
  );
};

export const AdvancesView: React.FC = () => {
  const {
    employees,
    advances,
    payrolls,
    settings,
    currentUserProfile,
    can,
    saveAdvance,
    deleteAdvance,
    getAdminEmailsList,
    notify,
  } = useApp();

  const canManage = can('manage_advances');
  const canDelete = can('delete_records');
  const todayISO = getTodayISO();
  const [receiptShareLang, setReceiptShareLang] = useState<DigestLanguage>('hi');

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  // Filter & UI state
  const [statusTab, setStatusTab] = useState<AdvanceStatusTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedReasonFilter, setSelectedReasonFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Pay New Advance Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [empId, setEmpId] = useState(activeEmployees[0]?.id || '');
  const [advanceDate, setAdvanceDate] = useState(todayISO);
  const [amount, setAmount] = useState<number>(5000);
  const [monthlyRecovery, setMonthlyRecovery] = useState<number>(0);
  const [assignCycleMode, setAssignCycleMode] = useState<'auto' | 'prev_month'>('auto');
  const [reasonOption, setReasonOption] = useState<AdvanceReasonOption>('Salary Advance');
  const [customReason, setCustomReason] = useState('');
  const [repayMode, setRepayMode] = useState<'cash' | 'upi' | 'bank_transfer' | 'payroll_deduction' | 'other'>('cash');
  const [repayRef, setRepayRef] = useState('');

  // Repayment, Edit & Receipt Modal state
  const [repayModal, setRepayModal] = useState<SalaryAdvance | null>(null);
  const [repayAmount, setRepayAmount] = useState(0);
  const [editingAdvance, setEditingAdvance] = useState<SalaryAdvance | null>(null);
  const [editAssignCycleMode, setEditAssignCycleMode] = useState<'auto' | 'prev_month'>('auto');
  const [editReasonOption, setEditReasonOption] = useState<AdvanceReasonOption>('Salary Advance');
  const [editCustomReason, setEditCustomReason] = useState('');
  const [receiptModalAdvance, setReceiptModalAdvance] = useState<SalaryAdvance | null>(null);
  const [deletingAdvance, setDeletingAdvance] = useState<SalaryAdvance | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Dynamic period & department options
  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    advances.forEach((a) => {
      if (a.advanceDate && a.advanceDate.length >= 7) {
        set.add(a.advanceDate.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [advances]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.department && e.department.trim()) set.add(e.department.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  // Overall 4-Part Advance Ledger & KPI Totals
  const ledgerSummary = useMemo(
    () => computeAdvanceLedgerSummary({ advances }),
    [advances]
  );

  const totals = useMemo(() => {
    const issued = ledgerSummary.totalGiven;
    const recovered = ledgerSummary.totalRecovered;
    const outstanding = ledgerSummary.remainingBalance;
    const activeCount = advances.filter((a) => a.status === 'active').length;
    const completedCount = advances.filter((a) => a.status === 'settled').length;
    const overdueCount = advances.filter((a) => isAdvanceOverdue(a, todayISO)).length;
    return { issued, recovered, outstanding, activeCount, completedCount, overdueCount };
  }, [advances, ledgerSummary, todayISO]);

  // Filtered Advances List
  const filteredAdvances = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return advances
      .filter((adv) => {
        const emp = empMap.get(adv.employeeId);
        const overdue = isAdvanceOverdue(adv, todayISO);

        if (statusTab === 'active' && adv.status !== 'active') return false;
        if (statusTab === 'completed' && adv.status !== 'settled') return false;
        if (statusTab === 'overdue' && !overdue) return false;

        if (selectedPeriod !== 'all' && !adv.advanceDate.startsWith(selectedPeriod)) {
          return false;
        }
        if (
          selectedDepartment !== 'all' &&
          (emp?.department || '').trim() !== selectedDepartment
        ) {
          return false;
        }
        if (selectedReasonFilter !== 'all') {
          const reasonLower = (adv.reason || '').trim().toLowerCase();
          if (selectedReasonFilter === 'Others') {
            const isPreset = ADVANCE_REASON_PRESETS.some(
              (p) => p.toLowerCase() === reasonLower
            );
            if (isPreset) return false;
          } else if (reasonLower !== selectedReasonFilter.toLowerCase()) {
            return false;
          }
        }
        if (q) {
          const hay = `${adv.employeeName} ${emp?.fullName || ''} ${emp?.employeeCode || ''} ${emp?.department || ''} ${adv.reason || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.advanceDate.localeCompare(a.advanceDate) || b.clientUpdatedAt - a.clientUpdatedAt);
  }, [
    advances,
    empMap,
    todayISO,
    statusTab,
    selectedPeriod,
    selectedDepartment,
    selectedReasonFilter,
    searchQuery,
  ]);

  // Summary Totals for currently filtered list (4-part ledger)
  const filteredLedger = useMemo(
    () => computeAdvanceLedgerSummary({ advances: filteredAdvances }),
    [filteredAdvances]
  );

  const filteredTotals = useMemo(
    () => ({
      issued: filteredLedger.totalGiven,
      assigned: filteredLedger.assignedToCycle,
      deductedFromSalary: filteredLedger.deductedFromSalary,
      manualRepaid: filteredLedger.manualRepaid,
      recovered: filteredLedger.totalRecovered,
      outstanding: filteredLedger.remainingBalance,
    }),
    [filteredLedger]
  );

  const resolvedReason =
    reasonOption === 'Others' ? customReason.trim() : reasonOption;

  const handleRecordAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    const myEmp = employees.find(
      (item) => item.id === currentUserProfile?.employeeId || item.employeeUid === currentUserProfile?.uid
    );
    const emp = canManage
      ? activeEmployees.find((item) => item.id === (empId || activeEmployees[0]?.id))
      : myEmp;
    if (!emp || amount <= 0 || !resolvedReason) return;

    let targetPayrollStartDate = '';
    let targetPayrollEndDate = '';
    let targetPayrollLabel = '';
    let adjustedInPreviousMonth = false;

    if (canManage && assignCycleMode === 'prev_month') {
      const cycleInfo = getAdvancePreviousCycleOption({
        employee: emp,
        advanceDate,
        settings,
        payrolls,
      });
      if (!cycleInfo.previousCycle) {
        notify('No previous salary cycle found for this employee to adjust against.', 'error');
        return;
      }
      if (cycleInfo.lockedPayroll) {
        notify(
          `Previous cycle (${cycleInfo.previousCycle.shortLabel}) is already ${
            cycleInfo.lockedPayroll.status === 'paid' ? 'Paid' : 'Partially Paid'
          }. Reverse that payout first to assign this advance to the previous month.`,
          'error'
        );
        return;
      }
      targetPayrollStartDate = cycleInfo.previousCycle.startDate;
      targetPayrollEndDate = cycleInfo.previousCycle.endDate;
      targetPayrollLabel = cycleInfo.previousCycle.shortLabel;
      adjustedInPreviousMonth = advanceDate > cycleInfo.previousCycle.endDate;
    }

    const adv: SalaryAdvance = {
      id: `ADV_${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      employeeUid: emp.employeeUid || '',
      advanceDate,
      amount: Math.round(amount * 100) / 100,
      monthlyRecoveryAmount: Math.min(amount, Math.max(0, Math.round(monthlyRecovery * 100) / 100)),
      recoveredAmount: 0,
      outstandingBalance: Math.round(amount * 100) / 100,
      reason: resolvedReason.slice(0, 300),
      status: 'active',
      approvalStatus: canManage ? 'approved' : 'pending',
      approvedBy: canManage ? currentUserProfile?.displayName || 'Admin' : '',
      repaymentHistory: [],
      targetPayrollStartDate,
      targetPayrollEndDate,
      targetPayrollLabel,
      adjustedInPreviousMonth,
      recordedBy: currentUserProfile?.displayName || (canManage ? 'Admin' : emp.fullName),
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };

    await saveAdvance(adv, true);
    setModalOpen(false);
    setMonthlyRecovery(0);
    setAssignCycleMode('auto');
    setReasonOption('Salary Advance');
    setCustomReason('');
    if (canManage) {
      setReceiptModalAdvance(adv);
    }
  };

  const handleApprovalAction = async (adv: SalaryAdvance, decision: 'approved' | 'rejected') => {
    await saveAdvance(
      {
        ...adv,
        approvalStatus: decision,
        approvedBy: currentUserProfile?.displayName || 'Admin',
        status: decision === 'rejected' ? 'settled' : 'active',
        outstandingBalance: decision === 'rejected' ? 0 : adv.outstandingBalance,
        clientUpdatedAt: Date.now(),
      },
      false
    );
  };

  const handleDownloadAdvancePDF = (adv: SalaryAdvance) => {
    const emp = empMap.get(adv.employeeId);
    generateAdvanceReceiptPDF(adv, emp, settings);
    notify(`Advance receipt PDF downloaded for ${emp?.fullName || adv.employeeName}.`, 'success');
  };

  const handleShareAdvance = async (adv: SalaryAdvance, lang?: DigestLanguage) => {
    const emp = empMap.get(adv.employeeId);
    if (lang) {
      const text = buildBilingualAdvanceText({
        advance: adv,
        employee: emp,
        settings,
        lang,
      });
      const res = await shareTextToWhatsAppOrDevice({
        title:
          lang === 'hi'
            ? `वेतन एडवांस रसीद — ${emp?.fullName || adv.employeeName}`
            : `Salary Advance Receipt — ${emp?.fullName || adv.employeeName}`,
        text,
        mobile: emp?.mobile,
      });
      if (res === 'shared') {
        notify(lang === 'hi' ? 'Hindi advance receipt shared.' : 'Advance receipt shared.', 'success');
      } else if (res === 'whatsapp') {
        notify(
          lang === 'hi'
            ? 'Opening WhatsApp with Hindi advance receipt.'
            : 'Opening WhatsApp with English advance receipt.',
          'info'
        );
      } else {
        notify(
          lang === 'hi'
            ? 'Hindi advance receipt copied to clipboard.'
            : 'Advance receipt copied to clipboard.',
          'info'
        );
      }
      return;
    }

    const result = await shareAdvanceReceipt({
      advance: adv,
      employee: emp,
      settings,
    });
    if (result === 'shared_file') {
      notify('Advance PDF receipt shared.', 'success');
    } else if (result === 'shared_text') {
      notify('Advance receipt shared.', 'success');
    } else if (result === 'whatsapp') {
      notify('Opening WhatsApp with advance receipt details.', 'info');
    } else {
      notify('Advance receipt copied to clipboard for sharing.', 'info');
    }
  };

  const buildScheduleExport = () => {
    const periodLabel = selectedPeriod === 'all' ? 'All Periods' : formatMonthPill(selectedPeriod);
    const headers = [
      '#',
      'Employee',
      'Code',
      'Department',
      'Date',
      'Assigned Cycle',
      'Reason',
      'Advance Given',
      'Salary Deducted',
      'Remaining',
      'Status',
    ];
    const rows = filteredAdvances.map((adv, idx) => {
      const emp = empMap.get(adv.employeeId);
      const statusLabel =
        adv.status === 'settled'
          ? 'Completed'
          : isAdvanceOverdue(adv, todayISO)
          ? 'Overdue'
          : 'Active';
      const cycleLabel = adv.adjustedInPreviousMonth && adv.targetPayrollLabel
        ? `Adjusted in Prev Month (${adv.targetPayrollLabel})`
        : adv.targetPayrollLabel || 'Auto';
      return [
        idx + 1,
        emp?.fullName || adv.employeeName,
        emp?.employeeCode || adv.employeeId,
        emp?.department || '—',
        formatDateDDMMYYYY(adv.advanceDate),
        cycleLabel,
        adv.reason || 'Salary Advance',
        formatINRPlain(adv.amount),
        formatINRPlain(adv.recoveredAmount),
        formatINRPlain(adv.outstandingBalance),
        statusLabel,
      ];
    });
    const shareText = [
      `*${settings.businessName}* — Salary Advances & Recovery (${periodLabel})`,
      `Records: ${filteredAdvances.length}`,
      `Advance Given: ${formatINR(filteredTotals.issued)}`,
      `Deducted from Salary: ${formatINR(filteredTotals.deductedFromSalary)}${
        filteredTotals.manualRepaid > 0 ? ` (+ ${formatINR(filteredTotals.manualRepaid)} cash repaid)` : ''
      }`,
      `Remaining Balance: ${formatINR(filteredTotals.outstanding)}`,
    ].join('\n');
    return { periodLabel, headers, rows, shareText };
  };

  const handleExportSchedulePDF = () => {
    const ds = buildScheduleExport();
    exportReportToPDF({
      title: 'Salary Advances & Recovery Report',
      subtitle: `Period: ${ds.periodLabel} · ${filteredAdvances.length} Record(s) · Outstanding: ${formatINRPlain(filteredTotals.outstanding)}`,
      businessName: settings.businessName,
      headers: ds.headers,
      rows: ds.rows,
      fileName: `Salary_Advances_${selectedPeriod}`,
    });
    notify('Salary Advances schedule exported as PDF.', 'success');
  };

  const handleExportScheduleExcel = () => {
    const ds = buildScheduleExport();
    exportReportToExcel({
      sheetName: 'Salary Advances',
      headers: ds.headers,
      rows: ds.rows,
      fileName: `Salary_Advances_${selectedPeriod}`,
    });
    notify('Salary Advances schedule exported as Excel (.xlsx).', 'success');
  };

  const handleShareScheduleSummary = async () => {
    const ds = buildScheduleExport();
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `${settings.businessName} — Salary Advances Summary`,
          text: ds.shareText,
        });
        return;
      }
      await navigator.clipboard.writeText(ds.shareText);
      notify('Advances summary copied to clipboard.', 'info');
    } catch {
      try {
        await navigator.clipboard.writeText(ds.shareText);
        notify('Advances summary copied to clipboard.', 'info');
      } catch {
        notify('Share cancelled.', 'info');
      }
    }
  };

  const handleManualRepayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayModal || repayAmount <= 0) return;
    const applied = Math.min(repayAmount, repayModal.outstandingBalance);
    const recoveredAmount = Math.round((repayModal.recoveredAmount + applied) * 100) / 100;
    const outstandingBalance = Math.max(
      0,
      Math.round((repayModal.outstandingBalance - applied) * 100) / 100
    );
    const newEntry = {
      id: `rep_${Date.now()}`,
      date: todayISO,
      amount: applied,
      mode: repayMode,
      reference: repayRef.trim() || 'Manual recovery',
      recordedBy: currentUserProfile?.displayName || 'Admin',
    };

    await saveAdvance(
      {
        ...repayModal,
        recoveredAmount,
        outstandingBalance,
        status: outstandingBalance <= 0 ? 'settled' : 'active',
        repaymentHistory: [...(repayModal.repaymentHistory || []), newEntry],
        clientUpdatedAt: Date.now(),
      },
      false
    );
    setRepayModal(null);
    setRepayRef('');
  };

  const handleSaveEditAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdvance || editingAdvance.amount <= 0) return;
    const finalEditReason =
      editReasonOption === 'Others' ? editCustomReason.trim() : editReasonOption;
    if (!finalEditReason) return;

    const emp = empMap.get(editingAdvance.employeeId);
    let targetPayrollStartDate = '';
    let targetPayrollEndDate = '';
    let targetPayrollLabel = '';
    let adjustedInPreviousMonth = false;

    if (editAssignCycleMode === 'prev_month') {
      const cycleInfo = emp
        ? getAdvancePreviousCycleOption({
            employee: emp,
            advanceDate: editingAdvance.advanceDate,
            settings,
            payrolls,
          })
        : { currentCycle: null, previousCycle: null, lockedPayroll: null };
      const targetStart = cycleInfo.previousCycle?.startDate || editingAdvance.targetPayrollStartDate || '';
      const targetEnd = cycleInfo.previousCycle?.endDate || editingAdvance.targetPayrollEndDate || '';
      const targetLabel = cycleInfo.previousCycle?.shortLabel || editingAdvance.targetPayrollLabel || '';
      if (!targetEnd) {
        notify('No previous salary cycle found for this employee to adjust against.', 'error');
        return;
      }
      const locked = findLockedPayrollForCycle(editingAdvance.employeeId, targetStart, targetEnd, payrolls);
      if (locked) {
        notify(
          `Previous cycle (${targetLabel}) is already ${
            locked.status === 'paid' ? 'Paid' : 'Partially Paid'
          }. Reverse that payout first to assign this advance to the previous month.`,
          'error'
        );
        return;
      }
      targetPayrollStartDate = targetStart;
      targetPayrollEndDate = targetEnd;
      targetPayrollLabel = targetLabel;
      adjustedInPreviousMonth = editingAdvance.advanceDate > targetEnd;
    }

    const cleanAmount = Math.round(editingAdvance.amount * 100) / 100;
    const cleanMonthly = Math.min(
      cleanAmount,
      Math.max(0, Math.round((Number(editingAdvance.monthlyRecoveryAmount) || 0) * 100) / 100)
    );
    const outstandingBalance = Math.max(
      0,
      Math.round((cleanAmount - editingAdvance.recoveredAmount) * 100) / 100
    );

    await saveAdvance(
      {
        ...editingAdvance,
        amount: cleanAmount,
        monthlyRecoveryAmount: cleanMonthly,
        outstandingBalance,
        reason: finalEditReason.slice(0, 300),
        status: outstandingBalance <= 0 ? 'settled' : 'active',
        targetPayrollStartDate,
        targetPayrollEndDate,
        targetPayrollLabel,
        adjustedInPreviousMonth,
        clientUpdatedAt: Date.now(),
      },
      false
    );
    setEditingAdvance(null);
  };

  const openEditAdvance = (adv: SalaryAdvance) => {
    const trimmed = (adv.reason || '').trim();
    const matchedPreset = ADVANCE_REASON_PRESETS.find(
      (preset) => preset.toLowerCase() === trimmed.toLowerCase()
    );
    if (matchedPreset) {
      setEditReasonOption(matchedPreset);
      setEditCustomReason('');
    } else {
      setEditReasonOption('Others');
      setEditCustomReason(trimmed);
    }
    setEditAssignCycleMode(
      adv.targetPayrollEndDate && adv.adjustedInPreviousMonth ? 'prev_month' : 'auto'
    );
    setEditingAdvance({ ...adv });
  };

  const handleConfirmDeleteAdvance = async () => {
    if (!deletingAdvance || isDeleting) return;
    setIsDeleting(true);
    try {
      const targetId = deletingAdvance.id;
      await deleteAdvance(targetId);
      if (expandedId === targetId) setExpandedId(null);
      if (editingAdvance?.id === targetId) setEditingAdvance(null);
      setDeletingAdvance(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Page Title Header */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-800 shadow-[0_4px_12px_rgba(15,23,42,0.06)] flex items-center justify-center text-[#0F1F3D] dark:text-blue-400 shrink-0">
          <HandCoins className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h1 className="font-display font-extrabold text-lg sm:text-xl text-[#0F1F3D] dark:text-white leading-tight truncate">
            Salary Advances &amp; Recovery
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
            Manage employee salary advances and monthly recoveries
          </p>
        </div>
      </div>

      {/* 4-Part Advance Ledger Pastel KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        {/* 1. Advance Given (Cash / Bank) */}
        <div className="rounded-2xl p-2.5 sm:p-3.5 bg-gradient-to-br from-[#E6FAEE] to-[#D1F5DE] dark:from-emerald-950/60 dark:to-emerald-900/35 border border-[#BEEFD0] dark:border-emerald-800/60 shadow-2xs flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/75 dark:bg-slate-900/70 text-[#15803D] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <HandCoins className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-xs font-bold text-[#14532D] dark:text-emerald-200 leading-tight truncate">
              Advance Given
            </div>
            <div className="font-display font-extrabold text-sm sm:text-xl text-[#0F1F3D] dark:text-white tabular-nums truncate mt-0.5">
              {formatINR(ledgerSummary.totalGiven)}
            </div>
            <div className="text-[9px] sm:text-[10px] font-semibold text-emerald-800/75 dark:text-emerald-300/80 truncate">
              Cash / bank disbursed
            </div>
          </div>
        </div>

        {/* 2. Assigned to Salary Month */}
        <div className="rounded-2xl p-2.5 sm:p-3.5 bg-gradient-to-br from-[#F1ECFF] to-[#E3D8FF] dark:from-indigo-950/60 dark:to-violet-900/35 border border-[#D4C4FF] dark:border-indigo-800/60 shadow-2xs flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/75 dark:bg-slate-900/70 text-[#6D28D9] dark:text-indigo-300 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-xs font-bold text-[#4C1D95] dark:text-indigo-200 leading-tight truncate">
              Assigned to Salary
            </div>
            <div className="font-display font-extrabold text-sm sm:text-xl text-[#0F1F3D] dark:text-white tabular-nums truncate mt-0.5">
              {formatINR(ledgerSummary.assignedToCycle)}
            </div>
            <div className="text-[9px] sm:text-[10px] font-semibold text-indigo-800/80 dark:text-indigo-300/80 truncate">
              {ledgerSummary.assignedPrevMonthCount > 0
                ? `${ledgerSummary.assignedPrevMonthCount} in Prev Mo (${formatINR(ledgerSummary.assignedPrevMonthTotal)})`
                : 'Auto at cycle end'}
            </div>
          </div>
        </div>

        {/* 3. Deducted from Salary */}
        <div className="rounded-2xl p-2.5 sm:p-3.5 bg-gradient-to-br from-[#ECF5FF] to-[#DBEBFD] dark:from-blue-950/60 dark:to-blue-900/35 border border-[#C6DFFE] dark:border-blue-800/60 shadow-2xs flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/75 dark:bg-slate-900/70 text-[#1A85FF] dark:text-blue-400 flex items-center justify-center shrink-0">
            <CalendarCheck2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-xs font-bold text-[#1E3A8A] dark:text-blue-200 leading-tight truncate">
              Deducted from Salary
            </div>
            <div className="font-display font-extrabold text-sm sm:text-xl text-[#0F1F3D] dark:text-white tabular-nums truncate mt-0.5">
              {formatINR(ledgerSummary.deductedFromSalary)}
            </div>
            <div className="text-[9px] sm:text-[10px] font-semibold text-blue-800/75 dark:text-blue-300/80 truncate">
              {ledgerSummary.manualRepaid > 0
                ? `+ ${formatINR(ledgerSummary.manualRepaid)} cash repaid`
                : 'Recovered via payroll'}
            </div>
          </div>
        </div>

        {/* 4. Remaining Advance Balance */}
        <div className="rounded-2xl p-2.5 sm:p-3.5 bg-gradient-to-br from-[#FFF7DE] to-[#FDE9AC] dark:from-amber-950/60 dark:to-amber-900/35 border border-[#F9DC8C] dark:border-amber-800/60 shadow-2xs flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/75 dark:bg-slate-900/70 text-[#B45309] dark:text-amber-400 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] sm:text-xs font-bold text-[#78350F] dark:text-amber-200 leading-tight truncate">
              Remaining Balance
            </div>
            <div className="font-display font-extrabold text-sm sm:text-xl text-[#92400E] dark:text-amber-300 tabular-nums truncate mt-0.5">
              {formatINR(ledgerSummary.remainingBalance)}
            </div>
            <div className="text-[9px] sm:text-[10px] font-semibold text-amber-900/75 dark:text-amber-300/80 truncate">
              {totals.activeCount} active · {totals.completedCount} settled
            </div>
          </div>
        </div>
      </div>

      {/* Status Filter Pill Tabs Row */}
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
        {(
          [
            {
              id: 'all' as AdvanceStatusTab,
              label: `All Advances (${advances.length})`,
              icon: ListFilter,
              iconColor: statusTab === 'all' ? 'text-white' : 'text-[#1A85FF]',
            },
            {
              id: 'active' as AdvanceStatusTab,
              label: `Active (${totals.activeCount})`,
              icon: CheckCircle2,
              iconColor: statusTab === 'active' ? 'text-white' : 'text-[#16A34A]',
            },
            {
              id: 'completed' as AdvanceStatusTab,
              label: `Completed (${totals.completedCount})`,
              icon: CheckCircle2,
              iconColor: statusTab === 'completed' ? 'text-white' : 'text-slate-500',
            },
            {
              id: 'overdue' as AdvanceStatusTab,
              label: `Overdue (${totals.overdueCount})`,
              icon: AlertCircle,
              iconColor: statusTab === 'overdue' ? 'text-white' : 'text-[#DC2626]',
            },
          ]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = statusTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-[0_4px_12px_rgba(0,98,230,0.28)]'
                  : 'bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-800 text-[#0F1F3D] dark:text-slate-200 hover:bg-blue-50/40 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${tab.iconColor}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main White Card: Advances & Recovery Schedule */}
      <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-5 shadow-[0_4px_18px_rgba(15,23,42,0.04)] space-y-3.5">
        {/* Card Header + New Advance CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] dark:bg-blue-950/60 text-[#1A85FF] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white leading-tight truncate">
                Advances &amp; Recovery Schedule
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Employee-wise advance details and monthly recovery plan
              </p>
            </div>
          </div>

          {(canManage || settings.employeePermissions?.canRequestAdvance !== false) && (
            <button
              type="button"
              onClick={() => {
                setEmpId(activeEmployees[0]?.id || '');
                setAdvanceDate(todayISO);
                setAssignCycleMode('auto');
                setModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-full bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-[0_5px_14px_rgba(0,98,230,0.28)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{canManage ? 'New Advance' : 'Request Advance'}</span>
            </button>
          )}
        </div>

        {/* Search + All Periods + Filters Toolbar */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px] flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employee, reason..."
              className="w-full pl-9 pr-3 py-2 min-h-[40px] rounded-2xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-xs text-[#0F1F3D] dark:text-white focus:outline-none focus:border-blue-400"
            />
          </div>

          <div className="relative inline-flex items-center shrink-0">
            <Calendar className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              aria-label="Filter advances by period"
              className="appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-2xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-xs font-bold text-[#0F1F3D] dark:text-white focus:outline-none cursor-pointer"
            >
              <option value="all">All Periods</option>
              {availablePeriods.map((p) => (
                <option key={p} value={p}>
                  {formatMonthPill(p)}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-2xl border text-xs font-bold transition-colors shrink-0 ${
              filtersOpen || selectedDepartment !== 'all' || selectedReasonFilter !== 'all'
                ? 'bg-[#EEF6FF] border-[#1A85FF] text-[#1A85FF] dark:bg-blue-950/60 dark:border-blue-600 dark:text-blue-300'
                : 'bg-[#F8FBFF] dark:bg-slate-800/80 border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
          </button>
        </div>

        {/* Expandable Department & Reason Filter Drawer */}
        {filtersOpen && (
          <div className="p-3 rounded-2xl bg-[#F8FBFF] dark:bg-slate-800/60 border border-[#DCE6F5] dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs items-end">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Department</label>
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-[#0F1F3D] dark:text-white"
              >
                <option value="all">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Reason Category</label>
              <select
                value={selectedReasonFilter}
                onChange={(e) => setSelectedReasonFilter(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-[#0F1F3D] dark:text-white"
              >
                <option value="all">All Reasons</option>
                <option value="Salary Advance">Salary Advance</option>
                <option value="Mobile Recharge">Mobile Recharge</option>
                <option value="Food">Food</option>
                <option value="Others">Others</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDepartment('all');
                setSelectedReasonFilter('all');
                setSelectedPeriod('all');
                setSearchQuery('');
                setStatusTab('all');
              }}
              className="px-3 py-2 rounded-xl border border-[#DCE6F5] dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-[#1A85FF] hover:bg-blue-50 dark:hover:bg-slate-800"
            >
              Reset All Filters
            </button>
          </div>
        )}

        {/* Stacked Advance Cards */}
        <div className="space-y-2.5">
          {filteredAdvances.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-[#DCE6F5] dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
              No salary advances match the selected filters.
            </div>
          ) : (
            filteredAdvances.map((adv, idx) => {
              const emp = empMap.get(adv.employeeId);
              const empName = emp?.fullName || adv.employeeName;
              const empCode = emp?.employeeCode || adv.employeeId;
              const overdue = isAdvanceOverdue(adv, todayISO);
              const isOpen = expandedId === adv.id;

              const statusLabel =
                adv.status === 'settled'
                  ? 'Completed'
                  : overdue
                  ? 'Overdue'
                  : 'Active';
              const statusPillClass =
                adv.status === 'settled'
                  ? 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300'
                  : overdue
                  ? 'bg-[#FFE7EE] text-[#BE123C] dark:bg-rose-950/70 dark:text-rose-300'
                  : 'bg-[#FFF3CC] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300';

              return (
                <div
                  key={adv.id}
                  className="rounded-2xl bg-white dark:bg-slate-900/90 border border-[#E3ECF8] dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden transition-all"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId((prev) => (prev === adv.id ? null : adv.id))}
                    className="w-full p-3 sm:p-4 text-left hover:bg-[#F9FBFF] dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="grid grid-cols-12 gap-2.5 items-center">
                      {/* Left Column: Avatar + Name + Code + Reason Chip */}
                      <div className="col-span-5 sm:col-span-4 flex items-start gap-2.5 min-w-0">
                        <AdvanceAvatar emp={emp} name={empName} index={idx} />
                        <div className="min-w-0">
                          <div className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white truncate">
                            {empName}
                          </div>
                          <div className="font-mono text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                            {empCode}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            {adv.reason && (
                              <span className="inline-block max-w-full truncate px-2 py-0.5 rounded-md bg-[#EAF3FF] dark:bg-blue-950/60 text-[#1D5FD1] dark:text-blue-300 text-[10px] font-bold">
                                {adv.reason}
                              </span>
                            )}
                            {adv.adjustedInPreviousMonth && (
                              <span className="inline-block max-w-full truncate px-2 py-0.5 rounded-md bg-[#EFE9FF] dark:bg-indigo-950/70 text-[#5B21B6] dark:text-indigo-300 border border-[#D8C8FF] dark:border-indigo-800 text-[9px] font-extrabold">
                                Adjusted in Prev Month{adv.targetPayrollLabel ? ` · ${adv.targetPayrollLabel}` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Middle Column: Date, Advance Amount, Monthly Recovery */}
                      <div className="col-span-4 sm:col-span-4 space-y-1.5 border-l border-slate-100 dark:border-slate-800 pl-2.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 font-semibold truncate">
                          <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{formatReadableDate(adv.advanceDate)}</span>
                        </div>
                        <div className="flex items-start gap-1.5">
                          <IndianRupee className="w-3 h-3 text-[#1A85FF] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 leading-none">
                              Advance Amount
                            </div>
                            <div className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white tabular-nums leading-tight mt-0.5 truncate">
                              {formatINR(adv.amount)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-start gap-1.5">
                          <RefreshCw className="w-3 h-3 text-[#1A85FF] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 leading-none">
                              Monthly Recovery
                            </div>
                            <div className="font-display font-bold text-[10px] sm:text-xs text-[#0F1F3D] dark:text-slate-200 tabular-nums leading-tight mt-0.5 truncate">
                              {formatINR(adv.monthlyRecoveryAmount)} / month
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right Column: Status + Recovered + Outstanding Highlight Box + Chevron */}
                      <div className="col-span-3 sm:col-span-4 flex items-center justify-between gap-1.5 border-l border-slate-100 dark:border-slate-800 pl-2.5 min-w-0">
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${statusPillClass}`}
                          >
                            {statusLabel}
                          </span>
                          <div>
                            <div className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 leading-none">
                              Recovered
                            </div>
                            <div className="font-display font-extrabold text-[11px] sm:text-xs text-[#0F1F3D] dark:text-white tabular-nums mt-0.5 truncate">
                              {formatINR(adv.recoveredAmount)}
                            </div>
                          </div>
                          <div
                            className={`rounded-xl px-2 py-1 ${
                              adv.outstandingBalance > 0
                                ? 'bg-[#FFF0F3] dark:bg-rose-950/50'
                                : 'bg-[#E6FAEE] dark:bg-emerald-950/50'
                            }`}
                          >
                            <div
                              className={`text-[9px] sm:text-[10px] font-bold leading-none ${
                                adv.outstandingBalance > 0
                                  ? 'text-[#BE123C] dark:text-rose-300'
                                  : 'text-[#117A37] dark:text-emerald-300'
                              }`}
                            >
                              Outstanding
                            </div>
                            <div
                              className={`font-display font-extrabold text-[11px] sm:text-sm tabular-nums leading-tight mt-0.5 truncate ${
                                adv.outstandingBalance > 0
                                  ? 'text-[#BE123C] dark:text-rose-300'
                                  : 'text-[#117A37] dark:text-emerald-300'
                              }`}
                            >
                              {formatINR(adv.outstandingBalance)}
                            </div>
                          </div>
                        </div>

                        <ChevronRight
                          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                            isOpen ? 'rotate-90' : ''
                          }`}
                        />
                      </div>
                    </div>
                  </button>

                  {/* Expanded Action & Metadata Bar */}
                  {isOpen && (
                    <div className="px-3.5 sm:px-4 py-3 bg-[#F8FBFF] dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {emp?.department ? `${emp.department} · ` : ''}
                          Recorded by{' '}
                          <strong className="text-[#0F1F3D] dark:text-slate-200">
                            {adv.recordedBy || 'Admin'}
                          </strong>
                          {' · '}
                          Salary Cycle:{' '}
                          <strong className="text-indigo-700 dark:text-indigo-300">
                            {adv.adjustedInPreviousMonth && adv.targetPayrollLabel
                              ? `Adjusted in Prev Month (${adv.targetPayrollLabel})`
                              : adv.targetPayrollLabel || 'Auto (Same / Next Unpaid)'}
                          </strong>
                        </div>
                        {adv.status === 'settled' && (
                          <span className="text-[11px] font-bold text-[#117A37] dark:text-emerald-400">
                            Fully Settled
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {/* Download PDF & Share Receipt Actions (always available) */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownloadAdvancePDF(adv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#CFE0F7] dark:border-slate-700 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 font-bold shadow-2xs"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleShareAdvance(adv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white hover:opacity-95 font-bold shadow-2xs"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Share (EN)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleShareAdvance(adv, 'hi')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E2FDE9] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:opacity-95 font-bold shadow-2xs"
                          >
                            <Languages className="w-3.5 h-3.5" />
                            <span>हिंदी WhatsApp</span>
                          </button>
                        </div>

                        {/* Admin Management Actions (Active edit/recovery + Delete for all statuses) */}
                        {((canManage && adv.status === 'active') || canDelete) && (
                          <div className="flex flex-wrap items-center gap-2">
                            {canManage && adv.status === 'active' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditAdvance(adv)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white hover:bg-blue-50/50 font-bold"
                                >
                                  <Edit3 className="w-3.5 h-3.5 text-[#1A85FF]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRepayModal(adv);
                                    setRepayAmount(
                                      Math.min(
                                        adv.monthlyRecoveryAmount || adv.outstandingBalance,
                                        adv.outstandingBalance
                                      )
                                    );
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16A34A] text-white hover:bg-[#15803D] font-bold shadow-2xs"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Record Recovery</span>
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeletingAdvance(adv)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-[#BE123C] dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/80 font-bold transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Approval Controls for Employee-Requested Advances */}
                      {canManage && adv.approvalStatus === 'pending' && (
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            Pending Approval — Employee Advance Request
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleApprovalAction(adv, 'approved')}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                            >
                              Approve Advance
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleApprovalAction(adv, 'rejected')}
                              className="px-3 py-1.5 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Itemized Repayment History */}
                      {adv.repaymentHistory && adv.repaymentHistory.length > 0 && (
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700 space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Repayment History ({adv.repaymentHistory.length})
                          </div>
                          <div className="space-y-1">
                            {adv.repaymentHistory.map((rep) => (
                              <div
                                key={rep.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 text-[11px]"
                              >
                                <span className="text-slate-600 dark:text-slate-300">
                                  {formatReadableDate(rep.date)} · {rep.mode.replace('_', ' ').toUpperCase()}
                                  {rep.reference ? ` (${rep.reference})` : ''}
                                </span>
                                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                  -{formatINR(rep.amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Summary Footer Strip (4-Part Ledger) */}
        <div className="rounded-2xl bg-[#F7FAFF] dark:bg-slate-800/70 border border-[#E3ECF8] dark:border-slate-700/80 px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#1A85FF] shrink-0" />
            <span className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white">
              Ledger Summary
            </span>
          </div>

          <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:max-w-2xl">
            <div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                Advance Given
              </div>
              <div className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white tabular-nums">
                {formatINR(filteredTotals.issued)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold">
                Assigned to Salary
              </div>
              <div className="font-display font-extrabold text-xs sm:text-sm text-indigo-700 dark:text-indigo-300 tabular-nums">
                {formatINR(filteredTotals.assigned)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                Salary Deducted
              </div>
              <div className="font-display font-extrabold text-xs sm:text-sm text-[#16A34A] dark:text-emerald-400 tabular-nums">
                {formatINR(filteredTotals.deductedFromSalary)}
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-[10px] text-[#BE123C] dark:text-rose-300 font-semibold">
                Remaining
              </div>
              <div className="font-display font-extrabold text-xs sm:text-sm text-[#BE123C] dark:text-rose-400 tabular-nums">
                {formatINR(filteredTotals.outstanding)}
              </div>
            </div>
          </div>
        </div>

        {/* Schedule Export & Share Bar */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleExportSchedulePDF}
            className="min-h-[42px] px-2.5 py-2 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(0,98,230,0.22)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportScheduleExcel}
            className="min-h-[42px] px-2.5 py-2 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(22,163,74,0.22)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShareScheduleSummary()}
            className="min-h-[42px] px-2.5 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs hover:bg-blue-50/50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
            <span>Share</span>
          </button>
        </div>
      </div>

      {/* Pay Salary Advance Modal */}
      {modalOpen && (() => {
        const selectedEmp = activeEmployees.find(
          (item) => item.id === (empId || activeEmployees[0]?.id)
        );
        const selectedEmpOutstanding = selectedEmp
          ? advances
              .filter((a) => a.employeeId === selectedEmp.id && a.status === 'active')
              .reduce((sum, a) => sum + a.outstandingBalance, 0)
          : 0;
        const createPrevCycleInfo = selectedEmp
          ? getAdvancePreviousCycleOption({
              employee: selectedEmp,
              advanceDate,
              settings,
              payrolls,
            })
          : { currentCycle: null, previousCycle: null, lockedPayroll: null };
        const quickAmounts = [500, 1000, 2000, 5000, 10000];

        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-24 sm:p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-3xl w-full max-w-md max-h-[86vh] overflow-hidden shadow-2xl flex flex-col">
              {/* Vibrant Blue Gradient Header */}
              <div className="bg-gradient-to-r from-[#1A85FF] to-[#0062E6] px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs text-white flex items-center justify-center shrink-0">
                    <HandCoins className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-extrabold text-base text-white leading-tight truncate">
                      Pay Salary Advance
                    </h3>
                    <p className="text-[11px] text-blue-100 truncate">
                      Disburse instant advance &amp; track recovery
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <form
                onSubmit={handleRecordAdvance}
                className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto flex-1"
              >
                {/* Employee Selector + Mini Financial Preview */}
                <div className="rounded-2xl bg-[#F4F9FF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700/80 p-3.5 space-y-2.5">
                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1.5">
                      <User className="w-3.5 h-3.5 text-[#1A85FF]" />
                      <span>Select Employee *</span>
                    </label>
                    <div className="relative flex items-center">
                      <select
                        value={empId}
                        onChange={(e) => setEmpId(e.target.value)}
                        className="w-full appearance-none pl-3.5 pr-9 py-2.5 text-sm font-bold border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1A85FF]"
                      >
                        {activeEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.employeeCode} — {emp.fullName}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3" />
                    </div>
                  </div>

                  {selectedEmp && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-blue-100/80 dark:border-slate-700/70">
                      <div className="flex items-center gap-2 min-w-0">
                        <AdvanceAvatar emp={selectedEmp} name={selectedEmp.fullName} index={0} />
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-[#0F1F3D] dark:text-white truncate">
                            {selectedEmp.department || selectedEmp.designation || 'Staff Member'}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Salary: <strong className="tabular-nums text-slate-700 dark:text-slate-300">{formatINR(selectedEmp.monthlySalary)}/mo</strong>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          Current Due
                        </div>
                        <div
                          className={`font-display font-extrabold text-xs tabular-nums ${
                            selectedEmpOutstanding > 0
                              ? 'text-[#BE123C] dark:text-rose-400'
                              : 'text-[#16A34A] dark:text-emerald-400'
                          }`}
                        >
                          {formatINR(selectedEmpOutstanding)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Date & Amount Inputs + Quick Amount Chips */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="flex items-center gap-1 text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                        <Calendar className="w-3.5 h-3.5 text-[#1A85FF]" />
                        <span>Payment Date *</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={advanceDate}
                        onChange={(e) => setAdvanceDate(e.target.value)}
                        className="w-full px-3 py-2.5 min-h-[42px] font-mono text-xs font-bold border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1A85FF]"
                      />
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                        <IndianRupee className="w-3.5 h-3.5 text-[#16A34A]" />
                        <span>Amount (₹) *</span>
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={amount === 0 ? '' : amount}
                        onChange={(e) => setAmount(e.target.value === '' ? 0 : Number(e.target.value))}
                        placeholder="0"
                        className="w-full px-3 py-2.5 min-h-[42px] font-display font-extrabold text-sm tabular-nums border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#16A34A]"
                      />
                    </div>
                  </div>

                  {/* Quick Tap Amount Presets */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {quickAmounts.map((preset) => {
                      const active = amount === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAmount(preset)}
                          className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0 transition-all ${
                            active
                              ? 'bg-[#1A85FF] text-white shadow-xs'
                              : 'bg-[#EEF5FF] dark:bg-slate-800 text-[#1D4ED8] dark:text-blue-300 border border-[#D4E6FF] dark:border-slate-700 hover:bg-[#DFEEFF]'
                          }`}
                        >
                          {formatINR(preset)}
                        </button>
                      );
                    })}
                  </div>
                  {/* Optional Monthly Recovery Cap */}
                  <div>
                    <label className="flex items-center justify-between text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                      <span>Monthly Recovery Cap (Optional)</span>
                      {amount > 0 && monthlyRecovery > 0 && monthlyRecovery < amount ? (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400">
                          Split across ~{Math.ceil(amount / monthlyRecovery)} months
                        </span>
                      ) : (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          Full adjustment in target cycle
                        </span>
                      )}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={amount || undefined}
                      value={monthlyRecovery === 0 ? '' : monthlyRecovery}
                      onChange={(e) =>
                        setMonthlyRecovery(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))
                      }
                      placeholder="Leave blank to deduct full advance in target month"
                      className="w-full px-3 py-2 min-h-[40px] font-display font-bold text-xs tabular-nums border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
                    />
                  </div>

                  {/* Adjust Against Salary Cycle (Same / Next Unpaid vs Previous Month) */}
                  {canManage && selectedEmp && (
                    <div className="rounded-2xl bg-[#F5F3FF] dark:bg-indigo-950/30 border border-[#DDD6FE] dark:border-indigo-800/60 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#4C1D95] dark:text-indigo-200">
                          Adjust Against Salary Month
                        </span>
                        <span className="text-[10px] font-semibold text-indigo-700/80 dark:text-indigo-300">
                          Keeps real payment date
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setAssignCycleMode('auto')}
                          className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                            assignCycleMode === 'auto'
                              ? 'bg-[#1A85FF] border-[#1A85FF] text-white shadow-xs'
                              : 'bg-white dark:bg-slate-900 border-[#D4C4FF] dark:border-indigo-800 text-[#0F1F3D] dark:text-slate-200'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold leading-tight">Auto (Current)</div>
                          <div
                            className={`text-[9px] mt-0.5 truncate ${
                              assignCycleMode === 'auto'
                                ? 'text-blue-100'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {createPrevCycleInfo.currentCycle?.shortLabel || 'Same / next unpaid'}
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={!createPrevCycleInfo.previousCycle || Boolean(createPrevCycleInfo.lockedPayroll)}
                          onClick={() => setAssignCycleMode('prev_month')}
                          className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                            assignCycleMode === 'prev_month' && !createPrevCycleInfo.lockedPayroll
                              ? 'bg-[#6D28D9] border-[#6D28D9] text-white shadow-xs'
                              : !createPrevCycleInfo.previousCycle || createPrevCycleInfo.lockedPayroll
                              ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-400 cursor-not-allowed'
                              : 'bg-white dark:bg-slate-900 border-[#D4C4FF] dark:border-indigo-800 text-[#0F1F3D] dark:text-slate-200'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold leading-tight flex items-center gap-1">
                            {createPrevCycleInfo.lockedPayroll && <Lock className="w-3 h-3 shrink-0" />}
                            <span>Previous Month</span>
                          </div>
                          <div
                            className={`text-[9px] mt-0.5 truncate ${
                              assignCycleMode === 'prev_month' && !createPrevCycleInfo.lockedPayroll
                                ? 'text-purple-100'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {createPrevCycleInfo.previousCycle
                              ? createPrevCycleInfo.lockedPayroll
                                ? `Locked (${createPrevCycleInfo.lockedPayroll.status === 'paid' ? 'Paid' : 'Partial'})`
                                : createPrevCycleInfo.previousCycle.shortLabel
                              : 'No prior cycle'}
                          </div>
                        </button>
                      </div>
                      {createPrevCycleInfo.lockedPayroll && createPrevCycleInfo.previousCycle && (
                        <div className="flex items-start gap-1.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl px-2.5 py-1.5">
                          <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                          <span>
                            {createPrevCycleInfo.previousCycle.shortLabel} is already{' '}
                            {createPrevCycleInfo.lockedPayroll.status === 'paid' ? 'Paid' : 'Partially Paid'}. Reverse that payout in Payroll first to settle this advance in the previous month.
                          </span>
                        </div>
                      )}
                      {assignCycleMode === 'prev_month' &&
                        createPrevCycleInfo.previousCycle &&
                        !createPrevCycleInfo.lockedPayroll && (
                          <div className="text-[10px] font-semibold text-indigo-800 dark:text-indigo-200">
                            Will keep real payment date ({formatReadableDate(advanceDate)}) with{' '}
                            <strong>Adjusted in Prev Month</strong> tag and deduct in{' '}
                            <strong>{createPrevCycleInfo.previousCycle.shortLabel}</strong>.
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* Remarks / Reason Dropdown + Conditional Specify Input */}
                <div className="space-y-2.5">
                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                      <Tag className="w-3.5 h-3.5 text-[#7C3AED]" />
                      <span>Remarks / Reason *</span>
                    </label>
                    <div className="relative flex items-center">
                      <select
                        value={reasonOption}
                        onChange={(e) => setReasonOption(e.target.value as AdvanceReasonOption)}
                        className="w-full appearance-none pl-3.5 pr-9 py-2.5 min-h-[42px] text-sm font-bold border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1A85FF]"
                      >
                        <option value="Salary Advance">Salary Advance</option>
                        <option value="Mobile Recharge">Mobile Recharge</option>
                        <option value="Food">Food</option>
                        <option value="Others">Others (Specify)</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3" />
                    </div>
                  </div>
                  {reasonOption === 'Others' && (
                    <div className="rounded-2xl bg-[#F6F2FF] dark:bg-purple-950/35 border border-[#DFCEFF] dark:border-purple-800/60 p-3">
                      <label className="block text-[11px] font-bold text-[#6D28D9] dark:text-purple-300 mb-1">
                        Specify Reason *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={300}
                        value={customReason}
                        onChange={(e) => setCustomReason(e.target.value)}
                        placeholder="Enter reason (e.g., Medical, Travel, Festival)..."
                        className="w-full px-3 py-2 text-xs font-medium border border-[#D4BFFF] dark:border-purple-700 rounded-xl bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-[#7C3AED]"
                      />
                    </div>
                  )}
                </div>

                {/* Direct UPI Online Pay Panel */}
                <UpiPayPanel
                  compact
                  employee={selectedEmp}
                  payeeName={selectedEmp?.fullName || 'Employee'}
                  amount={Number(amount) || 0}
                  note={resolvedReason || 'Salary Advance'}
                />

                {/* Vibrant Action Buttons */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 shadow-[0_6px_16px_rgba(22,163,74,0.3)] hover:opacity-95 active:scale-[0.98] transition-all"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{amount > 0 ? `Pay ${formatINR(amount)}` : 'Pay Advance'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Manual Repayment Modal */}
      {repayModal && (
        <div className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl">
            <div className="bg-gradient-to-r from-[#16A34A] to-[#0E873B] px-5 py-4 flex items-center justify-between gap-2 text-white">
              <div className="min-w-0">
                <h3 className="font-display font-extrabold text-base leading-tight">
                  Record Recovery
                </h3>
                <p className="text-[11px] text-emerald-100 truncate mt-0.5">
                  {repayModal.employeeName} · Due {formatINR(repayModal.outstandingBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRepayModal(null)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleManualRepayment} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                  Recovery Amount (₹)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={repayModal.outstandingBalance}
                  value={repayAmount === 0 ? '' : repayAmount}
                  onChange={(e) =>
                    setRepayAmount(e.target.value === '' ? 0 : Number(e.target.value))
                  }
                  className="w-full px-3.5 py-2.5 font-display font-extrabold text-base tabular-nums border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                    Recovery Mode
                  </label>
                  <select
                    value={repayMode}
                    onChange={(e) => setRepayMode(e.target.value as typeof repayMode)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#CFE0F7] dark:border-slate-700 bg-[#F8FBFF] dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="payroll_deduction">Payroll Deduction</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                    Reference / Note
                  </label>
                  <input
                    type="text"
                    value={repayRef}
                    onChange={(e) => setRepayRef(e.target.value)}
                    placeholder="Optional UTR / remark"
                    className="w-full px-2.5 py-2 rounded-xl border border-[#CFE0F7] dark:border-slate-700 bg-[#F8FBFF] dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRepayModal(null)}
                  className="min-h-[42px] px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white font-extrabold shadow-md hover:opacity-95"
                >
                  Apply Recovery
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Salary Advance Modal */}
      {editingAdvance && (
        <div className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-24 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-3xl w-full max-w-md max-h-[86vh] overflow-hidden shadow-2xl flex flex-col">
            <div className="bg-gradient-to-r from-[#1A85FF] to-[#0062E6] px-5 py-4 flex items-center justify-between gap-3 text-white shrink-0">
              <div className="min-w-0">
                <h3 className="font-display font-extrabold text-base leading-tight">
                  Edit Salary Advance
                </h3>
                <p className="text-[11px] text-blue-100 truncate mt-0.5">
                  {editingAdvance.employeeName} (
                  {empMap.get(editingAdvance.employeeId)?.employeeCode || editingAdvance.employeeId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAdvance(null)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditAdvance} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                    Advance Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={editingAdvance.advanceDate}
                    onChange={(e) =>
                      setEditingAdvance({ ...editingAdvance, advanceDate: e.target.value })
                    }
                    className="w-full px-3 py-2.5 font-mono font-bold border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                    Advance Amount (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={Math.max(1, editingAdvance.recoveredAmount)}
                    value={editingAdvance.amount === 0 ? '' : editingAdvance.amount}
                    onChange={(e) =>
                      setEditingAdvance({
                        ...editingAdvance,
                        amount: e.target.value === '' ? 0 : Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2.5 font-display font-extrabold text-sm tabular-nums border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
                  />
                </div>
              </div>
              <div className="rounded-2xl bg-[#FFF8E6] dark:bg-amber-950/35 border border-[#FCE1A0] dark:border-amber-800/60 p-3 space-y-1.5">
                <label className="block text-[11px] font-bold text-[#92400E] dark:text-amber-200">
                  Suggested Monthly Recovery (₹ — Reference Only)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={editingAdvance.amount}
                  value={editingAdvance.monthlyRecoveryAmount}
                  onChange={(e) =>
                    setEditingAdvance({
                      ...editingAdvance,
                      monthlyRecoveryAmount: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 font-mono font-bold border border-[#F5D27D] dark:border-amber-700 rounded-xl bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white"
                />
                <p className="text-[11px] text-amber-900/80 dark:text-amber-300">
                  Recovered: <strong>{formatINR(editingAdvance.recoveredAmount)}</strong> · New Outstanding:{' '}
                  <strong>
                    {formatINR(Math.max(0, editingAdvance.amount - editingAdvance.recoveredAmount))}
                  </strong>
                </p>
              </div>
              {(() => {
                const editEmp = empMap.get(editingAdvance.employeeId);
                const editCycleInfo = editEmp
                  ? getAdvancePreviousCycleOption({
                      employee: editEmp,
                      advanceDate: editingAdvance.advanceDate,
                      settings,
                      payrolls,
                    })
                  : { currentCycle: null, previousCycle: null, lockedPayroll: null };
                return (
                  <div className="rounded-2xl bg-[#F5F3FF] dark:bg-indigo-950/30 border border-[#DDD6FE] dark:border-indigo-800/60 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[#4C1D95] dark:text-indigo-200">
                        Adjust Against Salary Month
                      </span>
                      <span className="text-[10px] font-semibold text-indigo-700/80 dark:text-indigo-300">
                        Keeps real payment date
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditAssignCycleMode('auto')}
                        className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                          editAssignCycleMode === 'auto'
                            ? 'bg-[#1A85FF] border-[#1A85FF] text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 border-[#D4C4FF] dark:border-indigo-800 text-[#0F1F3D] dark:text-slate-200'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold leading-tight">Auto (Current)</div>
                        <div
                          className={`text-[9px] mt-0.5 truncate ${
                            editAssignCycleMode === 'auto'
                              ? 'text-blue-100'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {editCycleInfo.currentCycle?.shortLabel || 'Same / next unpaid'}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={!editCycleInfo.previousCycle || Boolean(editCycleInfo.lockedPayroll)}
                        onClick={() => setEditAssignCycleMode('prev_month')}
                        className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                          editAssignCycleMode === 'prev_month' && !editCycleInfo.lockedPayroll
                            ? 'bg-[#6D28D9] border-[#6D28D9] text-white shadow-xs'
                            : !editCycleInfo.previousCycle || editCycleInfo.lockedPayroll
                            ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-400 cursor-not-allowed'
                            : 'bg-white dark:bg-slate-900 border-[#D4C4FF] dark:border-indigo-800 text-[#0F1F3D] dark:text-slate-200'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold leading-tight flex items-center gap-1">
                          {editCycleInfo.lockedPayroll && <Lock className="w-3 h-3 shrink-0" />}
                          <span>Previous Month</span>
                        </div>
                        <div
                          className={`text-[9px] mt-0.5 truncate ${
                            editAssignCycleMode === 'prev_month' && !editCycleInfo.lockedPayroll
                              ? 'text-purple-100'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {editCycleInfo.previousCycle
                            ? editCycleInfo.lockedPayroll
                              ? `Locked (${editCycleInfo.lockedPayroll.status === 'paid' ? 'Paid' : 'Partial'})`
                              : editCycleInfo.previousCycle.shortLabel
                            : 'No prior cycle'}
                        </div>
                      </button>
                    </div>
                    {editCycleInfo.lockedPayroll && editCycleInfo.previousCycle && (
                      <div className="flex items-start gap-1.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl px-2.5 py-1.5">
                        <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                        <span>
                          {editCycleInfo.previousCycle.shortLabel} is already{' '}
                          {editCycleInfo.lockedPayroll.status === 'paid' ? 'Paid' : 'Partially Paid'}. Reverse that payout first to assign this advance to the previous month.
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 mb-1">
                    Remarks / Reason *
                  </label>
                  <div className="relative flex items-center">
                    <select
                      value={editReasonOption}
                      onChange={(e) => setEditReasonOption(e.target.value as AdvanceReasonOption)}
                      className="w-full appearance-none pl-3.5 pr-9 py-2.5 text-sm font-bold border border-[#CFE0F7] dark:border-slate-700 rounded-xl bg-[#F8FBFF] dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
                    >
                      <option value="Salary Advance">Salary Advance</option>
                      <option value="Mobile Recharge">Mobile Recharge</option>
                      <option value="Food">Food</option>
                      <option value="Others">Others (Specify)</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3" />
                  </div>
                </div>
                {editReasonOption === 'Others' && (
                  <div className="rounded-2xl bg-[#F6F2FF] dark:bg-purple-950/35 border border-[#DFCEFF] dark:border-purple-800/60 p-3">
                    <label className="block text-[11px] font-bold text-[#6D28D9] dark:text-purple-300 mb-1">
                      Specify Reason *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={300}
                      value={editCustomReason}
                      onChange={(e) => setEditCustomReason(e.target.value)}
                      placeholder="Enter custom reason..."
                      className="w-full px-3 py-2 border border-[#D4BFFF] dark:border-purple-700 rounded-xl bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white"
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingAdvance(null)}
                  className="min-h-[42px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white font-extrabold shadow-md hover:opacity-95"
                >
                  Save Changes
                </button>
              </div>
              {canDelete && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      const target = editingAdvance;
                      setEditingAdvance(null);
                      setDeletingAdvance(target);
                    }}
                    className="w-full min-h-[40px] px-4 py-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-[#BE123C] dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete This Advance Entry</span>
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Delete Advance Confirmation Modal */}
      {deletingAdvance && (() => {
        const delEmp = empMap.get(deletingAdvance.employeeId);
        return (
          <div className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl">
              <div className="bg-gradient-to-r from-[#E11D48] to-[#BE123C] px-5 py-4 flex items-center justify-between gap-2 text-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-extrabold text-base leading-tight truncate">
                      Delete Advance Entry
                    </h3>
                    <p className="text-[11px] text-rose-100 truncate mt-0.5">
                      This action cannot be undone
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeletingAdvance(null)}
                  aria-label="Close delete confirmation"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="rounded-2xl bg-[#FFF5F7] dark:bg-rose-950/35 border border-rose-200/80 dark:border-rose-900/60 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Employee</span>
                    <span className="font-bold text-[#0F1F3D] dark:text-white text-right truncate">
                      {delEmp?.fullName || deletingAdvance.employeeName}
                      {delEmp?.employeeCode ? ` (${delEmp.employeeCode})` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rose-200/50 dark:border-rose-900/50">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Date</span>
                    <span className="font-semibold text-[#0F1F3D] dark:text-slate-200 tabular-nums">
                      {formatReadableDate(deletingAdvance.advanceDate)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rose-200/50 dark:border-rose-900/50">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Amount</span>
                    <span className="font-display font-extrabold text-sm text-[#BE123C] dark:text-rose-300 tabular-nums">
                      {formatINR(deletingAdvance.amount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rose-200/50 dark:border-rose-900/50">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Reason</span>
                    <span className="font-semibold text-[#0F1F3D] dark:text-slate-200 truncate max-w-[60%]">
                      {deletingAdvance.reason || 'Salary Advance'}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {deletingAdvance.recoveredAmount > 0
                    ? `Note: ${formatINR(deletingAdvance.recoveredAmount)} has already been marked recovered on this entry. Deleting it removes the record permanently from this device and cloud storage, and recalculates any draft payrolls.`
                    : 'Deleting this entry permanently removes it from this device and cloud storage, and recalculates any draft payroll deductions for this employee.'}
                </p>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setDeletingAdvance(null)}
                    className="min-h-[42px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => void handleConfirmDeleteAdvance()}
                    className="min-h-[42px] px-4 py-2 rounded-2xl bg-gradient-to-r from-[#E11D48] to-[#BE123C] text-white font-extrabold shadow-md hover:opacity-95 disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeleting ? 'Deleting...' : 'Delete Entry'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Post-Payment Advance Receipt Modal (Immediate Download & Share) */}
      {receiptModalAdvance && (() => {
        const receiptEmp = empMap.get(receiptModalAdvance.employeeId);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3 pb-24 sm:p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 rounded-[26px] border border-[#CFE0F7] dark:border-slate-800 max-w-md w-full shadow-2xl overflow-hidden my-auto">
              {/* Emerald Confirmation Header */}
              <div className="relative bg-gradient-to-r from-[#10B981] via-[#16A34A] to-[#059669] px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-white/20 border border-white/30 backdrop-blur-sm flex items-center justify-center text-white shrink-0 shadow-sm">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-extrabold text-[17px] leading-tight text-white truncate">
                      Advance Payment Recorded
                    </h3>
                    <p className="text-[11px] font-medium text-emerald-50/90 mt-0.5 truncate">
                      Download PDF receipt or share immediately
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptModalAdvance(null)}
                  aria-label="Close receipt modal"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                {/* Highlighted Amount Paid Banner */}
                <div className="rounded-2xl bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5] dark:from-emerald-950/50 dark:to-emerald-900/30 border border-[#A7F3D0] dark:border-emerald-800/60 px-4 py-3.5 text-center">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#047857] dark:text-emerald-300">
                    Advance Amount Paid
                  </p>
                  <p className="font-display font-extrabold text-3xl text-[#065F46] dark:text-emerald-200 tabular-nums mt-0.5">
                    {formatINR(receiptModalAdvance.amount)}
                  </p>
                </div>

                {/* Advance Details Card */}
                <div className="rounded-2xl bg-[#F8FBFF] dark:bg-slate-800/60 border border-[#DCE8FA] dark:border-slate-700/80 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#64748B] dark:text-slate-400 font-medium">Employee</span>
                    <span className="font-bold text-[#0F1F3D] dark:text-white text-right truncate">
                      {receiptEmp?.fullName || receiptModalAdvance.employeeName}
                      {receiptEmp?.employeeCode ? ` (${receiptEmp.employeeCode})` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E6EFFC] dark:border-slate-700/60">
                    <span className="text-[#64748B] dark:text-slate-400 font-medium">Payment Date</span>
                    <span className="font-bold text-[#0F1F3D] dark:text-slate-100">
                      {formatDateDDMMYYYY(receiptModalAdvance.advanceDate)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E6EFFC] dark:border-slate-700/60">
                    <span className="text-[#64748B] dark:text-slate-400 font-medium">Reason / Remarks</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EBF3FF] dark:bg-blue-950/60 text-[#1D6CE0] dark:text-blue-300 font-bold max-w-[60%] truncate">
                      {receiptModalAdvance.reason || 'Salary Advance'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E6EFFC] dark:border-slate-700/60">
                    <span className="text-[#64748B] dark:text-slate-400 font-medium">Voucher Ref</span>
                    <span className="font-mono font-semibold text-[#334155] dark:text-slate-300 text-[11px]">
                      {receiptModalAdvance.id}
                    </span>
                  </div>
                </div>

                {/* WhatsApp Language Selector (EN / हिंदी) */}
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 px-3 py-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <Languages className="w-3.5 h-3.5 text-[#1A85FF]" />
                    <span>WhatsApp Language</span>
                  </div>
                  <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setReceiptShareLang('en')}
                      className={`px-2.5 py-1 rounded-lg transition ${
                        receiptShareLang === 'en'
                          ? 'bg-[#1A85FF] text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiptShareLang('hi')}
                      className={`px-2.5 py-1 rounded-lg transition ${
                        receiptShareLang === 'hi'
                          ? 'bg-[#16A34A] text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      हिंदी
                    </button>
                  </div>
                </div>

                {/* Download & Share Action Buttons */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadAdvancePDF(receiptModalAdvance)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] hover:from-[#1D4ED8] hover:to-[#1E40AF] text-white text-xs font-extrabold shadow-md shadow-blue-600/20 active:scale-[0.98] transition"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Download PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareAdvance(receiptModalAdvance, receiptShareLang)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#059669] hover:from-[#15803D] hover:to-[#047857] text-white text-xs font-extrabold shadow-md shadow-emerald-600/20 active:scale-[0.98] transition"
                  >
                    <Share2 className="w-4 h-4 shrink-0" />
                    <span>{receiptShareLang === 'hi' ? 'Share (हिंदी)' : 'Share (EN)'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setReceiptModalAdvance(null)}
                  className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
