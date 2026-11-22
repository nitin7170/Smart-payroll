import React, { useState } from 'react';
import {
  AlertTriangle,
  Database,
  History,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AdminInvite, UserRole } from '../types/models';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL } from '../services/firebase';

const ROLES: { value: UserRole; label: string; scope: string }[] = [
  { value: 'SUPER_ADMIN', label: 'Super Admin', scope: 'Complete access, manage administrators, payroll & settings' },
  { value: 'HR_ADMIN', label: 'HR Admin', scope: 'Employees, attendance, and leave management' },
  { value: 'ACCOUNTS_ADMIN', label: 'Accounts Admin', scope: 'Payroll, salary payments, receipts & financial reports' },
  { value: 'ATTENDANCE_ADMIN', label: 'Attendance Admin', scope: 'Daily attendance and correction approvals' },
  { value: 'EMPLOYEE', label: 'Employee', scope: 'Own attendance, leave applications & payslips' },
];

export const AdminsView: React.FC = () => {
  const {
    admins,
    adminInvites,
    employees,
    attendance,
    payrolls,
    salaryPayments,
    auditLogs,
    conflicts,
    currentUserProfile,
    role,
    saveAdminInvite,
    deleteAdminInvite,
    updateAdminUser,
    handleResolveConflict,
    clearAttendanceAndSalaryEntries,
    clearAllWorkspaceData,
    getAdminEmailsList,
  } = useApp();

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [assignedRole, setAssignedRole] = useState<UserRole>('HR_ADMIN');
  const [linkedEmpId, setLinkedEmpId] = useState('');
  const [clearingEntries, setClearingEntries] = useState(false);
  const [confirmClearEntries, setConfirmClearEntries] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  if (role !== 'SUPER_ADMIN') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="mt-3 font-display font-bold text-base text-slate-900">
          Super Admin Permission Required
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Only a Super Admin can grant, modify, or revoke administrator permissions.
        </p>
      </div>
    );
  }

  const handleAddInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) return;
    const safeId = `inv_${cleanedEmail.replace(/[^a-z0-9]/g, '_')}`.slice(0, 120);
    const invite: AdminInvite = {
      id: safeId,
      email: cleanedEmail,
      displayName: displayName.trim() || cleanedEmail.split('@')[0],
      role: assignedRole,
      employeeId: linkedEmpId,
      active: true,
      createdBy: currentUserProfile?.email || BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveAdminInvite(invite);
    setEmail('');
    setDisplayName('');
    setLinkedEmpId('');
  };

  return (
    <div className="space-y-6">
      {/* Sync Conflicts Resolution (Only when real conflicts detected) */}
      {conflicts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-display font-bold text-sm">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
            Unresolved Offline / Cloud Sync Conflicts ({conflicts.length})
          </div>
          {conflicts.map((conf) => (
            <div
              key={conf.id}
              className="bg-white border border-amber-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div>
                <div className="font-semibold text-slate-900 font-mono">
                  {conf.collection}/{conf.docId}
                </div>
                <div className="text-slate-600 mt-0.5">
                  A newer cloud version existed before your offline edit was uploaded. Choose which version to retain.
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleResolveConflict(conf.id, 'accept_cloud')}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
                >
                  Accept Cloud
                </button>
                <button
                  type="button"
                  onClick={() => void handleResolveConflict(conf.id, 'keep_local')}
                  className="px-3 py-1.5 rounded-lg bg-[#0B192C] text-white font-semibold hover:bg-[#132844]"
                >
                  Keep Local
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pre-Assign / Invite Role Form */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleAddInvite}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-4"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
              Grant Administrator / Staff Role Access
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Assign a verified Google email to an administrator or employee role. When they sign in,
            Firestore Security Rules verify their invite automatically.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@jainenterprises.in"
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Priya Maheshwari"
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Role *</label>
              <select
                value={assignedRole}
                onChange={(e) => setAssignedRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 dark:text-white"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Link Employee ID (optional)</label>
              <select
                value={linkedEmpId}
                onChange={(e) => setLinkedEmpId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 dark:text-white"
              >
                <option value="">None</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employeeCode} — {e.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold hover:opacity-95 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Grant Role Access
          </button>
        </form>

        {/* RBAC Matrix Reference */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
            Role-Based Access Permission Matrix
          </h3>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {ROLES.map((r) => (
              <div key={r.value} className="py-2.5 flex items-start justify-between gap-4">
                <span className="font-mono font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                  {r.value}
                </span>
                <span className="text-slate-600 dark:text-slate-400 text-right">{r.scope}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Active Authenticated Users & Invites */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display font-bold text-sm text-slate-900">
              Active Authenticated Accounts ({admins.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {admins.map((adm) => {
              const isSelf = adm.uid === currentUserProfile?.uid;
              return (
                <div key={adm.uid} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {adm.displayName} {isSelf ? '(You)' : ''}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {adm.email} · {adm.active ? 'Active' : 'Revoked'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      disabled={isSelf}
                      value={adm.role}
                      onChange={(e) =>
                        void updateAdminUser({ ...adm, role: e.target.value as UserRole })
                      }
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-mono disabled:opacity-60"
                    >
                      {ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.value}
                        </option>
                      ))}
                    </select>
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => void updateAdminUser({ ...adm, active: !adm.active })}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                        title={adm.active ? 'Revoke Access' : 'Restore Access'}
                      >
                        {adm.active ? (
                          <UserX className="w-4 h-4 text-red-600" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-emerald-700" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display font-bold text-sm text-slate-900">
              Role Invitations ({adminInvites.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {adminInvites.length === 0 ? (
              <div className="p-6 text-center text-slate-500">
                No pending role invitations. Add an administrator email above.
              </div>
            ) : (
              adminInvites.map((inv) => (
                <div key={inv.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">{inv.displayName}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {inv.email} · {inv.role}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteAdminInvite(inv.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50"
                    title="Revoke Invite"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Selective Attendance & Salary Reset Utility (Preserves Employees) */}
      <div className="bg-white border border-amber-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <RotateCcw className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">
              Clear Attendance &amp; Salary Entries (Keep Employees)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanently clear {attendance.length} attendance logs, {payrolls.length} payroll statements, {salaryPayments.length} salary payments, and leaves from device &amp; cloud so you can start fresh while keeping all {employees.length} employees intact.
            </p>
          </div>
        </div>
        {confirmClearEntries ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={clearingEntries}
              onClick={() => setConfirmClearEntries(false)}
              className="px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearingEntries}
              onClick={async () => {
                setClearingEntries(true);
                await clearAttendanceAndSalaryEntries({
                  clearAttendance: true,
                  clearSalary: true,
                  clearLeaves: true,
                  clearAdvances: false,
                });
                setClearingEntries(false);
                setConfirmClearEntries(false);
              }}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 whitespace-nowrap"
            >
              {clearingEntries ? 'Clearing...' : 'Confirm Clear Entries'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClearEntries(true)}
            className="px-4 py-2 min-h-[40px] rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 whitespace-nowrap"
          >
            Clear Attendance &amp; Salary
          </button>
        )}
      </div>

      {/* Workspace Data Reset Utility */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">
              Clear All Operational Records
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanently remove all employees, attendance logs, leaves, salary advances, and payroll records from this device and cloud storage while preserving business settings and administrator roles.
            </p>
          </div>
        </div>
        {confirmClear ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={clearingData}
              onClick={() => setConfirmClear(false)}
              className="px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearingData}
              onClick={async () => {
                setClearingData(true);
                await clearAllWorkspaceData();
                setClearingData(false);
                setConfirmClear(false);
              }}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap"
            >
              {clearingData ? 'Clearing...' : 'Confirm Permanent Wipe'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="px-4 py-2 min-h-[40px] rounded-lg border border-red-200 bg-red-50/50 text-red-700 text-xs font-semibold hover:bg-red-50 whitespace-nowrap"
          >
            Clear All Data
          </button>
        )}
      </div>

      {/* Immutable Audit Trail */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <History className="w-4 h-4 text-[#0B192C]" />
          <h3 className="font-display font-bold text-sm text-slate-900">
            System Audit Trail (Append-Only · Latest {auditLogs.length})
          </h3>
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-4">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="py-2 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {new Date(log.timestampIso).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2 px-3 font-mono font-semibold text-[#0B192C] whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                    {log.actorName} ({log.actorEmail})
                  </td>
                  <td className="py-2 px-4 text-slate-600">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
