import assert from 'node:assert/strict';
import {
  addDaysISO,
  calculateAttendanceMetrics,
  calculateDistanceMeters,
  calculateLeaveBalance,
  computeShiftDurationHours,
  evaluateWorkplaceGeofence,
  generateDailyQrToken,
  generateNextEmployeeCode,
  getEmployeePayrollCycleByNumber,
  hasOverlappingPayrollPeriod,
  numberToIndianWords,
  verifyDailyQrToken,
} from '../src/utils/calculations';
import {
  buildAdvanceSettlementUpdates,
  calculateEmployeePayroll,
  calculatePayrollWithBreakdown,
  generateEmployeePayrollStatement,
  payrollService,
} from '../src/services/payrollService';
import {
  buildPaymentReversal,
  buildPaymentWhatsAppText,
  computePayrollDashboardTotals,
  getPayrollPaymentSummary,
  validateAndBuildSalaryPayment,
} from '../src/services/paymentService';
import { buildRealisticTestData, getDefaultBusinessSettings } from '../src/utils/seedData';

console.log('Running JAIN ATTENDANCE & PAYROLL verification suite...\n');

const settings = getDefaultBusinessSettings();
const dataset = buildRealisticTestData();

// 1. Auto Employee ID generation
assert.equal(dataset.employees.length, 10, 'Expected 10 employees in synthetic test helper');
assert.equal(generateNextEmployeeCode(dataset.employees), 'EMP-011', 'Auto Employee ID should increment to EMP-011');
assert.equal(generateNextEmployeeCode([]), 'EMP-001', 'Fresh workspace starts at EMP-001');
console.log('[PASS] Auto Employee ID generation (fresh EMP-001 & incremental)');

// 2. Attendance metrics & manual shift duration calculation
const emp1 = dataset.employees[0];
const lateAndOvertime = calculateAttendanceMetrics({
  checkInTime: '10:05', // Shift 09:30 + 15m grace = 09:45 -> 20m late
  checkOutTime: '20:35', // 10.5 hrs - 9 scheduled = 1.5h overtime
  employee: emp1,
  settings,
});
assert.equal(lateAndOvertime.isLate, true);
assert.equal(lateAndOvertime.lateMinutes, 20);
assert.equal(lateAndOvertime.workHours, 10.5);
assert.equal(lateAndOvertime.overtimeHours, 1.5);
assert.equal(computeShiftDurationHours('10:00', '19:30'), 9.5);
assert.equal(computeShiftDurationHours('22:00', '06:00'), 8);
console.log('[PASS] Late arrival, manual shift duration & overtime engine');

// 3. GPS Haversine & geofencing suspicious location flag
const insideGeo = evaluateWorkplaceGeofence(26.9125, 75.7874, settings.workplaceLocations, 150);
assert.equal(insideGeo.withinRadius, true);
assert.equal(insideGeo.suspicious, false);

const outsideGeo = evaluateWorkplaceGeofence(26.925, 75.805, settings.workplaceLocations, 150);
assert.equal(outsideGeo.withinRadius, false);
assert.equal(outsideGeo.suspicious, true);
assert.ok(calculateDistanceMeters(26.9124, 75.7873, 26.925, 75.805) > 1000);
console.log('[PASS] GPS Haversine geofence verification & suspicious location flagging');

// 4. Daily rotating QR token generation & expired QR rejection
const todayQr = generateDailyQrToken('2026-11-19', settings.qrRotationSecret, settings.businessName);
const yesterdayQr = generateDailyQrToken('2026-11-18', settings.qrRotationSecret, settings.businessName);
assert.notEqual(todayQr, yesterdayQr, 'QR tokens must rotate daily');
assert.equal(verifyDailyQrToken(todayQr, '2026-11-19', settings.qrRotationSecret, settings.businessName).valid, true);
assert.equal(verifyDailyQrToken(yesterdayQr, '2026-11-19', settings.qrRotationSecret, settings.businessName).valid, false);
console.log('[PASS] Daily rotating QR code validation & replay prevention');

// 5. Individual Joining-Date-Based Payroll Cycles (Rules 1-4 & 11)
const empAC1 = getEmployeePayrollCycleByNumber('2026-01-05', 1, settings, '2026-04-01');
const empAC2 = getEmployeePayrollCycleByNumber('2026-01-05', 2, settings, '2026-04-01');
const empAC3 = getEmployeePayrollCycleByNumber('2026-01-05', 3, settings, '2026-04-01');
assert.equal(empAC1.startDate, '2026-01-05');
assert.equal(empAC1.endDate, '2026-02-04');
assert.equal(empAC2.startDate, '2026-02-05');
assert.equal(empAC2.endDate, '2026-03-04');
assert.equal(empAC3.startDate, '2026-03-05');
assert.equal(empAC3.endDate, '2026-04-04');

const empBC1 = getEmployeePayrollCycleByNumber('2026-01-12', 1, settings, '2026-04-01');
const empBC2 = getEmployeePayrollCycleByNumber('2026-01-12', 2, settings, '2026-04-01');
assert.equal(empBC1.startDate, '2026-01-12');
assert.equal(empBC1.endDate, '2026-02-11');
assert.equal(empBC2.startDate, '2026-02-12');
assert.equal(empBC2.endDate, '2026-03-11');

for (const policy of ['clamp_to_month_end', 'roll_to_first_next_month'] as const) {
  const polSettings = { ...settings, endOfMonthPolicy: policy };
  for (const joinISO of ['2026-01-31', '2024-01-31']) {
    const cycles = [1, 2, 3, 4, 5].map((n) =>
      getEmployeePayrollCycleByNumber(joinISO, n, polSettings, '2026-07-01')
    );
    assert.equal(cycles[0].startDate, joinISO);
    for (let i = 0; i < cycles.length - 1; i++) {
      assert.ok(cycles[i].startDate <= cycles[i].endDate, 'Cycle start must be <= end');
      assert.equal(
        addDaysISO(cycles[i].endDate, 1),
        cycles[i + 1].startDate,
        `Zero gaps/overlaps required for ${joinISO} under ${policy}`
      );
    }
  }
}
console.log('[PASS] Individual joining-date payroll cycles & month-end policies (05 Jan, 12 Jan, 31 Jan leap/non-leap)');

// 6. Core PayrollCalculationService: Attendance-driven pro-rata (User's exact Rs 22,000 / 2 Present days case & full cycle checks)
const userCaseEmp = {
  ...emp1,
  id: 'EMP-22K',
  joiningDate: '2026-11-19',
  monthlySalary: 22000,
  dailyWage: 0,
  overtimeRatePerHour: 0,
  weeklyOff: 'Sunday',
};
const calSettings = { ...settings, salaryCalculationMethod: 'calendar_days' as const, publicHolidays: [] };

// 6a. Exact user scenario: Rs 22,000 salary, 30-day cycle (19 Nov - 18 Dec 2026), 2 Present days marked
const twoDaysAtt = [
  { ...dataset.attendance[0], id: 'U1', employeeId: 'EMP-22K', date: '2026-11-19', status: 'present' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'U2', employeeId: 'EMP-22K', date: '2026-11-20', status: 'present' as const, overtimeHours: 0 },
];
const twoDaysRes = calculatePayrollWithBreakdown({
  employee: userCaseEmp,
  payrollStartDate: '2026-11-19',
  payrollEndDate: '2026-12-18', // 30 days
  cycleNumber: 1,
  attendanceRecords: twoDaysAtt,
  approvedLeaves: [],
  activeAdvances: [],
  settings: calSettings,
  referenceDateISO: '2026-11-20',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(twoDaysRes.record.totalDaysInMonth, 30);
assert.equal(twoDaysRes.record.presentDays, 2);
assert.equal(twoDaysRes.record.weeklyOffDays, 0, 'Future/unearned Sundays must NOT be credited');
assert.equal(twoDaysRes.record.payableWorkingDays, 2);
assert.equal(twoDaysRes.record.monthlyBasicSalary, 1466.67);
assert.equal(twoDaysRes.record.unpaidLeaveDeduction, 0);
assert.equal(twoDaysRes.record.netSalary, 1466.67, '2 Present days out of 30 on Rs 22,000 must pay Rs 1,466.67 (NOT 22,000)');

// 6b. 31-day cycle (05 Jan - 04 Feb 2026) with Rs 22,000 salary and 2 Present days -> 2 * (22000 / 31) = 1419.35
const twoDays31Res = calculatePayrollWithBreakdown({
  employee: { ...userCaseEmp, joiningDate: '2026-01-05' },
  payrollStartDate: '2026-01-05',
  payrollEndDate: '2026-02-04', // 31 days
  cycleNumber: 1,
  attendanceRecords: [
    { ...dataset.attendance[0], id: 'U31-1', employeeId: 'EMP-22K', date: '2026-01-05', status: 'present' as const, overtimeHours: 0 },
    { ...dataset.attendance[0], id: 'U31-2', employeeId: 'EMP-22K', date: '2026-01-06', status: 'present' as const, overtimeHours: 0 },
  ],
  approvedLeaves: [],
  activeAdvances: [],
  settings: calSettings,
  referenceDateISO: '2026-01-06',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(twoDays31Res.record.payableWorkingDays, 2);
assert.equal(twoDays31Res.record.netSalary, 1419.35);

// 6c. 2 Present + 1 Absent on Rs 22,000 (30-day cycle) -> Basic 1466.67, Absent Ded 0 (not double-counted), Net 1466.67
const twoPresOneAbsRes = calculatePayrollWithBreakdown({
  employee: userCaseEmp,
  payrollStartDate: '2026-11-19',
  payrollEndDate: '2026-12-18',
  cycleNumber: 1,
  attendanceRecords: [
    ...twoDaysAtt,
    { ...dataset.attendance[0], id: 'U3', employeeId: 'EMP-22K', date: '2026-11-21', status: 'absent' as const, overtimeHours: 0 },
  ],
  approvedLeaves: [],
  activeAdvances: [],
  settings: calSettings,
  referenceDateISO: '2026-11-21',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(twoPresOneAbsRes.record.monthlyBasicSalary, 1466.67);
assert.equal(twoPresOneAbsRes.record.unpaidLeaveDeduction, 0);
assert.equal(twoPresOneAbsRes.record.netSalary, 1466.67);

// 6c-extra. User's exact extra-paid case: 6 payable days = Rs 4,400 earned, manual advance Rs 5,000 -> Net = -600 (NOT floored at 0)
const sixDaysAtt = [
  { ...dataset.attendance[0], id: 'EX1', employeeId: 'EMP-22K', date: '2026-11-19', status: 'present' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'EX2', employeeId: 'EMP-22K', date: '2026-11-20', status: 'present' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'EX3', employeeId: 'EMP-22K', date: '2026-11-21', status: 'present' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'EX4', employeeId: 'EMP-22K', date: '2026-11-23', status: 'present' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'EX5', employeeId: 'EMP-22K', date: '2026-11-24', status: 'present' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'EX6', employeeId: 'EMP-22K', date: '2026-11-25', status: 'absent' as const, overtimeHours: 0 },
];
const extraPaidRes = calculatePayrollWithBreakdown({
  employee: userCaseEmp,
  payrollStartDate: '2026-11-19',
  payrollEndDate: '2026-12-18',
  cycleNumber: 1,
  attendanceRecords: sixDaysAtt,
  approvedLeaves: [],
  activeAdvances: [],
  settings: calSettings,
  overrideAdvanceRecovery: 5000,
  referenceDateISO: '2026-11-25',
  adminEmails: ['nitin7170@gmail.com'],
});
// 5 Present + 1 earned Sunday (2026-11-22) = 6 payable days -> 6 * (22000/30) = 4400. 4400 - 5000 = -600.
assert.equal(extraPaidRes.record.payableWorkingDays, 6);
assert.equal(extraPaidRes.record.grossEarnings, 4400);
assert.equal(extraPaidRes.record.totalDeductions, 5000);
assert.equal(extraPaidRes.record.netSalary, -600, 'Over-deducted advance must show exact negative balance (-600) instead of flooring at 0');

// 6d. Zero attendance marked -> Rs 0 net payable
const zeroAttRes = calculatePayrollWithBreakdown({
  employee: userCaseEmp,
  payrollStartDate: '2026-11-19',
  payrollEndDate: '2026-12-18',
  cycleNumber: 1,
  attendanceRecords: [],
  approvedLeaves: [],
  activeAdvances: [],
  settings: calSettings,
  referenceDateISO: '2026-12-19',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(zeroAttRes.record.payableWorkingDays, 0);
assert.equal(zeroAttRes.record.monthlyBasicSalary, 0);
assert.equal(zeroAttRes.record.netSalary, 0);

// 6e. Full 30-day cycle worked (all 26 non-Sunday days Present + 4 earned Sundays) -> 100% Rs 22,000
const fullCycleAtt: typeof dataset.attendance = [];
for (let i = 0; i < 30; i++) {
  const d = addDaysISO('2026-11-19', i);
  const parts = d.split('-').map(Number);
  const dow = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  if (dow !== 0) {
    fullCycleAtt.push({
      ...dataset.attendance[0],
      id: `FULL-${d}`,
      employeeId: 'EMP-22K',
      date: d,
      status: 'present' as const,
      overtimeHours: 0,
    });
  }
}
const fullCycleRes = calculatePayrollWithBreakdown({
  employee: userCaseEmp,
  payrollStartDate: '2026-11-19',
  payrollEndDate: '2026-12-18',
  cycleNumber: 1,
  attendanceRecords: fullCycleAtt,
  approvedLeaves: [],
  activeAdvances: [],
  settings: calSettings,
  referenceDateISO: '2026-12-19',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(fullCycleRes.record.presentDays, 26);
assert.equal(fullCycleRes.record.weeklyOffDays, 4, 'All 4 Sundays earned after full weeks worked');
assert.equal(fullCycleRes.record.payableWorkingDays, 30);
assert.equal(fullCycleRes.record.monthlyBasicSalary, 22000);
assert.equal(fullCycleRes.record.netSalary, 22000);

// 6f. Full 30-day cycle with 2 Absents (24 Present + 2 Absent + 4 Sundays = 28 payable days) -> 20533.33 directly
const fullWith2AbsAtt = fullCycleAtt.map((rec, idx) =>
  idx === 0 || idx === 10 ? { ...rec, status: 'absent' as const } : rec
);
const fullWith2AbsRes = calculatePayrollWithBreakdown({
  employee: userCaseEmp,
  payrollStartDate: '2026-11-19',
  payrollEndDate: '2026-12-18',
  cycleNumber: 1,
  attendanceRecords: fullWith2AbsAtt,
  approvedLeaves: [],
  activeAdvances: [],
  settings: calSettings,
  referenceDateISO: '2026-12-19',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(fullWith2AbsRes.record.monthlyBasicSalary, 20533.33);
assert.equal(fullWith2AbsRes.record.unpaidLeaveDeduction, 0);
assert.equal(fullWith2AbsRes.record.netSalary, 20533.33);

// 6g. Working-days calculation method uses full scheduled working days (26) as denominator even mid-cycle
const workingDaysRes = calculatePayrollWithBreakdown({
  employee: userCaseEmp,
  payrollStartDate: '2026-11-19',
  payrollEndDate: '2026-12-18',
  cycleNumber: 1,
  attendanceRecords: twoDaysAtt,
  approvedLeaves: [],
  activeAdvances: [],
  settings: { ...calSettings, salaryCalculationMethod: 'working_days' },
  referenceDateISO: '2026-11-20',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(workingDaysRes.breakdown.basisDays, 26);
assert.equal(workingDaysRes.record.netSalary, 1692.31);

// 6h. Cycle boundary isolation, OT, allowances/bonus, FIFO advance recovery & duplicate/overlap guard
const syntheticEmp = {
  ...emp1,
  id: 'EMP-TEST',
  joiningDate: '2026-01-05',
  monthlySalary: 30000,
  overtimeRatePerHour: 200,
  dailyWage: 0,
};
const syntheticSettings = { ...settings, salaryCalculationMethod: 'fixed_30' as const, publicHolidays: [] };
const syntheticAttendance = [
  {
    ...dataset.attendance[0],
    id: 'EMP-TEST_2026-01-05',
    employeeId: 'EMP-TEST',
    date: '2026-01-05', // inside Cycle 1 -> +1 payable
    status: 'present' as const,
    overtimeHours: 5, // +1000 OT
  },
  {
    ...dataset.attendance[0],
    id: 'EMP-TEST_2026-01-20',
    employeeId: 'EMP-TEST',
    date: '2026-01-20', // inside Cycle 1 -> 1 absent
    status: 'absent' as const,
    overtimeHours: 0,
  },
  {
    ...dataset.attendance[0],
    id: 'EMP-TEST_2026-02-04',
    employeeId: 'EMP-TEST',
    date: '2026-02-04', // last day of Cycle 1 (inclusive) -> +0.5 payable, 0.5 ded
    status: 'half_day' as const,
    overtimeHours: 0,
  },
  {
    ...dataset.attendance[0],
    id: 'EMP-TEST_2026-02-05',
    employeeId: 'EMP-TEST',
    date: '2026-02-05', // belongs to Cycle 2 — MUST be excluded from Cycle 1!
    status: 'absent' as const,
    overtimeHours: 10,
  },
];
const syntheticAdvances = [
  {
    ...dataset.advances[0],
    id: 'ADV-1',
    employeeId: 'EMP-TEST',
    advanceDate: '2026-01-10', // inside Cycle 1 -> eligible
    status: 'active' as const,
    monthlyRecoveryAmount: 2000,
    recoveredAmount: 0,
    outstandingBalance: 2000,
  },
  {
    ...dataset.advances[0],
    id: 'ADV-FUTURE',
    employeeId: 'EMP-TEST',
    advanceDate: '2026-02-15', // AFTER Cycle 1 endDate -> MUST NOT deduct from Cycle 1!
    status: 'active' as const,
    monthlyRecoveryAmount: 3000,
    recoveredAmount: 0,
    outstandingBalance: 3000,
  },
];

// Daily rate = 30000 / 30 = 1000. Payable units = 1.5 -> basicPay = 1500 (no double-counting!).
// Gross = 1500 + 1000 OT + 1500 allow + 1000 bonus = 5000.
// Default advance recovery MUST be 0 (manual-only):
// Deductions = 0 unpaid + 0 advance + 500 other = 500. Net = 4500.
const { record: payrollDefault } = calculatePayrollWithBreakdown({
  employee: syntheticEmp,
  payrollStartDate: '2026-01-05',
  payrollEndDate: '2026-02-04',
  cycleNumber: 1,
  attendanceRecords: syntheticAttendance,
  approvedLeaves: [],
  activeAdvances: syntheticAdvances,
  settings: syntheticSettings,
  allowances: 1500,
  bonus: 1000,
  otherDeductions: 500,
  referenceDateISO: '2026-02-05',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(payrollDefault.advanceRecovery, 0, 'Advances must NOT be auto-deducted by default');
assert.equal(payrollDefault.totalDeductions, 500);
assert.equal(payrollDefault.netSalary, 4500);

// Manual advance recovery of 2000 -> Deductions = 2500, Net = 2500
const { record: payroll, breakdown } = calculatePayrollWithBreakdown({
  employee: syntheticEmp,
  payrollStartDate: '2026-01-05',
  payrollEndDate: '2026-02-04',
  cycleNumber: 1,
  attendanceRecords: syntheticAttendance,
  approvedLeaves: [],
  activeAdvances: syntheticAdvances,
  settings: syntheticSettings,
  allowances: 1500,
  bonus: 1000,
  otherDeductions: 500,
  overrideAdvanceRecovery: 2000,
  referenceDateISO: '2026-02-05',
  adminEmails: ['nitin7170@gmail.com'],
});

assert.equal(payroll.id, 'EMP-TEST_2026-01-05_2026-02-04', 'Deterministic period ID prevents duplicates');
assert.equal(payroll.absentDays, 1, 'Attendance on 2026-02-05 must be excluded from Cycle 1');
assert.equal(payroll.overtimeHours, 5, 'Overtime on 2026-02-05 must be excluded from Cycle 1');
assert.equal(payroll.payableWorkingDays, 1.5);
assert.equal(payroll.monthlyBasicSalary, 1500);
assert.equal(payroll.overtimePay, 1000);
assert.equal(payroll.grossEarnings, 5000);
assert.equal(payroll.unpaidLeaveDeduction, 0);
assert.equal(payroll.advanceRecovery, 2000, 'Manual advance recovery must be applied accurately');
assert.equal(payroll.totalDeductions, 2500);
assert.equal(payroll.netSalary, 2500);
assert.equal(breakdown.dailyRate, 1000);
assert.equal(breakdown.absentDeduction, 1000);
assert.equal(breakdown.halfDayDeduction, 500);
assert.equal(breakdown.advanceAllocations.length, 1);
assert.equal(breakdown.advanceAllocations[0].remainingAfter, 0);

// Manual adjustment via applyPayrollManualAdjustments updates totalDeductions & netSalary accurately
const manuallyAdjusted = payrollService.applyPayrollManualAdjustments(payrollDefault, {
  allowances: payrollDefault.allowances,
  bonus: payrollDefault.bonus,
  advanceRecovery: 1200,
  otherDeductions: payrollDefault.otherDeductions,
});
assert.equal(manuallyAdjusted.advanceRecovery, 1200);
assert.equal(manuallyAdjusted.totalDeductions, 1700);
assert.equal(manuallyAdjusted.netSalary, 3300);

// Manual advance exceeding earned gross yields exact negative balance (Extra Given)
const overRecovered = payrollService.applyPayrollManualAdjustments(payrollDefault, {
  allowances: payrollDefault.allowances,
  bonus: payrollDefault.bonus,
  advanceRecovery: 5200,
  otherDeductions: payrollDefault.otherDeductions,
});
assert.equal(overRecovered.netSalary, -700, 'Manual adjustments must preserve signed negative balance (-700)');

// Recalculating preserves manual advanceRecovery (both 1200 and 0) and reflects Net Payable
const recalcedPreserved = payrollService.recalculatePayrollStatement({
  existingRecord: manuallyAdjusted,
  employee: syntheticEmp,
  attendanceRecords: syntheticAttendance,
  approvedLeaves: [],
  activeAdvances: syntheticAdvances,
  settings: syntheticSettings,
  referenceDateISO: '2026-02-05',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(recalcedPreserved.record.advanceRecovery, 1200, 'Recalc must preserve manual advance recovery');
assert.equal(recalcedPreserved.record.netSalary, 3300);

const recalcedZeroPreserved = payrollService.recalculatePayrollStatement({
  existingRecord: payrollDefault,
  employee: syntheticEmp,
  attendanceRecords: syntheticAttendance,
  approvedLeaves: [],
  activeAdvances: syntheticAdvances,
  settings: syntheticSettings,
  referenceDateISO: '2026-02-05',
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(recalcedZeroPreserved.record.advanceRecovery, 0, 'Recalc must preserve manual 0 advance recovery');
assert.equal(recalcedZeroPreserved.record.netSalary, 4500);

// Settlement updates mark ADV-1 settled when paid with manual recovery
const settledUpdates = buildAdvanceSettlementUpdates(payroll, syntheticAdvances);
assert.equal(settledUpdates.length, 1);
assert.equal(settledUpdates[0].id, 'ADV-1');
assert.equal(settledUpdates[0].status, 'settled');
assert.equal(settledUpdates[0].outstandingBalance, 0);

// 7. Daily-Wage Worker Automated Pro-Rata (e.g., Drivers / Labours)
const driverEmp = {
  ...emp1,
  id: 'EMP-DRV',
  department: 'Drivers',
  joiningDate: '2026-01-12',
  monthlySalary: 0,
  dailyWage: 800,
  overtimeRatePerHour: 150,
};
const driverAttendance = [
  { ...dataset.attendance[0], id: 'D1', employeeId: 'EMP-DRV', date: '2026-01-12', status: 'present' as const, overtimeHours: 2 },
  { ...dataset.attendance[0], id: 'D2', employeeId: 'EMP-DRV', date: '2026-01-13', status: 'present' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'D3', employeeId: 'EMP-DRV', date: '2026-01-14', status: 'half_day' as const, overtimeHours: 0 },
  { ...dataset.attendance[0], id: 'D4', employeeId: 'EMP-DRV', date: '2026-01-15', status: 'absent' as const, overtimeHours: 0 },
];
const driverRes = calculatePayrollWithBreakdown({
  employee: driverEmp,
  payrollStartDate: '2026-01-12',
  payrollEndDate: '2026-02-11',
  cycleNumber: 1,
  attendanceRecords: driverAttendance,
  approvedLeaves: [],
  activeAdvances: [],
  settings: { ...settings, publicHolidays: [] },
  referenceDateISO: '2026-02-12',
  adminEmails: ['nitin7170@gmail.com'],
});
// 2 present + 0.5 half_day = 2.5 payable days * 800 = 2000 earned basic + 2h * 150 = 300 OT = 2300 Net
assert.equal(driverRes.breakdown.prorationBasis, 'daily_wage_prorata');
assert.equal(driverRes.record.payableWorkingDays, 2.5);
assert.equal(driverRes.record.monthlyBasicSalary, 2000);
assert.equal(driverRes.record.overtimePay, 300);
assert.equal(driverRes.record.netSalary, 2300);

// Overlap & duplicate blocking via PayrollService
assert.ok(hasOverlappingPayrollPeriod('EMP-TEST', '2026-02-01', '2026-02-28', [payroll]));
assert.equal(hasOverlappingPayrollPeriod('EMP-TEST', '2026-02-05', '2026-03-04', [payroll]), null);
const dupOutcome = generateEmployeePayrollStatement({
  employee: syntheticEmp,
  cycle: empAC1,
  existingPayrolls: [payroll],
  attendanceRecords: syntheticAttendance,
  approvedLeaves: [],
  activeAdvances: syntheticAdvances,
  settings: syntheticSettings,
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(dupOutcome.ok, false);
if (!dupOutcome.ok) assert.equal(dupOutcome.code, 'DUPLICATE');
assert.equal(
  calculateEmployeePayroll({
    employee: syntheticEmp,
    payrollStartDate: '2026-01-05',
    payrollEndDate: '2026-02-04',
    cycleNumber: 1,
    attendanceRecords: syntheticAttendance,
    approvedLeaves: [],
    activeAdvances: syntheticAdvances,
    settings: syntheticSettings,
    allowances: 1500,
    bonus: 1000,
    otherDeductions: 500,
    referenceDateISO: '2026-02-05',
    adminEmails: ['nitin7170@gmail.com'],
  }).netSalary,
  4500
);
console.log('[PASS] Core PayrollCalculationService (attendance-driven pro-rata Rs 22k/2d = Rs 1,466.67, manual-only advance recovery, daily-wage & overlap guard)');

// 8. Leave balance calculation & INR words conversion
const bal = calculateLeaveBalance('EMP-004', dataset.leaves, settings);
assert.equal(bal.sickUsed, 2);
assert.equal(bal.sickRemaining, settings.sickLeaveQuotaPerYear - 2);
assert.equal(numberToIndianWords(29500), 'Rupees Twenty Nine Thousand Five Hundred Only');
console.log('[PASS] Leave balance engine & INR payslip amount-in-words converter');

// ============================================================================
// 9. COMPLETE SALARY PAYMENT MANAGEMENT TEST SUITE
// ============================================================================
const superAdminActor = {
  uid: 'uid-super',
  email: 'nitin7170@gmail.com',
  displayName: 'Nitin Jain',
  role: 'SUPER_ADMIN' as const,
};
const accountsAdminActor = {
  uid: 'uid-acc',
  email: 'accounts@jain.local',
  displayName: 'Accounts Manager',
  role: 'ACCOUNTS_ADMIN' as const,
};
const hrAdminActor = {
  uid: 'uid-hr',
  email: 'hr@jain.local',
  displayName: 'HR Admin',
  role: 'HR_ADMIN' as const,
};
const empActor = {
  uid: 'uid-emp',
  email: 'emp@jain.local',
  displayName: 'Staff User',
  role: 'EMPLOYEE' as const,
};

const baseDraftPayroll = {
  ...payrollDefault,
  id: 'EMP-PAY_2026-10-05_2026-11-04',
  employeeId: 'EMP-001',
  employeeName: 'Amit Sharma',
  status: 'draft' as const,
  netSalary: 10000,
  grossEarnings: 10000,
  totalDeductions: 0,
  advanceRecovery: 0,
};

// 9a. Unapproved payroll (draft & under_review) MUST block payment
const unapprovedDraftRes = validateAndBuildSalaryPayment({
  payroll: baseDraftPayroll,
  employee: emp1,
  existingPayments: [],
  amountPaid: 10000,
  paymentDate: '2026-11-05',
  paymentMethod: 'cash',
  transactionRef: '',
  remarks: '',
  idempotencyKey: 'idem-draft-block',
  actor: superAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(unapprovedDraftRes.ok, false);
if (!unapprovedDraftRes.ok) assert.equal(unapprovedDraftRes.code, 'NOT_APPROVED');

const unapprovedReviewRes = validateAndBuildSalaryPayment({
  payroll: { ...baseDraftPayroll, status: 'under_review' },
  employee: emp1,
  existingPayments: [],
  amountPaid: 10000,
  paymentDate: '2026-11-05',
  paymentMethod: 'upi',
  transactionRef: 'UPI-001',
  remarks: '',
  idempotencyKey: 'idem-review-block',
  actor: superAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(unapprovedReviewRes.ok, false);
if (!unapprovedReviewRes.ok) assert.equal(unapprovedReviewRes.code, 'NOT_APPROVED');

// 9b. Multi-admin role permissions (HR_ADMIN & EMPLOYEE blocked, ACCOUNTS_ADMIN & SUPER_ADMIN allowed)
const approvedPayroll1 = { ...baseDraftPayroll, status: 'approved' as const, approvedBy: 'Nitin Jain' };
for (const unauthorizedActor of [hrAdminActor, empActor]) {
  const denied = validateAndBuildSalaryPayment({
    payroll: approvedPayroll1,
    employee: emp1,
    existingPayments: [],
    amountPaid: 10000,
    paymentDate: '2026-11-05',
    paymentMethod: 'cash',
    transactionRef: '',
    remarks: '',
    idempotencyKey: `idem-unauth-${unauthorizedActor.role}`,
    actor: unauthorizedActor,
    adminEmails: ['nitin7170@gmail.com'],
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, 'UNAUTHORIZED');
}

// 9c. Full Cash Payment -> transitions status to PAID, preserves approved netSalary untouched
const cashFull = validateAndBuildSalaryPayment({
  payroll: approvedPayroll1,
  employee: emp1,
  existingPayments: [],
  amountPaid: 10000,
  paymentDate: '2026-11-05',
  paymentMethod: 'cash',
  transactionRef: 'CASH-VCH-01',
  remarks: 'Paid cash at office',
  idempotencyKey: 'idem-cash-1',
  actor: accountsAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
  nowMs: 1762300000000,
});
assert.equal(cashFull.ok, true);
assert.ok(cashFull.ok);
assert.equal(cashFull.updatedPayroll.status, 'paid');
assert.equal(cashFull.updatedPayroll.netSalary, 10000, 'Approved salary must never be mutated by payment');
assert.equal(cashFull.payment.status, 'completed');
assert.equal(cashFull.payment.remainingBalanceAfter, 0);
assert.equal(cashFull.payment.recordedByName, 'Accounts Manager');
assert.equal(cashFull.shouldSettleAdvances, false);

// 9d. Duplicate payment & double payment prevention after PAID
const doublePayBlocked = validateAndBuildSalaryPayment({
  payroll: cashFull.updatedPayroll,
  employee: emp1,
  existingPayments: [cashFull.payment],
  amountPaid: 1000,
  paymentDate: '2026-11-05',
  paymentMethod: 'cash',
  transactionRef: '',
  remarks: '',
  idempotencyKey: 'idem-double-pay-block',
  actor: superAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(doublePayBlocked.ok, false);
if (!doublePayBlocked.ok) assert.equal(doublePayBlocked.code, 'ALREADY_PAID');

// 9e. Partial UPI Payment -> transitions to PARTIALLY_PAID & calculates remaining balance accurately
const approvedPayroll2 = {
  ...approvedPayroll1,
  id: 'EMP-PAY2_2026-10-05_2026-11-04',
  employeeId: 'EMP-002',
  employeeName: 'Pooja Verma',
  netSalary: 12000,
  grossEarnings: 12000,
};
const upiPartial = validateAndBuildSalaryPayment({
  payroll: approvedPayroll2,
  employee: dataset.employees[1],
  existingPayments: [],
  amountPaid: 5000,
  paymentDate: '2026-11-06',
  paymentMethod: 'upi',
  transactionRef: 'UPI99887766',
  remarks: '1st installment via UPI',
  idempotencyKey: 'idem-upi-1',
  actor: superAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
  nowMs: 1762386400000,
});
assert.equal(upiPartial.ok, true);
assert.ok(upiPartial.ok);
assert.equal(upiPartial.updatedPayroll.status, 'partially_paid');
assert.equal(upiPartial.payment.status, 'partial');
assert.equal(upiPartial.payment.cumulativePaidAfter, 5000);
assert.equal(upiPartial.payment.remainingBalanceAfter, 7000);

// 9f. Duplicate idempotencyKey, duplicate transactionRef, and overpayment checks on partial payroll
const dupIdem = validateAndBuildSalaryPayment({
  payroll: upiPartial.updatedPayroll,
  employee: dataset.employees[1],
  existingPayments: [upiPartial.payment],
  amountPaid: 5000,
  paymentDate: '2026-11-06',
  paymentMethod: 'upi',
  transactionRef: 'UPI-DIFFERENT',
  remarks: '',
  idempotencyKey: 'idem-upi-1',
  actor: superAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(dupIdem.ok, false);
if (!dupIdem.ok) assert.equal(dupIdem.code, 'DUPLICATE_PAYMENT');

const dupRef = validateAndBuildSalaryPayment({
  payroll: upiPartial.updatedPayroll,
  employee: dataset.employees[1],
  existingPayments: [upiPartial.payment],
  amountPaid: 2000,
  paymentDate: '2026-11-06',
  paymentMethod: 'upi',
  transactionRef: 'upi99887766', // case-insensitive duplicate ref
  remarks: '',
  idempotencyKey: 'idem-upi-2',
  actor: superAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(dupRef.ok, false);
if (!dupRef.ok) assert.equal(dupRef.code, 'DUPLICATE_PAYMENT');

const overPay = validateAndBuildSalaryPayment({
  payroll: upiPartial.updatedPayroll,
  employee: dataset.employees[1],
  existingPayments: [upiPartial.payment],
  amountPaid: 7500, // exceeds remaining 7000
  paymentDate: '2026-11-07',
  paymentMethod: 'bank_transfer',
  transactionRef: 'UTR-OVER',
  remarks: '',
  idempotencyKey: 'idem-over-1',
  actor: superAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
});
assert.equal(overPay.ok, false);
if (!overPay.ok) assert.equal(overPay.code, 'OVERPAYMENT');

// 9g. Bank Transfer completing remaining balance -> transitions to PAID (offline idempotent ID check)
const bankFinal = validateAndBuildSalaryPayment({
  payroll: upiPartial.updatedPayroll,
  employee: dataset.employees[1],
  existingPayments: [upiPartial.payment],
  amountPaid: 7000,
  paymentDate: '2026-11-07',
  paymentMethod: 'bank_transfer',
  transactionRef: 'UTR20261107001',
  remarks: 'Final balance settled via NEFT',
  idempotencyKey: 'idem-bank-2',
  actor: accountsAdminActor,
  adminEmails: ['nitin7170@gmail.com'],
  nowMs: 1762472800000,
});
assert.equal(bankFinal.ok, true);
assert.ok(bankFinal.ok);
assert.equal(bankFinal.updatedPayroll.status, 'paid');
assert.equal(bankFinal.payment.status, 'completed');
assert.equal(bankFinal.payment.cumulativePaidAfter, 12000);
assert.equal(bankFinal.payment.remainingBalanceAfter, 0);
assert.notEqual(upiPartial.payment.id, bankFinal.payment.id, 'Offline payment IDs must be unique');

// 9h. Authorized Payment Reversal preserves record & recalculates payroll back to partially_paid
const revRes = buildPaymentReversal({
  payment: bankFinal.payment,
  payroll: bankFinal.updatedPayroll,
  existingPayments: [upiPartial.payment, bankFinal.payment],
  reason: 'Bank transfer bounced due to IFSC mismatch',
  actor: superAdminActor,
  nowMs: 1762500000000,
});
assert.equal(revRes.ok, true);
assert.ok(revRes.ok);
assert.equal(revRes.reversedPayment.status, 'reversed');
assert.equal(revRes.reversedPayment.reversalReason, 'Bank transfer bounced due to IFSC mismatch');
assert.equal(revRes.updatedPayroll.status, 'partially_paid');
const summaryAfterRev = getPayrollPaymentSummary(revRes.updatedPayroll, [
  upiPartial.payment,
  revRes.reversedPayment,
]);
assert.equal(summaryAfterRev.totalPaid, 5000);
assert.equal(summaryAfterRev.remainingBalance, 7000);

// 9i. Dashboard KPI Totals (Total Payroll, Pending Salary, Approved Salary, Salary Paid)
const allPayrollsForKpi = [
  cashFull.updatedPayroll, // paid 10,000
  revRes.updatedPayroll, // partially_paid (12,000 net; 5,000 paid; 7,000 due)
  { ...baseDraftPayroll, id: 'DRAFT-3', netSalary: 8000, status: 'draft' as const }, // pending 8,000
];
const allPaymentsForKpi = [cashFull.payment, upiPartial.payment, revRes.reversedPayment];
const kpis = computePayrollDashboardTotals({
  payrolls: allPayrollsForKpi,
  payments: allPaymentsForKpi,
  currentCyclePreviewAmounts: [
    { payroll: cashFull.updatedPayroll, previewNetSalary: cashFull.updatedPayroll.netSalary },
    { payroll: revRes.updatedPayroll, previewNetSalary: revRes.updatedPayroll.netSalary },
    { payroll: allPayrollsForKpi[2], previewNetSalary: allPayrollsForKpi[2].netSalary },
  ],
});
assert.equal(kpis.totalPayroll, 30000);
assert.equal(kpis.salaryPaid, 15000); // 10,000 + 5,000 (reversed 7,000 excluded!)
assert.equal(kpis.approvedSalary, 7000); // remaining approved unpaid balance
assert.equal(kpis.pendingSalary, 15000); // 8,000 draft + 7,000 unpaid partial

// 9j. Payment Receipt WhatsApp share text formatting
const receiptMsg = buildPaymentWhatsAppText({
  payment: cashFull.payment,
  businessName: settings.businessName,
});
assert.ok(receiptMsg.includes(settings.businessName));
assert.ok(receiptMsg.includes(cashFull.payment.receiptNumber));
assert.ok(receiptMsg.includes('CASH-VCH-01'));
assert.ok(receiptMsg.includes('PAID IN FULL'));

console.log(
  '[PASS] Complete Salary Payment Management suite (Cash, UPI, Bank Transfer, Partial, Full, Duplicate/Overpayment guards, Reversal audit, Dashboard KPIs, Receipt formatting & RBAC)'
);

console.log('\nAll verification tests passed!');
