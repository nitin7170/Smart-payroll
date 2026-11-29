import React, { useMemo } from 'react';
import { Award, ChevronRight, Flame } from 'lucide-react';
import type { AttendanceRecord, BusinessSettings, Employee } from '../../types/models';
import { computePunctualityLeaderboard } from '../../services/punctualityService';
import { formatINR } from '../../utils/calculations';

interface PunctualityLeaderboardCardProps {
  employees: Employee[];
  attendance: AttendanceRecord[];
  settings: BusinessSettings;
  todayISO: string;
  onOpenEmployeePayroll: (employeeId: string) => void;
  onOpenSettings?: () => void;
}

export const PunctualityLeaderboardCard: React.FC<PunctualityLeaderboardCardProps> = ({
  employees,
  attendance,
  settings,
  todayISO,
  onOpenEmployeePayroll,
  onOpenSettings,
}) => {
  const summary = useMemo(
    () =>
      computePunctualityLeaderboard({
        employees,
        attendance,
        settings,
        todayISO,
      }),
    [employees, attendance, settings, todayISO]
  );

  return (
    <section
      aria-label="Punctuality Streaks and Perfect Attendance Bonus"
      className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3"
    >
      <div className="space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white leading-tight truncate">
                Punctuality &amp; Bonus Streaks
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                {summary.monthLabel} · {summary.eligibleCount} eligible for{' '}
                {formatINR(summary.bonusAmount)} bonus
              </p>
            </div>
          </div>
          {summary.topStreakDays > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#D97706] dark:text-amber-400 tabular-nums shrink-0">
              <Flame className="w-3.5 h-3.5" />
              <span>{summary.topStreakDays}d best</span>
            </span>
          )}
        </div>

        {/* Leaderboard Rows */}
        {summary.rows.length === 0 ? (
          <div className="py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
            Mark daily attendance to start tracking on-time streaks and bonus eligibility.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {summary.rows.slice(0, 5).map((row) => (
              <button
                key={row.employee.id}
                type="button"
                onClick={() => onOpenEmployeePayroll(row.employee.id)}
                className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-1 -mx-1 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0F1F3D] dark:text-white truncate">
                    {row.employee.fullName}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {row.monthlyTrackedWorkingDays > 0
                      ? `${row.punctualityScorePct}% score · ${row.monthlyOnTimeDays} on-time · ${row.streakStatusLabel}`
                      : 'No logs this month'}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <div className="text-right">
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-extrabold ${
                        row.currentOnTimeStreak >= 5
                          ? 'text-[#D97706] dark:text-amber-400'
                          : 'text-[#0F1F3D] dark:text-slate-200'
                      }`}
                    >
                      {row.currentOnTimeStreak > 0 && <Flame className="w-3 h-3" />}
                      <span>{row.currentOnTimeStreak}d streak</span>
                    </div>
                    {row.isPerfectAttendanceEligible && summary.bonusAmount > 0 && (
                      <div className="text-[10px] font-bold text-[#117A37] dark:text-emerald-400">
                        +{formatINR(summary.bonusAmount)} bonus
                      </div>
                    )}
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer Note */}
      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>Zero late/absent/half-day unlocks monthly bonus</span>
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="font-bold text-[#1A85FF] hover:underline shrink-0"
          >
            Set Bonus
          </button>
        )}
      </div>
    </section>
  );
};
