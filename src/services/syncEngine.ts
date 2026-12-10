import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { localDb } from './dexieDb';
import { DEMO_EMPLOYEE_EMAILS, DEMO_EMPLOYEE_NAMES } from '../utils/seedData';
import type {
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatus,
  AuditLog,
  Employee,
  EmployeeStatus,
  SalaryAdvance,
  SalaryRevisionEntry,
  SyncCollectionName,
  SyncConflict,
  SyncQueueItem,
  UserRole,
} from '../types/models';

const COLLECTION_TABLE_MAP = {
  settings: () => localDb.settings,
  admins: () => localDb.admins,
  adminInvites: () => localDb.adminInvites,
  employees: () => localDb.employees,
  attendance: () => localDb.attendance,
  attendanceCorrections: () => localDb.attendanceCorrections,
  leaves: () => localDb.leaves,
  payrolls: () => localDb.payrolls,
  salaryPayments: () => localDb.salaryPayments,
  advances: () => localDb.advances,
  workTasks: () => localDb.workTasks,
  overtimeEntries: () => localDb.overtimeEntries,
  expenses: () => localDb.expenses,
  safetyRecords: () => localDb.safetyRecords,
  businessDocuments: () => localDb.businessDocuments,
  announcements: () => localDb.announcements,
  auditLogs: () => localDb.auditLogs,
} as const;

function stripFirestoreMeta(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

const VALID_EMPLOYEE_STATUSES = new Set<EmployeeStatus>([
  'active',
  'inactive',
  'terminated',
  'archived',
]);
const VALID_CYCLE_MODE_OVERRIDES = new Set(['', 'joining_date', 'fixed_day']);
const VALID_RESIGNATION_STATUSES = new Set(['', 'serving_notice', 'left', 'withdrawn']);
const VALID_SETTLEMENT_STATUSES = new Set(['', 'pending', 'settled']);
const VALID_PAYOUT_MODES = new Set(['', 'upi', 'cash', 'bank_transfer']);
const VALID_AADHAAR_METHODS = new Set(['', 'uidai_qr', 'uidai_xml']);

function safeStr(val: unknown, maxLen: number, fallback = ''): string {
  const raw = typeof val === 'string' ? val : val == null ? '' : String(val);
  const sliced = raw.slice(0, maxLen);
  return sliced.length > 0 ? sliced : fallback.slice(0, maxLen);
}

function safeNonEmptyStr(val: unknown, maxLen: number, fallback: string): string {
  const raw = typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();
  return (raw || fallback).slice(0, maxLen);
}

function safeNum(val: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function isNativeFirestoreTimestamp(val: unknown): val is Timestamp {
  return val instanceof Timestamp;
}

function buildRemoteUpdatePayload(
  cleanPayload: Record<string, unknown>,
  remoteData: Record<string, unknown>
): Record<string, unknown> {
  const updatePayload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(cleanPayload)) {
    if (k === 'createdAt' || k === 'updatedAt' || v === undefined) continue;
    updatePayload[k] = v;
  }
  // Remove any legacy unknown keys on the remote doc so Firestore hasOnly() rules always pass
  for (const existingKey of Object.keys(remoteData)) {
    if (
      existingKey !== 'createdAt' &&
      existingKey !== 'updatedAt' &&
      !(existingKey in updatePayload)
    ) {
      updatePayload[existingKey] = deleteField();
    }
  }
  // Leave a genuine native Firestore Timestamp untouched on the server; self-heal if missing or stored as a plain map/string
  if (!isNativeFirestoreTimestamp(remoteData.createdAt)) {
    updatePayload.createdAt = serverTimestamp();
  }
  updatePayload.updatedAt = serverTimestamp();
  return updatePayload;
}

export function sanitizeEmployeeRecord(
  raw: Partial<Employee> & Record<string, unknown>,
  docIdOverride?: string,
  fallbackAdminEmails: string[] = []
): Employee {
  const todayISO = new Date().toISOString().slice(0, 10);
  const cleanId = safeNonEmptyStr(docIdOverride || raw.id, 64, 'EMP-001').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const employeeCode = safeNonEmptyStr(raw.employeeCode, 32, cleanId);
  const statusRaw = String(raw.status || 'active') as EmployeeStatus;
  const status: EmployeeStatus = VALID_EMPLOYEE_STATUSES.has(statusRaw) ? statusRaw : 'active';

  const rawAdminEmails = Array.isArray(raw.adminEmails)
    ? raw.adminEmails.filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
    : [];
  const adminEmails = Array.from(
    new Set([BOOTSTRAPPED_SUPER_ADMIN_EMAIL, ...fallbackAdminEmails, ...rawAdminEmails])
  )
    .filter((e) => typeof e === 'string' && e.trim().length > 0)
    .slice(0, 10);

  const sanitized: Employee = {
    id: cleanId,
    employeeCode,
    fullName: safeNonEmptyStr(raw.fullName, 120, employeeCode),
    email: safeStr(raw.email, 150).trim().toLowerCase(),
    employeeUid: safeStr(raw.employeeUid, 128).trim(),
    mobile: safeNonEmptyStr(raw.mobile, 20, '0000000000'),
    address: safeStr(raw.address, 300),
    joiningDate: safeNonEmptyStr(raw.joiningDate, 15, todayISO),
    designation: safeNonEmptyStr(raw.designation, 100, 'Staff'),
    department: safeStr(raw.department, 100, 'Operations'),
    status,
    monthlySalary: safeNum(raw.monthlySalary, 0, 0),
    dailyWage: safeNum(raw.dailyWage, 0, 0),
    workingHours: safeNum(raw.workingHours, 9, 1, 24),
    shiftStartTime: safeStr(raw.shiftStartTime, 10, '09:30'),
    shiftEndTime: safeStr(raw.shiftEndTime, 10, '18:30'),
    weeklyOff: safeNonEmptyStr(raw.weeklyOff, 20, 'Sunday'),
    overtimeRatePerHour: safeNum(raw.overtimeRatePerHour, 0, 0),
    bankName: safeStr(raw.bankName, 100),
    bankAccountNumber: safeStr(raw.bankAccountNumber, 40),
    bankIfsc: safeStr(raw.bankIfsc, 20),
    emergencyContactName: safeStr(raw.emergencyContactName, 120),
    emergencyContactPhone: safeStr(raw.emergencyContactPhone, 20),
    photoUrl: safeStr(raw.photoUrl, 250000),
    adminEmails,
    clientUpdatedAt: safeNum(raw.clientUpdatedAt, Date.now(), 0),
  };

  // Optional allowlisted fields (only included when present and strictly clamped to schema bounds)
  if (raw.salaryCycleModeOverride !== undefined) {
    const mode = String(raw.salaryCycleModeOverride || '');
    sanitized.salaryCycleModeOverride = (
      VALID_CYCLE_MODE_OVERRIDES.has(mode) ? mode : ''
    ) as Employee['salaryCycleModeOverride'];
  }
  if (raw.salaryCycleDayOverride !== undefined) {
    sanitized.salaryCycleDayOverride = Math.round(safeNum(raw.salaryCycleDayOverride, 0, 0, 31));
  }
  if (Array.isArray(raw.salaryRevisions)) {
    sanitized.salaryRevisions = raw.salaryRevisions
      .filter(
        (entry): entry is SalaryRevisionEntry =>
          Boolean(entry && typeof entry === 'object' && !Array.isArray(entry))
      )
      .slice(-25)
      .map((entry, idx) => {
        const e = entry as unknown as Record<string, unknown>;
        return {
          id: safeNonEmptyStr(e.id, 64, `REV-${idx + 1}`),
          effectiveDate: safeNonEmptyStr(e.effectiveDate, 15, todayISO),
          previousSalary: safeNum(e.previousSalary, 0, 0),
          newSalary: safeNum(e.newSalary, 0, 0),
          reason: safeStr(e.reason, 200),
          approvedBy: safeStr(e.approvedBy, 120, 'Admin'),
        };
      });
  }
  if (raw.resignationDate !== undefined) {
    sanitized.resignationDate = safeStr(raw.resignationDate, 15).trim();
  }
  if (raw.lastWorkingDate !== undefined) {
    sanitized.lastWorkingDate = safeStr(raw.lastWorkingDate, 15).trim();
  }
  if (raw.noticePeriodDays !== undefined) {
    sanitized.noticePeriodDays = Math.round(safeNum(raw.noticePeriodDays, 30, 0, 180));
  }
  if (raw.resignationStatus !== undefined) {
    const rs = String(raw.resignationStatus || '');
    sanitized.resignationStatus = (
      VALID_RESIGNATION_STATUSES.has(rs) ? rs : ''
    ) as Employee['resignationStatus'];
  }
  if (raw.exitReason !== undefined) {
    sanitized.exitReason = safeStr(raw.exitReason, 200).trim();
  }
  if (raw.noticeBuyoutOrWaived !== undefined) {
    sanitized.noticeBuyoutOrWaived = Boolean(raw.noticeBuyoutOrWaived);
  }
  if (raw.finalSettlementStatus !== undefined) {
    const fs = String(raw.finalSettlementStatus || '');
    sanitized.finalSettlementStatus = (
      VALID_SETTLEMENT_STATUSES.has(fs) ? fs : ''
    ) as Employee['finalSettlementStatus'];
  }
  if (raw.finalSettlementAmount !== undefined) {
    sanitized.finalSettlementAmount = safeNum(raw.finalSettlementAmount, 0, 0);
  }
  if (raw.finalSettlementNotes !== undefined) {
    sanitized.finalSettlementNotes = safeStr(raw.finalSettlementNotes, 400).trim();
  }
  if (raw.upiId !== undefined) {
    sanitized.upiId = safeStr(raw.upiId, 100).trim().toLowerCase().replace(/\s+/g, '');
  }
  if (raw.preferredPayoutMode !== undefined) {
    const pm = String(raw.preferredPayoutMode || '');
    sanitized.preferredPayoutMode = (
      VALID_PAYOUT_MODES.has(pm) ? pm : ''
    ) as Employee['preferredPayoutMode'];
  }
  if (raw.aadhaarNumber !== undefined) {
    sanitized.aadhaarNumber = safeStr(raw.aadhaarNumber, 20).trim();
  }
  if (raw.aadhaarDocUrl !== undefined) {
    sanitized.aadhaarDocUrl = safeStr(raw.aadhaarDocUrl, 250000);
  }
  if (raw.aadhaarVerified !== undefined) {
    sanitized.aadhaarVerified = Boolean(raw.aadhaarVerified);
  }
  if (raw.aadhaarVerifiedAt !== undefined) {
    sanitized.aadhaarVerifiedAt = safeStr(raw.aadhaarVerifiedAt, 40).trim();
  }
  if (raw.aadhaarVerificationMethod !== undefined) {
    const am = String(raw.aadhaarVerificationMethod || '');
    sanitized.aadhaarVerificationMethod = (
      VALID_AADHAAR_METHODS.has(am) ? am : ''
    ) as Employee['aadhaarVerificationMethod'];
  }
  if (raw.panNumber !== undefined) {
    sanitized.panNumber = safeStr(raw.panNumber, 20).trim();
  }
  if (raw.panDocUrl !== undefined) {
    sanitized.panDocUrl = safeStr(raw.panDocUrl, 250000);
  }
  if (raw.drivingLicenseNumber !== undefined) {
    sanitized.drivingLicenseNumber = safeStr(raw.drivingLicenseNumber, 30).trim();
  }
  if (raw.drivingLicenseExpiry !== undefined) {
    sanitized.drivingLicenseExpiry = safeStr(raw.drivingLicenseExpiry, 15).trim();
  }
  if (raw.drivingLicenseDocUrl !== undefined) {
    sanitized.drivingLicenseDocUrl = safeStr(raw.drivingLicenseDocUrl, 250000);
  }
  if (raw.pfEnabled !== undefined) {
    sanitized.pfEnabled = Boolean(raw.pfEnabled);
  }
  if (raw.uanNumber !== undefined) {
    sanitized.uanNumber = safeStr(raw.uanNumber, 24).trim();
  }
  if (raw.esiEnabled !== undefined) {
    sanitized.esiEnabled = Boolean(raw.esiEnabled);
  }
  if (raw.esicNumber !== undefined) {
    sanitized.esicNumber = safeStr(raw.esicNumber, 30).trim();
  }

  // Guard combined Firestore document size well below 1 MiB when multiple scans/photos exist
  const mediaFields: Array<'photoUrl' | 'aadhaarDocUrl' | 'panDocUrl' | 'drivingLicenseDocUrl'> = [
    'photoUrl',
    'aadhaarDocUrl',
    'panDocUrl',
    'drivingLicenseDocUrl',
  ];
  let totalMediaChars = mediaFields.reduce(
    (sum, key) => sum + (typeof sanitized[key] === 'string' ? sanitized[key]!.length : 0),
    0
  );
  if (totalMediaChars > 760000) {
    const sorted = [...mediaFields].sort(
      (a, b) => (sanitized[b]?.length || 0) - (sanitized[a]?.length || 0)
    );
    for (const key of sorted) {
      if (totalMediaChars <= 760000) break;
      const cur = sanitized[key];
      if (typeof cur === 'string' && cur.length > 150000) {
        const excess = totalMediaChars - 760000;
        const targetLen = Math.max(100000, cur.length - excess);
        sanitized[key] = cur.slice(0, targetLen);
        totalMediaChars -= cur.length - targetLen;
      }
    }
  }

  return sanitized;
}

const VALID_ADVANCE_STATUSES = new Set(['active', 'settled']);
const VALID_ADVANCE_APPROVAL_STATUSES = new Set(['pending', 'approved', 'rejected']);

export function sanitizeAdvanceRecord(
  raw: Partial<SalaryAdvance> & Record<string, unknown>,
  docIdOverride?: string,
  fallbackAdminEmails: string[] = []
): SalaryAdvance {
  const todayISO = new Date().toISOString().slice(0, 10);
  const cleanId = safeNonEmptyStr(docIdOverride || raw.id, 128, 'ADV-1').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const employeeId = safeNonEmptyStr(raw.employeeId, 64, 'EMP-001').replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const advanceDate = safeNonEmptyStr(raw.advanceDate, 15, todayISO);
  const amount = Math.max(1, Math.round(safeNum(raw.amount, 1, 1)));
  const recoveredAmount = Math.round(safeNum(raw.recoveredAmount, 0, 0, amount));
  const outstandingBalance = Math.round(
    safeNum(
      raw.outstandingBalance !== undefined ? raw.outstandingBalance : amount - recoveredAmount,
      Math.max(0, amount - recoveredAmount),
      0,
      amount
    )
  );
  const monthlyRecoveryAmount = Math.round(safeNum(raw.monthlyRecoveryAmount, amount, 0));
  const statusRaw = String(raw.status || (outstandingBalance <= 0 ? 'settled' : 'active'));
  const status: SalaryAdvance['status'] = (
    VALID_ADVANCE_STATUSES.has(statusRaw) ? statusRaw : outstandingBalance <= 0 ? 'settled' : 'active'
  ) as SalaryAdvance['status'];

  const rawAdminEmails = Array.isArray(raw.adminEmails)
    ? raw.adminEmails.filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
    : [];
  const adminEmails = Array.from(
    new Set([BOOTSTRAPPED_SUPER_ADMIN_EMAIL, ...fallbackAdminEmails, ...rawAdminEmails])
  )
    .filter((e) => typeof e === 'string' && e.trim().length > 0)
    .slice(0, 10);

  const sanitized: SalaryAdvance = {
    id: cleanId,
    employeeId,
    employeeName: safeNonEmptyStr(raw.employeeName, 120, employeeId),
    employeeUid: safeStr(raw.employeeUid, 128).trim(),
    advanceDate,
    amount,
    monthlyRecoveryAmount,
    recoveredAmount,
    outstandingBalance,
    reason: safeNonEmptyStr(raw.reason, 300, 'Salary Advance'),
    status,
    recordedBy: safeNonEmptyStr(raw.recordedBy, 120, 'Admin'),
    adminEmails,
    clientUpdatedAt: safeNum(raw.clientUpdatedAt, Date.now(), 0),
  };

  if (raw.approvalStatus !== undefined) {
    const asRaw = String(raw.approvalStatus || '');
    if (VALID_ADVANCE_APPROVAL_STATUSES.has(asRaw)) {
      sanitized.approvalStatus = asRaw as SalaryAdvance['approvalStatus'];
    }
  }
  if (raw.approvedBy !== undefined) {
    sanitized.approvedBy = safeStr(raw.approvedBy, 120).trim();
  }
  if (Array.isArray(raw.repaymentHistory)) {
    sanitized.repaymentHistory = raw.repaymentHistory
      .filter((entry) => Boolean(entry && typeof entry === 'object' && !Array.isArray(entry)))
      .slice(-30) as SalaryAdvance['repaymentHistory'];
  }

  const targetStart = safeStr(raw.targetPayrollStartDate, 15).trim();
  const targetEnd = safeStr(raw.targetPayrollEndDate, 15).trim();
  const targetLabel = safeStr(raw.targetPayrollLabel, 40).trim();
  if (raw.targetPayrollStartDate !== undefined || targetStart) {
    sanitized.targetPayrollStartDate = targetStart;
  }
  if (raw.targetPayrollEndDate !== undefined || targetEnd) {
    sanitized.targetPayrollEndDate = targetEnd;
  }
  if (raw.targetPayrollLabel !== undefined || targetLabel) {
    sanitized.targetPayrollLabel = targetLabel;
  }
  if (raw.adjustedInPreviousMonth !== undefined || targetEnd) {
    sanitized.adjustedInPreviousMonth = Boolean(
      targetEnd ? advanceDate > targetEnd : raw.adjustedInPreviousMonth
    );
  }

  return sanitized;
}

export async function recordAuditLog(params: {
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  adminEmails: string[];
}): Promise<AuditLog> {
  const now = Date.now();
  const safeId = `LOG_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const log: AuditLog = {
    id: safeId,
    action: params.action.slice(0, 80),
    entityType: params.entityType.slice(0, 40),
    entityId: params.entityId.slice(0, 128),
    summary: params.summary.slice(0, 300),
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorName: params.actorName.slice(0, 120),
    timestampIso: new Date(now).toISOString(),
    adminEmails: Array.from(new Set([BOOTSTRAPPED_SUPER_ADMIN_EMAIL, ...params.adminEmails])).slice(0, 10),
  };

  await localDb.auditLogs.put(log);
  await enqueueMutation({
    collection: 'auditLogs',
    docId: log.id,
    operation: 'upsert',
    payload: log as unknown as Record<string, unknown>,
    baseClientUpdatedAt: 0,
  });

  return log;
}

export async function enqueueMutation(params: {
  collection: SyncCollectionName;
  docId: string;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown> | null;
  baseClientUpdatedAt: number;
}): Promise<void> {
  const idempotentKey = `${params.collection}:${params.docId}`;
  const item: SyncQueueItem = {
    id: idempotentKey,
    collection: params.collection,
    docId: params.docId,
    operation: params.operation,
    payload: params.payload,
    baseClientUpdatedAt: params.baseClientUpdatedAt,
    queuedAt: Date.now(),
    retryCount: 0,
  };
  await localDb.syncQueue.put(item);
}

export async function saveLocalAndQueue<T extends Record<string, unknown>>(
  col: SyncCollectionName,
  docId: string,
  record: T,
  previousClientUpdatedAt = 0
): Promise<void> {
  const table = COLLECTION_TABLE_MAP[col]();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (table as any).put(record);
  await enqueueMutation({
    collection: col,
    docId,
    operation: 'upsert',
    payload: record,
    baseClientUpdatedAt: previousClientUpdatedAt,
  });
}

export async function deleteLocalAndQueue(
  col: SyncCollectionName,
  docId: string
): Promise<void> {
  const table = COLLECTION_TABLE_MAP[col]();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (table as any).delete(docId);
  await enqueueMutation({
    collection: col,
    docId,
    operation: 'delete',
    payload: null,
    baseClientUpdatedAt: Date.now(),
  });
}

export interface SyncRunResult {
  pushed: number;
  conflicts: number;
  failed: number;
  pulled: number;
  lastError?: string;
}

export interface PullCloudResult {
  pulled: number;
  pruned: number;
  failedCollections: SyncCollectionName[];
}

// Single-flight guard so concurrent save/sync triggers never race on the same queued docs
let activeFlushPromise: Promise<SyncRunResult> | null = null;
let rerunFlushRequested = false;

async function runFlushPass(): Promise<SyncRunResult> {
  const result: SyncRunResult = { pushed: 0, conflicts: 0, failed: 0, pulled: 0 };
  if (!navigator.onLine || !auth.currentUser || !auth.currentUser.emailVerified) {
    return result;
  }

  const pending = await localDb.syncQueue.orderBy('queuedAt').toArray();
  if (pending.length === 0) {
    return result;
  }

  // Ensure employees & settings sync before dependent collections
  const priority: Record<SyncCollectionName, number> = {
    settings: 1,
    admins: 2,
    adminInvites: 3,
    employees: 4,
    attendance: 5,
    attendanceCorrections: 6,
    leaves: 7,
    advances: 8,
    overtimeEntries: 9,
    payrolls: 10,
    salaryPayments: 11,
    workTasks: 12,
    expenses: 13,
    safetyRecords: 14,
    businessDocuments: 15,
    announcements: 16,
    auditLogs: 17,
  };
  pending.sort((a, b) => (priority[a.collection] - priority[b.collection]) || (a.queuedAt - b.queuedAt));

  for (const item of pending) {
    const docRef = doc(db, item.collection, item.docId);
    try {
      if (item.operation === 'delete') {
        await deleteDoc(docRef);
        await localDb.syncQueue.delete(item.id);
        result.pushed++;
        continue;
      }

      if (!item.payload) {
        await localDb.syncQueue.delete(item.id);
        continue;
      }

      // Check authoritative remote doc on server to prevent silent overwrite and preserve exact createdAt Timestamp
      let remoteSnap = null;
      try {
        remoteSnap = await getDocFromServer(docRef);
      } catch (readErr) {
        const errCode = (readErr as { code?: string })?.code || '';
        if (errCode === 'unavailable' || errCode === 'deadline-exceeded') {
          throw readErr;
        }
        try {
          remoteSnap = await getDoc(docRef);
        } catch {
          remoteSnap = null;
        }
      }

      const rawPayload = stripFirestoreMeta(item.payload);
      const cleanPayload: Record<string, unknown> =
        item.collection === 'employees'
          ? (sanitizeEmployeeRecord(rawPayload, item.docId) as unknown as Record<string, unknown>)
          : item.collection === 'advances'
            ? (sanitizeAdvanceRecord(rawPayload, item.docId) as unknown as Record<string, unknown>)
            : rawPayload;

      if (remoteSnap && remoteSnap.exists()) {
        const remoteData = remoteSnap.data() as Record<string, unknown>;
        const remoteClientTs = Number(remoteData.clientUpdatedAt || 0);
        if (
          item.collection !== 'auditLogs' &&
          item.baseClientUpdatedAt > 0 &&
          remoteClientTs > item.baseClientUpdatedAt &&
          remoteClientTs > Number(cleanPayload.clientUpdatedAt || 0)
        ) {
          // Conflict detected! Never silently overwrite newer cloud record
          const conflict: SyncConflict = {
            id: `${item.collection}:${item.docId}`,
            collection: item.collection,
            docId: item.docId,
            localData: cleanPayload,
            remoteData,
            detectedAt: Date.now(),
            resolved: false,
          };
          await localDb.syncConflicts.put(conflict);
          await localDb.syncQueue.delete(item.id);
          result.conflicts++;
          continue;
        }

        if (item.collection === 'settings') {
          const settingsPayload: Record<string, unknown> = {
            ...cleanPayload,
            businessLogoUrl: safeStr(cleanPayload.businessLogoUrl, 250000),
            ...(cleanPayload.payslipLogoUrl !== undefined
              ? { payslipLogoUrl: safeStr(cleanPayload.payslipLogoUrl, 250000) }
              : {}),
            updatedAt: serverTimestamp(),
          };
          delete settingsPayload.createdAt;
          await setDoc(docRef, settingsPayload);
        } else if (item.collection === 'auditLogs') {
          // Audit logs are append-only; if already present on server, mark synced
        } else {
          // Use updateDoc so Firestore preserves resource.data.createdAt verbatim on server
          // and strips any legacy unknown keys via deleteField().
          const updatePayload = buildRemoteUpdatePayload(cleanPayload, remoteData);
          try {
            await updateDoc(docRef, updatePayload);
          } catch (updateErr) {
            const updateCode = (updateErr as { code?: string })?.code || '';
            if (updateCode === 'not-found') {
              await setDoc(docRef, {
                ...cleanPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else if (updateCode === 'permission-denied' || updateCode === 'invalid-argument') {
              // Fallback: full sanitized replace preserving genuine native remote createdAt Timestamp
              const preservedCreatedAt = isNativeFirestoreTimestamp(remoteData.createdAt)
                ? remoteData.createdAt
                : null;
              await setDoc(docRef, {
                ...cleanPayload,
                createdAt: preservedCreatedAt ?? serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              throw updateErr;
            }
          }
        }
      } else {
        const createPayload: Record<string, unknown> = { ...cleanPayload };
        if (item.collection === 'settings') {
          delete createPayload.createdAt;
          createPayload.updatedAt = serverTimestamp();
        } else if (item.collection === 'auditLogs') {
          createPayload.createdAt = serverTimestamp();
          delete createPayload.updatedAt;
        } else {
          createPayload.createdAt = serverTimestamp();
          createPayload.updatedAt = serverTimestamp();
        }

        try {
          await setDoc(docRef, createPayload);
        } catch (createErr) {
          const createCode = (createErr as { code?: string })?.code || '';
          // Auto-recover if the doc actually exists on server (e.g. initial read missed it)
          if (
            createCode === 'permission-denied' &&
            item.collection !== 'settings' &&
            item.collection !== 'auditLogs'
          ) {
            let freshSnap = null;
            try {
              freshSnap = await getDocFromServer(docRef);
            } catch {
              freshSnap = null;
            }
            if (freshSnap && freshSnap.exists()) {
              const freshData = freshSnap.data() as Record<string, unknown>;
              const retryUpdatePayload = buildRemoteUpdatePayload(cleanPayload, freshData);
              try {
                await updateDoc(docRef, retryUpdatePayload);
              } catch {
                const preservedCreatedAt = isNativeFirestoreTimestamp(freshData.createdAt)
                  ? freshData.createdAt
                  : null;
                await setDoc(docRef, {
                  ...cleanPayload,
                  createdAt: preservedCreatedAt ?? serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            } else {
              throw createErr;
            }
          } else {
            throw createErr;
          }
        }
      }

      // Persist sanitized employee/advance back locally so future edits stay clean
      if (item.collection === 'employees' || item.collection === 'advances') {
        const table = COLLECTION_TABLE_MAP[item.collection]();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (table as any).put(cleanPayload);
      }

      await localDb.syncQueue.delete(item.id);
      result.pushed++;
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const errCode = (error as { code?: string })?.code || '';
      let errorToReport: unknown = error;
      if (errCode === 'permission-denied' && item.payload) {
        const keys = Object.keys(item.payload);
        let maxStringKey = '';
        let maxStringLen = 0;
        let approxBytes = 0;
        for (const [k, v] of Object.entries(item.payload)) {
          if (typeof v === 'string') {
            approxBytes += v.length;
            if (v.length > maxStringLen) {
              maxStringLen = v.length;
              maxStringKey = k;
            }
          }
        }
        const diag = `[diag: keys=${keys.length}, maxStr=${maxStringKey}:${maxStringLen}, strBytes=${approxBytes}, retries=${item.retryCount}]`;
        errorToReport = new Error(`${errMsg} ${diag}`);
      }
      handleFirestoreError(
        errorToReport,
        item.operation === 'delete' ? OperationType.DELETE : OperationType.WRITE,
        `${item.collection}/${item.docId}`,
        false
      );
      await localDb.syncQueue.update(item.id, {
        retryCount: item.retryCount + 1,
        lastError: errMsg,
      });
      result.failed++;
      if (!result.lastError) {
        result.lastError = errMsg;
      }
    }
  }

  return result;
}

// Push all queued offline changes to Firestore with idempotency, serialization, and conflict protection
export async function flushSyncQueue(): Promise<SyncRunResult> {
  if (activeFlushPromise) {
    rerunFlushRequested = true;
    return activeFlushPromise;
  }

  const run = async (): Promise<SyncRunResult> => {
    const aggregate: SyncRunResult = { pushed: 0, conflicts: 0, failed: 0, pulled: 0 };
    try {
      let passes = 0;
      do {
        rerunFlushRequested = false;
        passes++;
        const passRes = await runFlushPass();
        aggregate.pushed += passRes.pushed;
        aggregate.conflicts += passRes.conflicts;
        aggregate.failed += passRes.failed;
        if (!aggregate.lastError && passRes.lastError) {
          aggregate.lastError = passRes.lastError;
        }
      } while (rerunFlushRequested && passes < 3);
      return aggregate;
    } finally {
      activeFlushPromise = null;
      rerunFlushRequested = false;
    }
  };

  activeFlushPromise = run();
  return activeFlushPromise;
}

// Pull cloud records scoped securely to the authenticated user's role and reconcile deleted cloud records
export async function pullCloudToLocal(role: UserRole): Promise<PullCloudResult> {
  const result: PullCloudResult = { pulled: 0, pruned: 0, failedCollections: [] };
  if (!navigator.onLine || !auth.currentUser || !auth.currentUser.emailVerified) {
    return result;
  }

  const uid = auth.currentUser.uid;
  const email = auth.currentUser.email || '';
  const isBootstrapped = email.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();
  const isAdminRole = role !== 'EMPLOYEE';

  // 1. Settings singleton
  try {
    const settingsSnap = await getDoc(doc(db, 'settings', 'business_config'));
    if (settingsSnap.exists()) {
      const remote = settingsSnap.data() as Record<string, unknown>;
      const local = await localDb.settings.get('business_config');
      const queued = await localDb.syncQueue.get('settings:business_config');
      const remoteTs = Number(remote.clientUpdatedAt || 0);
      const localTs = Number(local?.clientUpdatedAt || 0);
      if (!queued && (!local || remoteTs !== localTs)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await localDb.settings.put(remote as any);
        result.pulled++;
      }
    }
  } catch (err) {
    result.failedCollections.push('settings');
    handleFirestoreError(err, OperationType.GET, 'settings/business_config', false);
  }

  const collectionsToPull: SyncCollectionName[] = [
    'employees',
    'attendance',
    'attendanceCorrections',
    'leaves',
    'payrolls',
    'salaryPayments',
    'advances',
    'workTasks',
    'overtimeEntries',
    'expenses',
    'safetyRecords',
    'businessDocuments',
    'announcements',
  ];

  if (isAdminRole) {
    collectionsToPull.push('admins', 'adminInvites', 'auditLogs');
  }

  for (const colName of collectionsToPull) {
    try {
      const colRef = collection(db, colName);
      const queryList = [];
      if (isBootstrapped) {
        queryList.push(query(colRef));
      } else if (isAdminRole) {
        queryList.push(query(colRef, where('adminEmails', 'array-contains', email)));
      } else if (colName === 'workTasks') {
        queryList.push(query(colRef, where('assignedEmployeeUids', 'array-contains', uid)));
      } else if (colName === 'announcements') {
        queryList.push(query(colRef, where('audience', '==', 'all')));
      } else if (colName === 'businessDocuments') {
        queryList.push(query(colRef, where('employeeUid', '==', uid)));
        queryList.push(query(colRef, where('employeeVisible', '==', true), where('employeeId', '==', '')));
      } else {
        queryList.push(query(colRef, where('employeeUid', '==', uid)));
      }

      const snaps = await Promise.all(queryList.map((q) => getDocs(q)));
      const allDocs = snaps.flatMap((s) => s.docs);
      const table = COLLECTION_TABLE_MAP[colName]();
      const pendingQueueItems = await localDb.syncQueue
        .where('collection')
        .equals(colName)
        .toArray();
      const pendingQueueKeys = new Set(pendingQueueItems.map((item) => item.id));
      const remoteIds = new Set<string>();

      for (const docSnap of allDocs) {
        const remote = docSnap.data() as Record<string, unknown>;
        const docId = docSnap.id;
        remoteIds.add(docId);

        if (pendingQueueKeys.has(`${colName}:${docId}`)) {
          continue; // Don't clobber pending local edits
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const existingLocal = await (table as any).get(docId);
        if (colName === 'auditLogs') {
          if (!existingLocal) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (table as any).put(remote);
            result.pulled++;
          }
          continue;
        }

        const remoteTs = Number(remote.clientUpdatedAt || 0);
        const localTs = Number(existingLocal?.clientUpdatedAt || 0);
        if (!existingLocal || remoteTs >= localTs) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (table as any).put(remote);
          result.pulled++;
        }
      }

      // Safely prune cloud-deleted records on other devices (e.g., Preview <-> Installed App):
      // ONLY delete local rows that (1) are NOT pending in syncQueue, (2) already carry Firestore
      // server timestamps (proving they were previously synced from cloud, never unsynced local work),
      // and (3) are absent from the authoritative cloud snapshot.
      const prunableCollections: SyncCollectionName[] = [
        'payrolls',
        'salaryPayments',
        'advances',
        'attendance',
        'attendanceCorrections',
        'leaves',
        'workTasks',
        'overtimeEntries',
        'expenses',
        'safetyRecords',
        'businessDocuments',
        'announcements',
      ];
      if (isAdminRole && prunableCollections.includes(colName)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const allLocalRows = (await (table as any).toArray()) as Array<Record<string, unknown>>;
        for (const localRow of allLocalRows) {
          const localId = String(localRow.id || '');
          if (!localId || remoteIds.has(localId)) continue;
          if (pendingQueueKeys.has(`${colName}:${localId}`)) continue;
          const wasCloudSynced = Boolean(localRow.updatedAt || localRow.createdAt);
          if (wasCloudSynced) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (table as any).delete(localId);
            result.pruned++;
          }
        }
      }
    } catch (err) {
      result.failedCollections.push(colName);
      handleFirestoreError(err, OperationType.LIST, colName, false);
    }
  }

  return result;
}

export async function resolveSyncConflict(
  conflictId: string,
  resolution: 'keep_local' | 'accept_cloud'
): Promise<void> {
  const conflict = await localDb.syncConflicts.get(conflictId);
  if (!conflict) return;

  const table = COLLECTION_TABLE_MAP[conflict.collection]();
  if (resolution === 'accept_cloud') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (table as any).put(conflict.remoteData);
  } else {
    const updatedLocal = {
      ...conflict.localData,
      clientUpdatedAt: Date.now(),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (table as any).put(updatedLocal);
    await enqueueMutation({
      collection: conflict.collection,
      docId: conflict.docId,
      operation: 'upsert',
      payload: updatedLocal,
      baseClientUpdatedAt: 0, // Explicit user override
    });
  }
  await localDb.syncConflicts.delete(conflictId);
  await flushSyncQueue();
}

function isDemoEmployeeRecord(emp: { email?: string; fullName?: string }): boolean {
  const email = (emp.email || '').trim().toLowerCase();
  const name = (emp.fullName || '').trim();
  return DEMO_EMPLOYEE_EMAILS.has(email) || DEMO_EMPLOYEE_NAMES.has(name);
}

// Safely remove only the previously auto-seeded demo employees and their linked records
export async function purgeSeededDemoRecords(
  isSuperAdmin: boolean
): Promise<{ removedLocal: number; removedCloud: number; cloudChecked: boolean }> {
  let removedLocal = 0;
  let removedCloud = 0;
  let cloudChecked = false;

  const [
    localEmployees,
    localAttendance,
    localCorrections,
    localLeaves,
    localAdvances,
    localPayrolls,
    localAuditLogs,
    localQueue,
  ] = await Promise.all([
    localDb.employees.toArray(),
    localDb.attendance.toArray(),
    localDb.attendanceCorrections.toArray(),
    localDb.leaves.toArray(),
    localDb.advances.toArray(),
    localDb.payrolls.toArray(),
    localDb.auditLogs.toArray(),
    localDb.syncQueue.toArray(),
  ]);

  const demoEmployeeIds = new Set<string>(
    localEmployees.filter(isDemoEmployeeRecord).map((e) => e.id)
  );

  const isLinkedDemoRecord = (rec: { employeeId?: string; employeeName?: string }): boolean => {
    return (
      (rec.employeeId ? demoEmployeeIds.has(rec.employeeId) : false) ||
      (rec.employeeName ? DEMO_EMPLOYEE_NAMES.has(rec.employeeName.trim()) : false)
    );
  };

  const demoAttIds = localAttendance.filter(isLinkedDemoRecord).map((r) => r.id);
  const demoCorrIds = localCorrections.filter(isLinkedDemoRecord).map((r) => r.id);
  const demoLeaveIds = localLeaves.filter(isLinkedDemoRecord).map((r) => r.id);
  const demoAdvIds = localAdvances.filter(isLinkedDemoRecord).map((r) => r.id);
  const demoPayIds = localPayrolls.filter(isLinkedDemoRecord).map((r) => r.id);
  const demoLogIds = localAuditLogs.filter((l) => l.action === 'SEED_INITIALIZED').map((l) => l.id);
  const demoEmpIdList = Array.from(demoEmployeeIds);

  const removeQueueKeys = new Set<string>([
    ...demoEmpIdList.map((id) => `employees:${id}`),
    ...demoAttIds.map((id) => `attendance:${id}`),
    ...demoCorrIds.map((id) => `attendanceCorrections:${id}`),
    ...demoLeaveIds.map((id) => `leaves:${id}`),
    ...demoAdvIds.map((id) => `advances:${id}`),
    ...demoPayIds.map((id) => `payrolls:${id}`),
    ...demoLogIds.map((id) => `auditLogs:${id}`),
  ]);

  // Also purge any queued upsert whose payload belongs to a demo employee
  for (const qItem of localQueue) {
    if (!qItem.payload) continue;
    const p = qItem.payload as { email?: string; fullName?: string; employeeName?: string; employeeId?: string };
    if (isDemoEmployeeRecord(p) || isLinkedDemoRecord(p)) {
      removeQueueKeys.add(qItem.id);
    }
  }

  await Promise.all([
    demoEmpIdList.length ? localDb.employees.bulkDelete(demoEmpIdList) : Promise.resolve(),
    demoAttIds.length ? localDb.attendance.bulkDelete(demoAttIds) : Promise.resolve(),
    demoCorrIds.length ? localDb.attendanceCorrections.bulkDelete(demoCorrIds) : Promise.resolve(),
    demoLeaveIds.length ? localDb.leaves.bulkDelete(demoLeaveIds) : Promise.resolve(),
    demoAdvIds.length ? localDb.advances.bulkDelete(demoAdvIds) : Promise.resolve(),
    demoPayIds.length ? localDb.payrolls.bulkDelete(demoPayIds) : Promise.resolve(),
    demoLogIds.length ? localDb.auditLogs.bulkDelete(demoLogIds) : Promise.resolve(),
    removeQueueKeys.size ? localDb.syncQueue.bulkDelete(Array.from(removeQueueKeys)) : Promise.resolve(),
  ]);

  removedLocal =
    demoEmpIdList.length +
    demoAttIds.length +
    demoCorrIds.length +
    demoLeaveIds.length +
    demoAdvIds.length +
    demoPayIds.length +
    demoLogIds.length;

  // Delete any demo docs that were previously synced to Cloud Firestore
  if (isSuperAdmin && navigator.onLine && auth.currentUser && auth.currentUser.emailVerified) {
    const email = auth.currentUser.email || '';
    const isBootstrapped = email.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();

    const cloudCollections: SyncCollectionName[] = [
      'payrolls',
      'advances',
      'leaves',
      'attendanceCorrections',
      'attendance',
      'employees',
    ];

    const cloudDemoEmpIds = new Set<string>(demoEmployeeIds);

    // First identify demo employees in cloud (in case they were not in local DB)
    try {
      const empRef = collection(db, 'employees');
      const empQ = isBootstrapped ? query(empRef) : query(empRef, where('adminEmails', 'array-contains', email));
      const empSnap = await getDocs(empQ);
      empSnap.docs.forEach((d) => {
        const data = d.data() as { email?: string; fullName?: string };
        if (isDemoEmployeeRecord(data)) {
          cloudDemoEmpIds.add(d.id);
        }
      });
      cloudChecked = true;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'employees', false);
      return { removedLocal, removedCloud, cloudChecked: false };
    }

    for (const colName of cloudCollections) {
      try {
        const colRef = collection(db, colName);
        const q = isBootstrapped ? query(colRef) : query(colRef, where('adminEmails', 'array-contains', email));
        const snap = await getDocs(q);

        const toDeleteIds: string[] = [];
        for (const docSnap of snap.docs) {
          const data = docSnap.data() as {
            email?: string;
            fullName?: string;
            employeeId?: string;
            employeeName?: string;
          };
          const isDemo =
            colName === 'employees'
              ? cloudDemoEmpIds.has(docSnap.id) || isDemoEmployeeRecord(data)
              : (data.employeeId ? cloudDemoEmpIds.has(data.employeeId) : false) ||
                (data.employeeName ? DEMO_EMPLOYEE_NAMES.has(data.employeeName.trim()) : false);

          if (isDemo) {
            toDeleteIds.push(docSnap.id);
          }
        }

        // Delete in small parallel batches
        for (let i = 0; i < toDeleteIds.length; i += 20) {
          const batch = toDeleteIds.slice(i, i + 20);
          await Promise.all(
            batch.map(async (docId) => {
              try {
                await deleteDoc(doc(db, colName, docId));
                removedCloud++;
              } catch (err) {
                handleFirestoreError(err, OperationType.DELETE, `${colName}/${docId}`, false);
              }
            })
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colName, false);
      }
    }
  }

  return { removedLocal, removedCloud, cloudChecked };
}

// Wipe attendance and salary entries from local IndexedDB & Cloud Firestore while preserving Employees & Settings
export interface ClearAttendanceSalaryOptions {
  clearAttendance?: boolean;
  clearSalary?: boolean;
  clearLeaves?: boolean;
  clearAdvances?: boolean;
}

export interface ClearAttendanceSalaryResult {
  localCleared: number;
  cloudCleared: number;
  cloudFailed: number;
}

export async function clearAttendanceAndSalaryRecords(
  isSuperAdmin: boolean,
  options: ClearAttendanceSalaryOptions = {}
): Promise<ClearAttendanceSalaryResult> {
  const {
    clearAttendance = true,
    clearSalary = true,
    clearLeaves = true,
    clearAdvances = false,
  } = options;

  const targetCollections: SyncCollectionName[] = [];
  if (clearSalary) {
    // Delete dependent salaryPayments before payrolls
    targetCollections.push('salaryPayments', 'payrolls');
  }
  if (clearAdvances) {
    targetCollections.push('advances');
  }
  if (clearLeaves) {
    targetCollections.push('leaves');
  }
  if (clearAttendance) {
    targetCollections.push('attendanceCorrections', 'attendance');
  }

  if (targetCollections.length === 0) {
    return { localCleared: 0, cloudCleared: 0, cloudFailed: 0 };
  }

  const targetSet = new Set<SyncCollectionName>(targetCollections);

  // Count local records before clearing
  const counts = await Promise.all(
    targetCollections.map((col) => COLLECTION_TABLE_MAP[col]().count())
  );
  const localCleared = counts.reduce((sum, c) => sum + c, 0);

  const [allQueued, allConflicts] = await Promise.all([
    localDb.syncQueue.toArray(),
    localDb.syncConflicts.toArray(),
  ]);
  const queueIdsToRemove = allQueued.filter((q) => targetSet.has(q.collection)).map((q) => q.id);
  const conflictIdsToRemove = allConflicts
    .filter((c) => targetSet.has(c.collection))
    .map((c) => c.id);

  await Promise.all([
    ...targetCollections.map((col) => COLLECTION_TABLE_MAP[col]().clear()),
    queueIdsToRemove.length ? localDb.syncQueue.bulkDelete(queueIdsToRemove) : Promise.resolve(),
    conflictIdsToRemove.length
      ? localDb.syncConflicts.bulkDelete(conflictIdsToRemove)
      : Promise.resolve(),
  ]);

  let cloudCleared = 0;
  let cloudFailed = 0;

  if (isSuperAdmin && navigator.onLine && auth.currentUser && auth.currentUser.emailVerified) {
    const email = auth.currentUser.email || '';
    const isBootstrapped = email.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();

    for (const colName of targetCollections) {
      try {
        const colRef = collection(db, colName);
        const q = isBootstrapped
          ? query(colRef)
          : query(colRef, where('adminEmails', 'array-contains', email));
        const snap = await getDocs(q);
        const ids = snap.docs.map((d) => d.id);
        for (let i = 0; i < ids.length; i += 20) {
          const batch = ids.slice(i, i + 20);
          await Promise.all(
            batch.map(async (docId) => {
              try {
                await deleteDoc(doc(db, colName, docId));
                cloudCleared++;
              } catch (err) {
                cloudFailed++;
                handleFirestoreError(err, OperationType.DELETE, `${colName}/${docId}`, false);
              }
            })
          );
        }
      } catch (err) {
        cloudFailed++;
        handleFirestoreError(err, OperationType.LIST, colName, false);
      }
    }
  }

  return { localCleared, cloudCleared, cloudFailed };
}

export interface ClearSelectedPayrollOptions {
  payrollIds: string[];
  paymentIds: string[];
  advanceIds?: string[];
}

export async function clearSelectedPayrollRecords(
  isSuperAdmin: boolean,
  options: ClearSelectedPayrollOptions
): Promise<ClearAttendanceSalaryResult & { affectedEmployeeIds: string[] }> {
  const uniquePaymentIds = Array.from(new Set(options.paymentIds.filter(Boolean)));
  const uniquePayrollIds = Array.from(new Set(options.payrollIds.filter(Boolean)));
  const uniqueAdvanceIds = Array.from(new Set((options.advanceIds || []).filter(Boolean)));

  const affectedEmployeeIds = new Set<string>();
  const payrollIdSet = new Set(uniquePayrollIds);
  const paymentIdSet = new Set(uniquePaymentIds);

  // Inspect records before deleting so we know affected employees and parent payrolls needing status updates
  const [existingPayments, existingPayrolls, existingAdvances] = await Promise.all([
    uniquePaymentIds.length ? localDb.salaryPayments.bulkGet(uniquePaymentIds) : Promise.resolve([]),
    uniquePayrollIds.length ? localDb.payrolls.bulkGet(uniquePayrollIds) : Promise.resolve([]),
    uniqueAdvanceIds.length ? localDb.advances.bulkGet(uniqueAdvanceIds) : Promise.resolve([]),
  ]);

  const parentPayrollIdsToRefresh = new Set<string>();
  for (const pm of existingPayments) {
    if (!pm) continue;
    affectedEmployeeIds.add(pm.employeeId);
    if (pm.payrollId && !payrollIdSet.has(pm.payrollId)) {
      parentPayrollIdsToRefresh.add(pm.payrollId);
    }
  }
  for (const pr of existingPayrolls) {
    if (!pr) continue;
    affectedEmployeeIds.add(pr.employeeId);
  }
  for (const adv of existingAdvances) {
    if (!adv) continue;
    affectedEmployeeIds.add(adv.employeeId);
  }

  // Delete dependent salaryPayments before payrolls, then advances
  const allBatches: Array<{ col: SyncCollectionName; ids: string[] }> = [
    { col: 'salaryPayments', ids: uniquePaymentIds },
    { col: 'payrolls', ids: uniquePayrollIds },
    { col: 'advances', ids: uniqueAdvanceIds },
  ];
  const batches = allBatches.filter((b) => b.ids.length > 0);

  if (batches.length === 0) {
    return { localCleared: 0, cloudCleared: 0, cloudFailed: 0, affectedEmployeeIds: [] };
  }

  let localCleared = 0;
  let cloudCleared = 0;
  let cloudFailed = 0;

  const canDirectDeleteCloud =
    isSuperAdmin && navigator.onLine && Boolean(auth.currentUser?.emailVerified);

  const [allQueued, allConflicts] = await Promise.all([
    localDb.syncQueue.toArray(),
    localDb.syncConflicts.toArray(),
  ]);

  for (const { col, ids } of batches) {
    const idSet = new Set(ids);
    localCleared += ids.length;

    const queueIds = allQueued
      .filter((q) => q.collection === col && idSet.has(q.docId))
      .map((q) => q.id);
    const conflictIds = allConflicts
      .filter((c) => c.collection === col && idSet.has(c.docId))
      .map((c) => c.id);

    await Promise.all([
      COLLECTION_TABLE_MAP[col]().bulkDelete(ids),
      queueIds.length ? localDb.syncQueue.bulkDelete(queueIds) : Promise.resolve(),
      conflictIds.length ? localDb.syncConflicts.bulkDelete(conflictIds) : Promise.resolve(),
    ]);

    if (canDirectDeleteCloud) {
      for (let i = 0; i < ids.length; i += 20) {
        const chunk = ids.slice(i, i + 20);
        await Promise.all(
          chunk.map(async (docId) => {
            try {
              await deleteDoc(doc(db, col, docId));
              cloudCleared++;
            } catch (err) {
              cloudFailed++;
              handleFirestoreError(err, OperationType.DELETE, `${col}/${docId}`, false);
              await enqueueMutation({
                collection: col,
                docId,
                operation: 'delete',
                payload: null,
                baseClientUpdatedAt: Date.now(),
              });
            }
          })
        );
      }
    } else if (isSuperAdmin) {
      // Offline: queue deletions so cloud stays in sync when reconnected
      for (const docId of ids) {
        await enqueueMutation({
          collection: col,
          docId,
          operation: 'delete',
          payload: null,
          baseClientUpdatedAt: Date.now(),
        });
      }
    }
  }

  // Recompute status of any surviving parent payrolls whose payment(s) were selectively cleared
  if (parentPayrollIdsToRefresh.size > 0) {
    const remainingPayments = await localDb.salaryPayments.toArray();
    const now = Date.now();
    for (const parentId of parentPayrollIdsToRefresh) {
      const parent = await localDb.payrolls.get(parentId);
      if (!parent) continue;
      const activeForParent = remainingPayments
        .filter(
          (pm) =>
            pm.payrollId === parentId &&
            !paymentIdSet.has(pm.id) &&
            pm.status !== 'reversed'
        )
        .sort((a, b) => (a.clientUpdatedAt || 0) - (b.clientUpdatedAt || 0));

      const totalPaid = Math.round(activeForParent.reduce((s, pm) => s + pm.amountPaid, 0) * 100) / 100;
      const approvedNet = Math.max(0, Math.round((parent.netSalary || 0) * 100) / 100);
      const lastPayment = activeForParent[activeForParent.length - 1];

      const nextStatus =
        approvedNet > 0 && totalPaid >= approvedNet
          ? 'paid'
          : totalPaid > 0
          ? 'partially_paid'
          : parent.status === 'paid' || parent.status === 'partially_paid'
          ? 'payment_pending'
          : parent.status;

      const updatedParent = {
        ...parent,
        status: nextStatus,
        paymentDate: lastPayment?.paymentDate || '',
        paymentMethod: lastPayment?.paymentMethod || '',
        transactionRef: lastPayment?.transactionRef || '',
        clientUpdatedAt: now,
      };
      await saveLocalAndQueue(
        'payrolls',
        parent.id,
        updatedParent as unknown as Record<string, unknown>,
        parent.clientUpdatedAt || 0
      );
    }
  }

  return {
    localCleared,
    cloudCleared,
    cloudFailed,
    affectedEmployeeIds: Array.from(affectedEmployeeIds),
  };
}

// Wipe all operational employee/attendance/leave/advance/payroll data (Super Admin explicit reset)
export async function clearAllOperationalData(isSuperAdmin: boolean): Promise<void> {
  const operationalCollections: SyncCollectionName[] = [
    'salaryPayments',
    'payrolls',
    'advances',
    'leaves',
    'attendanceCorrections',
    'attendance',
    'employees',
  ];

  // Clear local tables, conflicts, and pending operational queue items
  const [allQueued, allConflicts] = await Promise.all([
    localDb.syncQueue.toArray(),
    localDb.syncConflicts.toArray(),
  ]);
  const operationalSet = new Set<SyncCollectionName>(operationalCollections);
  const queueIdsToRemove = allQueued.filter((q) => operationalSet.has(q.collection)).map((q) => q.id);
  const conflictIdsToRemove = allConflicts
    .filter((c) => operationalSet.has(c.collection))
    .map((c) => c.id);

  await Promise.all([
    localDb.employees.clear(),
    localDb.attendance.clear(),
    localDb.attendanceCorrections.clear(),
    localDb.leaves.clear(),
    localDb.advances.clear(),
    localDb.payrolls.clear(),
    localDb.salaryPayments.clear(),
    queueIdsToRemove.length ? localDb.syncQueue.bulkDelete(queueIdsToRemove) : Promise.resolve(),
    conflictIdsToRemove.length
      ? localDb.syncConflicts.bulkDelete(conflictIdsToRemove)
      : Promise.resolve(),
  ]);

  if (isSuperAdmin && navigator.onLine && auth.currentUser && auth.currentUser.emailVerified) {
    const email = auth.currentUser.email || '';
    const isBootstrapped = email.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();

    for (const colName of operationalCollections) {
      try {
        const colRef = collection(db, colName);
        const q = isBootstrapped ? query(colRef) : query(colRef, where('adminEmails', 'array-contains', email));
        const snap = await getDocs(q);
        const ids = snap.docs.map((d) => d.id);
        for (let i = 0; i < ids.length; i += 20) {
          const batch = ids.slice(i, i + 20);
          await Promise.all(
            batch.map(async (docId) => {
              try {
                await deleteDoc(doc(db, colName, docId));
              } catch (err) {
                handleFirestoreError(err, OperationType.DELETE, `${colName}/${docId}`, false);
              }
            })
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colName, false);
      }
    }
  }
}

// Push all current local operational data from this device up to Cloud Firestore
export async function pushAllLocalToCloud(): Promise<SyncRunResult> {
  const pushCollections: SyncCollectionName[] = [
    'settings',
    'employees',
    'attendance',
    'attendanceCorrections',
    'leaves',
    'advances',
    'overtimeEntries',
    'payrolls',
    'salaryPayments',
    'workTasks',
    'expenses',
    'safetyRecords',
    'businessDocuments',
    'announcements',
  ];

  const now = Date.now();
  for (const colName of pushCollections) {
    const table = COLLECTION_TABLE_MAP[colName]();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = (await (table as any).toArray()) as Array<Record<string, unknown>>;
    for (const row of rows) {
      const docId = String(row.id || '');
      if (!docId) continue;
      const stamped: Record<string, unknown> = {
        ...row,
        clientUpdatedAt: Math.max(Number(row.clientUpdatedAt || 0), now),
      };
      const updatedRow: Record<string, unknown> =
        colName === 'employees'
          ? (sanitizeEmployeeRecord(stamped, docId) as unknown as Record<string, unknown>)
          : colName === 'advances'
            ? (sanitizeAdvanceRecord(stamped, docId) as unknown as Record<string, unknown>)
            : stamped;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (table as any).put(updatedRow);
      await enqueueMutation({
        collection: colName,
        docId,
        operation: 'upsert',
        payload: updatedRow,
        baseClientUpdatedAt: 0, // Explicit device-to-cloud sync
      });
    }
  }

  return flushSyncQueue();
}

export interface WorkspaceBackupPayload {
  version: number;
  exportedAtIso: string;
  businessName: string;
  collections: Partial<Record<SyncCollectionName, Array<Record<string, unknown>>>>;
}

export async function exportWorkspaceBackupJson(businessName: string): Promise<string> {
  const backupCols: SyncCollectionName[] = [
    'settings',
    'employees',
    'attendance',
    'attendanceCorrections',
    'leaves',
    'payrolls',
    'salaryPayments',
    'advances',
    'workTasks',
    'overtimeEntries',
    'expenses',
    'safetyRecords',
    'businessDocuments',
    'announcements',
  ];
  const collections: WorkspaceBackupPayload['collections'] = {};
  for (const col of backupCols) {
    const table = COLLECTION_TABLE_MAP[col]();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    collections[col] = (await (table as any).toArray()) as Array<Record<string, unknown>>;
  }
  const payload: WorkspaceBackupPayload = {
    version: 3,
    exportedAtIso: new Date().toISOString(),
    businessName,
    collections,
  };
  return JSON.stringify(payload, null, 2);
}

export async function restoreWorkspaceBackupJson(
  jsonText: string
): Promise<{ restoredCount: number; collectionsRestored: number }> {
  const parsed = JSON.parse(jsonText) as WorkspaceBackupPayload;
  if (!parsed || typeof parsed !== 'object' || !parsed.collections) {
    throw new Error('Invalid backup file format.');
  }
  const allowedCols: SyncCollectionName[] = [
    'settings',
    'employees',
    'attendance',
    'attendanceCorrections',
    'leaves',
    'payrolls',
    'salaryPayments',
    'advances',
    'workTasks',
    'overtimeEntries',
    'expenses',
    'safetyRecords',
    'businessDocuments',
    'announcements',
  ];
  let restoredCount = 0;
  let collectionsRestored = 0;
  const now = Date.now();

  for (const col of allowedCols) {
    const rows = parsed.collections[col];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    collectionsRestored++;
    for (const row of rows) {
      const docId = String(row.id || '');
      if (!docId) continue;
      const stamped = { ...row, clientUpdatedAt: Math.max(Number(row.clientUpdatedAt || 0), now) };
      await saveLocalAndQueue(col, docId, stamped, 0);
      restoredCount++;
    }
  }
  return { restoredCount, collectionsRestored };
}

export interface RecoverableEntry {
  id: string;
  type: 'advance' | 'attendance';
  employeeId: string;
  employeeName: string;
  date: string;
  amount?: number;
  status?: AttendanceStatus;
  summary: string;
  timestampIso: string;
  advancePayload?: SalaryAdvance;
  attendancePayload?: AttendanceRecord;
}

const VALID_ATT_STATUSES = new Set<AttendanceStatus>([
  'present',
  'absent',
  'half_day',
  'paid_leave',
  'casual_leave',
  'sick_leave',
  'earned_leave',
  'medical_leave',
  'unpaid_leave',
  'weekly_off',
  'holiday',
]);

const VALID_ATT_METHODS = new Set<AttendanceMethod>([
  'manual',
  'mobile',
  'gps',
  'qr',
  'biometric',
]);

function toLocalIsoDate(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) {
    return isoTimestamp.slice(0, 10);
  }
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Scan append-only local auditLogs for advances & attendance records missing from local tables
export async function scanRecoverableAuditEntries(
  adminEmails: string[]
): Promise<RecoverableEntry[]> {
  const [logs, employees, existingAdvances, existingAttendance] = await Promise.all([
    localDb.auditLogs.toArray(),
    localDb.employees.toArray(),
    localDb.advances.toArray(),
    localDb.attendance.toArray(),
  ]);

  if (logs.length === 0 || employees.length === 0) return [];

  const empById = new Map(employees.map((e) => [e.id, e]));
  const empByName = new Map(employees.map((e) => [e.fullName.trim().toLowerCase(), e]));
  const existingAdvanceIds = new Set(existingAdvances.map((a) => a.id));
  const existingAttendanceIds = new Set(existingAttendance.map((a) => a.id));
  const safeAdminEmails = Array.from(
    new Set([BOOTSTRAPPED_SUPER_ADMIN_EMAIL, ...adminEmails])
  ).slice(0, 10);

  // Sort oldest -> newest so latest log per entityId wins
  const sortedLogs = [...logs].sort((a, b) =>
    (a.timestampIso || '').localeCompare(b.timestampIso || '')
  );

  const latestAdvanceLog = new Map<string, AuditLog>();
  const latestAttendanceLog = new Map<string, AuditLog>();

  for (const log of sortedLogs) {
    if (
      log.entityType === 'advances' &&
      (log.action === 'CREATE_ADVANCE' || log.action === 'UPDATE_ADVANCE')
    ) {
      latestAdvanceLog.set(log.entityId, log);
    } else if (log.entityType === 'advances' && log.action === 'DELETE_ADVANCE') {
      latestAdvanceLog.delete(log.entityId);
    } else if (log.entityType === 'attendance' && log.action === 'MARK_ATTENDANCE') {
      latestAttendanceLog.set(log.entityId, log);
    }
  }

  const recoverable: RecoverableEntry[] = [];
  const now = Date.now();

  // 1. Missing Salary Advances
  for (const [advId, log] of latestAdvanceLog.entries()) {
    if (existingAdvanceIds.has(advId)) continue;
    if (!/^[a-zA-Z0-9_-]+$/.test(advId)) continue;

    const match = log.summary.match(
      /^(?:Issued|Updated) salary advance of INR ([\d.,]+) for (.+)$/i
    );
    if (!match) continue;

    const amount = Math.round(Number(match[1].replace(/,/g, '')) * 100) / 100;
    const empNameRaw = match[2].trim();
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const emp = empByName.get(empNameRaw.toLowerCase());
    if (!emp) continue;

    const advanceDate = toLocalIsoDate(log.timestampIso);
    const payload: SalaryAdvance = {
      id: advId,
      employeeId: emp.id,
      employeeName: emp.fullName.slice(0, 120),
      employeeUid: (emp.employeeUid || '').slice(0, 128),
      advanceDate,
      amount,
      monthlyRecoveryAmount: amount,
      recoveredAmount: 0,
      outstandingBalance: amount,
      reason: 'Salary Advance',
      status: 'active',
      recordedBy: (log.actorName || 'Admin').slice(0, 120),
      adminEmails: safeAdminEmails,
      clientUpdatedAt: now,
    };

    recoverable.push({
      id: advId,
      type: 'advance',
      employeeId: emp.id,
      employeeName: emp.fullName,
      date: advanceDate,
      amount,
      summary: log.summary,
      timestampIso: log.timestampIso,
      advancePayload: payload,
    });
  }

  // 2. Missing Attendance Entries
  for (const [attId, log] of latestAttendanceLog.entries()) {
    if (existingAttendanceIds.has(attId)) continue;
    if (!/^[a-zA-Z0-9_-]+$/.test(attId)) continue;

    const match = log.summary.match(
      /^Marked (.+?) as ([A-Z_]+) \(([^)]+)\) on (\d{4}-\d{2}-\d{2})$/i
    );
    if (!match) continue;

    const empNameRaw = match[1].trim();
    const rawStatus = match[2].toLowerCase() as AttendanceStatus;
    const rawMethod = match[3].toLowerCase() as AttendanceMethod;
    const dateISO = match[4];

    if (!VALID_ATT_STATUSES.has(rawStatus)) continue;
    const method: AttendanceMethod = VALID_ATT_METHODS.has(rawMethod) ? rawMethod : 'manual';

    // Prefer exact employeeId prefix from deterministic docId `${employeeId}_${YYYY-MM-DD}`
    const expectedSuffix = `_${dateISO}`;
    const derivedEmpId = attId.endsWith(expectedSuffix)
      ? attId.slice(0, attId.length - expectedSuffix.length)
      : '';
    const emp =
      (derivedEmpId ? empById.get(derivedEmpId) : undefined) ||
      empByName.get(empNameRaw.toLowerCase());
    if (!emp) continue;

    const workHours =
      rawStatus === 'present'
        ? emp.workingHours || 9
        : rawStatus === 'half_day'
        ? Math.max(1, Math.round(((emp.workingHours || 9) / 2) * 10) / 10)
        : 0;

    const payload: AttendanceRecord = {
      id: `${emp.id}_${dateISO}`,
      employeeId: emp.id,
      employeeName: emp.fullName.slice(0, 120),
      employeeUid: (emp.employeeUid || '').slice(0, 128),
      date: dateISO,
      status: rawStatus,
      method,
      shiftName: 'Regular Shift',
      checkInTime:
        rawStatus === 'present' || rawStatus === 'half_day'
          ? (emp.shiftStartTime || '09:00').slice(0, 10)
          : '',
      checkOutTime: rawStatus === 'present' ? (emp.shiftEndTime || '18:00').slice(0, 10) : '',
      workHours,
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
      notes: 'Restored from activity log',
      markedBy: (log.actorName || 'Admin').slice(0, 120),
      adminEmails: safeAdminEmails,
      clientUpdatedAt: now,
    };

    recoverable.push({
      id: payload.id,
      type: 'attendance',
      employeeId: emp.id,
      employeeName: emp.fullName,
      date: dateISO,
      status: rawStatus,
      summary: log.summary,
      timestampIso: log.timestampIso,
      attendancePayload: payload,
    });
  }

  return recoverable.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
}

export async function restoreRecoveredAuditEntries(
  entries: RecoverableEntry[]
): Promise<{
  restoredAdvances: number;
  restoredAttendance: number;
  affectedEmployeeIds: string[];
  affectedDates: string[];
  syncResult: SyncRunResult;
}> {
  let restoredAdvances = 0;
  let restoredAttendance = 0;
  const empIdSet = new Set<string>();
  const dateSet = new Set<string>();
  const now = Date.now();

  for (const entry of entries) {
    if (entry.type === 'advance' && entry.advancePayload) {
      const payload: SalaryAdvance = {
        ...entry.advancePayload,
        clientUpdatedAt: now,
      };
      await saveLocalAndQueue(
        'advances',
        payload.id,
        payload as unknown as Record<string, unknown>,
        0
      );
      restoredAdvances++;
      empIdSet.add(payload.employeeId);
    } else if (entry.type === 'attendance' && entry.attendancePayload) {
      const payload: AttendanceRecord = {
        ...entry.attendancePayload,
        clientUpdatedAt: now,
      };
      await saveLocalAndQueue(
        'attendance',
        payload.id,
        payload as unknown as Record<string, unknown>,
        0
      );
      restoredAttendance++;
      empIdSet.add(payload.employeeId);
      dateSet.add(payload.date);
    }
  }

  const syncResult = await flushSyncQueue();
  return {
    restoredAdvances,
    restoredAttendance,
    affectedEmployeeIds: Array.from(empIdSet),
    affectedDates: Array.from(dateSet),
    syncResult,
  };
}
