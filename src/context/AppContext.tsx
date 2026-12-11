import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  logoutUser,
  OperationType,
} from '../services/firebase';
import { localDb } from '../services/dexieDb';
import {
  clearAllOperationalData,
  clearAttendanceAndSalaryRecords,
  clearSelectedPayrollRecords,
  type ClearAttendanceSalaryOptions,
  type ClearAttendanceSalaryResult,
  type ClearSelectedPayrollOptions,
  deleteLocalAndQueue,
  exportWorkspaceBackupJson,
  flushSyncQueue,
  pullCloudToLocal,
  purgeSeededDemoRecords,
  pushAllLocalToCloud,
  recordAuditLog,
  type RecoverableEntry,
  resolveSyncConflict,
  restoreRecoveredAuditEntries,
  restoreWorkspaceBackupJson,
  sanitizeAdvanceRecord,
  sanitizeEmployeeRecord,
  saveLocalAndQueue,
  scanRecoverableAuditEntries,
} from '../services/syncEngine';
import { getDefaultBusinessSettings } from '../utils/seedData';
import {
  buildAdvanceSettlementUpdates,
  computeEmployeePreviousBalance,
  isAdvanceAssignedToPeriod,
  recalculatePayrollStatement,
  reconcileAdvancesAgainstPaidPayrolls,
  reconcileDuplicateAdvanceDeductions,
} from '../services/payrollService';
import {
  buildPaymentReversal,
  getPaymentMethodLabel,
  getPayrollPaymentSummary,
  validateAndBuildSalaryPayment,
  type ActivePaymentMethod,
  type RecordPaymentOutcome,
  type ReversePaymentOutcome,
} from '../services/paymentService';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type {
  AdminInvite,
  AdminUser,
  Announcement,
  AppTab,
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
  UserRole,
} from '../types/models';

export type PermissionKey =
  | 'manage_employees'
  | 'manage_attendance'
  | 'manage_leaves'
  | 'manage_payroll'
  | 'manage_advances'
  | 'view_reports'
  | 'manage_admins'
  | 'manage_settings'
  | 'delete_records';

const ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  SUPER_ADMIN: [
    'manage_employees',
    'manage_attendance',
    'manage_leaves',
    'manage_payroll',
    'manage_advances',
    'view_reports',
    'manage_admins',
    'manage_settings',
    'delete_records',
  ],
  HR_ADMIN: ['manage_employees', 'manage_attendance', 'manage_leaves', 'view_reports'],
  ACCOUNTS_ADMIN: ['manage_payroll', 'manage_advances', 'view_reports'],
  ATTENDANCE_ADMIN: ['manage_attendance', 'view_reports'],
  EMPLOYEE: [],
};

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface CachedSession {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  employeeId: string;
}

export interface NavigationIntent {
  attendanceSubTab?: 'manual' | 'mobile' | 'gps' | 'qr' | 'biometric' | 'corrections';
  attendanceDate?: string;
  attendanceFilter?: 'all' | 'present' | 'late' | 'absent' | 'unmarked';
  openAddEmployee?: boolean;
  salaryTemplateId?: string;
  employeeSearch?: string;
  payrollViewTab?: 'cycles' | 'statements' | 'history' | 'templates' | 'bonus_planner';
  payrollEmployeeId?: string;
  payrollRecordId?: string;
}

const SESSION_CACHE_KEY = 'jain_payroll_offline_session_v1';
const DEMO_PURGED_KEY = 'jain_demo_data_purged_v1';
const PRORATA_DRAFT_RECALC_KEY = 'jain_attendance_prorata_recalc_v2';
const ADVANCE_DEDUP_RECALC_KEY = 'jain_payroll_advance_dedup_v1';
const ADVANCE_LEDGER_HEAL_KEY = 'jain_advance_ledger_heal_v2';
const THEME_STORAGE_KEY = 'jain_payroll_theme_v1';
const DISMISSED_RECOVERY_KEY = 'jain_dismissed_recovery_ids_v1';

function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage write errors in restricted iframes
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Operation timed out')), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  currentUserProfile: AdminUser | null;
  role: UserRole;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  navigationIntent: NavigationIntent | null;
  navigateTo: (tab: AppTab, intent?: NavigationIntent) => void;
  clearNavigationIntent: () => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  isOnline: boolean;
  isSyncing: boolean;
  pendingSyncCount: number;
  lastSyncedAt: number | null;
  conflicts: SyncConflict[];
  recoverableEntries: RecoverableEntry[];
  settings: BusinessSettings;
  employees: Employee[];
  attendance: AttendanceRecord[];
  corrections: AttendanceCorrection[];
  leaves: LeaveRequest[];
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
  workTasks: DailyWorkTask[];
  overtimeEntries: OvertimeEntry[];
  expenses: ExpenseClaim[];
  safetyRecords: SafetyRecord[];
  businessDocuments: BusinessDocument[];
  announcements: Announcement[];
  admins: AdminUser[];
  adminInvites: AdminInvite[];
  auditLogs: AuditLog[];
  toasts: ToastMessage[];
  can: (permission: PermissionKey) => boolean;
  notify: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  refreshFromLocal: () => Promise<void>;
  syncNow: (options?: { silent?: boolean }) => Promise<void>;
  pushDeviceDataToCloud: () => Promise<void>;
  restoreMissingEntries: (selectedIds: string[]) => Promise<void>;
  dismissRecoverableEntries: (ids?: string[]) => void;
  handleResolveConflict: (conflictId: string, resolution: 'keep_local' | 'accept_cloud') => Promise<void>;
  saveSettings: (updated: BusinessSettings) => Promise<void>;
  saveEmployee: (emp: Employee, isNew?: boolean) => Promise<void>;
  deleteEmployee: (empId: string) => Promise<void>;
  saveAttendance: (rec: AttendanceRecord) => Promise<void>;
  saveBulkAttendance: (records: AttendanceRecord[], summary: string) => Promise<void>;
  saveCorrection: (corr: AttendanceCorrection, isNew?: boolean) => Promise<void>;
  saveLeave: (leave: LeaveRequest, isNew?: boolean) => Promise<void>;
  savePayroll: (payroll: PayrollRecord, isNew?: boolean) => Promise<void>;
  saveBulkPayrolls: (records: PayrollRecord[], label: string) => Promise<void>;
  deletePayroll: (payrollId: string) => Promise<void>;
  recordSalaryPayment: (params: {
    payroll: PayrollRecord;
    amountPaid: number;
    paymentDate: string;
    paymentMethod: ActivePaymentMethod;
    transactionRef: string;
    remarks: string;
    idempotencyKey: string;
    previousMonthBalance?: number;
  }) => Promise<RecordPaymentOutcome>;
  reverseSalaryPayment: (params: {
    paymentId: string;
    reason: string;
  }) => Promise<ReversePaymentOutcome>;
  saveAdvance: (advance: SalaryAdvance, isNew?: boolean) => Promise<void>;
  deleteAdvance: (advanceId: string) => Promise<void>;
  reopenPeriodAdvances: (
    employeeId: string,
    cycleStart: string,
    cycleEnd: string,
    targetPayrollId?: string,
    options?: { includeManualSettlements?: boolean; advanceId?: string }
  ) => Promise<{ reopenedCount: number; reopenedAmount: number; updatedPayroll?: PayrollRecord }>;
  saveWorkTask: (task: DailyWorkTask, isNew?: boolean) => Promise<void>;
  deleteWorkTask: (taskId: string) => Promise<void>;
  saveOvertimeEntry: (entry: OvertimeEntry, isNew?: boolean) => Promise<void>;
  deleteOvertimeEntry: (entryId: string) => Promise<void>;
  saveExpense: (expense: ExpenseClaim, isNew?: boolean) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  saveSafetyRecord: (record: SafetyRecord, isNew?: boolean) => Promise<void>;
  deleteSafetyRecord: (recordId: string) => Promise<void>;
  saveBusinessDocument: (docItem: BusinessDocument, isNew?: boolean) => Promise<void>;
  deleteBusinessDocument: (docId: string) => Promise<void>;
  saveAnnouncement: (item: Announcement, isNew?: boolean) => Promise<void>;
  deleteAnnouncement: (itemId: string) => Promise<void>;
  exportBackupJson: () => Promise<string>;
  importBackupJson: (jsonText: string) => Promise<void>;
  saveAdminInvite: (invite: AdminInvite) => Promise<void>;
  deleteAdminInvite: (inviteId: string) => Promise<void>;
  updateAdminUser: (admin: AdminUser) => Promise<void>;
  clearAttendanceAndSalaryEntries: (
    options?: ClearAttendanceSalaryOptions
  ) => Promise<ClearAttendanceSalaryResult>;
  clearSelectedPayrollEntries: (
    options: ClearSelectedPayrollOptions
  ) => Promise<ClearAttendanceSalaryResult>;
  clearAllWorkspaceData: () => Promise<void>;
  signOut: () => Promise<void>;
  getAdminEmailsList: () => string[];
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUserProfile, setCurrentUserProfile] = useState<AdminUser | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [navigationIntent, setNavigationIntent] = useState<NavigationIntent | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'light';
  });
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const navigateTo = useCallback((tab: AppTab, intent?: NavigationIntent) => {
    setNavigationIntent(intent ?? null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearNavigationIntent = useCallback(() => {
    setNavigationIntent(null);
  }, []);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [recoverableEntries, setRecoverableEntries] = useState<RecoverableEntry[]>([]);

  const [settings, setSettings] = useState<BusinessSettings>(() => getDefaultBusinessSettings());
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrection[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [payrolls, setPayrolls] = useState<PayrollRecord[]>([]);
  const [salaryPayments, setSalaryPayments] = useState<SalaryPayment[]>([]);
  const [advances, setAdvances] = useState<SalaryAdvance[]>([]);
  const [workTasks, setWorkTasks] = useState<DailyWorkTask[]>([]);
  const [overtimeEntries, setOvertimeEntries] = useState<OvertimeEntry[]>([]);
  const [expenses, setExpenses] = useState<ExpenseClaim[]>([]);
  const [safetyRecords, setSafetyRecords] = useState<SafetyRecord[]>([]);
  const [businessDocuments, setBusinessDocuments] = useState<BusinessDocument[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const syncInFlight = useRef(false);
  const lastSyncFinishedAtRef = useRef(0);

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'success') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const role: UserRole = currentUserProfile?.role ?? 'EMPLOYEE';

  const can = useCallback(
    (permission: PermissionKey): boolean => {
      if (!currentUserProfile || !currentUserProfile.active) return false;
      return ROLE_PERMISSIONS[currentUserProfile.role]?.includes(permission) ?? false;
    },
    [currentUserProfile]
  );

  const getAdminEmailsList = useCallback((): string[] => {
    const set = new Set<string>([BOOTSTRAPPED_SUPER_ADMIN_EMAIL]);
    if (currentUserProfile?.email && currentUserProfile.role !== 'EMPLOYEE') {
      set.add(currentUserProfile.email);
    }
    admins.forEach((a) => {
      if (a.active && a.role !== 'EMPLOYEE' && a.email) set.add(a.email);
    });
    adminInvites.forEach((inv) => {
      if (inv.active && inv.role !== 'EMPLOYEE' && inv.email) set.add(inv.email);
    });
    return Array.from(set).slice(0, 10);
  }, [admins, adminInvites, currentUserProfile]);

  const refreshFromLocal = useCallback(async () => {
    const [
      cfg,
      emps,
      atts,
      corrs,
      lvs,
      pays,
      salPays,
      advs,
      tasks,
      otEntries,
      exps,
      safRecs,
      bizDocs,
      anns,
      adms,
      invs,
      logs,
      qCount,
      confs,
    ] = await Promise.all([
      localDb.settings.get('business_config'),
      localDb.employees.orderBy('employeeCode').toArray(),
      localDb.attendance.toArray(),
      localDb.attendanceCorrections.toArray(),
      localDb.leaves.toArray(),
      localDb.payrolls.toArray(),
      localDb.salaryPayments.toArray(),
      localDb.advances.toArray(),
      localDb.workTasks.toArray(),
      localDb.overtimeEntries.toArray(),
      localDb.expenses.toArray(),
      localDb.safetyRecords.toArray(),
      localDb.businessDocuments.toArray(),
      localDb.announcements.toArray(),
      localDb.admins.toArray(),
      localDb.adminInvites.toArray(),
      localDb.auditLogs.toArray(),
      localDb.syncQueue.count(),
      localDb.syncConflicts.toArray(),
    ]);

    if (cfg) {
      setSettings({
        ...getDefaultBusinessSettings(),
        ...cfg,
        payrollCycleMode: cfg.payrollCycleMode || 'joining_date',
        endOfMonthPolicy: cfg.endOfMonthPolicy || 'clamp_to_month_end',
      });
    }
    setEmployees(emps);
    setAttendance(atts.sort((a, b) => b.date.localeCompare(a.date)));
    setCorrections(corrs.sort((a, b) => b.clientUpdatedAt - a.clientUpdatedAt));
    setLeaves(lvs.sort((a, b) => b.startDate.localeCompare(a.startDate)));
    setPayrolls(
      pays.sort(
        (a, b) =>
          (b.payrollEndDate || b.month).localeCompare(a.payrollEndDate || a.month) ||
          a.employeeId.localeCompare(b.employeeId)
      )
    );
    setSalaryPayments(
      salPays.sort(
        (a, b) =>
          (b.paymentDate || '').localeCompare(a.paymentDate || '') ||
          (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)
      )
    );
    setAdvances(advs.sort((a, b) => b.advanceDate.localeCompare(a.advanceDate)));
    setWorkTasks(tasks.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)));
    setOvertimeEntries(otEntries.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)));
    setExpenses(exps.sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || '') || (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)));
    setSafetyRecords(safRecs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)));
    setBusinessDocuments(bizDocs.sort((a, b) => (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)));
    setAnnouncements(anns.sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.publishedDate || '').localeCompare(a.publishedDate || '')));
    setAdmins(adms);
    setAdminInvites(invs);
    setAuditLogs(logs.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso)).slice(0, 200));
    setPendingSyncCount(qCount);
    setConflicts(confs.filter((c) => !c.resolved));
  }, []);

  const syncNow = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (syncInFlight.current || !navigator.onLine || !auth.currentUser) return;
      syncInFlight.current = true;
      setIsSyncing(true);
      try {
        const pushRes = await flushSyncQueue();
        const pullRes = await pullCloudToLocal(role);
        await refreshFromLocal();
        const finishedAt = Date.now();
        setLastSyncedAt(finishedAt);
        lastSyncFinishedAtRef.current = finishedAt;

        if (pushRes.failed > 0) {
          notify(
            `${pushRes.failed} change(s) could not sync to cloud. Check your connection and tap Sync to retry.`,
            'error'
          );
        } else if (pushRes.conflicts > 0) {
          notify(
            `${pushRes.conflicts} sync conflict(s) detected. Review in Administrators → Sync Conflicts.`,
            'info'
          );
        } else if (!silent) {
          const parts: string[] = [];
          if (pushRes.pushed > 0) parts.push(`${pushRes.pushed} uploaded`);
          if (pullRes.pulled > 0) parts.push(`${pullRes.pulled} updated`);
          if (pullRes.pruned > 0) parts.push(`${pullRes.pruned} removed`);
          if (parts.length > 0) {
            notify(`Cloud sync complete (${parts.join(', ')}).`, 'success');
          } else {
            notify('Already up to date with cloud.', 'success');
          }
        }
      } catch (err) {
        console.error('Sync failed:', err);
        if (!silent) {
          notify('Cloud sync failed. Please check your internet connection.', 'error');
        }
      } finally {
        syncInFlight.current = false;
        setIsSyncing(false);
      }
    },
    [notify, refreshFromLocal, role]
  );

  const clearAttendanceAndSalaryEntries = useCallback(
    async (options?: ClearAttendanceSalaryOptions): Promise<ClearAttendanceSalaryResult> => {
      const res = await clearAttendanceAndSalaryRecords(role === 'SUPER_ADMIN', options);
      await refreshFromLocal();
      const parts: string[] = [];
      if (options?.clearAttendance !== false) parts.push('attendance');
      if (options?.clearSalary !== false) parts.push('salary & payment entries');
      if (options?.clearLeaves !== false) parts.push('leaves');
      if (options?.clearAdvances) parts.push('advances');
      const scopeText = parts.join(', ') || 'selected records';
      if (res.cloudFailed > 0) {
        notify(
          `Cleared ${res.localCleared} local and ${res.cloudCleared} cloud entries (${scopeText}). ${res.cloudFailed} cloud delete(s) could not complete — check your internet connection and retry.`,
          'error'
        );
      } else {
        notify(
          `Cleared ${res.localCleared} local and ${res.cloudCleared} cloud entries (${scopeText}). Your employees and settings are safe!`,
          'success'
        );
      }
      return res;
    },
    [notify, refreshFromLocal, role]
  );

  const clearAllWorkspaceData = useCallback(async () => {
    await clearAllOperationalData(role === 'SUPER_ADMIN');
    await refreshFromLocal();
    notify('All employees, attendance, leaves, advances, and payroll records have been cleared.', 'info');
  }, [notify, refreshFromLocal, role]);

  // Resolve authenticated user role from Firestore / Invite / Bootstrapped Super Admin
  const resolveUserProfile = useCallback(
    async (user: User): Promise<AdminUser> => {
      const email = (user.email || '').toLowerCase();
      const isBootstrapped = email === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();
      const now = Date.now();

      // Check local first for instant offline boot
      let localAdmin: AdminUser | undefined;
      try {
        localAdmin = await withTimeout(localDb.admins.get(user.uid), 3000);
      } catch {
        localAdmin = undefined;
      }
      if (!navigator.onLine && localAdmin) {
        return localAdmin;
      }

      const adminRef = doc(db, 'admins', user.uid);
      let existingSnap = null;
      try {
        existingSnap = await withTimeout(getDoc(adminRef), 6000);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `admins/${user.uid}`, false);
        const fallbackProfile: AdminUser = {
          uid: user.uid,
          email: user.email || '',
          displayName: (user.displayName || 'Administrator').slice(0, 120),
          role: isBootstrapped ? 'SUPER_ADMIN' : localAdmin?.role || 'EMPLOYEE',
          active: true,
          employeeId: localAdmin?.employeeId || '',
          inviteId: localAdmin?.inviteId || '',
          adminEmails: [BOOTSTRAPPED_SUPER_ADMIN_EMAIL],
          clientUpdatedAt: now,
        };
        await localDb.admins.put(fallbackProfile);
        return fallbackProfile;
      }

      if (existingSnap && existingSnap.exists()) {
        const raw = existingSnap.data() as AdminUser & { createdAt?: unknown; updatedAt?: unknown };
        const cleanData: AdminUser = {
          uid: raw.uid || user.uid,
          email: raw.email || user.email || '',
          displayName: (raw.displayName || user.displayName || 'User').slice(0, 120),
          role: raw.role,
          active: raw.active,
          employeeId: raw.employeeId || '',
          inviteId: raw.inviteId || '',
          adminEmails: Array.isArray(raw.adminEmails) ? raw.adminEmails : [BOOTSTRAPPED_SUPER_ADMIN_EMAIL],
          clientUpdatedAt: Number(raw.clientUpdatedAt || now),
        };
        await localDb.admins.put(cleanData);
        return cleanData;
      }

      // Check if invited by Super Admin
      let assignedRole: UserRole = isBootstrapped ? 'SUPER_ADMIN' : 'EMPLOYEE';
      let linkedEmployeeId = '';
      let inviteId = '';

      if (!isBootstrapped && email) {
        try {
          const invQuery = query(collection(db, 'adminInvites'), where('email', '==', email));
          const invSnaps = await getDocs(invQuery);
          const activeInv = invSnaps.docs
            .map((d) => d.data() as AdminInvite)
            .find((inv) => inv.active);
          if (activeInv) {
            assignedRole = activeInv.role;
            linkedEmployeeId = activeInv.employeeId || '';
            inviteId = activeInv.id;
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'adminInvites', false);
        }
      }

      const profile: AdminUser = {
        uid: user.uid,
        email: user.email || '',
        displayName: (user.displayName || (user.email ? user.email.split('@')[0] : 'User')).slice(0, 120),
        role: assignedRole,
        active: true,
        employeeId: linkedEmployeeId,
        inviteId,
        adminEmails: Array.from(
          new Set([
            BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
            ...(assignedRole !== 'EMPLOYEE' && user.email ? [user.email] : []),
          ])
        ).slice(0, 10),
        clientUpdatedAt: now,
      };

      try {
        await setDoc(adminRef, {
          ...profile,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admins/${user.uid}`, false);
      }

      await localDb.admins.put(profile);
      return profile;
    },
    []
  );

  // Firebase Auth listener + Offline Session Restoration
  useEffect(() => {
    let settled = false;
    const markAuthReady = () => {
      settled = true;
      setAuthReady(true);
    };

    // Safety net: never leave the user stuck on the splash screen
    const fallbackTimer = window.setTimeout(() => {
      if (!settled) {
        setAuthReady(true);
      }
    }, 4500);

    void (async () => {
      try {
        // Remove any previously auto-seeded demo records locally before initial render
        if (safeStorageGet(DEMO_PURGED_KEY) !== '1') {
          await purgeSeededDemoRecords(false);
        }
        await refreshFromLocal();
      } catch (err) {
        console.warn('Initial local cache boot warning:', err);
      }
    })();

    const unsub = onAuthStateChanged(auth, async (user) => {
      try {
        setFirebaseUser(user);
        if (user) {
          const profile = await resolveUserProfile(user);
          setCurrentUserProfile(profile);
          safeStorageSet(
            SESSION_CACHE_KEY,
            JSON.stringify({
              uid: profile.uid,
              email: profile.email,
              displayName: profile.displayName,
              role: profile.role,
              employeeId: profile.employeeId,
            } satisfies CachedSession)
          );
          markAuthReady();

          // One-time cleanup of previously auto-seeded demo employees (both local & cloud)
          if (safeStorageGet(DEMO_PURGED_KEY) !== '1') {
            const purgeRes = await purgeSeededDemoRecords(profile.role === 'SUPER_ADMIN');
            if (purgeRes.cloudChecked || profile.role !== 'SUPER_ADMIN') {
              safeStorageSet(DEMO_PURGED_KEY, '1');
            }
          }

          // Push pending local offline changes first, then pull & reconcile cloud state (including deletions)
          if (navigator.onLine) {
            syncInFlight.current = true;
            setIsSyncing(true);
            try {
              await flushSyncQueue();
              await pullCloudToLocal(profile.role);
              const bootSyncedAt = Date.now();
              setLastSyncedAt(bootSyncedAt);
              lastSyncFinishedAtRef.current = bootSyncedAt;
            } finally {
              syncInFlight.current = false;
              setIsSyncing(false);
            }
          }

        const existingSettings = await localDb.settings.get('business_config');
        if (!existingSettings && profile.role === 'SUPER_ADMIN') {
          const defaultCfg = getDefaultBusinessSettings([
            BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
            ...(profile.email ? [profile.email] : []),
          ]);
          await saveLocalAndQueue(
            'settings',
            defaultCfg.id,
            defaultCfg as unknown as Record<string, unknown>,
            0
          );
        }

        // One-time migration: recalculate existing draft payroll statements strictly from attendance
        if (
          safeStorageGet(PRORATA_DRAFT_RECALC_KEY) !== '1' &&
          (profile.role === 'SUPER_ADMIN' || profile.role === 'ACCOUNTS_ADMIN')
        ) {
          const [drafts, emps, atts, lvs, advs, cfgDoc] = await Promise.all([
            localDb.payrolls.where('status').equals('draft').toArray(),
            localDb.employees.toArray(),
            localDb.attendance.toArray(),
            localDb.leaves.toArray(),
            localDb.advances.toArray(),
            localDb.settings.get('business_config'),
          ]);
          const activeCfg = cfgDoc || getDefaultBusinessSettings();
          const empMap = new Map(emps.map((e) => [e.id, e]));
          const adminList = Array.from(
            new Set([BOOTSTRAPPED_SUPER_ADMIN_EMAIL, ...(profile.email ? [profile.email] : [])])
          ).slice(0, 10);

          const allExistingPayrolls = await localDb.payrolls.toArray();
          const workingPayrolls = [...allExistingPayrolls];
          const sortedDrafts = [...drafts].sort((a, b) =>
            (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
          );

          for (const draft of sortedDrafts) {
            const emp = empMap.get(draft.employeeId);
            if (!emp) continue;
            const { record: fresh } = recalculatePayrollStatement({
              existingRecord: draft,
              employee: emp,
              attendanceRecords: atts,
              approvedLeaves: lvs,
              activeAdvances: advs,
              existingPayrolls: workingPayrolls,
              settings: activeCfg,
              preserveAdvanceOverride: false,
              adminEmails: draft.adminEmails?.length ? draft.adminEmails : adminList,
            });
            const idx = workingPayrolls.findIndex((p) => p.id === fresh.id);
            if (idx >= 0) workingPayrolls[idx] = fresh;
            if (
              fresh.netSalary !== draft.netSalary ||
              fresh.monthlyBasicSalary !== draft.monthlyBasicSalary ||
              fresh.payableWorkingDays !== draft.payableWorkingDays ||
              fresh.unpaidLeaveDeduction !== draft.unpaidLeaveDeduction ||
              fresh.advanceRecovery !== draft.advanceRecovery
            ) {
              await saveLocalAndQueue(
                'payrolls',
                fresh.id,
                fresh as unknown as Record<string, unknown>,
                draft.clientUpdatedAt || 0
              );
            }
          }
          safeStorageSet(PRORATA_DRAFT_RECALC_KEY, '1');
        }

        // One-time healing migration: remove double/triple-counted unsettled advance deductions
        // across multiple unpaid payroll cycles (e.g. Oct + Nov + Dec) without touching paid records.
        if (
          safeStorageGet(ADVANCE_DEDUP_RECALC_KEY) !== '1' &&
          (profile.role === 'SUPER_ADMIN' || profile.role === 'ACCOUNTS_ADMIN')
        ) {
          const [allPayrolls, allPayments, allAdvances] = await Promise.all([
            localDb.payrolls.toArray(),
            localDb.salaryPayments.toArray(),
            localDb.advances.toArray(),
          ]);
          const fixedPayrolls = reconcileDuplicateAdvanceDeductions({
            payrolls: allPayrolls,
            salaryPayments: allPayments,
            advances: allAdvances,
          });
          for (const fixed of fixedPayrolls) {
            const prev = allPayrolls.find((p) => p.id === fixed.id);
            await saveLocalAndQueue(
              'payrolls',
              fixed.id,
              fixed as unknown as Record<string, unknown>,
              prev?.clientUpdatedAt || 0
            );
          }
          safeStorageSet(ADVANCE_DEDUP_RECALC_KEY, '1');
        }

        // One-time healing migration: restore any advances left falsely Settled after an
        // earlier paid payroll was deleted/reversed, and refresh affected draft statements.
        if (
          safeStorageGet(ADVANCE_LEDGER_HEAL_KEY) !== '1' &&
          (profile.role === 'SUPER_ADMIN' || profile.role === 'ACCOUNTS_ADMIN')
        ) {
          const [allAdvances, allPayrolls, allEmps, allAtt, allLeaves, cfg, allAdmins] =
            await Promise.all([
              localDb.advances.toArray(),
              localDb.payrolls.toArray(),
              localDb.employees.toArray(),
              localDb.attendance.toArray(),
              localDb.leaves.toArray(),
              localDb.settings.get('business_config'),
              localDb.admins.toArray(),
            ]);
          const healedAdvances = reconcileAdvancesAgainstPaidPayrolls({
            advances: allAdvances,
            payrolls: allPayrolls,
          });
          if (healedAdvances.length > 0) {
            const adminList = Array.from(
              new Set([
                BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
                ...allAdmins.filter((a) => a.active).map((a) => a.email.toLowerCase()),
                profile.email.toLowerCase(),
              ])
            );
            const advMap = new Map(allAdvances.map((a) => [a.id, a]));
            const affectedEmpIds = new Set<string>();
            for (const nextAdv of healedAdvances) {
              const prevAdv = advMap.get(nextAdv.id);
              const stamped: SalaryAdvance = {
                ...nextAdv,
                adminEmails: prevAdv?.adminEmails?.length ? prevAdv.adminEmails : adminList,
              };
              await saveLocalAndQueue(
                'advances',
                stamped.id,
                stamped as unknown as Record<string, unknown>,
                prevAdv?.clientUpdatedAt || 0
              );
              advMap.set(stamped.id, stamped);
              affectedEmpIds.add(stamped.employeeId);
            }

            const updatedAllAdvances = Array.from(advMap.values());
            const activeCfg = cfg || getDefaultBusinessSettings(adminList);
            const empMap = new Map(allEmps.map((e) => [e.id, e]));
            const workingPayrolls = [...allPayrolls];
            const editableDrafts = allPayrolls
              .filter(
                (p) =>
                  affectedEmpIds.has(p.employeeId) &&
                  (p.status === 'draft' || p.status === 'under_review')
              )
              .sort((a, b) =>
                (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
              );

            for (const draft of editableDrafts) {
              const emp = empMap.get(draft.employeeId);
              if (!emp) continue;
              const { record: fresh } = recalculatePayrollStatement({
                existingRecord: draft,
                employee: emp,
                attendanceRecords: allAtt,
                approvedLeaves: allLeaves,
                activeAdvances: updatedAllAdvances,
                existingPayrolls: workingPayrolls,
                settings: activeCfg,
                preserveAdvanceOverride: false,
                adminEmails: draft.adminEmails?.length ? draft.adminEmails : adminList,
              });
              const idx = workingPayrolls.findIndex((p) => p.id === fresh.id);
              if (idx >= 0) workingPayrolls[idx] = fresh;
              if (
                fresh.advanceRecovery !== draft.advanceRecovery ||
                fresh.netSalary !== draft.netSalary
              ) {
                await saveLocalAndQueue(
                  'payrolls',
                  fresh.id,
                  fresh as unknown as Record<string, unknown>,
                  draft.clientUpdatedAt || 0
                );
              }
            }
          }
          safeStorageSet(ADVANCE_LEDGER_HEAL_KEY, '1');
        }

        // Idempotent healing pass:
        // 1) Upgrade any `partially_paid` payroll already settled in full once prior extra-paid credit is applied.
        // 2) Mark any strictly earlier non-paid payrolls (e.g. Santosh's Oct -₹999) as CARRIED_FWD_SETTLED
        //    when a later cycle is already `paid` and the employee's cumulative balance through that paid cycle <= 0.
        if (profile.role === 'SUPER_ADMIN' || profile.role === 'ACCOUNTS_ADMIN') {
          const [allPayrolls, allPayments, allEmps, allAtt, allLeaves, cfg, allAdmins] =
            await Promise.all([
              localDb.payrolls.toArray(),
              localDb.salaryPayments.toArray(),
              localDb.employees.toArray(),
              localDb.attendance.toArray(),
              localDb.leaves.toArray(),
              localDb.settings.get('business_config'),
              localDb.admins.toArray(),
            ]);
          if (allPayrolls.length > 0) {
            const adminList = Array.from(
              new Set([
                BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
                ...allAdmins.filter((a) => a.active).map((a) => a.email.toLowerCase()),
                profile.email.toLowerCase(),
              ])
            );
            const activeCfg = cfg || getDefaultBusinessSettings(adminList);
            const empMap = new Map(allEmps.map((e) => [e.id, e]));
            const nowMs = Date.now();
            const workingPayrolls = [...allPayrolls];
            const workingPayments = [...allPayments];

            // Pass 1: Heal partially_paid statements already covered by payment + prior credit
            const partialCandidates = workingPayrolls
              .filter((p) => p.status === 'partially_paid')
              .sort((a, b) =>
                (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
              );
            for (const p of partialCandidates) {
              const emp = empMap.get(p.employeeId);
              if (!emp || !p.payrollStartDate) continue;
              const prevBal = computeEmployeePreviousBalance({
                employee: emp,
                targetCycleStartDate: p.payrollStartDate,
                payrolls: workingPayrolls,
                salaryPayments: workingPayments,
                attendanceRecords: allAtt,
                approvedLeaves: allLeaves,
                settings: activeCfg,
              }).totalBalance;
              const pSum = getPayrollPaymentSummary(p, workingPayments, prevBal);
              if (pSum.isFullyPaid && p.status !== 'paid') {
                const healedPayroll: PayrollRecord = {
                  ...p,
                  status: 'paid',
                  paymentDate: pSum.lastPaymentDate || p.paymentDate,
                  paymentMethod: pSum.lastPaymentMethod || p.paymentMethod,
                  transactionRef: pSum.lastTransactionRef || p.transactionRef,
                  adminEmails: p.adminEmails?.length ? p.adminEmails : adminList,
                  clientUpdatedAt: nowMs,
                };
                await saveLocalAndQueue(
                  'payrolls',
                  healedPayroll.id,
                  healedPayroll as unknown as Record<string, unknown>,
                  p.clientUpdatedAt || 0
                );
                const pIdx = workingPayrolls.findIndex((x) => x.id === healedPayroll.id);
                if (pIdx >= 0) workingPayrolls[pIdx] = healedPayroll;

                const lastActive = pSum.activePayments[pSum.activePayments.length - 1];
                if (
                  lastActive &&
                  (lastActive.status === 'partial' || lastActive.remainingBalanceAfter > 0.005)
                ) {
                  const healedPayment = {
                    ...lastActive,
                    status: 'completed' as const,
                    remainingBalanceAfter: 0,
                    adminEmails: lastActive.adminEmails?.length ? lastActive.adminEmails : adminList,
                    clientUpdatedAt: nowMs,
                  };
                  await saveLocalAndQueue(
                    'salaryPayments',
                    healedPayment.id,
                    healedPayment as unknown as Record<string, unknown>,
                    lastActive.clientUpdatedAt || 0
                  );
                  const pmIdx = workingPayments.findIndex((x) => x.id === healedPayment.id);
                  if (pmIdx >= 0) workingPayments[pmIdx] = healedPayment;
                }
              }
            }

            // Pass 2: Mark earlier non-paid cycles absorbed by a later paid cycle as CARRIED_FWD_SETTLED
            const payrollsByEmp = new Map<string, PayrollRecord[]>();
            for (const p of workingPayrolls) {
              const list = payrollsByEmp.get(p.employeeId) || [];
              list.push(p);
              payrollsByEmp.set(p.employeeId, list);
            }
            for (const empList of payrollsByEmp.values()) {
              const sorted = [...empList].sort((a, b) =>
                (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
              );
              let runningPrior = 0;
              let settledThroughIdx = -1;
              let settledByPayroll: PayrollRecord | null = null;
              for (let i = 0; i < sorted.length; i++) {
                const p = sorted[i];
                const pSum = getPayrollPaymentSummary(p, workingPayments, runningPrior);
                runningPrior = Math.round((runningPrior + (p.netSalary - pSum.totalPaid)) * 100) / 100;
                if (pSum.effectiveStatus === 'paid' && runningPrior <= 0.005) {
                  settledThroughIdx = i;
                  settledByPayroll = p;
                }
              }
              if (settledThroughIdx > 0 && settledByPayroll) {
                for (let i = 0; i < settledThroughIdx; i++) {
                  const prior = sorted[i];
                  if (prior.status !== 'paid') {
                    const healedPrior: PayrollRecord = {
                      ...prior,
                      status: 'paid',
                      paymentDate: settledByPayroll.paymentDate || prior.paymentDate,
                      paymentMethod: settledByPayroll.paymentMethod || prior.paymentMethod,
                      transactionRef: 'CARRIED_FWD_SETTLED',
                      adminEmails: prior.adminEmails?.length ? prior.adminEmails : adminList,
                      clientUpdatedAt: nowMs,
                    };
                    await saveLocalAndQueue(
                      'payrolls',
                      healedPrior.id,
                      healedPrior as unknown as Record<string, unknown>,
                      prior.clientUpdatedAt || 0
                    );
                  }
                }
              }
            }
          }
        }

        await refreshFromLocal();
        if (navigator.onLine) {
          const pendingAfterBoot = await localDb.syncQueue.count();
          if (pendingAfterBoot > 0) {
            void flushSyncQueue().then(() => refreshFromLocal());
          }
        }
      } else {
        // If offline and previously signed in, allow seamless offline workspace access
        if (!navigator.onLine) {
          const cached = safeStorageGet(SESSION_CACHE_KEY);
          if (cached) {
            try {
              const parsed = JSON.parse(cached) as CachedSession;
              setCurrentUserProfile({
                uid: parsed.uid,
                email: parsed.email,
                displayName: parsed.displayName,
                role: parsed.role,
                active: true,
                employeeId: parsed.employeeId,
                inviteId: '',
                adminEmails: [BOOTSTRAPPED_SUPER_ADMIN_EMAIL],
                clientUpdatedAt: Date.now(),
              });
              await refreshFromLocal();
              markAuthReady();
              return;
            } catch {
              // ignore corrupted cache
            }
          }
        }
        setCurrentUserProfile(null);
        markAuthReady();
      }
      } catch (err) {
        console.error('Auth/boot initialization error:', err);
        markAuthReady();
      }
    });

    return () => {
      window.clearTimeout(fallbackTimer);
      unsub();
    };
  }, [refreshFromLocal, resolveUserProfile]);

  // Automatic cloud synchronization on reconnect, app foreground/focus, and gentle visible interval
  useEffect(() => {
    if (!isOnline || !authReady || !firebaseUser) return;

    const triggerBackgroundSync = (minIntervalMs: number) => {
      if (Date.now() - lastSyncFinishedAtRef.current < minIntervalMs) return;
      void syncNow({ silent: true });
    };

    // Sync shortly after coming online (avoids duplicating the boot sync that just ran)
    triggerBackgroundSync(5000);

    const onVisibleOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerBackgroundSync(8000);
      }
    };

    document.addEventListener('visibilitychange', onVisibleOrFocus);
    window.addEventListener('focus', onVisibleOrFocus);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        triggerBackgroundSync(55000);
      }
    }, 60000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibleOrFocus);
      window.removeEventListener('focus', onVisibleOrFocus);
      window.clearInterval(intervalId);
    };
  }, [isOnline, authReady, firebaseUser, syncNow]);

  const logAction = useCallback(
    async (action: string, entityType: string, entityId: string, summary: string) => {
      if (!currentUserProfile) return;
      await recordAuditLog({
        action,
        entityType,
        entityId,
        summary,
        actorUid: currentUserProfile.uid,
        actorEmail: currentUserProfile.email,
        actorName: currentUserProfile.displayName,
        adminEmails: getAdminEmailsList(),
      });
    },
    [currentUserProfile, getAdminEmailsList]
  );

  const refreshDraftPayrollsForEmployees = useCallback(
    async (
      employeeIds?: string[],
      affectedDates?: string[],
      excludePayrollIds?: string[]
    ) => {
      if (role !== 'SUPER_ADMIN' && role !== 'ACCOUNTS_ADMIN') return 0;

      const [allPayrolls, allEmployees, allAttendance, allLeaves, allAdvances, cfg] =
        await Promise.all([
          localDb.payrolls.toArray(),
          localDb.employees.toArray(),
          localDb.attendance.toArray(),
          localDb.leaves.toArray(),
          localDb.advances.toArray(),
          localDb.settings.get('business_config'),
        ]);

      const allDrafts = allPayrolls
        .filter((p) => p.status === 'draft' || p.status === 'under_review')
        .sort((a, b) =>
          (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
        );

      if (allDrafts.length === 0) return 0;

      const activeSettings = cfg || getDefaultBusinessSettings();
      const empMap = new Map(allEmployees.map((e) => [e.id, e]));
      const empIdSet = employeeIds && employeeIds.length > 0 ? new Set(employeeIds) : null;
      const excludeIdSet =
        excludePayrollIds && excludePayrollIds.length > 0 ? new Set(excludePayrollIds) : null;
      const adminList = getAdminEmailsList();
      const workingPayrolls = [...allPayrolls];
      let updatedCount = 0;

      for (const draft of allDrafts) {
        if (excludeIdSet && excludeIdSet.has(draft.id)) continue;
        if (empIdSet && !empIdSet.has(draft.employeeId)) continue;
        if (
          affectedDates &&
          affectedDates.length > 0 &&
          draft.payrollStartDate &&
          draft.payrollEndDate
        ) {
          const overlapsDate = affectedDates.some(
            (d) => d >= draft.payrollStartDate && d <= draft.payrollEndDate
          );
          if (!overlapsDate) continue;
        }
        const emp = empMap.get(draft.employeeId);
        if (!emp) continue;

        const { record: fresh } = recalculatePayrollStatement({
          existingRecord: draft,
          employee: emp,
          attendanceRecords: allAttendance,
          approvedLeaves: allLeaves,
          activeAdvances: allAdvances,
          existingPayrolls: workingPayrolls,
          settings: activeSettings,
          preserveAdvanceOverride: false,
          adminEmails: adminList,
        });

        const workIdx = workingPayrolls.findIndex((p) => p.id === fresh.id);
        if (workIdx >= 0) workingPayrolls[workIdx] = fresh;

        const changed =
          fresh.monthlyBasicSalary !== draft.monthlyBasicSalary ||
          fresh.payableWorkingDays !== draft.payableWorkingDays ||
          fresh.presentDays !== draft.presentDays ||
          fresh.absentDays !== draft.absentDays ||
          fresh.halfDays !== draft.halfDays ||
          fresh.paidLeaveDays !== draft.paidLeaveDays ||
          (fresh.medicalLeaveDays || 0) !== (draft.medicalLeaveDays || 0) ||
          fresh.unpaidLeaveDays !== draft.unpaidLeaveDays ||
          fresh.weeklyOffDays !== draft.weeklyOffDays ||
          fresh.holidayDays !== draft.holidayDays ||
          fresh.overtimeHours !== draft.overtimeHours ||
          fresh.overtimePay !== draft.overtimePay ||
          fresh.grossEarnings !== draft.grossEarnings ||
          fresh.unpaidLeaveDeduction !== draft.unpaidLeaveDeduction ||
          (fresh.pfEmployeeDeduction || 0) !== (draft.pfEmployeeDeduction || 0) ||
          (fresh.pfEmployerContribution || 0) !== (draft.pfEmployerContribution || 0) ||
          (fresh.esiEmployeeDeduction || 0) !== (draft.esiEmployeeDeduction || 0) ||
          (fresh.esiEmployerContribution || 0) !== (draft.esiEmployerContribution || 0) ||
          fresh.advanceRecovery !== draft.advanceRecovery ||
          fresh.totalDeductions !== draft.totalDeductions ||
          fresh.netSalary !== draft.netSalary;

        if (changed) {
          await saveLocalAndQueue(
            'payrolls',
            fresh.id,
            fresh as unknown as Record<string, unknown>,
            draft.clientUpdatedAt || 0
          );
          updatedCount++;
        }
      }

      return updatedCount;
    },
    [getAdminEmailsList, role]
  );

  // Reconciles SalaryAdvance settled/active balances against remaining PAID payrolls whenever
  // a payroll is deleted, cleared, or reversed so orphaned "Settled" advances are restored automatically.
  const reconcileAdvancesForEmployees = useCallback(
    async (employeeIds?: string[]): Promise<number> => {
      if (role === 'EMPLOYEE') return 0;
      const [allAdvances, allPayrolls] = await Promise.all([
        localDb.advances.toArray(),
        localDb.payrolls.toArray(),
      ]);
      const changedAdvances = reconcileAdvancesAgainstPaidPayrolls({
        employeeIds,
        advances: allAdvances,
        payrolls: allPayrolls,
      });
      if (changedAdvances.length === 0) return 0;

      const adminList = getAdminEmailsList();
      const prevMap = new Map(allAdvances.map((a) => [a.id, a]));
      for (const updatedAdv of changedAdvances) {
        const prevAdv = prevMap.get(updatedAdv.id);
        await saveLocalAndQueue(
          'advances',
          updatedAdv.id,
          {
            ...updatedAdv,
            adminEmails: prevAdv?.adminEmails?.length ? prevAdv.adminEmails : adminList,
          } as unknown as Record<string, unknown>,
          prevAdv?.clientUpdatedAt || 0
        );
      }
      return changedAdvances.length;
    },
    [getAdminEmailsList, role]
  );

  const saveSettings = useCallback(
    async (updated: BusinessSettings) => {
      const prev = await localDb.settings.get('business_config');
      const next: BusinessSettings = {
        ...updated,
        id: 'business_config',
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('settings', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction('UPDATE_SETTINGS', 'settings', next.id, `Updated business settings for ${next.businessName}`);
      await refreshDraftPayrollsForEmployees();
      await refreshFromLocal();
      notify(isOnline ? 'Settings saved and queued for cloud sync.' : 'Settings saved offline to IndexedDB.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const saveEmployee = useCallback(
    async (emp: Employee, isNew = false) => {
      const prev = await localDb.employees.get(emp.id);
      const next: Employee = sanitizeEmployeeRecord(
        {
          ...(emp as unknown as Record<string, unknown>),
          adminEmails: getAdminEmailsList(),
          clientUpdatedAt: Date.now(),
        },
        emp.id,
        getAdminEmailsList()
      );
      await saveLocalAndQueue('employees', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_EMPLOYEE' : 'UPDATE_EMPLOYEE',
        'employees',
        next.id,
        `${isNew ? 'Registered' : 'Updated'} employee ${next.fullName} (${next.employeeCode})`
      );
      if (!isNew) {
        await refreshDraftPayrollsForEmployees([next.id]);
      }
      await refreshFromLocal();
      notify(`${next.fullName} (${next.employeeCode}) saved.`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const deleteEmployee = useCallback(
    async (empId: string) => {
      const existing = await localDb.employees.get(empId);
      await deleteLocalAndQueue('employees', empId);
      await logAction(
        'DELETE_EMPLOYEE',
        'employees',
        empId,
        `Deleted employee ${existing?.fullName || empId}`
      );
      await refreshFromLocal();
      notify(`Employee ${existing?.employeeCode || empId} deleted.`, 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [isOnline, logAction, notify, refreshFromLocal]
  );

  const saveAttendance = useCallback(
    async (rec: AttendanceRecord) => {
      const prev = await localDb.attendance.get(rec.id);
      const next: AttendanceRecord = {
        ...rec,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('attendance', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        'MARK_ATTENDANCE',
        'attendance',
        next.id,
        `Marked ${next.employeeName} as ${next.status.toUpperCase()} (${next.method}) on ${next.date}`
      );
      await refreshDraftPayrollsForEmployees([next.employeeId], [next.date]);
      await refreshFromLocal();
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const saveBulkAttendance = useCallback(
    async (records: AttendanceRecord[], summary: string) => {
      const adminList = getAdminEmailsList();
      const now = Date.now();
      for (const rec of records) {
        const prev = await localDb.attendance.get(rec.id);
        const next: AttendanceRecord = {
          ...rec,
          adminEmails: adminList,
          clientUpdatedAt: now,
        };
        await saveLocalAndQueue('attendance', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      }
      await logAction('BULK_ATTENDANCE', 'attendance', `bulk_${now}`, summary);
      const affectedEmpIds = Array.from(new Set(records.map((r) => r.employeeId)));
      const affectedDates = Array.from(new Set(records.map((r) => r.date)));
      await refreshDraftPayrollsForEmployees(affectedEmpIds, affectedDates);
      await refreshFromLocal();
      notify(`${records.length} attendance records saved.`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const saveCorrection = useCallback(
    async (corr: AttendanceCorrection, isNew = false) => {
      const prev = await localDb.attendanceCorrections.get(corr.id);
      const next: AttendanceCorrection = {
        ...corr,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('attendanceCorrections', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'REQUEST_CORRECTION' : 'REVIEW_CORRECTION',
        'attendanceCorrections',
        next.id,
        `${isNew ? 'Requested' : `Marked ${next.status}`} attendance correction for ${next.employeeName} (${next.date})`
      );
      await refreshFromLocal();
      notify(isNew ? 'Correction request submitted.' : `Correction ${next.status}.`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const saveLeave = useCallback(
    async (leave: LeaveRequest, isNew = false) => {
      const prev = await localDb.leaves.get(leave.id);
      const next: LeaveRequest = {
        ...leave,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('leaves', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'APPLY_LEAVE' : 'REVIEW_LEAVE',
        'leaves',
        next.id,
        `${isNew ? 'Applied' : `Marked ${next.status}`} ${next.leaveType} leave (${next.days}d) for ${next.employeeName}`
      );
      await refreshDraftPayrollsForEmployees([next.employeeId]);
      await refreshFromLocal();
      notify(isNew ? 'Leave request submitted.' : `Leave ${next.status}.`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const savePayroll = useCallback(
    async (payroll: PayrollRecord, isNew = false) => {
      const prev = await localDb.payrolls.get(payroll.id);
      const next: PayrollRecord = {
        ...payroll,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('payrolls', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_PAYROLL' : 'UPDATE_PAYROLL',
        'payrolls',
        next.id,
        `${next.employeeName} (${next.month}) payroll ${next.status.toUpperCase()} — Net INR ${next.netSalary}`
      );
      await refreshDraftPayrollsForEmployees([next.employeeId], undefined, [next.id]);
      await refreshFromLocal();
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const saveBulkPayrolls = useCallback(
    async (records: PayrollRecord[], label: string) => {
      const adminList = getAdminEmailsList();
      const now = Date.now();
      for (const rec of records) {
        const prev = await localDb.payrolls.get(rec.id);
        const next: PayrollRecord = {
          ...rec,
          adminEmails: adminList,
          clientUpdatedAt: now,
        };
        await saveLocalAndQueue('payrolls', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      }
      await logAction('GENERATE_PAYROLL', 'payrolls', `batch_${now}`, `Generated ${records.length} payroll statement(s) (${label})`);
      const affectedEmpIds = Array.from(new Set(records.map((r) => r.employeeId)));
      const savedIds = records.map((r) => r.id);
      if (affectedEmpIds.length > 0) {
        await refreshDraftPayrollsForEmployees(affectedEmpIds, undefined, savedIds);
      }
      await refreshFromLocal();
      notify(`Generated ${records.length} payroll statement(s).`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const deletePayroll = useCallback(
    async (payrollId: string) => {
      const existing = await localDb.payrolls.get(payrollId);
      await deleteLocalAndQueue('payrolls', payrollId);
      await logAction(
        'DELETE_PAYROLL',
        'payrolls',
        payrollId,
        `Deleted payroll statement for ${existing?.employeeName || payrollId} (${existing?.payrollStartDate || existing?.month || ''})`
      );
      if (existing?.employeeId) {
        await reconcileAdvancesForEmployees([existing.employeeId]);
        await refreshDraftPayrollsForEmployees([existing.employeeId]);
      }
      await refreshFromLocal();
      notify('Payroll statement deleted.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [isOnline, logAction, notify, reconcileAdvancesForEmployees, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const clearSelectedPayrollEntries = useCallback(
    async (options: ClearSelectedPayrollOptions): Promise<ClearAttendanceSalaryResult> => {
      if (role !== 'SUPER_ADMIN') {
        notify('Only Super Admin can clear payroll statements or payment records.', 'error');
        return { localCleared: 0, cloudCleared: 0, cloudFailed: 0 };
      }
      const res = await clearSelectedPayrollRecords(true, options);
      if (res.affectedEmployeeIds.length > 0) {
        await reconcileAdvancesForEmployees(res.affectedEmployeeIds);
        await refreshDraftPayrollsForEmployees(res.affectedEmployeeIds);
      }
      const parts: string[] = [];
      if (options.payrollIds.length > 0) {
        parts.push(`${options.payrollIds.length} statement${options.payrollIds.length === 1 ? '' : 's'}`);
      }
      if (options.paymentIds.length > 0) {
        parts.push(`${options.paymentIds.length} payment${options.paymentIds.length === 1 ? '' : 's'}`);
      }
      if (options.advanceIds && options.advanceIds.length > 0) {
        parts.push(`${options.advanceIds.length} advance${options.advanceIds.length === 1 ? '' : 's'}`);
      }
      const summary = parts.join(', ') || 'selected entries';
      await logAction(
        'DELETE_PAYROLL',
        'payrolls',
        `selective_clear_${Date.now()}`,
        `Selectively cleared ${summary} (${res.localCleared} local, ${res.cloudCleared} cloud)`
      );
      await refreshFromLocal();
      if (res.cloudFailed > 0) {
        notify(
          `Cleared ${summary} locally (${res.cloudFailed} cloud delete(s) queued to retry when online).`,
          'info'
        );
      } else {
        notify(`Cleared ${summary}. Remaining records stay untouched.`, 'success');
      }
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
      return {
        localCleared: res.localCleared,
        cloudCleared: res.cloudCleared,
        cloudFailed: res.cloudFailed,
      };
    },
    [isOnline, logAction, notify, reconcileAdvancesForEmployees, refreshDraftPayrollsForEmployees, refreshFromLocal, role]
  );

  const recordSalaryPayment = useCallback(
    async (params: {
      payroll: PayrollRecord;
      amountPaid: number;
      paymentDate: string;
      paymentMethod: ActivePaymentMethod;
      transactionRef: string;
      remarks: string;
      idempotencyKey: string;
      previousMonthBalance?: number;
    }): Promise<RecordPaymentOutcome> => {
      if (!currentUserProfile || !can('manage_payroll')) {
        const denied: RecordPaymentOutcome = {
          ok: false,
          code: 'UNAUTHORIZED',
          message: 'Only authorized administrators (Super Admin / Accounts Admin) can record salary payments.',
        };
        notify(denied.message, 'error');
        return denied;
      }

      const [latestPayroll, allPayrolls, existingPayments, emp, allAdvances, allAttendance, allLeaves, cfg] =
        await Promise.all([
          localDb.payrolls.get(params.payroll.id),
          localDb.payrolls.toArray(),
          localDb.salaryPayments.toArray(),
          localDb.employees.get(params.payroll.employeeId),
          localDb.advances.toArray(),
          localDb.attendance.toArray(),
          localDb.leaves.toArray(),
          localDb.settings.get('business_config'),
        ]);

      const authoritativePayroll = latestPayroll || params.payroll;
      const adminList = getAdminEmailsList();
      const activeSettings = cfg || getDefaultBusinessSettings(adminList);

      // Compute authoritative previous-month carry-forward balance so prior extra-paid credits
      // (e.g. Oct -₹999) automatically settle Nov (₹11,100) cleanly to PAID when ₹10,101 is paid.
      const computedPrevBal =
        emp && authoritativePayroll.payrollStartDate
          ? computeEmployeePreviousBalance({
              employee: emp,
              targetCycleStartDate: authoritativePayroll.payrollStartDate,
              payrolls: allPayrolls,
              salaryPayments: existingPayments,
              attendanceRecords: allAttendance,
              approvedLeaves: allLeaves,
              settings: activeSettings,
            }).totalBalance
          : params.previousMonthBalance ?? 0;

      const outcome = validateAndBuildSalaryPayment({
        payroll: authoritativePayroll,
        employee: emp,
        existingPayments,
        previousMonthBalance: computedPrevBal,
        amountPaid: params.amountPaid,
        paymentDate: params.paymentDate,
        paymentMethod: params.paymentMethod,
        transactionRef: params.transactionRef,
        remarks: params.remarks,
        idempotencyKey: params.idempotencyKey,
        actor: {
          uid: currentUserProfile.uid,
          email: currentUserProfile.email,
          displayName: currentUserProfile.displayName,
          role: currentUserProfile.role,
        },
        adminEmails: adminList,
      });

      if (!outcome.ok) {
        notify(outcome.message, 'error');
        return outcome;
      }

      const { payment, updatedPayroll, shouldSettleAdvances } = outcome;
      const nextPayroll: PayrollRecord = {
        ...updatedPayroll,
        adminEmails: adminList,
      };

      // 1. Update payroll status & payment metadata first (keeping approved salary untouched!)
      await saveLocalAndQueue(
        'payrolls',
        nextPayroll.id,
        nextPayroll as unknown as Record<string, unknown>,
        authoritativePayroll.clientUpdatedAt || 0
      );

      // 2. Persist separate immutable SalaryPayment record (idempotent queue key salaryPayments:{id})
      await saveLocalAndQueue(
        'salaryPayments',
        payment.id,
        payment as unknown as Record<string, unknown>,
        0
      );

      // 3. Settle advance recovery once when first payout (partial or full) is recorded
      let workingAdvances = [...allAdvances];
      if (shouldSettleAdvances) {
        const advanceUpdates = buildAdvanceSettlementUpdates(nextPayroll, workingAdvances);
        for (const updatedAdv of advanceUpdates) {
          const prevAdv = workingAdvances.find((a) => a.id === updatedAdv.id);
          await saveLocalAndQueue(
            'advances',
            updatedAdv.id,
            { ...updatedAdv, adminEmails: adminList } as unknown as Record<string, unknown>,
            prevAdv?.clientUpdatedAt || 0
          );
          const idx = workingAdvances.findIndex((a) => a.id === updatedAdv.id);
          if (idx >= 0) workingAdvances[idx] = { ...updatedAdv, adminEmails: adminList };
        }
      }

      // 3b. When this payment fully settles the employee's cumulative balance up through this cycle,
      // automatically mark strictly earlier carried-forward cycles as Paid (CARRIED_FWD_SETTLED)
      // so old months never linger in Approved/Pending after their carried balance has been paid!
      const settledPriorIds: string[] = [];
      if (nextPayroll.status === 'paid' && nextPayroll.payrollStartDate) {
        const updatedPaymentsList = [...existingPayments, payment];
        const empCyclesUpToCurrent = allPayrolls
          .map((p) => (p.id === nextPayroll.id ? nextPayroll : p))
          .filter(
            (p) =>
              p.employeeId === nextPayroll.employeeId &&
              Boolean(p.payrollEndDate) &&
              p.payrollEndDate <= nextPayroll.payrollEndDate
          )
          .sort((a, b) =>
            (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
          );

        let runningBal = 0;
        for (const cyc of empCyclesUpToCurrent) {
          const cycSum = getPayrollPaymentSummary(cyc, updatedPaymentsList, runningBal);
          runningBal = Math.round((runningBal + (cyc.netSalary - cycSum.totalPaid)) * 100) / 100;
        }

        if (runningBal <= 0.005) {
          const nowMs = Date.now();
          for (const prior of empCyclesUpToCurrent) {
            if (prior.id === nextPayroll.id || prior.status === 'paid') continue;
            const settledPrior: PayrollRecord = {
              ...prior,
              status: 'paid',
              paymentDate: nextPayroll.paymentDate,
              paymentMethod: nextPayroll.paymentMethod,
              transactionRef: 'CARRIED_FWD_SETTLED',
              adminEmails: prior.adminEmails?.length ? prior.adminEmails : adminList,
              clientUpdatedAt: nowMs,
            };
            await saveLocalAndQueue(
              'payrolls',
              settledPrior.id,
              settledPrior as unknown as Record<string, unknown>,
              prior.clientUpdatedAt || 0
            );
            settledPriorIds.push(settledPrior.id);

            if (prior.advanceRecovery > 0 && prior.status !== 'partially_paid') {
              const priorAdvUpdates = buildAdvanceSettlementUpdates(settledPrior, workingAdvances);
              for (const updatedAdv of priorAdvUpdates) {
                const prevAdv = workingAdvances.find((a) => a.id === updatedAdv.id);
                await saveLocalAndQueue(
                  'advances',
                  updatedAdv.id,
                  { ...updatedAdv, adminEmails: adminList } as unknown as Record<string, unknown>,
                  prevAdv?.clientUpdatedAt || 0
                );
                const idx = workingAdvances.findIndex((a) => a.id === updatedAdv.id);
                if (idx >= 0) workingAdvances[idx] = { ...updatedAdv, adminEmails: adminList };
              }
            }
          }
        }
      }

      if (shouldSettleAdvances || settledPriorIds.length > 0) {
        await refreshDraftPayrollsForEmployees(
          [authoritativePayroll.employeeId],
          undefined,
          [authoritativePayroll.id, ...settledPriorIds]
        );
      }

      // 4. Write immutable audit log
      await logAction(
        'RECORD_SALARY_PAYMENT',
        'salaryPayments',
        payment.id,
        `Paid INR ${payment.amountPaid} to ${payment.employeeName} (${getPaymentMethodLabel(payment.paymentMethod)}${payment.transactionRef ? ` · ${payment.transactionRef}` : ''}) — Receipt ${payment.receiptNumber} [${nextPayroll.status.toUpperCase()}]`
      );

      await refreshFromLocal();
      notify(
        nextPayroll.status === 'paid'
          ? `Salary marked PAID for ${payment.employeeName} (Receipt ${payment.receiptNumber}).`
          : `Partial payment of ₹${payment.amountPaid.toLocaleString('en-IN')} recorded for ${payment.employeeName}. Remaining: ₹${payment.remainingBalanceAfter.toLocaleString('en-IN')}.`
      );
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
      return outcome;
    },
    [can, currentUserProfile, getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const reverseSalaryPayment = useCallback(
    async (params: {
      paymentId: string;
      reason: string;
    }): Promise<ReversePaymentOutcome> => {
      if (!currentUserProfile || !can('manage_payroll')) {
        const denied: ReversePaymentOutcome = {
          ok: false,
          code: 'UNAUTHORIZED',
          message: 'Only authorized administrators can reverse salary payments.',
        };
        notify(denied.message, 'error');
        return denied;
      }

      const targetPayment = await localDb.salaryPayments.get(params.paymentId);
      if (!targetPayment) {
        const err: ReversePaymentOutcome = {
          ok: false,
          code: 'ALREADY_REVERSED',
          message: 'Payment record not found.',
        };
        notify(err.message, 'error');
        return err;
      }

      const [parentPayroll, allPayrolls, allPayments, emp, allAttendance, allLeaves, cfg] =
        await Promise.all([
          localDb.payrolls.get(targetPayment.payrollId),
          localDb.payrolls.toArray(),
          localDb.salaryPayments.toArray(),
          localDb.employees.get(targetPayment.employeeId),
          localDb.attendance.toArray(),
          localDb.leaves.toArray(),
          localDb.settings.get('business_config'),
        ]);

      if (!parentPayroll) {
        const err: ReversePaymentOutcome = {
          ok: false,
          code: 'ALREADY_REVERSED',
          message: 'Linked payroll statement not found.',
        };
        notify(err.message, 'error');
        return err;
      }

      const reversalPrevBal =
        emp && parentPayroll.payrollStartDate
          ? computeEmployeePreviousBalance({
              employee: emp,
              targetCycleStartDate: parentPayroll.payrollStartDate,
              payrolls: allPayrolls,
              salaryPayments: allPayments,
              attendanceRecords: allAttendance,
              approvedLeaves: allLeaves,
              settings: cfg || getDefaultBusinessSettings(getAdminEmailsList()),
            }).totalBalance
          : 0;

      const outcome = buildPaymentReversal({
        payment: targetPayment,
        payroll: parentPayroll,
        existingPayments: allPayments,
        previousMonthBalance: reversalPrevBal,
        reason: params.reason,
        actor: {
          uid: currentUserProfile.uid,
          email: currentUserProfile.email,
          displayName: currentUserProfile.displayName,
          role: currentUserProfile.role,
        },
      });

      if (!outcome.ok) {
        notify(outcome.message, 'error');
        return outcome;
      }

      const adminList = getAdminEmailsList();
      await saveLocalAndQueue(
        'salaryPayments',
        outcome.reversedPayment.id,
        { ...outcome.reversedPayment, adminEmails: adminList } as unknown as Record<string, unknown>,
        targetPayment.clientUpdatedAt || 0
      );

      await saveLocalAndQueue(
        'payrolls',
        outcome.updatedPayroll.id,
        { ...outcome.updatedPayroll, adminEmails: adminList } as unknown as Record<string, unknown>,
        parentPayroll.clientUpdatedAt || 0
      );

      if (
        (parentPayroll.status === 'paid' || parentPayroll.status === 'partially_paid') &&
        outcome.updatedPayroll.status !== 'paid' &&
        outcome.updatedPayroll.status !== 'partially_paid'
      ) {
        // Restore any earlier cycles that were auto-marked CARRIED_FWD_SETTLED by this payout
        const nowRev = Date.now();
        for (const prior of allPayrolls) {
          if (
            prior.employeeId === parentPayroll.employeeId &&
            prior.id !== parentPayroll.id &&
            prior.transactionRef === 'CARRIED_FWD_SETTLED' &&
            Boolean(parentPayroll.payrollStartDate) &&
            (prior.payrollEndDate || '') < parentPayroll.payrollStartDate
          ) {
            await saveLocalAndQueue(
              'payrolls',
              prior.id,
              {
                ...prior,
                status: 'approved',
                paymentDate: '',
                paymentMethod: '',
                transactionRef: '',
                adminEmails: prior.adminEmails?.length ? prior.adminEmails : adminList,
                clientUpdatedAt: nowRev,
              } as unknown as Record<string, unknown>,
              prior.clientUpdatedAt || 0
            );
          }
        }
        await reconcileAdvancesForEmployees([parentPayroll.employeeId]);
        await refreshDraftPayrollsForEmployees([parentPayroll.employeeId]);
      }

      await logAction(
        'REVERSE_SALARY_PAYMENT',
        'salaryPayments',
        outcome.reversedPayment.id,
        `Reversed receipt ${outcome.reversedPayment.receiptNumber} (INR ${outcome.reversedPayment.amountPaid}) for ${outcome.reversedPayment.employeeName} — Reason: ${outcome.reversedPayment.reversalReason}`
      );

      await refreshFromLocal();
      notify(`Payment ${outcome.reversedPayment.receiptNumber} reversed. Original transaction preserved in audit trail.`, 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
      return outcome;
    },
    [can, currentUserProfile, getAdminEmailsList, isOnline, logAction, notify, reconcileAdvancesForEmployees, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const saveAdvance = useCallback(
    async (advance: SalaryAdvance, isNew = false) => {
      const prev = await localDb.advances.get(advance.id);
      const next: SalaryAdvance = sanitizeAdvanceRecord(
        {
          ...advance,
          adminEmails: getAdminEmailsList(),
          clientUpdatedAt: Date.now(),
        },
        advance.id,
        getAdminEmailsList()
      );
      await saveLocalAndQueue('advances', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_ADVANCE' : 'UPDATE_ADVANCE',
        'advances',
        next.id,
        `${isNew ? 'Issued' : 'Updated'} salary advance of INR ${next.amount} for ${next.employeeName}`
      );
      await refreshDraftPayrollsForEmployees([next.employeeId]);
      await refreshFromLocal();
      notify(isNew ? 'Salary advance recorded.' : 'Salary advance updated.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const deleteAdvance = useCallback(
    async (advanceId: string) => {
      if (!can('delete_records')) {
        notify('Only Super Admins can delete salary advance entries.', 'error');
        return;
      }
      const existing = await localDb.advances.get(advanceId);
      await deleteLocalAndQueue('advances', advanceId);
      await logAction(
        'DELETE_ADVANCE',
        'advances',
        advanceId,
        existing
          ? `Deleted salary advance of INR ${existing.amount} for ${existing.employeeName}`
          : `Deleted salary advance ${advanceId}`
      );
      if (existing?.employeeId) {
        await refreshDraftPayrollsForEmployees([existing.employeeId]);
      }
      await refreshFromLocal();
      notify(
        existing
          ? `Salary advance of ₹${existing.amount.toLocaleString('en-IN')} for ${existing.employeeName} deleted.`
          : 'Salary advance entry deleted.',
        'info'
      );
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [can, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  // Explicitly reopens advances dated within a salary period that were prematurely marked Settled
  // (e.g. from an earlier un-scoped settlement or deleted run), preserving any manual cash/UPI repayments,
  // and immediately recalculates the target payroll statement so those advances are adjusted cleanly.
  const reopenPeriodAdvances = useCallback(
    async (
      employeeId: string,
      cycleStart: string,
      cycleEnd: string,
      targetPayrollId?: string,
      options?: { includeManualSettlements?: boolean; advanceId?: string }
    ): Promise<{ reopenedCount: number; reopenedAmount: number; updatedPayroll?: PayrollRecord }> => {
      if (!can('manage_payroll') && !can('manage_advances')) {
        notify('Only authorized administrators can reopen salary advances.', 'error');
        return { reopenedCount: 0, reopenedAmount: 0 };
      }

      const [allAdvances, allPayrolls, allPayments, emp, allAttendance, allLeaves, storedSettings] =
        await Promise.all([
          localDb.advances.toArray(),
          localDb.payrolls.toArray(),
          localDb.salaryPayments.toArray(),
          localDb.employees.get(employeeId),
          localDb.attendance.toArray(),
          localDb.leaves.toArray(),
          localDb.settings.get('business_config'),
        ]);

      const adminList = getAdminEmailsList();
      const now = Date.now();
      const includeManual = Boolean(options?.includeManualSettlements);
      const periodAdvances = allAdvances.filter((a) => {
        if (a.employeeId !== employeeId || a.approvalStatus === 'rejected') return false;
        if (options?.advanceId) return a.id === options.advanceId;
        return (
          (a.advanceDate >= cycleStart && a.advanceDate <= cycleEnd) ||
          isAdvanceAssignedToPeriod(a, cycleStart, cycleEnd)
        );
      });

      let reopenedCount = 0;
      let reopenedAmount = 0;
      const updatedAdvanceMap = new Map(allAdvances.map((a) => [a.id, a]));

      for (const adv of periodAdvances) {
        const preservedEntries = includeManual
          ? []
          : (adv.repaymentHistory || []).filter((entry) => entry.mode !== 'payroll_deduction');
        const preservedSum =
          Math.round(
            preservedEntries.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0) * 100
          ) / 100;
        const targetRecovered = Math.min(adv.amount, preservedSum);
        const targetOutstanding = Math.max(0, Math.round((adv.amount - targetRecovered) * 100) / 100);
        const delta = Math.round((targetOutstanding - adv.outstandingBalance) * 100) / 100;

        if (delta > 0.005 || (targetOutstanding > 0 && adv.status !== 'active')) {
          const reopenedAdv: SalaryAdvance = {
            ...adv,
            recoveredAmount: targetRecovered,
            outstandingBalance: targetOutstanding,
            status: targetOutstanding > 0 ? 'active' : 'settled',
            repaymentHistory: preservedEntries,
            adminEmails: adv.adminEmails?.length ? adv.adminEmails : adminList,
            clientUpdatedAt: now,
          };
          await saveLocalAndQueue(
            'advances',
            reopenedAdv.id,
            reopenedAdv as unknown as Record<string, unknown>,
            adv.clientUpdatedAt || 0
          );
          updatedAdvanceMap.set(reopenedAdv.id, reopenedAdv);
          reopenedCount++;
          reopenedAmount = Math.round((reopenedAmount + Math.max(0, delta)) * 100) / 100;
        }
      }

      let updatedPayroll: PayrollRecord | undefined;
      if (targetPayrollId && emp) {
        const targetPayroll = allPayrolls.find((p) => p.id === targetPayrollId);
        if (targetPayroll) {
          const hasActivePayments = allPayments.some(
            (pm) => pm.payrollId === targetPayroll.id && pm.status !== 'reversed' && pm.amountPaid > 0
          );
          if (
            targetPayroll.status === 'draft' ||
            targetPayroll.status === 'under_review' ||
            ((targetPayroll.status === 'approved' || targetPayroll.status === 'payment_pending') &&
              !hasActivePayments)
          ) {
            const activeSettings = storedSettings || getDefaultBusinessSettings(adminList);
            const { record: fresh } = recalculatePayrollStatement({
              existingRecord: {
                ...targetPayroll,
                status:
                  targetPayroll.status === 'approved' || targetPayroll.status === 'payment_pending'
                    ? 'draft'
                    : targetPayroll.status,
              },
              employee: emp,
              attendanceRecords: allAttendance,
              approvedLeaves: allLeaves,
              activeAdvances: Array.from(updatedAdvanceMap.values()),
              existingPayrolls: allPayrolls,
              settings: activeSettings,
              preserveAdvanceOverride: false,
              adminEmails: targetPayroll.adminEmails?.length ? targetPayroll.adminEmails : adminList,
            });
            await saveLocalAndQueue(
              'payrolls',
              fresh.id,
              fresh as unknown as Record<string, unknown>,
              targetPayroll.clientUpdatedAt || 0
            );
            updatedPayroll = fresh;
          }
        }
      }

      if (reopenedCount > 0) {
        await logAction(
          'UPDATE_ADVANCE',
          'advances',
          `reopen_${employeeId}_${cycleStart}_${cycleEnd}`,
          `Reopened ${reopenedCount} salary advance(s) totalling INR ${reopenedAmount} for ${emp?.fullName || employeeId} (${cycleStart} to ${cycleEnd})`
        );
        await refreshDraftPayrollsForEmployees(
          [employeeId],
          undefined,
          updatedPayroll ? [updatedPayroll.id] : []
        );
      }

      await refreshFromLocal();
      if (reopenedCount > 0) {
        notify(
          `Reopened ${reopenedCount} period advance${reopenedCount === 1 ? '' : 's'} (₹${reopenedAmount.toLocaleString('en-IN')}) and updated payroll recovery.`,
          'success'
        );
      } else {
        notify('No settled advances in this period needed reopening.', 'info');
      }
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
      return { reopenedCount, reopenedAmount, updatedPayroll };
    },
    [can, getAdminEmailsList, isOnline, logAction, notify, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const saveWorkTask = useCallback(
    async (task: DailyWorkTask, isNew = false) => {
      const prev = await localDb.workTasks.get(task.id);
      const next: DailyWorkTask = {
        ...task,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('workTasks', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_WORK_TASK' : 'UPDATE_WORK_TASK',
        'workTasks',
        next.id,
        `${isNew ? 'Assigned' : 'Updated'} task ${next.taskCode} (${next.title}) — ${next.status.toUpperCase()}`
      );
      await refreshFromLocal();
      notify(isNew ? 'Daily work task assigned.' : 'Work task updated.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const deleteWorkTask = useCallback(
    async (taskId: string) => {
      if (!can('delete_records')) {
        notify('Only Super Admins can delete work tasks.', 'error');
        return;
      }
      await deleteLocalAndQueue('workTasks', taskId);
      await logAction('DELETE_WORK_TASK', 'workTasks', taskId, `Deleted work task ${taskId}`);
      await refreshFromLocal();
      notify('Work task deleted.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [can, isOnline, logAction, notify, refreshFromLocal]
  );

  const saveOvertimeEntry = useCallback(
    async (entry: OvertimeEntry, isNew = false) => {
      const prev = await localDb.overtimeEntries.get(entry.id);
      const next: OvertimeEntry = {
        ...entry,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('overtimeEntries', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_OVERTIME' : 'UPDATE_OVERTIME',
        'overtimeEntries',
        next.id,
        `${isNew ? 'Recorded' : 'Updated'} ${next.additionalHours}h ${next.dutyType} for ${next.employeeName} (${next.status.toUpperCase()})`
      );
      await refreshFromLocal();
      notify(isNew ? 'Overtime / extra duty recorded.' : 'Overtime entry updated.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const deleteOvertimeEntry = useCallback(
    async (entryId: string) => {
      if (!can('delete_records')) {
        notify('Only Super Admins can delete overtime entries.', 'error');
        return;
      }
      await deleteLocalAndQueue('overtimeEntries', entryId);
      await logAction('DELETE_OVERTIME', 'overtimeEntries', entryId, `Deleted overtime entry ${entryId}`);
      await refreshFromLocal();
      notify('Overtime entry deleted.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [can, isOnline, logAction, notify, refreshFromLocal]
  );

  const saveExpense = useCallback(
    async (expense: ExpenseClaim, isNew = false) => {
      const prev = await localDb.expenses.get(expense.id);
      const next: ExpenseClaim = {
        ...expense,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('expenses', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_EXPENSE' : 'UPDATE_EXPENSE',
        'expenses',
        next.id,
        `${isNew ? 'Submitted' : 'Updated'} ${next.category} expense of INR ${next.amount} (${next.employeeName || 'Business'}) — ${next.status.toUpperCase()}`
      );
      await refreshFromLocal();
      notify(isNew ? 'Expense claim saved.' : 'Expense status updated.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      if (!can('delete_records')) {
        notify('Only Super Admins can delete expense entries.', 'error');
        return;
      }
      await deleteLocalAndQueue('expenses', expenseId);
      await logAction('DELETE_EXPENSE', 'expenses', expenseId, `Deleted expense ${expenseId}`);
      await refreshFromLocal();
      notify('Expense entry deleted.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [can, isOnline, logAction, notify, refreshFromLocal]
  );

  const saveSafetyRecord = useCallback(
    async (record: SafetyRecord, isNew = false) => {
      const prev = await localDb.safetyRecords.get(record.id);
      const next: SafetyRecord = {
        ...record,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('safetyRecords', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_SAFETY_RECORD' : 'UPDATE_SAFETY_RECORD',
        'safetyRecords',
        next.id,
        `${isNew ? 'Logged' : 'Updated'} ${next.recordType} record "${next.title}" for ${next.employeeName || 'Team'}`
      );
      await refreshFromLocal();
      notify(isNew ? 'Safety record saved.' : 'Safety record updated.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const deleteSafetyRecord = useCallback(
    async (recordId: string) => {
      if (!can('delete_records')) {
        notify('Only Super Admins can delete safety records.', 'error');
        return;
      }
      await deleteLocalAndQueue('safetyRecords', recordId);
      await logAction('DELETE_SAFETY_RECORD', 'safetyRecords', recordId, `Deleted safety record ${recordId}`);
      await refreshFromLocal();
      notify('Safety record deleted.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [can, isOnline, logAction, notify, refreshFromLocal]
  );

  const saveBusinessDocument = useCallback(
    async (docItem: BusinessDocument, isNew = false) => {
      const prev = await localDb.businessDocuments.get(docItem.id);
      const next: BusinessDocument = {
        ...docItem,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('businessDocuments', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_DOCUMENT' : 'UPDATE_DOCUMENT',
        'businessDocuments',
        next.id,
        `${isNew ? 'Uploaded' : 'Updated'} ${next.category} document "${next.title}"`
      );
      await refreshFromLocal();
      notify(isNew ? 'Document saved to records hub.' : 'Document updated.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const deleteBusinessDocument = useCallback(
    async (docId: string) => {
      if (!can('delete_records')) {
        notify('Only Super Admins can delete documents.', 'error');
        return;
      }
      await deleteLocalAndQueue('businessDocuments', docId);
      await logAction('DELETE_DOCUMENT', 'businessDocuments', docId, `Deleted document ${docId}`);
      await refreshFromLocal();
      notify('Document removed.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [can, isOnline, logAction, notify, refreshFromLocal]
  );

  const saveAnnouncement = useCallback(
    async (item: Announcement, isNew = false) => {
      const prev = await localDb.announcements.get(item.id);
      const next: Announcement = {
        ...item,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('announcements', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        isNew ? 'CREATE_ANNOUNCEMENT' : 'UPDATE_ANNOUNCEMENT',
        'announcements',
        next.id,
        `${isNew ? 'Published' : 'Updated'} announcement "${next.title}"`
      );
      await refreshFromLocal();
      notify(isNew ? 'Announcement published.' : 'Announcement updated.');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const deleteAnnouncement = useCallback(
    async (itemId: string) => {
      if (!can('delete_records')) {
        notify('Only Super Admins can delete announcements.', 'error');
        return;
      }
      await deleteLocalAndQueue('announcements', itemId);
      await logAction('DELETE_ANNOUNCEMENT', 'announcements', itemId, `Deleted announcement ${itemId}`);
      await refreshFromLocal();
      notify('Announcement deleted.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [can, isOnline, logAction, notify, refreshFromLocal]
  );

  const exportBackupJson = useCallback(async (): Promise<string> => {
    const json = await exportWorkspaceBackupJson(settings.businessName || 'Jain Gases Agency');
    await logAction('EXPORT_BACKUP', 'settings', 'business_config', 'Exported complete workspace JSON backup');
    return json;
  }, [logAction, settings.businessName]);

  const importBackupJson = useCallback(
    async (jsonText: string) => {
      const res = await restoreWorkspaceBackupJson(jsonText);
      await logAction(
        'RESTORE_BACKUP',
        'settings',
        'business_config',
        `Restored ${res.restoredCount} records across ${res.collectionsRestored} collections from JSON backup`
      );
      await refreshFromLocal();
      notify(`Restored ${res.restoredCount} records from backup. Syncing to cloud...`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [isOnline, logAction, notify, refreshFromLocal]
  );

  const saveAdminInvite = useCallback(
    async (invite: AdminInvite) => {
      const prev = await localDb.adminInvites.get(invite.id);
      const next: AdminInvite = {
        ...invite,
        email: invite.email.trim().toLowerCase(),
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('adminInvites', next.id, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction('UPSERT_ADMIN_INVITE', 'adminInvites', next.id, `Assigned role ${next.role} to ${next.email}`);
      await refreshFromLocal();
      notify(`Role ${next.role} saved for ${next.email}.`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const deleteAdminInvite = useCallback(
    async (inviteId: string) => {
      await deleteLocalAndQueue('adminInvites', inviteId);
      await logAction('REVOKE_ADMIN_INVITE', 'adminInvites', inviteId, `Revoked admin invite ${inviteId}`);
      await refreshFromLocal();
      notify('Administrator invite revoked.', 'info');
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [isOnline, logAction, notify, refreshFromLocal]
  );

  const updateAdminUser = useCallback(
    async (admin: AdminUser) => {
      const prev = await localDb.admins.get(admin.uid);
      const next: AdminUser = {
        ...admin,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveLocalAndQueue('admins', next.uid, next as unknown as Record<string, unknown>, prev?.clientUpdatedAt || 0);
      await logAction(
        'UPDATE_ADMIN_ROLE',
        'admins',
        next.uid,
        `Updated ${next.email} to ${next.role} (${next.active ? 'Active' : 'Revoked'})`
      );
      await refreshFromLocal();
      notify(`Updated permissions for ${next.displayName}.`);
      if (isOnline) void flushSyncQueue().then(() => refreshFromLocal());
    },
    [getAdminEmailsList, isOnline, logAction, notify, refreshFromLocal]
  );

  const pushDeviceDataToCloud = useCallback(async () => {
    if (syncInFlight.current) return;
    if (!navigator.onLine || !auth.currentUser) {
      notify('Connect to the internet and sign in before pushing local data to cloud.', 'error');
      return;
    }
    syncInFlight.current = true;
    setIsSyncing(true);
    try {
      const res = await pushAllLocalToCloud();
      await refreshFromLocal();
      const finishedAt = Date.now();
      setLastSyncedAt(finishedAt);
      lastSyncFinishedAtRef.current = finishedAt;
      if (res.failed > 0) {
        notify(
          `Uploaded ${res.pushed} record(s), but ${res.failed} failed to upload. Please retry.`,
          'error'
        );
      } else {
        notify(
          `Uploaded ${res.pushed} local record(s) to Cloud Firestore. Refresh your other device/app to sync.`,
          'success'
        );
      }
    } catch (err) {
      console.error('Push device data failed:', err);
      notify('Could not push local data to cloud. Please try again.', 'error');
    } finally {
      syncInFlight.current = false;
      setIsSyncing(false);
    }
  }, [notify, refreshFromLocal]);

  // Scan append-only local activity logs for any missing advance or attendance entries
  useEffect(() => {
    if (!authReady || (role !== 'SUPER_ADMIN' && role !== 'ACCOUNTS_ADMIN')) {
      setRecoverableEntries([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const found = await scanRecoverableAuditEntries(getAdminEmailsList());
        if (cancelled) return;
        let dismissedSet = new Set<string>();
        const raw = safeStorageGet(DISMISSED_RECOVERY_KEY);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) dismissedSet = new Set(parsed.map(String));
          } catch {
            // ignore corrupted list
          }
        }
        setRecoverableEntries(found.filter((entry) => !dismissedSet.has(entry.id)));
      } catch (err) {
        console.warn('Recoverable entry scan warning:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, role, employees.length, advances.length, attendance.length, auditLogs.length, getAdminEmailsList]);

  const dismissRecoverableEntries = useCallback(
    (ids?: string[]) => {
      const targetIds = ids && ids.length > 0 ? ids : recoverableEntries.map((e) => e.id);
      let existing: string[] = [];
      const raw = safeStorageGet(DISMISSED_RECOVERY_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) existing = parsed.map(String);
        } catch {
          existing = [];
        }
      }
      const nextDismissed = Array.from(new Set([...existing, ...targetIds]));
      safeStorageSet(DISMISSED_RECOVERY_KEY, JSON.stringify(nextDismissed));
      const targetSet = new Set(targetIds);
      setRecoverableEntries((prev) => prev.filter((e) => !targetSet.has(e.id)));
    },
    [recoverableEntries]
  );

  const restoreMissingEntries = useCallback(
    async (selectedIds: string[]) => {
      const idSet = new Set(selectedIds);
      const chosen = recoverableEntries.filter((e) => idSet.has(e.id));
      if (chosen.length === 0) return;

      syncInFlight.current = true;
      setIsSyncing(true);
      try {
        const res = await restoreRecoveredAuditEntries(chosen);
        if (res.affectedEmployeeIds.length > 0) {
          await refreshDraftPayrollsForEmployees(res.affectedEmployeeIds, res.affectedDates);
          if (navigator.onLine) {
            await flushSyncQueue();
          }
        }
        await refreshFromLocal();
        const finishedAt = Date.now();
        setLastSyncedAt(finishedAt);
        lastSyncFinishedAtRef.current = finishedAt;

        const parts: string[] = [];
        if (res.restoredAdvances > 0) parts.push(`${res.restoredAdvances} salary advance(s)`);
        if (res.restoredAttendance > 0) parts.push(`${res.restoredAttendance} attendance record(s)`);

        if (res.syncResult.failed > 0) {
          notify(
            `Restored ${parts.join(' and ')} locally, but ${res.syncResult.failed} failed to upload. Tap Sync to retry.`,
            'error'
          );
        } else {
          notify(
            `Restored ${parts.join(' and ')} and synced to Cloud Firestore! Refresh your installed app to see them there too.`,
            'success'
          );
        }
      } finally {
        syncInFlight.current = false;
        setIsSyncing(false);
      }
    },
    [notify, recoverableEntries, refreshDraftPayrollsForEmployees, refreshFromLocal]
  );

  const handleResolveConflict = useCallback(
    async (conflictId: string, resolution: 'keep_local' | 'accept_cloud') => {
      await resolveSyncConflict(conflictId, resolution);
      await refreshFromLocal();
      notify(`Sync conflict resolved (${resolution === 'keep_local' ? 'kept local changes' : 'accepted cloud record'}).`);
    },
    [notify, refreshFromLocal]
  );

  const signOut = useCallback(async () => {
    localStorage.removeItem(SESSION_CACHE_KEY);
    await logoutUser();
    setCurrentUserProfile(null);
    setActiveTab('dashboard');
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      authReady,
      firebaseUser,
      currentUserProfile,
      role,
      activeTab,
      setActiveTab,
      navigationIntent,
      navigateTo,
      clearNavigationIntent,
      theme,
      toggleTheme,
      isOnline,
      isSyncing,
      pendingSyncCount,
      lastSyncedAt,
      conflicts,
      recoverableEntries,
      settings,
      employees,
      attendance,
      corrections,
      leaves,
      payrolls,
      salaryPayments,
      advances,
      workTasks,
      overtimeEntries,
      expenses,
      safetyRecords,
      businessDocuments,
      announcements,
      admins,
      adminInvites,
      auditLogs,
      toasts,
      can,
      notify,
      dismissToast,
      refreshFromLocal,
      syncNow,
      pushDeviceDataToCloud,
      restoreMissingEntries,
      dismissRecoverableEntries,
      handleResolveConflict,
      saveSettings,
      saveEmployee,
      deleteEmployee,
      saveAttendance,
      saveBulkAttendance,
      saveCorrection,
      saveLeave,
      savePayroll,
      saveBulkPayrolls,
      deletePayroll,
      recordSalaryPayment,
      reverseSalaryPayment,
      saveAdvance,
      deleteAdvance,
      reopenPeriodAdvances,
      saveWorkTask,
      deleteWorkTask,
      saveOvertimeEntry,
      deleteOvertimeEntry,
      saveExpense,
      deleteExpense,
      saveSafetyRecord,
      deleteSafetyRecord,
      saveBusinessDocument,
      deleteBusinessDocument,
      saveAnnouncement,
      deleteAnnouncement,
      exportBackupJson,
      importBackupJson,
      saveAdminInvite,
      deleteAdminInvite,
      updateAdminUser,
      clearAttendanceAndSalaryEntries,
      clearSelectedPayrollEntries,
      clearAllWorkspaceData,
      signOut,
      getAdminEmailsList,
    }),
    [
      authReady,
      firebaseUser,
      currentUserProfile,
      role,
      activeTab,
      navigationIntent,
      navigateTo,
      clearNavigationIntent,
      theme,
      toggleTheme,
      isOnline,
      isSyncing,
      pendingSyncCount,
      lastSyncedAt,
      conflicts,
      recoverableEntries,
      settings,
      employees,
      attendance,
      corrections,
      leaves,
      payrolls,
      salaryPayments,
      advances,
      workTasks,
      overtimeEntries,
      expenses,
      safetyRecords,
      businessDocuments,
      announcements,
      admins,
      adminInvites,
      auditLogs,
      toasts,
      can,
      notify,
      dismissToast,
      refreshFromLocal,
      syncNow,
      pushDeviceDataToCloud,
      restoreMissingEntries,
      dismissRecoverableEntries,
      handleResolveConflict,
      saveSettings,
      saveEmployee,
      deleteEmployee,
      saveAttendance,
      saveBulkAttendance,
      saveCorrection,
      saveLeave,
      savePayroll,
      saveBulkPayrolls,
      deletePayroll,
      recordSalaryPayment,
      reverseSalaryPayment,
      saveAdvance,
      deleteAdvance,
      reopenPeriodAdvances,
      saveWorkTask,
      deleteWorkTask,
      saveOvertimeEntry,
      deleteOvertimeEntry,
      saveExpense,
      deleteExpense,
      saveSafetyRecord,
      deleteSafetyRecord,
      saveBusinessDocument,
      deleteBusinessDocument,
      saveAnnouncement,
      deleteAnnouncement,
      exportBackupJson,
      importBackupJson,
      saveAdminInvite,
      deleteAdminInvite,
      updateAdminUser,
      clearAttendanceAndSalaryEntries,
      clearSelectedPayrollEntries,
      clearAllWorkspaceData,
      signOut,
      getAdminEmailsList,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
