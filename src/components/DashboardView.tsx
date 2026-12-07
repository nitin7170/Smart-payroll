import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Briefcase,
  Calculator,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ChevronRight,
  Clock,
  Fingerprint,
  HandCoins,
  IndianRupee,
  MapPin,
  Megaphone,
  Plane,
  Printer,
  QrCode,
  Receipt,
  Settings,
  ShieldAlert,
  Smartphone,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord } from '../types/models';
import { diffDaysISO, formatINR, formatShortDate, getTodayISO } from '../utils/calculations';
import {
  buildEmployeeCycleSchedules,
  calculatePayrollWithBreakdown,
} from '../services/payrollService';
import { computePayrollDashboardTotals } from '../services/paymentService';
import { AttendanceHeatmap } from './dashboard/AttendanceHeatmap';
import { SalaryProjectionCard } from './dashboard/SalaryProjectionCard';
import { PayoutPlannerCard } from './dashboard/PayoutPlannerCard';
import { ComplianceExpiryRadar } from './dashboard/ComplianceExpiryRadar';
import { PunctualityLeaderboardCard } from './dashboard/PunctualityLeaderboardCard';
import adminMascotImg from '../assets/images/admin_mascot_1795198605145.jpg';

const AVATAR_BG = [
  'bg-[#1E88E5] text-white',
  'bg-[#2563EB] text-white',
  'bg-[#0EA5E9] text-white',
  'bg-[#10B981] text-white',
  'bg-[#8B5CF6] text-white',
  'bg-[#F59E0B] text-white',
];

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function formatTodayHeaderDate(): string {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTime12HrShort(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${hr12}:${mStr.slice(0, 2)} ${suffix}`;
}

export const DashboardView: React.FC = () => {
  const {
    employees,
    attendance,
    leaves,
    advances,
    payrolls,
    salaryPayments,
    corrections,
    workTasks,
    expenses,
    announcements,
    settings,
    currentUserProfile,
    role,
    isOnline,
    isSyncing,
    pendingSyncCount,
    syncNow,
    saveEmployee,
    navigateTo,
    can,
  } = useApp();

  const todayISO = getTodayISO();
  const [showAllActions, setShowAllActions] = useState(false);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const todayAttendance = useMemo(
    () => attendance.filter((a) => a.date === todayISO),
    [attendance, todayISO]
  );

  const todayByEmp = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const rec of todayAttendance) {
      map.set(rec.employeeId, rec);
    }
    return map;
  }, [todayAttendance]);

  // 1. Live Today's 5-Tile Summary Stats
  const summaryStats = useMemo(() => {
    const present = todayAttendance.filter(
      (a) => a.status === 'present' || a.status === 'half_day'
    ).length;
    const absent = todayAttendance.filter((a) => a.status === 'absent').length;
    const onLeave = todayAttendance.filter(
      (a) =>
        a.status === 'paid_leave' ||
        a.status === 'casual_leave' ||
        a.status === 'sick_leave' ||
        a.status === 'earned_leave' ||
        a.status === 'medical_leave' ||
        a.status === 'unpaid_leave'
    ).length;
    const markedSet = new Set(todayAttendance.map((a) => a.employeeId));
    const unmarked = activeEmployees.filter((e) => !markedSet.has(e.id)).length;
    const totalStaff = activeEmployees.length;
    return { present, absent, onLeave, unmarked, totalStaff };
  }, [todayAttendance, activeEmployees]);

  // Operational summary counters from live database records (Section 3)
  const operationalSummary = useMemo(() => {
    const todayTasks = workTasks.filter((t) => t.date === todayISO);
    const tasksPendingToday = todayTasks.filter(
      (t) => t.status === 'assigned' || t.status === 'in_progress'
    ).length;
    const tasksCompletedToday = todayTasks.filter(
      (t) => t.status === 'completed' || t.status === 'verified'
    ).length;
    const pendingExpenses = expenses.filter(
      (e) => e.status === 'submitted' || e.status === 'under_review'
    ).length;
    const pendingLeaves = leaves.filter((l) => l.status === 'pending').length;
    const pinnedAnnouncement = announcements.find(
      (a) =>
        a.active &&
        a.pinned &&
        (role !== 'EMPLOYEE' || a.audience === 'all') &&
        (!a.expiresOn || a.expiresOn >= todayISO)
    );
    return {
      tasksPendingToday,
      tasksCompletedToday,
      pendingExpenses,
      pendingLeaves,
      pinnedAnnouncement,
    };
  }, [workTasks, expenses, leaves, announcements, todayISO, role]);

  // Urgent Driving License Expiry Alert Banner (only shown when >= 1 license is expired or expiring within 30 days)
  const urgentDlAlertStats = useMemo(() => {
    let expiredCount = 0;
    let expiringSoonCount = 0;
    let firstUrgentName = '';
    for (const emp of activeEmployees) {
      if (!emp.drivingLicenseExpiry?.trim()) continue;
      const daysLeft = diffDaysISO(todayISO, emp.drivingLicenseExpiry.slice(0, 10));
      if (daysLeft < 0) {
        expiredCount += 1;
        if (!firstUrgentName) firstUrgentName = emp.fullName;
      } else if (daysLeft <= 30) {
        expiringSoonCount += 1;
        if (!firstUrgentName) firstUrgentName = emp.fullName;
      }
    }
    return {
      expiredCount,
      expiringSoonCount,
      total: expiredCount + expiringSoonCount,
      firstUrgentName,
    };
  }, [activeEmployees, todayISO]);

  // Notice Period Alert Banner (only shown when >= 1 active employee is serving resignation notice)
  const noticePeriodAlerts = useMemo(() => {
    const onNotice = activeEmployees
      .filter((emp) => emp.resignationStatus === 'serving_notice')
      .sort((a, b) => (a.lastWorkingDate || '9999-99-99').localeCompare(b.lastWorkingDate || '9999-99-99'));
    if (onNotice.length === 0) {
      return { count: 0, dueCount: 0, nearestName: '', nearestLwd: '', nearestDaysLeft: 0 };
    }
    const nearest = onNotice[0];
    const nearestDaysLeft = nearest.lastWorkingDate
      ? diffDaysISO(todayISO, nearest.lastWorkingDate.slice(0, 10))
      : 0;
    const dueCount = onNotice.filter(
      (e) => e.lastWorkingDate && diffDaysISO(todayISO, e.lastWorkingDate.slice(0, 10)) <= 0
    ).length;
    return {
      count: onNotice.length,
      dueCount,
      nearestName: nearest.fullName,
      nearestLwd: nearest.lastWorkingDate || '',
      nearestDaysLeft,
    };
  }, [activeEmployees, todayISO]);

  // Shared active employee current-cycle schedules
  const employeeSchedules = useMemo(
    () =>
      buildEmployeeCycleSchedules({
        employees,
        attendance,
        payrolls,
        settings,
        referenceDateISO: todayISO,
      }),
    [employees, attendance, payrolls, settings, todayISO]
  );

  // Current Month Summary: Total Monthly Attendance % + Total Monthly Payroll Cost
  const monthlySummary = useMemo(() => {
    const currentMonthPrefix = todayISO.slice(0, 7);
    const [yearNum, monthNum] = currentMonthPrefix.split('-').map(Number);
    const monthLabel =
      !Number.isNaN(yearNum) && !Number.isNaN(monthNum)
        ? new Date(Date.UTC(yearNum, monthNum - 1, 1)).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          })
        : currentMonthPrefix;

    // 1. Aggregate current-month attendance rate across all recorded working days
    const byDate = new Map<string, AttendanceRecord[]>();
    for (const rec of attendance) {
      if (rec.date && rec.date.startsWith(currentMonthPrefix)) {
        const list = byDate.get(rec.date) || [];
        list.push(rec);
        byDate.set(rec.date, list);
      }
    }

    let totalAttendedCredits = 0;
    let totalWorkingSlots = 0;
    let trackedDays = 0;
    let presentCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;
    let leaveCount = 0;

    for (const [iso, recs] of byDate.entries()) {
      const joinedActiveCount = activeEmployees.filter(
        (e) => !e.joiningDate || e.joiningDate <= iso
      ).length;
      const eligibleCount = Math.max(
        recs.length,
        joinedActiveCount > 0 ? joinedActiveCount : activeEmployees.length
      );

      let dayPresent = 0;
      let dayHalf = 0;
      let dayAbsent = 0;
      let dayLeave = 0;
      let dayOffOrHoliday = 0;

      for (const r of recs) {
        if (r.status === 'present') dayPresent += 1;
        else if (r.status === 'half_day') dayHalf += 1;
        else if (r.status === 'absent') dayAbsent += 1;
        else if (
          r.status === 'paid_leave' ||
          r.status === 'medical_leave' ||
          r.status === 'unpaid_leave'
        ) {
          dayLeave += 1;
        } else if (r.status === 'weekly_off' || r.status === 'holiday') {
          dayOffOrHoliday += 1;
        }
      }

      // Skip days where every recorded entry is weekly off / holiday
      if (dayOffOrHoliday === recs.length) continue;

      const workingDenom =
        eligibleCount - dayOffOrHoliday > 0
          ? eligibleCount - dayOffOrHoliday
          : Math.max(1, dayPresent + dayHalf + dayAbsent + dayLeave);

      totalAttendedCredits += dayPresent + dayHalf * 0.5;
      totalWorkingSlots += workingDenom;
      trackedDays += 1;
      presentCount += dayPresent;
      halfDayCount += dayHalf;
      absentCount += dayAbsent;
      leaveCount += dayLeave;
    }

    const attendancePct =
      totalWorkingSlots > 0
        ? Math.min(100, Math.max(0, Math.round((totalAttendedCredits / totalWorkingSlots) * 100)))
        : 0;

    // 2. Current-month total payroll cost across active employee cycles + any extra saved statements for this month
    const paidByPayrollId = new Map<string, number>();
    for (const pay of salaryPayments) {
      if (pay.payrollId && pay.status !== 'reversed') {
        paidByPayrollId.set(
          pay.payrollId,
          (paidByPayrollId.get(pay.payrollId) || 0) + (pay.amountPaid || 0)
        );
      }
    }

    const countedPayrollIds = new Set<string>();
    const countedEmployeeIds = new Set<string>();
    let totalPayrollCost = 0;
    let totalNetPayable = 0;
    let totalPaidThisMonth = 0;
    let generatedCount = 0;
    let accruedCount = 0;

    for (const sched of employeeSchedules) {
      countedEmployeeIds.add(sched.employee.id);
      if (sched.currentPayroll) {
        const rec = sched.currentPayroll;
        countedPayrollIds.add(rec.id);
        totalPayrollCost += Math.max(0, rec.grossEarnings ?? rec.netSalary ?? 0);
        totalNetPayable += Math.max(0, rec.netSalary ?? 0);
        const directPaid = paidByPayrollId.get(rec.id) || 0;
        totalPaidThisMonth +=
          rec.status === 'paid' ? Math.max(directPaid, Math.max(0, rec.netSalary ?? 0)) : directPaid;
        generatedCount += 1;
      } else {
        const calc = calculatePayrollWithBreakdown({
          employee: sched.employee,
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
        totalPayrollCost += Math.max(0, calc.record.grossEarnings ?? calc.record.netSalary ?? 0);
        totalNetPayable += Math.max(0, calc.record.netSalary ?? 0);
        accruedCount += 1;
      }
    }

    // Include any saved statements in currentMonthPrefix for employees not in active schedules
    for (const p of payrolls) {
      if (
        p.month === currentMonthPrefix &&
        !countedPayrollIds.has(p.id) &&
        !countedEmployeeIds.has(p.employeeId)
      ) {
        countedPayrollIds.add(p.id);
        totalPayrollCost += Math.max(0, p.grossEarnings ?? p.netSalary ?? 0);
        totalNetPayable += Math.max(0, p.netSalary ?? 0);
        const directPaid = paidByPayrollId.get(p.id) || 0;
        totalPaidThisMonth +=
          p.status === 'paid' ? Math.max(directPaid, Math.max(0, p.netSalary ?? 0)) : directPaid;
        generatedCount += 1;
      }
    }

    const roundedCost = Math.round(totalPayrollCost * 100) / 100;
    const roundedNet = Math.round(totalNetPayable * 100) / 100;
    const paidSharePct =
      roundedNet > 0 ? Math.min(100, Math.round((totalPaidThisMonth / roundedNet) * 100)) : 0;

    return {
      monthLabel,
      attendancePct,
      hasAttendanceData: trackedDays > 0,
      trackedDays,
      presentCount,
      halfDayCount,
      absentCount,
      leaveCount,
      totalPayrollCost: roundedCost,
      totalNetPayable: roundedNet,
      paidSharePct,
      generatedCount,
      accruedCount,
      staffCount: employeeSchedules.length,
    };
  }, [
    todayISO,
    attendance,
    activeEmployees,
    employeeSchedules,
    leaves,
    advances,
    payrolls,
    salaryPayments,
    settings,
  ]);

  // 2. Live Payroll Overview + Next Salary Due Date
  const payrollProgress = useMemo(() => {
    let earliestDueDate = '';
    for (const sched of employeeSchedules) {
      if (sched.currentPayroll?.status !== 'paid' && sched.nextSalaryDueDate) {
        if (!earliestDueDate || sched.nextSalaryDueDate < earliestDueDate) {
          earliestDueDate = sched.nextSalaryDueDate;
        }
      }
    }

    return { earliestDueDate };
  }, [employeeSchedules]);

  const payoutSnapshot = useMemo(
    () =>
      computePayrollDashboardTotals({
        payrolls,
        payments: salaryPayments,
        currentCyclePreviewAmounts: [],
      }),
    [payrolls, salaryPayments]
  );

  const processedPct = useMemo(() => {
    if (payoutSnapshot.totalPayroll <= 0) return 0;
    return Math.min(
      100,
      Math.round((payoutSnapshot.salaryPaid / payoutSnapshot.totalPayroll) * 100)
    );
  }, [payoutSnapshot]);

  // 5. Pending Approvals Count (live from corrections)
  const pendingApprovalsCount = useMemo(
    () => corrections.filter((c) => c.status === 'pending').length,
    [corrections]
  );

  const greetingName = useMemo(() => {
    if (role === 'SUPER_ADMIN') return 'Admin';
    const raw = currentUserProfile?.displayName?.trim();
    if (raw) return raw.split(/\s+/)[0];
    return role
      .split('_')
      .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
      .join(' ');
  }, [role, currentUserProfile]);

  const quickActions = [
    {
      label: 'GPS',
      subLabel: 'Check-in',
      icon: MapPin,
      bg: 'bg-[#E7F9EE] dark:bg-emerald-950/45 border-[#C7F0D6] dark:border-emerald-800/60',
      iconColor: 'text-[#16A34A] dark:text-emerald-400',
      onClick: () => navigateTo('attendance', { attendanceSubTab: 'gps' }),
    },
    {
      label: 'QR',
      subLabel: 'Attendance',
      icon: QrCode,
      bg: 'bg-[#E9F3FF] dark:bg-blue-950/45 border-[#CBE2FF] dark:border-blue-800/60',
      iconColor: 'text-[#1A85FF] dark:text-blue-400',
      onClick: () => navigateTo('attendance', { attendanceSubTab: 'qr' }),
    },
    can('manage_employees')
      ? {
          label: 'Add',
          subLabel: 'Employee',
          icon: UserPlus,
          bg: 'bg-[#FFF2E3] dark:bg-amber-950/45 border-[#FFE0BD] dark:border-amber-800/60',
          iconColor: 'text-[#F5820D] dark:text-amber-400',
          onClick: () => navigateTo('employees', { openAddEmployee: true }),
        }
      : {
          label: 'Mobile',
          subLabel: 'Punch',
          icon: Smartphone,
          bg: 'bg-[#FFF2E3] dark:bg-amber-950/45 border-[#FFE0BD] dark:border-amber-800/60',
          iconColor: 'text-[#F5820D] dark:text-amber-400',
          onClick: () => navigateTo('attendance', { attendanceSubTab: 'mobile' }),
        },
    {
      label: 'Generate',
      subLabel: 'Payroll',
      icon: Calculator,
      bg: 'bg-[#FFEBF0] dark:bg-rose-950/45 border-[#FFD2DE] dark:border-rose-800/60',
      iconColor: 'text-[#E11D48] dark:text-rose-400',
      onClick: () => navigateTo('payroll'),
    },
    {
      label: 'Payslip',
      subLabel: '',
      icon: Printer,
      bg: 'bg-[#F2ECFF] dark:bg-purple-950/45 border-[#DFD2FF] dark:border-purple-800/60',
      iconColor: 'text-[#7C3AED] dark:text-purple-400',
      onClick: () => navigateTo('payroll', { payrollViewTab: 'statements' }),
    },
    {
      label: 'Pay',
      subLabel: 'Advance',
      icon: HandCoins,
      bg: 'bg-[#E9F4FF] dark:bg-sky-950/45 border-[#CBE5FF] dark:border-sky-800/60',
      iconColor: 'text-[#0284C7] dark:text-sky-400',
      onClick: () => navigateTo('advances'),
    },
  ];

  const extraActions = [
    {
      label: 'Mobile Punch',
      icon: Smartphone,
      onClick: () => navigateTo('attendance', { attendanceSubTab: 'mobile' }),
    },
    ...(can('manage_attendance')
      ? [
          {
            label: 'Biometric Import',
            icon: Fingerprint,
            onClick: () => navigateTo('attendance', { attendanceSubTab: 'biometric' }),
          },
        ]
      : []),
    ...(role !== 'EMPLOYEE'
      ? [
          {
            label: 'Reports',
            icon: BarChart3,
            onClick: () => navigateTo('reports'),
          },
        ]
      : []),
    ...(can('manage_settings')
      ? [
          {
            label: 'Settings',
            icon: Settings,
            onClick: () => navigateTo('settings'),
          },
        ]
      : []),
  ];

  const getTodayEmployeePill = (rec?: AttendanceRecord) => {
    if (!rec) {
      return {
        label: 'Unmarked',
        cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      };
    }
    if (rec.isLate && (rec.status === 'present' || rec.status === 'half_day')) {
      return {
        label: 'Late',
        cls: 'bg-[#FFF3CC] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300',
      };
    }
    if (rec.status === 'present') {
      return {
        label: 'Present',
        cls: 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300',
      };
    }
    if (rec.status === 'half_day') {
      return {
        label: 'Half Day',
        cls: 'bg-[#FFEDD5] text-[#C2410C] dark:bg-orange-950/70 dark:text-orange-300',
      };
    }
    if (rec.status === 'absent') {
      return {
        label: 'Absent',
        cls: 'bg-[#FFE4EA] text-[#C81E3D] dark:bg-rose-950/70 dark:text-rose-300',
      };
    }
    if (rec.status === 'medical_leave') {
      return {
        label: 'Medical Leave',
        cls: 'bg-[#DFFAF5] text-[#0F766E] dark:bg-teal-950/70 dark:text-teal-300',
      };
    }
    if (rec.status === 'paid_leave' || rec.status === 'unpaid_leave') {
      return {
        label: 'On Leave',
        cls: 'bg-[#FFEFD6] text-[#C26A00] dark:bg-amber-950/70 dark:text-amber-300',
      };
    }
    return {
      label: rec.status === 'weekly_off' ? 'Weekly Off' : 'Holiday',
      cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    };
  };

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* 1. Greeting Banner Card */}
      <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl px-3.5 sm:px-5 py-3.5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={adminMascotImg}
            alt={greetingName}
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full object-cover border-2 border-[#E3ECF8] dark:border-slate-700 shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-[15px] sm:text-lg text-[#0F1F3D] dark:text-white leading-tight truncate">
              {getTimeGreeting()}, {greetingName}!
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Here&apos;s your business overview for today.
            </p>
          </div>
        </div>

        {/* Right: Date + Live Sync Status */}
        <div className="flex flex-col items-end shrink-0 text-right">
          <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-[#0F1F3D] dark:text-slate-200 whitespace-nowrap">
            <Calendar className="w-3.5 h-3.5 text-[#1A85FF] shrink-0" />
            <span>{formatTodayHeaderDate()}</span>
          </div>
          <button
            type="button"
            onClick={() => void syncNow()}
            title="Tap to sync with cloud"
            className="mt-1 inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold hover:opacity-80 transition-opacity"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !isOnline
                  ? 'bg-rose-500'
                  : isSyncing
                  ? 'bg-blue-500 animate-pulse'
                  : pendingSyncCount > 0
                  ? 'bg-amber-500'
                  : 'bg-[#16A34A]'
              }`}
            />
            <span
              className={
                !isOnline
                  ? 'text-rose-600 dark:text-rose-400'
                  : isSyncing
                  ? 'text-blue-600 dark:text-blue-400'
                  : pendingSyncCount > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-[#117A37] dark:text-emerald-400'
              }
            >
              {!isOnline
                ? 'Offline'
                : isSyncing
                ? 'Syncing...'
                : pendingSyncCount > 0
                ? `${pendingSyncCount} Pending`
                : 'Synced Now'}
            </span>
          </button>
        </div>
      </div>

      {/* 2. Five-Column Pastel KPI Summary Row */}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
        {[
          {
            label: 'Present',
            count: summaryStats.present,
            bg: 'from-[#E3FAEB] to-[#CEF6DD] dark:from-emerald-950/75 dark:to-emerald-900/45 border-[#C2F0D2] dark:border-emerald-800/60',
            textCls: 'text-[#115E34] dark:text-emerald-200',
            icon: (
              <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#16A34A] text-white flex items-center justify-center shadow-2xs">
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
            ),
          },
          {
            label: 'Absent',
            count: summaryStats.absent,
            bg: 'from-[#FFE7ED] to-[#FFD5DF] dark:from-rose-950/75 dark:to-rose-900/45 border-[#FFC2D1] dark:border-rose-800/60',
            textCls: 'text-[#9F1239] dark:text-rose-200',
            icon: <X className="w-5 h-5 sm:w-6 sm:h-6 text-[#DC2626]" strokeWidth={3} />,
          },
          {
            label: 'On Leave',
            count: summaryStats.onLeave,
            bg: 'from-[#FFF4D1] to-[#FFE7A8] dark:from-amber-950/75 dark:to-amber-900/45 border-[#FDE096] dark:border-amber-800/60',
            textCls: 'text-[#92400E] dark:text-amber-200',
            icon: <Plane className="w-4 h-4 sm:w-5 sm:h-5 text-[#D97706]" strokeWidth={2.3} />,
          },
          {
            label: 'Unmarked',
            count: summaryStats.unmarked,
            bg: 'from-[#EFE9FF] to-[#E2D6FF] dark:from-purple-950/75 dark:to-purple-900/45 border-[#D6C5FF] dark:border-purple-800/60',
            textCls: 'text-[#5B21B6] dark:text-purple-200',
            icon: <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-[#7C3AED]" strokeWidth={2.4} />,
          },
          {
            label: 'Total Staff',
            count: summaryStats.totalStaff,
            bg: 'from-[#E5F2FF] to-[#CFE6FF] dark:from-blue-950/75 dark:to-blue-900/45 border-[#BCDBFF] dark:border-blue-800/60',
            textCls: 'text-[#0F3D7A] dark:text-blue-200',
            icon: <Users className="w-4 h-4 sm:w-5 sm:h-5 text-[#1A85FF]" strokeWidth={2.3} />,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => navigateTo('attendance', { attendanceSubTab: 'manual' })}
            className={`bg-gradient-to-b ${kpi.bg} border rounded-2xl py-2.5 px-1 sm:p-3 flex flex-col items-center justify-center text-center shadow-[0_2px_8px_rgba(15,23,42,0.03)] active:scale-95 transition-transform`}
          >
            <div className="h-6 flex items-center justify-center">{kpi.icon}</div>
            <div className="mt-1 text-[9px] sm:text-[11px] font-bold text-[#0F1F3D] dark:text-slate-200 leading-tight truncate max-w-full">
              {kpi.label}
            </div>
            <div
              className={`mt-0.5 font-display font-extrabold text-lg sm:text-2xl leading-none tabular-nums ${kpi.textCls}`}
            >
              {kpi.count}
            </div>
          </button>
        ))}
      </div>

      {/* 2.1 Compact Operational Summary Strip (Section 3: Tasks, Expenses, Leaves) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => navigateTo('daily_work')}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 text-left shadow-2xs hover:border-blue-300 transition-colors"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
              Tasks Pending Today
            </div>
            <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white tabular-nums mt-0.5">
              {operationalSummary.tasksPendingToday}
            </div>
          </div>
          <span className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Briefcase className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('daily_work')}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 text-left shadow-2xs hover:border-emerald-300 transition-colors"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
              Tasks Done Today
            </div>
            <div className="font-display font-extrabold text-base text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
              {operationalSummary.tasksCompletedToday}
            </div>
          </div>
          <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('expenses')}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 text-left shadow-2xs hover:border-rose-300 transition-colors"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
              Pending Expenses
            </div>
            <div className="font-display font-extrabold text-base text-rose-700 dark:text-rose-400 tabular-nums mt-0.5">
              {operationalSummary.pendingExpenses}
            </div>
          </div>
          <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('leaves')}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 text-left shadow-2xs hover:border-amber-300 transition-colors"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
              Pending Leaves
            </div>
            <div className="font-display font-extrabold text-base text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
              {operationalSummary.pendingLeaves}
            </div>
          </div>
          <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <CalendarOff className="w-4 h-4" />
          </span>
        </button>
      </div>

      {/* Pinned Announcement Highlight (only shown when a pinned active notice exists) */}
      {operationalSummary.pinnedAnnouncement && (
        <button
          type="button"
          onClick={() => navigateTo('announcements')}
          className="w-full rounded-2xl bg-gradient-to-r from-[#EEF6FF] to-[#F5F3FF] dark:from-blue-950/40 dark:to-indigo-950/40 border border-blue-200/80 dark:border-blue-800/70 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Megaphone className="w-4 h-4 text-[#0062E6] dark:text-blue-400 shrink-0" />
            <div className="min-w-0 text-xs truncate">
              <span className="font-extrabold text-[#0F1F3D] dark:text-white">
                {operationalSummary.pinnedAnnouncement.title}:{' '}
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                {operationalSummary.pinnedAnnouncement.message}
              </span>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-blue-600 shrink-0" />
        </button>
      )}

      {/* 2A. Urgent Driving License Expiry Alert Strip (hidden when all DLs are valid) */}
      {role !== 'EMPLOYEE' && urgentDlAlertStats.total > 0 && (
        <button
          type="button"
          onClick={() => {
            const el = document.getElementById('compliance-expiry-radar');
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
              navigateTo('employees', { employeeSearch: urgentDlAlertStats.firstUrgentName });
            }
          }}
          className={`w-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors ${
            urgentDlAlertStats.expiredCount > 0
              ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100/70 dark:hover:bg-rose-950/55'
              : 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/70 dark:hover:bg-amber-950/55'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert
              className={`w-4 h-4 shrink-0 ${
                urgentDlAlertStats.expiredCount > 0
                  ? 'text-[#E11D48] dark:text-rose-400'
                  : 'text-[#D97706] dark:text-amber-400'
              }`}
            />
            <div className="min-w-0 text-xs leading-snug">
              <span
                className={`font-extrabold ${
                  urgentDlAlertStats.expiredCount > 0
                    ? 'text-[#9F1239] dark:text-rose-200'
                    : 'text-[#92400E] dark:text-amber-200'
                }`}
              >
                Driving License Alert:{' '}
              </span>
              <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                {urgentDlAlertStats.expiredCount > 0 &&
                  `${urgentDlAlertStats.expiredCount} expired`}
                {urgentDlAlertStats.expiredCount > 0 &&
                  urgentDlAlertStats.expiringSoonCount > 0 &&
                  ' · '}
                {urgentDlAlertStats.expiringSoonCount > 0 &&
                  `${urgentDlAlertStats.expiringSoonCount} expiring within 30 days`}
              </span>
            </div>
          </div>
          <span className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#1A85FF] dark:text-blue-400">
            <span>Remind</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* 2A-2. Active Notice Period Alert Strip (hidden when no staff on notice) */}
      {role !== 'EMPLOYEE' && noticePeriodAlerts.count > 0 && (
        <button
          type="button"
          onClick={() => navigateTo('employees', { employeeSearch: noticePeriodAlerts.nearestName })}
          className={`w-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors ${
            noticePeriodAlerts.dueCount > 0
              ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 hover:bg-rose-100/70'
              : 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/70'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock
              className={`w-4 h-4 shrink-0 ${
                noticePeriodAlerts.dueCount > 0
                  ? 'text-[#E11D48] dark:text-rose-400'
                  : 'text-[#D97706] dark:text-amber-400'
              }`}
            />
            <div className="min-w-0 text-xs leading-snug">
              <span
                className={`font-extrabold ${
                  noticePeriodAlerts.dueCount > 0
                    ? 'text-[#9F1239] dark:text-rose-200'
                    : 'text-[#92400E] dark:text-amber-200'
                }`}
              >
                Notice Period ({noticePeriodAlerts.count}):{' '}
              </span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {noticePeriodAlerts.nearestName}
                {noticePeriodAlerts.nearestLwd
                  ? noticePeriodAlerts.nearestDaysLeft <= 0
                    ? ` · LWD reached (${formatShortDate(noticePeriodAlerts.nearestLwd)})`
                    : ` · LWD ${formatShortDate(noticePeriodAlerts.nearestLwd)} (${noticePeriodAlerts.nearestDaysLeft}d left)`
                  : ''}
              </span>
            </div>
          </div>
          <span className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#1A85FF] dark:text-blue-400">
            <span>Review</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* 2B. Current Month Summary Card (Monthly Attendance % + Total Monthly Payroll Cost) */}
      <section
        aria-label={`${monthlySummary.monthLabel} Summary`}
        className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)]"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3 className="w-4 h-4 text-[#1A85FF] shrink-0" />
            <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white truncate">
              {monthlySummary.monthLabel} Summary
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigateTo(role !== 'EMPLOYEE' ? 'reports' : 'payroll')}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline shrink-0"
          >
            <span>{role !== 'EMPLOYEE' ? 'Reports' : 'Payroll'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800 pt-3">
          {/* Metric 1: Total Monthly Attendance % */}
          <button
            type="button"
            onClick={() => navigateTo('attendance', { attendanceSubTab: 'manual' })}
            className="group text-left pb-3.5 sm:pb-0 sm:pr-5 focus:outline-none"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 group-hover:text-[#1A85FF] transition-colors">
                Monthly Attendance
              </span>
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                {monthlySummary.hasAttendanceData
                  ? `${monthlySummary.trackedDays} ${
                      monthlySummary.trackedDays === 1 ? 'day' : 'days'
                    } tracked`
                  : 'No logs yet'}
              </span>
            </div>

            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display font-extrabold text-2xl sm:text-[28px] leading-none tracking-tight text-[#0F1F3D] dark:text-white tabular-nums">
                {monthlySummary.hasAttendanceData ? `${monthlySummary.attendancePct}%` : '—'}
              </span>
              {monthlySummary.hasAttendanceData && (
                <span
                  className={`text-xs font-bold ${
                    monthlySummary.attendancePct >= 85
                      ? 'text-[#117A37] dark:text-emerald-400'
                      : monthlySummary.attendancePct >= 65
                      ? 'text-[#1A85FF] dark:text-blue-400'
                      : monthlySummary.attendancePct >= 45
                      ? 'text-[#B45309] dark:text-amber-400'
                      : 'text-[#C81E3D] dark:text-rose-400'
                  }`}
                >
                  {monthlySummary.attendancePct >= 85
                    ? 'On track'
                    : monthlySummary.attendancePct >= 65
                    ? 'Moderate'
                    : 'Needs attention'}
                </span>
              )}
            </div>

            <div className="mt-2.5 w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  !monthlySummary.hasAttendanceData
                    ? 'bg-slate-300 dark:bg-slate-700'
                    : monthlySummary.attendancePct >= 85
                    ? 'bg-[#16A34A] dark:bg-emerald-500'
                    : monthlySummary.attendancePct >= 65
                    ? 'bg-[#1A85FF] dark:bg-blue-500'
                    : monthlySummary.attendancePct >= 45
                    ? 'bg-[#F59E0B] dark:bg-amber-500'
                    : 'bg-[#E11D48] dark:bg-rose-500'
                }`}
                style={{
                  width: `${monthlySummary.hasAttendanceData ? monthlySummary.attendancePct : 0}%`,
                }}
              />
            </div>

            <p className="mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {monthlySummary.hasAttendanceData
                ? `${monthlySummary.presentCount} present${
                    monthlySummary.halfDayCount > 0
                      ? ` · ${monthlySummary.halfDayCount} half day`
                      : ''
                  } · ${monthlySummary.absentCount} absent · ${monthlySummary.leaveCount} leave`
                : 'Mark attendance to track this month’s overall rate'}
            </p>
          </button>

          {/* Metric 2: Total Monthly Payroll Costs */}
          <button
            type="button"
            onClick={() => navigateTo('payroll')}
            className="group text-left pt-3.5 sm:pt-0 sm:pl-5 focus:outline-none"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 group-hover:text-[#1A85FF] transition-colors">
                Monthly Payroll Cost
              </span>
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums">
                {monthlySummary.staffCount}{' '}
                {monthlySummary.staffCount === 1 ? 'employee' : 'employees'}
              </span>
            </div>

            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-display font-extrabold text-2xl sm:text-[28px] leading-none tracking-tight text-[#0F1F3D] dark:text-white tabular-nums">
                {formatINR(monthlySummary.totalPayrollCost)}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                gross earned
              </span>
            </div>

            <div className="mt-2.5 w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1A85FF] dark:bg-blue-500 transition-all duration-300"
                style={{ width: `${monthlySummary.paidSharePct}%` }}
              />
            </div>

            <p className="mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
              Net payable {formatINR(monthlySummary.totalNetPayable)} ·{' '}
              {monthlySummary.generatedCount > 0 && monthlySummary.accruedCount > 0
                ? `${monthlySummary.generatedCount} finalized · ${monthlySummary.accruedCount} live accrued`
                : monthlySummary.generatedCount > 0
                ? `${monthlySummary.generatedCount} finalized`
                : 'Live accrued this cycle'}
            </p>
          </button>
        </div>
      </section>

      {/* 3. Quick Actions Card (2x3 Pastel Grid) */}
      <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#F59E0B] fill-[#F59E0B] shrink-0" />
            <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white">
              Quick Actions
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowAllActions((v) => !v)}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline"
          >
            <span>{showAllActions ? 'Less' : 'View All'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
          {quickActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label + item.subLabel}
                type="button"
                onClick={item.onClick}
                className={`${item.bg} border rounded-2xl px-2.5 py-2.5 sm:px-3.5 sm:py-3 flex items-center gap-2 sm:gap-2.5 text-left hover:brightness-[0.98] active:scale-[0.97] transition-all min-h-[54px]`}
              >
                <Icon className={`w-5 h-5 sm:w-6 sm:h-6 shrink-0 ${item.iconColor}`} strokeWidth={2.2} />
                <div className="min-w-0 leading-tight">
                  <div className="text-[11px] sm:text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                    {item.label}
                  </div>
                  {item.subLabel && (
                    <div className="text-[10px] sm:text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate">
                      {item.subLabel}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {showAllActions && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
            {extraActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.label}
                  type="button"
                  onClick={act.onClick}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-slate-50 dark:bg-slate-800 border border-[#DCE6F5] dark:border-slate-700 text-xs font-bold text-[#0F1F3D] dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-700"
                >
                  <Icon className="w-3.5 h-3.5 text-[#1A85FF]" />
                  <span>{act.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Visual Attendance Rate Calendar Heatmap */}
      <AttendanceHeatmap
        employees={employees}
        attendance={attendance}
        weeklyOffDays={settings.weeklyOffDays}
        todayISO={todayISO}
        onOpenDate={(isoDate) =>
          navigateTo('attendance', {
            attendanceSubTab: 'manual',
            attendanceDate: isoDate,
          })
        }
      />

      {/* 4B. Salary Projection (Upcoming Month Payroll Estimate) */}
      {role !== 'EMPLOYEE' && (
        <SalaryProjectionCard
          employees={employees}
          advances={advances}
          payrolls={payrolls}
          settings={settings}
          todayISO={todayISO}
          currentMonthPayrollCost={monthlySummary.totalPayrollCost}
          onOpenPayroll={() => navigateTo('payroll')}
          onOpenEmployee={(query) =>
            navigateTo('employees', { employeeSearch: query })
          }
        />
      )}

      {/* 4C. Payout Day Cash & UPI Planner + Advance Risk Alerts */}
      {role !== 'EMPLOYEE' && (
        <PayoutPlannerCard
          employees={employees}
          attendance={attendance}
          leaves={leaves}
          payrolls={payrolls}
          salaryPayments={salaryPayments}
          advances={advances}
          settings={settings}
          todayISO={todayISO}
          onUpdatePayoutMode={
            can('manage_employees')
              ? async (emp, mode) => {
                  await saveEmployee({ ...emp, preferredPayoutMode: mode }, false);
                }
              : undefined
          }
          onOpenAdvances={() => navigateTo('advances')}
          onOpenPayroll={() => navigateTo('payroll')}
        />
      )}

      {/* 4D. Compliance Expiry Radar & Punctuality Bonus Streaks */}
      {role !== 'EMPLOYEE' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
          <ComplianceExpiryRadar
            id="compliance-expiry-radar"
            businessName={settings.businessName}
            employees={employees}
            todayISO={todayISO}
            onOpenEmployee={(query) =>
              navigateTo('employees', { employeeSearch: query })
            }
          />
          <PunctualityLeaderboardCard
            employees={employees}
            attendance={attendance}
            settings={settings}
            todayISO={todayISO}
            onOpenEmployeePayroll={(employeeId) =>
              navigateTo('payroll', { payrollEmployeeId: employeeId })
            }
            onOpenSettings={
              can('manage_settings') ? () => navigateTo('settings') : undefined
            }
          />
        </div>
      )}

      {/* 5. Payroll Overview (Left) + Pending Approvals Card (Right) */}
      <div className="grid grid-cols-[1.85fr_1fr] sm:grid-cols-[2.1fr_1fr] gap-2.5 sm:gap-3.5 items-stretch">
        {/* Payroll Overview Card */}
        <button
          type="button"
          onClick={() => navigateTo('payroll')}
          className="text-left bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] hover:border-blue-300 dark:hover:border-blue-700 transition-colors flex flex-col justify-between gap-2.5"
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-6 h-6 rounded-full bg-[#1A85FF] text-white flex items-center justify-center shrink-0">
                <IndianRupee className="w-3.5 h-3.5" />
              </span>
              <h2 className="font-display font-extrabold text-xs sm:text-[15px] text-[#0F1F3D] dark:text-white truncate">
                Payroll Overview
              </h2>
            </div>
            <span className="shrink-0 px-2 py-0.5 rounded-full bg-[#DDFCE6] dark:bg-emerald-950/70 text-[#117A37] dark:text-emerald-300 text-[10px] sm:text-[11px] font-bold tabular-nums">
              {processedPct}% Processed
            </span>
          </div>

          {/* 3-Column Totals */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 divide-x divide-slate-100 dark:divide-slate-800">
            <div className="pr-1 min-w-0">
              <div className="text-[9px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                Total Payable
              </div>
              <div className="font-display font-extrabold text-xs sm:text-base text-[#0F3D7A] dark:text-blue-300 tabular-nums truncate">
                {formatINR(payoutSnapshot.totalPayroll)}
              </div>
            </div>
            <div className="pl-1.5 sm:pl-2.5 pr-1 min-w-0">
              <div className="text-[9px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                Paid
              </div>
              <div className="font-display font-extrabold text-xs sm:text-base text-[#117A37] dark:text-emerald-400 tabular-nums truncate">
                {formatINR(payoutSnapshot.salaryPaid)}
              </div>
            </div>
            <div className="pl-1.5 sm:pl-2.5 min-w-0">
              <div className="text-[9px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                Pending
              </div>
              <div className="font-display font-extrabold text-xs sm:text-base text-[#D97706] dark:text-amber-400 tabular-nums truncate">
                {formatINR(payoutSnapshot.pendingSalary)}
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 rounded-full bg-[#E5EEF9] dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#22B55A] to-[#139642] transition-all duration-300"
              style={{ width: `${processedPct}%` }}
            />
          </div>

          {/* Next Salary Due */}
          <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-[#1A85FF] shrink-0" />
            <span className="truncate">
              {payrollProgress.earliestDueDate
                ? `Next Salary Due: ${formatShortDate(payrollProgress.earliestDueDate)}`
                : 'All current salary cycles up to date'}
            </span>
          </div>
        </button>

        {/* Pending Approvals Alert Card */}
        <button
          type="button"
          onClick={() => navigateTo('attendance', { attendanceSubTab: 'corrections' })}
          className={`rounded-3xl p-3 sm:p-4 border flex items-center justify-between gap-1.5 text-left transition-all active:scale-[0.98] shadow-[0_4px_14px_rgba(225,29,72,0.06)] ${
            pendingApprovalsCount > 0
              ? 'bg-[#FFF0F2] dark:bg-rose-950/40 border-[#FFC9D2] dark:border-rose-900/60 hover:bg-[#FFE6EA]'
              : 'bg-[#F1FCF5] dark:bg-emerald-950/35 border-emerald-200/80 dark:border-emerald-900/60 hover:bg-[#E7F8EC]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 ${
                pendingApprovalsCount > 0
                  ? 'bg-[#E11D48] text-white'
                  : 'bg-[#16A34A] text-white'
              }`}
            >
              {pendingApprovalsCount > 0 ? (
                <AlertCircle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0 leading-tight">
              <div
                className={`font-display font-extrabold text-[11px] sm:text-xs ${
                  pendingApprovalsCount > 0
                    ? 'text-[#BE123C] dark:text-rose-200'
                    : 'text-[#117A37] dark:text-emerald-200'
                }`}
              >
                {pendingApprovalsCount} Pending
              </div>
              <div
                className={`text-[10px] sm:text-[11px] font-bold ${
                  pendingApprovalsCount > 0
                    ? 'text-[#9F1239] dark:text-rose-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                Approvals
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 shrink-0 ${
              pendingApprovalsCount > 0 ? 'text-[#BE123C]' : 'text-[#16A34A]'
            }`}
          />
        </button>
      </div>

      {/* 6. Today's Attendance Horizontal Employee Strip */}
      <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 sm:w-5 sm:h-5 text-[#1A85FF] shrink-0" />
            <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white">
              Today&apos;s Attendance
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('attendance', { attendanceSubTab: 'manual' })}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline"
          >
            <span>View All</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {activeEmployees.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
            No active employees added yet.
          </div>
        ) : (
          <div className="flex items-stretch overflow-x-auto divide-x divide-slate-100 dark:divide-slate-800 -mx-1 px-1 pb-0.5 no-scrollbar">
            {activeEmployees.map((emp, idx) => {
              const rec = todayByEmp.get(emp.id);
              const badge = getTodayEmployeePill(rec);
              const firstName = emp.fullName.trim().split(/\s+/)[0] || emp.fullName;
              const timeLine = rec?.checkInTime
                ? `${formatTime12HrShort(rec.checkInTime)}${
                    rec.checkOutTime ? ` · ${formatTime12HrShort(rec.checkOutTime)}` : ''
                  }`
                : '—';

              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => navigateTo('attendance', { attendanceSubTab: 'manual' })}
                  className="flex items-center gap-2.5 px-3 first:pl-1 last:pr-1 min-w-[148px] sm:min-w-[172px] shrink-0 text-left hover:bg-blue-50/30 dark:hover:bg-slate-800/40 rounded-xl py-1 transition-colors"
                >
                  {emp.photoUrl ? (
                    <img
                      src={emp.photoUrl}
                      alt={emp.fullName}
                      className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-9 h-9 rounded-full font-display font-extrabold text-xs flex items-center justify-center shrink-0 ${
                        AVATAR_BG[idx % AVATAR_BG.length]
                      }`}
                    >
                      {firstName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                      {firstName}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                      {timeLine}
                    </div>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
