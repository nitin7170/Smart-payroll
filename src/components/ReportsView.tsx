import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  Calendar,
  CalendarCheck2,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  HandCoins,
  Info,
  Network,
  Receipt,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Umbrella,
  User,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  ExtendedBusinessReports,
  type ExtendedReportType,
} from './reports/ExtendedBusinessReports';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord, AttendanceStatus, Employee, PayrollRecord } from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRPlain,
  formatShortDate,
  getCurrentMonthYYYYMM,
  getMonthLabel,
  getPayrollPeriodLabel,
  getSelectableEmployeePayrollCycles,
  getTodayISO,
  type EmployeePayrollCycle,
} from '../utils/calculations';
import {
  exportReportToCSV,
  exportReportToExcel,
  exportReportToPDF,
  generatePayslipPDF,
} from '../utils/exports';
import {
  getPaymentMethodLabel,
  getPayrollStatusLabel,
} from '../services/paymentService';

type ReportScreen =
  | 'home'
  | 'monthly_attendance'
  | 'employee_attendance'
  | 'late_arrivals'
  | 'overtime_report'
  | 'salary_register'
  | 'salary_payments'
  | 'employee_salary_history'
  | 'pf_esi_register'
  | ExtendedReportType;

type FilterRangeMode = 'daily' | 'monthly' | 'joining_cycle' | 'custom';
type AttendanceBasisMode = 'calendar_month' | 'joining_cycle';

interface EmployeeJoiningWindow {
  joinDateISO: string;
  startDate: string;
  endDate: string;
  shortLabel: string;
  label: string;
  isBeforeJoining: boolean;
  cycleNumber?: number;
  cycles: EmployeePayrollCycle[];
  currentIdx: number;
}

const JOINING_CYCLE_OPTIONS: { value: string; label: string; shortLabel: string }[] = [
  { value: '0', label: 'Current Joining Cycle', shortLabel: 'Current Cycle' },
  { value: '-1', label: 'Previous Joining Cycle', shortLabel: 'Previous Cycle' },
  { value: '-2', label: '2 Cycles Ago', shortLabel: '2 Cycles Ago' },
  { value: '-3', label: '3 Cycles Ago', shortLabel: '3 Cycles Ago' },
  { value: '-4', label: '4 Cycles Ago', shortLabel: '4 Cycles Ago' },
  { value: '-5', label: '5 Cycles Ago', shortLabel: '5 Cycles Ago' },
  { value: '-6', label: '6 Cycles Ago', shortLabel: '6 Cycles Ago' },
  { value: '-7', label: '7 Cycles Ago', shortLabel: '7 Cycles Ago' },
  { value: '-8', label: '8 Cycles Ago', shortLabel: '8 Cycles Ago' },
  { value: '-9', label: '9 Cycles Ago', shortLabel: '9 Cycles Ago' },
  { value: '-10', label: '10 Cycles Ago', shortLabel: '10 Cycles Ago' },
  { value: '-11', label: '11 Cycles Ago', shortLabel: '11 Cycles Ago' },
  { value: 'since_joining', label: 'All Since Joining Date', shortLabel: 'Since Joining' },
];

const AVATAR_STYLES = [
  'bg-[#E3F0FF] text-[#1D6CE0] dark:bg-blue-950/70 dark:text-blue-300',
  'bg-[#EFE6FF] text-[#7C3AED] dark:bg-purple-950/70 dark:text-purple-300',
  'bg-[#FFF2D6] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300',
  'bg-[#DDF8E8] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300',
  'bg-[#FFE4EC] text-[#BE123C] dark:bg-rose-950/70 dark:text-rose-300',
];

function formatShortMonth(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number);
  if (!y || !m) return yyyymm;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function formatLongMonth(yyyymm: string): string {
  if (yyyymm === 'all') return 'All Months';
  const [y, m] = yyyymm.split('-').map(Number);
  if (!y || !m) return yyyymm;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function formatDisplayDateWithDay(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const weekday = dt.toLocaleDateString('en-US', { weekday: 'short' });
  const mon = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${weekday}, ${String(d).padStart(2, '0')} ${mon} ${y}`;
}

function formatLastUpdated(ts: Date): string {
  const day = String(ts.getDate()).padStart(2, '0');
  const mon = ts.toLocaleDateString('en-US', { month: 'short' });
  const year = ts.getFullYear();
  const time = ts.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${day} ${mon} ${year}, ${time}`;
}

function formatReadableRange(start?: string, end?: string, fallbackMonth?: string): string {
  const fmt = (iso?: string) => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    const dt = new Date(y, m - 1, d);
    const mon = dt.toLocaleDateString('en-US', { month: 'short' });
    return `${String(d).padStart(2, '0')} ${mon} ${y}`;
  };
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  return fallbackMonth ? getMonthLabel(fallbackMonth) : '—';
}

function formatTime12(hhmm?: string): string {
  if (!hhmm) return '—';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

function parseHHMMToMinutes(hhmm?: string): number | null {
  if (!hhmm || !hhmm.includes(':')) return null;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatMinutesToTime12(avgMins: number | null): string {
  if (avgMins === null || !Number.isFinite(avgMins)) return '—';
  const rounded = ((Math.round(avgMins) % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return formatTime12(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
}

function formatWorkedHours(rec: Pick<AttendanceRecord, 'workHours' | 'checkInTime' | 'checkOutTime'>): string {
  if (rec.workHours && rec.workHours > 0) {
    return `${Math.round(rec.workHours * 10) / 10}h`;
  }
  const inMins = parseHHMMToMinutes(rec.checkInTime);
  const outMins = parseHHMMToMinutes(rec.checkOutTime);
  if (inMins === null || outMins === null) return '—';
  const diff = outMins >= inMins ? outMins - inMins : 24 * 60 - inMins + outMins;
  if (diff <= 0) return '—';
  return `${Math.round((diff / 60) * 10) / 10}h`;
}

function getWeekdayShort(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '—';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' });
}

function getStatusDisplay(status?: AttendanceStatus): {
  label: string;
  bg: string;
  text: string;
  icon: 'check' | 'x' | 'umbrella' | 'clock' | 'neutral';
} {
  switch (status) {
    case 'present':
      return {
        label: 'Present',
        bg: 'bg-[#E2FAEB] dark:bg-emerald-950/60',
        text: 'text-[#117A37] dark:text-emerald-300',
        icon: 'check',
      };
    case 'half_day':
      return {
        label: 'Half Day',
        bg: 'bg-[#FFF3D6] dark:bg-amber-950/60',
        text: 'text-[#B45309] dark:text-amber-300',
        icon: 'clock',
      };
    case 'paid_leave':
      return {
        label: 'Paid Leave',
        bg: 'bg-[#EFE7FF] dark:bg-purple-950/60',
        text: 'text-[#6D28D9] dark:text-purple-300',
        icon: 'umbrella',
      };
    case 'medical_leave':
      return {
        label: 'Medical Leave',
        bg: 'bg-[#DFFAF5] dark:bg-teal-950/60',
        text: 'text-[#0F766E] dark:text-teal-300',
        icon: 'umbrella',
      };
    case 'unpaid_leave':
      return {
        label: 'Unpaid Leave',
        bg: 'bg-[#EFE7FF] dark:bg-purple-950/60',
        text: 'text-[#7C3AED] dark:text-purple-300',
        icon: 'umbrella',
      };
    case 'absent':
      return {
        label: 'Absent',
        bg: 'bg-[#FFE7EE] dark:bg-rose-950/60',
        text: 'text-[#BE123C] dark:text-rose-300',
        icon: 'x',
      };
    case 'weekly_off':
      return {
        label: 'Weekly Off',
        bg: 'bg-slate-100 dark:bg-slate-800',
        text: 'text-slate-600 dark:text-slate-300',
        icon: 'neutral',
      };
    case 'holiday':
      return {
        label: 'Holiday',
        bg: 'bg-sky-50 dark:bg-sky-950/50',
        text: 'text-sky-700 dark:text-sky-300',
        icon: 'neutral',
      };
    default:
      return {
        label: 'Unmarked',
        bg: 'bg-slate-100 dark:bg-slate-800',
        text: 'text-slate-500 dark:text-slate-400',
        icon: 'neutral',
      };
  }
}

interface AttendanceDonutProps {
  present: number;
  absent: number;
  leave: number;
  late: number;
  presentPct: number;
}

const AttendanceDonut: React.FC<AttendanceDonutProps> = ({
  present,
  absent,
  leave,
  late,
  presentPct,
}) => {
  const total = present + absent + leave + late;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { key: 'present', value: present, color: '#22C55E' },
    { key: 'absent', value: absent, color: '#F43F5E' },
    { key: 'leave', value: leave, color: '#8B5CF6' },
    { key: 'late', value: late, color: '#F59E0B' },
  ];

  const nonZeroCount = segments.filter((s) => s.value > 0).length;
  let offsetAcc = 0;

  return (
    <div className="relative w-[92px] h-[92px] sm:w-[104px] sm:h-[104px] shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="currentColor"
          className="text-slate-100 dark:text-slate-800"
          strokeWidth="12"
        />
        {total > 0 &&
          segments.map((seg) => {
            if (seg.value <= 0) return null;
            const frac = seg.value / total;
            const gap = nonZeroCount > 1 ? 2.2 : 0;
            const dash = Math.max(0, frac * circumference - gap);
            const dashOffset = -offsetAcc * circumference;
            offsetAcc += frac;
            return (
              <circle
                key={seg.key}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="12"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
        <span className="font-display font-extrabold text-lg sm:text-xl text-[#0F1F3D] dark:text-white leading-none tabular-nums">
          {presentPct}%
        </span>
        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
          Present
        </span>
      </div>
    </div>
  );
};

interface AvatarProps {
  emp?: Employee;
  name: string;
  index: number;
}

const EmployeeAvatar: React.FC<AvatarProps> = ({ emp, name, index }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name || 'E').trim().charAt(0).toUpperCase();

  if (emp?.photoUrl && !imgFailed) {
    return (
      <img
        src={emp.photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
      />
    );
  }

  return (
    <div
      className={`w-10 h-10 rounded-full font-display font-extrabold text-sm flex items-center justify-center shrink-0 border border-white/80 dark:border-slate-800 shadow-2xs ${
        AVATAR_STYLES[index % AVATAR_STYLES.length]
      }`}
    >
      {initial}
    </div>
  );
};

export const ReportsView: React.FC = () => {
  const { employees, attendance, payrolls, salaryPayments, settings, notify } = useApp();

  const todayISO = getTodayISO();
  const currentMonth = getCurrentMonthYYYYMM();

  const [screen, setScreen] = useState<ReportScreen>('home');
  const [filterMode, setFilterMode] = useState<FilterRangeMode>('daily');
  const [attendanceBasis, setAttendanceBasis] = useState<AttendanceBasisMode>('calendar_month');
  const [joiningCycleOffset, setJoiningCycleOffset] = useState<string>('0');
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [customStartDate, setCustomStartDate] = useState<string>(`${currentMonth}-01`);
  const [customEndDate, setCustomEndDate] = useState<string>(todayISO);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('all');
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());
  const [refreshSpin, setRefreshSpin] = useState(false);

  const handleSelectFilterMode = (mode: FilterRangeMode) => {
    setFilterMode(mode);
    if (mode === 'joining_cycle') {
      setAttendanceBasis('joining_cycle');
    } else if (mode === 'monthly') {
      setAttendanceBasis('calendar_month');
    }
  };

  const handleSelectAttendanceBasis = (basis: AttendanceBasisMode) => {
    setAttendanceBasis(basis);
    if (filterMode === 'monthly' || filterMode === 'joining_cycle') {
      setFilterMode(basis === 'joining_cycle' ? 'joining_cycle' : 'monthly');
    }
  };

  // Sub-screen states
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentFiltersOpen, setPaymentFiltersOpen] = useState(false);
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('all');
  const [expandedPayrollId, setExpandedPayrollId] = useState<string | null>(null);

  const overviewRef = useRef<HTMLDivElement | null>(null);

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'active')
        .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode)),
    [employees]
  );

  // Dynamic Departments list
  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.department && e.department.trim()) set.add(e.department.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  // Available months list from payrolls, payments, attendance, plus current month
  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonth]);
    payrolls.forEach((p) => {
      if (p.month) set.add(p.month);
    });
    salaryPayments.forEach((sp) => {
      if (sp.paymentDate && sp.paymentDate.length >= 7) {
        set.add(sp.paymentDate.slice(0, 7));
      }
    });
    attendance.forEach((a) => {
      if (a.date && a.date.length >= 7) {
        set.add(a.date.slice(0, 7));
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payrolls, salaryPayments, attendance, currentMonth]);

  // Employees matching Department & Employee filter
  const filteredEmployees = useMemo(() => {
    return activeEmployees.filter((emp) => {
      if (selectedDepartment !== 'all' && (emp.department || '').trim() !== selectedDepartment) {
        return false;
      }
      if (selectedEmployeeId !== 'all' && emp.id !== selectedEmployeeId) {
        return false;
      }
      return true;
    });
  }, [activeEmployees, selectedDepartment, selectedEmployeeId]);

  const filteredEmpIds = useMemo(
    () => new Set(filteredEmployees.map((e) => e.id)),
    [filteredEmployees]
  );

  // Always align Joining-Date Cycle filtering to each employee's actual joiningDate
  const dojCycleSettings = useMemo(
    () => ({
      ...settings,
      payrollCycleMode: 'joining_date' as const,
    }),
    [settings]
  );

  // Per-employee Joining-Date Cycle window map (supports offsets 0..-11 and 'since_joining')
  const employeeJoiningWindowMap = useMemo(() => {
    const map = new Map<string, EmployeeJoiningWindow>();
    const offsetNum = joiningCycleOffset === 'since_joining' ? 0 : Number(joiningCycleOffset) || 0;

    employees.forEach((emp) => {
      const rawJoin = (emp.joiningDate || '').slice(0, 10);
      const joinDateISO = /^\d{4}-\d{2}-\d{2}$/.test(rawJoin) ? rawJoin : todayISO;
      const cycles = getSelectableEmployeePayrollCycles(joinDateISO, dojCycleSettings, todayISO, 12);
      const foundCurrentIdx = cycles.findIndex((c) => c.isCurrent);
      const currentIdx = foundCurrentIdx >= 0 ? foundCurrentIdx : Math.max(0, cycles.length - 1);

      if (joiningCycleOffset === 'since_joining') {
        map.set(emp.id, {
          joinDateISO,
          startDate: joinDateISO,
          endDate: todayISO,
          shortLabel: `${formatShortDate(joinDateISO)} – Today`,
          label: `${formatDateDDMMYYYY(joinDateISO)} to ${formatDateDDMMYYYY(todayISO)}`,
          isBeforeJoining: false,
          cycles,
          currentIdx,
        });
        return;
      }

      const targetIdx = Math.max(0, Math.min(cycles.length - 1, currentIdx + offsetNum));
      const chosen = cycles[targetIdx];
      if (chosen) {
        map.set(emp.id, {
          joinDateISO,
          startDate: chosen.startDate,
          endDate: chosen.endDate,
          shortLabel: chosen.shortLabel,
          label: chosen.label,
          isBeforeJoining: chosen.endDate < joinDateISO,
          cycleNumber: chosen.cycleNumber,
          cycles,
          currentIdx,
        });
      }
    });

    return map;
  }, [employees, dojCycleSettings, todayISO, joiningCycleOffset]);

  const joiningCycleCaption = useMemo(() => {
    const opt = JOINING_CYCLE_OPTIONS.find((o) => o.value === joiningCycleOffset);
    const baseLabel = opt ? opt.label : 'Joining Cycle';
    if (selectedEmployeeId !== 'all') {
      const win = employeeJoiningWindowMap.get(selectedEmployeeId);
      if (win) return `${baseLabel} (${win.shortLabel})`;
    }
    return baseLabel;
  }, [joiningCycleOffset, selectedEmployeeId, employeeJoiningWindowMap]);

  const subScreenPeriodCaption = useMemo(() => {
    if (attendanceBasis === 'joining_cycle') {
      return joiningCycleCaption;
    }
    return formatLongMonth(selectedMonth);
  }, [attendanceBasis, joiningCycleCaption, selectedMonth]);

  // Attendance records scoped by current Report Filter mode (Daily / Monthly / Joining Cycle / Custom) + dept/emp
  const scopedAttendance = useMemo(() => {
    return attendance.filter((a) => {
      if (!filteredEmpIds.has(a.employeeId)) return false;
      if (filterMode === 'daily') return a.date === selectedDate;
      if (filterMode === 'monthly') {
        return selectedMonth === 'all' || a.date.startsWith(selectedMonth);
      }
      if (filterMode === 'joining_cycle') {
        const win = employeeJoiningWindowMap.get(a.employeeId);
        return win ? a.date >= win.startDate && a.date <= win.endDate : false;
      }
      // custom
      return a.date >= customStartDate && a.date <= customEndDate;
    });
  }, [
    attendance,
    filteredEmpIds,
    filterMode,
    selectedDate,
    selectedMonth,
    employeeJoiningWindowMap,
    customStartDate,
    customEndDate,
  ]);

  // Month key for "(This Month)" days counter in Employee Report rows
  const activeMonthForDaysCount = useMemo(() => {
    if (filterMode === 'daily') return selectedDate.slice(0, 7);
    if (filterMode === 'monthly') return selectedMonth === 'all' ? currentMonth : selectedMonth;
    return customEndDate.slice(0, 7) || currentMonth;
  }, [filterMode, selectedDate, selectedMonth, customEndDate, currentMonth]);

  // Map of employeeId -> AttendanceRecord on selectedDate (for daily view)
  const dailyRecByEmp = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    attendance.forEach((a) => {
      if (a.date === selectedDate) map.set(a.employeeId, a);
    });
    return map;
  }, [attendance, selectedDate]);

  // Map of employeeId -> worked days in active period (calendar month, joining cycle, or custom range)
  const workedDaysByEmp = useMemo(() => {
    const map = new Map<string, number>();
    attendance.forEach((a) => {
      let inScope = false;
      if (filterMode === 'joining_cycle') {
        const win = employeeJoiningWindowMap.get(a.employeeId);
        inScope = win ? a.date >= win.startDate && a.date <= win.endDate : false;
      } else if (filterMode === 'custom') {
        inScope = a.date >= customStartDate && a.date <= customEndDate;
      } else {
        inScope = a.date.startsWith(activeMonthForDaysCount);
      }
      if (!inScope) return;
      if (a.status === 'present') {
        map.set(a.employeeId, (map.get(a.employeeId) || 0) + 1);
      } else if (a.status === 'half_day') {
        map.set(a.employeeId, (map.get(a.employeeId) || 0) + 0.5);
      }
    });
    return map;
  }, [
    attendance,
    filterMode,
    employeeJoiningWindowMap,
    customStartDate,
    customEndDate,
    activeMonthForDaysCount,
  ]);

  // Attendance Overview Stats (for Donut + 4 Pastel KPI Tiles)
  const attendanceOverview = useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    let late = 0;

    if (filterMode === 'daily') {
      filteredEmployees.forEach((emp) => {
        const rec = dailyRecByEmp.get(emp.id);
        if (!rec) return;
        if (rec.status === 'present' || rec.status === 'half_day') {
          present += 1;
          if (rec.isLate) late += 1;
        } else if (rec.status === 'absent') {
          absent += 1;
        } else if (
          rec.status === 'paid_leave' ||
          rec.status === 'medical_leave' ||
          rec.status === 'unpaid_leave'
        ) {
          leave += 1;
        }
      });
    } else {
      scopedAttendance.forEach((rec) => {
        if (rec.status === 'present' || rec.status === 'half_day') {
          present += 1;
          if (rec.isLate) late += 1;
        } else if (rec.status === 'absent') {
          absent += 1;
        } else if (
          rec.status === 'paid_leave' ||
          rec.status === 'medical_leave' ||
          rec.status === 'unpaid_leave'
        ) {
          leave += 1;
        }
      });
    }

    const totalBase = Math.max(
      present + absent + leave,
      filterMode === 'daily' ? filteredEmployees.length : 0
    );
    const segmentTotal = present + absent + leave + late;
    const pct = (val: number) => (segmentTotal > 0 ? Math.round((val / segmentTotal) * 100) : 0);
    const presentRate =
      totalBase > 0 ? Math.round((present / totalBase) * 100) : 0;

    return {
      present,
      absent,
      leave,
      late,
      presentPct: presentRate,
      presentSegPct: pct(present),
      absentSegPct: pct(absent),
      leaveSegPct: pct(leave),
      lateSegPct: pct(late),
    };
  }, [filterMode, filteredEmployees, dailyRecByEmp, scopedAttendance]);

  // Monthly / Joining-Cycle / Custom Attendance Summary per Employee
  const attendanceSummaryRows = useMemo(() => {
    const useJoiningCycle =
      screen === 'home' ? filterMode === 'joining_cycle' : attendanceBasis === 'joining_cycle';
    const useCustom = screen === 'home' && filterMode === 'custom';

    return filteredEmployees.map((emp) => {
      const cycleWindow = employeeJoiningWindowMap.get(emp.id);
      const recs = attendance.filter((a) => {
        if (a.employeeId !== emp.id) return false;
        if (useCustom) {
          return a.date >= customStartDate && a.date <= customEndDate;
        }
        if (useJoiningCycle) {
          return cycleWindow
            ? a.date >= cycleWindow.startDate && a.date <= cycleWindow.endDate
            : false;
        }
        return selectedMonth === 'all' || a.date.startsWith(selectedMonth);
      });
      const present = recs.filter((r) => r.status === 'present').length;
      const halfDay = recs.filter((r) => r.status === 'half_day').length;
      const absent = recs.filter((r) => r.status === 'absent').length;
      const leaves = recs.filter(
        (r) =>
          r.status === 'paid_leave' ||
          r.status === 'medical_leave' ||
          r.status === 'unpaid_leave'
      ).length;
      const lateCount = recs.filter((r) => r.isLate).length;
      const lateMinutes = recs.reduce((s, r) => s + (r.lateMinutes || 0), 0);
      const overtime = Math.round(recs.reduce((s, r) => s + (r.overtimeHours || 0), 0) * 10) / 10;
      const inMinsList = recs
        .map((r) => parseHHMMToMinutes(r.checkInTime))
        .filter((v): v is number => v !== null);
      const outMinsList = recs
        .map((r) => parseHHMMToMinutes(r.checkOutTime))
        .filter((v): v is number => v !== null);
      const avgCheckIn =
        inMinsList.length > 0
          ? formatMinutesToTime12(inMinsList.reduce((a, b) => a + b, 0) / inMinsList.length)
          : '—';
      const avgCheckOut =
        outMinsList.length > 0
          ? formatMinutesToTime12(outMinsList.reduce((a, b) => a + b, 0) / outMinsList.length)
          : '—';
      return {
        emp,
        cycleWindow,
        present,
        halfDay,
        absent,
        leaves,
        lateCount,
        lateMinutes,
        overtime,
        avgCheckIn,
        avgCheckOut,
        recs,
      };
    });
  }, [
    filteredEmployees,
    attendance,
    filterMode,
    attendanceBasis,
    screen,
    employeeJoiningWindowMap,
    customStartDate,
    customEndDate,
    selectedMonth,
  ]);

  // Late Arrival records for Late Arrivals sub-screen (supports Calendar Month & Joining Cycle)
  const lateRecords = useMemo(() => {
    return attendance
      .filter((a) => {
        if (!filteredEmpIds.has(a.employeeId)) return false;
        if (!a.isLate && !(a.lateMinutes && a.lateMinutes > 0)) return false;
        if (attendanceBasis === 'joining_cycle') {
          const win = employeeJoiningWindowMap.get(a.employeeId);
          return win ? a.date >= win.startDate && a.date <= win.endDate : false;
        }
        if (selectedMonth !== 'all' && !a.date.startsWith(selectedMonth)) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, filteredEmpIds, attendanceBasis, employeeJoiningWindowMap, selectedMonth]);

  // Overtime records for Overtime Report sub-screen (supports Calendar Month & Joining Cycle)
  const overtimeRecords = useMemo(() => {
    return attendance
      .filter((a) => {
        if (!filteredEmpIds.has(a.employeeId)) return false;
        if (!a.overtimeHours || a.overtimeHours <= 0) return false;
        if (attendanceBasis === 'joining_cycle') {
          const win = employeeJoiningWindowMap.get(a.employeeId);
          return win ? a.date >= win.startDate && a.date <= win.endDate : false;
        }
        if (selectedMonth !== 'all' && !a.date.startsWith(selectedMonth)) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, filteredEmpIds, attendanceBasis, employeeJoiningWindowMap, selectedMonth]);

  // Payroll helpers (for Salary Register, Salary Payments, Employee Salary History)
  const paidByPayrollId = useMemo(() => {
    const map = new Map<string, number>();
    salaryPayments.forEach((sp) => {
      if (sp.status === 'completed' && sp.payrollId) {
        map.set(sp.payrollId, (map.get(sp.payrollId) || 0) + (sp.amountPaid || 0));
      }
    });
    return map;
  }, [salaryPayments]);

  const getPayrollPaidAmount = (p: PayrollRecord): number => {
    const logged = paidByPayrollId.get(p.id);
    if (logged !== undefined) return Math.round(logged * 100) / 100;
    if (p.status === 'paid') return Math.round(p.netSalary * 100) / 100;
    return 0;
  };

  const monthPayrolls = useMemo(() => {
    return payrolls
      .filter((p) => {
        if (selectedMonth !== 'all' && p.month !== selectedMonth) return false;
        if (selectedEmployeeId !== 'all' && p.employeeId !== selectedEmployeeId) return false;
        return true;
      })
      .sort((a, b) => (b.payrollEndDate || b.month).localeCompare(a.payrollEndDate || a.month));
  }, [payrolls, selectedMonth, selectedEmployeeId]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return salaryPayments
      .filter((sp) => {
        const emp = empMap.get(sp.employeeId);
        if (selectedMonth !== 'all' && sp.paymentDate && !sp.paymentDate.startsWith(selectedMonth)) {
          return false;
        }
        if (
          selectedDepartment !== 'all' &&
          (emp?.department || '').trim() !== selectedDepartment
        ) {
          return false;
        }
        if (selectedEmployeeId !== 'all' && sp.employeeId !== selectedEmployeeId) {
          return false;
        }
        if (paymentMethodFilter !== 'all' && sp.paymentMethod !== paymentMethodFilter) {
          return false;
        }
        if (paymentStatusFilter !== 'all' && sp.status !== paymentStatusFilter) {
          return false;
        }
        if (q) {
          const hay = `${sp.employeeName} ${emp?.fullName || ''} ${emp?.employeeCode || ''} ${emp?.department || ''} ${sp.transactionRef || ''} ${getPaymentMethodLabel(sp.paymentMethod)}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.clientUpdatedAt - a.clientUpdatedAt);
  }, [
    salaryPayments,
    selectedMonth,
    selectedDepartment,
    selectedEmployeeId,
    paymentMethodFilter,
    paymentStatusFilter,
    paymentSearch,
    empMap,
  ]);

  const paymentSummary = useMemo(() => {
    let totalPaid = 0;
    let completed = 0;
    let pending = 0;
    filteredPayments.forEach((sp) => {
      totalPaid += sp.amountPaid || 0;
      if (sp.status === 'completed') completed += 1;
      else pending += 1;
    });
    return {
      totalPaid: Math.round(totalPaid * 100) / 100,
      count: filteredPayments.length,
      completed,
      pending,
      overallStatus:
        filteredPayments.length === 0
          ? 'No Records'
          : pending === 0
          ? 'Completed'
          : `${pending} Pending`,
    };
  }, [filteredPayments]);

  const historySummary = useMemo(() => {
    const uniqueEmpIds = new Set<string>();
    let totalNet = 0;
    let totalPaid = 0;
    monthPayrolls.forEach((p) => {
      uniqueEmpIds.add(p.employeeId);
      totalNet += p.netSalary;
      totalPaid += Math.min(getPayrollPaidAmount(p), p.netSalary);
    });
    totalNet = Math.round(totalNet * 100) / 100;
    totalPaid = Math.round(totalPaid * 100) / 100;
    const totalPending = Math.max(0, Math.round((totalNet - totalPaid) * 100) / 100);
    return {
      employeesCount: uniqueEmpIds.size,
      totalNet,
      totalPaid,
      totalPending,
    };
  }, [monthPayrolls, paidByPayrollId]);

  const activePeriodCaption = useMemo(() => {
    if (filterMode === 'daily') return formatDisplayDateWithDay(selectedDate);
    if (filterMode === 'monthly') return formatLongMonth(selectedMonth);
    if (filterMode === 'joining_cycle') return joiningCycleCaption;
    return `${formatDateDDMMYYYY(customStartDate)} to ${formatDateDDMMYYYY(customEndDate)}`;
  }, [filterMode, selectedDate, selectedMonth, joiningCycleCaption, customStartDate, customEndDate]);

  // Build export dataset dynamically based on active screen & filter mode
  const buildCurrentDataset = (): {
    title: string;
    subtitle: string;
    fileBase: string;
    headers: string[];
    rows: (string | number)[][];
    shareSummary: string;
  } => {
    const periodLabel = formatLongMonth(selectedMonth);
    const attendancePeriodLabel = subScreenPeriodCaption;
    const attendanceFileSuffix =
      attendanceBasis === 'joining_cycle'
        ? `DOJ_Cycle_${joiningCycleOffset}`
        : selectedMonth;

    if (screen === 'home') {
      if (filterMode === 'daily') {
        const dailyLines = filteredEmployees.map((emp) => {
          const rec = dailyRecByEmp.get(emp.id);
          const st = getStatusDisplay(rec?.status).label;
          return `${emp.fullName} (${emp.employeeCode}): ${st} | In: ${formatTime12(rec?.checkInTime)} | Out: ${formatTime12(rec?.checkOutTime)}`;
        });
        return {
          title: 'Daily Attendance Report',
          subtitle: `Date: ${formatDisplayDateWithDay(selectedDate)} · ${filteredEmployees.length} Employee(s)`,
          fileBase: `Daily_Attendance_${selectedDate}`,
          headers: ['Code', 'Employee', 'Department', 'In Time', 'Out Time', 'Work Hrs', 'Status', 'Late (Min)', 'Month Days'],
          rows: filteredEmployees.map((emp) => {
            const rec = dailyRecByEmp.get(emp.id);
            const st = getStatusDisplay(rec?.status).label;
            const days = workedDaysByEmp.get(emp.id) || 0;
            return [
              emp.employeeCode,
              emp.fullName,
              emp.department || '—',
              formatTime12(rec?.checkInTime),
              formatTime12(rec?.checkOutTime),
              rec ? formatWorkedHours(rec) : '—',
              st,
              rec?.lateMinutes || 0,
              days,
            ];
          }),
          shareSummary: [
            `${settings.businessName} — Daily Attendance (${formatDisplayDateWithDay(selectedDate)})`,
            `Present: ${attendanceOverview.present} (${attendanceOverview.presentPct}%) | Absent: ${attendanceOverview.absent} | Leave: ${attendanceOverview.leave} | Late: ${attendanceOverview.late}`,
            '--- Staff In / Out Timings ---',
            ...dailyLines,
          ].join('\n'),
        };
      }

      if (filterMode === 'joining_cycle') {
        return {
          title: 'Joining-Cycle Attendance Report',
          subtitle: `Filter: ${joiningCycleCaption} · ${filteredEmployees.length} Employee(s)`,
          fileBase: `Attendance_DOJ_Cycle_${joiningCycleOffset}`,
          headers: ['Code', 'Employee', 'Department', 'Joining Date', 'Cycle Period', 'Avg In', 'Avg Out', 'Present', 'Half Day', 'Absent', 'Leaves', 'Late Days', 'OT Hrs'],
          rows: attendanceSummaryRows.map((r) => [
            r.emp.employeeCode,
            r.emp.fullName,
            r.emp.department || '—',
            r.cycleWindow ? formatDateDDMMYYYY(r.cycleWindow.joinDateISO) : '—',
            r.cycleWindow?.shortLabel || '—',
            r.avgCheckIn,
            r.avgCheckOut,
            r.present,
            r.halfDay,
            r.absent,
            r.leaves,
            r.lateCount,
            r.overtime,
          ]),
          shareSummary: `${settings.businessName} — Joining-Cycle Attendance (${joiningCycleCaption})\nPresent: ${attendanceOverview.present} · Absent: ${attendanceOverview.absent} · Leave: ${attendanceOverview.leave} · Late: ${attendanceOverview.late}`,
        };
      }

      return {
        title: filterMode === 'custom' ? 'Custom Attendance Report' : 'Monthly Attendance Report',
        subtitle: `Period: ${activePeriodCaption} · ${filteredEmployees.length} Employee(s)`,
        fileBase: `Attendance_Report_${filterMode === 'custom' ? `${customStartDate}_${customEndDate}` : selectedMonth}`,
        headers: ['Code', 'Employee', 'Department', 'Avg In', 'Avg Out', 'Present', 'Half Day', 'Absent', 'Leaves', 'Late Days', 'OT Hrs'],
        rows: attendanceSummaryRows.map((r) => [
          r.emp.employeeCode,
          r.emp.fullName,
          r.emp.department || '—',
          r.avgCheckIn,
          r.avgCheckOut,
          r.present,
          r.halfDay,
          r.absent,
          r.leaves,
          r.lateCount,
          r.overtime,
        ]),
        shareSummary: `${settings.businessName} — Attendance Report (${activePeriodCaption})\nPresent: ${attendanceOverview.present} · Absent: ${attendanceOverview.absent} · Leave: ${attendanceOverview.leave} · Late: ${attendanceOverview.late}`,
      };
    }

    if (screen === 'late_arrivals') {
      return {
        title: 'Late Arrivals Report',
        subtitle: `${attendanceBasis === 'joining_cycle' ? 'Joining Cycle' : 'Period'}: ${attendancePeriodLabel} · ${lateRecords.length} Late Entry(s)`,
        fileBase: `Late_Arrivals_${attendanceFileSuffix}`,
        headers:
          attendanceBasis === 'joining_cycle'
            ? ['Date', 'Code', 'Employee', 'Department', 'Cycle Period', 'In Time', 'Out Time', 'Late (Mins)', 'Method']
            : ['Date', 'Code', 'Employee', 'Department', 'In Time', 'Out Time', 'Late (Mins)', 'Method'],
        rows: lateRecords.map((r) => {
          const emp = empMap.get(r.employeeId);
          const win = employeeJoiningWindowMap.get(r.employeeId);
          return attendanceBasis === 'joining_cycle'
            ? [
                formatDateDDMMYYYY(r.date),
                emp?.employeeCode || r.employeeId,
                emp?.fullName || 'Employee',
                emp?.department || '—',
                win?.shortLabel || '—',
                formatTime12(r.checkInTime),
                formatTime12(r.checkOutTime),
                r.lateMinutes || 0,
                r.method.toUpperCase(),
              ]
            : [
                formatDateDDMMYYYY(r.date),
                emp?.employeeCode || r.employeeId,
                emp?.fullName || 'Employee',
                emp?.department || '—',
                formatTime12(r.checkInTime),
                formatTime12(r.checkOutTime),
                r.lateMinutes || 0,
                r.method.toUpperCase(),
              ];
        }),
        shareSummary: `${settings.businessName} — Late Arrivals (${attendancePeriodLabel})\nTotal Late Check-ins: ${lateRecords.length}`,
      };
    }

    if (screen === 'overtime_report') {
      const totalOt = Math.round(overtimeRecords.reduce((s, r) => s + (r.overtimeHours || 0), 0) * 10) / 10;
      return {
        title: 'Overtime Report',
        subtitle: `${attendanceBasis === 'joining_cycle' ? 'Joining Cycle' : 'Period'}: ${attendancePeriodLabel} · ${totalOt} Total OT Hrs`,
        fileBase: `Overtime_Report_${attendanceFileSuffix}`,
        headers:
          attendanceBasis === 'joining_cycle'
            ? ['Date', 'Code', 'Employee', 'Department', 'Cycle Period', 'In Time', 'Out Time', 'OT Hrs', 'Est. OT Pay']
            : ['Date', 'Code', 'Employee', 'Department', 'In Time', 'Out Time', 'OT Hrs', 'Est. OT Pay'],
        rows: overtimeRecords.map((r) => {
          const emp = empMap.get(r.employeeId);
          const win = employeeJoiningWindowMap.get(r.employeeId);
          const otPay = Math.round((r.overtimeHours || 0) * (emp?.overtimeRatePerHour || 0));
          return attendanceBasis === 'joining_cycle'
            ? [
                formatDateDDMMYYYY(r.date),
                emp?.employeeCode || r.employeeId,
                emp?.fullName || 'Employee',
                emp?.department || '—',
                win?.shortLabel || '—',
                formatTime12(r.checkInTime),
                formatTime12(r.checkOutTime),
                r.overtimeHours || 0,
                formatINRPlain(otPay),
              ]
            : [
                formatDateDDMMYYYY(r.date),
                emp?.employeeCode || r.employeeId,
                emp?.fullName || 'Employee',
                emp?.department || '—',
                formatTime12(r.checkInTime),
                formatTime12(r.checkOutTime),
                r.overtimeHours || 0,
                formatINRPlain(otPay),
              ];
        }),
        shareSummary: `${settings.businessName} — Overtime Report (${attendancePeriodLabel})\nTotal Overtime: ${totalOt} hrs across ${overtimeRecords.length} record(s)`,
      };
    }

    if (screen === 'employee_attendance') {
      const focusEmpId =
        selectedEmployeeId !== 'all' ? selectedEmployeeId : activeEmployees[0]?.id || '';
      const focusEmp = empMap.get(focusEmpId);
      const focusWin = employeeJoiningWindowMap.get(focusEmpId);
      const empRecs = attendance
        .filter((a) => {
          if (a.employeeId !== focusEmpId) return false;
          if (attendanceBasis === 'joining_cycle') {
            return focusWin ? a.date >= focusWin.startDate && a.date <= focusWin.endDate : false;
          }
          return selectedMonth === 'all' || a.date.startsWith(selectedMonth);
        })
        .sort((a, b) => b.date.localeCompare(a.date));
      const periodDesc =
        attendanceBasis === 'joining_cycle'
          ? focusWin?.label || joiningCycleCaption
          : periodLabel;

      const pCount = empRecs.filter((r) => r.status === 'present').length;
      const hCount = empRecs.filter((r) => r.status === 'half_day').length;
      const aCount = empRecs.filter((r) => r.status === 'absent').length;
      const lCount = empRecs.filter(
        (r) =>
          r.status === 'paid_leave' ||
          r.status === 'medical_leave' ||
          r.status === 'unpaid_leave'
      ).length;
      const dailyShareLines = empRecs.map((rec) => {
        const st = getStatusDisplay(rec.status).label;
        const inStr = formatTime12(rec.checkInTime);
        const outStr = formatTime12(rec.checkOutTime);
        const hrs = formatWorkedHours(rec);
        return `${formatDateDDMMYYYY(rec.date)} (${getWeekdayShort(rec.date)}): ${st} | In: ${inStr} | Out: ${outStr}${hrs !== '—' ? ` (${hrs})` : ''}`;
      });

      return {
        title: `Employee Attendance — ${focusEmp?.fullName || 'Staff'}`,
        subtitle: `Code: ${focusEmp?.employeeCode || '—'}${focusWin ? ` · DOJ: ${formatDateDDMMYYYY(focusWin.joinDateISO)}` : ''} · Period: ${periodDesc}`,
        fileBase: `Employee_Attendance_${focusEmp?.employeeCode || 'Staff'}_${attendanceFileSuffix}`,
        headers: ['Date', 'Day', 'In Time', 'Out Time', 'Work Hrs', 'Late (Mins)', 'OT Hrs', 'Status', 'Method'],
        rows: empRecs.map((rec) => [
          formatDateDDMMYYYY(rec.date),
          getWeekdayShort(rec.date),
          formatTime12(rec.checkInTime),
          formatTime12(rec.checkOutTime),
          formatWorkedHours(rec),
          rec.lateMinutes || 0,
          rec.overtimeHours || 0,
          getStatusDisplay(rec.status).label,
          rec.method.toUpperCase(),
        ]),
        shareSummary: [
          `${settings.businessName} — ${focusEmp?.fullName || 'Employee'} (${focusEmp?.employeeCode || '—'})`,
          `Period: ${periodDesc}`,
          `Present: ${pCount} | Half Day: ${hCount} | Absent: ${aCount} | Leave: ${lCount}`,
          '--- Daily In / Out Log ---',
          ...dailyShareLines,
        ].join('\n'),
      };
    }

    if (screen === 'monthly_attendance') {
      if (attendanceBasis === 'joining_cycle') {
        return {
          title: 'Joining-Cycle Attendance Summary',
          subtitle: `Filter: ${joiningCycleCaption} · ${attendanceSummaryRows.length} Staff`,
          fileBase: `Attendance_Summary_${attendanceFileSuffix}`,
          headers: ['Code', 'Employee', 'Department', 'Joining Date', 'Cycle Period', 'Avg In', 'Avg Out', 'Present', 'Half Day', 'Absent', 'Leaves', 'Late Days', 'OT Hrs'],
          rows: attendanceSummaryRows.map((r) => [
            r.emp.employeeCode,
            r.emp.fullName,
            r.emp.department || '—',
            r.cycleWindow ? formatDateDDMMYYYY(r.cycleWindow.joinDateISO) : '—',
            r.cycleWindow?.shortLabel || '—',
            r.avgCheckIn,
            r.avgCheckOut,
            r.present,
            r.halfDay,
            r.absent,
            r.leaves,
            r.lateCount,
            r.overtime,
          ]),
          shareSummary: `${settings.businessName} — Joining-Cycle Attendance (${joiningCycleCaption})\nStaff Tracked: ${attendanceSummaryRows.length}`,
        };
      }

      return {
        title: 'Monthly Attendance Summary',
        subtitle: `Period: ${periodLabel}`,
        fileBase: `Attendance_Summary_${selectedMonth}`,
        headers: ['Code', 'Employee', 'Department', 'Avg In', 'Avg Out', 'Present', 'Half Day', 'Absent', 'Leaves', 'Late Days', 'OT Hrs'],
        rows: attendanceSummaryRows.map((r) => [
          r.emp.employeeCode,
          r.emp.fullName,
          r.emp.department || '—',
          r.avgCheckIn,
          r.avgCheckOut,
          r.present,
          r.halfDay,
          r.absent,
          r.leaves,
          r.lateCount,
          r.overtime,
        ]),
        shareSummary: `${settings.businessName} — Attendance Summary (${periodLabel})\nStaff Tracked: ${attendanceSummaryRows.length}`,
      };
    }

    if (screen === 'salary_payments') {
      const deptSuffix = selectedDepartment !== 'all' ? ` · Dept: ${selectedDepartment}` : '';
      return {
        title: 'Salary Payments Report',
        subtitle: `Period: ${periodLabel}${deptSuffix} · ${paymentSummary.count} Transaction(s)`,
        fileBase: `Salary_Payments_${selectedMonth}`,
        headers: ['#', 'Employee', 'Code', 'Department', 'Date', 'Amount Paid', 'Method', 'Transaction Ref', 'Status'],
        rows: filteredPayments.map((sp, i) => {
          const emp = empMap.get(sp.employeeId);
          return [
            i + 1,
            emp?.fullName || sp.employeeName,
            emp?.employeeCode || '—',
            emp?.department || '—',
            formatDateDDMMYYYY(sp.paymentDate),
            formatINRPlain(sp.amountPaid),
            getPaymentMethodLabel(sp.paymentMethod),
            sp.transactionRef || '—',
            sp.status === 'completed' ? 'Completed' : sp.status,
          ];
        }),
        shareSummary: `${settings.businessName} — Salary Payments (${periodLabel}${deptSuffix})\nTotal Paid: ${formatINR(paymentSummary.totalPaid)}\nTransactions: ${paymentSummary.count} (${paymentSummary.completed} Completed, ${paymentSummary.pending} Pending)`,
      };
    }

    if (screen === 'pf_esi_register') {
      const statutoryRows = monthPayrolls.filter((p) => {
        const emp = empMap.get(p.employeeId);
        return (
          (p.pfEmployeeDeduction || 0) > 0 ||
          (p.pfEmployerContribution || 0) > 0 ||
          (p.esiEmployeeDeduction || 0) > 0 ||
          (p.esiEmployerContribution || 0) > 0 ||
          Boolean(emp?.pfEnabled || emp?.esiEnabled)
        );
      });
      const totalEmpPf = Math.round(statutoryRows.reduce((s, p) => s + (p.pfEmployeeDeduction || 0), 0) * 100) / 100;
      const totalErPf = Math.round(statutoryRows.reduce((s, p) => s + (p.pfEmployerContribution || 0), 0) * 100) / 100;
      const totalEmpEsi = Math.round(statutoryRows.reduce((s, p) => s + (p.esiEmployeeDeduction || 0), 0) * 100) / 100;
      const totalErEsi = Math.round(statutoryRows.reduce((s, p) => s + (p.esiEmployerContribution || 0), 0) * 100) / 100;
      const pfChallan = Math.round((totalEmpPf + totalErPf) * 100) / 100;
      const esiChallan = Math.round((totalEmpEsi + totalErEsi) * 100) / 100;

      return {
        title: 'PF & ESI Statutory Register',
        subtitle: `Period: ${periodLabel} · ${statutoryRows.length} Employee(s) · Total EPF ${formatINRPlain(pfChallan)} · Total ESIC ${formatINRPlain(esiChallan)}`,
        fileBase: `PF_ESI_Register_${selectedMonth}`,
        headers: [
          'Code',
          'Employee',
          'UAN No.',
          'ESIC IP No.',
          'Earned Basic',
          'Gross Pay',
          'Emp PF',
          'Er PF',
          'Total PF',
          'Emp ESI',
          'Er ESI',
          'Total ESI',
        ],
        rows: statutoryRows.map((p) => {
          const emp = empMap.get(p.employeeId);
          const empPf = p.pfEmployeeDeduction || 0;
          const erPf = p.pfEmployerContribution || 0;
          const empEsi = p.esiEmployeeDeduction || 0;
          const erEsi = p.esiEmployerContribution || 0;
          return [
            emp?.employeeCode || p.employeeId,
            p.employeeName,
            emp?.uanNumber || '—',
            emp?.esicNumber || '—',
            formatINRPlain(p.monthlyBasicSalary),
            formatINRPlain(p.grossEarnings),
            formatINRPlain(empPf),
            formatINRPlain(erPf),
            formatINRPlain(empPf + erPf),
            formatINRPlain(empEsi),
            formatINRPlain(erEsi),
            formatINRPlain(empEsi + erEsi),
          ];
        }),
        shareSummary: `${settings.businessName} — PF & ESI Register (${periodLabel})\nEPF Challan: ${formatINR(pfChallan)} (Emp ${formatINR(totalEmpPf)} + Er ${formatINR(totalErPf)})\nESIC Challan: ${formatINR(esiChallan)} (Emp ${formatINR(totalEmpEsi)} + Er ${formatINR(totalErEsi)})`,
      };
    }

    // Salary Register / Employee Salary History
    return {
      title: screen === 'salary_register' ? 'Monthly Salary Register' : 'Employee Salary History',
      subtitle: `Period: ${periodLabel} · ${monthPayrolls.length} Payroll Cycle(s)`,
      fileBase: `Payroll_Report_${selectedMonth}`,
      headers: ['Code', 'Employee', 'Cycle', 'Period', 'Net Salary', 'Paid', 'Pending', 'Status'],
      rows: monthPayrolls.map((p) => {
        const emp = empMap.get(p.employeeId);
        const paid = getPayrollPaidAmount(p);
        const pending = Math.max(0, Math.round((p.netSalary - paid) * 100) / 100);
        return [
          emp?.employeeCode || p.employeeId,
          p.employeeName,
          `Cycle #${p.cycleNumber || 1}`,
          getPayrollPeriodLabel(p),
          formatINRPlain(p.netSalary),
          formatINRPlain(paid),
          formatINRPlain(pending),
          getPayrollStatusLabel(p.status),
        ];
      }),
      shareSummary: `${settings.businessName} — Payroll Report (${periodLabel})\nTotal Net: ${formatINR(historySummary.totalNet)}\nTotal Paid: ${formatINR(historySummary.totalPaid)}\nPending: ${formatINR(historySummary.totalPending)}`,
    };
  };

  const handleExportPDF = () => {
    const ds = buildCurrentDataset();
    exportReportToPDF({
      title: ds.title,
      subtitle: ds.subtitle,
      businessName: settings.businessName,
      headers: ds.headers,
      rows: ds.rows,
      fileName: ds.fileBase,
    });
    notify(`${ds.title} exported as PDF.`, 'success');
  };

  const handleExportExcel = () => {
    const ds = buildCurrentDataset();
    exportReportToExcel({
      sheetName: ds.title.slice(0, 30),
      headers: ds.headers,
      rows: ds.rows,
      fileName: ds.fileBase,
    });
    notify(`${ds.title} exported as Excel (.xlsx).`, 'success');
  };

  const handleExportCSV = () => {
    const ds = buildCurrentDataset();
    exportReportToCSV({
      headers: ds.headers,
      rows: ds.rows,
      fileName: ds.fileBase,
    });
    notify(`${ds.title} exported as CSV.`, 'success');
  };

  const handleShare = async () => {
    const ds = buildCurrentDataset();
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `${settings.businessName} — ${ds.title}`,
          text: ds.shareSummary,
        });
        return;
      }
      await navigator.clipboard.writeText(ds.shareSummary);
      notify('Report summary copied to clipboard for sharing.', 'info');
    } catch {
      try {
        await navigator.clipboard.writeText(ds.shareSummary);
        notify('Report summary copied to clipboard.', 'info');
      } catch {
        notify('Share cancelled.', 'info');
      }
    }
  };

  const handleRefreshOverview = () => {
    setRefreshSpin(true);
    setLastUpdated(new Date());
    setTimeout(() => setRefreshSpin(false), 450);
    notify('Attendance overview refreshed.', 'info');
  };

  const renderBottomExportBar = () => (
    <div className="grid grid-cols-3 gap-2 pt-1">
      <button
        type="button"
        onClick={handleExportPDF}
        className="min-h-[44px] px-2.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_5px_12px_rgba(0,98,230,0.24)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap"
      >
        <FileText className="w-3.5 h-3.5 shrink-0" />
        <span>Export PDF</span>
      </button>
      <button
        type="button"
        onClick={handleExportExcel}
        className="min-h-[44px] px-2.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_5px_12px_rgba(22,163,74,0.24)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap"
      >
        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
        <span>Export Excel</span>
      </button>
      <button
        type="button"
        onClick={() => void handleShare()}
        className="min-h-[44px] px-2.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs hover:bg-blue-50/50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
      >
        <Share2 className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
        <span>Share</span>
      </button>
    </div>
  );

  // =========================================================================
  // MAIN SCREEN: REPORTS & ANALYTICS HUB
  // =========================================================================
  if (screen === 'home') {
    const reportCards: {
      id: string;
      title: string;
      subtitle: string;
      icon: React.FC<{ className?: string }>;
      cardBg: string;
      iconBg: string;
      onClick: () => void;
    }[] = [
      {
        id: 'daily_attendance',
        title: 'Daily Attendance',
        subtitle: 'Day-wise attendance report',
        icon: Calendar,
        cardBg:
          'bg-gradient-to-r from-[#ECF4FF] to-[#F7FAFF] dark:from-blue-950/50 dark:to-slate-900 border-[#D5E6FF] dark:border-blue-900/60',
        iconBg: 'bg-[#DCEBFF] dark:bg-blue-900/60 text-[#1A73E8] dark:text-blue-300',
        onClick: () => {
          setFilterMode('daily');
          overviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
      },
      {
        id: 'monthly_attendance',
        title: 'Monthly / Cycle Attendance',
        subtitle: 'Calendar month & DOJ cycle summary',
        icon: CalendarCheck2,
        cardBg:
          'bg-gradient-to-r from-[#E6FAEE] to-[#F4FDF7] dark:from-emerald-950/50 dark:to-slate-900 border-[#C6F2D6] dark:border-emerald-900/60',
        iconBg: 'bg-[#CFF5DD] dark:bg-emerald-900/60 text-[#15803D] dark:text-emerald-300',
        onClick: () => setScreen('monthly_attendance'),
      },
      {
        id: 'employee_attendance',
        title: 'Employee-wise Attendance',
        subtitle: 'Individual attendance report',
        icon: Users,
        cardBg:
          'bg-gradient-to-r from-[#EEF1FF] to-[#F8F9FF] dark:from-indigo-950/50 dark:to-slate-900 border-[#D8E0FF] dark:border-indigo-900/60',
        iconBg: 'bg-[#DCE3FF] dark:bg-indigo-900/60 text-[#2563EB] dark:text-indigo-300',
        onClick: () => setScreen('employee_attendance'),
      },
      {
        id: 'late_arrivals',
        title: 'Late Arrivals',
        subtitle: 'Late check-in & delay report',
        icon: Clock,
        cardBg:
          'bg-gradient-to-r from-[#FFF7E2] to-[#FFFDF5] dark:from-amber-950/45 dark:to-slate-900 border-[#FDE4B0] dark:border-amber-900/60',
        iconBg: 'bg-[#FEEBC1] dark:bg-amber-900/60 text-[#D97706] dark:text-amber-300',
        onClick: () => setScreen('late_arrivals'),
      },
      {
        id: 'overtime_report',
        title: 'Overtime Report',
        subtitle: 'Employee overtime & extra hours',
        icon: Timer,
        cardBg:
          'bg-gradient-to-r from-[#FFF0F4] to-[#FFF8FA] dark:from-rose-950/45 dark:to-slate-900 border-[#FFD3E0] dark:border-rose-900/60',
        iconBg: 'bg-[#FFDCE6] dark:bg-rose-900/60 text-[#E11D48] dark:text-rose-300',
        onClick: () => setScreen('overtime_report'),
      },
      {
        id: 'salary_register',
        title: 'Monthly Salary Register',
        subtitle: 'Month-wise salary details',
        icon: Coins,
        cardBg:
          'bg-gradient-to-r from-[#EAF4FF] to-[#F6FAFF] dark:from-sky-950/45 dark:to-slate-900 border-[#CFE4FF] dark:border-sky-900/60',
        iconBg: 'bg-[#D7EAFF] dark:bg-sky-900/60 text-[#0284C7] dark:text-sky-300',
        onClick: () => setScreen('salary_register'),
      },
      {
        id: 'salary_payments',
        title: 'Salary Payments',
        subtitle: 'Paid, pending & payment history',
        icon: Wallet,
        cardBg:
          'bg-gradient-to-r from-[#E6FAEE] to-[#F5FDF8] dark:from-emerald-950/45 dark:to-slate-900 border-[#C6F2D6] dark:border-emerald-900/60',
        iconBg: 'bg-[#CEF5DC] dark:bg-emerald-900/60 text-[#16A34A] dark:text-emerald-300',
        onClick: () => setScreen('salary_payments'),
      },
      {
        id: 'employee_salary_history',
        title: 'Employee Salary History',
        subtitle: 'Complete salary & payslip record',
        icon: FileText,
        cardBg:
          'bg-gradient-to-r from-[#F3ECFF] to-[#FAF7FF] dark:from-purple-950/45 dark:to-slate-900 border-[#E0CEFF] dark:border-purple-900/60',
        iconBg: 'bg-[#E6D6FF] dark:bg-purple-900/60 text-[#7C3AED] dark:text-purple-300',
        onClick: () => setScreen('employee_salary_history'),
      },
      {
        id: 'pf_esi_register',
        title: 'PF & ESI Register',
        subtitle: 'Monthly EPF & ESIC challan sheet',
        icon: ShieldCheck,
        cardBg:
          'bg-gradient-to-r from-[#EBF9F8] to-[#F5FDFC] dark:from-teal-950/45 dark:to-slate-900 border-[#C6EFEA] dark:border-teal-900/60',
        iconBg: 'bg-[#CEF2EE] dark:bg-teal-900/60 text-[#0F766E] dark:text-teal-300',
        onClick: () => setScreen('pf_esi_register'),
      },
      {
        id: 'leave_absenteeism',
        title: 'Leave & Absenteeism',
        subtitle: 'Leave balance, CL/SL/EL & absences',
        icon: CalendarOff,
        cardBg:
          'bg-gradient-to-r from-[#FFF7E2] to-[#FFFDF5] dark:from-amber-950/45 dark:to-slate-900 border-[#FDE4B0] dark:border-amber-900/60',
        iconBg: 'bg-[#FEEBC1] dark:bg-amber-900/60 text-[#B45309] dark:text-amber-300',
        onClick: () => setScreen('leave_absenteeism'),
      },
      {
        id: 'advances_recovery',
        title: 'Advance & Recovery',
        subtitle: 'Issued, recovered & pending balance',
        icon: HandCoins,
        cardBg:
          'bg-gradient-to-r from-[#FFF2E8] to-[#FFF9F4] dark:from-orange-950/45 dark:to-slate-900 border-[#FEDCC0] dark:border-orange-900/60',
        iconBg: 'bg-[#FDE2C8] dark:bg-orange-900/60 text-[#C2410C] dark:text-orange-300',
        onClick: () => setScreen('advances_recovery'),
      },
      {
        id: 'operations_tasks',
        title: 'Operations & Tasks',
        subtitle: 'Daily work register & extra duty',
        icon: Briefcase,
        cardBg:
          'bg-gradient-to-r from-[#EAF4FF] to-[#F6FAFF] dark:from-sky-950/45 dark:to-slate-900 border-[#CFE4FF] dark:border-sky-900/60',
        iconBg: 'bg-[#D7EAFF] dark:bg-sky-900/60 text-[#0369A1] dark:text-sky-300',
        onClick: () => setScreen('operations_tasks'),
      },
      {
        id: 'expense_report',
        title: 'Expense & Claims',
        subtitle: 'Employee claims & reimbursements',
        icon: Receipt,
        cardBg:
          'bg-gradient-to-r from-[#FFF0F4] to-[#FFF8FA] dark:from-rose-950/45 dark:to-slate-900 border-[#FFD3E0] dark:border-rose-900/60',
        iconBg: 'bg-[#FFDCE6] dark:bg-rose-900/60 text-[#BE123C] dark:text-rose-300',
        onClick: () => setScreen('expense_report'),
      },
      {
        id: 'safety_compliance',
        title: 'Safety & Training',
        subtitle: 'Trainings, PPE & incident reports',
        icon: ShieldAlert,
        cardBg:
          'bg-gradient-to-r from-[#E6FAEE] to-[#F5FDF8] dark:from-emerald-950/45 dark:to-slate-900 border-[#C6F2D6] dark:border-emerald-900/60',
        iconBg: 'bg-[#CEF5DC] dark:bg-emerald-900/60 text-[#15803D] dark:text-emerald-300',
        onClick: () => setScreen('safety_compliance'),
      },
    ];

    return (
      <div className="space-y-3.5">
        {/* Top Title Header */}
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#1A85FF] to-[#0062E6] text-white flex items-center justify-center shadow-[0_6px_14px_rgba(0,98,230,0.28)] shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0F1F3D] dark:text-white leading-tight truncate">
              Reports &amp; Analytics
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Your business at a glance
            </p>
          </div>
        </div>

        {/* 8-Card Pastel Reports Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
          {reportCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className={`min-h-[66px] p-2.5 sm:p-3 rounded-2xl border ${card.cardBg} shadow-[0_2px_8px_rgba(15,23,42,0.03)] hover:shadow-[0_4px_12px_rgba(15,23,42,0.07)] flex items-center justify-between gap-2 text-left transition-all active:scale-[0.98]`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                  >
                    <Icon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-[11px] sm:text-xs text-[#0F1F3D] dark:text-white leading-snug line-clamp-2">
                      {card.title}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {card.subtitle}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>

        {/* Report Filters Card */}
        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3">
          {/* Top Row: Label + Daily/Monthly/Custom Segmented Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#0F1F3D] dark:text-blue-400 shrink-0" />
              <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white">
                Report Filters
              </h2>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-full bg-[#F1F5FB] dark:bg-slate-800 border border-[#DCE6F5] dark:border-slate-700 max-w-full overflow-x-auto">
              {(
                [
                  { id: 'daily', label: 'Daily' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'joining_cycle', label: 'Joining Cycle' },
                  { id: 'custom', label: 'Custom' },
                ] as { id: FilterRangeMode; label: string }[]
              ).map((mode) => {
                const active = filterMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => handleSelectFilterMode(mode.id)}
                    className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-[0_3px_8px_rgba(0,98,230,0.28)]'
                        : 'text-[#0F1F3D] dark:text-slate-300 hover:text-[#1A85FF]'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Dropdown Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {/* Period Selector */}
            {filterMode === 'daily' && (
              <div className="relative flex items-center min-h-[40px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 px-3 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#1A85FF] shrink-0 mr-2 pointer-events-none" />
                <span className="text-[11px] sm:text-xs font-bold text-[#0F1F3D] dark:text-white truncate flex-1 pointer-events-none">
                  {formatDisplayDateWithDay(selectedDate)}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 pointer-events-none" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label="Select report date"
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </div>
            )}

            {filterMode === 'monthly' && (
              <div className="relative flex items-center">
                <Calendar className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Select report month"
                  className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-[11px] sm:text-xs font-bold text-[#0F1F3D] dark:text-white focus:outline-none truncate cursor-pointer"
                >
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatLongMonth(m)}
                    </option>
                  ))}
                  <option value="all">All Months</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
              </div>
            )}

            {filterMode === 'joining_cycle' && (
              <div className="relative flex items-center">
                <CalendarCheck2 className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
                <select
                  value={joiningCycleOffset}
                  onChange={(e) => setJoiningCycleOffset(e.target.value)}
                  aria-label="Select employee joining cycle"
                  className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-[11px] sm:text-xs font-bold text-[#0F1F3D] dark:text-white focus:outline-none truncate cursor-pointer"
                >
                  {JOINING_CYCLE_OPTIONS.map((opt) => {
                    let optionLabel = opt.label;
                    if (selectedEmployeeId !== 'all') {
                      const win = employeeJoiningWindowMap.get(selectedEmployeeId);
                      if (win) {
                        if (opt.value === 'since_joining') {
                          optionLabel = `${opt.shortLabel} (${formatShortDate(win.joinDateISO)} – Today)`;
                        } else {
                          const offsetNum = Number(opt.value) || 0;
                          const idx = Math.max(0, Math.min(win.cycles.length - 1, win.currentIdx + offsetNum));
                          const c = win.cycles[idx];
                          if (c) optionLabel = `${opt.shortLabel} · ${c.shortLabel}`;
                        }
                      }
                    }
                    return (
                      <option key={opt.value} value={opt.value}>
                        {optionLabel}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
              </div>
            )}

            {filterMode === 'custom' && (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => e.target.value && setCustomStartDate(e.target.value)}
                  aria-label="Custom start date"
                  className="w-full px-2 py-1.5 min-h-[40px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-[11px] font-bold text-[#0F1F3D] dark:text-white"
                />
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => e.target.value && setCustomEndDate(e.target.value)}
                  aria-label="Custom end date"
                  className="w-full px-2 py-1.5 min-h-[40px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-[11px] font-bold text-[#0F1F3D] dark:text-white"
                />
              </div>
            )}

            {/* Department Selector */}
            <div className="relative flex items-center">
              <Network className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
              <select
                value={selectedDepartment}
                onChange={(e) => {
                  setSelectedDepartment(e.target.value);
                  setSelectedEmployeeId('all');
                }}
                aria-label="Filter by department"
                className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-[11px] sm:text-xs font-bold text-[#0F1F3D] dark:text-white focus:outline-none truncate cursor-pointer"
              >
                <option value="all">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
            </div>

            {/* Employee Selector */}
            <div className="relative flex items-center">
              <User className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
              <select
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                aria-label="Filter by employee"
                className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-[11px] sm:text-xs font-bold text-[#0F1F3D] dark:text-white focus:outline-none truncate cursor-pointer"
              >
                <option value="all">All Employees</option>
                {activeEmployees
                  .filter(
                    (e) =>
                      selectedDepartment === 'all' ||
                      (e.department || '').trim() === selectedDepartment
                  )
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
            </div>
          </div>

          {/* 3 Vibrant Export Action Buttons */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleExportPDF}
              className="min-h-[42px] px-2.5 py-2 rounded-full bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_5px_12px_rgba(0,98,230,0.26)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Export PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[42px] px-2.5 py-2 rounded-full bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_5px_12px_rgba(22,163,74,0.26)] hover:opacity-95 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="min-h-[42px] px-2.5 py-2 rounded-full bg-white dark:bg-slate-800 border border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs hover:bg-purple-50/50 dark:hover:bg-slate-700/70 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Attendance Overview Card */}
        <div
          ref={overviewRef}
          className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#1A85FF] shrink-0" />
              <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white">
                Attendance Overview
              </h2>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400">
              <Clock className="w-3 h-3 shrink-0" />
              <span>Last updated: {formatLastUpdated(lastUpdated)}</span>
              <button
                type="button"
                onClick={handleRefreshOverview}
                aria-label="Refresh attendance overview"
                className="w-6 h-6 rounded-full flex items-center justify-center text-[#1A85FF] hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshSpin ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
            {/* Donut + Inline Legend */}
            <div className="lg:col-span-5 flex items-center gap-3.5 sm:gap-4">
              <AttendanceDonut
                present={attendanceOverview.present}
                absent={attendanceOverview.absent}
                leave={attendanceOverview.leave}
                late={attendanceOverview.late}
                presentPct={attendanceOverview.presentPct}
              />

              <div className="flex-1 space-y-1.5 text-[11px] sm:text-xs">
                {[
                  {
                    label: 'Present',
                    val: attendanceOverview.present,
                    pct: attendanceOverview.presentSegPct,
                    dot: 'bg-[#22C55E]',
                  },
                  {
                    label: 'Absent',
                    val: attendanceOverview.absent,
                    pct: attendanceOverview.absentSegPct,
                    dot: 'bg-[#F43F5E]',
                  },
                  {
                    label: 'Leave',
                    val: attendanceOverview.leave,
                    pct: attendanceOverview.leaveSegPct,
                    dot: 'bg-[#8B5CF6]',
                  },
                  {
                    label: 'Late',
                    val: attendanceOverview.late,
                    pct: attendanceOverview.lateSegPct,
                    dot: 'bg-[#F59E0B]',
                  },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${item.dot}`} />
                      <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">
                        {item.label}
                      </span>
                    </div>
                    <span className="font-bold text-[#0F1F3D] dark:text-white tabular-nums whitespace-nowrap">
                      {item.val}{' '}
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        ({item.pct}%)
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 4 Pastel Vertical KPI Tiles */}
            <div className="lg:col-span-7 grid grid-cols-4 gap-2">
              <div className="rounded-2xl py-2.5 px-1.5 bg-[#E6FAEE] dark:bg-emerald-950/50 border border-[#C6F2D6] dark:border-emerald-900/60 text-center flex flex-col items-center justify-center gap-0.5">
                <div className="w-7 h-7 rounded-full bg-[#22C55E] text-white flex items-center justify-center mb-0.5 shadow-2xs">
                  <Check className="w-4 h-4 stroke-[3]" />
                </div>
                <div className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight tabular-nums">
                  {attendanceOverview.present}
                </div>
                <div className="text-[10px] sm:text-[11px] font-bold text-[#146C34] dark:text-emerald-300">
                  Present
                </div>
              </div>

              <div className="rounded-2xl py-2.5 px-1.5 bg-[#FFE8EE] dark:bg-rose-950/50 border border-[#FFCDD9] dark:border-rose-900/60 text-center flex flex-col items-center justify-center gap-0.5">
                <div className="w-7 h-7 rounded-full bg-[#F43F5E] text-white flex items-center justify-center mb-0.5 shadow-2xs">
                  <X className="w-4 h-4 stroke-[3]" />
                </div>
                <div className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight tabular-nums">
                  {attendanceOverview.absent}
                </div>
                <div className="text-[10px] sm:text-[11px] font-bold text-[#BE123C] dark:text-rose-300">
                  Absent
                </div>
              </div>

              <div className="rounded-2xl py-2.5 px-1.5 bg-[#F1E9FF] dark:bg-purple-950/50 border border-[#DFCEFF] dark:border-purple-900/60 text-center flex flex-col items-center justify-center gap-0.5">
                <div className="w-7 h-7 rounded-full bg-[#8B5CF6] text-white flex items-center justify-center mb-0.5 shadow-2xs">
                  <Umbrella className="w-3.5 h-3.5" />
                </div>
                <div className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight tabular-nums">
                  {attendanceOverview.leave}
                </div>
                <div className="text-[10px] sm:text-[11px] font-bold text-[#6D28D9] dark:text-purple-300">
                  Leave
                </div>
              </div>

              <div className="rounded-2xl py-2.5 px-1.5 bg-[#FFF4D6] dark:bg-amber-950/50 border border-[#FCE1A0] dark:border-amber-900/60 text-center flex flex-col items-center justify-center gap-0.5">
                <div className="w-7 h-7 rounded-full bg-[#F59E0B] text-white flex items-center justify-center mb-0.5 shadow-2xs">
                  <Clock className="w-3.5 h-3.5" />
                </div>
                <div className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight tabular-nums">
                  {attendanceOverview.late}
                </div>
                <div className="text-[10px] sm:text-[11px] font-bold text-[#B45309] dark:text-amber-300">
                  Late
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Employee Report (N) Card */}
        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1A85FF] shrink-0" />
              <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white">
                Employee Report ({filteredEmployees.length})
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Attendance for: <strong className="text-[#0F1F3D] dark:text-slate-200">{activePeriodCaption}</strong>
            </span>
          </div>

          {filteredEmployees.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No employees match the selected filters.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEmployees.map((emp, idx) => {
                const dailyRec = dailyRecByEmp.get(emp.id);
                const statusInfo = getStatusDisplay(dailyRec?.status);
                const workedPeriodDays = workedDaysByEmp.get(emp.id) || 0;
                const empPeriodSummary = attendanceSummaryRows.find((r) => r.emp.id === emp.id);
                const empWin = employeeJoiningWindowMap.get(emp.id);

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      setSelectedEmployeeId(emp.id);
                      setScreen('employee_attendance');
                    }}
                    className="w-full px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#F7FAFF] dark:hover:bg-slate-800/50 transition-colors"
                  >
                    {/* Left: Avatar + Name + Code · Dept (+ DOJ Cycle when active) */}
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      <EmployeeAvatar emp={emp} name={emp.fullName} index={idx} />
                      <div className="min-w-0">
                        <div className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white truncate">
                          {emp.fullName}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          <span className="font-mono font-semibold">{emp.employeeCode}</span>
                          {emp.department ? ` · ${emp.department}` : ''}
                        </div>
                        {filterMode === 'daily' && (
                          <div className="text-[10px] sm:text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate mt-0.5 tabular-nums">
                            In: {formatTime12(dailyRec?.checkInTime)} · Out: {formatTime12(dailyRec?.checkOutTime)}
                          </div>
                        )}
                        {filterMode === 'joining_cycle' && empWin && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                            DOJ {formatShortDate(empWin.joinDateISO)} · {empWin.shortLabel}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Center: Status Indicator */}
                    <div className="shrink-0">
                      {filterMode === 'daily' ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-bold whitespace-nowrap ${statusInfo.bg} ${statusInfo.text}`}
                        >
                          {statusInfo.icon === 'check' && <Check className="w-3 h-3 stroke-[2.8]" />}
                          {statusInfo.icon === 'x' && <X className="w-3 h-3 stroke-[2.8]" />}
                          {statusInfo.icon === 'umbrella' && <Umbrella className="w-3 h-3" />}
                          {statusInfo.icon === 'clock' && <Clock className="w-3 h-3" />}
                          <span>{statusInfo.label}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EEF5FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300 text-[10px] sm:text-[11px] font-bold tabular-nums whitespace-nowrap">
                          <span>{empPeriodSummary?.present || 0}P</span>
                          <span>·</span>
                          <span>{empPeriodSummary?.absent || 0}A</span>
                          <span>·</span>
                          <span>{empPeriodSummary?.leaves || 0}L</span>
                        </span>
                      )}
                    </div>

                    {/* Right: Days (Active Scope) + Chevron */}
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      <div className="flex items-center gap-1.5 text-right">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 hidden sm:block shrink-0" />
                        <div>
                          <div className="font-display font-extrabold text-[11px] sm:text-xs text-[#0F1F3D] dark:text-white leading-tight tabular-nums whitespace-nowrap">
                            {workedPeriodDays} {workedPeriodDays === 1 ? 'Day' : 'Days'}
                          </div>
                          <div className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 leading-tight whitespace-nowrap">
                            {filterMode === 'joining_cycle'
                              ? '(Joining Cycle)'
                              : filterMode === 'custom'
                              ? '(Custom Range)'
                              : '(This Month)'}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const renderAttendanceBasisFilterBar = (singleEmpWindow?: EmployeeJoiningWindow) => (
    <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div
        role="group"
        aria-label="Attendance calculation basis"
        className="inline-flex items-center p-1 rounded-xl bg-[#F1F5FB] dark:bg-slate-800 border border-[#DCE6F5] dark:border-slate-700 self-start"
      >
        <button
          type="button"
          onClick={() => handleSelectAttendanceBasis('calendar_month')}
          className={`px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
            attendanceBasis === 'calendar_month'
              ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-2xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-[#0F1F3D] dark:hover:text-white'
          }`}
        >
          Calendar Month
        </button>
        <button
          type="button"
          onClick={() => handleSelectAttendanceBasis('joining_cycle')}
          className={`px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
            attendanceBasis === 'joining_cycle'
              ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-2xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-[#0F1F3D] dark:hover:text-white'
          }`}
        >
          Joining Cycle
        </button>
      </div>

      {attendanceBasis === 'calendar_month' ? (
        <div className="relative flex items-center sm:min-w-[210px]">
          <Calendar className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Select calendar month"
            className="w-full appearance-none pl-8 pr-7 py-2 min-h-[38px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-xs font-bold text-[#0F1F3D] dark:text-white cursor-pointer truncate"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatLongMonth(m)}
              </option>
            ))}
            <option value="all">All Months</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
        </div>
      ) : (
        <div className="relative flex items-center sm:min-w-[240px]">
          <CalendarCheck2 className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
          <select
            value={joiningCycleOffset}
            onChange={(e) => setJoiningCycleOffset(e.target.value)}
            aria-label="Select joining cycle period"
            className="w-full appearance-none pl-8 pr-7 py-2 min-h-[38px] rounded-xl bg-[#F8FBFF] dark:bg-slate-800/80 border border-[#DCE6F5] dark:border-slate-700 text-xs font-bold text-[#0F1F3D] dark:text-white cursor-pointer truncate"
          >
            {JOINING_CYCLE_OPTIONS.map((opt) => {
              let label = opt.label;
              if (singleEmpWindow) {
                if (opt.value === 'since_joining') {
                  label = `${opt.shortLabel} (${formatShortDate(singleEmpWindow.joinDateISO)} – Today)`;
                } else {
                  const offsetNum = Number(opt.value) || 0;
                  const idx = Math.max(
                    0,
                    Math.min(singleEmpWindow.cycles.length - 1, singleEmpWindow.currentIdx + offsetNum)
                  );
                  const c = singleEmpWindow.cycles[idx];
                  if (c) label = `${c.shortLabel}${opt.value === '0' ? ' (Current)' : ''}`;
                }
              }
              return (
                <option key={opt.value} value={opt.value}>
                  {label}
                </option>
              );
            })}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
        </div>
      )}
    </div>
  );

  // =========================================================================
  // SUB-SCREEN: PF & ESI STATUTORY REGISTER
  // =========================================================================
  if (
    screen === 'leave_absenteeism' ||
    screen === 'advances_recovery' ||
    screen === 'operations_tasks' ||
    screen === 'expense_report' ||
    screen === 'safety_compliance'
  ) {
    return <ExtendedBusinessReports reportType={screen} onBack={() => setScreen('home')} />;
  }

  if (screen === 'pf_esi_register') {
    const statutoryRows = monthPayrolls.filter((p) => {
      const emp = empMap.get(p.employeeId);
      return (
        (p.pfEmployeeDeduction || 0) > 0 ||
        (p.pfEmployerContribution || 0) > 0 ||
        (p.esiEmployeeDeduction || 0) > 0 ||
        (p.esiEmployerContribution || 0) > 0 ||
        Boolean(emp?.pfEnabled || emp?.esiEnabled)
      );
    });
    const totalEmpPf = Math.round(statutoryRows.reduce((s, p) => s + (p.pfEmployeeDeduction || 0), 0) * 100) / 100;
    const totalErPf = Math.round(statutoryRows.reduce((s, p) => s + (p.pfEmployerContribution || 0), 0) * 100) / 100;
    const totalEmpEsi = Math.round(statutoryRows.reduce((s, p) => s + (p.esiEmployeeDeduction || 0), 0) * 100) / 100;
    const totalErEsi = Math.round(statutoryRows.reduce((s, p) => s + (p.esiEmployerContribution || 0), 0) * 100) / 100;
    const totalPfChallan = Math.round((totalEmpPf + totalErPf) * 100) / 100;
    const totalEsiChallan = Math.round((totalEmpEsi + totalErEsi) * 100) / 100;

    return (
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setScreen('home')}
              aria-label="Back to Reports"
              className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 flex items-center justify-center text-[#0F1F3D] dark:text-white hover:bg-blue-50 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white truncate">
                PF &amp; ESI Statutory Register
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Monthly EPF &amp; ESIC contributions for {formatLongMonth(selectedMonth)}
              </p>
            </div>
          </div>

          <div className="relative flex items-center min-w-[160px]">
            <Calendar className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select month for PF & ESI register"
              className="w-full appearance-none pl-8 pr-7 py-2 min-h-[38px] rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs font-bold text-[#0F1F3D] dark:text-white cursor-pointer"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatLongMonth(m)}
                </option>
              ))}
              <option value="all">All Months</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
          </div>
        </div>

        {/* Statutory Totals KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="rounded-2xl p-3 bg-[#EEF2FF] dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-900/60">
            <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">Total EPF Challan</div>
            <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white tabular-nums mt-0.5">
              {formatINR(totalPfChallan)}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Emp {formatINR(totalEmpPf)} + Er {formatINR(totalErPf)}
            </div>
          </div>
          <div className="rounded-2xl p-3 bg-[#EBF9F8] dark:bg-teal-950/50 border border-teal-100 dark:border-teal-900/60">
            <div className="text-[10px] font-bold text-teal-700 dark:text-teal-300">Total ESIC Challan</div>
            <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white tabular-nums mt-0.5">
              {formatINR(totalEsiChallan)}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Emp {formatINR(totalEmpEsi)} + Er {formatINR(totalErEsi)}
            </div>
          </div>
          <div className="rounded-2xl p-3 bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800">
            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Employee Deductions</div>
            <div className="font-display font-extrabold text-base text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
              {formatINR(totalEmpPf + totalEmpEsi)}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
              Deducted from payroll
            </div>
          </div>
          <div className="rounded-2xl p-3 bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800">
            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Employer Contribution</div>
            <div className="font-display font-extrabold text-base text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
              {formatINR(totalErPf + totalErEsi)}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
              Agency statutory share
            </div>
          </div>
        </div>

        {/* Register Table */}
        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          {statutoryRows.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <div className="text-sm font-bold text-[#0F1F3D] dark:text-white">
                No PF or ESI entries for {formatLongMonth(selectedMonth)}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Enable PF or ESI in Settings → Payroll Policy, opt in eligible staff inside their Employee Profile, and generate payroll to populate this statutory register.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-[#F8FBFF] dark:bg-slate-800/50 text-[11px] font-bold text-slate-500">
                    <th className="py-2.5 px-3">Employee &amp; Statutory IDs</th>
                    <th className="py-2.5 px-2 text-right">Basic / Gross</th>
                    <th className="py-2.5 px-2 text-right">Emp PF</th>
                    <th className="py-2.5 px-2 text-right">Er PF</th>
                    <th className="py-2.5 px-2 text-right">Emp ESI</th>
                    <th className="py-2.5 px-3 text-right">Er ESI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {statutoryRows.map((p) => {
                    const emp = empMap.get(p.employeeId);
                    return (
                      <tr key={p.id} className="hover:bg-blue-50/30 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[#0F1F3D] dark:text-white">
                            {p.employeeName}{' '}
                            <span className="font-mono text-[10px] font-semibold text-slate-400">
                              ({emp?.employeeCode || p.employeeId})
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            UAN: {emp?.uanNumber || '—'} · ESIC: {emp?.esicNumber || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#0F1F3D] dark:text-white">
                            {formatINR(p.monthlyBasicSalary)}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Gross {formatINR(p.grossEarnings)}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-indigo-700 dark:text-indigo-300 tabular-nums whitespace-nowrap">
                          {formatINR(p.pfEmployeeDeduction || 0)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {formatINR(p.pfEmployerContribution || 0)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-teal-700 dark:text-teal-300 tabular-nums whitespace-nowrap">
                          {formatINR(p.esiEmployeeDeduction || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                          {formatINR(p.esiEmployerContribution || 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={handleExportPDF}
            className="min-h-[44px] px-2.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_5px_12px_rgba(0,98,230,0.24)] hover:opacity-95 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="min-h-[44px] px-2.5 py-2.5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_5px_12px_rgba(22,163,74,0.24)] hover:opacity-95 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[44px] px-2.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs hover:bg-blue-50/50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUB-SCREEN: MONTHLY / JOINING-CYCLE ATTENDANCE SUMMARY
  // =========================================================================
  if (screen === 'monthly_attendance') {
    return (
      <div className="space-y-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setScreen('home')}
            aria-label="Back to Reports"
            className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 flex items-center justify-center text-[#0F1F3D] dark:text-white hover:bg-blue-50 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white truncate">
              {attendanceBasis === 'joining_cycle' ? 'Joining-Cycle Attendance' : 'Monthly Attendance'}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {attendanceBasis === 'joining_cycle'
                ? `Aligned to each employee's date of joining · ${joiningCycleCaption}`
                : `Calendar month summary for ${formatLongMonth(selectedMonth)}`}
            </p>
          </div>
        </div>

        {renderAttendanceBasisFilterBar()}

        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-[#F8FBFF] dark:bg-slate-800/50 text-[11px] font-bold text-slate-500">
                  <th className="py-2.5 px-3">Employee</th>
                  {attendanceBasis === 'joining_cycle' && (
                    <th className="py-2.5 px-2 whitespace-nowrap">DOJ / Cycle Window</th>
                  )}
                  <th className="py-2.5 px-2 whitespace-nowrap">Avg In / Out</th>
                  <th className="py-2.5 px-2 text-center">Present</th>
                  <th className="py-2.5 px-2 text-center">Absent</th>
                  <th className="py-2.5 px-2 text-center">Leave</th>
                  <th className="py-2.5 px-2 text-center">Late</th>
                  <th className="py-2.5 px-3 text-right">OT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attendanceSummaryRows.map((row) => (
                  <tr
                    key={row.emp.id}
                    onClick={() => {
                      setSelectedEmployeeId(row.emp.id);
                      setScreen('employee_attendance');
                    }}
                    className="hover:bg-blue-50/30 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#0F1F3D] dark:text-white">
                        {row.emp.fullName}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {row.emp.employeeCode} · {row.emp.department || 'General'}
                      </div>
                    </td>
                    {attendanceBasis === 'joining_cycle' && (
                      <td className="py-2.5 px-2 whitespace-nowrap tabular-nums">
                        <div className="text-[11px] font-semibold text-[#0F1F3D] dark:text-slate-200">
                          {row.cycleWindow?.shortLabel || '—'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          DOJ {row.cycleWindow ? formatDateDDMMYYYY(row.cycleWindow.joinDateISO) : '—'}
                          {row.cycleWindow?.isBeforeJoining ? ' · Pre-joining' : ''}
                        </div>
                      </td>
                    )}
                    <td className="py-2.5 px-2 whitespace-nowrap tabular-nums">
                      <div className="text-[11px] font-semibold text-[#0F1F3D] dark:text-slate-200">
                        {row.avgCheckIn}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Out: {row.avgCheckOut}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {row.present + row.halfDay * 0.5}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                      {row.absent}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-purple-700 dark:text-purple-400 tabular-nums">
                      {row.leaves}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      {row.lateCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1A85FF] tabular-nums">
                      {row.overtime}h
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {renderBottomExportBar()}
      </div>
    );
  }

  // =========================================================================
  // SUB-SCREEN: EMPLOYEE-WISE ATTENDANCE REPORT
  // =========================================================================
  if (screen === 'employee_attendance') {
    const focusEmpId =
      selectedEmployeeId !== 'all' ? selectedEmployeeId : activeEmployees[0]?.id || '';
    const focusEmp = empMap.get(focusEmpId);
    const focusWindow = employeeJoiningWindowMap.get(focusEmpId);
    const empRecords = attendance
      .filter((a) => {
        if (a.employeeId !== focusEmpId) return false;
        if (attendanceBasis === 'joining_cycle') {
          return focusWindow ? a.date >= focusWindow.startDate && a.date <= focusWindow.endDate : false;
        }
        return selectedMonth === 'all' || a.date.startsWith(selectedMonth);
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const empPresent = empRecords.filter((r) => r.status === 'present').length;
    const empHalf = empRecords.filter((r) => r.status === 'half_day').length;
    const empAbsent = empRecords.filter((r) => r.status === 'absent').length;
    const empLeaves = empRecords.filter(
      (r) =>
        r.status === 'paid_leave' ||
        r.status === 'medical_leave' ||
        r.status === 'unpaid_leave'
    ).length;

    const activeEmpPeriodLabel =
      attendanceBasis === 'joining_cycle'
        ? focusWindow?.shortLabel || joiningCycleCaption
        : formatLongMonth(selectedMonth);

    return (
      <div className="space-y-3.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setScreen('home')}
            aria-label="Back to Reports"
            className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 flex items-center justify-center text-[#0F1F3D] dark:text-white hover:bg-blue-50 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white truncate">
              Employee-wise Attendance
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {focusWindow
                ? `DOJ ${formatDateDDMMYYYY(focusWindow.joinDateISO)} · ${activeEmpPeriodLabel}`
                : 'Individual day-by-day attendance log'}
            </p>
          </div>
        </div>

        {/* Employee Selector */}
        <div className="relative flex items-center">
          <User className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
          <select
            value={focusEmpId}
            onChange={(e) => setSelectedEmployeeId(e.target.value)}
            aria-label="Select employee"
            className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate cursor-pointer"
          >
            {activeEmployees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName} ({emp.employeeCode})
                {emp.joiningDate ? ` · DOJ ${formatShortDate(emp.joiningDate)}` : ''}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
        </div>

        {renderAttendanceBasisFilterBar(focusWindow)}

        {/* Employee KPI Strip */}
        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-2xl p-2.5 bg-[#E6FAEE] dark:bg-emerald-950/50 text-center">
            <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">Present</div>
            <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white tabular-nums">
              {empPresent}
            </div>
          </div>
          <div className="rounded-2xl p-2.5 bg-[#FFF4D6] dark:bg-amber-950/50 text-center">
            <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300">Half Day</div>
            <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white tabular-nums">
              {empHalf}
            </div>
          </div>
          <div className="rounded-2xl p-2.5 bg-[#FFE8EE] dark:bg-rose-950/50 text-center">
            <div className="text-[10px] font-bold text-rose-800 dark:text-rose-300">Absent</div>
            <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white tabular-nums">
              {empAbsent}
            </div>
          </div>
          <div className="rounded-2xl p-2.5 bg-[#F1E9FF] dark:bg-purple-950/50 text-center">
            <div className="text-[10px] font-bold text-purple-800 dark:text-purple-300">Leave</div>
            <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white tabular-nums">
              {empLeaves}
            </div>
          </div>
        </div>

        {/* Day-by-Day Attendance Table with Prominent In / Out Time Columns */}
        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-extrabold text-[#0F1F3D] dark:text-white">
            <span className="truncate">{focusEmp?.fullName || 'Employee'} — Daily Log</span>
            <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
              {empRecords.length} entries
            </span>
          </div>
          {empRecords.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No attendance records logged for {activeEmpPeriodLabel}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-[#F8FBFF] dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-4 pr-2 whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">In Time</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Out Time</th>
                    <th className="py-2.5 px-2 text-center whitespace-nowrap">Hrs</th>
                    <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {empRecords.map((rec) => {
                    const st = getStatusDisplay(rec.status);
                    const hrs = formatWorkedHours(rec);
                    const hasIn = Boolean(rec.checkInTime);
                    const hasOut = Boolean(rec.checkOutTime);
                    return (
                      <tr key={rec.id} className="hover:bg-[#F8FBFF] dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pl-4 pr-2 whitespace-nowrap">
                          <div className="font-bold text-[#0F1F3D] dark:text-white tabular-nums">
                            {formatDisplayDateWithDay(rec.date)}
                          </div>
                          {(rec.isLate && rec.lateMinutes) || rec.overtimeHours ? (
                            <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {rec.isLate && rec.lateMinutes ? `Late ${rec.lateMinutes}m` : ''}
                              {rec.isLate && rec.lateMinutes && rec.overtimeHours ? ' · ' : ''}
                              {rec.overtimeHours ? `OT ${rec.overtimeHours}h` : ''}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap font-mono tabular-nums">
                          <span
                            className={
                              hasIn
                                ? 'font-bold text-[#0F1F3D] dark:text-slate-100'
                                : 'text-slate-400 dark:text-slate-500'
                            }
                          >
                            {formatTime12(rec.checkInTime)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap font-mono tabular-nums">
                          <span
                            className={
                              hasOut
                                ? 'font-bold text-[#0F1F3D] dark:text-slate-100'
                                : 'text-slate-400 dark:text-slate-500'
                            }
                          >
                            {formatTime12(rec.checkOutTime)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                          {hrs}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${st.bg} ${st.text}`}
                          >
                            {st.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {renderBottomExportBar()}
      </div>
    );
  }

  // =========================================================================
  // SUB-SCREEN: LATE ARRIVALS REPORT
  // =========================================================================
  if (screen === 'late_arrivals') {
    const totalLateMins = lateRecords.reduce((s, r) => s + (r.lateMinutes || 0), 0);
    return (
      <div className="space-y-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setScreen('home')}
            aria-label="Back to Reports"
            className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 flex items-center justify-center text-[#0F1F3D] dark:text-white hover:bg-blue-50 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white truncate">
              Late Arrivals Report
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Late check-ins &amp; delay duration · {subScreenPeriodCaption}
            </p>
          </div>
        </div>

        {renderAttendanceBasisFilterBar()}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl p-3 bg-[#FFF4D6] dark:bg-amber-950/50 border border-[#FCE1A0] dark:border-amber-900/60">
            <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300">Late Check-ins</div>
            <div className="font-display font-extrabold text-xl text-[#0F1F3D] dark:text-white tabular-nums">
              {lateRecords.length}
            </div>
          </div>
          <div className="rounded-2xl p-3 bg-[#FFE8EE] dark:bg-rose-950/50 border border-[#FFCDD9] dark:border-rose-900/60">
            <div className="text-[11px] font-bold text-rose-800 dark:text-rose-300">Total Delay</div>
            <div className="font-display font-extrabold text-xl text-[#0F1F3D] dark:text-white tabular-nums">
              {totalLateMins} mins
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          {lateRecords.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No late arrivals recorded for {subScreenPeriodCaption}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lateRecords.map((rec) => {
                const emp = empMap.get(rec.employeeId);
                const win = employeeJoiningWindowMap.get(rec.employeeId);
                return (
                  <div
                    key={rec.id}
                    className="px-4 py-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F1F3D] dark:text-white truncate">
                        {emp?.fullName || rec.employeeId}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDisplayDateWithDay(rec.date)} · In: {formatTime12(rec.checkInTime)} · Out: {formatTime12(rec.checkOutTime)}
                        {attendanceBasis === 'joining_cycle' && win ? ` · Cycle ${win.shortLabel}` : ''}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#FFF3D6] dark:bg-amber-950/60 text-[#B45309] dark:text-amber-300 font-bold text-[11px] tabular-nums whitespace-nowrap">
                      +{rec.lateMinutes || 0} min
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {renderBottomExportBar()}
      </div>
    );
  }

  // =========================================================================
  // SUB-SCREEN: OVERTIME REPORT
  // =========================================================================
  if (screen === 'overtime_report') {
    const totalOtHours =
      Math.round(overtimeRecords.reduce((s, r) => s + (r.overtimeHours || 0), 0) * 10) / 10;
    const totalOtPay = overtimeRecords.reduce((s, r) => {
      const emp = empMap.get(r.employeeId);
      return s + (r.overtimeHours || 0) * (emp?.overtimeRatePerHour || 0);
    }, 0);

    return (
      <div className="space-y-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setScreen('home')}
            aria-label="Back to Reports"
            className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 flex items-center justify-center text-[#0F1F3D] dark:text-white hover:bg-blue-50 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white truncate">
              Overtime Report
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Extra working hours &amp; estimated overtime pay · {subScreenPeriodCaption}
            </p>
          </div>
        </div>

        {renderAttendanceBasisFilterBar()}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl p-3 bg-[#FFF0F4] dark:bg-rose-950/50 border border-[#FFD3E0] dark:border-rose-900/60">
            <div className="text-[11px] font-bold text-rose-800 dark:text-rose-300">Total Overtime</div>
            <div className="font-display font-extrabold text-xl text-[#0F1F3D] dark:text-white tabular-nums">
              {totalOtHours} hrs
            </div>
          </div>
          <div className="rounded-2xl p-3 bg-[#E6FAEE] dark:bg-emerald-950/50 border border-[#C6F2D6] dark:border-emerald-900/60">
            <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">Est. OT Pay</div>
            <div className="font-display font-extrabold text-xl text-[#0F1F3D] dark:text-white tabular-nums">
              {formatINR(Math.round(totalOtPay))}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          {overtimeRecords.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No overtime hours recorded for {subScreenPeriodCaption}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {overtimeRecords.map((rec) => {
                const emp = empMap.get(rec.employeeId);
                const win = employeeJoiningWindowMap.get(rec.employeeId);
                const estPay = Math.round((rec.overtimeHours || 0) * (emp?.overtimeRatePerHour || 0));
                return (
                  <div
                    key={rec.id}
                    className="px-4 py-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F1F3D] dark:text-white truncate">
                        {emp?.fullName || rec.employeeId}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {formatDisplayDateWithDay(rec.date)} · {formatTime12(rec.checkInTime)} – {formatTime12(rec.checkOutTime)}
                        {attendanceBasis === 'joining_cycle' && win ? ` · Cycle ${win.shortLabel}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-display font-extrabold text-[#E11D48] dark:text-rose-400 tabular-nums">
                        +{rec.overtimeHours} hrs
                      </div>
                      {estPay > 0 && (
                        <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatINR(estPay)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {renderBottomExportBar()}
      </div>
    );
  }

  // =========================================================================
  // SUB-SCREEN: SALARY PAYMENTS REPORT
  // =========================================================================
  if (screen === 'salary_payments') {
    return (
      <div className="space-y-3.5">
        {/* Back Header */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setScreen('home')}
            aria-label="Back to Reports"
            className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 flex items-center justify-center text-[#0F1F3D] dark:text-white hover:bg-blue-50 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-9 h-9 rounded-xl bg-[#E6FAEE] dark:bg-emerald-950/70 text-[#16A34A] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight truncate">
              Salary Payments Report
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              View all salary payments during the selected period
            </p>
          </div>
        </div>

        {/* Month Selector + Filters Button Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="relative inline-flex items-center">
            <Calendar className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select month"
              className="appearance-none pl-8 pr-8 py-2 min-h-[40px] rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs font-extrabold text-[#0F1F3D] dark:text-white shadow-2xs focus:outline-none cursor-pointer"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatLongMonth(m)}
                </option>
              ))}
              <option value="all">All Months</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
          </div>

          <div className="flex items-center gap-2">
            {(selectedDepartment !== 'all' ||
              selectedEmployeeId !== 'all' ||
              paymentMethodFilter !== 'all' ||
              paymentStatusFilter !== 'all' ||
              paymentSearch.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDepartment('all');
                  setSelectedEmployeeId('all');
                  setPaymentMethodFilter('all');
                  setPaymentStatusFilter('all');
                  setPaymentSearch('');
                }}
                className="px-2.5 py-2 min-h-[40px] rounded-2xl text-[11px] font-bold text-[#1A85FF] hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setPaymentFiltersOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-2xl border text-xs font-bold shadow-2xs transition-colors ${
                paymentFiltersOpen || paymentMethodFilter !== 'all' || paymentStatusFilter !== 'all'
                  ? 'bg-[#EEF6FF] border-[#1A85FF] text-[#1A85FF] dark:bg-blue-950/60 dark:border-blue-600 dark:text-blue-300'
                  : 'bg-white dark:bg-slate-900 border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filters</span>
            </button>
          </div>
        </div>

        {/* Department & Employee Name Filter Row */}
        <div className="grid grid-cols-2 gap-2">
          <div className="relative flex items-center">
            <Network className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
            <select
              value={selectedDepartment}
              onChange={(e) => {
                setSelectedDepartment(e.target.value);
                setSelectedEmployeeId('all');
              }}
              aria-label="Filter payments by department"
              className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs font-bold text-[#0F1F3D] dark:text-white shadow-2xs focus:outline-none truncate cursor-pointer"
            >
              <option value="all">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
          </div>

          <div className="relative flex items-center">
            <User className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
            <select
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              aria-label="Filter payments by employee"
              className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs font-bold text-[#0F1F3D] dark:text-white shadow-2xs focus:outline-none truncate cursor-pointer"
            >
              <option value="all">All Employees</option>
              {employees
                .filter(
                  (e) =>
                    selectedDepartment === 'all' ||
                    (e.department || '').trim() === selectedDepartment
                )
                .sort((a, b) => a.fullName.localeCompare(b.fullName))
                .map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5" />
          </div>
        </div>

        {/* Expandable Payment Method & Status Filters */}
        {paymentFiltersOpen && (
          <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-2xl p-3 grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Method</label>
              <select
                value={paymentMethodFilter}
                onChange={(e) => setPaymentMethodFilter(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-[#0F1F3D] dark:text-white"
              >
                <option value="all">All Methods</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Status</label>
              <select
                value={paymentStatusFilter}
                onChange={(e) => setPaymentStatusFilter(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-[#0F1F3D] dark:text-white"
              >
                <option value="all">All Status</option>
                <option value="completed">Completed</option>
                <option value="partial">Partial</option>
                <option value="reversed">Reversed</option>
              </select>
            </div>
          </div>
        )}

        {/* 3-Column Pastel KPI Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl p-3 bg-gradient-to-b from-[#E7FAEE] to-[#D4F6DF] dark:from-emerald-950/60 dark:to-emerald-900/35 border border-[#BEEFD0] dark:border-emerald-800/60 text-center space-y-1">
            <Wallet className="w-4 h-4 text-[#16A34A] mx-auto" />
            <div className="text-[10px] font-bold text-emerald-900 dark:text-emerald-300">
              Total Payments
            </div>
            <div className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white tabular-nums truncate">
              {formatINR(paymentSummary.totalPaid)}
            </div>
          </div>

          <div className="rounded-2xl p-3 bg-gradient-to-b from-[#ECF5FF] to-[#DBEBFD] dark:from-blue-950/60 dark:to-blue-900/35 border border-[#C6DFFE] dark:border-blue-800/60 text-center space-y-1">
            <ArrowLeftRight className="w-4 h-4 text-[#1A85FF] mx-auto" />
            <div className="text-[10px] font-bold text-blue-900 dark:text-blue-300">
              Transactions
            </div>
            <div className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white tabular-nums">
              {paymentSummary.count}
            </div>
          </div>

          <div className="rounded-2xl p-3 bg-gradient-to-b from-[#F3ECFF] to-[#E7DAFF] dark:from-purple-950/60 dark:to-purple-900/35 border border-[#D8C3FF] dark:border-purple-800/60 text-center space-y-1">
            <CheckCircle2 className="w-4 h-4 text-[#7C3AED] mx-auto" />
            <div className="text-[10px] font-bold text-purple-900 dark:text-purple-300">
              Status
            </div>
            <div className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white truncate">
              {paymentSummary.overallStatus}
            </div>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={paymentSearch}
            onChange={(e) => setPaymentSearch(e.target.value)}
            placeholder="Search by employee, department or transaction ID"
            className="w-full pl-10 pr-4 py-2.5 min-h-[42px] rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs text-[#0F1F3D] dark:text-white focus:outline-none focus:border-blue-400"
          />
        </div>

        {/* Transactions Card: Clean Mobile Employee-First List + Full Desktop Table */}
        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          {/* Mobile View (zero horizontal clipping, prominent Employee Name + Dept) */}
          <div className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPayments.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No salary payment transactions match the selected filters.
              </div>
            ) : (
              filteredPayments.map((sp, index) => {
                const emp = empMap.get(sp.employeeId);
                const empName = emp?.fullName || sp.employeeName;
                return (
                  <div key={sp.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] font-bold text-slate-400 w-4 shrink-0">
                          {index + 1}
                        </span>
                        <EmployeeAvatar emp={emp} name={empName} index={index} />
                        <div className="min-w-0">
                          <div className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white truncate">
                            {empName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            <span className="font-mono font-semibold text-[#1A85FF]">
                              {emp?.employeeCode || sp.employeeId}
                            </span>
                            {emp?.department ? ` · ${emp.department}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white tabular-nums">
                          {formatINR(sp.amountPaid)}
                        </div>
                        <span
                          className={`mt-0.5 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            sp.status === 'completed'
                              ? 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300'
                              : 'bg-[#FFF3CC] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300'
                          }`}
                        >
                          {sp.status === 'completed' ? 'Completed' : sp.status}
                        </span>
                      </div>
                    </div>

                    <div className="pl-6 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {formatDateDDMMYYYY(sp.paymentDate)} ·{' '}
                        <strong className="text-slate-700 dark:text-slate-300">
                          {getPaymentMethodLabel(sp.paymentMethod)}
                        </strong>
                      </span>
                      <span className="font-mono text-[10px] truncate max-w-[140px]">
                        Ref: {sp.transactionRef || '—'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Tablet & Desktop Full Table View with Dedicated Employee Column */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-[#F8FBFF] dark:bg-slate-800/50 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-2.5">Employee</th>
                  <th className="py-2.5 px-2.5">Amount Paid</th>
                  <th className="py-2.5 px-2.5">Method</th>
                  <th className="py-2.5 px-2.5">Transaction Ref</th>
                  <th className="py-2.5 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                      No salary payment transactions match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((sp, index) => {
                    const emp = empMap.get(sp.employeeId);
                    const empName = emp?.fullName || sp.employeeName;
                    return (
                      <tr
                        key={sp.id}
                        className="hover:bg-blue-50/30 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-3 font-mono text-slate-500">{index + 1}</td>
                        <td className="py-3 px-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <EmployeeAvatar emp={emp} name={empName} index={index} />
                            <div className="min-w-0">
                              <div className="font-display font-extrabold text-[#0F1F3D] dark:text-white truncate">
                                {empName}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                <span className="font-mono font-semibold text-[#1A85FF]">
                                  {emp?.employeeCode || sp.employeeId}
                                </span>
                                {emp?.department ? ` · ${emp.department}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-2.5">
                          <div className="font-display font-extrabold text-[#0F1F3D] dark:text-white tabular-nums">
                            {formatINR(sp.amountPaid)}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {formatDateDDMMYYYY(sp.paymentDate)}
                          </div>
                        </td>
                        <td className="py-3 px-2.5 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {getPaymentMethodLabel(sp.paymentMethod)}
                        </td>
                        <td className="py-3 px-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {sp.transactionRef || '—'}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              sp.status === 'completed'
                                ? 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-[#FFF3CC] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300'
                            }`}
                          >
                            {sp.status === 'completed' ? 'Completed' : sp.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Report Summary Card */}
        <div className="bg-[#F2F7FF] dark:bg-slate-900 border border-[#DCE8FA] dark:border-slate-800 rounded-3xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0F1F3D] dark:text-white">
            <Info className="w-4 h-4 text-[#1A85FF]" />
            <span>Report Summary</span>
          </div>
          <div className="divide-y divide-blue-100/80 dark:divide-slate-800 text-xs">
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">Total Paid Amount</span>
              <span className="font-display font-extrabold text-[#0F1F3D] dark:text-white tabular-nums">
                {formatINR(paymentSummary.totalPaid)}
              </span>
            </div>
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">Total Transactions</span>
              <span className="font-display font-extrabold text-[#0F1F3D] dark:text-white tabular-nums">
                {paymentSummary.count}
              </span>
            </div>
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">Completed</span>
              <span className="font-display font-extrabold text-[#117A37] dark:text-emerald-400 tabular-nums">
                {paymentSummary.completed}
              </span>
            </div>
            <div className="py-1.5 flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400">Pending / Partial</span>
              <span className="font-display font-extrabold text-[#D97706] dark:text-amber-400 tabular-nums">
                {paymentSummary.pending}
              </span>
            </div>
          </div>
        </div>

        {renderBottomExportBar()}
      </div>
    );
  }

  // =========================================================================
  // SUB-SCREEN: EMPLOYEE SALARY HISTORY & MONTHLY SALARY REGISTER
  // =========================================================================
  const headerTitle =
    screen === 'salary_register' ? 'Monthly Salary Register' : 'Employee Salary History';
  const headerSub =
    screen === 'salary_register'
      ? 'Month-wise employee payroll breakdown & net payable'
      : 'View payroll cycles and salary history for all employees';

  return (
    <div className="space-y-3.5">
      {/* Back Header */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => setScreen('home')}
          aria-label="Back to Reports"
          className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 flex items-center justify-center text-[#0F1F3D] dark:text-white hover:bg-blue-50 shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="w-9 h-9 rounded-xl bg-[#F3ECFF] dark:bg-purple-950/70 text-[#7C3AED] flex items-center justify-center shrink-0">
          <FileText className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h1 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight truncate">
            {headerTitle}
          </h1>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{headerSub}</p>
        </div>
      </div>

      {/* 2-Column Filter Strip */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="relative flex items-center">
          <Calendar className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Select month"
            className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs font-extrabold text-[#0F1F3D] dark:text-white shadow-2xs focus:outline-none truncate cursor-pointer"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatLongMonth(m)}
              </option>
            ))}
            <option value="all">All Months</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
        </div>

        <div className="relative flex items-center">
          <Users className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute left-3" />
          <select
            value={selectedEmployeeId}
            onChange={(e) => setSelectedEmployeeId(e.target.value)}
            aria-label="Filter by employee"
            className="w-full appearance-none pl-8 pr-7 py-2 min-h-[40px] rounded-2xl bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 text-xs font-extrabold text-[#0F1F3D] dark:text-white shadow-2xs focus:outline-none truncate cursor-pointer"
          >
            <option value="all">All Employees</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.employeeCode} — {emp.fullName}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
        </div>
      </div>

      {/* Stacked Employee Payroll Cycle Cards */}
      <div className="space-y-2.5">
        {monthPayrolls.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No payroll cycles generated for {formatLongMonth(selectedMonth)}.
          </div>
        ) : (
          monthPayrolls.map((p, idx) => {
            const emp = empMap.get(p.employeeId);
            const paidAmt = getPayrollPaidAmount(p);
            const pendingAmt = Math.max(0, Math.round((p.netSalary - paidAmt) * 100) / 100);
            const isOpen = expandedPayrollId === p.id;

            return (
              <div
                key={p.id}
                className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_3px_12px_rgba(15,23,42,0.04)]"
              >
                <button
                  type="button"
                  onClick={() => setExpandedPayrollId((prev) => (prev === p.id ? null : p.id))}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-2.5 text-left hover:bg-blue-50/25 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <EmployeeAvatar emp={emp} name={p.employeeName} index={idx} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white truncate">
                          {p.employeeName}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                          Cycle #{p.cycleNumber || 1}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] font-bold text-[#1A85FF]">
                        {emp?.employeeCode || p.employeeId}
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>
                          {formatReadableRange(p.payrollStartDate, p.payrollEndDate, p.month)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-xl font-display font-extrabold text-xs tabular-nums ${
                        pendingAmt <= 0
                          ? 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-[#FFF3CC] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300'
                      }`}
                    >
                      {formatINR(p.netSalary)}
                    </span>
                    <ChevronRight
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        isOpen ? 'rotate-90' : ''
                      }`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 bg-[#F8FBFF] dark:bg-slate-800/40 space-y-2.5 text-xs">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <div className="text-[10px] text-slate-500">Payable Days</div>
                        <div className="font-bold text-[#0F1F3D] dark:text-white tabular-nums">
                          {p.payableWorkingDays} / {p.totalDaysInMonth}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Paid</div>
                        <div className="font-bold text-[#117A37] dark:text-emerald-400 tabular-nums">
                          {formatINR(paidAmt)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Pending</div>
                        <div className="font-bold text-[#D97706] dark:text-amber-400 tabular-nums">
                          {formatINR(pendingAmt)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Status: {getPayrollStatusLabel(p.status)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          generatePayslipPDF(p, emp, settings);
                          notify(`Payslip PDF downloaded for ${p.employeeName}.`, 'success');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1A85FF] text-white text-[11px] font-bold hover:opacity-95"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Download Payslip
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Summary (Month) 4-Tile Card */}
      <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-2.5">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0F1F3D] dark:text-white">
          <FileText className="w-4 h-4 text-[#1A85FF]" />
          <span>Summary ({formatLongMonth(selectedMonth)})</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          <div className="rounded-xl p-2 bg-[#F3F6FB] dark:bg-slate-800 text-center">
            <div className="text-[9px] sm:text-[10px] font-bold text-slate-500 dark:text-slate-400">
              Employees
            </div>
            <div className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white tabular-nums mt-0.5">
              {historySummary.employeesCount}
            </div>
          </div>

          <div className="rounded-xl p-2 bg-[#EAF4FF] dark:bg-blue-950/50 text-center">
            <div className="text-[9px] sm:text-[10px] font-bold text-blue-700 dark:text-blue-300">
              Total Net
            </div>
            <div className="font-display font-extrabold text-[11px] sm:text-sm text-[#0F3D7A] dark:text-blue-200 tabular-nums mt-0.5 truncate">
              {formatINR(historySummary.totalNet)}
            </div>
          </div>

          <div className="rounded-xl p-2 bg-[#E5FAEC] dark:bg-emerald-950/50 text-center">
            <div className="text-[9px] sm:text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              Total Paid
            </div>
            <div className="font-display font-extrabold text-[11px] sm:text-sm text-[#117A37] dark:text-emerald-200 tabular-nums mt-0.5 truncate">
              {formatINR(historySummary.totalPaid)}
            </div>
          </div>

          <div className="rounded-xl p-2 bg-[#FFF0F3] dark:bg-rose-950/50 text-center">
            <div className="text-[9px] sm:text-[10px] font-bold text-rose-700 dark:text-rose-300">
              Pending
            </div>
            <div className="font-display font-extrabold text-[11px] sm:text-sm text-[#BE123C] dark:text-rose-200 tabular-nums mt-0.5 truncate">
              {formatINR(historySummary.totalPending)}
            </div>
          </div>
        </div>
      </div>

      {renderBottomExportBar()}
    </div>
  );
};
