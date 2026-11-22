import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Calculator,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Fingerprint,
  HandCoins,
  IndianRupee,
  MapPin,
  Plane,
  Printer,
  QrCode,
  Settings,
  Smartphone,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord, AttendanceStatus } from '../types/models';
import { formatINR, formatShortDate, getTodayISO } from '../utils/calculations';
import { buildEmployeeCycleSchedules } from '../services/payrollService';
import { computePayrollDashboardTotals } from '../services/paymentService';
import adminMascotImg from '../assets/images/admin_mascot_1795198605145.jpg';

const AVATAR_BG = [
  'bg-[#1E88E5] text-white',
  'bg-[#2563EB] text-white',
  'bg-[#0EA5E9] text-white',
  'bg-[#10B981] text-white',
  'bg-[#8B5CF6] text-white',
  'bg-[#F59E0B] text-white',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
    payrolls,
    salaryPayments,
    corrections,
    settings,
    currentUserProfile,
    role,
    isOnline,
    isSyncing,
    pendingSyncCount,
    syncNow,
    navigateTo,
    can,
  } = useApp();

  const todayISO = getTodayISO();
  const todayDate = new Date();
  const [calYear, setCalYear] = useState(todayDate.getFullYear());
  const [calMonth, setCalMonth] = useState(todayDate.getMonth()); // 0-indexed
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
        a.status === 'medical_leave' ||
        a.status === 'unpaid_leave'
    ).length;
    const markedSet = new Set(todayAttendance.map((a) => a.employeeId));
    const unmarked = activeEmployees.filter((e) => !markedSet.has(e.id)).length;
    const totalStaff = activeEmployees.length;
    return { present, absent, onLeave, unmarked, totalStaff };
  }, [todayAttendance, activeEmployees]);

  // 2. Month Dropdown Options (past 12 months through next 2 months)
  const monthOptions = useMemo(() => {
    const opts: { value: string; label: string; year: number; month: number }[] = [];
    for (let offset = -12; offset <= 2; offset++) {
      const d = new Date(todayDate.getFullYear(), todayDate.getMonth() + offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      opts.push({
        value: `${y}-${m}`,
        label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        year: y,
        month: m,
      });
    }
    return opts;
  }, [todayDate.getFullYear(), todayDate.getMonth()]);

  // 3. Live Attendance Calendar Cells
  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

    const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
    const byDate = new Map<string, AttendanceRecord[]>();
    for (const rec of attendance) {
      if (rec.date.startsWith(monthPrefix)) {
        const list = byDate.get(rec.date) || [];
        list.push(rec);
        byDate.set(rec.date, list);
      }
    }

    const weeklyOffSet = new Set<number>(
      settings.weeklyOffDays && settings.weeklyOffDays.length > 0 ? settings.weeklyOffDays : [0]
    );

    type CellInfo = {
      key: string;
      dayNum: number | null;
      iso: string;
      isToday: boolean;
      status: AttendanceStatus | 'none';
    };

    const cells: CellInfo[] = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({
        key: `empty_${i}`,
        dayNum: null,
        iso: '',
        isToday: false,
        status: 'none',
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const recs = byDate.get(iso) || [];
      let status: AttendanceStatus | 'none' = 'none';

      if (recs.length > 0) {
        const counts: Record<AttendanceStatus, number> = {
          present: 0,
          absent: 0,
          half_day: 0,
          paid_leave: 0,
          medical_leave: 0,
          unpaid_leave: 0,
          weekly_off: 0,
          holiday: 0,
        };
        for (const r of recs) counts[r.status] = (counts[r.status] || 0) + 1;

        if (counts.absent > 0 && counts.present === 0 && counts.half_day === 0) {
          status = 'absent';
        } else if (counts.half_day > 0 && counts.half_day >= counts.present) {
          status = 'half_day';
        } else if (counts.medical_leave > 0 && counts.present === 0) {
          status = 'medical_leave';
        } else if (counts.paid_leave > 0 && counts.present === 0) {
          status = 'paid_leave';
        } else if (counts.unpaid_leave > 0 && counts.present === 0) {
          status = 'unpaid_leave';
        } else if (counts.weekly_off > 0 && counts.present === 0) {
          status = 'weekly_off';
        } else if (counts.present > 0) {
          status = 'present';
        } else {
          status = recs[0].status;
        }
      } else {
        const weekday = new Date(calYear, calMonth, d).getDay();
        if (weeklyOffSet.has(weekday) && iso <= todayISO) {
          status = 'weekly_off';
        }
      }

      cells.push({
        key: iso,
        dayNum: d,
        iso,
        isToday: iso === todayISO,
        status,
      });
    }

    return cells;
  }, [calYear, calMonth, attendance, settings.weeklyOffDays, todayISO]);

  // 4. Live Payroll Overview + Next Salary Due Date
  const payrollProgress = useMemo(() => {
    const schedules = buildEmployeeCycleSchedules({
      employees,
      attendance,
      payrolls,
      settings,
      referenceDateISO: todayISO,
    });

    let earliestDueDate = '';
    for (const sched of schedules) {
      if (sched.currentPayroll?.status !== 'paid' && sched.nextSalaryDueDate) {
        if (!earliestDueDate || sched.nextSalaryDueDate < earliestDueDate) {
          earliestDueDate = sched.nextSalaryDueDate;
        }
      }
    }

    return { earliestDueDate };
  }, [employees, attendance, payrolls, settings, todayISO]);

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

  const getDayColorClasses = (status: AttendanceStatus | 'none', isToday: boolean) => {
    if (isToday) {
      return 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white font-extrabold shadow-[0_3px_8px_rgba(0,98,230,0.35)]';
    }
    switch (status) {
      case 'present':
        return 'bg-[#DDF7E5] dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-bold';
      case 'absent':
        return 'bg-[#FFE0E6] dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-bold';
      case 'half_day':
        return 'bg-[#FFF3CC] dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 font-bold';
      case 'paid_leave':
        return 'bg-[#DDF0FF] dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 font-bold';
      case 'medical_leave':
        return 'bg-[#D9FAF3] dark:bg-teal-950/60 text-teal-900 dark:text-teal-200 font-bold';
      case 'unpaid_leave':
        return 'bg-[#EFE3FF] dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 font-bold';
      case 'weekly_off':
      case 'holiday':
        return 'bg-[#ECEFF5] dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold';
      default:
        return 'bg-[#F5F8FD] dark:bg-slate-800/50 text-[#0F1F3D] dark:text-slate-300 font-semibold hover:bg-blue-50 dark:hover:bg-slate-700';
    }
  };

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
    role !== 'EMPLOYEE'
      ? {
          label: 'Reports',
          subLabel: '',
          icon: BarChart3,
          bg: 'bg-[#E9F4FF] dark:bg-sky-950/45 border-[#CBE5FF] dark:border-sky-800/60',
          iconColor: 'text-[#0284C7] dark:text-sky-400',
          onClick: () => navigateTo('reports'),
        }
      : {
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
    {
      label: 'Pay Advance',
      icon: HandCoins,
      onClick: () => navigateTo('advances'),
    },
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

      {/* 4. Attendance Calendar Card (Calendar Grid + Side Legend) */}
      <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5 text-[#1A85FF] shrink-0" />
            <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white truncate">
              Attendance Calendar
            </h2>
          </div>

          {/* Month Selector Pill */}
          <div className="relative inline-flex items-center shrink-0">
            <select
              value={`${calYear}-${calMonth}`}
              onChange={(e) => {
                const [y, m] = e.target.value.split('-').map(Number);
                if (!Number.isNaN(y) && !Number.isNaN(m)) {
                  setCalYear(y);
                  setCalMonth(m);
                }
              }}
              aria-label="Select calendar month"
              className="appearance-none pl-3 pr-7 py-1.5 rounded-full bg-[#E8F3FF] dark:bg-blue-950/70 text-[#0F3D7A] dark:text-blue-200 text-[11px] sm:text-xs font-extrabold border border-[#CBE2FF] dark:border-blue-800/60 focus:outline-none cursor-pointer"
            >
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute right-2.5" />
          </div>
        </div>

        {/* Calendar Grid + Legend Side-by-Side */}
        <div className="grid grid-cols-[1fr_92px] sm:grid-cols-[1fr_132px] gap-2.5 sm:gap-4 items-start">
          {/* Left: 7-Column Calendar */}
          <div>
            <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="text-[10px] font-bold text-slate-500 dark:text-slate-400"
                >
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) =>
                cell.dayNum === null ? (
                  <div key={cell.key} className="h-7 sm:h-8" />
                ) : (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => navigateTo('attendance', { attendanceSubTab: 'manual' })}
                    title={cell.iso}
                    className={`h-7 sm:h-8 rounded-full text-[11px] sm:text-xs flex items-center justify-center tabular-nums transition-transform active:scale-95 ${getDayColorClasses(
                      cell.status,
                      cell.isToday
                    )}`}
                  >
                    {cell.dayNum}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Right: Status Legend */}
          <div className="pt-4 sm:pt-5 space-y-2 border-l border-slate-100 dark:border-slate-800 pl-2.5 sm:pl-3.5 text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {[
              { label: 'Present', dot: 'bg-[#22C55E]' },
              { label: 'Absent', dot: 'bg-[#FB7185]' },
              { label: 'Half Day', dot: 'bg-[#F59E0B]' },
              { label: 'Paid Leave', dot: 'bg-[#0EA5E9]' },
              { label: 'Unpaid Leave', dot: 'bg-[#9333EA]' },
              { label: 'Weekly Off', dot: 'bg-[#94A3B8]' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full shrink-0 ${item.dot}`} />
                <span className="truncate">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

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
