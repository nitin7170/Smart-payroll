export type UserRole =
  | 'SUPER_ADMIN'
  | 'HR_ADMIN'
  | 'ACCOUNTS_ADMIN'
  | 'ATTENDANCE_ADMIN'
  | 'EMPLOYEE';

export type AppTab =
  | 'dashboard'
  | 'attendance'
  | 'employees'
  | 'payroll'
  | 'more'
  | 'leaves'
  | 'advances'
  | 'daily_work'
  | 'overtime'
  | 'expenses'
  | 'safety'
  | 'documents'
  | 'announcements'
  | 'reports'
  | 'admins'
  | 'settings';

export type SalaryCalculationMethod = 'calendar_days' | 'working_days' | 'fixed_30';

export type PayrollCycleMode = 'joining_date' | 'fixed_day';

export type EndOfMonthPolicy = 'clamp_to_month_end' | 'roll_to_first_next_month';

export type MedicalLeavePayMode = 'paid' | 'half_paid' | 'unpaid';

export type EmployeeStatus = 'active' | 'inactive' | 'terminated' | 'archived';

export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'half_day'
  | 'paid_leave'
  | 'casual_leave'
  | 'sick_leave'
  | 'earned_leave'
  | 'medical_leave'
  | 'unpaid_leave'
  | 'weekly_off'
  | 'holiday';

export type AttendanceMethod = 'manual' | 'mobile' | 'gps' | 'qr' | 'biometric';

export type LeaveType = 'casual' | 'sick' | 'earned' | 'paid' | 'unpaid' | 'emergency';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type PayrollStatus =
  | 'draft'
  | 'under_review'
  | 'approved'
  | 'payment_pending'
  | 'partially_paid'
  | 'paid';

export type PaymentMethod = '' | 'cash' | 'bank_transfer' | 'upi' | 'cheque' | 'other';

export type SalaryPaymentStatus = 'completed' | 'partial' | 'reversed';

export interface WorkplaceLocation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface PublicHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

export interface ShiftTemplate {
  id: string;
  name: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  workingHours: number;
  graceMinutes: number;
  isNightShift?: boolean;
}

export interface NotificationPreferences {
  leaveAlerts: boolean;
  expenseAlerts: boolean;
  expiryAlerts: boolean;
  taskAlerts: boolean;
  overtimeAlerts: boolean;
}

export interface EmployeePermissionConfig {
  canApplyLeave: boolean;
  canSubmitExpense: boolean;
  canRequestAdvance: boolean;
  canUpdateTasks: boolean;
  canViewDocuments: boolean;
}

export type SalaryTemplateEmploymentType =
  | 'full_time'
  | 'contractor'
  | 'part_time'
  | 'custom';

export interface SalaryTemplate {
  id: string;
  name: string;
  employmentType: SalaryTemplateEmploymentType;
  description?: string;
  department: string;
  designation: string;
  monthlySalary: number;
  dailyWage: number;
  workingHours: number;
  shiftStartTime: string; // HH:mm
  shiftEndTime: string; // HH:mm
  weeklyOff: string;
  overtimeRatePerHour: number;
  preferredPayoutMode?: '' | 'upi' | 'cash' | 'bank_transfer';
}

export interface BusinessSettings {
  id: string; // 'business_config'
  businessName: string;
  businessLogoUrl: string;
  officeAddress: string;
  contactPhone?: string;
  contactEmail?: string;
  gstNumber?: string;
  workplaceLocations: WorkplaceLocation[];
  defaultRadiusMeters: number;
  workStartTime: string; // HH:mm
  workEndTime: string; // HH:mm
  gracePeriodMinutes: number;
  halfDayHoursThreshold: number;
  fullDayHoursThreshold: number;
  overtimeEnabled: boolean;
  overtimeMultiplier: number;
  weeklyOffDays: number[]; // 0=Sunday..6=Saturday
  publicHolidays: PublicHoliday[];
  shiftTemplates?: ShiftTemplate[];
  salaryCalculationMethod: SalaryCalculationMethod;
  payrollCycleMode: PayrollCycleMode;
  endOfMonthPolicy: EndOfMonthPolicy;
  paidLeaveQuotaPerYear: number;
  casualLeaveQuotaPerYear: number;
  sickLeaveQuotaPerYear: number;
  earnedLeaveQuotaPerYear?: number;
  leaveCarryForwardEnabled?: boolean;
  maxCarryForwardDays?: number;
  medicalLeavePayMode?: MedicalLeavePayMode;
  perfectAttendanceBonusAmount?: number;
  advanceRiskThresholdPct?: number;
  payslipLogoUrl?: string;
  payslipAddress?: string;
  payslipBankName?: string;
  payslipBankAccountNumber?: string;
  payslipBankIfsc?: string;
  payslipBankBranch?: string;
  payslipShowBankDetails?: boolean;
  salaryTemplates?: SalaryTemplate[];
  pfEnabled?: boolean;
  pfEmployeeRatePct?: number;
  pfEmployerRatePct?: number;
  pfWageCeiling?: number;
  esiEnabled?: boolean;
  esiEmployeeRatePct?: number;
  esiEmployerRatePct?: number;
  esiWageCeiling?: number;
  notificationPrefs?: NotificationPreferences;
  employeePermissions?: EmployeePermissionConfig;
  defaultNoticePeriodDays?: number;
  payrollCycleDay: number;
  currency: string;
  dateFormat: string;
  qrRotationSecret: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  updatedAt?: unknown;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  employeeId: string;
  inviteId: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  employeeId: string;
  active: boolean;
  createdBy: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SalaryRevisionEntry {
  id: string;
  effectiveDate: string; // YYYY-MM-DD
  previousSalary: number;
  newSalary: number;
  reason: string;
  approvedBy: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  employeeUid: string;
  mobile: string;
  address: string;
  joiningDate: string; // YYYY-MM-DD
  designation: string;
  department: string;
  status: EmployeeStatus;
  monthlySalary: number;
  dailyWage: number;
  workingHours: number;
  shiftStartTime: string;
  shiftEndTime: string;
  weeklyOff: string;
  overtimeRatePerHour: number;
  salaryCycleModeOverride?: '' | PayrollCycleMode;
  salaryCycleDayOverride?: number;
  salaryRevisions?: SalaryRevisionEntry[];
  resignationDate?: string;
  lastWorkingDate?: string;
  noticePeriodDays?: number;
  resignationStatus?: '' | 'serving_notice' | 'left' | 'withdrawn';
  exitReason?: string;
  noticeBuyoutOrWaived?: boolean;
  finalSettlementStatus?: '' | 'pending' | 'settled';
  finalSettlementAmount?: number;
  finalSettlementNotes?: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  upiId?: string;
  preferredPayoutMode?: '' | 'upi' | 'cash' | 'bank_transfer';
  aadhaarNumber?: string;
  aadhaarDocUrl?: string;
  aadhaarVerified?: boolean;
  aadhaarVerifiedAt?: string; // YYYY-MM-DD
  aadhaarVerificationMethod?: '' | 'uidai_qr' | 'uidai_xml';
  panNumber?: string;
  panDocUrl?: string;
  drivingLicenseNumber?: string;
  drivingLicenseExpiry?: string; // YYYY-MM-DD
  drivingLicenseDocUrl?: string;
  pfEnabled?: boolean;
  uanNumber?: string;
  esiEnabled?: boolean;
  esicNumber?: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  photoUrl: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string; // {employeeId}_{YYYY-MM-DD}
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  method: AttendanceMethod;
  shiftName: string;
  checkInTime: string; // HH:mm or ''
  checkOutTime: string; // HH:mm or ''
  workHours: number;
  isLate: boolean;
  lateMinutes: number;
  isEarlyDeparture: boolean;
  earlyDepartureMinutes: number;
  overtimeHours: number;
  missingCheckOut: boolean;
  checkInLat: number;
  checkInLng: number;
  checkOutLat: number;
  checkOutLng: number;
  distanceMeters: number;
  locationSuspicious: boolean;
  suspiciousReason: string;
  qrTokenUsed: string;
  checkInSelfieUrl?: string;
  checkOutSelfieUrl?: string;
  notes: string;
  markedBy: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceCorrection {
  id: string;
  attendanceId: string;
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  date: string;
  requestedCheckIn: string;
  requestedCheckOut: string;
  requestedStatus: AttendanceStatus;
  reason: string;
  status: ApprovalStatus;
  reviewedBy: string;
  reviewNote: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  isHalfDay?: boolean;
  halfDaySession?: '' | 'first_half' | 'second_half';
  reason: string;
  status: ApprovalStatus;
  approvedBy: string;
  rejectionReason: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayrollRecord {
  id: string; // {employeeId}_{payrollStartDate}_{payrollEndDate}
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  designation: string;
  department: string;
  joiningDate: string; // YYYY-MM-DD
  payrollStartDate: string; // YYYY-MM-DD
  payrollEndDate: string; // YYYY-MM-DD
  cycleNumber: number; // 1-based cycle sequence from joining date
  month: string; // YYYY-MM (cycle end month for financial grouping)
  monthlyBasicSalary: number;
  totalDaysInMonth: number; // total calendar days in this payroll cycle
  payableWorkingDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  medicalLeaveDays?: number;
  unpaidLeaveDays: number;
  weeklyOffDays: number;
  holidayDays: number;
  overtimeHours: number;
  overtimePay: number;
  allowances: number;
  bonus: number;
  grossEarnings: number;
  unpaidLeaveDeduction: number;
  pfEmployeeDeduction?: number;
  pfEmployerContribution?: number;
  esiEmployeeDeduction?: number;
  esiEmployerContribution?: number;
  advanceRecovery: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  status: PayrollStatus;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  transactionRef: string;
  approvedBy: string;
  notes: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SalaryPayment {
  id: string;
  receiptNumber: string;
  payrollId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  employeeUid: string;
  payrollStartDate: string; // YYYY-MM-DD
  payrollEndDate: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  approvedNetSalary: number;
  amountPaid: number;
  cumulativePaidAfter: number;
  remainingBalanceAfter: number;
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: Exclude<PaymentMethod, ''>;
  transactionRef: string;
  remarks: string;
  status: SalaryPaymentStatus;
  recordedByUid: string;
  recordedByEmail: string;
  recordedByName: string;
  reversedAtIso: string;
  reversedByName: string;
  reversalReason: string;
  idempotencyKey: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdvanceRepaymentEntry {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  mode: 'payroll_deduction' | 'cash' | 'upi' | 'bank_transfer' | 'other';
  reference: string;
  recordedBy: string;
}

export interface SalaryAdvance {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  advanceDate: string;
  amount: number;
  monthlyRecoveryAmount: number;
  recoveredAmount: number;
  outstandingBalance: number;
  reason: string;
  status: 'active' | 'settled';
  approvalStatus?: ApprovalStatus;
  approvedBy?: string;
  repaymentHistory?: AdvanceRepaymentEntry[];
  /** Explicit salary cycle assignment (YYYY-MM-DD). Empty/undefined means Auto (same/next unpaid cycle). */
  targetPayrollStartDate?: string;
  targetPayrollEndDate?: string;
  targetPayrollLabel?: string;
  /** True when advanceDate > targetPayrollEndDate (cash given in a later month, assigned to previous salary cycle). */
  adjustedInPreviousMonth?: boolean;
  recordedBy: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// --- NEW OPERATIONAL MODULES ---

export type WorkTaskCategory =
  | 'loading'
  | 'unloading'
  | 'warehouse'
  | 'fire_extinguisher'
  | 'office'
  | 'cleaning'
  | 'maintenance'
  | 'general'
  | 'other';

export type WorkTaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type WorkTaskStatus = 'assigned' | 'in_progress' | 'completed' | 'verified';

export interface WorkTaskHistoryEntry {
  at: string; // ISO string
  by: string;
  note: string;
}

export interface DailyWorkTask {
  id: string;
  taskCode: string;
  title: string;
  date: string; // YYYY-MM-DD
  employeeId: string; // Primary assignee employeeId
  employeeUid: string; // Primary assignee uid
  assignedEmployeeIds: string[]; // Max 15
  assignedEmployeeNames: string[]; // Max 15
  assignedEmployeeUids: string[]; // Max 15
  category: WorkTaskCategory;
  description: string;
  startTime: string; // HH:mm
  expectedCompletion: string; // HH:mm or YYYY-MM-DD HH:mm
  actualCompletion: string;
  supervisor: string;
  priority: WorkTaskPriority;
  status: WorkTaskStatus;
  acknowledgedByEmployee: boolean;
  remarks: string;
  clarificationRequest: string;
  photoUrl: string;
  history: WorkTaskHistoryEntry[]; // Max 20
  createdBy: string;
  verifiedBy: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type OvertimeDutyType = 'regular_ot' | 'sunday_duty' | 'holiday_duty' | 'night_duty';

export interface OvertimeEntry {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  date: string; // YYYY-MM-DD
  regularShift: string;
  additionalHours: number;
  dutyType: OvertimeDutyType;
  reason: string;
  hourlyRate: number;
  payableAmount: number;
  status: ApprovalStatus;
  approvedBy: string;
  reviewNote: string;
  linkedPayrollId: string; // Ensures approved OT links to payroll exactly once
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ExpenseCategory = 'food' | 'travel' | 'fuel' | 'mobile' | 'medical' | 'other';

export type ExpenseStatus =
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'payment_pending'
  | 'reimbursed';

export interface ExpenseClaim {
  id: string;
  claimCode: string;
  expenseScope: 'employee' | 'business';
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  expenseDate: string; // YYYY-MM-DD
  category: ExpenseCategory;
  amount: number;
  description: string;
  receiptUrl: string;
  status: ExpenseStatus;
  approvedBy: string;
  reviewNote: string;
  reimbursementDate: string;
  reimbursementMethod: PaymentMethod;
  transactionRef: string;
  duplicateKey: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SafetyRecordType = 'training' | 'ppe' | 'incident';

export type SafetyRecordStatus = 'active' | 'expiring' | 'completed' | 'open' | 'resolved';

export interface SafetyRecord {
  id: string;
  recordType: SafetyRecordType;
  employeeId: string;
  employeeName: string;
  employeeUid: string;
  title: string;
  category: string;
  date: string; // YYYY-MM-DD
  expiryOrReplacementDate: string; // YYYY-MM-DD or ''
  quantity: number;
  severity: '' | 'low' | 'medium' | 'high';
  status: SafetyRecordStatus;
  trainerOrIssuer: string;
  correctiveAction: string;
  acknowledgedByEmployee: boolean;
  acknowledgedAt: string;
  notes: string;
  attachmentUrl: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type BusinessDocumentCategory =
  | 'employment'
  | 'safety'
  | 'training'
  | 'expense'
  | 'business';

export interface BusinessDocument {
  id: string;
  title: string;
  category: BusinessDocumentCategory;
  employeeId: string; // '' for company-wide document
  employeeName: string;
  employeeUid: string;
  documentNumber: string;
  issueDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD or ''
  fileUrl: string;
  employeeVisible: boolean;
  notes: string;
  uploadedBy: string;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  priority: 'normal' | 'important' | 'urgent';
  audience: 'all' | 'admins';
  publishedBy: string;
  publishedDate: string; // YYYY-MM-DD
  expiresOn: string; // YYYY-MM-DD or ''
  pinned: boolean;
  active: boolean;
  adminEmails: string[];
  clientUpdatedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  timestampIso: string;
  adminEmails: string[];
  createdAt?: unknown;
}

export type SyncCollectionName =
  | 'settings'
  | 'admins'
  | 'adminInvites'
  | 'employees'
  | 'attendance'
  | 'attendanceCorrections'
  | 'leaves'
  | 'payrolls'
  | 'salaryPayments'
  | 'advances'
  | 'workTasks'
  | 'overtimeEntries'
  | 'expenses'
  | 'safetyRecords'
  | 'businessDocuments'
  | 'announcements'
  | 'auditLogs';

export interface SyncQueueItem {
  id: string; // idempotent key: `${collection}:${docId}`
  collection: SyncCollectionName;
  docId: string;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown> | null;
  baseClientUpdatedAt: number;
  queuedAt: number;
  retryCount: number;
  lastError?: string;
}

export interface SyncConflict {
  id: string;
  collection: SyncCollectionName;
  docId: string;
  localData: Record<string, unknown>;
  remoteData: Record<string, unknown>;
  detectedAt: number;
  resolved: boolean;
}
