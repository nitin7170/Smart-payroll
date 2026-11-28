import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { AttendanceRecord, Employee } from '../../types/models';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

type HeatmapLevel = 'empty' | 'off' | 'zero' | 'low' | 'mid' | 'high' | 'full';

interface DayCell {
  key: string;
  dayNum: number | null;
  iso: string;
  isToday: boolean;
  isFuture: boolean;
  level: HeatmapLevel;
  rate: number | null;
  present: number;
  halfDay: number;
  absent: number;
  onLeave: number;
  offOrHoliday: number;
  unmarked: number;
  eligibleCount: number;
  recordedCount: number;
}

interface AttendanceHeatmapProps {
  employees: Employee[];
  attendance: AttendanceRecord[];
  weeklyOffDays?: number[];
  todayISO: string;
  onOpenDate: (isoDate: string) => void;
}

function parseISODateParts(iso: string): { year: number; month: number; day: number } {
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    return { year: parts[0], month: parts[1] - 1, day: parts[2] };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function formatReadableDay(iso: string): string {
  const { year, month, day } = parseISODateParts(iso);
  const dt = new Date(Date.UTC(year, month, day));
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getLevelTileClasses(level: HeatmapLevel, isFuture: boolean): string {
  if (isFuture && level === 'empty') {
    return 'bg-slate-50/70 dark:bg-slate-800/25 text-slate-300 dark:text-slate-600 border border-slate-100/80 dark:border-slate-800/60';
  }
  switch (level) {
    case 'full':
      return 'bg-[#15803D] dark:bg-emerald-500 text-white border border-[#15803D] dark:border-emerald-400';
    case 'high':
      return 'bg-[#22C55E] dark:bg-emerald-600 text-white border border-[#22C55E] dark:border-emerald-500';
    case 'mid':
      return 'bg-[#86EFAC] dark:bg-emerald-800/80 text-emerald-950 dark:text-emerald-100 border border-[#6EE7B7] dark:border-emerald-700';
    case 'low':
      return 'bg-[#DCFCE7] dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200 border border-[#BBF7D0] dark:border-emerald-800/80';
    case 'zero':
      return 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800/80';
    case 'off':
      return 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 border border-slate-200/70 dark:border-slate-700/70';
    default:
      return 'bg-[#F6F9FE] dark:bg-slate-800/45 text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-slate-800 hover:bg-blue-50/70 dark:hover:bg-slate-800';
  }
}

export const AttendanceHeatmap: React.FC<AttendanceHeatmapProps> = ({
  employees,
  attendance,
  weeklyOffDays,
  todayISO,
  onOpenDate,
}) => {
  const todayParts = useMemo(() => parseISODateParts(todayISO), [todayISO]);
  const [calYear, setCalYear] = useState(todayParts.year);
  const [calMonth, setCalMonth] = useState(todayParts.month);
  const [selectedISO, setSelectedISO] = useState<string>(todayISO);

  const isCurrentMonth = calYear === todayParts.year && calMonth === todayParts.month;

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  // Month dropdown options (past 12 months through next 2 months)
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
    const nextYear = next.getFullYear();
    const nextMonth = next.getMonth();
    setCalYear(nextYear);
    setCalMonth(nextMonth);
    if (nextYear === todayParts.year && nextMonth === todayParts.month) {
      setSelectedISO(todayISO);
    } else {
      const prefix = `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}`;
      setSelectedISO(`${prefix}-01`);
    }
  };

  const { cells, monthlyAvgRate, trackedDaysCount, fullAttendanceDaysCount } = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;

    const byDate = new Map<string, AttendanceRecord[]>();
    for (const rec of attendance) {
      if (rec.date && rec.date.startsWith(monthPrefix)) {
        const list = byDate.get(rec.date) || [];
        list.push(rec);
        byDate.set(rec.date, list);
      }
    }

    const weeklyOffSet = new Set<number>(
      weeklyOffDays && weeklyOffDays.length > 0 ? weeklyOffDays : [0]
    );

    const built: DayCell[] = [];
    for (let i = 0; i < startWeekday; i++) {
      built.push({
        key: `empty_${i}`,
        dayNum: null,
        iso: '',
        isToday: false,
        isFuture: false,
        level: 'empty',
        rate: null,
        present: 0,
        halfDay: 0,
        absent: 0,
        onLeave: 0,
        offOrHoliday: 0,
        unmarked: 0,
        eligibleCount: 0,
        recordedCount: 0,
      });
    }

    let rateSum = 0;
    let tracked = 0;
    let fullDays = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const isToday = iso === todayISO;
      const isFuture = iso > todayISO;
      const recs = byDate.get(iso) || [];
      const weekday = new Date(calYear, calMonth, d).getDay();

      // Count active employees who had joined on or before this date
      const joinedActiveCount = activeEmployees.filter(
        (e) => !e.joiningDate || e.joiningDate <= iso
      ).length;
      const eligibleCount = Math.max(
        recs.length,
        joinedActiveCount > 0 ? joinedActiveCount : activeEmployees.length
      );

      let present = 0;
      let halfDay = 0;
      let absent = 0;
      let onLeave = 0;
      let offOrHoliday = 0;

      for (const r of recs) {
        if (r.status === 'present') present += 1;
        else if (r.status === 'half_day') halfDay += 1;
        else if (r.status === 'absent') absent += 1;
        else if (
          r.status === 'paid_leave' ||
          r.status === 'medical_leave' ||
          r.status === 'unpaid_leave'
        ) {
          onLeave += 1;
        } else if (r.status === 'weekly_off' || r.status === 'holiday') {
          offOrHoliday += 1;
        }
      }

      const unmarked = Math.max(0, eligibleCount - recs.length);
      let rate: number | null = null;
      let level: HeatmapLevel = 'empty';

      if (recs.length === 0) {
        if (weeklyOffSet.has(weekday) && !isFuture) {
          level = 'off';
        }
      } else if (offOrHoliday === recs.length) {
        level = 'off';
      } else {
        const workingDenom =
          eligibleCount - offOrHoliday > 0
            ? eligibleCount - offOrHoliday
            : Math.max(1, present + halfDay + absent + onLeave);
        const attendedCredits = present + halfDay * 0.5;
        rate = Math.min(100, Math.max(0, Math.round((attendedCredits / workingDenom) * 100)));

        tracked += 1;
        rateSum += rate;
        if (rate >= 95) fullDays += 1;

        if (rate === 0) level = 'zero';
        else if (rate < 50) level = 'low';
        else if (rate < 75) level = 'mid';
        else if (rate < 95) level = 'high';
        else level = 'full';
      }

      built.push({
        key: iso,
        dayNum: d,
        iso,
        isToday,
        isFuture,
        level,
        rate,
        present,
        halfDay,
        absent,
        onLeave,
        offOrHoliday,
        unmarked,
        eligibleCount,
        recordedCount: recs.length,
      });
    }

    return {
      cells: built,
      monthlyAvgRate: tracked > 0 ? Math.round(rateSum / tracked) : null,
      trackedDaysCount: tracked,
      fullAttendanceDaysCount: fullDays,
    };
  }, [calYear, calMonth, attendance, activeEmployees, weeklyOffDays, todayISO]);

  // Resolve active inspected day cell (must belong to currently shown month)
  const selectedCell = useMemo(() => {
    const exact = cells.find((c) => c.iso && c.iso === selectedISO);
    if (exact) return exact;
    const todayMatch = cells.find((c) => c.isToday);
    if (todayMatch) return todayMatch;
    const latestTracked = [...cells].reverse().find((c) => c.rate !== null);
    if (latestTracked) return latestTracked;
    return cells.find((c) => c.dayNum !== null) || null;
  }, [cells, selectedISO]);

  const monthSelectValue = `${calYear}-${calMonth}`;
  const hasCurrentOption = monthOptions.some((o) => o.value === monthSelectValue);

  return (
    <section
      aria-label="Daily attendance rate calendar heatmap"
      className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3.5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5 text-[#1A85FF] shrink-0" />
            <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white truncate">
              Attendance Heatmap
            </h2>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {monthlyAvgRate !== null ? (
              <>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {monthlyAvgRate}% monthly avg
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {trackedDaysCount} tracked {trackedDaysCount === 1 ? 'day' : 'days'}
                </span>
                {fullAttendanceDaysCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {fullAttendanceDaysCount} peak {fullAttendanceDaysCount === 1 ? 'day' : 'days'}
                    </span>
                  </>
                )}
              </>
            ) : (
              <span>Daily staff attendance rate by color intensity</span>
            )}
          </div>
        </div>

        {/* Month Navigation Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => {
                setCalYear(todayParts.year);
                setCalMonth(todayParts.month);
                setSelectedISO(todayISO);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-[#0062E6] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A85FF]"
            >
              Today
            </button>
          )}
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-[#0062E6] dark:hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A85FF]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="relative inline-flex items-center shrink-0">
            <select
              value={monthSelectValue}
              onChange={(e) => {
                const [y, m] = e.target.value.split('-').map(Number);
                if (!Number.isNaN(y) && !Number.isNaN(m)) {
                  setCalYear(y);
                  setCalMonth(m);
                  if (y === todayParts.year && m === todayParts.month) {
                    setSelectedISO(todayISO);
                  } else {
                    setSelectedISO(`${y}-${String(m + 1).padStart(2, '0')}-01`);
                  }
                }
              }}
              aria-label="Select heatmap month"
              className="appearance-none pl-2.5 pr-6 py-1.5 rounded-xl bg-[#E8F3FF] dark:bg-blue-950/70 text-[#0F3D7A] dark:text-blue-200 text-[11px] sm:text-xs font-extrabold border border-[#CBE2FF] dark:border-blue-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A85FF] cursor-pointer whitespace-nowrap"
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
            <ChevronDown className="w-3.5 h-3.5 text-[#1A85FF] pointer-events-none absolute right-2" />
          </div>

          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:text-[#0062E6] dark:hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A85FF]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 7-Column Weekday Headers */}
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

        {/* Calendar Heatmap Grid */}
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((cell) => {
            if (cell.dayNum === null) {
              return <div key={cell.key} className="h-10 sm:h-12" aria-hidden="true" />;
            }

            const isSelected = selectedCell?.iso === cell.iso;
            const tooltip =
              cell.rate !== null
                ? `${formatReadableDay(cell.iso)}: ${cell.rate}% attendance (${cell.present} present${
                    cell.halfDay > 0 ? `, ${cell.halfDay} half day` : ''
                  }${cell.absent > 0 ? `, ${cell.absent} absent` : ''})`
                : cell.level === 'off'
                ? `${formatReadableDay(cell.iso)}: Weekly Off / Holiday`
                : `${formatReadableDay(cell.iso)}: No attendance logged`;

            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setSelectedISO(cell.iso)}
                title={tooltip}
                aria-label={tooltip}
                aria-pressed={isSelected}
                className={`relative h-10 sm:h-12 rounded-xl flex flex-col items-center justify-center leading-tight transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A85FF] ${getLevelTileClasses(
                  cell.level,
                  cell.isFuture
                )} ${
                  isSelected
                    ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 dark:ring-offset-slate-900 z-10'
                    : cell.isToday
                    ? 'ring-2 ring-[#0062E6] dark:ring-sky-400 ring-offset-1 dark:ring-offset-slate-900'
                    : ''
                }`}
              >
                <span className="font-display font-bold text-xs sm:text-sm tabular-nums leading-none">
                  {cell.dayNum}
                </span>
                {cell.rate !== null ? (
                  <span className="mt-0.5 text-[9px] sm:text-[10px] font-mono font-bold tabular-nums leading-none opacity-90">
                    {cell.rate}%
                  </span>
                ) : cell.level === 'off' ? (
                  <span className="mt-0.5 text-[9px] font-semibold leading-none opacity-75">
                    Off
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Heatmap Color Intensity Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" title="0% attendance">
            <span className="w-3 h-3 rounded-sm bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800" />
            <span>0%</span>
          </div>
          <div className="flex items-center gap-1.5" title="Weekly off or holiday">
            <span className="w-3 h-3 rounded-sm bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
            <span>Off</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span>Less</span>
          <div className="flex items-center gap-1" role="img" aria-label="Attendance rate intensity scale from 1% to 100%">
            <span
              title="1–49% attendance"
              className="w-3.5 h-3.5 rounded-sm bg-[#DCFCE7] dark:bg-emerald-950/80 border border-[#BBF7D0] dark:border-emerald-800"
            />
            <span
              title="50–74% attendance"
              className="w-3.5 h-3.5 rounded-sm bg-[#86EFAC] dark:bg-emerald-800/80 border border-[#6EE7B7] dark:border-emerald-700"
            />
            <span
              title="75–94% attendance"
              className="w-3.5 h-3.5 rounded-sm bg-[#22C55E] dark:bg-emerald-600"
            />
            <span
              title="95–100% attendance"
              className="w-3.5 h-3.5 rounded-sm bg-[#15803D] dark:bg-emerald-500"
            />
          </div>
          <span>More</span>
        </div>
      </div>

      {/* Selected Day Detail Strip (Clean Hairline Divider — No Nested Card) */}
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
              {selectedCell.rate !== null ? (
                <span
                  className={`font-mono font-extrabold text-xs sm:text-sm tabular-nums ${
                    selectedCell.rate >= 75
                      ? 'text-[#15803D] dark:text-emerald-400'
                      : selectedCell.rate >= 50
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {selectedCell.rate}% Attendance
                </span>
              ) : selectedCell.level === 'off' ? (
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Weekly Off / Holiday
                </span>
              ) : (
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                  No attendance recorded
                </span>
              )}
            </div>

            {selectedCell.recordedCount > 0 ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                <span>
                  Present:{' '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {selectedCell.present}
                  </strong>
                </span>
                {selectedCell.halfDay > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Half Day:{' '}
                      <strong className="text-amber-700 dark:text-amber-400">
                        {selectedCell.halfDay}
                      </strong>
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  Absent:{' '}
                  <strong className="text-rose-700 dark:text-rose-400">
                    {selectedCell.absent}
                  </strong>
                </span>
                {selectedCell.onLeave > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Leave: <strong>{selectedCell.onLeave}</strong>
                    </span>
                  </>
                )}
                {selectedCell.unmarked > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Unmarked: <strong>{selectedCell.unmarked}</strong>
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {activeEmployees.length === 0
                  ? 'Add active employees to begin tracking daily attendance rates.'
                  : selectedCell.isFuture
                  ? 'Upcoming date — attendance can be logged once the day arrives.'
                  : `0 of ${selectedCell.eligibleCount} active staff marked on this date.`}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenDate(selectedCell.iso)}
            className="self-start sm:self-center inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#E8F3FF] dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-950 text-[#0062E6] dark:text-sky-300 text-xs font-extrabold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A85FF]"
          >
            <span>{selectedCell.recordedCount > 0 ? 'View Day' : 'Mark Attendance'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );
};
