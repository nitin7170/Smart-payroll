import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Banknote,
  BarChart3,
  Calculator,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Coins,
  Download,
  Edit3,
  Eye,
  Flame,
  Gift,
  HandCoins,
  HeartPulse,
  Hourglass,
  Image as ImageIcon,
  Languages,
  Layers,
  Lock,
  MessageCircle,
  MoreVertical,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  Trash2,
  Umbrella,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  Employee,
  PayrollRecord,
  PayrollStatus,
  SalaryAdvance,
  SalaryPayment,
} from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatShortDate,
  getPayrollPeriodLabel,
  getTodayISO,
  type EmployeePayrollCycle,
} from '../utils/calculations';
import {
  applyPayrollManualAdjustments,
  buildEmployeeCycleSchedules,
  calculatePayrollWithBreakdown,
  computeAdvanceLedgerSummary,
  computeEmployeePreviousBalance,
  generateEmployeePayrollStatement,
  isAdvanceAssignedToPeriod,
  isAdvanceEligibleForPeriod,
  recalculatePayrollStatement,
} from '../services/payrollService';
import {
  computePayrollDashboardTotals,
  getPaymentMethodLabel,
  getPayrollPaymentSummary,
  getPayrollStatusLabel,
  isPayrollApprovedForPayment,
  isPayrollEditableStatus,
} from '../services/paymentService';
import { computePunctualityLeaderboard } from '../services/punctualityService';
import {
  generatePaymentReceiptPDF,
  generatePayslipPDF,
  sharePaymentReceiptViaWhatsApp,
} from '../utils/exports';
import { SalaryPaymentModal } from './payroll/SalaryPaymentModal';
import { PaymentHistoryScreen } from './payroll/PaymentHistoryScreen';
import { BilingualDigestModal } from './payroll/BilingualDigestModal';
import {
  EmployeeAttendanceHeatmap,
  EmployeeMiniHeatStrip,
} from './payroll/EmployeeAttendanceHeatmap';
import { PayslipCustomizationModal } from './payroll/PayslipCustomizationModal';
import { SalaryTemplatesScreen } from './payroll/SalaryTemplatesScreen';
import { NetSalaryCalculatorModal } from './payroll/NetSalaryCalculatorModal';
import { BonusIncrementPlannerScreen } from './payroll/BonusIncrementPlannerScreen';
import { ClearPayrollModal } from './payroll/ClearPayrollModal';
import { WhatsAppDispatchModal } from './payroll/WhatsAppDispatchModal';
import { EditAdvanceModal } from './advances/EditAdvanceModal';
import { AdvanceReceiptPreviewModal } from './advances/AdvanceReceiptPreviewModal';
import { SalaryPaymentReceiptPreviewModal } from './payroll/SalaryPaymentReceiptPreviewModal';

type OverviewTab = 'overview' | 'generate' | 'pending' | 'approved' | 'paid';
type PayrollScreen = 'overview' | 'detail' | 'tools' | 'history' | 'templates' | 'bonus_planner';

interface DisplayPayrollRow {
  key: string;
  employee: Employee;
  cycle: EmployeePayrollCycle;
  payroll: PayrollRecord | null;
  previewRecord: PayrollRecord;
  dueDate: string;
  dueLabel: string;
  endingSoonOrDue: boolean;
  attendanceCount: number;
  previousBalanceTotal?: number;
  totalPayableInclPrev?: number;
  effectiveStatus?: PayrollStatus;
  paymentSummary?: import('../services/paymentService').PayrollPaymentSummary | null;
  carriedCycleCount?: number;
}

const AVATAR_GRADIENTS = [
  'from-sky-400 to-blue-600',
  'from-emerald-400 to-teal-600',
  'from-violet-400 to-purple-600',
  'from-amber-400 to-orange-500',
  'from-rose-400 to-pink-600',
  'from-indigo-400 to-blue-600',
];

function getInitials(name: string): string {
  const parts = (name || 'E').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % AVATAR_GRADIENTS.length;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function formatCompactPeriod(startISO: string, endISO: string): string {
  const fmt = (iso: string) => {
    if (!iso) return '—';
    const parts = iso.slice(0, 10).split('-').map(Number);
    if (parts.length !== 3) return iso;
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  };
  return `${fmt(startISO)} – ${fmt(endISO)}`;
}

const GoldCoinsIllustration: React.FC<{ negative?: boolean }> = ({ negative }) => (
  <svg
    viewBox="0 0 64 52"
    className="w-14 h-12 shrink-0 drop-shadow-xs"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="coinGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={negative ? '#FDA4AF' : '#FFE066'} />
        <stop offset="100%" stopColor={negative ? '#E11D48' : '#F59E0B'} />
      </linearGradient>
      <linearGradient id="coinTop" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={negative ? '#FFE4E6' : '#FEF08A'} />
        <stop offset="100%" stopColor={negative ? '#FB7185' : '#FBBF24'} />
      </linearGradient>
    </defs>
    {/* Back taller stack */}
    <ellipse cx="42" cy="40" rx="15" ry="5.5" fill={negative ? '#BE123C' : '#D97706'} />
    <rect x="27" y="34" width="30" height="6" fill="url(#coinGold)" />
    <ellipse cx="42" cy="34" rx="15" ry="5.5" fill="url(#coinTop)" />
    <rect x="27" y="27" width="30" height="7" fill="url(#coinGold)" />
    <ellipse cx="42" cy="27" rx="15" ry="5.5" fill="url(#coinTop)" />
    <rect x="27" y="20" width="30" height="7" fill="url(#coinGold)" />
    <ellipse cx="42" cy="20" rx="15" ry="5.5" fill="url(#coinTop)" />
    <rect x="27" y="13" width="30" height="7" fill="url(#coinGold)" />
    <ellipse cx="42" cy="13" rx="15" ry="5.5" fill="url(#coinTop)" />
    {/* Front shorter stack */}
    <ellipse cx="22" cy="43" rx="14" ry="5" fill={negative ? '#BE123C' : '#D97706'} />
    <rect x="8" y="36" width="28" height="7" fill="url(#coinGold)" />
    <ellipse cx="22" cy="36" rx="14" ry="5" fill="url(#coinTop)" />
    <rect x="8" y="29" width="28" height="7" fill="url(#coinGold)" />
    <ellipse cx="22" cy="29" rx="14" ry="5" fill="url(#coinTop)" />
  </svg>
);

export const PayrollView: React.FC = () => {
  const {
    employees,
    attendance,
    leaves,
    payrolls,
    salaryPayments,
    advances,
    settings,
    currentUserProfile,
    role,
    navigationIntent,
    clearNavigationIntent,
    navigateTo,
    can,
    notify,
    savePayroll,
    saveBulkPayrolls,
    deletePayroll,
    reopenPeriodAdvances,
    saveAdvance,
    saveEmployee,
    saveSettings,
    clearSelectedPayrollEntries,
    getAdminEmailsList,
  } = useApp();

  const canManage = can('manage_payroll');
  const canManageAdvances = can('manage_advances');
  const canCustomizePayslip = canManage || can('manage_settings');
  const canManageEmployees = can('manage_employees');
  const canEditTemplates = canManage || can('manage_settings') || canManageEmployees;
  const savedTemplatesCount = (settings.salaryTemplates || []).length;
  const canDelete = can('delete_records');
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const todayISO = getTodayISO();

  const [clearPayrollModalOpen, setClearPayrollModalOpen] = useState(false);
  const [reopeningAdvances, setReopeningAdvances] = useState(false);
  const [confirmSettleAdvId, setConfirmSettleAdvId] = useState<string | null>(null);
  const [settlingAdvId, setSettlingAdvId] = useState<string | null>(null);
  const [reassigningAdvId, setReassigningAdvId] = useState<string | null>(null);
  const [editingAdvance, setEditingAdvance] = useState<SalaryAdvance | null>(null);
  const [previewReceiptAdvance, setPreviewReceiptAdvance] = useState<SalaryAdvance | null>(null);
  const [previewPaymentReceipt, setPreviewPaymentReceipt] = useState<{
    payment: SalaryPayment;
    employee: Employee | undefined;
  } | null>(null);
  const [payslipSetupOpen, setPayslipSetupOpen] = useState(false);
  const [netCalcOpen, setNetCalcOpen] = useState(false);
  const [whatsappQueueOpen, setWhatsappQueueOpen] = useState(false);

  // Screen navigation: 'overview' (default) -> 'detail' -> 'history' -> 'tools'
  const [screen, setScreen] = useState<PayrollScreen>('overview');
  const [historyReturnScreen, setHistoryReturnScreen] = useState<'overview' | 'detail'>('overview');
  const [historyInitialEmployeeId, setHistoryInitialEmployeeId] = useState<string>('all');
  const [overviewTab, setOverviewTab] = useState<OverviewTab>('overview');
  const [showAllDueList, setShowAllDueList] = useState(false);
  const [overviewSearch, setOverviewSearch] = useState('');

  const openPaymentHistory = (
    employeeId: string = 'all',
    returnTo: 'overview' | 'detail' = 'overview'
  ) => {
    setHistoryInitialEmployeeId(employeeId);
    setHistoryReturnScreen(returnTo);
    setScreen('history');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Selected employee & cycle for Detail screen
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [selectedPayrollId, setSelectedPayrollId] = useState<string | null>(null);
  const [selectedCycleByEmp, setSelectedCycleByEmp] = useState<Record<string, number>>({});

  // Detail screen UI states
  const [breakdownExpanded, setBreakdownExpanded] = useState(true);
  const [advanceFilterScope, setAdvanceFilterScope] = useState<'all' | 'period' | 'active'>('all');
  const [detailMenuOpen, setDetailMenuOpen] = useState(false);
  const [cyclePickerOpen, setCyclePickerOpen] = useState(false);
  const [detailAdvanceDraft, setDetailAdvanceDraft] = useState('0');
  const [detailOtherDedDraft, setDetailOtherDedDraft] = useState('0');

  // Modals: View Calculation (step-by-step math + Edit Allowances/Bonus), Record Salary Payment
  const [showCalcModal, setShowCalcModal] = useState(false);
  const [editingAllowances, setEditingAllowances] = useState(false);
  const [adjForm, setAdjForm] = useState({
    allowances: '0',
    bonus: '0',
    advanceRecovery: '0',
    otherDeductions: '0',
    notes: '',
  });
  const [paymentModalRecord, setPaymentModalRecord] = useState<PayrollRecord | null>(null);
  const [bilingualDigestTarget, setBilingualDigestTarget] = useState<{
    payroll: PayrollRecord;
    employee: Employee;
    previousMonthBalance: number;
  } | null>(null);

  const punctualitySummary = useMemo(
    () =>
      computePunctualityLeaderboard({
        employees,
        attendance,
        settings,
        todayISO,
      }),
    [employees, attendance, settings, todayISO]
  );

  // Handle deep-links from Dashboard Quick Actions & Employee Profile
  useEffect(() => {
    if (
      !navigationIntent?.payrollViewTab &&
      !navigationIntent?.payrollEmployeeId &&
      !navigationIntent?.payrollRecordId
    ) {
      return;
    }

    if (navigationIntent.payrollEmployeeId) {
      setSelectedEmployeeId(navigationIntent.payrollEmployeeId);
      setSelectedPayrollId(navigationIntent.payrollRecordId || null);
      setScreen('detail');
      clearNavigationIntent();
      return;
    }

    if (navigationIntent.payrollViewTab === 'history') {
      setHistoryInitialEmployeeId('all');
      setHistoryReturnScreen('overview');
      setScreen('history');
    } else if (navigationIntent.payrollViewTab === 'templates') {
      setScreen('templates');
    } else if (navigationIntent.payrollViewTab === 'bonus_planner') {
      setScreen('bonus_planner');
    } else if (navigationIntent.payrollViewTab === 'cycles') {
      setScreen('overview');
      setOverviewTab('generate');
    } else if (navigationIntent.payrollViewTab === 'statements') {
      setScreen('overview');
      setOverviewTab('overview');
      setShowAllDueList(true);
    }
    clearNavigationIntent();
  }, [navigationIntent, clearNavigationIntent]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const employeeSchedules = useMemo(
    () =>
      buildEmployeeCycleSchedules({
        employees,
        attendance,
        payrolls,
        settings,
        selectedCycleByEmp,
        referenceDateISO: todayISO,
      }),
    [employees, attendance, payrolls, selectedCycleByEmp, settings, todayISO]
  );

  // Build unified employee rows for current/selected cycles (100% live DB records)
  const currentCycleRows = useMemo<DisplayPayrollRow[]>(() => {
    return employeeSchedules.map((sched) => {
      const previewRecord =
        sched.selectedPayroll ||
        calculatePayrollWithBreakdown({
          employee: sched.employee,
          payrollStartDate: sched.selectedCycle.startDate,
          payrollEndDate: sched.selectedCycle.endDate,
          cycleNumber: sched.selectedCycle.cycleNumber,
          attendanceRecords: attendance,
          approvedLeaves: leaves,
          activeAdvances: advances,
          existingPayrolls: payrolls,
          settings,
          referenceDateISO: todayISO,
          adminEmails: [],
        }).record;

      const prevBal = computeEmployeePreviousBalance({
        employee: sched.employee,
        targetCycleStartDate: sched.selectedCycle.startDate,
        payrolls,
        salaryPayments,
        attendanceRecords: attendance,
        approvedLeaves: leaves,
        settings,
        referenceDateISO: todayISO,
      });
      const currentPaySummary = sched.selectedPayroll
        ? getPayrollPaymentSummary(sched.selectedPayroll, salaryPayments, prevBal.totalBalance)
        : null;
      const currentCycleNet = sched.selectedPayroll
        ? sched.selectedPayroll.netSalary
        : previewRecord.netSalary;
      const currentCyclePaid = currentPaySummary?.totalPaid ?? 0;
      const totalPayableInclPrev =
        Math.round((currentCycleNet - currentCyclePaid + prevBal.totalBalance) * 100) / 100;

      return {
        key: sched.selectedPayroll?.id || `${sched.employee.id}_cycle_${sched.selectedCycle.cycleNumber}`,
        employee: sched.employee,
        cycle: sched.selectedCycle,
        payroll: sched.selectedPayroll ?? null,
        previewRecord,
        dueDate: sched.nextSalaryDueDate,
        dueLabel: sched.dueLabel,
        endingSoonOrDue: sched.endingSoonOrDue,
        attendanceCount: sched.attendanceCountInSelected,
        previousBalanceTotal: prevBal.totalBalance,
        totalPayableInclPrev,
        effectiveStatus: currentPaySummary?.effectiveStatus ?? sched.selectedPayroll?.status,
        paymentSummary: currentPaySummary,
      };
    });
  }, [employeeSchedules, attendance, leaves, advances, payrolls, salaryPayments, settings, todayISO]);

  // Build statement rows for historical/all payroll records — fully synced with prior-month carry-forward credits
  const statementRows = useMemo<DisplayPayrollRow[]>(() => {
    const empMap = new Map(employees.map((e) => [e.id, e]));
    const rawRows = payrolls
      .map((p): DisplayPayrollRow | null => {
        const emp = empMap.get(p.employeeId);
        if (!emp) return null;
        const sched = employeeSchedules.find((s) => s.employee.id === emp.id);
        const matchedCycle =
          sched?.cycles.find(
            (c) => c.startDate === p.payrollStartDate && c.endDate === p.payrollEndDate
          ) || {
            cycleNumber: p.cycleNumber || 1,
            startDate: p.payrollStartDate,
            endDate: p.payrollEndDate,
            totalDays: p.totalDaysInMonth,
            dueDate: p.payrollEndDate,
            month: p.month,
            label: `${formatDateDDMMYYYY(p.payrollStartDate)} to ${formatDateDDMMYYYY(p.payrollEndDate)}`,
            shortLabel: getPayrollPeriodLabel(p),
            daysRemaining: 0,
            isCurrent: false,
            isEnded: true,
            isEndingSoon: false,
          };
        const prevBal = computeEmployeePreviousBalance({
          employee: emp,
          targetCycleStartDate: p.payrollStartDate || matchedCycle.startDate,
          payrolls,
          salaryPayments,
          attendanceRecords: attendance,
          approvedLeaves: leaves,
          settings,
          referenceDateISO: todayISO,
        });
        const paySummary = getPayrollPaymentSummary(p, salaryPayments, prevBal.totalBalance);
        const effStatus = paySummary.effectiveStatus;
        const totalPayableInclPrev =
          Math.round((p.netSalary - paySummary.totalPaid + prevBal.totalBalance) * 100) / 100;

        return {
          key: p.id,
          employee: emp,
          cycle: matchedCycle,
          payroll: p,
          previewRecord: p,
          dueDate: matchedCycle.dueDate || p.payrollEndDate,
          dueLabel:
            effStatus === 'paid' && (paySummary.lastPaymentDate || p.paymentDate)
              ? `Paid ${formatShortDate(paySummary.lastPaymentDate || p.paymentDate)}`
              : effStatus.toUpperCase(),
          endingSoonOrDue: effStatus === 'draft',
          attendanceCount:
            p.presentDays +
            p.absentDays +
            p.halfDays +
            p.paidLeaveDays +
            (p.medicalLeaveDays || 0) +
            p.unpaidLeaveDays,
          previousBalanceTotal: prevBal.totalBalance,
          totalPayableInclPrev,
          effectiveStatus: effStatus,
          paymentSummary: paySummary,
        };
      })
      .filter((r): r is DisplayPayrollRow => r !== null);

    // Mark any strictly earlier cycle as settled ('paid') if a later cycle for the same employee
    // is already Paid and brought the employee's cumulative running balance to <= 0.
    const byEmp = new Map<string, DisplayPayrollRow[]>();
    for (const r of rawRows) {
      const list = byEmp.get(r.employee.id) || [];
      list.push(r);
      byEmp.set(r.employee.id, list);
    }
    const absorbedIds = new Set<string>();
    for (const list of byEmp.values()) {
      const chrono = [...list].sort((a, b) =>
        (a.cycle.startDate || '').localeCompare(b.cycle.startDate || '')
      );
      let settledThrough = -1;
      for (let i = 0; i < chrono.length; i++) {
        if (
          chrono[i].effectiveStatus === 'paid' &&
          (chrono[i].totalPayableInclPrev ?? 0) <= 0.005
        ) {
          settledThrough = i;
        }
      }
      for (let i = 0; i < settledThrough; i++) {
        if (chrono[i].effectiveStatus !== 'paid') {
          absorbedIds.add(chrono[i].key);
        }
      }
    }

    if (absorbedIds.size === 0) return rawRows;
    return rawRows.map((r) =>
      absorbedIds.has(r.key)
        ? {
            ...r,
            effectiveStatus: 'paid' as PayrollStatus,
            dueLabel: 'Settled in later cycle',
            endingSoonOrDue: false,
          }
        : r
    );
  }, [payrolls, employees, employeeSchedules, salaryPayments, attendance, leaves, settings, todayISO]);

  // Consolidate multiple unpaid/approved cycles of the same employee into 1 latest card
  // because all earlier balances are already carried forward into that employee's latest cycle.
  const consolidateLatestByEmployee = useCallback((rows: DisplayPayrollRow[]): DisplayPayrollRow[] => {
    const grouped = new Map<string, DisplayPayrollRow[]>();
    for (const r of rows) {
      const list = grouped.get(r.employee.id) || [];
      list.push(r);
      grouped.set(r.employee.id, list);
    }
    const consolidated: DisplayPayrollRow[] = [];
    for (const list of grouped.values()) {
      list.sort((a, b) =>
        (b.cycle.endDate || b.cycle.startDate || '').localeCompare(
          a.cycle.endDate || a.cycle.startDate || ''
        )
      );
      const latest = list[0];
      consolidated.push({
        ...latest,
        carriedCycleCount: list.length - 1,
      });
    }
    return consolidated.sort((a, b) =>
      (b.cycle.endDate || '').localeCompare(a.cycle.endDate || '')
    );
  }, []);

  const consolidatedPendingRows = useMemo(() => {
    const pendingStatements = statementRows.filter(
      (r) =>
        r.payroll &&
        (r.effectiveStatus === 'draft' ||
          r.effectiveStatus === 'under_review' ||
          r.effectiveStatus === 'payment_pending' ||
          r.effectiveStatus === 'partially_paid')
    );
    const dueUngenerated = currentCycleRows.filter((r) => !r.payroll);
    return consolidateLatestByEmployee([...pendingStatements, ...dueUngenerated]);
  }, [statementRows, currentCycleRows, consolidateLatestByEmployee]);

  const consolidatedApprovedRows = useMemo(() => {
    const approvedStatements = statementRows.filter(
      (r) => r.payroll && r.effectiveStatus && isPayrollApprovedForPayment(r.effectiveStatus)
    );
    return consolidateLatestByEmployee(approvedStatements);
  }, [statementRows, consolidateLatestByEmployee]);

  // Live KPI stats computed strictly from actual payroll & payment records (100% synced with all tabs)
  const overviewStats = useMemo(() => {
    const totals = computePayrollDashboardTotals({
      payrolls,
      payments: salaryPayments,
      currentCyclePreviewAmounts: currentCycleRows.map((r) => ({
        payroll: r.payroll,
        previewNetSalary: r.previewRecord.netSalary,
        effectivePayable:
          Math.abs(r.previousBalanceTotal || 0) >= 0.5 && r.totalPayableInclPrev !== undefined
            ? r.totalPayableInclPrev
            : r.payroll
              ? r.payroll.netSalary
              : r.previewRecord.netSalary,
      })),
    });

    const draftStatements = statementRows.filter(
      (r) => r.effectiveStatus && isPayrollEditableStatus(r.effectiveStatus)
    );
    const paidStatements = statementRows.filter((r) => r.effectiveStatus === 'paid');
    const ungeneratedRows = currentCycleRows.filter((r) => !r.payroll);
    const activePaymentCount = salaryPayments.filter((pm) => pm.status !== 'reversed').length;
    const activeAdvancesList = advances.filter(
      (a) => a.status === 'active' && a.outstandingBalance > 0
    );
    const activeAdvancesTotal =
      Math.round(activeAdvancesList.reduce((sum, a) => sum + a.outstandingBalance, 0) * 100) / 100;

    return {
      totalPayroll: totals.totalPayroll,
      pendingSalary: totals.pendingSalary,
      approvedSalary: totals.approvedSalary,
      salaryPaid: totals.salaryPaid,
      activeAdvancesTotal,
      activeAdvancesCount: activeAdvancesList.length,
      draftCount: draftStatements.length,
      approvedCount: consolidatedApprovedRows.length,
      paidCount: paidStatements.length,
      ungeneratedCount: ungeneratedRows.length,
      activePaymentCount,
      pendingBadgeCount: consolidatedPendingRows.filter(
        (r) => Boolean(r.payroll) || r.endingSoonOrDue
      ).length,
    };
  }, [
    payrolls,
    salaryPayments,
    advances,
    currentCycleRows,
    statementRows,
    consolidatedApprovedRows,
    consolidatedPendingRows,
  ]);

  // Rows displayed in the Overview list based on active filter tab (100% synced via effectiveStatus)
  const displayedOverviewRows = useMemo(() => {
    let list: DisplayPayrollRow[] = [];

    if (overviewTab === 'overview') {
      // Sort: Partially Paid / Payment Pending / Approved / Under Review / Due soon first, then Paid
      const priority = (r: DisplayPayrollRow) => {
        const st = r.effectiveStatus || r.payroll?.status;
        if (st === 'partially_paid' || st === 'payment_pending') return 0;
        if (st === 'approved') return 1;
        if (!r.payroll && r.endingSoonOrDue) return 2;
        if (st === 'draft' || st === 'under_review') return 3;
        if (!r.payroll) return 4;
        return 5;
      };
      list = [...currentCycleRows].sort((a, b) => priority(a) - priority(b));
      if (!showAllDueList && !overviewSearch.trim() && list.length > 6) {
        list = list.slice(0, 6);
      }
    } else if (overviewTab === 'generate') {
      list = currentCycleRows.filter((r) => !r.payroll);
    } else if (overviewTab === 'pending') {
      list = consolidatedPendingRows;
    } else if (overviewTab === 'approved') {
      list = consolidatedApprovedRows;
    } else if (overviewTab === 'paid') {
      list = statementRows.filter((r) => r.payroll && r.effectiveStatus === 'paid');
    }

    const q = overviewSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.employee.fullName.toLowerCase().includes(q) ||
        r.employee.employeeCode.toLowerCase().includes(q) ||
        r.employee.designation.toLowerCase().includes(q) ||
        r.employee.department.toLowerCase().includes(q)
    );
  }, [
    overviewTab,
    currentCycleRows,
    statementRows,
    consolidatedPendingRows,
    consolidatedApprovedRows,
    showAllDueList,
    overviewSearch,
  ]);

  // Active employee detail context for Screen 2
  const detailContext = useMemo(() => {
    if (screen !== 'detail' || !selectedEmployeeId) return null;
    const employee = employees.find((e) => e.id === selectedEmployeeId);
    if (!employee) return null;

    const sched = employeeSchedules.find((s) => s.employee.id === employee.id);
    const cycles = sched?.cycles || [];

    // Resolve payroll record: explicit selectedPayrollId if matching this employee, else selected cycle's payroll
    let record: PayrollRecord | null = selectedPayrollId
      ? payrolls.find((p) => p.id === selectedPayrollId && p.employeeId === employee.id) || null
      : null;

    let activeCycle =
      (record &&
        cycles.find(
          (c) => c.startDate === record!.payrollStartDate && c.endDate === record!.payrollEndDate
        )) ||
      sched?.selectedCycle ||
      cycles[cycles.length - 1];

    if (!record && activeCycle) {
      record =
        payrolls.find(
          (p) =>
            p.employeeId === employee.id &&
            p.payrollStartDate === activeCycle!.startDate &&
            p.payrollEndDate === activeCycle!.endDate
        ) || null;
    }

    const cycleStart = record?.payrollStartDate || activeCycle?.startDate || todayISO;
    const cycleEnd = record?.payrollEndDate || activeCycle?.endDate || todayISO;
    const cycleNum = record?.cycleNumber || activeCycle?.cycleNumber || 1;
    const dueDate = activeCycle?.dueDate || cycleEnd;

    const canEditInline = Boolean(canManage && record && isPayrollEditableStatus(record.status));
    const draftAdvance = Math.max(0, Math.round((Number(detailAdvanceDraft) || 0) * 100) / 100);
    const draftOther = Math.max(0, Math.round((Number(detailOtherDedDraft) || 0) * 100) / 100);
    const effectiveOther = canEditInline ? draftOther : record?.otherDeductions ?? 0;

    const empAllAdvances = advances
      .filter((a) => a.employeeId === employee.id)
      .sort(
        (a, b) =>
          (b.advanceDate || '').localeCompare(a.advanceDate || '') ||
          (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)
      );
    const empPeriodAdvances = empAllAdvances.filter(
      (a) =>
        (a.advanceDate >= cycleStart && a.advanceDate <= cycleEnd) ||
        isAdvanceAssignedToPeriod(a, cycleStart, cycleEnd)
    );
    const empActiveAdvances = empAllAdvances.filter(
      (a) => a.status === 'active' && a.outstandingBalance > 0
    );
    const empEligibleActiveAdvances = empActiveAdvances.filter((a) =>
      isAdvanceEligibleForPeriod(a, cycleStart, cycleEnd)
    );
    const empActiveAdvancesTotal =
      Math.round(empActiveAdvances.reduce((sum, a) => sum + a.outstandingBalance, 0) * 100) / 100;
    const empEligibleActiveAdvancesTotal =
      Math.round(
        empEligibleActiveAdvances.reduce((sum, a) => sum + a.outstandingBalance, 0) * 100
      ) / 100;
    const empSettledPeriodAdvances = empPeriodAdvances.filter(
      (a) => a.approvalStatus !== 'rejected' && a.recoveredAmount > 0.005
    );
    const empTotalRecoveredInPeriod =
      Math.round(
        empSettledPeriodAdvances.reduce(
          (sum, a) => sum + Math.max(0, a.amount - a.outstandingBalance),
          0
        ) * 100
      ) / 100;
    const empReopenablePeriodAmount =
      Math.round(
        empSettledPeriodAdvances.reduce((sum, a) => {
          const manualSum = (a.repaymentHistory || [])
            .filter((entry) => entry.mode !== 'payroll_deduction')
            .reduce((s, entry) => s + (Number(entry.amount) || 0), 0);
          const reopenable = Math.max(0, a.amount - manualSum - a.outstandingBalance);
          return sum + reopenable;
        }, 0) * 100
      ) / 100;
    const empAdvanceLedger = computeAdvanceLedgerSummary({
      advances: empAllAdvances,
      employeeId: employee.id,
      payrollStartDate: cycleStart,
      payrollEndDate: cycleEnd,
    });
    const empTotalAdvancesGiven = empAdvanceLedger.totalGiven;
    const empTotalAdvancesRecovered = empAdvanceLedger.totalRecovered;
    const empPeriodAdvancesTotal =
      Math.round(empPeriodAdvances.reduce((sum, a) => sum + a.amount, 0) * 100) / 100;

    const calcResult = calculatePayrollWithBreakdown({
      employee,
      payrollStartDate: cycleStart,
      payrollEndDate: cycleEnd,
      cycleNumber: cycleNum,
      monthYYYYMM: record?.month,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      activeAdvances: advances,
      existingPayrolls: payrolls,
      excludePayrollId: record?.id,
      settings,
      allowances: record?.allowances ?? 0,
      bonus: record?.bonus ?? 0,
      otherDeductions: effectiveOther,
      overrideAdvanceRecovery: record
        ? canEditInline
          ? draftAdvance
          : record.advanceRecovery
        : undefined,
      referenceDateISO: todayISO,
      adminEmails: record?.adminEmails || [],
    });

    const displayRecord = record || calcResult.record;
    const effectiveAdvance = record
      ? canEditInline
        ? draftAdvance
        : record.advanceRecovery
      : calcResult.record.advanceRecovery;
    const liveStatutoryDeductions = record
      ? Math.round(
          ((record.pfEmployeeDeduction || 0) + (record.esiEmployeeDeduction || 0)) * 100
        ) / 100
      : Math.round(
          ((calcResult.record.pfEmployeeDeduction || 0) +
            (calcResult.record.esiEmployeeDeduction || 0)) *
            100
        ) / 100;
    const liveTotalDeductions = record
      ? Math.round(
          (record.unpaidLeaveDeduction +
            liveStatutoryDeductions +
            effectiveAdvance +
            effectiveOther) *
            100
        ) / 100
      : calcResult.record.totalDeductions;
    const liveBalance = record
      ? Math.round((record.grossEarnings - liveTotalDeductions) * 100) / 100
      : calcResult.record.netSalary;

    const isDirty = Boolean(
      canEditInline &&
        record &&
        (draftOther !== record.otherDeductions || draftAdvance !== record.advanceRecovery)
    );

    const previousBalance = computeEmployeePreviousBalance({
      employee,
      targetCycleStartDate: cycleStart,
      payrolls,
      salaryPayments,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      settings,
      referenceDateISO: todayISO,
    });

    const paymentSummary = record
      ? getPayrollPaymentSummary(record, salaryPayments, previousBalance.totalBalance)
      : {
          approvedAmount: Math.max(0, liveBalance),
          priorCreditApplied:
            previousBalance.totalBalance < -0.005
              ? Math.round(Math.abs(previousBalance.totalBalance) * 100) / 100
              : 0,
          effectiveTargetAmount: Math.max(
            0,
            Math.round(
              (Math.max(0, liveBalance) -
                (previousBalance.totalBalance < -0.005
                  ? Math.abs(previousBalance.totalBalance)
                  : 0)) *
                100
            ) / 100
          ),
          totalPaid: 0,
          remainingBalance: Math.max(
            0,
            Math.round(
              (Math.max(0, liveBalance) -
                (previousBalance.totalBalance < -0.005
                  ? Math.abs(previousBalance.totalBalance)
                  : 0)) *
                100
            ) / 100
          ),
          extraPaidAmount: 0,
          activePayments: [],
          reversedPayments: [],
          allPayments: [],
          isFullyPaid: false,
          isPartiallyPaid: false,
          effectiveStatus: 'draft' as PayrollStatus,
          lastPaymentDate: '',
          lastPaymentMethod: '' as const,
          lastTransactionRef: '',
        };

    const totalPayableInclPrev =
      Math.round((liveBalance - paymentSummary.totalPaid + previousBalance.totalBalance) * 100) / 100;

    return {
      employee,
      cycles,
      activeCycle,
      record,
      displayRecord,
      breakdown: calcResult.breakdown,
      cycleStart,
      cycleEnd,
      cycleNum,
      dueDate,
      canEditInline,
      effectiveAdvance,
      effectiveOther,
      empAllAdvances,
      empPeriodAdvances,
      empActiveAdvances,
      empActiveAdvancesTotal,
      empEligibleActiveAdvancesTotal,
      empSettledPeriodAdvances,
      empTotalRecoveredInPeriod,
      empReopenablePeriodAmount,
      empAdvanceLedger,
      empTotalAdvancesGiven,
      empTotalAdvancesRecovered,
      empPeriodAdvancesTotal,
      liveTotalDeductions,
      liveBalance,
      isDirty,
      paymentSummary,
      previousBalance,
      totalPayableInclPrev,
    };
  }, [
    screen,
    selectedEmployeeId,
    selectedPayrollId,
    employees,
    employeeSchedules,
    payrolls,
    salaryPayments,
    attendance,
    leaves,
    advances,
    settings,
    todayISO,
    canManage,
    detailAdvanceDraft,
    detailOtherDedDraft,
  ]);

  // Sync draft deduction inputs whenever the opened payroll record changes
  useEffect(() => {
    if (!detailContext?.record) {
      setDetailAdvanceDraft('0');
      setDetailOtherDedDraft('0');
      return;
    }
    setDetailAdvanceDraft(String(detailContext.record.advanceRecovery ?? 0));
    setDetailOtherDedDraft(String(detailContext.record.otherDeductions ?? 0));
  }, [
    detailContext?.record?.id,
    detailContext?.record?.advanceRecovery,
    detailContext?.record?.otherDeductions,
    detailContext?.record?.clientUpdatedAt,
  ]);

  const openEmployeeDetail = (row: DisplayPayrollRow) => {
    setSelectedEmployeeId(row.employee.id);
    setSelectedPayrollId(row.payroll?.id || null);
    setSelectedCycleByEmp((prev) => ({ ...prev, [row.employee.id]: row.cycle.cycleNumber }));
    setDetailAdvanceDraft(String(row.payroll?.advanceRecovery ?? row.previewRecord.advanceRecovery ?? 0));
    setDetailOtherDedDraft(String(row.payroll?.otherDeductions ?? 0));
    setBreakdownExpanded(true);
    setDetailMenuOpen(false);
    setCyclePickerOpen(false);
    setScreen('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Actions
  const handleGenerateForEmployeeCycle = async (
    emp: Employee,
    cycle: EmployeePayrollCycle
  ): Promise<PayrollRecord | null> => {
    const outcome = generateEmployeePayrollStatement({
      employee: emp,
      cycle,
      existingPayrolls: payrolls,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      activeAdvances: advances,
      settings,
      adminEmails: getAdminEmailsList(),
    });

    if (!outcome.ok) {
      notify(outcome.message, 'error');
      return null;
    }

    await savePayroll(outcome.record, true);
    setSelectedPayrollId(outcome.record.id);
    notify(
      `Generated Cycle #${cycle.cycleNumber} payroll for ${emp.fullName} — ${
        outcome.record.netSalary < 0
          ? `Extra Paid ${formatINR(Math.abs(outcome.record.netSalary))}`
          : `Net Payable ${formatINR(outcome.record.netSalary)}`
      }.`
    );
    return outcome.record;
  };

  const handleBulkGenerateMissing = async () => {
    if (employeeSchedules.length === 0) {
      notify('Add employees first before generating payroll statements.', 'info');
      return;
    }

    const adminEmails = getAdminEmailsList();
    const toGenerate: PayrollRecord[] = [];
    let skippedCount = 0;

    for (const sched of employeeSchedules) {
      const outcome = generateEmployeePayrollStatement({
        employee: sched.employee,
        cycle: sched.selectedCycle,
        existingPayrolls: [...payrolls, ...toGenerate],
        attendanceRecords: attendance,
        approvedLeaves: leaves,
        activeAdvances: advances,
        settings,
        adminEmails,
      });
      if (!outcome.ok) {
        skippedCount++;
        continue;
      }
      toGenerate.push(outcome.record);
    }

    if (toGenerate.length === 0) {
      notify(
        `All ${skippedCount} active employee(s) already have payroll statements for their current cycle.`,
        'info'
      );
      return;
    }

    await saveBulkPayrolls(
      toGenerate,
      `Bulk Payroll Cycles (${toGenerate.length} staff)`
    );
  };

  const handleRecalculateDraft = async (record: PayrollRecord) => {
    if (!isPayrollEditableStatus(record.status)) return;
    const emp = employees.find((e) => e.id === record.employeeId);
    if (!emp) return;

    const { record: fresh } = recalculatePayrollStatement({
      existingRecord: record,
      employee: emp,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      activeAdvances: advances,
      existingPayrolls: payrolls,
      settings,
      preserveAdvanceOverride: false,
      adminEmails: getAdminEmailsList(),
    });

    await savePayroll(fresh, false);
    notify(`Recalculated ${emp.fullName}'s payroll from latest attendance & advances.`);
  };

  const handleRecalculateAllDrafts = async () => {
    const drafts = payrolls
      .filter((p) => isPayrollEditableStatus(p.status))
      .sort((a, b) =>
        (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
      );
    if (drafts.length === 0) {
      notify('No draft or under-review payroll statements to recalculate.', 'info');
      return;
    }
    const adminEmails = getAdminEmailsList();
    const workingPayrolls = [...payrolls];
    let updatedCount = 0;
    for (const draft of drafts) {
      const emp = employees.find((e) => e.id === draft.employeeId);
      if (!emp) continue;
      const { record: fresh } = recalculatePayrollStatement({
        existingRecord: draft,
        employee: emp,
        attendanceRecords: attendance,
        approvedLeaves: leaves,
        activeAdvances: advances,
        existingPayrolls: workingPayrolls,
        settings,
        preserveAdvanceOverride: false,
        adminEmails,
      });
      const idx = workingPayrolls.findIndex((p) => p.id === fresh.id);
      if (idx >= 0) workingPayrolls[idx] = fresh;
      await savePayroll(fresh, false);
      updatedCount++;
    }
    notify(`Recalculated ${updatedCount} payroll statement(s) from latest attendance & advances.`);
  };

  const handleSaveDetailDeductions = async (
    overrideOther?: number,
    overrideAdvance?: number
  ): Promise<PayrollRecord | null> => {
    if (!detailContext?.record || !isPayrollEditableStatus(detailContext.record.status)) {
      return detailContext?.record || null;
    }
    const nextAdvance = Math.max(
      0,
      overrideAdvance !== undefined ? overrideAdvance : Number(detailAdvanceDraft) || 0
    );
    const nextOther = Math.max(
      0,
      overrideOther !== undefined ? overrideOther : Number(detailOtherDedDraft) || 0
    );
    const updated = applyPayrollManualAdjustments(detailContext.record, {
      allowances: detailContext.record.allowances,
      bonus: detailContext.record.bonus,
      advanceRecovery: nextAdvance,
      otherDeductions: nextOther,
      notes: detailContext.record.notes,
    });
    await savePayroll(updated, false);
    setDetailAdvanceDraft(String(updated.advanceRecovery));
    setDetailOtherDedDraft(String(updated.otherDeductions));
    notify(
      updated.netSalary < 0
        ? `Saved deductions for ${updated.employeeName} — Extra Paid: ${formatINR(Math.abs(updated.netSalary))}.`
        : `Saved deductions for ${updated.employeeName} — Net Payable: ${formatINR(updated.netSalary)}.`
    );
    return updated;
  };

  const handleSaveAllowancesForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailContext?.record || !isPayrollEditableStatus(detailContext.record.status)) return;
    const updated = applyPayrollManualAdjustments(detailContext.record, {
      allowances: Math.max(0, Number(adjForm.allowances) || 0),
      bonus: Math.max(0, Number(adjForm.bonus) || 0),
      advanceRecovery: Math.max(0, Number(adjForm.advanceRecovery) || 0),
      otherDeductions: Math.max(0, Number(adjForm.otherDeductions) || 0),
      notes: adjForm.notes,
    });
    await savePayroll(updated, false);
    setDetailAdvanceDraft(String(updated.advanceRecovery));
    setDetailOtherDedDraft(String(updated.otherDeductions));
    setEditingAllowances(false);
    setShowCalcModal(false);
    notify(`Updated adjustments for ${updated.employeeName}.`);
  };

  const handleMarkUnderReview = async (record: PayrollRecord) => {
    if (record.status !== 'draft') return;
    await savePayroll(
      {
        ...record,
        status: 'under_review',
        clientUpdatedAt: Date.now(),
      },
      false
    );
    notify(`Marked ${record.employeeName}'s payroll as Under Review.`);
  };

  const handleApprovePayroll = async (record: PayrollRecord) => {
    await savePayroll(
      {
        ...record,
        status: 'approved',
        approvedBy: currentUserProfile?.displayName || 'Admin',
        clientUpdatedAt: Date.now(),
      },
      false
    );
    notify(`Approved payroll for ${record.employeeName}. Ready for salary payment.`);
  };

  const handleMarkPaymentPending = async (record: PayrollRecord) => {
    if (record.status !== 'approved') return;
    await savePayroll(
      {
        ...record,
        status: 'payment_pending',
        clientUpdatedAt: Date.now(),
      },
      false
    );
    notify(`Updated ${record.employeeName}'s payroll status to Payment Pending.`);
  };

  const handleReopenDraft = async (record: PayrollRecord) => {
    if (role !== 'SUPER_ADMIN') return;
    const summary = getPayrollPaymentSummary(record, salaryPayments);
    if (summary.totalPaid > 0) {
      notify('Cannot reopen payroll while active salary payments exist. Reverse payments first.', 'error');
      return;
    }
    if (record.status !== 'approved' && record.status !== 'payment_pending') return;
    await savePayroll(
      {
        ...record,
        status: 'draft',
        approvedBy: '',
        clientUpdatedAt: Date.now(),
      },
      false
    );
    notify(`Reopened ${record.employeeName}'s payroll to Draft.`);
  };

  const handleShareReceiptWhatsApp = async (
    payment: import('../types/models').SalaryPayment,
    emp: Employee | undefined
  ) => {
    const mode = await sharePaymentReceiptViaWhatsApp({ payment, employee: emp, settings });
    if (mode === 'whatsapp') {
      notify(`Opened WhatsApp payment receipt for ${payment.employeeName}.`);
    }
  };

  const renderStatusPill = (
    record: PayrollRecord | null,
    balance: number,
    overrideStatus?: PayrollStatus
  ) => {
    if (!record) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFE4EA] text-[#D92D5C] dark:bg-rose-950/70 dark:text-rose-300">
          Pending
        </span>
      );
    }
    const displayStatus = overrideStatus || record.status;
    switch (displayStatus) {
      case 'paid':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#D1FAE5] text-[#047857] dark:bg-emerald-950/70 dark:text-emerald-300">
            <Check className="w-3 h-3 stroke-[2.7]" />
            Paid
          </span>
        );
      case 'partially_paid':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E0E7FF] text-[#3730A3] dark:bg-indigo-950/70 dark:text-indigo-300">
            Partially Paid
          </span>
        );
      case 'payment_pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFEDD5] text-[#C2410C] dark:bg-orange-950/70 dark:text-orange-300">
            Payment Pending
          </span>
        );
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#D8F8E2] text-[#15803D] dark:bg-emerald-950/70 dark:text-emerald-300">
            Approved
          </span>
        );
      case 'under_review':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF1C2] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300">
            Under Review
          </span>
        );
      case 'draft':
      default:
        if (balance < 0) {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFE4EA] text-[#BE123C] dark:bg-rose-950/70 dark:text-rose-300">
              Extra Paid
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {getPayrollStatusLabel(record.status)}
          </span>
        );
    }
  };

  const renderAvatar = (emp: Employee, size: 'md' | 'lg' = 'md') => {
    const dims = size === 'lg' ? 'w-14 h-14 text-lg' : 'w-11 h-11 text-sm';
    return (
      <div className="relative shrink-0">
        {emp.photoUrl ? (
          <img
            src={emp.photoUrl}
            alt={emp.fullName}
            className={`${dims} rounded-full object-cover border-2 border-white dark:border-slate-800 shadow-xs`}
          />
        ) : (
          <div
            className={`${dims} rounded-full bg-gradient-to-br ${getAvatarGradient(
              emp.id || emp.fullName
            )} text-white font-display font-extrabold flex items-center justify-center border-2 border-white dark:border-slate-800 shadow-xs`}
          >
            {getInitials(emp.fullName)}
          </div>
        )}
        <span
          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
            emp.status === 'active' ? 'bg-emerald-500' : 'bg-slate-400'
          }`}
        />
      </div>
    );
  };

  // ============================================================================
  // SCREEN 4: SEPARATE PAYMENT HISTORY SCREEN
  // ============================================================================
  if (screen === 'history') {
    return (
      <PaymentHistoryScreen
        initialEmployeeId={historyInitialEmployeeId}
        onBack={() => setScreen(historyReturnScreen)}
      />
    );
  }

  // ============================================================================
  // SCREEN 5: REUSABLE SALARY STRUCTURE TEMPLATES SCREEN
  // ============================================================================
  if (screen === 'templates') {
    return (
      <SalaryTemplatesScreen
        settings={settings}
        employees={employees}
        canEditTemplates={canEditTemplates}
        canManageEmployees={canManageEmployees}
        onBack={() => setScreen('overview')}
        onSaveTemplates={async (nextTemplates) => {
          await saveSettings({
            ...settings,
            salaryTemplates: nextTemplates,
          });
        }}
        onUseTemplateForNewEmployee={(tpl) => {
          navigateTo('employees', {
            openAddEmployee: true,
            salaryTemplateId: tpl.id,
          });
        }}
        onApplyTemplateToEmployees={async (tpl, targetEmployees, options) => {
          for (const emp of targetEmployees) {
            await saveEmployee(
              {
                ...emp,
                monthlySalary: tpl.monthlySalary,
                dailyWage: tpl.dailyWage,
                overtimeRatePerHour: tpl.overtimeRatePerHour,
                preferredPayoutMode: tpl.preferredPayoutMode || emp.preferredPayoutMode || '',
                ...(options.updateShift
                  ? {
                      shiftStartTime: tpl.shiftStartTime,
                      shiftEndTime: tpl.shiftEndTime,
                      workingHours: tpl.workingHours,
                      weeklyOff: tpl.weeklyOff,
                    }
                  : {}),
                ...(options.updateRole
                  ? {
                      department: tpl.department || emp.department,
                      designation: tpl.designation || emp.designation,
                    }
                  : {}),
              },
              false
            );
          }
          notify(
            `Applied "${tpl.name}" to ${targetEmployees.length} employee${
              targetEmployees.length === 1 ? '' : 's'
            }. Open draft payrolls updated.`,
            'success'
          );
        }}
        onNotify={notify}
      />
    );
  }

  // ============================================================================
  // SCREEN 6: FESTIVAL BONUS & BULK INCREMENT PLANNER
  // ============================================================================
  if (screen === 'bonus_planner') {
    return (
      <BonusIncrementPlannerScreen
        employees={employees}
        attendance={attendance}
        leaves={leaves}
        payrolls={payrolls}
        advances={advances}
        settings={settings}
        canManagePayroll={canManage}
        canManageEmployees={canManageEmployees}
        adminEmails={getAdminEmailsList()}
        onBack={() => setScreen('overview')}
        onApplyBonusBatch={async (recordsToSave, summaryLabel) => {
          await saveBulkPayrolls(recordsToSave, summaryLabel);
        }}
        onApplyIncrementBatch={async (updatedEmployees) => {
          for (const emp of updatedEmployees) {
            await saveEmployee(emp, false);
          }
          notify(
            `Updated salary structure for ${updatedEmployees.length} employee${
              updatedEmployees.length === 1 ? '' : 's'
            }. Open draft payrolls recalculated.`,
            'success'
          );
        }}
        onNotify={notify}
      />
    );
  }

  const renderSharedModals = () => {
    const sampleRec =
      (screen === 'detail' && detailContext
        ? detailContext.record || detailContext.displayRecord
        : payrolls[0]) || null;
    const sampleEmp =
      (screen === 'detail' && detailContext
        ? detailContext.employee
        : sampleRec
        ? employees.find((e) => e.id === sampleRec.employeeId)
        : employees.find((e) => e.status === 'active')) || employees[0];

    return (
      <>
        {editingAdvance && (
          <EditAdvanceModal
            advance={editingAdvance}
            employee={
              detailContext?.employee?.id === editingAdvance.employeeId
                ? detailContext.employee
                : employees.find((e) => e.id === editingAdvance.employeeId)
            }
            onClose={() => setEditingAdvance(null)}
          />
        )}
        {previewReceiptAdvance && (
          <AdvanceReceiptPreviewModal
            advance={previewReceiptAdvance}
            employee={
              detailContext?.employee?.id === previewReceiptAdvance.employeeId
                ? detailContext.employee
                : employees.find((e) => e.id === previewReceiptAdvance.employeeId)
            }
            settings={settings}
            mode="preview"
            onClose={() => setPreviewReceiptAdvance(null)}
            onNotify={notify}
          />
        )}
        {previewPaymentReceipt && (
          <SalaryPaymentReceiptPreviewModal
            payment={previewPaymentReceipt.payment}
            employee={previewPaymentReceipt.employee}
            settings={settings}
            onClose={() => setPreviewPaymentReceipt(null)}
            onNotify={notify}
          />
        )}
        {bilingualDigestTarget && (
          <BilingualDigestModal
            payroll={bilingualDigestTarget.payroll}
            employee={bilingualDigestTarget.employee}
            settings={settings}
            advances={advances}
            previousMonthBalance={bilingualDigestTarget.previousMonthBalance}
            onClose={() => setBilingualDigestTarget(null)}
            onNotify={notify}
          />
        )}
        {payslipSetupOpen && (
          <PayslipCustomizationModal
            settings={settings}
            samplePayroll={sampleRec}
            sampleEmployee={sampleEmp}
            canSave={canCustomizePayslip}
            onSave={async (updated) => {
              await saveSettings(updated);
            }}
            onClose={() => setPayslipSetupOpen(false)}
            onNotify={notify}
          />
        )}
        {netCalcOpen && (
          <NetSalaryCalculatorModal
            employees={employees}
            settings={settings}
            advances={advances}
            initialEmployee={screen === 'detail' && detailContext ? detailContext.employee : null}
            initialPayroll={
              screen === 'detail' && detailContext
                ? detailContext.record || detailContext.displayRecord
                : null
            }
            onClose={() => setNetCalcOpen(false)}
            onNotify={notify}
          />
        )}
        {whatsappQueueOpen && (
          <WhatsAppDispatchModal
            currentCycleRows={currentCycleRows.map((r) => ({
              employee: r.employee,
              payroll: r.payroll,
              previewRecord: r.previewRecord,
            }))}
            allPayrolls={payrolls}
            employees={employees}
            salaryPayments={salaryPayments}
            advances={advances}
            attendance={attendance}
            leaves={leaves}
            settings={settings}
            onClose={() => setWhatsappQueueOpen(false)}
            onNotify={notify}
          />
        )}
      </>
    );
  };

  // ============================================================================
  // SCREEN 3: SEPARATE PAYROLL TOOLS & RECALCULATION SCREEN
  // ============================================================================
  if (screen === 'tools') {
    const draftCount = payrolls.filter((p) => isPayrollEditableStatus(p.status)).length;
    return (
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setScreen('overview')}
            className="inline-flex items-center gap-2 text-slate-900 dark:text-white font-display font-extrabold text-lg hover:text-blue-600 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Calculate &amp; Recalculate Payroll</span>
          </button>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setScreen('bonus_planner')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Bonus &amp; Hikes</span>
            </button>
            <button
              type="button"
              onClick={() => setNetCalcOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Net Calculator</span>
            </button>
            <button
              type="button"
              onClick={() => setScreen('templates')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Layers className="w-3.5 h-3.5 text-[#0052CC] dark:text-sky-400" />
              <span>Templates</span>
              {savedTemplatesCount > 0 && (
                <span className="text-[11px] font-extrabold text-[#0052CC] dark:text-sky-400 tabular-nums">
                  ({savedTemplatesCount})
                </span>
              )}
            </button>
            {canCustomizePayslip && (
              <button
                type="button"
                onClick={() => setPayslipSetupOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/60 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 text-xs font-bold hover:bg-blue-100/70"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Customize Payslip</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTo('settings')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>
          </div>
        </div>

        {/* Batch Tools */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-gradient-to-br from-[#E0F2FE] to-[#BAE6FD] dark:from-sky-950/70 dark:to-sky-900/40 border border-sky-200/80 dark:border-sky-800 rounded-3xl p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="font-display font-extrabold text-sm text-sky-950 dark:text-sky-100">
                Recalculate Drafts from Attendance
              </div>
              <p className="text-xs text-sky-900/80 dark:text-sky-200/80 mt-1">
                Updates all {draftCount} Draft &amp; Under Review statement(s) using the latest attendance logs.
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => void handleRecalculateAllDrafts()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#0062E6] text-white text-xs font-bold hover:opacity-95 shadow-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Recalculate Drafts ({draftCount})
              </button>
            )}
          </div>

          <div className="bg-gradient-to-br from-[#FCE7F3] to-[#FBCFE8] dark:from-pink-950/70 dark:to-pink-900/40 border border-pink-200/80 dark:border-pink-800 rounded-3xl p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="font-display font-extrabold text-sm text-pink-950 dark:text-pink-100">
                Bulk Generate Missing Cycles
              </div>
              <p className="text-xs text-pink-900/80 dark:text-pink-200/80 mt-1">
                Creates individual joining-date payroll statements for all {overviewStats.ungeneratedCount} active staff missing a statement this cycle.
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => void handleBulkGenerateMissing()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-pink-600 text-white text-xs font-bold hover:bg-pink-700 shadow-xs"
              >
                <Layers className="w-3.5 h-3.5" />
                Bulk Generate ({overviewStats.ungeneratedCount})
              </button>
            )}
          </div>
        </div>

        {/* Individual Joining-Date Cycle Selector */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
              Individual Joining-Date Cycle Manager
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch any employee&apos;s cycle to generate, recalculate, or inspect past periods.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {employeeSchedules.map((sched) => {
              const row = currentCycleRows.find((r) => r.employee.id === sched.employee.id)!;
              return (
                <div
                  key={sched.employee.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {renderAvatar(sched.employee)}
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {sched.employee.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {sched.employee.employeeCode} · Joined {formatDateDDMMYYYY(sched.employee.joiningDate)}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={sched.selectedCycle.cycleNumber}
                      onChange={(e) =>
                        setSelectedCycleByEmp((prev) => ({
                          ...prev,
                          [sched.employee.id]: Number(e.target.value),
                        }))
                      }
                      className="px-2.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    >
                      {[...sched.cycles].reverse().map((c) => (
                        <option key={c.cycleNumber} value={c.cycleNumber}>
                          Cycle #{c.cycleNumber}: {formatCompactPeriod(c.startDate, c.endDate)}
                          {c.isCurrent ? ' (Current)' : ''}
                        </option>
                      ))}
                    </select>
                    {sched.selectedPayroll ? (
                      <>
                        {canManage && isPayrollEditableStatus(sched.selectedPayroll.status) && (
                          <button
                            type="button"
                            onClick={() => void handleRecalculateDraft(sched.selectedPayroll!)}
                            className="px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold"
                          >
                            Recalc
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEmployeeDetail(row)}
                          className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold"
                        >
                          Open
                        </button>
                      </>
                    ) : (
                      canManage && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleGenerateForEmployeeCycle(sched.employee, sched.selectedCycle)
                          }
                          className="px-3 py-2 rounded-xl bg-[#0062E6] text-white text-xs font-bold"
                        >
                          Generate
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {renderSharedModals()}
      </div>
    );
  }

  // ============================================================================
  // SCREEN 2: INDIVIDUAL EMPLOYEE PAYROLL DETAILS
  // ============================================================================
  if (screen === 'detail' && detailContext) {
    const {
      employee,
      cycles,
      activeCycle,
      record,
      displayRecord,
      breakdown,
      cycleStart,
      cycleEnd,
      dueDate,
      canEditInline,
      effectiveAdvance,
      effectiveOther,
      empAllAdvances,
      empPeriodAdvances,
      empActiveAdvances,
      empActiveAdvancesTotal,
      empEligibleActiveAdvancesTotal,
      empSettledPeriodAdvances,
      empTotalRecoveredInPeriod,
      empReopenablePeriodAmount,
      empAdvanceLedger,
      empTotalAdvancesGiven,
      empTotalAdvancesRecovered,
      empPeriodAdvancesTotal,
      liveTotalDeductions,
      liveBalance,
      isDirty,
      paymentSummary,
      previousBalance,
      totalPayableInclPrev,
    } = detailContext;

    const visibleEmployeeAdvances =
      advanceFilterScope === 'period'
        ? empPeriodAdvances
        : advanceFilterScope === 'active'
        ? empActiveAdvances
        : empAllAdvances;

    const hasPreviousBalance = Math.abs(previousBalance.totalBalance) >= 0.5;
    const heroAmount = hasPreviousBalance ? totalPayableInclPrev : liveBalance;
    const isExtraPaid = heroAmount < 0;
    const isSettled = heroAmount === 0;
    const payableButtonAmount = Math.max(
      0,
      hasPreviousBalance ? totalPayableInclPrev : paymentSummary.remainingBalance
    );
    const draftPayableButtonAmount = Math.max(
      0,
      hasPreviousBalance ? totalPayableInclPrev : liveBalance
    );
    const medicalLeaveDays = displayRecord.medicalLeaveDays ?? breakdown.medicalLeaveDays ?? 0;
    const totalLeaveDays =
      displayRecord.paidLeaveDays + medicalLeaveDays + displayRecord.unpaidLeaveDays;
    const effectiveRecordStatus = record ? paymentSummary.effectiveStatus : undefined;
    const canMarkSalaryPaid = Boolean(
      canManage && record && isPayrollApprovedForPayment(effectiveRecordStatus || record.status)
    );
    const latestActivePayment =
      paymentSummary.activePayments[paymentSummary.activePayments.length - 1] || null;
    const paidPercent =
      paymentSummary.effectiveTargetAmount > 0
        ? Math.min(
            100,
            Math.round((paymentSummary.totalPaid / paymentSummary.effectiveTargetAmount) * 100)
          )
        : effectiveRecordStatus === 'paid'
        ? 100
        : 0;

    const employeeAllPayments = salaryPayments
      .filter((pm) => pm.employeeId === employee.id)
      .sort(
        (a, b) =>
          (b.paymentDate || '').localeCompare(a.paymentDate || '') ||
          (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)
      );
    const otherCyclePayments = record
      ? employeeAllPayments.filter((pm) => pm.payrollId !== record.id)
      : employeeAllPayments;

    return (
      <div className="max-w-3xl mx-auto space-y-4 pb-6">
        {/* Screen 2 Top Bar: ← Employee Payroll ... Payment History | ⋮ */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              setScreen('overview');
              setDetailMenuOpen(false);
              setCyclePickerOpen(false);
            }}
            className="inline-flex items-center gap-2.5 text-slate-900 dark:text-white font-display font-extrabold text-lg hover:text-blue-600 transition-colors min-w-0"
          >
            <ArrowLeft className="w-5 h-5 shrink-0" />
            <span className="truncate">Employee Payroll</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openPaymentHistory(employee.id, 'detail')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0062E6] dark:text-sky-300 text-xs font-bold shadow-2xs hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>History</span>
              {employeeAllPayments.filter((pm) => pm.status !== 'reversed').length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950 text-[#0052CC] dark:text-sky-200 text-[10px] font-extrabold">
                  {employeeAllPayments.filter((pm) => pm.status !== 'reversed').length}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setDetailMenuOpen((v) => !v)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="More payroll options"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {detailMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setDetailMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-40 py-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailMenuOpen(false);
                        setCyclePickerOpen((v) => !v);
                      }}
                      className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <CalendarClock className="w-4 h-4 text-blue-600" />
                      Switch Salary Cycle
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDetailMenuOpen(false);
                        setNetCalcOpen(true);
                      }}
                      className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <Calculator className="w-4 h-4 text-emerald-600" />
                      Net Salary Calculator
                    </button>
                    {canCustomizePayslip && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailMenuOpen(false);
                          setPayslipSetupOpen(true);
                        }}
                        className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-[#0062E6]" />
                        Customize PDF Payslip
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDetailMenuOpen(false);
                        openPaymentHistory(employee.id, 'detail');
                      }}
                      className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <Receipt className="w-4 h-4 text-emerald-600" />
                      Employee Payment History
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDetailMenuOpen(false);
                        openPaymentHistory('all', 'detail');
                      }}
                      className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <Wallet className="w-4 h-4 text-indigo-600" />
                      All Staff Payment History
                    </button>
                  {canManage && record && isPayrollEditableStatus(record.status) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailMenuOpen(false);
                          void handleRecalculateDraft(record);
                        }}
                        className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                      >
                        <RefreshCw className="w-4 h-4 text-sky-600" />
                        Recalculate from Attendance
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailMenuOpen(false);
                          setAdjForm({
                            allowances: String(record.allowances ?? 0),
                            bonus: String(record.bonus ?? 0),
                            advanceRecovery: String(effectiveAdvance),
                            otherDeductions: String(effectiveOther),
                            notes: record.notes || '',
                          });
                          setEditingAllowances(true);
                          setShowCalcModal(true);
                        }}
                        className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                      >
                        <Edit3 className="w-4 h-4 text-emerald-600" />
                        Edit Bonus / Allowances
                      </button>
                      {record.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailMenuOpen(false);
                            void handleMarkUnderReview(record);
                          }}
                          className="w-full px-3.5 py-2.5 text-left font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-2.5"
                        >
                          <Clock className="w-4 h-4" />
                          Mark Under Review
                        </button>
                      )}
                    </>
                  )}
                  {canManage && record && record.status === 'approved' && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailMenuOpen(false);
                        void handleMarkPaymentPending(record);
                      }}
                      className="w-full px-3.5 py-2.5 text-left font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/40 flex items-center gap-2.5"
                    >
                      <Hourglass className="w-4 h-4" />
                      Mark Payment Pending
                    </button>
                  )}
                  {role === 'SUPER_ADMIN' &&
                    record &&
                    (record.status === 'approved' || record.status === 'payment_pending') &&
                    paymentSummary.totalPaid === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailMenuOpen(false);
                          void handleReopenDraft(record);
                        }}
                        className="w-full px-3.5 py-2.5 text-left font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-2.5"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Reopen to Draft
                      </button>
                    )}
                  {canDelete && record && isPayrollEditableStatus(record.status) && (
                    <button
                      type="button"
                      onClick={async () => {
                        setDetailMenuOpen(false);
                        await deletePayroll(record.id);
                        setSelectedPayrollId(null);
                        setScreen('overview');
                      }}
                      className="w-full px-3.5 py-2.5 text-left font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete Draft Statement
                    </button>
                  )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Employee Profile Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            {renderAvatar(employee, 'lg')}
            <div className="min-w-0">
              <div className="font-display font-extrabold text-base text-slate-900 dark:text-white truncate">
                {employee.fullName}
              </div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                {employee.employeeCode} · {employee.designation || employee.department}
              </div>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                <Calendar className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span>Joining Date: {formatShortDate(employee.joiningDate)}</span>
              </div>
            </div>
          </div>
          <div className="shrink-0 self-start">
            {renderStatusPill(record, liveBalance, effectiveRecordStatus)}
          </div>
        </div>

        {/* Optional Cycle Switcher Bar (opens when tapping Salary Period or ⋮ menu) */}
        {cyclePickerOpen && cycles.length > 0 && (
          <div className="bg-blue-50/90 dark:bg-slate-800 border border-blue-200 dark:border-slate-700 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-bold text-blue-950 dark:text-blue-200">
              Select Joining-Date Salary Cycle
            </span>
            <select
              value={activeCycle?.cycleNumber || 1}
              onChange={(e) => {
                const nextNum = Number(e.target.value);
                setSelectedCycleByEmp((prev) => ({ ...prev, [employee.id]: nextNum }));
                const matched = cycles.find((c) => c.cycleNumber === nextNum);
                const existing = matched
                  ? payrolls.find(
                      (p) =>
                        p.employeeId === employee.id &&
                        p.payrollStartDate === matched.startDate &&
                        p.payrollEndDate === matched.endDate
                    )
                  : null;
                setSelectedPayrollId(existing?.id || null);
                setCyclePickerOpen(false);
              }}
              className="px-3 py-1.5 text-xs font-semibold border border-blue-200 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
            >
              {[...cycles].reverse().map((c) => (
                <option key={c.cycleNumber} value={c.cycleNumber}>
                  Cycle #{c.cycleNumber}: {c.shortLabel}
                  {c.isCurrent ? ' • Current' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 2-Card Strip: Salary Period & Payment Due */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setCyclePickerOpen((v) => !v)}
            className="text-left bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3 shadow-[0_3px_12px_rgba(15,23,42,0.04)] flex items-center gap-2.5 hover:border-blue-200 dark:hover:border-blue-800 transition-colors"
          >
            <div className="w-9 h-9 rounded-xl bg-[#DFFCE8] dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Salary Period
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {formatShortDate(cycleStart).replace(/ \d{4}$/, '')} – {formatShortDate(cycleEnd)}
              </div>
            </div>
          </button>

          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3 shadow-[0_3px_12px_rgba(15,23,42,0.04)] flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FFE4EA] dark:bg-rose-950/60 text-rose-500 dark:text-rose-300 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {record?.status === 'paid' && record.paymentDate ? 'Paid On' : 'Payment Due'}
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {record?.status === 'paid' && record.paymentDate
                  ? formatShortDate(record.paymentDate)
                  : formatShortDate(dueDate)}
              </div>
            </div>
          </div>
        </div>

        {/* HERO BANNER: Net Salary Payable / Extra Paid (Unmistakable!) */}
        <div
          className={`rounded-3xl p-4 sm:p-5 border shadow-[0_6px_20px_rgba(15,23,42,0.06)] flex items-center justify-between gap-3 ${
            isExtraPaid
              ? 'bg-gradient-to-r from-[#FFE8EE] via-[#FFD8E3] to-[#FFC8D7] dark:from-rose-950/80 dark:to-rose-900/50 border-rose-200/90 dark:border-rose-800'
              : isSettled
              ? 'bg-gradient-to-r from-[#ECFDF5] via-[#D1FAE5] to-[#A7F3D0] dark:from-emerald-950/70 dark:to-emerald-900/40 border-emerald-200/90 dark:border-emerald-800'
              : 'bg-gradient-to-r from-[#EAF4FF] via-[#D8ECFF] to-[#C2E2FF] dark:from-blue-950/80 dark:to-sky-900/50 border-sky-200/90 dark:border-sky-800'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${
                isExtraPaid
                  ? 'bg-rose-500 text-white'
                  : isSettled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#1A85FF] text-white'
              }`}
            >
              {isExtraPaid ? <AlertCircle className="w-6 h-6" /> : <Wallet className="w-6 h-6" />}
            </div>
            <div className="min-w-0">
              <div
                className={`text-xs font-bold flex flex-wrap items-center gap-1.5 ${
                  isExtraPaid
                    ? 'text-rose-900 dark:text-rose-200'
                    : isSettled
                    ? 'text-emerald-900 dark:text-emerald-200'
                    : 'text-[#0F3D8A] dark:text-sky-200'
                }`}
              >
                <span>
                  {isExtraPaid
                    ? hasPreviousBalance
                      ? 'Extra Paid (incl. Previous Balance)'
                      : 'Extra Paid (Employee Owes You)'
                    : isSettled
                    ? 'Account Settled'
                    : hasPreviousBalance
                    ? 'Net Salary Payable (incl. Previous Balance)'
                    : 'Net Salary Payable'}
                </span>
                {isDirty && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Unsaved
                  </span>
                )}
              </div>
              <div
                className={`font-display tabular-nums text-3xl font-extrabold tracking-tight mt-0.5 ${
                  isExtraPaid
                    ? 'text-rose-700 dark:text-rose-300'
                    : isSettled
                    ? 'text-emerald-800 dark:text-emerald-200'
                    : 'text-[#0052CC] dark:text-white'
                }`}
              >
                {formatINR(heroAmount)}
              </div>
              <div
                className={`text-[11px] font-semibold mt-0.5 ${
                  isExtraPaid
                    ? 'text-rose-800/90 dark:text-rose-300'
                    : isSettled
                    ? 'text-emerald-800/80 dark:text-emerald-300'
                    : 'text-sky-900/75 dark:text-sky-200/80'
                }`}
              >
                {hasPreviousBalance
                  ? `This cycle ${liveBalance < 0 ? '−' : ''}${formatINR(Math.abs(liveBalance))} (Earned ${formatINR(displayRecord.grossEarnings)} − Ded ${formatINR(liveTotalDeductions)}) · Prev ${previousBalance.totalBalance > 0 ? '+' : '−'}${formatINR(Math.abs(previousBalance.totalBalance))}`
                  : isExtraPaid
                  ? `You gave ${formatINR(Math.abs(liveBalance))} extra · Earned ${formatINR(displayRecord.grossEarnings)} − Ded ${formatINR(liveTotalDeductions)}`
                  : isSettled
                  ? 'Nothing to pay or recover for this cycle'
                  : `To pay ${employee.fullName.split(' ')[0]} · Earned ${formatINR(displayRecord.grossEarnings)} − Ded ${formatINR(liveTotalDeductions)}`}
              </div>
            </div>
          </div>

          <GoldCoinsIllustration negative={isExtraPaid} />
        </div>

        {/* PREVIOUS MONTH BALANCE (CARRY-FORWARD) STRIP — shown whenever prior periods have unpaid due or extra paid credit */}
        {previousBalance.totalBalance !== 0 && (
          <div
            className={`rounded-2xl border px-4 py-3 space-y-2 shadow-2xs ${
              previousBalance.totalBalance > 0
                ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80'
                : 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div
                  className={`font-display font-extrabold flex items-center gap-1.5 ${
                    previousBalance.totalBalance > 0
                      ? 'text-amber-950 dark:text-amber-200'
                      : 'text-emerald-950 dark:text-emerald-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {previousBalance.totalBalance > 0
                      ? 'Previous Month Balance (Due)'
                      : 'Previous Month Balance (Extra Paid Credit)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                  {previousBalance.totalBalance > 0
                    ? 'Carried forward unpaid balance from earlier pay period(s)'
                    : 'Extra amount paid in earlier pay period(s) — deduct from next payout'}
                </p>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`font-display tabular-nums text-base font-extrabold ${
                    previousBalance.totalBalance > 0
                      ? 'text-amber-800 dark:text-amber-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {previousBalance.totalBalance > 0
                    ? `+${formatINR(previousBalance.totalBalance)}`
                    : `−${formatINR(Math.abs(previousBalance.totalBalance))}`}
                </div>
              </div>
            </div>

            {previousBalance.items.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {previousBalance.items.map((item) => {
                  const matchedCycle = cycles.find(
                    (c) => c.startDate === item.startDate && c.endDate === item.endDate
                  );
                  return (
                    <button
                      key={`${item.startDate}_${item.endDate}`}
                      type="button"
                      onClick={() => {
                        if (matchedCycle) {
                          setSelectedCycleByEmp((prev) => ({
                            ...prev,
                            [employee.id]: matchedCycle.cycleNumber,
                          }));
                        }
                        setSelectedPayrollId(item.payrollId || null);
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition hover:opacity-85 ${
                        item.balance > 0
                          ? 'bg-white/80 dark:bg-amber-900/40 border-amber-200 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                          : 'bg-white/80 dark:bg-emerald-900/40 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                      }`}
                    >
                      <span>{item.periodLabel}:</span>
                      <span className="font-mono">
                        {item.balance > 0
                          ? `+${formatINR(item.balance)}`
                          : `−${formatINR(Math.abs(item.balance))}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Total Payable (incl. Previous Balance)
              </span>
              <span
                className={`font-display tabular-nums text-sm font-extrabold ${
                  totalPayableInclPrev < 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-[#0052CC] dark:text-sky-300'
                }`}
              >
                {totalPayableInclPrev < 0
                  ? `Extra Paid ${formatINR(Math.abs(totalPayableInclPrev))}`
                  : formatINR(totalPayableInclPrev)}
              </span>
            </div>
          </div>
        )}

        {/* ABOVE-THE-FOLD "MARK SALARY AS PAID" ACTION BAR (Immediately visible on mobile & desktop) */}
        {canMarkSalaryPaid && record ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <button
              type="button"
              onClick={() => setPaymentModalRecord(record)}
              className="sm:col-span-8 w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#15803D] hover:opacity-95 active:scale-[0.99] transition-all text-white font-display font-extrabold text-sm sm:text-base shadow-[0_8px_20px_rgba(22,163,74,0.34)] flex items-center justify-center gap-2.5"
            >
              <Banknote className="w-5 h-5 shrink-0" />
              <span>
                {isExtraPaid && payableButtonAmount === 0
                  ? 'Settle Cycle (Carry Extra Paid)'
                  : 'Mark Salary as Paid'}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/20 text-xs font-extrabold tabular-nums">
                {isExtraPaid && payableButtonAmount === 0
                  ? `₹0 · −${formatINR(Math.abs(heroAmount))} adv`
                  : formatINR(payableButtonAmount)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('advances')}
              className="sm:col-span-4 py-3 px-4 rounded-2xl bg-[#FFF3DC] dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-display font-extrabold text-sm hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
            >
              <HandCoins className="w-4 h-4 shrink-0" />
              <span>Pay Advance</span>
            </button>
          </div>
        ) : record && effectiveRecordStatus === 'paid' ? (
          <div className="rounded-2xl bg-gradient-to-r from-[#E2FDE9] to-[#D1FAE5] dark:from-emerald-950/60 dark:to-emerald-900/40 border border-emerald-200 dark:border-emerald-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <div className="font-display font-extrabold text-sm text-emerald-950 dark:text-emerald-100">
                  Salary Paid in Full ({formatINR(paymentSummary.totalPaid)})
                </div>
                <div className="text-[11px] font-medium text-emerald-800/80 dark:text-emerald-300/80">
                  {paymentSummary.lastPaymentDate
                    ? `Paid on ${formatDateDDMMYYYY(paymentSummary.lastPaymentDate)} via ${getPaymentMethodLabel(paymentSummary.lastPaymentMethod)}`
                    : 'Settlement locked in payment ledger'}
                </div>
              </div>
            </div>
            {latestActivePayment && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewPaymentReceipt({
                      payment: latestActivePayment,
                      employee,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EEF5FF] dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#0062E6] dark:text-sky-300 text-xs font-bold hover:opacity-90"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Image
                </button>
                <button
                  type="button"
                  onClick={() => generatePaymentReceiptPDF(latestActivePayment, employee, settings)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold hover:bg-emerald-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Receipt
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareReceiptWhatsApp(latestActivePayment, employee)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#16A34A] text-white text-xs font-bold hover:bg-[#15803D]"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  WhatsApp
                </button>
              </div>
            )}
          </div>
        ) : canManage ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <button
              type="button"
              onClick={async () => {
                let targetRecord = record;
                if (!targetRecord && activeCycle) {
                  targetRecord = await handleGenerateForEmployeeCycle(employee, activeCycle);
                }
                if (!targetRecord) return;
                if (isDirty) {
                  targetRecord = (await handleSaveDetailDeductions()) || targetRecord;
                }
                const approvedRec: PayrollRecord = {
                  ...targetRecord,
                  status: 'approved',
                  approvedBy: currentUserProfile?.displayName || 'Admin',
                  clientUpdatedAt: Date.now(),
                };
                await savePayroll(approvedRec, false);
                setSelectedPayrollId(approvedRec.id);
                setPaymentModalRecord(approvedRec);
              }}
              className="sm:col-span-8 w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#15803D] hover:opacity-95 active:scale-[0.99] transition-all text-white font-display font-extrabold text-sm sm:text-base shadow-[0_8px_20px_rgba(22,163,74,0.34)] flex items-center justify-center gap-2.5"
            >
              <Banknote className="w-5 h-5 shrink-0" />
              <span>
                {isExtraPaid && draftPayableButtonAmount === 0
                  ? 'Settle Cycle (Carry Extra Paid)'
                  : 'Mark Salary as Paid'}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/20 text-xs font-extrabold tabular-nums">
                {isExtraPaid && draftPayableButtonAmount === 0
                  ? `₹0 · −${formatINR(Math.abs(heroAmount))} adv`
                  : formatINR(draftPayableButtonAmount)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('advances')}
              className="sm:col-span-4 py-3 px-4 rounded-2xl bg-[#FFF3DC] dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-display font-extrabold text-sm hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
            >
              <HandCoins className="w-4 h-4 shrink-0" />
              <span>Pay Advance</span>
            </button>
          </div>
        ) : null}

        {/* PERFECT ATTENDANCE BONUS ELIGIBILITY STRIP */}
        {(() => {
          const empPunctuality = punctualitySummary.rows.find(
            (r) => r.employee.id === employee.id
          );
          if (
            !empPunctuality ||
            !empPunctuality.isPerfectAttendanceEligible ||
            empPunctuality.perfectBonusAmount <= 0
          ) {
            return null;
          }
          const bonusAlreadyApplied =
            displayRecord.bonus >= empPunctuality.perfectBonusAmount;
          const canApplyNow =
            canManage && (!record || isPayrollEditableStatus(record.status));

          return (
            <div className="rounded-2xl bg-[#FFFBEB] dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <Award className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0">
                  <div className="font-display font-extrabold text-amber-950 dark:text-amber-100 flex items-center gap-1.5 flex-wrap">
                    <span>Perfect Attendance Bonus Eligible</span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                      <Flame className="w-3.5 h-3.5 text-amber-500" />
                      {empPunctuality.currentOnTimeStreak}d streak · 0 late · 0 absent
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80 mt-0.5">
                    {punctualitySummary.monthLabel} punctuality score:{' '}
                    <strong className="tabular-nums">
                      {empPunctuality.punctualityScorePct}%
                    </strong>{' '}
                    · Configured bonus:{' '}
                    <strong className="tabular-nums">
                      {formatINR(empPunctuality.perfectBonusAmount)}
                    </strong>
                  </p>
                </div>
              </div>

              {bonusAlreadyApplied ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold shrink-0 tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Bonus Applied ({formatINR(displayRecord.bonus)})</span>
                </div>
              ) : canApplyNow ? (
                <button
                  type="button"
                  onClick={async () => {
                    let targetRecord = record;
                    if (!targetRecord && activeCycle) {
                      targetRecord = await handleGenerateForEmployeeCycle(
                        employee,
                        activeCycle
                      );
                    }
                    if (!targetRecord) return;
                    const noteSuffix = 'Perfect Attendance Bonus';
                    const nextNotes = targetRecord.notes
                      ? targetRecord.notes.includes(noteSuffix)
                        ? targetRecord.notes
                        : `${targetRecord.notes} · ${noteSuffix}`
                      : noteSuffix;
                    const updated = applyPayrollManualAdjustments(targetRecord, {
                      allowances: targetRecord.allowances,
                      bonus: empPunctuality.perfectBonusAmount,
                      advanceRecovery: targetRecord.advanceRecovery,
                      otherDeductions: targetRecord.otherDeductions,
                      notes: nextNotes,
                    });
                    await savePayroll(updated, false);
                    setSelectedPayrollId(updated.id);
                    notify(
                      `Applied ${formatINR(empPunctuality.perfectBonusAmount)} Perfect Attendance Bonus to ${employee.fullName}.`
                    );
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-2xs shrink-0 transition"
                >
                  <Gift className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Apply {formatINR(empPunctuality.perfectBonusAmount)} Bonus
                  </span>
                </button>
              ) : null}
            </div>
          );
        })()}

        {/* ATTENDANCE SUMMARY CARD */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
              <Users className="w-4 h-4 text-[#1A85FF]" />
              <span>Attendance Summary</span>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('attendance', { attendanceDate: cycleStart })}
              className="inline-flex items-center gap-0.5 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-blue-600"
            >
              <span>{displayRecord.totalDaysInMonth} Days</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 4 Pastel Attendance Stat Tiles */}
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded-2xl bg-[#E3FCEB] dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-800/60 p-2.5 text-center">
              <div className="w-6 h-6 mx-auto rounded-full bg-emerald-500 text-white flex items-center justify-center">
                <Check className="w-3.5 h-3.5 stroke-[2.8]" />
              </div>
              <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                {displayRecord.presentDays}
              </div>
              <div className="text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-300">
                Present
              </div>
            </div>

            <div className="rounded-2xl bg-[#FFE4EA] dark:bg-rose-950/50 border border-rose-200/60 dark:border-rose-800/60 p-2.5 text-center">
              <div className="w-6 h-6 mx-auto rounded-full bg-rose-500 text-white flex items-center justify-center">
                <X className="w-3.5 h-3.5 stroke-[2.8]" />
              </div>
              <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                {displayRecord.absentDays}
              </div>
              <div className="text-[11px] font-semibold text-rose-900/80 dark:text-rose-300">
                Absent
              </div>
            </div>

            <div className="rounded-2xl bg-[#FFF4CC] dark:bg-amber-950/50 border border-amber-200/60 dark:border-amber-800/60 p-2.5 text-center">
              <div className="w-6 h-6 mx-auto rounded-full bg-amber-500 text-white flex items-center justify-center">
                <Clock className="w-3.5 h-3.5 stroke-[2.5]" />
              </div>
              <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                {displayRecord.halfDays}
              </div>
              <div className="text-[11px] font-semibold text-amber-900/80 dark:text-amber-300">
                Half Day
              </div>
            </div>

            <div className="rounded-2xl bg-[#EFE5FF] dark:bg-purple-950/50 border border-purple-200/60 dark:border-purple-800/60 p-2.5 text-center">
              <div className="w-6 h-6 mx-auto rounded-full bg-purple-500 text-white flex items-center justify-center">
                <Umbrella className="w-3.5 h-3.5 stroke-[2.4]" />
              </div>
              <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                {totalLeaveDays}
              </div>
              <div className="text-[11px] font-semibold text-purple-900/80 dark:text-purple-300">
                Leave
              </div>
            </div>
          </div>

          {/* 4 Compact Secondary Chips: Medical Leave, Weekly Off, Holiday, Pending/Unmarked */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl bg-[#ECFEFC] dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800/60 px-2.5 py-2 flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <div className="min-w-0 leading-tight">
                <div className="font-display tabular-nums text-xs font-extrabold text-teal-950 dark:text-teal-100">
                  {medicalLeaveDays}
                </div>
                <div className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 truncate">
                  Medical Leave
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700/70 px-2.5 py-2 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
              <div className="min-w-0 leading-tight">
                <div className="font-display tabular-nums text-xs font-extrabold text-slate-900 dark:text-white">
                  {displayRecord.weeklyOffDays}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  Weekly Off
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700/70 px-2.5 py-2 flex items-center gap-2">
              <Gift className="w-4 h-4 text-rose-500 shrink-0" />
              <div className="min-w-0 leading-tight">
                <div className="font-display tabular-nums text-xs font-extrabold text-slate-900 dark:text-white">
                  {displayRecord.holidayDays}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  Holiday
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700/70 px-2.5 py-2 flex items-center gap-2">
              <Hourglass className="w-4 h-4 text-blue-500 shrink-0" />
              <div className="min-w-0 leading-tight">
                <div className="font-display tabular-nums text-xs font-extrabold text-slate-900 dark:text-white">
                  {breakdown.unmarkedWorkingDays}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                  Pending
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* PER-EMPLOYEE ATTENDANCE HEATMAP (Cycle & Calendar Month) */}
        <EmployeeAttendanceHeatmap
          employee={employee}
          attendance={attendance}
          cycleStart={cycleStart}
          cycleEnd={cycleEnd}
          weeklyOffDays={settings.weeklyOffDays}
          publicHolidays={settings.publicHolidays}
          todayISO={todayISO}
          onOpenDate={(isoDate) =>
            navigateTo('attendance', { attendanceSubTab: 'manual', attendanceDate: isoDate })
          }
        />

        {/* SALARY BREAKDOWN CARD */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3">
          <button
            type="button"
            onClick={() => setBreakdownExpanded((v) => !v)}
            className="w-full flex items-center justify-between"
          >
            <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
              <span className="w-6 h-6 rounded-full bg-[#1A85FF] text-white flex items-center justify-center text-xs font-extrabold">
                ₹
              </span>
              <span>Salary Breakdown</span>
            </div>
            {breakdownExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {breakdownExpanded && (
            <div className="space-y-3">
              {/* Earnings Sub-block */}
              <div className="space-y-2">
                <div className="rounded-2xl bg-[#E5FAEC] dark:bg-emerald-950/50 px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Earnings</span>
                  </div>
                  <span className="font-display tabular-nums text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
                    {formatINR(displayRecord.grossEarnings)}
                  </span>
                </div>

                <div className="px-2 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        Basic Salary (Payable)
                      </span>
                      <span className="block text-[10px] text-slate-400">
                        {displayRecord.payableWorkingDays} payable day{displayRecord.payableWorkingDays === 1 ? '' : 's'} × {formatINR(breakdown.dailyRate)}/day
                      </span>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatINR(displayRecord.monthlyBasicSalary)}
                    </span>
                  </div>

                  {medicalLeaveDays > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#ECFEFC] dark:bg-teal-950/35 border border-teal-200/70 dark:border-teal-800/50 px-2.5 py-1.5">
                      <span className="font-semibold text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                        <HeartPulse className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                        <span>
                          Medical Leave ({medicalLeaveDays}d ·{' '}
                          {breakdown.medicalLeavePayMode === 'unpaid'
                            ? 'Unpaid'
                            : breakdown.medicalLeavePayMode === 'half_paid'
                            ? '50% Paid'
                            : 'Full Paid'}
                          )
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-teal-800 dark:text-teal-300">
                        {breakdown.medicalLeavePayMode === 'unpaid'
                          ? '₹0 (Unpaid)'
                          : `Incl. ${formatINR(breakdown.medicalLeavePay)}`}
                      </span>
                    </div>
                  )}

                  {displayRecord.overtimePay > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        Overtime ({displayRecord.overtimeHours} hrs)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatINR(displayRecord.overtimePay)}
                      </span>
                    </div>
                  )}

                  {displayRecord.allowances > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        Allowances
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatINR(displayRecord.allowances)}
                      </span>
                    </div>
                  )}

                  {displayRecord.bonus > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        Bonus
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatINR(displayRecord.bonus)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Deductions Sub-block */}
              <div className="space-y-2">
                <div className="rounded-2xl bg-[#FFE8EE] dark:bg-rose-950/50 px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-rose-900 dark:text-rose-200">
                    <Coins className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <span>Deductions</span>
                  </div>
                  <span className="font-display tabular-nums text-sm font-extrabold text-rose-700 dark:text-rose-300">
                    {formatINR(liveTotalDeductions)}
                  </span>
                </div>

                <div className="px-2 space-y-2.5 text-xs">
                  {canEditInline ? (
                    <>
                      {/* Salary Advance Recovery (Editable) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <label className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                              <HandCoins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>Salary Advance</span>
                            </label>
                            {(empEligibleActiveAdvancesTotal > 0 || empTotalRecoveredInPeriod > 0) && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                                <span>
                                  Eligible active up to {formatShortDate(cycleEnd)}:{' '}
                                  {formatINR(empEligibleActiveAdvancesTotal)}
                                  {empTotalRecoveredInPeriod > 0 && record?.status !== 'paid'
                                    ? ` · ${formatINR(empTotalRecoveredInPeriod)} already settled`
                                    : ''}
                                </span>
                                {empEligibleActiveAdvancesTotal > 0 &&
                                  Number(detailAdvanceDraft) !== empEligibleActiveAdvancesTotal && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDetailAdvanceDraft(String(empEligibleActiveAdvancesTotal))
                                      }
                                      className="px-1.5 py-0.2 rounded-md bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 hover:underline font-bold"
                                    >
                                      Apply full
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-slate-400 font-semibold">₹</span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={detailAdvanceDraft}
                              onChange={(e) => setDetailAdvanceDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveDetailDeductions();
                                }
                              }}
                              className="w-24 px-2.5 py-1.5 text-right font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-xl bg-amber-50/70 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <label className="font-semibold text-slate-700 dark:text-slate-200">
                          Other Deduction
                        </label>
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400 font-semibold">₹</span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={detailOtherDedDraft}
                            onChange={(e) => setDetailOtherDedDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveDetailDeductions();
                              }
                            }}
                            className="w-24 px-2.5 py-1.5 text-right font-mono font-bold text-rose-700 dark:text-rose-300 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 outline-none"
                          />
                        </div>
                      </div>

                      {(displayRecord.pfEmployeeDeduction || 0) > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 dark:text-slate-300">
                            PF Deduction (Employee {settings.pfEmployeeRatePct ?? 12}%)
                          </span>
                          <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                            {formatINR(displayRecord.pfEmployeeDeduction || 0)}
                          </span>
                        </div>
                      )}

                      {(displayRecord.esiEmployeeDeduction || 0) > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 dark:text-slate-300">
                            ESI Deduction (Employee {settings.esiEmployeeRatePct ?? 0.75}%)
                          </span>
                          <span className="font-mono font-semibold text-teal-700 dark:text-teal-300 tabular-nums">
                            {formatINR(displayRecord.esiEmployeeDeduction || 0)}
                          </span>
                        </div>
                      )}

                      {displayRecord.unpaidLeaveDeduction > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 dark:text-slate-300">
                            Unpaid Leave Deduction
                          </span>
                          <span className="font-mono font-semibold text-rose-700 dark:text-rose-300">
                            {formatINR(displayRecord.unpaidLeaveDeduction)}
                          </span>
                        </div>
                      )}

                      {((displayRecord.pfEmployerContribution || 0) > 0 ||
                        (displayRecord.esiEmployerContribution || 0) > 0) && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-1">
                          <span>Employer Statutory Share (Not deducted):</span>
                          <span className="font-mono font-bold tabular-nums text-slate-800 dark:text-slate-100">
                            {(displayRecord.pfEmployerContribution || 0) > 0
                              ? `PF ${formatINR(displayRecord.pfEmployerContribution || 0)}`
                              : ''}
                            {(displayRecord.pfEmployerContribution || 0) > 0 &&
                            (displayRecord.esiEmployerContribution || 0) > 0
                              ? ' · '
                              : ''}
                            {(displayRecord.esiEmployerContribution || 0) > 0
                              ? `ESI ${formatINR(displayRecord.esiEmployerContribution || 0)}`
                              : ''}
                          </span>
                        </div>
                      )}

                      {isDirty && (
                        <button
                          type="button"
                          onClick={() => void handleSaveDetailDeductions()}
                          className="w-full py-2 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-xs hover:opacity-95"
                        >
                          Save Deductions
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                            <HandCoins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>Salary Advance</span>
                          </span>
                          {!record && empEligibleActiveAdvancesTotal > 0 && (
                            <span className="block text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                              Auto-adjusted from advances up to {formatShortDate(cycleEnd)} (
                              {formatINR(empEligibleActiveAdvancesTotal)})
                            </span>
                          )}
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            effectiveAdvance > 0
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {formatINR(effectiveAdvance)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          Other Deduction
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatINR(effectiveOther)}
                        </span>
                      </div>
                      {(displayRecord.pfEmployeeDeduction || 0) > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            PF Deduction (Employee {settings.pfEmployeeRatePct ?? 12}%)
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                            {formatINR(displayRecord.pfEmployeeDeduction || 0)}
                          </span>
                        </div>
                      )}
                      {(displayRecord.esiEmployeeDeduction || 0) > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            ESI Deduction (Employee {settings.esiEmployeeRatePct ?? 0.75}%)
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-300">
                            {formatINR(displayRecord.esiEmployeeDeduction || 0)}
                          </span>
                        </div>
                      )}
                      {displayRecord.unpaidLeaveDeduction > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            Unpaid Leave Deduction
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-300">
                            {formatINR(displayRecord.unpaidLeaveDeduction)}
                          </span>
                        </div>
                      )}
                      {((displayRecord.pfEmployerContribution || 0) > 0 ||
                        (displayRecord.esiEmployerContribution || 0) > 0) && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-1">
                          <span>Employer Statutory Share (Not deducted):</span>
                          <span className="font-mono font-bold tabular-nums text-slate-800 dark:text-slate-100">
                            {(displayRecord.pfEmployerContribution || 0) > 0
                              ? `PF ${formatINR(displayRecord.pfEmployerContribution || 0)}`
                              : ''}
                            {(displayRecord.pfEmployerContribution || 0) > 0 &&
                            (displayRecord.esiEmployerContribution || 0) > 0
                              ? ' · '
                              : ''}
                            {(displayRecord.esiEmployerContribution || 0) > 0
                              ? `ESI ${formatINR(displayRecord.esiEmployerContribution || 0)}`
                              : ''}
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  {/* Helpful explanation & 1-tap recovery whenever advances assigned to this unpaid cycle are already marked Settled or partially Recovered */}
                  {empTotalRecoveredInPeriod > 0 &&
                    record?.status !== 'paid' && (
                      <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/70 p-2.5 space-y-2">
                        <div className="flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <span>
                            <strong className="font-mono tabular-nums">
                              {formatINR(empTotalRecoveredInPeriod)}
                            </strong>{' '}
                            across {empSettledPeriodAdvances.length}{' '}
                            {empSettledPeriodAdvances.length === 1 ? 'advance' : 'advances'} in this
                            cycle is already marked <strong>Settled / Recovered</strong>, so only
                            the remaining{' '}
                            <strong className="font-mono tabular-nums">
                              {formatINR(empEligibleActiveAdvancesTotal)}
                            </strong>{' '}
                            active balance was auto-deducted (out of{' '}
                            <strong className="font-mono tabular-nums">
                              {formatINR(empPeriodAdvancesTotal)}
                            </strong>{' '}
                            assigned).
                          </span>
                        </div>
                        {canManage && paymentSummary.totalPaid === 0 && (
                          <button
                            type="button"
                            disabled={reopeningAdvances}
                            onClick={async () => {
                              setReopeningAdvances(true);
                              try {
                                const needsManualReset =
                                  empTotalRecoveredInPeriod - empReopenablePeriodAmount > 0.005;
                                const res = await reopenPeriodAdvances(
                                  employee.id,
                                  cycleStart,
                                  cycleEnd,
                                  record?.id,
                                  { includeManualSettlements: needsManualReset }
                                );
                                if (res.updatedPayroll) {
                                  setDetailAdvanceDraft(String(res.updatedPayroll.advanceRecovery));
                                }
                              } finally {
                                setReopeningAdvances(false);
                              }
                            }}
                            className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-[11px] font-bold shadow-2xs inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>
                              {reopeningAdvances
                                ? 'Reopening Period Advances…'
                                : `Reopen ${formatINR(empTotalRecoveredInPeriod)} & Include in This Payroll`}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                </div>
              </div>

              {/* Net Salary Payable / Extra Paid Summary Strip */}
              <div
                className={`rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2 ${
                  isExtraPaid
                    ? 'bg-[#FFE8EE] dark:bg-rose-950/60'
                    : 'bg-[#E8F3FF] dark:bg-blue-950/60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Wallet
                    className={`w-4 h-4 ${
                      isExtraPaid ? 'text-rose-600 dark:text-rose-300' : 'text-[#0062E6] dark:text-sky-300'
                    }`}
                  />
                  <span
                    className={`text-xs font-extrabold ${
                      isExtraPaid
                        ? 'text-rose-900 dark:text-rose-200'
                        : 'text-[#0F3D8A] dark:text-sky-200'
                    }`}
                  >
                    {isExtraPaid ? 'Extra Paid (To Recover)' : 'Net Salary Payable'}
                  </span>
                </div>
                <span
                  className={`font-display tabular-nums text-lg font-extrabold ${
                    isExtraPaid
                      ? 'text-rose-700 dark:text-rose-300'
                      : 'text-[#0052CC] dark:text-white'
                  }`}
                >
                  {formatINR(liveBalance)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* DATEWISE SALARY ADVANCES GIVEN CARD (Always visible on Individual Payroll Details) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white min-w-0">
              <div className="w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
                <HandCoins className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Salary Advances Given</span>
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold shrink-0">
                {empAllAdvances.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('advances')}
              className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline shrink-0"
            >
              {canManage ? '+ Pay Advance →' : 'Manage →'}
            </button>
          </div>

          {empAllAdvances.length > 0 ? (
            <>
              {/* 4-Part Advance Ledger Tiles (2x2 on mobile, 4-col on desktop) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-2xl bg-[#FFF6CC] dark:bg-amber-950/40 p-2.5">
                  <div className="text-[10px] font-bold text-amber-900/80 dark:text-amber-300 truncate">
                    Advance Given
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 truncate">
                    {formatINR(empTotalAdvancesGiven)}
                  </div>
                  <div className="text-[9px] font-semibold text-amber-900/70 dark:text-amber-300/80 truncate mt-0.5">
                    {empAdvanceLedger.givenInCycle > 0
                      ? `${formatINR(empAdvanceLedger.givenInCycle)} in cycle`
                      : 'Cash / bank total'}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#F1ECFF] dark:bg-indigo-950/45 p-2.5">
                  <div className="text-[10px] font-bold text-indigo-900/80 dark:text-indigo-300 truncate">
                    Assigned to Cycle
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-indigo-800 dark:text-indigo-200 mt-0.5 truncate">
                    {formatINR(empAdvanceLedger.assignedToCycle)}
                  </div>
                  <div className="text-[9px] font-semibold text-indigo-800/75 dark:text-indigo-300/80 truncate mt-0.5">
                    {empAdvanceLedger.assignedPrevMonthCount > 0
                      ? `Incl. ${formatINR(empAdvanceLedger.assignedPrevMonthTotal)} prev-mo`
                      : 'This salary month'}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#E2FDE9] dark:bg-emerald-950/40 p-2.5">
                  <div className="text-[10px] font-bold text-emerald-900/80 dark:text-emerald-300 truncate">
                    Deducted (Salary)
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5 truncate">
                    {formatINR(empAdvanceLedger.deductedFromSalary)}
                  </div>
                  <div className="text-[9px] font-semibold text-emerald-800/75 dark:text-emerald-300/80 truncate mt-0.5">
                    {empAdvanceLedger.manualRepaid > 0
                      ? `+ ${formatINR(empAdvanceLedger.manualRepaid)} cash repaid`
                      : `Total rec: ${formatINR(empTotalAdvancesRecovered)}`}
                  </div>
                </div>
                <div
                  className={`rounded-2xl p-2.5 ${
                    empActiveAdvancesTotal > 0
                      ? 'bg-[#FFE8EE] dark:bg-rose-950/40'
                      : 'bg-[#E8F3FF] dark:bg-blue-950/40'
                  }`}
                >
                  <div
                    className={`text-[10px] font-bold truncate ${
                      empActiveAdvancesTotal > 0
                        ? 'text-rose-900/80 dark:text-rose-300'
                        : 'text-sky-900/80 dark:text-sky-300'
                    }`}
                  >
                    Remaining Bal
                  </div>
                  <div
                    className={`font-display tabular-nums text-sm font-extrabold mt-0.5 truncate ${
                      empActiveAdvancesTotal > 0
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-[#0052CC] dark:text-sky-300'
                    }`}
                  >
                    {formatINR(empActiveAdvancesTotal)}
                  </div>
                  <div className="text-[9px] font-semibold text-slate-600/80 dark:text-slate-400 truncate mt-0.5">
                    {empActiveAdvances.length} active
                  </div>
                </div>
              </div>

              {/* Filter Scope Pills: All | This Period | Active */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'all', label: `All (${empAllAdvances.length})` },
                    {
                      id: 'period',
                      label: `This Period (${empPeriodAdvances.length})${
                        empPeriodAdvancesTotal > 0 ? ` · ${formatINR(empPeriodAdvancesTotal)}` : ''
                      }`,
                    },
                    { id: 'active', label: `Active (${empActiveAdvances.length})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAdvanceFilterScope(opt.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
                      advanceFilterScope === opt.id
                        ? 'bg-amber-500 text-white shadow-2xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-amber-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Clear explanation whenever advances dated in This Period still have Active balance */}
              {(() => {
                const periodActiveTotal = Math.round(
                  empPeriodAdvances
                    .filter((a) => a.status === 'active' && a.outstandingBalance > 0)
                    .reduce((s, a) => s + a.outstandingBalance, 0) * 100
                ) / 100;
                if (periodActiveTotal <= 0) return null;
                const isPayrollPaidOrPartial = Boolean(
                  record && (record.status === 'paid' || record.status === 'partially_paid')
                );
                return (
                  <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/70 px-3 py-2.5 text-[11px] text-amber-950 dark:text-amber-200 leading-relaxed flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      {isPayrollPaidOrPartial ? (
                        <>
                          <strong>Why still Active?</strong> Out of{' '}
                          <strong className="font-mono tabular-nums">
                            {formatINR(empPeriodAdvancesTotal)}
                          </strong>{' '}
                          given in this period,{' '}
                          <strong className="font-mono tabular-nums">
                            {formatINR(record?.advanceRecovery || 0)}
                          </strong>{' '}
                          was deducted in this payroll (applied oldest-first). The remaining{' '}
                          <strong className="font-mono tabular-nums">
                            {formatINR(periodActiveTotal)}
                          </strong>{' '}
                          carries into the next payroll — or tap <strong>Mark Settled</strong> below
                          if already collected in cash/UPI.
                        </>
                      ) : (
                        <>
                          <strong className="font-mono tabular-nums">
                            {formatINR(periodActiveTotal)}
                          </strong>{' '}
                          from this period stays <strong>Active</strong> until this salary is paid
                          {effectiveAdvance > 0 && effectiveAdvance < periodActiveTotal
                            ? ` (currently ${formatINR(effectiveAdvance)} is set to deduct here; tap "Apply full" above to deduct all)`
                            : ''}
                          .
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Datewise Advance Ledger Rows */}
              {visibleEmployeeAdvances.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  {advanceFilterScope === 'period'
                    ? `No salary advances were given between ${formatCompactPeriod(cycleStart, cycleEnd)}.`
                    : 'No active outstanding salary advances.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {visibleEmployeeAdvances.map((adv) => {
                    const isInCurrentPeriod =
                      adv.advanceDate >= cycleStart && adv.advanceDate <= cycleEnd;
                    const isAssignedHere = isAdvanceAssignedToPeriod(adv, cycleStart, cycleEnd);
                    const isDatedAfterCycle = Boolean(adv.advanceDate && adv.advanceDate > cycleEnd);
                    const isPayrollPaidOrPartial = Boolean(
                      record && (record.status === 'paid' || record.status === 'partially_paid')
                    );
                    const isActiveAdv = adv.status === 'active' && adv.outstandingBalance > 0;
                    const isConfirmingSettle = confirmSettleAdvId === adv.id;
                    const isSettlingThis = settlingAdvId === adv.id;
                    const isReassigningThis = reassigningAdvId === adv.id;
                    return (
                      <div
                        key={adv.id}
                        className={`rounded-2xl border px-3 py-2.5 text-xs space-y-1.5 ${
                          isAssignedHere && isDatedAfterCycle
                            ? 'bg-indigo-50/75 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-800/60'
                            : isActiveAdv
                            ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/60'
                            : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                                <Calendar className="w-3 h-3 text-amber-600 shrink-0" />
                                <span>{formatShortDate(adv.advanceDate)}</span>
                              </span>
                              {isAssignedHere && (adv.adjustedInPreviousMonth || isDatedAfterCycle) ? (
                                <span className="px-1.5 py-0.2 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 text-[10px] font-extrabold">
                                  Adjusted in Prev Month
                                </span>
                              ) : isInCurrentPeriod ? (
                                <span className="px-1.5 py-0.2 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#0052CC] dark:text-sky-300 text-[10px] font-bold">
                                  This Period
                                </span>
                              ) : adv.adjustedInPreviousMonth && adv.targetPayrollLabel ? (
                                <span className="px-1.5 py-0.2 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 text-[10px] font-bold">
                                  Adjusted in Prev Month · {adv.targetPayrollLabel}
                                </span>
                              ) : null}
                              <span
                                className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
                                  isActiveAdv
                                    ? 'bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                }`}
                              >
                                {isActiveAdv ? 'Active' : 'Settled'}
                              </span>
                            </div>
                            {adv.reason && (
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                                {adv.reason}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white">
                              {formatINR(adv.amount)}
                            </div>
                            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              Given
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5 pt-1.5 border-t border-slate-200/60 dark:border-slate-700/60 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-slate-600 dark:text-slate-300 font-medium min-w-0 truncate">
                              <span>Recovered: </span>
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                {formatINR(adv.recoveredAmount)}
                              </span>
                              {adv.monthlyRecoveryAmount > 0 &&
                                adv.monthlyRecoveryAmount < adv.amount && (
                                  <span className="text-slate-400">
                                    {' '}
                                    · {formatINR(adv.monthlyRecoveryAmount)}/mo
                                  </span>
                                )}
                            </div>
                            <span
                              className={`font-mono font-bold shrink-0 ${
                                isActiveAdv
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : 'text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {isActiveAdv ? `Bal: ${formatINR(adv.outstandingBalance)}` : 'Bal: ₹0'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {/* Cross-month assignment action for advances paid AFTER this cycle ended */}
                            {(isActiveAdv || isAssignedHere) && isDatedAfterCycle && canManageAdvances && (
                              isPayrollPaidOrPartial ? (
                                <span
                                  title="Reverse this paid salary payout first to adjust newer advances into this month."
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-bold"
                                >
                                  <Lock className="w-2.5 h-2.5 shrink-0" />
                                  <span>Paid — reverse first</span>
                                </span>
                              ) : isAssignedHere ? (
                                <button
                                  type="button"
                                  disabled={isReassigningThis}
                                  onClick={async () => {
                                    setReassigningAdvId(adv.id);
                                    try {
                                      await saveAdvance(
                                        {
                                          ...adv,
                                          targetPayrollStartDate: '',
                                          targetPayrollEndDate: '',
                                          targetPayrollLabel: '',
                                          adjustedInPreviousMonth: false,
                                          adminEmails: getAdminEmailsList(),
                                          clientUpdatedAt: Date.now(),
                                        },
                                        false
                                      );
                                      if (record && !isPayrollEditableStatus(record.status)) {
                                        notify(
                                          'Moved advance back to Auto. Unlock/recalculate this approved payroll if you want to remove its deduction.',
                                          'info'
                                        );
                                      }
                                    } finally {
                                      setReassigningAdvId(null);
                                    }
                                  }}
                                  className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 text-[10px] font-bold transition-colors disabled:opacity-60"
                                >
                                  {isReassigningThis ? 'Updating…' : 'Move Back to Auto'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isReassigningThis}
                                  onClick={async () => {
                                    setReassigningAdvId(adv.id);
                                    try {
                                      const periodLabel = formatCompactPeriod(cycleStart, cycleEnd);
                                      await saveAdvance(
                                        {
                                          ...adv,
                                          targetPayrollStartDate: cycleStart,
                                          targetPayrollEndDate: cycleEnd,
                                          targetPayrollLabel: periodLabel,
                                          adjustedInPreviousMonth: true,
                                          adminEmails: getAdminEmailsList(),
                                          clientUpdatedAt: Date.now(),
                                        },
                                        false
                                      );
                                      if (record && !isPayrollEditableStatus(record.status)) {
                                        notify(
                                          `Advance assigned to ${periodLabel}. Unlock/recalculate this approved payroll to deduct it here.`,
                                          'info'
                                        );
                                      }
                                    } finally {
                                      setReassigningAdvId(null);
                                    }
                                  }}
                                  className="px-2 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold transition-colors disabled:opacity-60"
                                >
                                  {isReassigningThis ? 'Assigning…' : 'Include in This Month'}
                                </button>
                              )
                            )}

                            {!isConfirmingSettle && (
                              <button
                                type="button"
                                onClick={() => setPreviewReceiptAdvance(adv)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#E7F8EE] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[10px] font-bold transition-colors"
                              >
                                <Share2 className="w-2.5 h-2.5 shrink-0" />
                                <span>Share Receipt</span>
                              </button>
                            )}

                            {canManageAdvances && !isConfirmingSettle && (
                              <button
                                type="button"
                                onClick={() => setEditingAdvance(adv)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-[#CFE0F7] dark:border-slate-700 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 text-[10px] font-bold transition-colors"
                              >
                                <Edit3 className="w-2.5 h-2.5 shrink-0" />
                                <span>Edit</span>
                              </button>
                            )}

                            {adv.recoveredAmount > 0.005 &&
                              canManageAdvances &&
                              !isPayrollPaidOrPartial &&
                              !isConfirmingSettle && (
                                <button
                                  type="button"
                                  disabled={reopeningAdvances}
                                  onClick={async () => {
                                    setReopeningAdvances(true);
                                    try {
                                      const res = await reopenPeriodAdvances(
                                        employee.id,
                                        cycleStart,
                                        cycleEnd,
                                        record?.id,
                                        { includeManualSettlements: true, advanceId: adv.id }
                                      );
                                      if (res.updatedPayroll) {
                                        setDetailAdvanceDraft(
                                          String(res.updatedPayroll.advanceRecovery)
                                        );
                                      }
                                    } finally {
                                      setReopeningAdvances(false);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-200/70 text-[10px] font-bold transition-colors disabled:opacity-60"
                                >
                                  <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                                  <span>Reopen</span>
                                </button>
                              )}

                            {isActiveAdv && canManageAdvances && !isConfirmingSettle && (
                              <button
                                type="button"
                                onClick={() => setConfirmSettleAdvId(adv.id)}
                                className="px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition-colors"
                              >
                                Mark Settled
                              </button>
                            )}
                          </div>
                        </div>

                        {isActiveAdv && canManageAdvances && isConfirmingSettle && (
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-amber-200/70 dark:border-amber-800/50 text-[11px]">
                            <span className="text-amber-900 dark:text-amber-200 font-semibold">
                              Record {formatINR(adv.outstandingBalance)} as settled?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isSettlingThis}
                                onClick={() => setConfirmSettleAdvId(null)}
                                className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isSettlingThis}
                                onClick={async () => {
                                  setSettlingAdvId(adv.id);
                                  try {
                                    const remBal = Math.max(0, Math.round(adv.outstandingBalance * 100) / 100);
                                    const existingHist = Array.isArray(adv.repaymentHistory)
                                      ? adv.repaymentHistory
                                      : [];
                                    await saveAdvance(
                                      {
                                        ...adv,
                                        recoveredAmount: adv.amount,
                                        outstandingBalance: 0,
                                        status: 'settled',
                                        repaymentHistory: [
                                          ...existingHist,
                                          {
                                            id: `rep_${Date.now()}`,
                                            date: todayISO,
                                            amount: remBal,
                                            mode: 'cash' as const,
                                            reference: 'Manual Settlement (Payroll View)',
                                            recordedBy: currentUserProfile?.displayName || 'Admin',
                                          },
                                        ].slice(-30),
                                        adminEmails: getAdminEmailsList(),
                                        clientUpdatedAt: Date.now(),
                                      },
                                      false
                                    );
                                    setConfirmSettleAdvId(null);
                                  } finally {
                                    setSettlingAdvId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[10px] font-bold"
                              >
                                {isSettlingThis ? 'Settling…' : 'Confirm Settle'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-3.5 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                No salary advances recorded for {employee.fullName.split(' ')[0]} yet.
              </span>
              {canManage && (
                <button
                  type="button"
                  onClick={() => navigateTo('advances')}
                  className="px-2.5 py-1 rounded-xl bg-[#FFF3DC] dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-bold shrink-0"
                >
                  Give Advance
                </button>
              )}
            </div>
          )}
        </div>

        {/* PAYMENT STATUS & PAYMENT HISTORY CARD (Always visible on Individual Payroll Details) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 dark:text-white">
              <Receipt className="w-4 h-4 text-[#16A34A]" />
              <span>Salary Payouts &amp; Payment History</span>
            </div>
            <button
              type="button"
              onClick={() => openPaymentHistory(employee.id, 'detail')}
              className="text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
            >
              Full History →
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-2xl bg-[#E8F3FF] dark:bg-blue-950/40 p-2.5">
              <div className="text-[10px] font-bold text-sky-900/80 dark:text-sky-300">
                {record && (isPayrollApprovedForPayment(record.status) || record.status === 'paid')
                  ? 'Approved Net'
                  : 'Payable Net'}
              </div>
              <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                {formatINR(paymentSummary.approvedAmount)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#E2FDE9] dark:bg-emerald-950/40 p-2.5">
              <div className="text-[10px] font-bold text-emerald-900/80 dark:text-emerald-300">
                Paid So Far
              </div>
              <div className="font-display tabular-nums text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                {formatINR(paymentSummary.totalPaid)}
              </div>
            </div>
            <div
              className={`rounded-2xl p-2.5 ${
                paymentSummary.extraPaidAmount > 0
                  ? 'bg-[#FFE8EE] dark:bg-rose-950/40'
                  : 'bg-[#FFF6CC] dark:bg-amber-950/40'
              }`}
            >
              <div
                className={`text-[10px] font-bold ${
                  paymentSummary.extraPaidAmount > 0
                    ? 'text-rose-900/80 dark:text-rose-300'
                    : 'text-amber-900/80 dark:text-amber-300'
                }`}
              >
                {paymentSummary.extraPaidAmount > 0 ? 'Extra Paid' : 'Remaining'}
              </div>
              <div
                className={`font-display tabular-nums text-sm font-extrabold mt-0.5 ${
                  paymentSummary.extraPaidAmount > 0
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-amber-800 dark:text-amber-200'
                }`}
              >
                {paymentSummary.extraPaidAmount > 0
                  ? formatINR(paymentSummary.extraPaidAmount)
                  : formatINR(paymentSummary.remainingBalance)}
              </div>
            </div>
          </div>

          {/* Payment Progress Bar */}
          <div className="space-y-1">
            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  paidPercent >= 100
                    ? 'bg-[#16A34A]'
                    : paidPercent > 0
                    ? 'bg-indigo-500'
                    : 'bg-amber-400'
                }`}
                style={{ width: `${paidPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>{paidPercent}% disbursed for this period</span>
              {record?.approvedBy && <span>Approved by {record.approvedBy}</span>}
            </div>
          </div>

          {/* Recorded Payment Transactions for Current Period */}
          {paymentSummary.allPayments.length > 0 ? (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                This Period&apos;s Payouts ({paymentSummary.allPayments.length})
              </div>
              {paymentSummary.allPayments.map((pm) => {
                const isRev = pm.status === 'reversed';
                return (
                  <div
                    key={pm.id}
                    className={`rounded-2xl border p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      isRev
                        ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200/70 dark:border-rose-900/60 opacity-85'
                        : 'bg-slate-50/80 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/70'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-display tabular-nums font-extrabold text-sm ${
                            isRev
                              ? 'line-through text-rose-600 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {formatINR(pm.amountPaid)}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                          {getPaymentMethodLabel(pm.paymentMethod)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                            pm.status === 'completed'
                              ? 'bg-[#D1FAE5] text-[#047857]'
                              : pm.status === 'partial'
                              ? 'bg-[#E0E7FF] text-[#3730A3]'
                              : 'bg-[#FFE4EA] text-[#BE123C]'
                          }`}
                        >
                          {pm.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {formatDateDDMMYYYY(pm.paymentDate)} · {pm.receiptNumber}
                        {pm.transactionRef ? ` · Ref: ${pm.transactionRef}` : ''}
                      </div>
                      {pm.remarks && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          Remarks: {pm.remarks}
                        </div>
                      )}
                      <div className="text-[10px] text-slate-400">
                        Recorded by {pm.recordedByName}
                        {isRev && pm.reversalReason ? ` · Reversed: ${pm.reversalReason}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewPaymentReceipt({
                            payment: pm,
                            employee,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#EEF5FF] dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#0062E6] dark:text-sky-300 text-[11px] font-bold hover:opacity-90"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Image
                      </button>
                      <button
                        type="button"
                        onClick={() => generatePaymentReceiptPDF(pm, employee, settings)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0062E6] dark:text-sky-300 text-[11px] font-bold hover:bg-blue-50 dark:hover:bg-slate-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareReceiptWhatsApp(pm, employee)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#E2FDE9] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold hover:opacity-90"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        WhatsApp
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
              No payouts recorded for this salary period yet. Payouts are tracked separately from salary calculations once approved.
            </div>
          )}

          {/* Previous Cycles Payment History for this Employee */}
          {otherCyclePayments.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Previous Payouts ({otherCyclePayments.length})
                </span>
                {otherCyclePayments.length > 3 && (
                  <button
                    type="button"
                    onClick={() => openPaymentHistory(employee.id, 'detail')}
                    className="text-[11px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                  >
                    View all {otherCyclePayments.length}
                  </button>
                )}
              </div>
              {otherCyclePayments.slice(0, 3).map((pm) => {
                const isRev = pm.status === 'reversed';
                return (
                  <div
                    key={pm.id}
                    className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-2.5 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`font-display tabular-nums font-extrabold ${
                            isRev
                              ? 'line-through text-rose-600'
                              : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {formatINR(pm.amountPaid)}
                        </span>
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          · {getPaymentMethodLabel(pm.paymentMethod)}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          · {formatDateDDMMYYYY(pm.paymentDate)}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        Period: {formatCompactPeriod(pm.payrollStartDate, pm.payrollEndDate)}
                        {pm.transactionRef ? ` · Ref: ${pm.transactionRef}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewPaymentReceipt({
                            payment: pm,
                            employee,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#EEF5FF] dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#0062E6] dark:text-sky-300 text-[11px] font-bold"
                      >
                        <ImageIcon className="w-3 h-3" />
                        Image
                      </button>
                      <button
                        type="button"
                        onClick={() => generatePaymentReceiptPDF(pm, employee, settings)}
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0062E6] dark:text-sky-300 text-[11px] font-bold"
                      >
                        PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* BOTTOM ACTION BUTTONS: View Calculation | Payslip | EN/हिंदी | Generate / Approve / Pay */}
        <div className="grid grid-cols-12 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setEditingAllowances(false);
              setShowCalcModal(true);
            }}
            className="col-span-6 sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs"
          >
            <Eye className="w-4 h-4 text-[#1A85FF] shrink-0" />
            <span className="truncate">Calculation</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              let targetRecord = record;
              if (targetRecord && isDirty) {
                targetRecord = (await handleSaveDetailDeductions()) || targetRecord;
              }
              generatePayslipPDF(targetRecord || displayRecord, employee, settings);
            }}
            className="col-span-6 sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs"
          >
            <Download className="w-4 h-4 text-[#1A85FF] shrink-0" />
            <span>PDF</span>
          </button>

          {/* Section 7 Guardrail: Flag excessive or unusual deductions before approval */}
          {(() => {
            const gross = displayRecord.grossEarnings || 0;
            const totalDed = displayRecord.totalDeductions || 0;
            const otherDed = displayRecord.otherDeductions || 0;
            const highTotalRatio = gross > 0 && totalDed / gross > 0.45;
            const highOtherRatio = gross > 0 && otherDed / gross > 0.25;
            const nonPositiveNet = displayRecord.netSalary <= 0 && gross > 0;
            if (!highTotalRatio && !highOtherRatio && !nonPositiveNet) return null;
            return (
              <div className="col-span-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold">Unusual Deduction Alert: </span>
                  {nonPositiveNet
                    ? 'Total deductions equal or exceed gross earnings (Net Salary is ₹0 or negative).'
                    : highOtherRatio
                    ? `Other deductions (${formatINR(otherDed)}) exceed 25% of gross earnings.`
                    : `Total deductions (${formatINR(totalDed)}) exceed 45% of gross earnings (${Math.round((totalDed / gross) * 100)}%).`}{' '}
                  Verify advance recovery and deduction entries before approving payroll.
                </div>
              </div>
            );
          })()}

          <button
            type="button"
            onClick={async () => {
              let targetRecord = record;
              if (targetRecord && isDirty) {
                targetRecord = (await handleSaveDetailDeductions()) || targetRecord;
              }
              setBilingualDigestTarget({
                payroll: targetRecord || displayRecord,
                employee,
                previousMonthBalance: previousBalance.totalBalance,
              });
            }}
            className="col-span-6 sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-[#EBF5FF] dark:bg-blue-950/50 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 text-xs font-bold hover:bg-blue-100/70 dark:hover:bg-blue-950/70 shadow-2xs"
          >
            <Languages className="w-4 h-4 shrink-0" />
            <span className="truncate">EN / हिंदी</span>
          </button>

          <div className="col-span-6 sm:col-span-4">
            {!record ? (
              canManage && activeCycle ? (
                <button
                  type="button"
                  onClick={() => void handleGenerateForEmployeeCycle(employee, activeCycle)}
                  className="w-full h-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold hover:opacity-95 shadow-[0_4px_12px_rgba(0,98,230,0.28)]"
                >
                  <Calculator className="w-4 h-4 shrink-0" />
                  <span className="truncate">Generate</span>
                </button>
              ) : (
                <div className="w-full h-full inline-flex items-center justify-center px-3 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs font-bold">
                  Pending
                </div>
              )
            ) : isPayrollEditableStatus(record.status) ? (
              canManage ? (
                <button
                  type="button"
                  onClick={async () => {
                    const saved = isDirty
                      ? (await handleSaveDetailDeductions()) || record
                      : record;
                    await handleApprovePayroll(saved);
                  }}
                  className="w-full h-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold shadow-[0_4px_12px_rgba(22,163,74,0.28)]"
                >
                  <Check className="w-4 h-4 stroke-[2.6] shrink-0" />
                  <span className="truncate">Approve Payroll</span>
                </button>
              ) : (
                <div className="w-full h-full inline-flex items-center justify-center px-3 py-3 rounded-2xl bg-amber-100 text-amber-800 text-xs font-bold">
                  {getPayrollStatusLabel(record.status)}
                </div>
              )
            ) : isPayrollApprovedForPayment(record.status) ? (
              canManage ? (
                <button
                  type="button"
                  onClick={() => setPaymentModalRecord(record)}
                  className="w-full h-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold shadow-[0_4px_12px_rgba(22,163,74,0.28)]"
                >
                  <Banknote className="w-4 h-4 shrink-0" />
                  <span className="truncate">Pay Salary</span>
                </button>
              ) : (
                <div className="w-full h-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{getPayrollStatusLabel(record.status)}</span>
                </div>
              )
            ) : latestActivePayment ? (
              <button
                type="button"
                onClick={() =>
                  setPreviewPaymentReceipt({
                    payment: latestActivePayment,
                    employee,
                  })
                }
                className="w-full h-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-[#D1FAE5] dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-extrabold hover:opacity-90"
              >
                <Receipt className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Share Receipt</span>
              </button>
            ) : (
              <div className="w-full h-full inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-[#D1FAE5] dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Paid</span>
              </div>
            )}
          </div>
        </div>

        {/* SIMPLE STEP-BY-STEP CALCULATION MODAL (portaled above bottom nav) */}
        {showCalcModal &&
          createPortal(
            <div
              className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4 overflow-y-auto"
              onClick={() => setShowCalcModal(false)}
            >
              <div
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-md max-h-[85vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                      {editingAllowances ? 'Edit Adjustments' : 'Simple Salary Calculation'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {employee.fullName} · {formatCompactPeriod(cycleStart, cycleEnd)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCalcModal(false)}
                    className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {editingAllowances && record && canEditInline ? (
                  <form onSubmit={handleSaveAllowancesForm} className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Allowances (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={adjForm.allowances}
                          onChange={(e) => setAdjForm({ ...adjForm, allowances: e.target.value })}
                          className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Bonus (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={adjForm.bonus}
                          onChange={(e) => setAdjForm({ ...adjForm, bonus: e.target.value })}
                          className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Salary Advance (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={adjForm.advanceRecovery}
                          onChange={(e) =>
                            setAdjForm({ ...adjForm, advanceRecovery: e.target.value })
                          }
                          className="w-full px-3 py-2 font-mono border border-amber-200 dark:border-amber-800 rounded-xl bg-amber-50/60 dark:bg-slate-800 text-amber-800 dark:text-amber-200"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                          Other Deductions (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={adjForm.otherDeductions}
                          onChange={(e) =>
                            setAdjForm({ ...adjForm, otherDeductions: e.target.value })
                          }
                          className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Notes
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        value={adjForm.notes}
                        onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })}
                        placeholder="Optional note..."
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setEditingAllowances(false)}
                        className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-[#16A34A] text-white font-bold"
                      >
                        Save Adjustments
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-3 text-xs">
                    {/* Step 1 */}
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3.5 space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                        Step 1 · Daily Salary Rate
                      </div>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">
                        {employee.monthlySalary > 0
                          ? `${formatINR(employee.monthlySalary)} monthly ÷ ${breakdown.basisDays} days = ${formatINR(breakdown.dailyRate)} / day`
                          : `${formatINR(breakdown.dailyRate)} daily wage`}
                      </div>
                    </div>

                    {/* Step 2 */}
                    <div className="rounded-2xl bg-[#E5FAEC] dark:bg-emerald-950/40 p-3.5 space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                        Step 2 · Salary Earned (+)
                      </div>
                      <div className="flex justify-between font-medium text-slate-800 dark:text-slate-200">
                        <span>
                          {displayRecord.payableWorkingDays} payable day{displayRecord.payableWorkingDays === 1 ? '' : 's'} × {formatINR(breakdown.dailyRate)}
                        </span>
                        <span className="font-mono font-bold">{formatINR(displayRecord.monthlyBasicSalary)}</span>
                      </div>
                      {displayRecord.overtimePay > 0 && (
                        <div className="flex justify-between text-slate-700 dark:text-slate-300">
                          <span>Overtime ({displayRecord.overtimeHours}h)</span>
                          <span className="font-mono">+{formatINR(displayRecord.overtimePay)}</span>
                        </div>
                      )}
                      {displayRecord.allowances + displayRecord.bonus > 0 && (
                        <div className="flex justify-between text-slate-700 dark:text-slate-300">
                          <span>Allowances &amp; Bonus</span>
                          <span className="font-mono">
                            +{formatINR(displayRecord.allowances + displayRecord.bonus)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between pt-1.5 border-t border-emerald-200/70 dark:border-emerald-800 font-extrabold text-emerald-900 dark:text-emerald-200">
                        <span>Total Earned</span>
                        <span className="font-mono">{formatINR(displayRecord.grossEarnings)}</span>
                      </div>
                    </div>

                    {/* Step 3 */}
                    <div className="rounded-2xl bg-[#FFE8EE] dark:bg-rose-950/40 p-3.5 space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                        Step 3 · Deductions (−)
                      </div>
                      <div className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>Salary Advance Recovery</span>
                        <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                          {formatINR(effectiveAdvance)}
                        </span>
                      </div>
                      {empAllAdvances.length > 0 && (
                        <div className="pl-2.5 border-l-2 border-amber-300 dark:border-amber-700 space-y-1 my-1">
                          {(empActiveAdvances.length > 0 ? empActiveAdvances : empAllAdvances.slice(0, 5)).map(
                            (adv) => (
                              <div
                                key={adv.id}
                                className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300"
                              >
                                <span className="truncate">
                                  {formatShortDate(adv.advanceDate)}
                                  {adv.reason ? ` · ${adv.reason}` : ''}
                                </span>
                                <span className="font-mono shrink-0">
                                  Given {formatINR(adv.amount)}
                                  {adv.outstandingBalance > 0
                                    ? ` (Bal ${formatINR(adv.outstandingBalance)})`
                                    : ' (Settled)'}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      )}
                      <div className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>Other Deductions</span>
                        <span className="font-mono">{formatINR(effectiveOther)}</span>
                      </div>
                      {(displayRecord.pfEmployeeDeduction || 0) > 0 && (
                        <div className="flex justify-between text-slate-700 dark:text-slate-300">
                          <span>PF (Employee {settings.pfEmployeeRatePct ?? 12}%)</span>
                          <span className="font-mono">
                            {formatINR(displayRecord.pfEmployeeDeduction || 0)}
                          </span>
                        </div>
                      )}
                      {(displayRecord.esiEmployeeDeduction || 0) > 0 && (
                        <div className="flex justify-between text-slate-700 dark:text-slate-300">
                          <span>ESI (Employee {settings.esiEmployeeRatePct ?? 0.75}%)</span>
                          <span className="font-mono">
                            {formatINR(displayRecord.esiEmployeeDeduction || 0)}
                          </span>
                        </div>
                      )}
                      {displayRecord.unpaidLeaveDeduction > 0 && (
                        <div className="flex justify-between text-slate-700 dark:text-slate-300">
                          <span>Unpaid Leave Deduction</span>
                          <span className="font-mono">{formatINR(displayRecord.unpaidLeaveDeduction)}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-1.5 border-t border-rose-200/70 dark:border-rose-800 font-extrabold text-rose-900 dark:text-rose-200">
                        <span>Total Deductions</span>
                        <span className="font-mono">− {formatINR(liveTotalDeductions)}</span>
                      </div>
                      {((displayRecord.pfEmployerContribution || 0) > 0 ||
                        (displayRecord.esiEmployerContribution || 0) > 0) && (
                        <div className="pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                          Employer Statutory Share (paid by agency):{' '}
                          <strong className="font-mono">
                            {(displayRecord.pfEmployerContribution || 0) > 0
                              ? `PF ${formatINR(displayRecord.pfEmployerContribution || 0)}`
                              : ''}
                            {(displayRecord.pfEmployerContribution || 0) > 0 &&
                            (displayRecord.esiEmployerContribution || 0) > 0
                              ? ' · '
                              : ''}
                            {(displayRecord.esiEmployerContribution || 0) > 0
                              ? `ESI ${formatINR(displayRecord.esiEmployerContribution || 0)}`
                              : ''}
                          </strong>
                        </div>
                      )}
                    </div>

                    {/* Step 4 Final Answer */}
                    <div
                      className={`rounded-2xl p-3.5 border ${
                        isExtraPaid
                          ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'
                          : 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-extrabold ${
                            isExtraPaid
                              ? 'text-rose-900 dark:text-rose-200'
                              : 'text-blue-950 dark:text-blue-200'
                          }`}
                        >
                          {isExtraPaid
                            ? 'EXTRA PAID (TO RECOVER)'
                            : isSettled
                            ? 'ALL SETTLED'
                            : 'NET TO PAY EMPLOYEE'}
                        </span>
                        <span
                          className={`font-display tabular-nums text-lg font-extrabold ${
                            isExtraPaid
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-[#0052CC] dark:text-white'
                          }`}
                        >
                          {formatINR(liveBalance)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                        {isExtraPaid
                          ? `Deductions (${formatINR(liveTotalDeductions)}) are higher than Earned (${formatINR(displayRecord.grossEarnings)}) by ${formatINR(Math.abs(liveBalance))}. You have paid ${formatINR(Math.abs(liveBalance))} extra.`
                          : `Earned (${formatINR(displayRecord.grossEarnings)}) − Deductions (${formatINR(liveTotalDeductions)}) = ${formatINR(liveBalance)}.`}
                      </p>
                      {previousBalance.totalBalance !== 0 && (
                        <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-700 flex items-center justify-between text-[11px] font-bold">
                          <span className="text-slate-700 dark:text-slate-200">
                            With Previous Balance (
                            {previousBalance.totalBalance > 0
                              ? `+${formatINR(previousBalance.totalBalance)}`
                              : `−${formatINR(Math.abs(previousBalance.totalBalance))}`}
                            )
                          </span>
                          <span className="font-mono text-[#0052CC] dark:text-sky-300">
                            {formatINR(totalPayableInclPrev)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between items-center pt-1">
                      {canEditInline && record ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAdjForm({
                              allowances: String(record.allowances ?? 0),
                              bonus: String(record.bonus ?? 0),
                              advanceRecovery: String(effectiveAdvance),
                              otherDeductions: String(effectiveOther),
                              notes: record.notes || '',
                            });
                            setEditingAllowances(true);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Bonus / Allowances
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() => setShowCalcModal(false)}
                        className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>,
            document.body
          )}

        {/* COMPLETE SALARY PAYMENT MODAL (Form → Explicit Confirmation → PDF Receipt & WhatsApp) */}
        {paymentModalRecord && (
          <SalaryPaymentModal
            payroll={paymentModalRecord}
            employee={employee}
            previousMonthBalance={hasPreviousBalance ? previousBalance.totalBalance : 0}
            suggestedPayableAmount={hasPreviousBalance ? Math.max(0, totalPayableInclPrev) : undefined}
            onClose={() => setPaymentModalRecord(null)}
          />
        )}
        {renderSharedModals()}
      </div>
    );
  }

  // ============================================================================
  // SCREEN 1: PAYROLL OVERVIEW (DEFAULT SCREEN)
  // ============================================================================
  const listSectionTitle =
    overviewTab === 'overview'
      ? showAllDueList
        ? 'All Staff Payrolls'
        : 'Salary Due Soon'
      : overviewTab === 'generate'
      ? 'Ready to Generate'
      : overviewTab === 'pending'
      ? 'Pending & Under Review'
      : overviewTab === 'approved'
      ? 'Approved Payrolls'
      : 'Paid Salaries';

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-4">
      {/* 1. Payroll Title Row + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FFF3C4] to-[#FFE082] dark:from-amber-950/80 dark:to-amber-900/50 border border-amber-200/80 dark:border-amber-800 flex items-center justify-center shadow-xs shrink-0">
            <Wallet className="w-6 h-6 text-[#D97706] dark:text-amber-300" />
          </div>
          <div>
            <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
              Payroll
            </h2>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              Manage salary, approvals and payments
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto max-w-full">
          {isSuperAdmin && (payrolls.length > 0 || salaryPayments.length > 0 || advances.length > 0) && (
            <button
              type="button"
              onClick={() => setClearPayrollModalOpen(true)}
              className="inline-flex items-center justify-center gap-1 px-1.5 sm:px-3 py-2 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:bg-rose-100 dark:hover:bg-rose-950 transition whitespace-nowrap min-w-0"
              title="Select and clear specific payroll statements, salary payments, or advances"
            >
              <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="truncate">Clear</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => setWhatsappQueueOpen(true)}
              className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:bg-emerald-100/80 dark:hover:bg-emerald-950 transition whitespace-nowrap min-w-0"
              title="Bulk dispatch monthly payslips, payment receipts & advance summaries via WhatsApp"
            >
              <MessageCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">WhatsApp Queue</span>
              <span className="sm:hidden truncate">WhatsApp</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setScreen('bonus_planner')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap min-w-0"
            title="Simulate and batch-apply festival bonuses and bulk salary increments"
          >
            <Gift className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="hidden sm:inline">Bonus &amp; Hikes</span>
            <span className="sm:hidden truncate">Bonus</span>
          </button>
          <button
            type="button"
            onClick={() => setNetCalcOpen(true)}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap min-w-0"
            title="Simulate net take-home pay with different tax, PF, ESIC, and deduction scenarios"
          >
            <Calculator className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="hidden sm:inline">Net Calculator</span>
            <span className="sm:hidden truncate">Calc</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('templates')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap min-w-0"
            title="Manage reusable salary structure templates (Full-time Monthly, Contractor, etc.)"
          >
            <Layers className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#0052CC] dark:text-sky-400 shrink-0" />
            <span className="truncate">Templates</span>
            {savedTemplatesCount > 0 && (
              <span className="text-[10px] sm:text-[11px] font-extrabold text-[#0052CC] dark:text-sky-400 tabular-nums shrink-0">
                {savedTemplatesCount}
              </span>
            )}
          </button>
          {canCustomizePayslip && (
            <button
              type="button"
              onClick={() => setPayslipSetupOpen(true)}
              className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-2 rounded-2xl bg-[#EBF5FF] dark:bg-blue-950/60 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:bg-blue-100/70 dark:hover:bg-blue-950 transition whitespace-nowrap min-w-0"
              title="Customize logo, address & bank details on generated PDF payslips"
            >
              <SlidersHorizontal className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">Payslip Setup</span>
              <span className="sm:hidden truncate">PDF</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => navigateTo('advances')}
              className="inline-flex items-center justify-center gap-1 px-1.5 sm:px-3 py-2 rounded-2xl bg-[#FFF3DC] dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:opacity-95 whitespace-nowrap min-w-0"
            >
              <HandCoins className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
              <span className="hidden sm:inline">Pay Advance</span>
              <span className="sm:hidden truncate">Advance</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openPaymentHistory('all', 'overview')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[#0062E6] dark:text-sky-300 text-[10.5px] sm:text-xs font-bold shadow-2xs hover:bg-blue-50/60 dark:hover:bg-slate-800 whitespace-nowrap min-w-0"
          >
            <Receipt className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">History</span>
            {overviewStats.activePaymentCount > 0 && (
              <span className="px-1 sm:px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-[#0052CC] dark:text-sky-200 text-[9.5px] sm:text-[10px] font-extrabold shrink-0">
                {overviewStats.activePaymentCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 2. 5 Rounded Mode Tabs (Overview | Generate | Pending [badge] | Approved | Paid) */}
      <div className="grid grid-cols-5 gap-2">
        {(
          [
            { id: 'overview', label: 'Overview', icon: BarChart3, badge: 0 },
            { id: 'generate', label: 'Generate', icon: Calculator, badge: 0 },
            { id: 'pending', label: 'Pending', icon: Clock, badge: overviewStats.pendingBadgeCount },
            { id: 'approved', label: 'Approved', icon: CheckCircle2, badge: overviewStats.approvedCount },
            { id: 'paid', label: 'Paid', icon: Coins, badge: 0 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = overviewTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setOverviewTab(tab.id);
                setShowAllDueList(false);
              }}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl text-[11px] font-bold transition-all active:scale-95 ${
                active
                  ? 'bg-gradient-to-b from-[#1E88FF] to-[#0062E6] text-white shadow-[0_6px_16px_rgba(0,98,230,0.3)]'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-100 dark:border-slate-800 shadow-[0_2px_8px_rgba(15,23,42,0.04)] hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full">{tab.label}</span>
              {tab.badge > 0 && (
                <span className="absolute -top-1.5 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs border-2 border-white dark:border-slate-900">
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 3. Four Colorful Pastel KPI Cards: Total Payroll | Pending Salary | Approved Salary | Salary Paid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        {/* Card 1: Mint Green - Total Payroll */}
        <button
          type="button"
          onClick={() => setOverviewTab('overview')}
          className="text-left rounded-3xl bg-gradient-to-br from-[#E2FDE9] to-[#C4F6D4] dark:from-emerald-950/70 dark:to-emerald-900/40 border border-emerald-200/70 dark:border-emerald-800/70 p-3 sm:p-3.5 shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="flex items-center gap-1.5">
            <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-emerald-950/80 dark:text-emerald-200 leading-tight">
              Total Payroll
            </span>
          </div>
          <div className="mt-2 font-display tabular-nums text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
            {formatINR(overviewStats.totalPayroll)}
          </div>
        </button>

        {/* Card 2: Soft Yellow - Salary Advances (replaces Pending Salary KPI) */}
        <button
          type="button"
          onClick={() => navigateTo('advances')}
          className="text-left rounded-3xl bg-gradient-to-br from-[#FFF6CC] to-[#FFE794] dark:from-amber-950/70 dark:to-amber-900/40 border border-amber-200/70 dark:border-amber-800/70 p-3 sm:p-3.5 shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="flex items-center gap-1.5">
            <div className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <HandCoins className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-amber-950/80 dark:text-amber-200 leading-tight">
              Salary Advances
            </span>
          </div>
          <div className="mt-2 font-display tabular-nums text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
            {formatINR(overviewStats.activeAdvancesTotal)}
          </div>
          <div className="text-[10px] font-semibold text-amber-900/75 dark:text-amber-300/80 mt-0.5 truncate">
            {overviewStats.activeAdvancesCount > 0
              ? `${overviewStats.activeAdvancesCount} active advance${overviewStats.activeAdvancesCount === 1 ? '' : 's'}`
              : 'No active advances'}
          </div>
        </button>

        {/* Card 3: Soft Blue - Approved Salary */}
        <button
          type="button"
          onClick={() => setOverviewTab('approved')}
          className="text-left rounded-3xl bg-gradient-to-br from-[#E4F3FF] to-[#C9E5FF] dark:from-sky-950/70 dark:to-sky-900/40 border border-sky-200/70 dark:border-sky-800/70 p-3 sm:p-3.5 shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="flex items-center gap-1.5">
            <div className="w-7 h-7 rounded-xl bg-[#1A85FF]/15 text-[#0062E6] dark:text-sky-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-bold text-sky-950/80 dark:text-sky-200 leading-tight">
              Approved Salary
            </span>
          </div>
          <div className="mt-2 font-display tabular-nums text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
            {formatINR(overviewStats.approvedSalary)}
          </div>
        </button>

        {/* Card 4: Soft Purple - Salary Paid */}
        <button
          type="button"
          onClick={() => openPaymentHistory('all', 'overview')}
          className="text-left rounded-3xl bg-gradient-to-br from-[#F1E8FF] to-[#DFCEFF] dark:from-purple-950/70 dark:to-purple-900/40 border border-purple-200/70 dark:border-purple-800/70 p-3 sm:p-3.5 shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="flex items-center gap-1.5">
            <div className="w-7 h-7 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 stroke-[2.8]" />
            </div>
            <span className="text-[11px] font-bold text-purple-950/80 dark:text-purple-200 leading-tight">
              Salary Paid
            </span>
          </div>
          <div className="mt-2 font-display tabular-nums text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
            {formatINR(overviewStats.salaryPaid)}
          </div>
        </button>
      </div>

      {/* 4. Employee Payroll List Section (Salary Due Soon / Filtered Tab) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2 font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
            <Calendar className="w-4 h-4 text-[#1A85FF]" />
            <span>{listSectionTitle}</span>
          </div>

          <div className="flex items-center gap-2">
            {overviewTab === 'paid' && (
              <button
                type="button"
                onClick={() => openPaymentHistory('all', 'overview')}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
              >
                <span>Payment History</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
            {overviewTab === 'generate' && canManage && overviewStats.ungeneratedCount > 0 && (
              <button
                type="button"
                onClick={() => void handleBulkGenerateMissing()}
                className="px-3 py-1 rounded-xl bg-[#0062E6] text-white text-[11px] font-bold shadow-xs"
              >
                Generate All ({overviewStats.ungeneratedCount})
              </button>
            )}
            {overviewTab === 'overview' && currentCycleRows.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllDueList((v) => !v)}
                className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
              >
                <span>{showAllDueList ? 'Show Less' : 'View All'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Optional compact search bar when View All is expanded or > 8 rows */}
        {(showAllDueList || currentCycleRows.length > 8) && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={overviewSearch}
              onChange={(e) => setOverviewSearch(e.target.value)}
              placeholder="Search staff by name, code, or role..."
              className="w-full pl-10 pr-4 py-2.5 text-xs rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
            />
          </div>
        )}

        {/* Rounded White Card List */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl shadow-[0_6px_20px_rgba(15,23,42,0.05)] divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {displayedOverviewRows.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                <Wallet className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {activeEmployees.length === 0
                  ? 'No active employees yet'
                  : overviewTab === 'generate'
                  ? 'All current cycles are already generated!'
                  : `No ${overviewTab} payroll records found`}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeEmployees.length === 0
                  ? 'Add employees with their joining dates to activate individual monthly payroll.'
                  : 'Switch tabs or use Bulk Generate below.'}
              </p>
            </div>
          ) : (
            displayedOverviewRows.map((row) => {
              const cycleNetAmount = row.payroll ? row.payroll.netSalary : row.previewRecord.netSalary;
              const effStatus = row.effectiveStatus || row.payroll?.status;
              const rowPaySummary = row.paymentSummary || null;
              const hasPrevCarry =
                Math.abs(row.previousBalanceTotal || 0) >= 0.5 &&
                row.totalPayableInclPrev !== undefined;
              const isPaidRow = effStatus === 'paid';
              // Show real net remaining payable (including prior-month carry-forward credits and partial payments)
              // across Overview, Pending, and Approved tabs; on Paid tab show actual paid amount.
              const amount = isPaidRow
                ? rowPaySummary && rowPaySummary.totalPaid > 0
                  ? rowPaySummary.totalPaid
                  : cycleNetAmount
                : hasPrevCarry
                  ? row.totalPayableInclPrev!
                  : rowPaySummary && effStatus === 'partially_paid'
                    ? rowPaySummary.remainingBalance
                    : cycleNetAmount;
              const isExtra = amount < 0;
              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => openEmployeeDetail(row)}
                  className="w-full px-3.5 sm:px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-blue-50/40 dark:hover:bg-slate-800/60 transition-colors active:bg-blue-50/70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {renderAvatar(row.employee, 'md')}
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                        {row.employee.fullName}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                        {row.employee.employeeCode} · {row.employee.designation || row.employee.department}
                      </div>
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                        <Calendar className="w-3 h-3 text-[#1A85FF] shrink-0" />
                        <span>{formatCompactPeriod(row.cycle.startDate, row.cycle.endDate)}</span>
                      </div>
                      <EmployeeMiniHeatStrip
                        employee={row.employee}
                        attendance={attendance}
                        cycleStart={row.cycle.startDate}
                        cycleEnd={row.cycle.endDate}
                        weeklyOffDays={settings.weeklyOffDays}
                        publicHolidays={settings.publicHolidays}
                        todayISO={todayISO}
                      />
                      {(row.payroll ? row.payroll.advanceRecovery : row.previewRecord.advanceRecovery) > 0 && (
                        <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                          Advance Deducted: −
                          {formatINR(
                            row.payroll
                              ? row.payroll.advanceRecovery
                              : row.previewRecord.advanceRecovery
                          )}
                        </div>
                      )}
                      {hasPrevCarry && (
                        <div className="text-[10px] font-bold text-sky-700 dark:text-sky-300 mt-0.5">
                          {isPaidRow
                            ? 'Prev Credit'
                            : row.carriedCycleCount && row.carriedCycleCount > 0
                            ? `Incl. ${row.carriedCycleCount} prior cycle${row.carriedCycleCount === 1 ? '' : 's'}`
                            : 'Incl. Prev Bal'}{' '}
                          {(row.previousBalanceTotal || 0) > 0
                            ? `+${formatINR(row.previousBalanceTotal || 0)}`
                            : `−${formatINR(Math.abs(row.previousBalanceTotal || 0))}`}
                          {' · '}This cycle{' '}
                          {cycleNetAmount < 0
                            ? `−${formatINR(Math.abs(cycleNetAmount))}`
                            : formatINR(cycleNetAmount)}
                        </div>
                      )}
                      {isPaidRow && row.payroll?.transactionRef === 'CARRIED_FWD_SETTLED' && (
                        <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                          Settled via carry-forward in later payout
                        </div>
                      )}
                      {rowPaySummary && effStatus === 'partially_paid' && (
                        <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                          Paid {formatINR(rowPaySummary.totalPaid)} · Due{' '}
                          {formatINR(rowPaySummary.remainingBalance)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canManage &&
                      row.payroll &&
                      effStatus &&
                      isPayrollApprovedForPayment(effStatus) && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPaymentModalRecord(row.payroll);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              setPaymentModalRecord(row.payroll);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-extrabold shadow-2xs inline-flex items-center gap-1"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          Pay
                        </span>
                      )}
                    <div className="text-right">
                      <div
                        className={`font-display tabular-nums text-sm sm:text-base font-extrabold ${
                          isExtra
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {formatINR(amount)}
                      </div>
                      <div className="mt-0.5 flex justify-end">
                        {renderStatusPill(row.payroll, amount, effStatus)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 5. Quick Actions (4 Pastel Tiles matching the approved design) */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center gap-1.5 font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white px-0.5">
          <Zap className="w-4 h-4 text-amber-500 fill-amber-400" />
          <span>Quick Actions</span>
        </div>

        <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => openPaymentHistory('all', 'overview')}
            className="rounded-2xl bg-gradient-to-b from-[#DFFCE8] to-[#C1F4D2] dark:from-emerald-950/70 dark:to-emerald-900/40 border border-emerald-200/70 dark:border-emerald-800/70 p-3 flex flex-col items-center justify-center text-center gap-1.5 shadow-2xs hover:opacity-95 active:scale-95 transition-all"
          >
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-emerald-900/70 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shadow-2xs">
              <Receipt className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-slate-800 dark:text-emerald-100 leading-tight">
              Payment History
            </span>
          </button>

          <button
            type="button"
            onClick={() => setScreen('tools')}
            className="rounded-2xl bg-gradient-to-b from-[#E4F3FF] to-[#CBE7FF] dark:from-sky-950/70 dark:to-sky-900/40 border border-sky-200/70 dark:border-sky-800/70 p-3 flex flex-col items-center justify-center text-center gap-1.5 shadow-2xs hover:opacity-95 active:scale-95 transition-all"
          >
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-sky-900/70 text-[#0062E6] dark:text-sky-300 flex items-center justify-center shadow-2xs">
              <Calculator className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-slate-800 dark:text-sky-100 leading-tight">
              Calculate Payroll
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleBulkGenerateMissing()}
            className="rounded-2xl bg-gradient-to-b from-[#FFE6F0] to-[#FFCFE2] dark:from-pink-950/70 dark:to-pink-900/40 border border-pink-200/70 dark:border-pink-800/70 p-3 flex flex-col items-center justify-center text-center gap-1.5 shadow-2xs hover:opacity-95 active:scale-95 transition-all"
          >
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-pink-900/70 text-rose-500 dark:text-pink-300 flex items-center justify-center shadow-2xs">
              <Layers className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-slate-800 dark:text-pink-100 leading-tight">
              Bulk Generate
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('settings')}
            className="rounded-2xl bg-gradient-to-b from-[#F2E9FF] to-[#E2D0FF] dark:from-purple-950/70 dark:to-purple-900/40 border border-purple-200/70 dark:border-purple-800/70 p-3 flex flex-col items-center justify-center text-center gap-1.5 shadow-2xs hover:opacity-95 active:scale-95 transition-all"
          >
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-purple-900/70 text-purple-600 dark:text-purple-300 flex items-center justify-center shadow-2xs">
              <Settings className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-slate-800 dark:text-purple-100 leading-tight">
              Payroll Settings
            </span>
          </button>
        </div>
      </div>

      {/* Salary Payment Modal when triggered directly from any tab's "Pay" button */}
      {paymentModalRecord && (() => {
        const matchedRow =
          statementRows.find((r) => r.payroll?.id === paymentModalRecord.id) ||
          currentCycleRows.find((r) => r.payroll?.id === paymentModalRecord.id);
        const modalPrevBal = matchedRow?.previousBalanceTotal || 0;
        const hasPrev = Math.abs(modalPrevBal) >= 0.5 && matchedRow?.totalPayableInclPrev !== undefined;
        return (
          <SalaryPaymentModal
            payroll={paymentModalRecord}
            employee={employees.find((e) => e.id === paymentModalRecord.employeeId)}
            previousMonthBalance={hasPrev ? modalPrevBal : 0}
            suggestedPayableAmount={hasPrev ? Math.max(0, matchedRow!.totalPayableInclPrev!) : undefined}
            onClose={() => setPaymentModalRecord(null)}
          />
        );
      })()}

      {/* Selective Clear Payroll Statements / Payments / Advances Modal */}
      {clearPayrollModalOpen && (
        <ClearPayrollModal
          employees={employees}
          payrolls={payrolls}
          salaryPayments={salaryPayments}
          advances={advances}
          onClose={() => setClearPayrollModalOpen(false)}
          onConfirmClear={async (options) => {
            await clearSelectedPayrollEntries(options);
          }}
        />
      )}
      {renderSharedModals()}
    </div>
  );
};
