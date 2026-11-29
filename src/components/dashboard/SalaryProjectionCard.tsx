import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  BusinessSettings,
  Employee,
  PayrollRecord,
  SalaryAdvance,
} from '../../types/models';
import { dayNameToIndex, formatINR } from '../../utils/calculations';

interface SalaryProjectionCardProps {
  employees: Employee[];
  advances: SalaryAdvance[];
  payrolls: PayrollRecord[];
  settings: BusinessSettings;
  todayISO: string;
  currentMonthPayrollCost: number;
  onOpenPayroll: () => void;
  onOpenEmployee: (query: string) => void;
}

interface EmployeeProjectionRow {
  employee: Employee;
  contractType: 'monthly' | 'daily';
  scheduledWorkingDays: number;
  proratedDays: number;
  baseProjectedGross: number;
  estimatedOvertime: number;
  projectedAdvanceRecovery: number;
  projectedNetOutflow: number;
  contractNote: string;
}

interface DepartmentProjectionRow {
  department: string;
  staffCount: number;
  projectedGross: number;
  sharePct: number;
}

function getUpcomingMonthInfo(todayISO: string) {
  const parts = todayISO.slice(0, 7).split('-').map(Number);
  const baseYear = parts[0] && !Number.isNaN(parts[0]) ? parts[0] : new Date().getFullYear();
  const baseMonth = parts[1] && !Number.isNaN(parts[1]) ? parts[1] : new Date().getMonth() + 1;

  const year = baseMonth === 12 ? baseYear + 1 : baseYear;
  const month = baseMonth === 12 ? 1 : baseMonth + 1; // 1-based
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getDate();
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const startISO = `${monthPrefix}-01`;
  const endISO = `${monthPrefix}-${String(daysInMonth).padStart(2, '0')}`;
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const shortLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return { year, month, daysInMonth, monthPrefix, startISO, endISO, label, shortLabel };
}

function countScheduledWorkingDays(params: {
  year: number;
  month: number; // 1-based
  startDay: number;
  endDay: number;
  weeklyOffIndexes: Set<number>;
  holidayDates: Set<string>;
}): number {
  const { year, month, startDay, endDay, weeklyOffIndexes, holidayDates } = params;
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  let working = 0;

  for (let d = startDay; d <= endDay; d++) {
    const weekday = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    const iso = `${prefix}-${String(d).padStart(2, '0')}`;
    if (!weeklyOffIndexes.has(weekday) && !holidayDates.has(iso)) {
      working += 1;
    }
  }
  return working;
}

export const SalaryProjectionCard: React.FC<SalaryProjectionCardProps> = ({
  employees,
  advances,
  payrolls,
  settings,
  todayISO,
  currentMonthPayrollCost,
  onOpenPayroll,
  onOpenEmployee,
}) => {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [breakdownTab, setBreakdownTab] = useState<'departments' | 'employees'>('departments');
  const [includeOvertimeEstimate, setIncludeOvertimeEstimate] = useState(false);

  const projection = useMemo(() => {
    const upcoming = getUpcomingMonthInfo(todayISO);
    const activeEmployees = employees.filter((e) => e.status === 'active');

    const defaultWeeklyOffs =
      settings.weeklyOffDays && settings.weeklyOffDays.length > 0 ? settings.weeklyOffDays : [0];

    const holidayDates = new Set(
      (settings.publicHolidays || [])
        .map((h) => h.date?.slice(0, 10))
        .filter((d): d is string => Boolean(d && d.startsWith(upcoming.monthPrefix)))
    );

    // Recent overtime average per employee from up to last 3 saved payrolls
    const overtimeByEmp = new Map<string, number>();
    if (settings.overtimeEnabled) {
      const grouped = new Map<string, PayrollRecord[]>();
      for (const p of payrolls) {
        const list = grouped.get(p.employeeId) || [];
        list.push(p);
        grouped.set(p.employeeId, list);
      }
      for (const [empId, list] of grouped.entries()) {
        const recent = [...list]
          .sort((a, b) => (b.payrollEndDate || b.month).localeCompare(a.payrollEndDate || a.month))
          .slice(0, 3);
        const avgOt =
          recent.length > 0
            ? recent.reduce((sum, r) => sum + Math.max(0, r.overtimePay || 0), 0) / recent.length
            : 0;
        if (avgOt > 0) {
          overtimeByEmp.set(empId, Math.round(avgOt * 100) / 100);
        }
      }
    }

    // Active advances scheduled recovery per employee
    const recoveryByEmp = new Map<string, number>();
    for (const adv of advances) {
      if (adv.status !== 'active' || adv.outstandingBalance <= 0) continue;
      const scheduled =
        adv.monthlyRecoveryAmount > 0
          ? Math.min(adv.monthlyRecoveryAmount, adv.outstandingBalance)
          : adv.outstandingBalance;
      recoveryByEmp.set(
        adv.employeeId,
        Math.round(((recoveryByEmp.get(adv.employeeId) || 0) + scheduled) * 100) / 100
      );
    }

    const rows: EmployeeProjectionRow[] = [];
    let salariedCount = 0;
    let dailyWageCount = 0;
    let totalBaseGross = 0;
    let totalEstimatedOvertime = 0;
    let totalAdvanceRecovery = 0;
    let totalNetOutflow = 0;

    for (const emp of activeEmployees) {
      // Skip employees whose joining date is after the upcoming month ends
      const joinISO = emp.joiningDate ? emp.joiningDate.slice(0, 10) : '';
      if (joinISO && joinISO > upcoming.endISO) continue;

      let startDay = 1;
      if (joinISO && joinISO > upcoming.startISO && joinISO <= upcoming.endISO) {
        const parsedDay = Number(joinISO.slice(8, 10));
        if (!Number.isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= upcoming.daysInMonth) {
          startDay = parsedDay;
        }
      }
      const proratedDays = upcoming.daysInMonth - startDay + 1;

      const empOffIdx = emp.weeklyOff ? dayNameToIndex(emp.weeklyOff) : -1;
      const weeklyOffIndexes = new Set<number>(
        empOffIdx >= 0 ? [empOffIdx] : defaultWeeklyOffs
      );

      const scheduledWorkingDays = countScheduledWorkingDays({
        year: upcoming.year,
        month: upcoming.month,
        startDay,
        endDay: upcoming.daysInMonth,
        weeklyOffIndexes,
        holidayDates,
      });

      const isSalaried = (emp.monthlySalary || 0) > 0;
      const contractType: 'monthly' | 'daily' = isSalaried ? 'monthly' : 'daily';

      let baseProjectedGross = 0;
      let contractNote = '';

      if (isSalaried) {
        salariedCount += 1;
        const factor = proratedDays / upcoming.daysInMonth;
        baseProjectedGross = Math.round(emp.monthlySalary * factor * 100) / 100;
        contractNote =
          proratedDays < upcoming.daysInMonth
            ? `${formatINR(emp.monthlySalary)}/mo · pro-rated ${proratedDays}d`
            : `${formatINR(emp.monthlySalary)}/mo · ${emp.workingHours || 8}h shift`;
      } else {
        dailyWageCount += 1;
        const rate = Math.max(0, emp.dailyWage || 0);
        baseProjectedGross = Math.round(rate * scheduledWorkingDays * 100) / 100;
        contractNote = `${formatINR(rate)}/day × ${scheduledWorkingDays} working days`;
      }

      const estimatedOvertime = overtimeByEmp.get(emp.id) || 0;
      const grossWithOptionalOt = includeOvertimeEstimate
        ? baseProjectedGross + estimatedOvertime
        : baseProjectedGross;

      const rawRecovery = recoveryByEmp.get(emp.id) || 0;
      const projectedAdvanceRecovery = Math.min(rawRecovery, grossWithOptionalOt);
      const projectedNetOutflow = Math.max(
        0,
        Math.round((grossWithOptionalOt - projectedAdvanceRecovery) * 100) / 100
      );

      totalBaseGross += baseProjectedGross;
      totalEstimatedOvertime += estimatedOvertime;
      totalAdvanceRecovery += projectedAdvanceRecovery;
      totalNetOutflow += projectedNetOutflow;

      rows.push({
        employee: emp,
        contractType,
        scheduledWorkingDays,
        proratedDays,
        baseProjectedGross,
        estimatedOvertime,
        projectedAdvanceRecovery,
        projectedNetOutflow,
        contractNote,
      });
    }

    rows.sort((a, b) => {
      const grossA = includeOvertimeEstimate
        ? a.baseProjectedGross + a.estimatedOvertime
        : a.baseProjectedGross;
      const grossB = includeOvertimeEstimate
        ? b.baseProjectedGross + b.estimatedOvertime
        : b.baseProjectedGross;
      return grossB - grossA;
    });

    const displayedTotalGross =
      Math.round(
        (includeOvertimeEstimate ? totalBaseGross + totalEstimatedOvertime : totalBaseGross) * 100
      ) / 100;
    const roundedAdvanceRecovery = Math.round(totalAdvanceRecovery * 100) / 100;
    const roundedNetOutflow = Math.round(totalNetOutflow * 100) / 100;
    const roundedOt = Math.round(totalEstimatedOvertime * 100) / 100;

    // Department aggregation
    const deptMap = new Map<string, { staffCount: number; projectedGross: number }>();
    for (const row of rows) {
      const dept = (row.employee.department || '').trim() || 'General';
      const current = deptMap.get(dept) || { staffCount: 0, projectedGross: 0 };
      const gross = includeOvertimeEstimate
        ? row.baseProjectedGross + row.estimatedOvertime
        : row.baseProjectedGross;
      current.staffCount += 1;
      current.projectedGross = Math.round((current.projectedGross + gross) * 100) / 100;
      deptMap.set(dept, current);
    }

    const departments: DepartmentProjectionRow[] = Array.from(deptMap.entries())
      .map(([department, info]) => ({
        department,
        staffCount: info.staffCount,
        projectedGross: info.projectedGross,
        sharePct:
          displayedTotalGross > 0
            ? Math.round((info.projectedGross / displayedTotalGross) * 100)
            : 0,
      }))
      .sort((a, b) => b.projectedGross - a.projectedGross);

    const deltaVsCurrent =
      currentMonthPayrollCost > 0
        ? Math.round((displayedTotalGross - currentMonthPayrollCost) * 100) / 100
        : null;

    return {
      upcoming,
      holidayCount: holidayDates.size,
      rows,
      departments,
      staffCount: rows.length,
      salariedCount,
      dailyWageCount,
      displayedTotalGross,
      roundedAdvanceRecovery,
      roundedNetOutflow,
      roundedOt,
      deltaVsCurrent,
    };
  }, [employees, advances, payrolls, settings, todayISO, includeOvertimeEstimate, currentMonthPayrollCost]);

  const methodLabel =
    settings.salaryCalculationMethod === 'working_days'
      ? 'Working days basis'
      : settings.salaryCalculationMethod === 'fixed_30'
      ? 'Fixed 30-day basis'
      : 'Calendar days basis';

  return (
    <section
      aria-label="Salary Projection"
      className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3.5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <TrendingUp className="w-4 h-4 text-[#1A85FF] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white leading-tight truncate">
              Salary Projection
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
              {projection.upcoming.label} estimate · {projection.upcoming.daysInMonth} days
              {projection.holidayCount > 0
                ? ` · ${projection.holidayCount} ${
                    projection.holidayCount === 1 ? 'holiday' : 'holidays'
                  }`
                : ''}{' '}
              · {methodLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {projection.roundedOt > 0 && (
            <button
              type="button"
              onClick={() => setIncludeOvertimeEstimate((v) => !v)}
              aria-pressed={includeOvertimeEstimate}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors border ${
                includeOvertimeEstimate
                  ? 'bg-[#EEF5FF] dark:bg-blue-950/60 border-[#1A85FF] text-[#1A85FF] dark:text-blue-300'
                  : 'bg-transparent border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              {includeOvertimeEstimate ? 'Incl. Est. OT' : '+ Est. OT'}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenPayroll}
            className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline"
          >
            <span>Payroll</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Primary Hero Metric + Hairline-Divided Breakdown */}
      {projection.staffCount === 0 ? (
        <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
          Add active employees with salary or daily wage contracts to generate upcoming payroll projections.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
            {/* Estimated Gross Payroll */}
            <div className="pb-3 sm:pb-0 sm:pr-4 min-w-0">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Est. Gross Payroll
              </div>
              <div className="mt-1 font-display font-extrabold text-2xl sm:text-[26px] leading-none tracking-tight text-[#0F1F3D] dark:text-white tabular-nums truncate">
                {formatINR(projection.displayedTotalGross)}
              </div>
              <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {projection.salariedCount > 0 && projection.dailyWageCount > 0
                  ? `${projection.salariedCount} monthly · ${projection.dailyWageCount} daily wage`
                  : projection.salariedCount > 0
                  ? `${projection.salariedCount} salaried ${
                      projection.salariedCount === 1 ? 'contract' : 'contracts'
                    }`
                  : `${projection.dailyWageCount} daily-wage ${
                      projection.dailyWageCount === 1 ? 'contract' : 'contracts'
                    }`}
              </div>
            </div>

            {/* Scheduled Advance Recovery */}
            <div className="py-3 sm:py-0 sm:px-4 min-w-0">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Advance Recovery
              </div>
              <div className="mt-1 font-display font-extrabold text-lg sm:text-xl leading-none tracking-tight text-[#B45309] dark:text-amber-400 tabular-nums truncate">
                {projection.roundedAdvanceRecovery > 0
                  ? `−${formatINR(projection.roundedAdvanceRecovery)}`
                  : formatINR(0)}
              </div>
              <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {projection.roundedAdvanceRecovery > 0
                  ? 'Scheduled from active advances'
                  : 'No active advance deductions'}
              </div>
            </div>

            {/* Estimated Net Cash Outflow */}
            <div className="pt-3 sm:pt-0 sm:pl-4 min-w-0">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Est. Net Cash Outflow
              </div>
              <div className="mt-1 font-display font-extrabold text-lg sm:text-xl leading-none tracking-tight text-[#117A37] dark:text-emerald-400 tabular-nums truncate">
                {formatINR(projection.roundedNetOutflow)}
              </div>
              <div className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {projection.deltaVsCurrent !== null
                  ? projection.deltaVsCurrent === 0
                    ? 'Matches current month cost'
                    : `${projection.deltaVsCurrent > 0 ? '+' : '−'}${formatINR(
                        Math.abs(projection.deltaVsCurrent)
                      )} vs this month`
                  : `For ${projection.upcoming.shortLabel}`}
              </div>
            </div>
          </div>

          {/* Expandable Breakdown Footer */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setBreakdownOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1F3D] dark:text-slate-200 hover:text-[#1A85FF] dark:hover:text-blue-400 transition-colors"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#1A85FF] transition-transform ${
                    breakdownOpen ? 'rotate-180' : ''
                  }`}
                />
                <span>
                  {breakdownOpen ? 'Hide Contract Breakdown' : 'View Contract Breakdown'}
                </span>
              </button>

              {breakdownOpen && (
                <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setBreakdownTab('departments')}
                    className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition-colors ${
                      breakdownTab === 'departments'
                        ? 'bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-[#0F1F3D] dark:hover:text-white'
                    }`}
                  >
                    <Building2 className="w-3 h-3" />
                    <span>Departments</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBreakdownTab('employees')}
                    className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition-colors ${
                      breakdownTab === 'employees'
                        ? 'bg-white dark:bg-slate-900 text-[#0F1F3D] dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-[#0F1F3D] dark:hover:text-white'
                    }`}
                  >
                    <Users className="w-3 h-3" />
                    <span>Staff ({projection.staffCount})</span>
                  </button>
                </div>
              )}
            </div>

            {breakdownOpen && (
              <div className="mt-3">
                {breakdownTab === 'departments' ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {projection.departments.map((dept) => (
                      <div key={dept.department} className="py-2 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <div className="min-w-0 truncate">
                            <span className="font-bold text-[#0F1F3D] dark:text-white">
                              {dept.department}
                            </span>
                            <span className="ml-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                              · {dept.staffCount} {dept.staffCount === 1 ? 'person' : 'people'}
                            </span>
                          </div>
                          <div className="shrink-0 tabular-nums text-right">
                            <span className="font-display font-extrabold text-[#0F1F3D] dark:text-white">
                              {formatINR(dept.projectedGross)}
                            </span>
                            <span className="ml-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                              {dept.sharePct}%
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1A85FF] dark:bg-blue-500 transition-all duration-300"
                            style={{ width: `${Math.max(2, dept.sharePct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto pr-0.5">
                    {projection.rows.map((row) => {
                      const gross = includeOvertimeEstimate
                        ? row.baseProjectedGross + row.estimatedOvertime
                        : row.baseProjectedGross;
                      return (
                        <button
                          key={row.employee.id}
                          type="button"
                          onClick={() =>
                            onOpenEmployee(row.employee.employeeCode || row.employee.fullName)
                          }
                          className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-1 -mx-1 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#0F1F3D] dark:text-white truncate">
                              {row.employee.fullName}
                              <span className="ml-1.5 font-mono text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                                {row.employee.employeeCode}
                              </span>
                            </div>
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate tabular-nums">
                              {row.contractNote}
                              {row.projectedAdvanceRecovery > 0
                                ? ` · Adv −${formatINR(row.projectedAdvanceRecovery)}`
                                : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <div className="font-display font-extrabold text-xs text-[#0F1F3D] dark:text-white">
                              {formatINR(gross)}
                            </div>
                            <div className="text-[10px] font-semibold text-[#117A37] dark:text-emerald-400">
                              Net {formatINR(row.projectedNetOutflow)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
