import type {
  AttendanceRecord,
  AttendanceStatus,
  BusinessSettings,
  Employee,
  EndOfMonthPolicy,
  LeaveRequest,
  PayrollRecord,
  WorkplaceLocation,
} from '../types/models';

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatINRPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return safe < 0 ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

export function formatDateDDMMYYYY(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthYYYYMM(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function getMonthLabel(monthYYYYMM: string): string {
  const [yStr, mStr] = monthYYYYMM.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return monthYYYYMM;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function getDaysInMonth(monthYYYYMM: string): number {
  const [yStr, mStr] = monthYYYYMM.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = parseISODateParts(isoDate);
  if (!parts) return isoDate;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function parseISODateParts(iso: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const match = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatISODateParts(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getCalendarMonthDays(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function addDaysISO(isoDate: string, deltaDays: number): string {
  const parts = parseISODateParts(isoDate);
  if (!parts) return isoDate;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return formatISODateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const a = parseISODateParts(fromISO);
  const b = parseISODateParts(toISO);
  if (!a || !b) return 0;
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86400000);
}

export interface EmployeePayrollCycle {
  cycleNumber: number;
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  totalDays: number;
  dueDate: string; // YYYY-MM-DD (next cycle start = endDate + 1 day)
  month: string; // YYYY-MM of endDate for grouping/charts
  label: string; // DD-MM-YYYY to DD-MM-YYYY
  shortLabel: string; // e.g., 05 Jan 2026 – 04 Feb 2026
  daysRemaining: number; // positive before endDate, 0 on endDate, negative after
  isCurrent: boolean;
  isEnded: boolean;
  isEndingSoon: boolean; // ends within 5 days (0 <= daysRemaining <= 5)
}

function computeCycleBoundaryStart(
  anchorYear: number,
  anchorMonth1Based: number,
  anchorDay: number,
  monthOffset: number,
  endOfMonthPolicy: EndOfMonthPolicy
): string {
  const totalMonths = anchorYear * 12 + (anchorMonth1Based - 1) + monthOffset;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDays = getCalendarMonthDays(targetYear, targetMonth);

  if (anchorDay <= maxDays) {
    return formatISODateParts(targetYear, targetMonth, anchorDay);
  }
  if (endOfMonthPolicy === 'roll_to_first_next_month') {
    const nextTotal = totalMonths + 1;
    const ny = Math.floor(nextTotal / 12);
    const nm = (nextTotal % 12) + 1;
    return formatISODateParts(ny, nm, 1);
  }
  // Documented default policy ('clamp_to_month_end'):
  // If joining day (e.g. 31) exceeds days in target month (e.g. Feb 28/29),
  // next cycle begins on the last day of that month, and previous cycle ends one day prior.
  return formatISODateParts(targetYear, targetMonth, maxDays);
}

/**
 * Computes the exact Nth (1-based) payroll cycle for an employee.
 * Default mode ('joining_date'):
 *   - Cycle 1 starts on employee's actual joining date.
 *   - Each cycle ends 1 day before the next cycle's start date.
 *   - Next cycle starts on previous cycle's endDate + 1 day (zero gaps, zero overlaps).
 *   - Month-end dates (29/30/31) follow settings.endOfMonthPolicy cleanly.
 * Optional mode ('fixed_day'):
 *   - Uses settings.payrollCycleDay (1..28), clamping Cycle 1 start to joiningDate.
 */
export function getEmployeePayrollCycleByNumber(
  joiningDateISO: string,
  cycleNumber: number,
  settings: Pick<BusinessSettings, 'payrollCycleMode' | 'endOfMonthPolicy' | 'payrollCycleDay'>,
  referenceDateISO: string = getTodayISO()
): EmployeePayrollCycle {
  const safeCycle = Math.max(1, Math.floor(cycleNumber));
  const joinParts = parseISODateParts(joiningDateISO) || parseISODateParts(referenceDateISO)!;
  const cleanJoinISO = formatISODateParts(joinParts.year, joinParts.month, joinParts.day);
  const mode = settings.payrollCycleMode || 'joining_date';
  const eomPolicy: EndOfMonthPolicy = settings.endOfMonthPolicy || 'clamp_to_month_end';

  let startDate: string;
  let nextStartDate: string;

  if (mode === 'fixed_day') {
    const fixedDay = Math.min(28, Math.max(1, settings.payrollCycleDay || 1));
    // Find the fixed-day boundary on or immediately before joiningDate
    let baseYear = joinParts.year;
    let baseMonth = joinParts.month;
    if (joinParts.day < fixedDay) {
      const prevTotal = baseYear * 12 + (baseMonth - 1) - 1;
      baseYear = Math.floor(prevTotal / 12);
      baseMonth = (prevTotal % 12) + 1;
    }
    const rawStart = computeCycleBoundaryStart(baseYear, baseMonth, fixedDay, safeCycle - 1, eomPolicy);
    startDate = safeCycle === 1 && rawStart < cleanJoinISO ? cleanJoinISO : rawStart;
    nextStartDate = computeCycleBoundaryStart(baseYear, baseMonth, fixedDay, safeCycle, eomPolicy);
  } else {
    startDate = computeCycleBoundaryStart(
      joinParts.year,
      joinParts.month,
      joinParts.day,
      safeCycle - 1,
      eomPolicy
    );
    nextStartDate = computeCycleBoundaryStart(
      joinParts.year,
      joinParts.month,
      joinParts.day,
      safeCycle,
      eomPolicy
    );
  }

  const endDate = addDaysISO(nextStartDate, -1);
  const totalDays = countDaysInclusive(startDate, endDate);
  const daysRemaining = diffDaysISO(referenceDateISO, endDate);
  const isCurrent = referenceDateISO >= startDate && referenceDateISO <= endDate;
  const isEnded = referenceDateISO > endDate;
  const isEndingSoon = daysRemaining >= 0 && daysRemaining <= 5;

  return {
    cycleNumber: safeCycle,
    startDate,
    endDate,
    totalDays,
    dueDate: nextStartDate,
    month: endDate.slice(0, 7),
    label: `${formatDateDDMMYYYY(startDate)} to ${formatDateDDMMYYYY(endDate)}`,
    shortLabel: `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
    daysRemaining,
    isCurrent,
    isEnded,
    isEndingSoon,
  };
}

export function getEmployeePayrollCycles(
  joiningDateISO: string,
  settings: Pick<BusinessSettings, 'payrollCycleMode' | 'endOfMonthPolicy' | 'payrollCycleDay'>,
  referenceDateISO: string = getTodayISO(),
  options: { includeUpcoming?: number; maxCycles?: number } = {}
): EmployeePayrollCycle[] {
  const { includeUpcoming = 0, maxCycles = 120 } = options;
  const cycles: EmployeePayrollCycle[] = [];

  for (let k = 1; k <= maxCycles; k++) {
    const cycle = getEmployeePayrollCycleByNumber(joiningDateISO, k, settings, referenceDateISO);
    cycles.push(cycle);
    if (cycle.endDate >= referenceDateISO) {
      for (let u = 1; u <= includeUpcoming; u++) {
        cycles.push(getEmployeePayrollCycleByNumber(joiningDateISO, k + u, settings, referenceDateISO));
      }
      break;
    }
  }

  return cycles;
}

export function getCurrentEmployeePayrollCycle(
  joiningDateISO: string,
  settings: Pick<BusinessSettings, 'payrollCycleMode' | 'endOfMonthPolicy' | 'payrollCycleDay'>,
  referenceDateISO: string = getTodayISO()
): EmployeePayrollCycle {
  const cycles = getEmployeePayrollCycles(joiningDateISO, settings, referenceDateISO);
  return cycles.find((c) => c.isCurrent) || cycles[cycles.length - 1];
}

/**
 * Returns all selectable pay periods for an employee in chronological order (oldest -> current).
 * Always includes all official cycles from joiningDate up to current cycle, AND ensures at least
 * `minPreviousCycles` prior monthly periods (aligned to the employee's pay-period anchor day)
 * are available so admins can review or generate previous months' attendance & payroll seamlessly.
 */
export function getSelectableEmployeePayrollCycles(
  joiningDateISO: string,
  settings: Pick<BusinessSettings, 'payrollCycleMode' | 'endOfMonthPolicy' | 'payrollCycleDay'>,
  referenceDateISO: string = getTodayISO(),
  minPreviousCycles = 12
): EmployeePayrollCycle[] {
  const officialCycles = getEmployeePayrollCycles(joiningDateISO, settings, referenceDateISO);
  if (officialCycles.length === 0) return [];

  const currentIdx = officialCycles.findIndex((c) => c.isCurrent);
  const effectiveCurrentIdx = currentIdx >= 0 ? currentIdx : officialCycles.length - 1;
  const existingPriorCount = effectiveCurrentIdx;

  if (existingPriorCount >= minPreviousCycles) {
    return officialCycles;
  }

  const neededExtra = minPreviousCycles - existingPriorCount;
  const joinParts = parseISODateParts(joiningDateISO) || parseISODateParts(referenceDateISO)!;
  const mode = settings.payrollCycleMode || 'joining_date';
  const eomPolicy: EndOfMonthPolicy = settings.endOfMonthPolicy || 'clamp_to_month_end';

  let anchorYear = joinParts.year;
  let anchorMonth = joinParts.month;
  let anchorDay = joinParts.day;

  if (mode === 'fixed_day') {
    const fixedDay = Math.min(28, Math.max(1, settings.payrollCycleDay || 1));
    anchorDay = fixedDay;
    if (joinParts.day < fixedDay) {
      const prevTotal = anchorYear * 12 + (anchorMonth - 1) - 1;
      anchorYear = Math.floor(prevTotal / 12);
      anchorMonth = (prevTotal % 12) + 1;
    }
  }

  const earlierCycles: EmployeePayrollCycle[] = [];
  for (let offset = -neededExtra; offset <= -1; offset++) {
    const startDate = computeCycleBoundaryStart(
      anchorYear,
      anchorMonth,
      anchorDay,
      offset,
      eomPolicy
    );
    const nextStartDate = computeCycleBoundaryStart(
      anchorYear,
      anchorMonth,
      anchorDay,
      offset + 1,
      eomPolicy
    );
    const endDate = addDaysISO(nextStartDate, -1);
    const totalDays = countDaysInclusive(startDate, endDate);
    const daysRemaining = diffDaysISO(referenceDateISO, endDate);
    const isCurrent = referenceDateISO >= startDate && referenceDateISO <= endDate;
    const isEnded = referenceDateISO > endDate;
    const isEndingSoon = daysRemaining >= 0 && daysRemaining <= 5;

    earlierCycles.push({
      cycleNumber: 1,
      startDate,
      endDate,
      totalDays,
      dueDate: nextStartDate,
      month: endDate.slice(0, 7),
      label: `${formatDateDDMMYYYY(startDate)} to ${formatDateDDMMYYYY(endDate)}`,
      shortLabel: `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
      daysRemaining,
      isCurrent,
      isEnded,
      isEndingSoon,
    });
  }

  const seen = new Set<string>();
  const merged: EmployeePayrollCycle[] = [];
  for (const cycle of [...earlierCycles, ...officialCycles]) {
    const key = `${cycle.startDate}_${cycle.endDate}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(cycle);
  }
  return merged;
}

export function hasOverlappingPayrollPeriod(
  employeeId: string,
  startDate: string,
  endDate: string,
  existingPayrolls: PayrollRecord[],
  ignorePayrollId?: string
): PayrollRecord | null {
  for (const p of existingPayrolls) {
    if (p.employeeId !== employeeId) continue;
    if (ignorePayrollId && p.id === ignorePayrollId) continue;
    const pStart = p.payrollStartDate || `${p.month}-01`;
    const pEnd = p.payrollEndDate || `${p.month}-${String(getDaysInMonth(p.month)).padStart(2, '0')}`;
    if (startDate <= pEnd && pStart <= endDate) {
      return p;
    }
  }
  return null;
}

export function getPayrollPeriodLabel(p: Pick<PayrollRecord, 'payrollStartDate' | 'payrollEndDate' | 'month'>): string {
  if (p.payrollStartDate && p.payrollEndDate) {
    return `${formatShortDate(p.payrollStartDate)} – ${formatShortDate(p.payrollEndDate)}`;
  }
  return getMonthLabel(p.month);
}

export function computeShiftDurationHours(startHHMM: string, endHHMM: string): number | null {
  const s = parseTimeToMinutes(startHHMM);
  const e = parseTimeToMinutes(endHHMM);
  if (s === null || e === null) return null;
  let diff = e - s;
  if (diff <= 0) diff += 24 * 60;
  return Math.round((diff / 60) * 100) / 100;
}

export function parseTimeToMinutes(timeHHMM: string): number | null {
  if (!timeHHMM || !timeHHMM.includes(':')) return null;
  const [hStr, mStr] = timeHHMM.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function calculateAttendanceMetrics(params: {
  checkInTime: string;
  checkOutTime: string;
  employee: Pick<Employee, 'shiftStartTime' | 'shiftEndTime' | 'workingHours'>;
  settings: BusinessSettings;
  statusOverride?: AttendanceStatus;
}): {
  workHours: number;
  isLate: boolean;
  lateMinutes: number;
  isEarlyDeparture: boolean;
  earlyDepartureMinutes: number;
  overtimeHours: number;
  missingCheckOut: boolean;
  computedStatus: AttendanceStatus;
} {
  const { checkInTime, checkOutTime, employee, settings, statusOverride } = params;
  const shiftStartStr = employee.shiftStartTime || settings.workStartTime || '09:30';
  const shiftEndStr = employee.shiftEndTime || settings.workEndTime || '18:30';
  const shiftStartMins = parseTimeToMinutes(shiftStartStr) ?? 570;
  const shiftEndMins = parseTimeToMinutes(shiftEndStr) ?? 1110;
  const inMins = parseTimeToMinutes(checkInTime);
  const outMins = parseTimeToMinutes(checkOutTime);

  let isLate = false;
  let lateMinutes = 0;
  if (inMins !== null) {
    const diff = inMins - (shiftStartMins + settings.gracePeriodMinutes);
    if (diff > 0) {
      isLate = true;
      lateMinutes = diff;
    }
  }

  let isEarlyDeparture = false;
  let earlyDepartureMinutes = 0;
  let workHours = 0;
  let overtimeHours = 0;
  const missingCheckOut = inMins !== null && outMins === null;

  if (inMins !== null && outMins !== null) {
    let durationMins = outMins - inMins;
    if (durationMins < 0) {
      // Overnight shift support
      durationMins += 24 * 60;
    }
    workHours = Math.round((durationMins / 60) * 100) / 100;

    if (outMins < shiftEndMins && outMins > inMins) {
      const earlyDiff = shiftEndMins - outMins;
      if (earlyDiff >= 15) {
        isEarlyDeparture = true;
        earlyDepartureMinutes = earlyDiff;
      }
    }

    const scheduledHours = employee.workingHours || settings.fullDayHoursThreshold || 8;
    if (settings.overtimeEnabled && workHours > scheduledHours) {
      overtimeHours = Math.round((workHours - scheduledHours) * 100) / 100;
    }
  }

  let computedStatus: AttendanceStatus = statusOverride || 'present';
  if (!statusOverride && inMins !== null && outMins !== null) {
    if (workHours < settings.halfDayHoursThreshold) {
      computedStatus = 'half_day';
    } else {
      computedStatus = 'present';
    }
  }

  return {
    workHours,
    isLate,
    lateMinutes,
    isEarlyDeparture,
    earlyDepartureMinutes,
    overtimeHours,
    missingCheckOut,
    computedStatus,
  };
}

// Haversine formula: returns great-circle distance in meters
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function evaluateWorkplaceGeofence(
  lat: number,
  lng: number,
  locations: WorkplaceLocation[],
  defaultRadius: number
): {
  withinRadius: boolean;
  nearestLocation: WorkplaceLocation | null;
  distanceMeters: number;
  suspicious: boolean;
  suspiciousReason: string;
} {
  if (!locations || locations.length === 0) {
    return {
      withinRadius: true,
      nearestLocation: null,
      distanceMeters: 0,
      suspicious: false,
      suspiciousReason: '',
    };
  }

  let nearest: WorkplaceLocation = locations[0];
  let minDistance = calculateDistanceMeters(lat, lng, nearest.latitude, nearest.longitude);

  for (let i = 1; i < locations.length; i++) {
    const loc = locations[i];
    const dist = calculateDistanceMeters(lat, lng, loc.latitude, loc.longitude);
    if (dist < minDistance) {
      minDistance = dist;
      nearest = loc;
    }
  }

  const permittedRadius = nearest.radiusMeters || defaultRadius || 150;
  const withinRadius = minDistance <= permittedRadius;

  return {
    withinRadius,
    nearestLocation: nearest,
    distanceMeters: minDistance,
    suspicious: !withinRadius,
    suspiciousReason: withinRadius
      ? ''
      : `Outside permitted radius (${minDistance}m from ${nearest.name}, limit ${permittedRadius}m)`,
  };
}

// Deterministic daily rotating QR token (changes every calendar day + business secret)
export function generateDailyQrToken(dateISO: string, secret: string, businessName: string): string {
  const raw = `${businessName.toUpperCase()}|${dateISO}|${secret}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `JAIN-ATT-${dateISO}-${hex}`;
}

export function verifyDailyQrToken(
  scannedPayload: string,
  dateISO: string,
  secret: string,
  businessName: string
): { valid: boolean; reason: string } {
  const expected = generateDailyQrToken(dateISO, secret, businessName);
  const cleaned = scannedPayload.trim();
  if (cleaned === expected) {
    return { valid: true, reason: 'Verified today’s workplace QR code.' };
  }
  if (cleaned.startsWith('JAIN-ATT-') && !cleaned.includes(dateISO)) {
    return { valid: false, reason: 'Expired QR code from a different date. Scan today’s rotating QR.' };
  }
  return { valid: false, reason: 'Invalid workplace QR token. Please scan the official office QR code.' };
}

export function countDaysInclusive(startISO: string, endISO: string): number {
  const start = new Date(`${startISO}T00:00:00`);
  const end = new Date(`${endISO}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 1;
  }
  return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

export function getDateRangeISO(startISO: string, endISO: string): string[] {
  const dates: string[] = [];
  const start = new Date(`${startISO}T00:00:00`);
  const end = new Date(`${endISO}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
  const cur = new Date(start);
  while (cur <= end && dates.length < 366) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

export function calculateLeaveBalance(
  employeeId: string,
  leaves: LeaveRequest[],
  settings: BusinessSettings,
  year = new Date().getFullYear()
) {
  const yearPrefix = `${year}-`;
  const approved = leaves.filter(
    (l) => l.employeeId === employeeId && l.status === 'approved' && l.startDate.startsWith(yearPrefix)
  );
  const used: Record<string, number> = {
    casual: 0,
    sick: 0,
    earned: 0,
    paid: 0,
    unpaid: 0,
    emergency: 0,
  };
  for (const l of approved) {
    used[l.leaveType] = (used[l.leaveType] || 0) + l.days;
  }

  const earnedQuotaBase = settings.earnedLeaveQuotaPerYear ?? settings.paidLeaveQuotaPerYear;
  let carryForward = 0;
  if (settings.leaveCarryForwardEnabled) {
    const prevYearPrefix = `${year - 1}-`;
    const prevApprovedEarned = leaves
      .filter(
        (l) =>
          l.employeeId === employeeId &&
          l.status === 'approved' &&
          l.startDate.startsWith(prevYearPrefix) &&
          (l.leaveType === 'earned' || l.leaveType === 'paid')
      )
      .reduce((s, l) => s + l.days, 0);
    const unusedPrev = Math.max(0, earnedQuotaBase - prevApprovedEarned);
    carryForward = Math.min(settings.maxCarryForwardDays ?? 10, unusedPrev);
  }

  const totalEarnedUsed = used.earned + used.paid;
  const totalEarnedQuota = earnedQuotaBase + carryForward;

  return {
    casualQuota: settings.casualLeaveQuotaPerYear,
    casualUsed: used.casual,
    casualRemaining: Math.max(0, settings.casualLeaveQuotaPerYear - used.casual),
    sickQuota: settings.sickLeaveQuotaPerYear,
    sickUsed: used.sick,
    sickRemaining: Math.max(0, settings.sickLeaveQuotaPerYear - used.sick),
    earnedQuota: totalEarnedQuota,
    earnedUsed: totalEarnedUsed,
    earnedRemaining: Math.max(0, totalEarnedQuota - totalEarnedUsed),
    carryForwardDays: carryForward,
    paidQuota: totalEarnedQuota,
    paidUsed: totalEarnedUsed,
    paidRemaining: Math.max(0, totalEarnedQuota - totalEarnedUsed),
    unpaidUsed: used.unpaid,
    emergencyUsed: used.emergency,
  };
}

// Core payroll calculations live in src/services/payrollService.ts

export function dayNameToIndex(dayName: string): number {
  const map: Record<string, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };
  return map[(dayName || '').toLowerCase()] ?? 0;
}

export function numberToIndianWords(num: number): string {
  const n = Math.round(Math.abs(num));
  if (n === 0) return 'Zero Rupees Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (x: number): string => {
    if (x < 20) return ones[x];
    return `${tens[Math.floor(x / 10)]}${x % 10 ? ' ' + ones[x % 10] : ''}`.trim();
  };

  const threeDigits = (x: number): string => {
    const h = Math.floor(x / 100);
    const rem = x % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && rem ? ' ' : ''}${rem ? twoDigits(rem) : ''}`.trim();
  };

  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

export function generateNextEmployeeCode(employees: Employee[]): string {
  let maxNum = 0;
  for (const e of employees) {
    const match = e.employeeCode.match(/(\d+)$/);
    if (match) {
      const val = Number(match[1]);
      if (val > maxNum) maxNum = val;
    }
  }
  return `EMP-${String(maxNum + 1).padStart(3, '0')}`;
}
