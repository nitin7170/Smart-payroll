import type {
  AttendanceCorrection,
  AttendanceRecord,
  AuditLog,
  BusinessSettings,
  Employee,
  LeaveRequest,
  PayrollRecord,
  SalaryAdvance,
} from '../types/models';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL } from '../services/firebase';
import { calculateEmployeePayroll } from '../services/payrollService';
import {
  calculateAttendanceMetrics,
  getCurrentMonthYYYYMM,
  getTodayISO,
} from './calculations';

export const DEMO_EMPLOYEE_EMAILS = new Set<string>([
  'rajesh.sharma@jainenterprises.in',
  'priya.m@jainenterprises.in',
  'vikram.r@jainenterprises.in',
  'neha.a@jainenterprises.in',
  'suresh.v@jainenterprises.in',
  'amit.j@jainenterprises.in',
  'deepak.m@jainenterprises.in',
  'kavita.c@jainenterprises.in',
  'rohan.s@jainenterprises.in',
  'manoj.k@jainenterprises.in',
]);

export const DEMO_EMPLOYEE_NAMES = new Set<string>([
  'Rajesh Kumar Sharma',
  'Priya Maheshwari',
  'Vikram Singh Rathore',
  'Neha Agarwal',
  'Suresh Chand Verma',
  'Amit Kumar Jain',
  'Deepak Meena',
  'Kavita Choudhary',
  'Rohan Saini',
  'Manoj Kumawat',
]);

export function getDefaultBusinessSettings(adminEmails: string[] = [BOOTSTRAPPED_SUPER_ADMIN_EMAIL]): BusinessSettings {
  const year = new Date().getFullYear();
  return {
    id: 'business_config',
    businessName: 'Jain Enterprises & Traders',
    businessLogoUrl: '',
    officeAddress: '42 Commercial Complex, Ring Road, Jaipur, Rajasthan 302001',
    workplaceLocations: [
      {
        id: 'loc_hq',
        name: 'Head Office — Ring Road',
        latitude: 26.9124,
        longitude: 75.7873,
        radiusMeters: 150,
      },
      {
        id: 'loc_warehouse',
        name: 'Central Warehouse — Sitapura',
        latitude: 26.7862,
        longitude: 75.8397,
        radiusMeters: 250,
      },
    ],
    defaultRadiusMeters: 150,
    workStartTime: '09:30',
    workEndTime: '18:30',
    gracePeriodMinutes: 15,
    halfDayHoursThreshold: 4.5,
    fullDayHoursThreshold: 8,
    overtimeEnabled: true,
    overtimeMultiplier: 1.5,
    weeklyOffDays: [0], // Sunday
    publicHolidays: [
      { date: `${year}-01-26`, name: 'Republic Day' },
      { date: `${year}-08-15`, name: 'Independence Day' },
      { date: `${year}-10-02`, name: 'Gandhi Jayanti' },
      { date: `${year}-11-01`, name: 'Diwali Holiday' },
    ],
    salaryCalculationMethod: 'calendar_days',
    payrollCycleMode: 'joining_date',
    endOfMonthPolicy: 'clamp_to_month_end',
    paidLeaveQuotaPerYear: 12,
    casualLeaveQuotaPerYear: 6,
    sickLeaveQuotaPerYear: 6,
    pfEnabled: false,
    pfEmployeeRatePct: 12,
    pfEmployerRatePct: 12,
    pfWageCeiling: 15000,
    esiEnabled: false,
    esiEmployeeRatePct: 0.75,
    esiEmployerRatePct: 3.25,
    esiWageCeiling: 21000,
    payrollCycleDay: 1,
    currency: 'INR',
    dateFormat: 'DD-MM-YYYY',
    qrRotationSecret: 'JAIN-SECURE-QR-2026',
    adminEmails: Array.from(new Set(adminEmails)).slice(0, 10),
    clientUpdatedAt: Date.now(),
  };
}

export function buildRealisticTestData(adminEmailsInput: string[] = [BOOTSTRAPPED_SUPER_ADMIN_EMAIL]): {
  settings: BusinessSettings;
  employees: Employee[];
  attendance: AttendanceRecord[];
  corrections: AttendanceCorrection[];
  leaves: LeaveRequest[];
  advances: SalaryAdvance[];
  payrolls: PayrollRecord[];
  auditLogs: AuditLog[];
} {
  const adminEmails = Array.from(new Set([BOOTSTRAPPED_SUPER_ADMIN_EMAIL, ...adminEmailsInput])).slice(0, 10);
  const settings = getDefaultBusinessSettings(adminEmails);
  const now = Date.now();
  const todayISO = getTodayISO();
  const currentMonth = getCurrentMonthYYYYMM();

  // Compute previous month YYYY-MM
  const [curY, curM] = currentMonth.split('-').map(Number);
  const prevDate = new Date(curY, curM - 2, 1);
  const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const rawEmployees: Omit<Employee, 'adminEmails' | 'clientUpdatedAt'>[] = [
    {
      id: 'EMP-001',
      employeeCode: 'EMP-001',
      fullName: 'Rajesh Kumar Sharma',
      email: 'rajesh.sharma@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011201',
      address: '18 Vaishali Nagar, Jaipur',
      joiningDate: '2022-04-01',
      designation: 'Operations Manager',
      department: 'Operations',
      status: 'active',
      monthlySalary: 42000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 260,
      bankName: 'HDFC Bank',
      bankAccountNumber: '50100234881201',
      bankIfsc: 'HDFC0000142',
      emergencyContactName: 'Sunita Sharma',
      emergencyContactPhone: '9829011299',
      photoUrl: '',
    },
    {
      id: 'EMP-002',
      employeeCode: 'EMP-002',
      fullName: 'Priya Maheshwari',
      email: 'priya.m@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011202',
      address: 'B-12 Malviya Nagar, Jaipur',
      joiningDate: '2022-09-15',
      designation: 'Senior Accountant',
      department: 'Accounts',
      status: 'active',
      monthlySalary: 36000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 225,
      bankName: 'ICICI Bank',
      bankAccountNumber: '001201552341',
      bankIfsc: 'ICIC0000012',
      emergencyContactName: 'Anil Maheshwari',
      emergencyContactPhone: '9829011288',
      photoUrl: '',
    },
    {
      id: 'EMP-003',
      employeeCode: 'EMP-003',
      fullName: 'Vikram Singh Rathore',
      email: 'vikram.r@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011203',
      address: '45 Mansarovar Sector 4, Jaipur',
      joiningDate: '2023-01-10',
      designation: 'Senior Sales Executive',
      department: 'Sales',
      status: 'active',
      monthlySalary: 28000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 180,
      bankName: 'State Bank of India',
      bankAccountNumber: '31094827160',
      bankIfsc: 'SBIN0004321',
      emergencyContactName: 'Meera Rathore',
      emergencyContactPhone: '9829011277',
      photoUrl: '',
    },
    {
      id: 'EMP-004',
      employeeCode: 'EMP-004',
      fullName: 'Neha Agarwal',
      email: 'neha.a@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011204',
      address: '72 Raja Park, Jaipur',
      joiningDate: '2023-05-01',
      designation: 'HR & Billing Coordinator',
      department: 'Administration',
      status: 'active',
      monthlySalary: 26000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 165,
      bankName: 'Axis Bank',
      bankAccountNumber: '91801003482190',
      bankIfsc: 'UTIB0000184',
      emergencyContactName: 'Ramesh Agarwal',
      emergencyContactPhone: '9829011266',
      photoUrl: '',
    },
    {
      id: 'EMP-005',
      employeeCode: 'EMP-005',
      fullName: 'Suresh Chand Verma',
      email: 'suresh.v@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011205',
      address: '104 Sanganer Main Road, Jaipur',
      joiningDate: '2021-11-12',
      designation: 'Warehouse Supervisor',
      department: 'Inventory',
      status: 'active',
      monthlySalary: 24000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:00',
      shiftEndTime: '18:00',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 155,
      bankName: 'Punjab National Bank',
      bankAccountNumber: '04120001029384',
      bankIfsc: 'PUNB0041200',
      emergencyContactName: 'Kamla Verma',
      emergencyContactPhone: '9829011255',
      photoUrl: '',
    },
    {
      id: 'EMP-006',
      employeeCode: 'EMP-006',
      fullName: 'Amit Kumar Jain',
      email: 'amit.j@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011206',
      address: '9 Johari Bazar Lane, Jaipur',
      joiningDate: '2023-08-20',
      designation: 'Sales Representative',
      department: 'Sales',
      status: 'active',
      monthlySalary: 22000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 140,
      bankName: 'HDFC Bank',
      bankAccountNumber: '50100459921034',
      bankIfsc: 'HDFC0000142',
      emergencyContactName: 'Prakash Jain',
      emergencyContactPhone: '9829011244',
      photoUrl: '',
    },
    {
      id: 'EMP-007',
      employeeCode: 'EMP-007',
      fullName: 'Deepak Meena',
      email: 'deepak.m@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011207',
      address: '27 Jagatpura Extension, Jaipur',
      joiningDate: '2024-02-05',
      designation: 'Dispatch Executive',
      department: 'Dispatch',
      status: 'active',
      monthlySalary: 19500,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:00',
      shiftEndTime: '18:00',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 125,
      bankName: 'Bank of Baroda',
      bankAccountNumber: '29180100019283',
      bankIfsc: 'BARB0JAIPUR',
      emergencyContactName: 'Harish Meena',
      emergencyContactPhone: '9829011233',
      photoUrl: '',
    },
    {
      id: 'EMP-008',
      employeeCode: 'EMP-008',
      fullName: 'Kavita Choudhary',
      email: 'kavita.c@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011208',
      address: '63 Tonk Road, Jaipur',
      joiningDate: '2024-04-10',
      designation: 'Accounts Assistant',
      department: 'Accounts',
      status: 'active',
      monthlySalary: 21000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 135,
      bankName: 'ICICI Bank',
      bankAccountNumber: '001201887412',
      bankIfsc: 'ICIC0000012',
      emergencyContactName: 'Mahendra Choudhary',
      emergencyContactPhone: '9829011222',
      photoUrl: '',
    },
    {
      id: 'EMP-009',
      employeeCode: 'EMP-009',
      fullName: 'Rohan Saini',
      email: 'rohan.s@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011209',
      address: '11 Sodala Circle, Jaipur',
      joiningDate: '2024-07-01',
      designation: 'Store Keeper',
      department: 'Inventory',
      status: 'active',
      monthlySalary: 18000,
      dailyWage: 0,
      workingHours: 9,
      shiftStartTime: '09:00',
      shiftEndTime: '18:00',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 115,
      bankName: 'State Bank of India',
      bankAccountNumber: '38910472819',
      bankIfsc: 'SBIN0004321',
      emergencyContactName: 'Gopal Saini',
      emergencyContactPhone: '9829011211',
      photoUrl: '',
    },
    {
      id: 'EMP-010',
      employeeCode: 'EMP-010',
      fullName: 'Manoj Kumawat',
      email: 'manoj.k@jainenterprises.in',
      employeeUid: '',
      mobile: '9829011210',
      address: '88 Sitapura Industrial Area, Jaipur',
      joiningDate: '2024-09-15',
      designation: 'Delivery & Logistics Helper',
      department: 'Dispatch',
      status: 'active',
      monthlySalary: 16500,
      dailyWage: 550,
      workingHours: 9,
      shiftStartTime: '09:00',
      shiftEndTime: '18:00',
      weeklyOff: 'Sunday',
      overtimeRatePerHour: 105,
      bankName: 'Canara Bank',
      bankAccountNumber: '1209101045982',
      bankIfsc: 'CNRB0001209',
      emergencyContactName: 'Sita Kumawat',
      emergencyContactPhone: '9829011200',
      photoUrl: '',
    },
  ];

  const employees: Employee[] = rawEmployees.map((e) => ({
    ...e,
    adminEmails,
    clientUpdatedAt: now,
  }));

  // Generate realistic attendance for current month up to today + previous month
  const attendance: AttendanceRecord[] = [];
  const todayDayNum = Number(todayISO.slice(8, 10));
  const methods: AttendanceRecord['method'][] = ['gps', 'qr', 'biometric', 'mobile', 'manual'];

  const generateMonthAttendance = (monthStr: string, maxDay: number) => {
    const [y, m] = monthStr.split('-').map(Number);
    for (let day = 1; day <= maxDay; day++) {
      const dateISO = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dow = new Date(y, m - 1, day).getDay();

      employees.forEach((emp, empIdx) => {
        // Leave last 2 employees unmarked for today so Dashboard "Pending Attendance" is realistic
        if (dateISO === todayISO && empIdx >= 8) {
          return;
        }

        if (dow === 0) {
          attendance.push({
            id: `${emp.id}_${dateISO}`,
            employeeId: emp.id,
            employeeName: emp.fullName,
            employeeUid: emp.employeeUid,
            date: dateISO,
            status: 'weekly_off',
            method: 'manual',
            shiftName: 'Weekly Off',
            checkInTime: '',
            checkOutTime: '',
            workHours: 0,
            isLate: false,
            lateMinutes: 0,
            isEarlyDeparture: false,
            earlyDepartureMinutes: 0,
            overtimeHours: 0,
            missingCheckOut: false,
            checkInLat: 0,
            checkInLng: 0,
            checkOutLat: 0,
            checkOutLng: 0,
            distanceMeters: 0,
            locationSuspicious: false,
            suspiciousReason: '',
            qrTokenUsed: '',
            notes: 'Scheduled Sunday off',
            markedBy: 'System Schedule',
            adminEmails,
            clientUpdatedAt: now,
          });
          return;
        }

        const seedVal = (day * 13 + empIdx * 7) % 29;
        let status: AttendanceRecord['status'] = 'present';
        let checkIn = emp.shiftStartTime === '09:00' ? '08:56' : '09:25';
        let checkOut = emp.shiftEndTime === '18:00' ? '18:05' : '18:35';
        const method = methods[(day + empIdx) % methods.length];
        let locationSuspicious = false;
        let suspiciousReason = '';
        let distanceMeters = method === 'gps' ? 32 + ((day + empIdx) % 45) : 0;

        if (dateISO === todayISO) {
          if (empIdx === 5) {
            status = 'absent';
            checkIn = '';
            checkOut = '';
          } else if (empIdx === 6) {
            status = 'paid_leave';
            checkIn = '';
            checkOut = '';
          } else if (empIdx === 2) {
            checkIn = '10:05'; // Late arrival today
            checkOut = ''; // Still checked in
          } else if (empIdx === 7) {
            checkIn = '09:58'; // Late arrival today
            checkOut = '';
            distanceMeters = 420;
            locationSuspicious = true;
            suspiciousReason = 'Outside permitted radius (420m from Head Office — Ring Road, limit 150m)';
          } else {
            checkOut = ''; // Active shift today
          }
        } else {
          if (seedVal === 1) {
            status = 'absent';
            checkIn = '';
            checkOut = '';
          } else if (seedVal === 2) {
            status = 'half_day';
            checkIn = '09:30';
            checkOut = '13:45';
          } else if (seedVal === 3) {
            status = 'paid_leave';
            checkIn = '';
            checkOut = '';
          } else if (seedVal === 4) {
            status = 'unpaid_leave';
            checkIn = '';
            checkOut = '';
          } else if (seedVal === 5 || seedVal === 6) {
            checkIn = emp.shiftStartTime === '09:00' ? '09:32' : '10:04'; // Late
            checkOut = emp.shiftEndTime === '18:00' ? '18:10' : '18:40';
          } else if (seedVal === 7 || seedVal === 8) {
            // Overtime
            checkIn = emp.shiftStartTime === '09:00' ? '08:55' : '09:20';
            checkOut = emp.shiftEndTime === '18:00' ? '20:15' : '20:45';
          }
        }

        const metrics = calculateAttendanceMetrics({
          checkInTime: checkIn,
          checkOutTime: checkOut,
          employee: emp,
          settings,
          statusOverride: status,
        });

        attendance.push({
          id: `${emp.id}_${dateISO}`,
          employeeId: emp.id,
          employeeName: emp.fullName,
          employeeUid: emp.employeeUid,
          date: dateISO,
          status,
          method,
          shiftName: emp.shiftStartTime === '09:00' ? 'Morning Shift' : 'General Shift',
          checkInTime: checkIn,
          checkOutTime: checkOut,
          workHours: metrics.workHours,
          isLate: status === 'present' || status === 'half_day' ? metrics.isLate : false,
          lateMinutes: status === 'present' || status === 'half_day' ? metrics.lateMinutes : 0,
          isEarlyDeparture: status === 'present' ? metrics.isEarlyDeparture : false,
          earlyDepartureMinutes: status === 'present' ? metrics.earlyDepartureMinutes : 0,
          overtimeHours: status === 'present' ? metrics.overtimeHours : 0,
          missingCheckOut: dateISO !== todayISO && status === 'present' && checkIn !== '' && checkOut === '',
          checkInLat: method === 'gps' ? 26.9124 + empIdx * 0.0001 : 0,
          checkInLng: method === 'gps' ? 75.7873 + empIdx * 0.0001 : 0,
          checkOutLat: method === 'gps' && checkOut ? 26.9125 : 0,
          checkOutLng: method === 'gps' && checkOut ? 75.7874 : 0,
          distanceMeters,
          locationSuspicious,
          suspiciousReason,
          qrTokenUsed: method === 'qr' ? `JAIN-ATT-${dateISO}-VERIFIED` : '',
          notes: '',
          markedBy: method === 'manual' ? 'Super Admin' : emp.fullName,
          adminEmails,
          clientUpdatedAt: now,
        });
      });
    }
  };

  const prevMonthDays = new Date(curY, curM - 1, 0).getDate();
  generateMonthAttendance(prevMonth, prevMonthDays);
  generateMonthAttendance(currentMonth, todayDayNum);

  const leaves: LeaveRequest[] = [
    {
      id: `LV-${currentMonth}-001`,
      employeeId: 'EMP-007',
      employeeName: 'Deepak Meena',
      employeeUid: '',
      leaveType: 'casual',
      startDate: todayISO,
      endDate: todayISO,
      days: 1,
      reason: 'Family function at home',
      status: 'approved',
      approvedBy: 'Super Admin',
      rejectionReason: '',
      adminEmails,
      clientUpdatedAt: now,
    },
    {
      id: `LV-${currentMonth}-002`,
      employeeId: 'EMP-004',
      employeeName: 'Neha Agarwal',
      employeeUid: '',
      leaveType: 'sick',
      startDate: `${currentMonth}-05`,
      endDate: `${currentMonth}-06`,
      days: 2,
      reason: 'Seasonal fever and doctor advised rest',
      status: 'approved',
      approvedBy: 'Super Admin',
      rejectionReason: '',
      adminEmails,
      clientUpdatedAt: now,
    },
    {
      id: `LV-${currentMonth}-003`,
      employeeId: 'EMP-003',
      employeeName: 'Vikram Singh Rathore',
      employeeUid: '',
      leaveType: 'paid',
      startDate: `${currentMonth}-25`,
      endDate: `${currentMonth}-26`,
      days: 2,
      reason: 'Outstation personal work',
      status: 'pending',
      approvedBy: '',
      rejectionReason: '',
      adminEmails,
      clientUpdatedAt: now,
    },
    {
      id: `LV-${currentMonth}-004`,
      employeeId: 'EMP-009',
      employeeName: 'Rohan Saini',
      employeeUid: '',
      leaveType: 'emergency',
      startDate: `${currentMonth}-22`,
      endDate: `${currentMonth}-22`,
      days: 1,
      reason: 'Urgent medical checkup for parent',
      status: 'pending',
      approvedBy: '',
      rejectionReason: '',
      adminEmails,
      clientUpdatedAt: now,
    },
  ];

  const advances: SalaryAdvance[] = [
    {
      id: 'ADV-001',
      employeeId: 'EMP-003',
      employeeName: 'Vikram Singh Rathore',
      employeeUid: '',
      advanceDate: `${prevMonth}-10`,
      amount: 10000,
      monthlyRecoveryAmount: 2500,
      recoveredAmount: 2500,
      outstandingBalance: 7500,
      reason: 'Two-wheeler repair advance',
      status: 'active',
      recordedBy: 'Super Admin',
      adminEmails,
      clientUpdatedAt: now,
    },
    {
      id: 'ADV-002',
      employeeId: 'EMP-005',
      employeeName: 'Suresh Chand Verma',
      employeeUid: '',
      advanceDate: `${currentMonth}-03`,
      amount: 8000,
      monthlyRecoveryAmount: 2000,
      recoveredAmount: 0,
      outstandingBalance: 8000,
      reason: 'Children school fee payment',
      status: 'active',
      recordedBy: 'Super Admin',
      adminEmails,
      clientUpdatedAt: now,
    },
    {
      id: 'ADV-003',
      employeeId: 'EMP-010',
      employeeName: 'Manoj Kumawat',
      employeeUid: '',
      advanceDate: `${prevMonth}-18`,
      amount: 4000,
      monthlyRecoveryAmount: 1000,
      recoveredAmount: 4000,
      outstandingBalance: 0,
      reason: 'Festival household expense',
      status: 'settled',
      recordedBy: 'Super Admin',
      adminEmails,
      clientUpdatedAt: now,
    },
  ];

  const corrections: AttendanceCorrection[] = [
    {
      id: 'CORR-001',
      attendanceId: `EMP-006_${currentMonth}-12`,
      employeeId: 'EMP-006',
      employeeName: 'Amit Kumar Jain',
      employeeUid: '',
      date: `${currentMonth}-12`,
      requestedCheckIn: '09:30',
      requestedCheckOut: '18:35',
      requestedStatus: 'present',
      reason: 'Forgot to scan QR at evening exit due to urgent client delivery.',
      status: 'pending',
      reviewedBy: '',
      reviewNote: '',
      adminEmails,
      clientUpdatedAt: now,
    },
  ];

  // Calculate previous month payroll (marked PAID) + current month payroll (mix of paid/approved/draft)
  const payrolls: PayrollRecord[] = [];
  employees.forEach((emp, idx) => {
    const prevPay = calculateEmployeePayroll({
      employee: emp,
      monthYYYYMM: prevMonth,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      activeAdvances: advances,
      settings,
      allowances: idx < 4 ? 1500 : 800,
      bonus: idx === 0 ? 2000 : 0,
      otherDeductions: 0,
      adminEmails,
    });
    prevPay.status = 'paid';
    prevPay.paymentDate = `${currentMonth}-02`;
    prevPay.paymentMethod = idx % 2 === 0 ? 'bank_transfer' : 'upi';
    prevPay.transactionRef = `UTR${curY}${String(curM).padStart(2, '0')}00${idx + 11}`;
    prevPay.approvedBy = 'Super Admin';
    payrolls.push(prevPay);

    const curPay = calculateEmployeePayroll({
      employee: emp,
      monthYYYYMM: currentMonth,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      activeAdvances: advances,
      settings,
      allowances: idx < 4 ? 1500 : 800,
      bonus: 0,
      otherDeductions: 0,
      adminEmails,
    });
    if (idx < 3) {
      curPay.status = 'paid';
      curPay.paymentDate = todayISO;
      curPay.paymentMethod = 'bank_transfer';
      curPay.transactionRef = `NEFT${curY}${String(curM).padStart(2, '0')}88${idx + 1}`;
      curPay.approvedBy = 'Super Admin';
    } else if (idx < 6) {
      curPay.status = 'approved';
      curPay.approvedBy = 'Super Admin';
    }
    payrolls.push(curPay);
  });

  const auditLogs: AuditLog[] = [
    {
      id: `LOG-${now}-1`,
      action: 'SEED_INITIALIZED',
      entityType: 'system',
      entityId: 'business_config',
      summary: 'Initialized Jain Attendance & Payroll workspace with 10 employee profiles and historical attendance.',
      actorUid: 'system',
      actorEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
      actorName: 'Super Admin',
      timestampIso: new Date(now).toISOString(),
      adminEmails,
    },
  ];

  return {
    settings,
    employees,
    attendance,
    corrections,
    leaves,
    advances,
    payrolls,
    auditLogs,
  };
}
