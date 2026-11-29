import type { AttendanceRecord, BusinessSettings, Employee } from '../types/models';
import { dayNameToIndex } from '../utils/calculations';

export interface EmployeePunctualityStats {
  employee: Employee;
  currentOnTimeStreak: number;
  monthlyOnTimeDays: number;
  monthlyLateDays: number;
  monthlyHalfDays: number;
  monthlyAbsentDays: number;
  monthlyUnpaidLeaveDays: number;
  monthlyTrackedWorkingDays: number;
  punctualityScorePct: number;
  isPerfectAttendanceEligible: boolean;
  perfectBonusAmount: number;
  streakStatusLabel: string;
}

export interface PunctualitySummary {
  monthLabel: string;
  bonusAmount: number;
  eligibleCount: number;
  topStreakDays: number;
  rows: EmployeePunctualityStats[];
}

function shiftISODate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function computePunctualityLeaderboard(params: {
  employees: Employee[];
  attendance: AttendanceRecord[];
  settings: BusinessSettings;
  todayISO: string;
}): PunctualitySummary {
  const { employees, attendance, settings, todayISO } = params;
  const activeEmployees = employees.filter((e) => e.status === 'active');
  const currentMonthPrefix = todayISO.slice(0, 7);
  const [y, m] = currentMonthPrefix.split('-').map(Number);
  const monthLabel =
    !Number.isNaN(y) && !Number.isNaN(m)
      ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : currentMonthPrefix;

  const bonusAmount =
    typeof settings.perfectAttendanceBonusAmount === 'number' &&
    settings.perfectAttendanceBonusAmount >= 0
      ? settings.perfectAttendanceBonusAmount
      : 500;

  const defaultOffs = new Set<number>(
    settings.weeklyOffDays && settings.weeklyOffDays.length > 0 ? settings.weeklyOffDays : [0]
  );
  const holidayDates = new Set<string>(
    (settings.publicHolidays || []).map((h) => h.date?.slice(0, 10)).filter(Boolean)
  );

  // Index attendance by employeeId -> date -> AttendanceRecord
  const byEmpDate = new Map<string, Map<string, AttendanceRecord>>();
  for (const rec of attendance) {
    let empMap = byEmpDate.get(rec.employeeId);
    if (!empMap) {
      empMap = new Map<string, AttendanceRecord>();
      byEmpDate.set(rec.employeeId, empMap);
    }
    empMap.set(rec.date, rec);
  }

  const rows: EmployeePunctualityStats[] = activeEmployees.map((emp) => {
    const empMap = byEmpDate.get(emp.id) || new Map<string, AttendanceRecord>();
    const empOffIdx = emp.weeklyOff ? dayNameToIndex(emp.weeklyOff) : -1;
    const empOffs = empOffIdx >= 0 ? new Set<number>([empOffIdx]) : defaultOffs;

    // 1. Current month metrics
    let monthlyOnTimeDays = 0;
    let monthlyLateDays = 0;
    let monthlyHalfDays = 0;
    let monthlyAbsentDays = 0;
    let monthlyUnpaidLeaveDays = 0;

    for (const [date, rec] of empMap.entries()) {
      if (!date.startsWith(currentMonthPrefix)) continue;
      if (rec.status === 'present') {
        if (rec.isLate) monthlyLateDays += 1;
        else monthlyOnTimeDays += 1;
      } else if (rec.status === 'half_day') {
        monthlyHalfDays += 1;
      } else if (rec.status === 'absent') {
        monthlyAbsentDays += 1;
      } else if (rec.status === 'unpaid_leave') {
        monthlyUnpaidLeaveDays += 1;
      }
    }

    const monthlyTrackedWorkingDays =
      monthlyOnTimeDays +
      monthlyLateDays +
      monthlyHalfDays +
      monthlyAbsentDays +
      monthlyUnpaidLeaveDays;

    // Score weights: On-time present = 1.0, Late present = 0.75, Half-day = 0.5, Absent/Unpaid = 0
    const punctualityScorePct =
      monthlyTrackedWorkingDays > 0
        ? Math.min(
            100,
            Math.max(
              0,
              Math.round(
                ((monthlyOnTimeDays + monthlyLateDays * 0.75 + monthlyHalfDays * 0.5) /
                  monthlyTrackedWorkingDays) *
                  100
              )
            )
          )
        : 0;

    // 2. Trailing consecutive on-time streak (looking back up to 90 days from todayISO)
    let currentOnTimeStreak = 0;
    let cursor = todayISO;
    let skippedTodayUnmarked = false;

    for (let step = 0; step < 90; step++) {
      if (emp.joiningDate && cursor < emp.joiningDate) break;
      const rec = empMap.get(cursor);
      const [cy, cm, cd] = cursor.split('-').map(Number);
      const weekday = new Date(Date.UTC(cy, cm - 1, cd)).getUTCDay();
      const isOffDay = empOffs.has(weekday) || holidayDates.has(cursor);

      if (!rec) {
        // Allow today to be unmarked yet without breaking yesterday's streak
        if (step === 0 && !skippedTodayUnmarked) {
          skippedTodayUnmarked = true;
          cursor = shiftISODate(cursor, -1);
          continue;
        }
        if (isOffDay) {
          cursor = shiftISODate(cursor, -1);
          continue;
        }
        break;
      }

      if (rec.status === 'weekly_off' || rec.status === 'holiday' || rec.status === 'paid_leave') {
        cursor = shiftISODate(cursor, -1);
        continue;
      }

      if (rec.status === 'present' && !rec.isLate) {
        currentOnTimeStreak += 1;
        cursor = shiftISODate(cursor, -1);
        continue;
      }

      break;
    }

    // Eligible when tracked working days >= 1 with zero absents, zero unpaid leaves, zero half-days, zero late marks
    const isPerfectAttendanceEligible =
      monthlyTrackedWorkingDays > 0 &&
      monthlyLateDays === 0 &&
      monthlyHalfDays === 0 &&
      monthlyAbsentDays === 0 &&
      monthlyUnpaidLeaveDays === 0;

    const streakStatusLabel = isPerfectAttendanceEligible
      ? 'Bonus eligible'
      : monthlyTrackedWorkingDays === 0
      ? 'No logs this month'
      : monthlyAbsentDays > 0
      ? `${monthlyAbsentDays} absent`
      : monthlyLateDays > 0
      ? `${monthlyLateDays} late`
      : `${monthlyHalfDays} half day`;

    return {
      employee: emp,
      currentOnTimeStreak,
      monthlyOnTimeDays,
      monthlyLateDays,
      monthlyHalfDays,
      monthlyAbsentDays,
      monthlyUnpaidLeaveDays,
      monthlyTrackedWorkingDays,
      punctualityScorePct,
      isPerfectAttendanceEligible,
      perfectBonusAmount: isPerfectAttendanceEligible ? bonusAmount : 0,
      streakStatusLabel,
    };
  });

  rows.sort((a, b) => {
    if (a.isPerfectAttendanceEligible !== b.isPerfectAttendanceEligible) {
      return a.isPerfectAttendanceEligible ? -1 : 1;
    }
    if (b.currentOnTimeStreak !== a.currentOnTimeStreak) {
      return b.currentOnTimeStreak - a.currentOnTimeStreak;
    }
    return b.punctualityScorePct - a.punctualityScorePct;
  });

  return {
    monthLabel,
    bonusAmount,
    eligibleCount: rows.filter((r) => r.isPerfectAttendanceEligible).length,
    topStreakDays: rows.reduce((max, r) => Math.max(max, r.currentOnTimeStreak), 0),
    rows,
  };
}
