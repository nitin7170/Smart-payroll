import Dexie, { type Table } from 'dexie';
import type {
  AdminInvite,
  AdminUser,
  Announcement,
  AttendanceCorrection,
  AttendanceRecord,
  AuditLog,
  BusinessDocument,
  BusinessSettings,
  DailyWorkTask,
  Employee,
  ExpenseClaim,
  LeaveRequest,
  OvertimeEntry,
  PayrollRecord,
  SafetyRecord,
  SalaryAdvance,
  SalaryPayment,
  SyncConflict,
  SyncQueueItem,
} from '../types/models';

export class JainPayrollDatabase extends Dexie {
  settings!: Table<BusinessSettings, string>;
  admins!: Table<AdminUser, string>;
  adminInvites!: Table<AdminInvite, string>;
  employees!: Table<Employee, string>;
  attendance!: Table<AttendanceRecord, string>;
  attendanceCorrections!: Table<AttendanceCorrection, string>;
  leaves!: Table<LeaveRequest, string>;
  payrolls!: Table<PayrollRecord, string>;
  salaryPayments!: Table<SalaryPayment, string>;
  advances!: Table<SalaryAdvance, string>;
  workTasks!: Table<DailyWorkTask, string>;
  overtimeEntries!: Table<OvertimeEntry, string>;
  expenses!: Table<ExpenseClaim, string>;
  safetyRecords!: Table<SafetyRecord, string>;
  businessDocuments!: Table<BusinessDocument, string>;
  announcements!: Table<Announcement, string>;
  auditLogs!: Table<AuditLog, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  syncConflicts!: Table<SyncConflict, string>;

  constructor() {
    super('JainAttendancePayrollDB');

    this.version(1).stores({
      settings: 'id',
      admins: 'uid, email, role, active',
      adminInvites: 'id, email, role, active',
      employees: 'id, employeeCode, fullName, email, employeeUid, department, status',
      attendance: 'id, employeeId, date, status, method, [employeeId+date]',
      attendanceCorrections: 'id, attendanceId, employeeId, date, status',
      leaves: 'id, employeeId, leaveType, startDate, endDate, status',
      payrolls: 'id, employeeId, month, status, [employeeId+month]',
      advances: 'id, employeeId, advanceDate, status',
      auditLogs: 'id, entityType, entityId, timestampIso, actorEmail',
      syncQueue: 'id, collection, docId, queuedAt',
      syncConflicts: 'id, collection, docId, resolved, detectedAt',
    });

    this.version(2).stores({
      settings: 'id',
      admins: 'uid, email, role, active',
      adminInvites: 'id, email, role, active',
      employees: 'id, employeeCode, fullName, email, employeeUid, department, status',
      attendance: 'id, employeeId, date, status, method, [employeeId+date]',
      attendanceCorrections: 'id, attendanceId, employeeId, date, status',
      leaves: 'id, employeeId, leaveType, startDate, endDate, status',
      payrolls: 'id, employeeId, month, status, [employeeId+month]',
      salaryPayments: 'id, payrollId, employeeId, paymentDate, paymentMethod, status, idempotencyKey',
      advances: 'id, employeeId, advanceDate, status',
      auditLogs: 'id, entityType, entityId, timestampIso, actorEmail',
      syncQueue: 'id, collection, docId, queuedAt',
      syncConflicts: 'id, collection, docId, resolved, detectedAt',
    });

    this.version(3).stores({
      settings: 'id',
      admins: 'uid, email, role, active',
      adminInvites: 'id, email, role, active',
      employees: 'id, employeeCode, fullName, email, employeeUid, department, status',
      attendance: 'id, employeeId, date, status, method, [employeeId+date]',
      attendanceCorrections: 'id, attendanceId, employeeId, date, status',
      leaves: 'id, employeeId, leaveType, startDate, endDate, status',
      payrolls: 'id, employeeId, month, status, [employeeId+month]',
      salaryPayments: 'id, payrollId, employeeId, paymentDate, paymentMethod, status, idempotencyKey',
      advances: 'id, employeeId, advanceDate, status',
      workTasks: 'id, date, employeeId, category, priority, status',
      overtimeEntries: 'id, employeeId, date, dutyType, status, linkedPayrollId',
      expenses: 'id, employeeId, expenseDate, category, status, expenseScope, duplicateKey',
      safetyRecords: 'id, recordType, employeeId, date, expiryOrReplacementDate, status',
      businessDocuments: 'id, category, employeeId, expiryDate, employeeVisible',
      announcements: 'id, publishedDate, priority, audience, active',
      auditLogs: 'id, entityType, entityId, timestampIso, actorEmail',
      syncQueue: 'id, collection, docId, queuedAt',
      syncConflicts: 'id, collection, docId, resolved, detectedAt',
    });
  }
}

export const localDb = new JainPayrollDatabase();

localDb.on('versionchange', () => {
  localDb.close();
});
