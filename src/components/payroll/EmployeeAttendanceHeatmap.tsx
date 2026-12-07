import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, Employee, PublicHoliday } from '../../types/models';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_NAMES = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

type EmployeeTileKind =
  | 'present'
  | 'present_late'
  | 'half_day'
  | 'paid_leave'
  | 'medical_leave'
  | 'absent'
  | 'off'
  | 'holiday'
  | 'unmarked';

interface EmployeeDayCell {
  key: string;
  dayNum: number | null;
  monthShort: string;
  showMonthTag: boolean;
  iso: string;
  isToday: boolean;
  isFuture: boolean;
  inCycle: boolean;
  kind: EmployeeTileKind;
  shortTag: string;
  statusLabel: string;
  record: AttendanceRecord | null;
  holidayName?: string;
}

interface EmployeeAttendanceHeatmapProps {
  employee: Employee;
  attendance: AttendanceRecord[];
  cycleStart: string;
  cycleEnd: string;
  weeklyOffDays?: number[];
  publicHolidays?: PublicHoliday[];
  todayISO: string;
  onOpenDate: (isoDate: string) => void;
}

interface EmployeeMiniHeatStripProps {
  employee: Employee;
  attendance: AttendanceRecord[];
  cycleStart: string;
  cycleEnd: string;
  weeklyOffDays?: number[];
  publicHolidays?: PublicHoliday[];
  todayISO: string;
}

function parseISOParts(iso: string): { year: number; month: number; day: number } {
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    return { year: parts[0], month: parts[1] - 1, day: parts[2] };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function formatReadableDay(iso: string): string {
  const { year, month, day } = parseISOParts(iso);
  const dt = new Date(Date.UTC(year, month, day));
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatTime12Hr(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return '';
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return hhmm;
  const suffix = hRaw >= 12 ? 'PM' : 'AM';
  const hr12 = hRaw % 12 || 12;
  return `${hr12}:${String(mRaw).padStart(2, '0')} ${suffix}`;
}

function resolveEmployeeWeeklyOffSet(employee: Employee, fallbackWeeklyOffDays?: number[]): Set<number> {
  const empOff = (employee.weeklyOff || '').trim().toLowerCase();
  const idx = WEEKDAY_NAMES.indexOf(empOff as (typeof WEEKDAY_NAMES)[number]);
  if (idx >= 0) return new Set<number>([idx]);
  if (fallbackWeeklyOffDays && fallbackWeeklyOffDays.length > 0) {
    return new Set<number>(fallbackWeeklyOffDays);
  }
  return new Set<number>([0]);
}

function classifyDay(
  rec: AttendanceRecord | null,
  weekday: number,
  weeklyOffSet: Set<number>,
  holidayName: string | undefined,
  isFuture: boolean
): { kind: EmployeeTileKind; shortTag: string; statusLabel: string } {
  if (rec) {
    const st: AttendanceStatus = rec.status;
    if (st === 'present') {
      if (rec.isLate) {
        return { kind: 'present_late', shortTag: 'P·L', statusLabel: 'Present (Late)' };
      }
      return { kind: 'present', shortTag: 'P', statusLabel: 'Present' };
    }
    if (st === 'half_day') {
      return { kind: 'half_day', shortTag: 'HD', statusLabel: 'Half Day' };
    }
    if (st === 'absent') {
      return { kind: 'absent', shortTag: 'A', statusLabel: 'Absent' };
    }
    if (st === 'unpaid_leave') {
      return { kind: 'absent', shortTag: 'LWP', statusLabel: 'Leave Without Pay' };
    }
    if (st === 'medical_leave' || st === 'sick_leave') {
      return {
        kind: 'medical_leave',
        shortTag: st === 'sick_leave' ? 'SL' : 'ML',
        statusLabel: st === 'sick_leave' ? 'Sick Leave' : 'Medical Leave',
      };
    }
    if (st === 'paid_leave' || st === 'casual_leave' || st === 'earned_leave') {
      const shortTag = st === 'casual_leave' ? 'CL' : st === 'earned_leave' ? 'EL' : 'PL';
      const statusLabel =
        st === 'casual_leave'
          ? 'Casual Leave'
          : st === 'earned_leave'
          ? 'Earned Leave'
          : 'Paid Leave';
      return { kind: 'paid_leave', shortTag, statusLabel };
    }
    if (st === 'holiday') {
      return { kind: 'holiday', shortTag: 'Hol', statusLabel: holidayName || 'Public Holiday' };
    }
    if (st === 'weekly_off') {
      return { kind: 'off', shortTag: 'Off', statusLabel: 'Weekly Off' };
    }
  }

  if (holidayName) {
    return { kind: 'holiday', shortTag: 'Hol', statusLabel: holidayName };
  }
  if (weeklyOffSet.has(weekday)) {
    return { kind: 'off', shortTag: 'Off', statusLabel: 'Weekly Off' };
  }
  return {
    kind: 'unmarked',
    shortTag: isFuture ? '' : '—',
    statusLabel: isFuture ? 'Upcoming' : 'Unmarked',
  };
}

function getTileClasses(kind: EmployeeTileKind, isFuture: boolean): string {
  if (isFuture && kind === 'unmarked') {
    return 'bg-slate-50/70 dark:bg-slate-800/25 text-slate-300 dark:text-slate-600 border border-slate-100/80 dark:border-slate-800/60';
  }
  switch (kind) {
    case 'present':
      return 'bg-[#15803D] dark:bg-emerald-500 text-white border border-[#15803D] dark:border-emerald-400';
    case 'present_late':
      return 'bg-[#22C55E] dark:bg-emerald-600 text-white border border-[#22C55E] dark:border-emerald-500';
    case 'half_day':
      return 'bg-[#FEF08A] dark:bg-amber-900/70 text-amber-950 dark:text-amber-100 border border-[#FDE047] dark:border-amber-700';
    case 'paid_leave':
      return 'bg-[#DBEAFE] dark:bg-blue-950/70 text-blue-900 dark:text-blue-200 border border-[#BFDBFE] dark:border-blue-800';
    case 'medical_leave':
      return 'bg-[#CCFBF1] dark:bg-teal-950/70 text-teal-900 dark:text-teal-200 border border-[#99F6E4] dark:border-teal-800';
    case 'absent':
      return 'bg-rose-100 dark:bg-rose-950/75 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-800';
    case 'holiday':
      return 'bg-[#F3E8FF] dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-800/80';
    case 'off':
      return 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700/70';
    default:
      return 'bg-[#F6F9FE] dark:bg-slate-800/45 text-slate-500 dark:text-slate-400 border border-dashed border-slate-200/90 dark:border-slate-700/70 hover:bg-blue-50/70';
  }
}

function getMiniBarColor(kind: EmployeeTileKind, isFuture: boolean): string {
  if (isFuture && kind === 'unmarked') return 'bg-slate-100 dark:bg-slate-800/50';
  switch (kind) {
    case 'present':
      return 'bg-[#15803D] dark:bg-emerald-500';
    case 'present_late':
      return 'bg-[#22C55E] dark:bg-emerald-400';
    case 'half_day':
      return 'bg-amber-400 dark:bg-amber-500';
    case 'paid_leave':
      return 'bg-blue-400 dark:bg-blue-500';
    case 'medical_leave':
      return 'bg-teal-400 dark:bg-teal-500';
    case 'absent':
      return 'bg-rose-500 dark:bg-rose-500';
    case 'holiday':
      return 'bg-purple-300 dark:bg-purple-700';
    case 'off':
      return 'bg-slate-200 dark:bg-slate-700';
    default:
      return 'bg-slate-200/70 dark:bg-slate-800';
  }
}

export const EmployeeMiniHeatStrip: React.FC<EmployeeMiniHeatStripProps> = ({
  employee,
  attendance,
  cycleStart,
  cycleEnd,
  weeklyOffDays,
  publicHolidays,
  todayISO,
}) => {
  const days = useMemo(() => {
    const startP = parseISOParts(cycleStart);
    const endP = parseISOParts(cycleEnd);
    const startUtc = Date.UTC(startP.year, startP.month, startP.day);
    const endUtc = Date.UTC(endP.year, endP.month, endP.day);
    const total = Math.min(35, Math.max(1, Math.round((endUtc - startUtc) / 86400000) + 1));

    const recMap = new Map<string, AttendanceRecord>();
    for (const r of attendance) {
      if (r.employeeId === employee.id && r.date >= cycleStart && r.date <= cycleEnd) {
        recMap.set(r.date.slice(0, 10), r);
      }
    }

    const holidayMap = new Map<string, string>();
    (publicHolidays || []).forEach((h) => {
      if (h.date) holidayMap.set(h.date.slice(0, 10), h.name);
    });

    const weeklyOffSet = resolveEmployeeWeeklyOffSet(employee, weeklyOffDays);
    const out: { iso: string; kind: EmployeeTileKind; isFuture: boolean; label: string }[] = [];

    for (let i = 0; i < total; i++) {
      const dt = new Date(startUtc + i * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const isFuture = iso > todayISO;
      const rec = recMap.get(iso) || null;
      const info = classifyDay(rec, dt.getUTCDay(), weeklyOffSet, holidayMap.get(iso), isFuture);
      out.push({ iso, kind: info.kind, isFuture, label: `${iso}: ${info.statusLabel}` });
    }
    return out;
  }, [employee, attendance, cycleStart, cycleEnd, weeklyOffDays, publicHolidays, todayISO]);

  return (
    <div
      className="flex items-center gap-[2px] mt-1.5 max-w-[180px] sm:max-w-[210px]"
      aria-label={`${employee.fullName} cycle attendance heat strip`}
    >
      {days.map((d) => (
        <span
          key={d.iso}
          title={d.label}
          className={`flex-1 h-2 rounded-[2px] ${getMiniBarColor(d.kind, d.isFuture)}`}
        />
      ))}
    </div>
  );
};

export const EmployeeAttendanceHeatmap: React.FC<EmployeeAttendanceHeatmapProps> = ({
  employee,
  attendance,
  cycleStart,
  cycleEnd,
  weeklyOffDays,
  publicHolidays,
  todayISO,
  onOpenDate,
}) => {
  const startParts = useMemo(() => parseISOParts(cycleStart), [cycleStart]);
  const todayParts = useMemo(() => parseISOParts(todayISO), [todayISO]);

  const [viewMode, setViewMode] = useState<'cycle' | 'month'>('cycle');
  const [calYear, setCalYear] = useState(startParts.year);
  const [calMonth, setCalMonth] = useState(startParts.month);
  const [selectedISO, setSelectedISO] = useState<string>(
    todayISO >= cycleStart && todayISO <= cycleEnd ? todayISO : cycleStart
  );

  // Keep synced when switching employee or salary cycle
  useEffect(() => {
    const p = parseISOParts(cycleStart);
    setCalYear(p.year);
    setCalMonth(p.month);
    setViewMode('cycle');
    setSelectedISO(todayISO >= cycleStart && todayISO <= cycleEnd ? todayISO : cycleStart);
  }, [employee.id, cycleStart, cycleEnd, todayISO]);

  const empRecMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of attendance) {
      if (r.employeeId === employee.id && r.date) {
        map.set(r.date.slice(0, 10), r);
      }
    }
    return map;
  }, [attendance, employee.id]);

  const holidayMap = useMemo(() => {
    const map = new Map<string, string>();
    (publicHolidays || []).forEach((h) => {
      if (h.date) map.set(h.date.slice(0, 10), h.name);
    });
    return map;
  }, [publicHolidays]);

  const weeklyOffSet = useMemo(
    () => resolveEmployeeWeeklyOffSet(employee, weeklyOffDays),
    [employee, weeklyOffDays]
  );

  const monthOptions = useMemo(() => {
    const opts: { value: string; label: string; year: number; month: number }[] = [];
    for (let offset = -12; offset <= 2; offset++) {
      const d = new Date(todayParts.year, todayParts.month + offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      opts.push({
        value: `${y}-${m}`,
        label: d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        year: y,
        month: m,
      });
    }
    return opts;
  }, [todayParts.year, todayParts.month]);

  const shiftMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    const nextY = next.getFullYear();
    const nextM = next.getMonth();
    setCalYear(nextY);
    setCalMonth(nextM);
    setSelectedISO(`${nextY}-${String(nextM + 1).padStart(2, '0')}-01`);
  };

  const { cells, stats } = useMemo(() => {
    const built: EmployeeDayCell[] = [];
    let present = 0;
    let late = 0;
    let halfDay = 0;
    let absent = 0;
    let leave = 0;
    let workingLogged = 0;

    const pushDay = (iso: string, dt: Date, prevMonth: number | null) => {
      const dayNum = dt.getUTCDate();
      const curMonth = dt.getUTCMonth();
      const monthShort = dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      const isToday = iso === todayISO;
      const isFuture = iso > todayISO;
      const inCycle = iso >= cycleStart && iso <= cycleEnd;
      const rec = empRecMap.get(iso) || null;
      const holidayName = holidayMap.get(iso);
      const info = classifyDay(rec, dt.getUTCDay(), weeklyOffSet, holidayName, isFuture);

      if (info.kind === 'present' || info.kind === 'present_late') {
        present += 1;
        if (info.kind === 'present_late') late += 1;
        workingLogged += 1;
      } else if (info.kind === 'half_day') {
        halfDay += 1;
        workingLogged += 1;
      } else if (info.kind === 'absent') {
        absent += 1;
        workingLogged += 1;
      } else if (info.kind === 'paid_leave' || info.kind === 'medical_leave') {
        leave += 1;
        workingLogged += 1;
      }

      built.push({
        key: iso,
        dayNum,
        monthShort,
        showMonthTag: viewMode === 'cycle' && (prevMonth === null || prevMonth !== curMonth),
        iso,
        isToday,
        isFuture,
        inCycle,
        kind: info.kind,
        shortTag: info.shortTag,
        statusLabel: info.statusLabel,
        record: rec,
        holidayName,
      });
    };

    if (viewMode === 'cycle') {
      const sp = parseISOParts(cycleStart);
      const ep = parseISOParts(cycleEnd);
      const startUtc = Date.UTC(sp.year, sp.month, sp.day);
      const endUtc = Date.UTC(ep.year, ep.month, ep.day);
      const startWeekday = new Date(startUtc).getUTCDay();

      for (let i = 0; i < startWeekday; i++) {
        built.push({
          key: `pad_${i}`,
          dayNum: null,
          monthShort: '',
          showMonthTag: false,
          iso: '',
          isToday: false,
          isFuture: false,
          inCycle: false,
          kind: 'unmarked',
          shortTag: '',
          statusLabel: '',
          record: null,
        });
      }

      const totalDays = Math.min(35, Math.max(1, Math.round((endUtc - startUtc) / 86400000) + 1));
      let prevMonth: number | null = null;
      for (let i = 0; i < totalDays; i++) {
        const dt = new Date(startUtc + i * 86400000);
        const iso = dt.toISOString().slice(0, 10);
        pushDay(iso, dt, prevMonth);
        prevMonth = dt.getUTCMonth();
      }
    } else {
      const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
      const startWeekday = firstDay.getUTCDay();
      const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();

      for (let i = 0; i < startWeekday; i++) {
        built.push({
          key: `pad_${i}`,
          dayNum: null,
          monthShort: '',
          showMonthTag: false,
          iso: '',
          isToday: false,
          isFuture: false,
          inCycle: false,
          kind: 'unmarked',
          shortTag: '',
          statusLabel: '',
          record: null,
        });
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(Date.UTC(calYear, calMonth, d));
        const iso = dt.toISOString().slice(0, 10);
        pushDay(iso, dt, calMonth);
      }
    }

    const attendancePct =
      workingLogged > 0
        ? Math.min(100, Math.round(((present + halfDay * 0.5) / workingLogged) * 100))
        : null;

    return {
      cells: built,
      stats: { present, late, halfDay, absent, leave, workingLogged, attendancePct },
    };
  }, [viewMode, cycleStart, cycleEnd, calYear, calMonth, empRecMap, holidayMap, weeklyOffSet, todayISO]);

  const selectedCell = useMemo(() => {
    const exact = cells.find((c) => c.iso && c.iso === selectedISO);
    if (exact) return exact;
    const todayCell = cells.find((c) => c.isToday);
    if (todayCell) return todayCell;
    const lastLogged = [...cells].reverse().find((c) => c.record !== null);
    if (lastLogged) return lastLogged;
    return cells.find((c) => c.dayNum !== null) || null;
  }, [cells, selectedISO]);

  const firstName = employee.fullName.trim().split(/\s+/)[0] || employee.fullName;
  const monthSelectValue = `${calYear}-${calMonth}`;
  const hasCurrentOption = monthOptions.some((o) => o.value === monthSelectValue);

  return (
    <section
      aria-label={`${employee.fullName} attendance heatmap`}
      className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3.5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5 text-[#1A85FF] shrink-0" />
            <h3 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white truncate">
              {firstName}&apos;s Attendance Heatmap
            </h3>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.attendancePct !== null ? (
              <>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {stats.attendancePct}% presence
                </span>
                <span aria-hidden="true">·</span>
                <span>{stats.present}P</span>
                {stats.halfDay > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-400">{stats.halfDay} HD</span>
                  </>
                )}
                {stats.absent > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-600 dark:text-rose-400">{stats.absent}A</span>
                  </>
                )}
                {stats.late > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{stats.late} late</span>
                  </>
                )}
              </>
            ) : (
              <span>No attendance marked in this {viewMode === 'cycle' ? 'salary cycle' : 'month'} yet</span>
            )}
          </div>
        </div>

        {/* Cycle / Month View Toggle + Month Picker */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('cycle')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition ${
                viewMode === 'cycle'
                  ? 'bg-white dark:bg-slate-900 text-[#0062E6] dark:text-sky-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Cycle
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition ${
                viewMode === 'month'
                  ? 'bg-white dark:bg-slate-900 text-[#0062E6] dark:text-sky-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Month
            </button>
          </div>

          {viewMode === 'month' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-[#0062E6] flex items-center justify-center"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <div className="relative inline-flex items-center">
                <select
                  value={monthSelectValue}
                  onChange={(e) => {
                    const [y, m] = e.target.value.split('-').map(Number);
                    if (!Number.isNaN(y) && !Number.isNaN(m)) {
                      setCalYear(y);
                      setCalMonth(m);
                      setSelectedISO(`${y}-${String(m + 1).padStart(2, '0')}-01`);
                    }
                  }}
                  aria-label="Select employee heatmap month"
                  className="appearance-none pl-2 pr-5 py-1 rounded-xl bg-[#E8F3FF] dark:bg-blue-950/70 text-[#0F3D7A] dark:text-blue-200 text-[11px] font-extrabold border border-[#CBE2FF] dark:border-blue-800/60 cursor-pointer"
                >
                  {!hasCurrentOption && (
                    <option value={monthSelectValue}>
                      {new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
                        month: 'short',
                        year: 'numeric',
                      })}
                    </option>
                  )}
                  {monthOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-[#1A85FF] pointer-events-none absolute right-1.5" />
              </div>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-[#0062E6] flex items-center justify-center"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 7-Column Weekday Headers + Calendar Grid */}
      <div>
        <div className="grid grid-cols-7 gap-1.5 text-center mb-1.5">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((cell) => {
            if (cell.dayNum === null) {
              return <div key={cell.key} className="h-10 sm:h-11" aria-hidden="true" />;
            }

            const isSelected = selectedCell?.iso === cell.iso;
            const tooltip = `${formatReadableDay(cell.iso)}: ${cell.statusLabel}${
              cell.record?.checkInTime ? ` (${formatTime12Hr(cell.record.checkInTime)})` : ''
            }`;

            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setSelectedISO(cell.iso)}
                title={tooltip}
                aria-label={tooltip}
                aria-pressed={isSelected}
                className={`relative h-10 sm:h-11 rounded-xl flex flex-col items-center justify-center leading-tight transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A85FF] ${getTileClasses(
                  cell.kind,
                  cell.isFuture
                )} ${
                  isSelected
                    ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 dark:ring-offset-slate-900 z-10'
                    : cell.isToday
                    ? 'ring-2 ring-[#0062E6] dark:ring-sky-400 ring-offset-1 dark:ring-offset-slate-900'
                    : ''
                } ${viewMode === 'month' && !cell.inCycle ? 'opacity-60' : ''}`}
              >
                {cell.kind === 'present_late' && (
                  <span
                    className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-300"
                    aria-hidden="true"
                  />
                )}
                <span className="font-display font-bold text-[11px] sm:text-xs tabular-nums leading-none">
                  {cell.showMonthTag ? `${cell.monthShort} ${cell.dayNum}` : cell.dayNum}
                </span>
                {cell.shortTag && (
                  <span className="mt-0.5 text-[9px] font-mono font-bold leading-none opacity-90">
                    {cell.shortTag}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#15803D] dark:bg-emerald-500" />
            Present
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#22C55E] dark:bg-emerald-600" />
            Late
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#FEF08A] border border-[#FDE047]" />
            Half Day
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#DBEAFE] border border-[#BFDBFE]" />
            Leave
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-100 border border-rose-300" />
            Absent
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-100 border border-slate-200" />
            Off
          </span>
        </div>
      </div>

      {/* Selected Day Detail Strip */}
      {selectedCell && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display font-extrabold text-xs sm:text-sm text-[#0F1F3D] dark:text-white">
                {formatReadableDay(selectedCell.iso)}
              </span>
              {selectedCell.isToday && (
                <span className="text-[11px] font-bold text-[#0062E6] dark:text-sky-400">
                  · Today
                </span>
              )}
              <span
                className={`text-xs font-extrabold ${
                  selectedCell.kind === 'present' || selectedCell.kind === 'present_late'
                    ? 'text-[#15803D] dark:text-emerald-400'
                    : selectedCell.kind === 'half_day'
                    ? 'text-amber-700 dark:text-amber-400'
                    : selectedCell.kind === 'absent'
                    ? 'text-rose-700 dark:text-rose-400'
                    : selectedCell.kind === 'paid_leave' || selectedCell.kind === 'medical_leave'
                    ? 'text-blue-700 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {selectedCell.statusLabel}
              </span>
            </div>

            {selectedCell.record ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                {selectedCell.record.checkInTime && (
                  <span>
                    In: <strong>{formatTime12Hr(selectedCell.record.checkInTime)}</strong>
                  </span>
                )}
                {selectedCell.record.checkOutTime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Out: <strong>{formatTime12Hr(selectedCell.record.checkOutTime)}</strong>
                    </span>
                  </>
                )}
                {selectedCell.record.workHours > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong>{selectedCell.record.workHours.toFixed(1)}h</strong>
                    </span>
                  </>
                )}
                {selectedCell.record.isLate && selectedCell.record.lateMinutes > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-400 font-semibold">
                      Late {selectedCell.record.lateMinutes}m
                    </span>
                  </>
                )}
                {selectedCell.record.overtimeHours > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      OT +{selectedCell.record.overtimeHours.toFixed(1)}h
                    </span>
                  </>
                )}
                {selectedCell.record.method && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase text-[10px] font-bold text-slate-400">
                      {selectedCell.record.method}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {selectedCell.kind === 'off'
                  ? `Scheduled weekly off (${employee.weeklyOff || 'Sunday'}).`
                  : selectedCell.kind === 'holiday'
                  ? `Public holiday: ${selectedCell.holidayName || 'Holiday'}.`
                  : selectedCell.isFuture
                  ? 'Upcoming date in cycle.'
                  : 'Unmarked — never auto-counted as absent.'}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenDate(selectedCell.iso)}
            className="self-start sm:self-center inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#E8F3FF] dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-950 text-[#0062E6] dark:text-sky-300 text-xs font-extrabold transition-colors whitespace-nowrap shrink-0"
          >
            <span>{selectedCell.record ? 'View Day' : 'Mark Day'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );
};
