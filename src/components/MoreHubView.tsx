import React, { useMemo } from 'react';
import {
  BarChart3,
  CalendarClock,
  ChevronRight,
  ClipboardEdit,
  ClipboardList,
  Clock,
  FileArchive,
  Fingerprint,
  FolderOpen,
  HandCoins,
  HardHat,
  IndianRupee,
  MapPin,
  Megaphone,
  QrCode,
  Receipt,
  Settings,
  ShieldCheck,
  Smartphone,
  Umbrella,
} from 'lucide-react';
import { useApp, type NavigationIntent } from '../context/AppContext';
import type { AppTab } from '../types/models';
import { getTodayISO } from '../utils/calculations';

interface HubItem {
  id: string;
  label: string;
  subtitle: string;
  tab: AppTab;
  intent?: NavigationIntent;
  icon: React.ComponentType<{ className?: string }>;
  tint: string;
  badgeCount?: number;
  visible: boolean;
}

export const MoreHubView: React.FC = () => {
  const {
    role,
    navigateTo,
    leaves,
    corrections,
    workTasks,
    overtimeEntries,
    expenses,
    safetyRecords,
    announcements,
    advances,
    settings,
  } = useApp();

  const isAdmin = role !== 'EMPLOYEE';
  const todayISO = getTodayISO();

  const counts = useMemo(() => {
    const pendingLeaves = leaves.filter((l) => l.status === 'pending').length;
    const pendingCorr = corrections.filter((c) => c.status === 'pending').length;
    const pendingTasks = workTasks.filter((t) => t.status === 'assigned' || t.status === 'in_progress').length;
    const pendingOt = overtimeEntries.filter((o) => o.status === 'pending').length;
    const pendingExp = expenses.filter((e) => e.status === 'submitted' || e.status === 'under_review').length;
    const openIncidents = safetyRecords.filter((s) => s.status === 'open' || s.status === 'expiring').length;
    const activeNotices = announcements.filter(
      (a) => a.active && (!a.expiresOn || a.expiresOn >= todayISO)
    ).length;
    const pendingAdv = advances.filter((a) => a.approvalStatus === 'pending').length;
    return {
      pendingLeaves,
      pendingCorr,
      pendingTasks,
      pendingOt,
      pendingExp,
      openIncidents,
      activeNotices,
      pendingAdv,
    };
  }, [leaves, corrections, workTasks, overtimeEntries, expenses, safetyRecords, announcements, advances, todayISO]);

  const groups: { title: string; items: HubItem[] }[] = [
    {
      title: 'People, Leave & Payroll Operations',
      items: [
        {
          id: 'leaves',
          label: 'Leave Management',
          subtitle: 'CL, SL, EL, LWP, half-day, calendar & balances',
          tab: 'leaves',
          icon: Umbrella,
          tint: 'bg-[#E6F4FE] text-[#0D6EFD] dark:bg-blue-950/60 dark:text-blue-300',
          badgeCount: counts.pendingLeaves,
          visible: true,
        },
        {
          id: 'salary_payments',
          label: 'Salary Payments',
          subtitle: 'Disbursements, partial pay, receipts & PDF payslips',
          tab: 'payroll',
          intent: { payrollViewTab: 'history' },
          icon: IndianRupee,
          tint: 'bg-[#DDF8E8] text-[#117A37] dark:bg-emerald-950/60 dark:text-emerald-300',
          visible: true,
        },
        {
          id: 'advances',
          label: 'Salary Advances',
          subtitle: 'Requests, approvals, recovery schedules & history',
          tab: 'advances',
          icon: HandCoins,
          tint: 'bg-[#FFF2D6] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300',
          badgeCount: counts.pendingAdv,
          visible: role === 'SUPER_ADMIN' || role === 'ACCOUNTS_ADMIN' || role === 'EMPLOYEE',
        },
        {
          id: 'overtime',
          label: 'Overtime & Extra Duty',
          subtitle: 'Regular OT, Sunday, Holiday & Night duty approvals',
          tab: 'overtime',
          icon: Clock,
          tint: 'bg-[#EFE6FF] text-[#7C3AED] dark:bg-purple-950/60 dark:text-purple-300',
          badgeCount: counts.pendingOt,
          visible: true,
        },
      ],
    },
    {
      title: 'Daily Operations, Expenses & Safety',
      items: [
        {
          id: 'daily_work',
          label: 'Daily Work Register',
          subtitle: 'Employee duties, loading, warehouse, office & tasks',
          tab: 'daily_work',
          icon: ClipboardList,
          tint: 'bg-[#E3F0FF] text-[#1D6CE0] dark:bg-blue-950/60 dark:text-blue-300',
          badgeCount: counts.pendingTasks,
          visible: true,
        },
        {
          id: 'expenses',
          label: 'Expense Management',
          subtitle: 'Food, travel, fuel claims & reimbursement ledger',
          tab: 'expenses',
          icon: Receipt,
          tint: 'bg-[#FFE8EC] text-[#C81E4C] dark:bg-rose-950/60 dark:text-rose-300',
          badgeCount: counts.pendingExp,
          visible: true,
        },
        {
          id: 'safety',
          label: 'Safety & Training',
          subtitle: 'Safety training, PPE issue register & incident log',
          tab: 'safety',
          icon: HardHat,
          tint: 'bg-[#FFF3E0] text-[#D97706] dark:bg-orange-950/60 dark:text-orange-300',
          badgeCount: counts.openIncidents,
          visible: true,
        },
        {
          id: 'announcements',
          label: 'Announcements',
          subtitle: 'Staff notices, safety circulars & schedule updates',
          tab: 'announcements',
          icon: Megaphone,
          tint: 'bg-[#E0F2FE] text-[#0369A1] dark:bg-sky-950/60 dark:text-sky-300',
          badgeCount: counts.activeNotices,
          visible: true,
        },
      ],
    },
    {
      title: 'Attendance Tools',
      items: [
        {
          id: 'corrections',
          label: 'Attendance Corrections',
          subtitle: 'Review missed punches & adjustment requests',
          tab: 'attendance',
          intent: { attendanceSubTab: 'corrections' },
          icon: ClipboardEdit,
          tint: 'bg-[#EEF2FF] text-[#4338CA] dark:bg-indigo-950/60 dark:text-indigo-300',
          badgeCount: counts.pendingCorr,
          visible: true,
        },
        {
          id: 'qr_attendance',
          label: 'QR Attendance',
          subtitle: 'Daily rotating office QR display & scanner',
          tab: 'attendance',
          intent: { attendanceSubTab: 'qr' },
          icon: QrCode,
          tint: 'bg-[#E6F7F1] text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300',
          visible: true,
        },
        {
          id: 'gps_attendance',
          label: 'GPS Attendance',
          subtitle: 'Geofenced location check-in & check-out',
          tab: 'attendance',
          intent: { attendanceSubTab: 'gps' },
          icon: MapPin,
          tint: 'bg-[#E6F4FE] text-[#0284C7] dark:bg-sky-950/60 dark:text-sky-300',
          visible: true,
        },
        {
          id: 'mobile_punch',
          label: 'Mobile Punch',
          subtitle: 'One-tap daily check-in & check-out with selfie',
          tab: 'attendance',
          intent: { attendanceSubTab: 'mobile' },
          icon: Smartphone,
          tint: 'bg-[#DDF8E8] text-[#15803D] dark:bg-emerald-950/60 dark:text-emerald-300',
          visible: true,
        },
        {
          id: 'biometric_import',
          label: 'Biometric Import',
          subtitle: 'Upload CSV / XLSX biometric punch machine logs',
          tab: 'attendance',
          intent: { attendanceSubTab: 'biometric' },
          icon: Fingerprint,
          tint: 'bg-[#F3E8FF] text-[#7E22CE] dark:bg-purple-950/60 dark:text-purple-300',
          visible: isAdmin,
        },
      ],
    },
    {
      title: 'Reports, Records & Configuration',
      items: [
        {
          id: 'reports',
          label: 'Reports Dashboard',
          subtitle: 'Attendance, payroll, tasks, expenses & safety exports',
          tab: 'reports',
          icon: BarChart3,
          tint: 'bg-[#EFE6FF] text-[#6D28D9] dark:bg-purple-950/60 dark:text-purple-300',
          visible: isAdmin,
        },
        {
          id: 'documents',
          label: 'Documents & Records',
          subtitle: 'Employment, safety, training, receipts & business files',
          tab: 'documents',
          icon: FolderOpen,
          tint: 'bg-[#E3F0FF] text-[#1D4ED8] dark:bg-blue-950/60 dark:text-blue-300',
          visible: true,
        },
        {
          id: 'admins',
          label: 'User Access & Audit Log',
          subtitle: 'Admin roles, employee logins & activity trail',
          tab: 'admins',
          icon: ShieldCheck,
          tint: 'bg-[#EEF2FF] text-[#3730A3] dark:bg-indigo-950/60 dark:text-indigo-300',
          visible: role === 'SUPER_ADMIN',
        },
        {
          id: 'settings',
          label: 'Business Configuration & Settings',
          subtitle: 'Shifts, leave rules, payroll, geofences & backup',
          tab: 'settings',
          icon: Settings,
          tint: 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
          visible: role === 'SUPER_ADMIN' || role === 'HR_ADMIN',
        },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-lg sm:text-xl text-slate-900 dark:text-white tracking-tight">
            All Modules &amp; Operations
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {settings.businessName || 'Jain Gases Agency'} · Employee &amp; Business Management System
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-medium">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-blue-600" />
            {counts.pendingTasks} active tasks
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <FileArchive className="w-4 h-4 text-emerald-600" />
            {counts.pendingLeaves + counts.pendingExp + counts.pendingOt} pending approvals
          </span>
        </div>
      </div>

      {/* Grouped Module Grids */}
      {groups.map((group) => {
        const visibleItems = group.items.filter((i) => i.visible);
        if (visibleItems.length === 0) return null;
        return (
          <section key={group.title} className="space-y-3">
            <h3 className="font-display font-bold text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
              {group.title}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.tab, item.intent)}
                    className="group bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 rounded-2xl p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] hover:shadow-[0_6px_20px_rgba(0,98,230,0.09)] transition-all text-left flex items-center gap-3.5 min-h-[76px] active:scale-[0.99]"
                  >
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${item.tint}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-sm text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {item.label}
                        </span>
                        {item.badgeCount !== undefined && item.badgeCount > 0 && (
                          <span className="text-xs font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400 shrink-0">
                            {item.badgeCount}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.subtitle}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-500 shrink-0 transition-colors" />
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
};
