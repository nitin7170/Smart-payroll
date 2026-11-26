import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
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
  AuditLog,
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

  // Ensure employees & settings sync before dependent collections (attendance, leaves, payrolls, advances)
  const priority: Record<SyncCollectionName, number> = {
    settings: 1,
    admins: 2,
    adminInvites: 3,
    employees: 4,
    attendance: 5,
    attendanceCorrections: 6,
    leaves: 7,
    advances: 8,
    payrolls: 9,
    salaryPayments: 10,
    auditLogs: 11,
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

      // Check existing remote doc to prevent silent overwrite of newer cloud records
      let remoteSnap = null;
      try {
        remoteSnap = await getDoc(docRef);
      } catch (readErr) {
        const errCode = (readErr as { code?: string })?.code || '';
        // If network is temporarily unavailable, retry later instead of treating as a new doc
        if (errCode === 'unavailable' || errCode === 'deadline-exceeded') {
          throw readErr;
        }
        remoteSnap = null;
      }

      const payload = stripFirestoreMeta(item.payload);
      if (remoteSnap && remoteSnap.exists()) {
        const remoteData = remoteSnap.data() as Record<string, unknown>;
        const remoteClientTs = Number(remoteData.clientUpdatedAt || 0);
        if (
          item.collection !== 'auditLogs' &&
          item.baseClientUpdatedAt > 0 &&
          remoteClientTs > item.baseClientUpdatedAt &&
          remoteClientTs > Number(payload.clientUpdatedAt || 0)
        ) {
          // Conflict detected! Never silently overwrite newer cloud record
          const conflict: SyncConflict = {
            id: `${item.collection}:${item.docId}`,
            collection: item.collection,
            docId: item.docId,
            localData: payload,
            remoteData,
            detectedAt: Date.now(),
            resolved: false,
          };
          await localDb.syncConflicts.put(conflict);
          await localDb.syncQueue.delete(item.id);
          result.conflicts++;
          continue;
        }

        // Preserve immutable createdAt from remote if present
        if (item.collection !== 'settings' && item.collection !== 'auditLogs') {
          payload.createdAt = remoteData.createdAt || serverTimestamp();
        }
      } else {
        if (item.collection !== 'settings') {
          payload.createdAt = serverTimestamp();
        }
      }

      if (item.collection === 'settings') {
        delete payload.createdAt;
        payload.updatedAt = serverTimestamp();
      } else if (item.collection !== 'auditLogs') {
        payload.updatedAt = serverTimestamp();
      } else {
        payload.createdAt = serverTimestamp();
        delete payload.updatedAt;
      }

      await setDoc(docRef, payload);
      await localDb.syncQueue.delete(item.id);
      result.pushed++;
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      handleFirestoreError(
        error,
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
  ];

  if (isAdminRole) {
    collectionsToPull.push('admins', 'adminInvites', 'auditLogs');
  }

  for (const colName of collectionsToPull) {
    try {
      const colRef = collection(db, colName);
      let q;
      if (isBootstrapped) {
        q = query(colRef);
      } else if (isAdminRole) {
        q = query(colRef, where('adminEmails', 'array-contains', email));
      } else {
        q = query(colRef, where('employeeUid', '==', uid));
      }

      const snap = await getDocs(q);
      const table = COLLECTION_TABLE_MAP[colName]();
      const pendingQueueItems = await localDb.syncQueue
        .where('collection')
        .equals(colName)
        .toArray();
      const pendingQueueKeys = new Set(pendingQueueItems.map((item) => item.id));
      const remoteIds = new Set<string>();

      for (const docSnap of snap.docs) {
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
        // When no local edit is queued, Cloud Firestore is authoritative even across device clock skew
        if (!existingLocal || remoteTs !== localTs) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (table as any).put(remote);
          result.pulled++;
        }
      }

      // Reconcile deletions: remove stale local records that were deleted/cleared in Cloud Firestore
      // (skipping append-only auditLogs and any items still waiting in the local offline syncQueue)
      if (colName !== 'auditLogs') {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const localRows = (await (table as any).toArray()) as Array<Record<string, unknown>>;
        const staleLocalIds: string[] = [];
        for (const row of localRows) {
          const localKey = colName === 'admins' ? String(row.uid || '') : String(row.id || '');
          if (!localKey) continue;
          if (colName === 'admins' && localKey === uid) continue;
          if (!remoteIds.has(localKey) && !pendingQueueKeys.has(`${colName}:${localKey}`)) {
            staleLocalIds.push(localKey);
          }
        }
        if (staleLocalIds.length > 0) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (table as any).bulkDelete(staleLocalIds);
          result.pruned += staleLocalIds.length;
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
