import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cloud,
  CloudOff,
  FolderArchive,
  HandCoins,
  Home,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppTab } from '../types/models';
import { formatDateDDMMYYYY, getCurrentEmployeePayrollCycle, getTodayISO } from '../utils/calculations';
import { PWAInstallButton } from './PWAInstallButton';
import adminMascotImg from '../assets/images/admin_mascot_1795198605145.jpg';

interface NavItem {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  tint: string;
  visible: boolean;
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeTab,
    setActiveTab,
    navigateTo,
    theme,
    toggleTheme,
    currentUserProfile,
    role,
    settings,
    employees,
    corrections,
    leaves,
    expenses,
    overtimeEntries,
    workTasks,
    payrolls,
    isOnline,
    isSyncing,
    pendingSyncCount,
    lastSyncedAt,
    conflicts,
    recoverableEntries,
    syncNow,
    restoreMissingEntries,
    dismissRecoverableEntries,
    signOut,
    toasts,
    dismissToast,
  } = useApp();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [recoveryExpanded, setRecoveryExpanded] = useState(false);
  const [selectedRecoveryIds, setSelectedRecoveryIds] = useState<string[]>([]);
  const [restoringEntries, setRestoringEntries] = useState(false);

  useEffect(() => {
    setSelectedRecoveryIds(recoverableEntries.map((e) => e.id));
  }, [recoverableEntries]);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    } else {
      setSearchQuery('');
    }
  }, [searchOpen]);

  const allNavItems: NavItem[] = [
    { id: 'dashboard', label: 'Home', shortLabel: 'Home', icon: Home, tint: 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400', visible: true },
    { id: 'attendance', label: 'Attendance', shortLabel: 'Attendance', icon: CalendarCheck, tint: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400', visible: true },
    { id: 'employees', label: 'Employees', shortLabel: 'Employees', icon: Users, tint: 'bg-pink-100 text-pink-600 dark:bg-pink-950/60 dark:text-pink-400', visible: true },
    { id: 'payroll', label: 'Payroll', shortLabel: 'Payroll', icon: Wallet, tint: 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400', visible: true },
    { id: 'more', label: 'More', shortLabel: 'More', icon: LayoutGrid, tint: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400', visible: true },
    { id: 'leaves', label: 'Leave Management', shortLabel: 'Leaves', icon: CalendarOff, tint: 'bg-teal-100 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400', visible: true },
    { id: 'daily_work', label: 'Daily Work Register', shortLabel: 'Work', icon: Briefcase, tint: 'bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400', visible: true },
    { id: 'overtime', label: 'Overtime & Extra Duty', shortLabel: 'Overtime', icon: Clock, tint: 'bg-violet-100 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400', visible: true },
    { id: 'expenses', label: 'Expenses', shortLabel: 'Expenses', icon: Receipt, tint: 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400', visible: true },
    { id: 'advances', label: 'Salary Advances', shortLabel: 'Advances', icon: HandCoins, tint: 'bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-400', visible: role === 'SUPER_ADMIN' || role === 'ACCOUNTS_ADMIN' || role === 'EMPLOYEE' },
    { id: 'safety', label: 'Safety & Training', shortLabel: 'Safety', icon: ShieldAlert, tint: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400', visible: true },
    { id: 'documents', label: 'Documents & Records', shortLabel: 'Documents', icon: FolderArchive, tint: 'bg-cyan-100 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400', visible: true },
    { id: 'announcements', label: 'Announcements', shortLabel: 'Notices', icon: Megaphone, tint: 'bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-950/60 dark:text-fuchsia-400', visible: true },
    { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3, tint: 'bg-purple-100 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400', visible: role !== 'EMPLOYEE' },
    { id: 'admins', label: 'Administrators', shortLabel: 'Admins', icon: ShieldCheck, tint: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400', visible: role === 'SUPER_ADMIN' },
    { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings, tint: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300', visible: role === 'SUPER_ADMIN' || role === 'HR_ADMIN' },
  ];

  const navItems = allNavItems.filter((i) => i.visible);

  // Section 1 Bottom Navigation: Home, Attendance, Employees, Payroll, More
  const bottomNavTabs: AppTab[] = ['dashboard', 'attendance', 'employees', 'payroll', 'more'];
  const moreGroupTabs: AppTab[] = [
    'more',
    'leaves',
    'advances',
    'daily_work',
    'overtime',
    'expenses',
    'safety',
    'documents',
    'announcements',
    'reports',
    'admins',
    'settings',
  ];

  const lastSyncLabel = useMemo(() => {
    if (!lastSyncedAt) return '';
    return new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }, [lastSyncedAt]);

  const roleLabel =
    role === 'SUPER_ADMIN'
      ? 'Admin'
      : role
          .split('_')
          .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
          .join(' ');

  // Real notifications from database
  const todayISO = getTodayISO();
  const notifications = useMemo(() => {
    const items: {
      id: string;
      title: string;
      subtitle: string;
      tab: AppTab;
      tone: 'amber' | 'blue' | 'pink' | 'red';
    }[] = [];

    const activeEmps = employees.filter((e) => e.status === 'active');
    const dueCycles = activeEmps.filter((emp) => {
      const cycle = getCurrentEmployeePayrollCycle(emp.joiningDate, settings, todayISO);
      const isPaid = payrolls.some(
        (p) =>
          p.employeeId === emp.id &&
          p.payrollStartDate === cycle.startDate &&
          p.payrollEndDate === cycle.endDate &&
          p.status === 'paid'
      );
      return !isPaid && (cycle.isEndingSoon || cycle.isEnded);
    });

    if (dueCycles.length > 0 && role !== 'EMPLOYEE') {
      items.push({
        id: 'due_payroll',
        title: `${dueCycles.length} salary cycle(s) due soon`,
        subtitle: 'Open Payroll to review & process salaries',
        tab: 'payroll',
        tone: 'pink',
      });
    }

    const pendingLeaves = leaves.filter((l) => l.status === 'pending').length;
    if (pendingLeaves > 0 && role !== 'EMPLOYEE') {
      items.push({
        id: 'pending_leaves',
        title: `${pendingLeaves} leave request(s) pending`,
        subtitle: 'Open Leave Management to approve or reject',
        tab: 'leaves',
        tone: 'amber',
      });
    }

    const pendingExpenses = expenses.filter((e) => e.status === 'submitted' || e.status === 'under_review').length;
    if (pendingExpenses > 0 && role !== 'EMPLOYEE') {
      items.push({
        id: 'pending_expenses',
        title: `${pendingExpenses} expense claim(s) awaiting review`,
        subtitle: 'Open Expense Management to approve claims',
        tab: 'expenses',
        tone: 'pink',
      });
    }

    const pendingOt = overtimeEntries.filter((o) => o.status === 'pending').length;
    if (pendingOt > 0 && role !== 'EMPLOYEE') {
      items.push({
        id: 'pending_ot',
        title: `${pendingOt} overtime / extra duty request(s)`,
        subtitle: 'Review extra duty entries before payroll',
        tab: 'overtime',
        tone: 'blue',
      });
    }

    const pendingTasksToday = workTasks.filter(
      (t) => t.date === todayISO && (t.status === 'assigned' || t.status === 'in_progress')
    ).length;
    if (pendingTasksToday > 0) {
      items.push({
        id: 'pending_tasks_today',
        title: `${pendingTasksToday} daily work task(s) in progress today`,
        subtitle: 'Open Daily Work Register to update status',
        tab: 'daily_work',
        tone: 'blue',
      });
    }

    const pendingCorr = corrections.filter((c) => c.status === 'pending').length;
    if (pendingCorr > 0 && role !== 'EMPLOYEE') {
      items.push({
        id: 'pending_corr',
        title: `${pendingCorr} attendance correction(s)`,
        subtitle: 'Review check-in/out adjustment requests',
        tab: 'attendance',
        tone: 'blue',
      });
    }

    if (conflicts.length > 0 && role === 'SUPER_ADMIN') {
      items.push({
        id: 'sync_conflicts',
        title: `${conflicts.length} cloud sync conflict(s)`,
        subtitle: 'Manual resolution required in Administrators',
        tab: 'admins',
        tone: 'red',
      });
    }

    return items;
  }, [employees, settings, todayISO, payrolls, leaves, expenses, overtimeEntries, workTasks, corrections, conflicts.length, role]);

  // Real live search results
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { employees: employees.slice(0, 5), actions: navItems };
    return {
      employees: employees
        .filter(
          (e) =>
            e.fullName.toLowerCase().includes(q) ||
            e.employeeCode.toLowerCase().includes(q) ||
            e.department.toLowerCase().includes(q) ||
            e.mobile.includes(q)
        )
        .slice(0, 6),
      actions: navItems.filter((n) => n.label.toLowerCase().includes(q)),
    };
  }, [searchQuery, employees, navItems]);

  const businessTitle = settings.businessName?.trim() || 'Jain Gases Agency';

  return (
    <div className="min-h-screen bg-[#F4F7FC] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      {/* 1. Bright Blue Gradient Branded Header (Exact Visual Match to Reference) */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#0062E6] via-[#1379F7] to-[#1E8EFF] text-white rounded-b-[24px] shadow-[0_6px_22px_rgba(0,98,230,0.26)]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-16 sm:h-[68px] flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Hamburger + Brand Emblem + Title with Golden Swoosh */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/15 active:scale-95 transition-all shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-6 h-6 text-white" />
            </button>

            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="flex items-center gap-2 sm:gap-2.5 min-w-0 text-left group"
            >
              {settings.businessLogoUrl ? (
                <img
                  src={settings.businessLogoUrl}
                  alt={businessTitle}
                  className="w-9 h-9 rounded-xl object-cover bg-white p-0.5 shadow-sm shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-white shadow-sm flex items-center justify-center shrink-0 relative overflow-hidden">
                  <div className="absolute top-0 inset-x-0 h-2.5 bg-[#FFD028]" />
                  <ClipboardCheck className="w-5 h-5 text-[#0D6EFD] mt-1" strokeWidth={2.5} />
                </div>
              )}
              <div className="min-w-0">
                <div className="font-display font-extrabold text-[15px] sm:text-lg tracking-tight text-white truncate leading-tight">
                  {businessTitle}
                </div>
                <div className="text-[10px] sm:text-[11px] font-bold leading-tight truncate">
                  <span className="text-[#FFD633]">Employee</span>
                  <span className="text-blue-100"> &amp; Business Management</span>
                </div>
              </div>
            </button>
          </div>

          {/* Right: Search, Notifications, Theme Toggle, Admin Profile Avatar */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-white/15 active:scale-95 transition-all"
              title="Search staff & features"
              aria-label="Search"
            >
              <Search className="w-5 h-5 text-white" />
            </button>

            {/* Notifications Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-white/15 active:scale-95 transition-all"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5 text-white" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF4D6D] text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-[calc(100%+10px)] w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-3 z-50 animate-fade-up">
                  <div className="flex items-center justify-between px-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-display font-bold text-sm">Notifications</span>
                    <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {notifications.length} active
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5 max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        You&apos;re all caught up! No pending alerts.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigateTo(n.tab);
                          }}
                          className="w-full text-left p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-start gap-2.5"
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                              n.tone === 'red'
                                ? 'bg-red-500'
                                : n.tone === 'pink'
                                ? 'bg-pink-500'
                                : n.tone === 'amber'
                                ? 'bg-amber-500'
                                : 'bg-blue-500'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              {n.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {n.subtitle}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="hidden sm:flex w-9 h-9 sm:w-10 sm:h-10 rounded-xl items-center justify-center hover:bg-white/15 active:scale-95 transition-all"
              title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-5 h-5 text-yellow-300" />
              ) : (
                <Moon className="w-5 h-5 text-white" />
              )}
            </button>

            {/* Admin Profile Avatar */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full ring-2 ring-white/85 overflow-hidden bg-yellow-200 shadow-sm active:scale-95 transition-transform shrink-0"
                title={currentUserProfile?.displayName || 'Administrator Profile'}
                aria-label="Administrator profile"
              >
                <img
                  src={adminMascotImg}
                  alt={currentUserProfile?.displayName || 'Admin'}
                  className="w-full h-full object-cover"
                />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-[calc(100%+10px)] w-64 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-3.5 z-50 space-y-3 animate-fade-up">
                  <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <img
                      src={adminMascotImg}
                      alt="Profile"
                      className="w-11 h-11 rounded-full object-cover ring-2 ring-blue-100"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">
                        {currentUserProfile?.displayName || 'Administrator'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {currentUserProfile?.email}
                      </div>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
                        {roleLabel}
                      </span>
                    </div>
                  </div>

                  {/* Cloud Sync Button */}
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    disabled={!isOnline || isSyncing}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      !isOnline
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        : pendingSyncCount > 0
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {!isOnline ? (
                        <CloudOff className="w-4 h-4" />
                      ) : isSyncing ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Cloud className="w-4 h-4" />
                      )}
                      {!isOnline
                        ? `Offline (${pendingSyncCount})`
                        : isSyncing
                        ? 'Syncing...'
                        : pendingSyncCount > 0
                        ? `Sync Now (${pendingSyncCount})`
                        : lastSyncLabel
                        ? `Synced · ${lastSyncLabel}`
                        : 'Cloud Synced'}
                    </span>
                    <span className="text-[10px] opacity-75">Tap</span>
                  </button>

                  {/* Theme Switch Row */}
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      {theme === 'dark' ? (
                        <Sun className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Moon className="w-4 h-4 text-blue-600" />
                      )}
                      {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                    </span>
                  </button>

                  <div>
                    <PWAInstallButton compact />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      void signOut();
                    }}
                    className="w-full min-h-[40px] flex items-center justify-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Desktop Quick Section Strip (gives large screens effortless 1-click access to secondary sections too) */}
      <div className="hidden md:block max-w-6xl w-full mx-auto px-6 pt-3">
        <div className="flex items-center justify-between gap-3 overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 hover:text-blue-600'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={!isOnline || isSyncing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-blue-300 shrink-0"
          >
            {!isOnline ? (
              <CloudOff className="w-3.5 h-3.5 text-amber-600" />
            ) : isSyncing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
            ) : (
              <Cloud className="w-3.5 h-3.5 text-emerald-600" />
            )}
            <span>
              {!isOnline
                ? `Offline${pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}`
                : isSyncing
                ? 'Syncing...'
                : pendingSyncCount > 0
                ? `Sync (${pendingSyncCount})`
                : lastSyncLabel
                ? `Synced ${lastSyncLabel}`
                : 'Synced'}
            </span>
          </button>
        </div>
      </div>

      {/* Sync Conflict Alert (only if real conflicts exist) */}
      {conflicts.length > 0 && role === 'SUPER_ADMIN' && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
            <span className="flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              {conflicts.length} cloud synchronization conflict(s) need review.
            </span>
            <button
              type="button"
              onClick={() => navigateTo('admins')}
              className="font-bold underline whitespace-nowrap"
            >
              Review
            </button>
          </div>
        </div>
      )}

      {/* Recoverable Entries Banner (restores missing advances/attendance from activity logs and pushes to cloud) */}
      {recoverableEntries.length > 0 && (role === 'SUPER_ADMIN' || role === 'ACCOUNTS_ADMIN') && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-2xl p-3.5 sm:p-4 text-xs text-slate-800 dark:text-slate-100 space-y-3 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white">
                    {recoverableEntries.length} missing entr{recoverableEntries.length === 1 ? 'y' : 'ies'} found in activity history
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    {(() => {
                      const advs = recoverableEntries.filter((e) => e.type === 'advance');
                      const atts = recoverableEntries.filter((e) => e.type === 'attendance');
                      const advSum = advs.reduce((s, e) => s + (e.amount || 0), 0);
                      const bits: string[] = [];
                      if (advs.length > 0) bits.push(`${advs.length} salary advance(s) totaling ₹${advSum.toLocaleString('en-IN')}`);
                      if (atts.length > 0) bits.push(`${atts.length} attendance record(s)`);
                      return `${bits.join(' and ')} can be restored and synced to Cloud Firestore.`;
                    })()}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setRecoveryExpanded((v) => !v)}
                  className="px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 font-semibold"
                >
                  {recoveryExpanded ? 'Hide Details' : 'Review'}
                </button>
                <button
                  type="button"
                  disabled={restoringEntries || selectedRecoveryIds.length === 0}
                  onClick={async () => {
                    setRestoringEntries(true);
                    try {
                      await restoreMissingEntries(selectedRecoveryIds);
                      setRecoveryExpanded(false);
                    } finally {
                      setRestoringEntries(false);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-[#0062E6] hover:bg-blue-700 text-white font-bold disabled:opacity-50"
                >
                  {restoringEntries ? 'Restoring & Syncing...' : 'Restore & Sync to Cloud'}
                </button>
                <button
                  type="button"
                  disabled={restoringEntries}
                  onClick={() => dismissRecoverableEntries()}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  title="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {recoveryExpanded && (
              <div className="border-t border-blue-200/70 dark:border-blue-800/70 pt-2.5 max-h-60 overflow-y-auto space-y-1.5">
                {recoverableEntries.map((entry) => {
                  const checked = selectedRecoveryIds.includes(entry.id);
                  return (
                    <label
                      key={entry.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedRecoveryIds((prev) => Array.from(new Set([...prev, entry.id])));
                            } else {
                              setSelectedRecoveryIds((prev) => prev.filter((id) => id !== entry.id));
                            }
                          }}
                          className="w-4 h-4 accent-[#0062E6] rounded"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {entry.employeeName}{' '}
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              · {formatDateDDMMYYYY(entry.date)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {entry.summary}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-xs shrink-0 text-blue-700 dark:text-blue-300">
                        {entry.type === 'advance'
                          ? `₹${(entry.amount || 0).toLocaleString('en-IN')}`
                          : (entry.status || '').replace('_', ' ').toUpperCase()}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-24 md:pb-24">
        {children}
      </main>

      {/* 10. Signature Colorful Bottom Navigation Bar (Home, Attendance, Employees, Payroll, Reports) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
        aria-label="Bottom navigation"
      >
        <div className="max-w-3xl mx-auto px-2 sm:px-4 h-[68px] grid grid-cols-5 items-center gap-1">
          {bottomNavTabs.map((tabId) => {
            const item = navItems.find((n) => n.id === tabId);
            if (!item) return null;
            const Icon = item.icon;
            const isActive =
              item.id === 'more'
                ? moreGroupTabs.includes(activeTab)
                : activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-2xl min-h-[50px] transition-all active:scale-95 ${
                  isActive
                    ? 'bg-gradient-to-r from-[#1D8DFF] to-[#0062E6] text-white shadow-[0_4px_14px_rgba(0,98,230,0.35)] font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 font-medium'
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'text-white' : ''}`} />
                <span className="text-[11px] mt-0.5 leading-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Slide-Over Hamburger Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="w-80 max-w-[85vw] bg-white dark:bg-slate-900 h-full flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Blue Drawer Header */}
            <div className="bg-gradient-to-br from-[#0062E6] to-[#1E8EFF] text-white p-5 pb-6">
              <div className="flex items-center justify-between mb-4">
                <span className="font-display font-bold text-sm opacity-90">Menu</span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <img
                  src={adminMascotImg}
                  alt="Admin"
                  className="w-12 h-12 rounded-full ring-2 ring-white/80 object-cover bg-yellow-200"
                />
                <div className="min-w-0">
                  <div className="font-display font-bold text-base truncate">
                    {currentUserProfile?.displayName || 'Administrator'}
                  </div>
                  <div className="text-xs text-blue-100 truncate">
                    {roleLabel} · {settings.businessName}
                  </div>
                </div>
              </div>
            </div>

            {/* All App Modules */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      navigateTo(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-sm font-semibold transition-all ${
                      isActive
                        ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-white/20 text-white' : item.tint
                      }`}
                    >
                      <Icon className="w-4.5 h-4.5" />
                    </span>
                    <span className="flex-1 text-left truncate">{item.label}</span>
                    {item.id === 'admins' && conflicts.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                        {conflicts.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Drawer Footer: Theme, Sync & Sign Out */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-600" />}
                  {theme === 'dark' ? 'Light' : 'Dark'}
                </button>
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={!isOnline || isSyncing}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-xs font-bold text-blue-700 dark:text-blue-300"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  {isSyncing ? 'Syncing' : 'Sync'}
                </button>
              </div>
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  void signOut();
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-sm font-bold"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-start justify-center p-4 pt-16 sm:pt-24"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl overflow-hidden animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
              <Search className="w-5 h-5 text-blue-600 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employee name, ID, department, or page..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 max-h-[65vh] overflow-y-auto space-y-4">
              {searchResults.employees.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Employees
                  </div>
                  <div className="space-y-1">
                    {searchResults.employees.map((emp) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigateTo('employees', { employeeSearch: emp.fullName });
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl hover:bg-blue-50/70 dark:hover:bg-slate-800 text-left transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {emp.fullName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {emp.employeeCode} · {emp.department} · Joined {formatDateDDMMYYYY(emp.joiningDate)}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                          View
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.actions.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Quick Jump
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {searchResults.actions.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigateTo(item.id);
                          }}
                          className="flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-left text-xs font-bold transition-colors"
                        >
                          <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {searchResults.employees.length === 0 && searchResults.actions.length === 0 && (
                <div className="py-8 text-center text-sm text-slate-500">
                  No results found for &ldquo;{searchQuery}&rdquo;
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-start gap-2.5 p-3.5 rounded-2xl border shadow-lg text-xs font-semibold ${
                toast.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-slate-900 border-slate-800 text-white'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  toast.type === 'error' ? 'text-rose-600' : 'text-emerald-400'
                }`}
              />
              <span className="flex-1 leading-relaxed">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="opacity-70 hover:opacity-100"
                aria-label="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
