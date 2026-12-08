import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarOff,
  Check,
  ChevronRight,
  Clock,
  Coins,
  Crosshair,
  Database,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Timer,
  Trash2,
  Umbrella,
  Upload,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  BusinessSettings,
  Employee,
  EndOfMonthPolicy,
  MedicalLeavePayMode,
  PayrollCycleMode,
  SalaryCalculationMethod,
} from '../types/models';
import { computeShiftDurationHours, formatDateDDMMYYYY } from '../utils/calculations';
import { PWAInstallButton } from './PWAInstallButton';
import { OvertimeConfigPanel } from './settings/OvertimeConfigPanel';

type SettingsSectionId =
  | 'profile'
  | 'timings'
  | 'grace_overtime'
  | 'overtime_config'
  | 'security'
  | 'gps_locations'
  | 'payroll_policy'
  | 'weekly_offs'
  | 'holidays'
  | 'data_reset';

const WEEKDAYS = [
  { idx: 0, short: 'Sun', full: 'Sunday' },
  { idx: 1, short: 'Mon', full: 'Monday' },
  { idx: 2, short: 'Tue', full: 'Tuesday' },
  { idx: 3, short: 'Wed', full: 'Wednesday' },
  { idx: 4, short: 'Thu', full: 'Thursday' },
  { idx: 5, short: 'Fri', full: 'Friday' },
  { idx: 6, short: 'Sat', full: 'Saturday' },
];

export const SettingsView: React.FC = () => {
  const {
    settings,
    role,
    employees,
    attendance,
    corrections,
    leaves,
    payrolls,
    salaryPayments,
    advances,
    can,
    isSyncing,
    saveSettings,
    saveEmployee,
    pushDeviceDataToCloud,
    exportBackupJson,
    importBackupJson,
    clearAttendanceAndSalaryEntries,
    notify,
  } = useApp();
  const canEdit = can('manage_settings');
  const canEditRates = can('manage_employees');
  const isSuperAdmin = role === 'SUPER_ADMIN';

  const [form, setForm] = useState<BusinessSettings>(settings);
  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null);
  const [saving, setSaving] = useState(false);
  const [newShiftName, setNewShiftName] = useState('');
  const [newShiftStart, setNewShiftStart] = useState('09:00');
  const [newShiftEnd, setNewShiftEnd] = useState('18:00');
  const [newShiftNight, setNewShiftNight] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  // Per-employee hourly overtime rate drafts (keyed by employee ID)
  const [otDraftRates, setOtDraftRates] = useState<Record<string, string>>({});
  const [savingOtRates, setSavingOtRates] = useState(false);

  const [newLocName, setNewLocName] = useState('');
  const [newLocLat, setNewLocLat] = useState('');
  const [newLocLng, setNewLocLng] = useState('');
  const [newLocRadius, setNewLocRadius] = useState(150);

  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');

  const [resetAttendanceOpt, setResetAttendanceOpt] = useState(true);
  const [resetSalaryOpt, setResetSalaryOpt] = useState(true);
  const [resetLeavesOpt, setResetLeavesOpt] = useState(true);
  const [resetAdvancesOpt, setResetAdvancesOpt] = useState(false);
  const [confirmResetStep, setConfirmResetStep] = useState(false);
  const [resettingEntries, setResettingEntries] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const parseSafeHourlyRate = (raw: string | undefined, fallback = 0): number => {
    if (raw === undefined || raw.trim() === '') return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(100000, Math.round(n * 100) / 100);
  };

  const dirtyOtEmployeeIds = useMemo(() => {
    const ids: string[] = [];
    for (const emp of employees) {
      if (otDraftRates[emp.id] === undefined) continue;
      const nextVal = parseSafeHourlyRate(otDraftRates[emp.id], 0);
      const currVal = Math.round((Number(emp.overtimeRatePerHour) || 0) * 100) / 100;
      if (nextVal !== currVal) {
        ids.push(emp.id);
      }
    }
    return ids;
  }, [employees, otDraftRates]);

  const hasUnsavedChanges = useMemo(() => {
    if (dirtyOtEmployeeIds.length > 0) return true;
    try {
      return JSON.stringify(form) !== JSON.stringify(settings);
    } catch {
      return false;
    }
  }, [form, settings, dirtyOtEmployeeIds.length]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 160, 160);
        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > 240000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82).slice(0, 240000);
        }
        setForm((prev) => ({ ...prev, businessLogoUrl: dataUrl }));
        notify('Logo updated. Tap "Save Business Configuration" to persist.', 'info');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const captureCurrentGpsForLocation = () => {
    if (!navigator.geolocation) {
      notify('Geolocation unavailable on this device.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNewLocLat(pos.coords.latitude.toFixed(6));
        setNewLocLng(pos.coords.longitude.toFixed(6));
        notify('Captured current GPS coordinates.');
      },
      (err) => notify(`GPS error: ${err.message}`, 'error'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const addLocation = () => {
    const lat = Number(newLocLat);
    const lng = Number(newLocLng);
    if (!newLocName.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      notify('Enter a valid location name, latitude, and longitude.', 'error');
      return;
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      notify('Latitude must be between -90 and 90, and longitude between -180 and 180.', 'error');
      return;
    }
    if (form.workplaceLocations.length >= 10) {
      notify('Maximum 10 workplace locations allowed.', 'error');
      return;
    }
    setForm((prev) => ({
      ...prev,
      workplaceLocations: [
        ...prev.workplaceLocations,
        {
          id: `loc_${Date.now()}`,
          name: newLocName.trim(),
          latitude: lat,
          longitude: lng,
          radiusMeters: Math.max(20, Number(newLocRadius) || 150),
        },
      ],
    }));
    setNewLocName('');
    setNewLocLat('');
    setNewLocLng('');
    notify('Workplace location added. Save configuration to sync.', 'info');
  };

  const addHoliday = () => {
    if (!newHolidayDate || !newHolidayName.trim()) {
      notify('Select a date and enter a holiday name.', 'error');
      return;
    }
    if (form.publicHolidays.length >= 30) {
      notify('Maximum 30 public holidays allowed.', 'error');
      return;
    }
    if (form.publicHolidays.some((h) => h.date === newHolidayDate && h.name === newHolidayName.trim())) {
      notify('This public holiday is already added.', 'info');
      return;
    }
    setForm((prev) => ({
      ...prev,
      publicHolidays: [
        ...prev.publicHolidays,
        { date: newHolidayDate, name: newHolidayName.trim() },
      ].sort((a, b) => a.date.localeCompare(b.date)),
    }));
    setNewHolidayDate('');
    setNewHolidayName('');
    notify('Public holiday added. Save configuration to sync.', 'info');
  };

  const toggleWeeklyOff = (dayIdx: number) => {
    setForm((prev) => {
      const exists = prev.weeklyOffDays.includes(dayIdx);
      return {
        ...prev,
        weeklyOffDays: exists
          ? prev.weeklyOffDays.filter((d) => d !== dayIdx)
          : [...prev.weeklyOffDays, dayIdx].sort(),
      };
    });
  };

  const saveSingleEmployeeOvertimeRate = async (emp: Employee) => {
    if (!canEditRates) return;
    const nextRate = parseSafeHourlyRate(otDraftRates[emp.id], emp.overtimeRatePerHour || 0);
    await saveEmployee({ ...emp, overtimeRatePerHour: nextRate }, false);
    setOtDraftRates((prev) => {
      const next = { ...prev };
      delete next[emp.id];
      return next;
    });
  };

  const saveAllDirtyOvertimeRates = async () => {
    if (!canEditRates || dirtyOtEmployeeIds.length === 0 || savingOtRates) return;
    setSavingOtRates(true);
    try {
      const targets = employees.filter((e) => dirtyOtEmployeeIds.includes(e.id));
      for (const emp of targets) {
        const nextRate = parseSafeHourlyRate(otDraftRates[emp.id], emp.overtimeRatePerHour || 0);
        await saveEmployee({ ...emp, overtimeRatePerHour: nextRate }, false);
      }
      setOtDraftRates((prev) => {
        const next = { ...prev };
        for (const emp of targets) delete next[emp.id];
        return next;
      });
      if (targets.length > 1) {
        notify(`Saved hourly overtime rates for ${targets.length} employees.`, 'success');
      }
    } finally {
      setSavingOtRates(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEdit || saving) return;
    if (!form.businessName.trim()) {
      notify('Business Name is required.', 'error');
      setActiveSection('profile');
      return;
    }
    setSaving(true);
    try {
      await saveSettings({
        ...form,
        businessName: form.businessName.trim(),
        officeAddress: form.officeAddress.trim(),
        perfectAttendanceBonusAmount: Math.min(
          50000,
          Math.max(0, Math.round(Number(form.perfectAttendanceBonusAmount ?? 500) || 0))
        ),
        advanceRiskThresholdPct: Math.min(
          100,
          Math.max(10, Math.round(Number(form.advanceRiskThresholdPct ?? 40) || 40))
        ),
        pfEnabled: Boolean(form.pfEnabled),
        pfEmployeeRatePct: Math.min(25, Math.max(0, Number(form.pfEmployeeRatePct ?? 12) || 0)),
        pfEmployerRatePct: Math.min(25, Math.max(0, Number(form.pfEmployerRatePct ?? 12) || 0)),
        pfWageCeiling: Math.min(100000, Math.max(0, Math.round(Number(form.pfWageCeiling ?? 15000) || 0))),
        esiEnabled: Boolean(form.esiEnabled),
        esiEmployeeRatePct: Math.min(10, Math.max(0, Number(form.esiEmployeeRatePct ?? 0.75) || 0)),
        esiEmployerRatePct: Math.min(15, Math.max(0, Number(form.esiEmployerRatePct ?? 3.25) || 0)),
        esiWageCeiling: Math.min(100000, Math.max(0, Math.round(Number(form.esiWageCeiling ?? 21000) || 0))),
        defaultNoticePeriodDays: Math.min(
          180,
          Math.max(0, Math.round(Number(form.defaultNoticePeriodDays ?? 30) || 0))
        ),
      });
      if (canEditRates && dirtyOtEmployeeIds.length > 0) {
        await saveAllDirtyOvertimeRates();
      }
    } finally {
      setSaving(false);
    }
  };

  const activeCustomOtSummary = useMemo(() => {
    if (!form.overtimeEnabled) return 'OT Disabled';
    const active = employees.filter((e) => e.status === 'active');
    const customCount = active.filter((e) => (Number(e.overtimeRatePerHour) || 0) > 0).length;
    return `${customCount}/${active.length} custom rates`;
  }, [employees, form.overtimeEnabled]);

  const weeklyOffSummary = useMemo(() => {
    if (form.weeklyOffDays.length === 0) return 'No weekly off set';
    return form.weeklyOffDays
      .map((idx) => WEEKDAYS.find((w) => w.idx === idx)?.short || '')
      .filter(Boolean)
      .join(', ');
  }, [form.weeklyOffDays]);

  const sections: {
    id: SettingsSectionId;
    title: string;
    subtitle: string;
    badge: string;
    iconBg: string;
    iconColor: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'profile',
      title: 'Business Profile & Branding',
      subtitle: 'Company details, address, logo',
      badge: form.businessName || 'Configure',
      iconBg: 'bg-[#E6F2FF] dark:bg-blue-950/70',
      iconColor: 'text-[#1A85FF] dark:text-blue-400',
      icon: Building2,
    },
    {
      id: 'timings',
      title: 'Work Timings & Shifts',
      subtitle: 'Shift timings, half-day & full-day hours',
      badge: `${form.workStartTime} – ${form.workEndTime}`,
      iconBg: 'bg-[#FFF5D6] dark:bg-amber-950/70',
      iconColor: 'text-[#D97706] dark:text-amber-400',
      icon: Clock,
    },
    {
      id: 'grace_overtime',
      title: 'Grace Period & Overtime',
      subtitle: 'Late arrival grace minutes & OT rules',
      badge: `${form.gracePeriodMinutes}m · ${form.overtimeEnabled ? `${form.overtimeMultiplier}× OT` : 'OT Off'}`,
      iconBg: 'bg-[#FFEDD5] dark:bg-orange-950/70',
      iconColor: 'text-[#EA580C] dark:text-orange-400',
      icon: Timer,
    },
    {
      id: 'overtime_config',
      title: 'Overtime Configuration',
      subtitle: 'Define hourly overtime pay rates per employee',
      badge: activeCustomOtSummary,
      iconBg: 'bg-[#DCFCE7] dark:bg-emerald-950/70',
      iconColor: 'text-[#16A34A] dark:text-emerald-400',
      icon: Coins,
    },
    {
      id: 'security',
      title: 'Attendance Security',
      subtitle: 'QR rotation secret, GPS & device rules',
      badge: `${form.defaultRadiusMeters}m radius`,
      iconBg: 'bg-[#F0E8FF] dark:bg-purple-950/70',
      iconColor: 'text-[#7C3AED] dark:text-purple-400',
      icon: ShieldCheck,
    },
    {
      id: 'gps_locations',
      title: 'Workplace Locations (GPS)',
      subtitle: 'Add & manage geofenced locations',
      badge: `${form.workplaceLocations.length} site${form.workplaceLocations.length === 1 ? '' : 's'}`,
      iconBg: 'bg-[#E4F3FF] dark:bg-sky-950/70',
      iconColor: 'text-[#0284C7] dark:text-sky-400',
      icon: MapPin,
    },
    {
      id: 'payroll_policy',
      title: 'Payroll Policy & PF / ESI',
      subtitle: 'Salary cycle, calculation, PF & ESI compliance',
      badge: [
        form.payrollCycleMode === 'fixed_day' ? `Day ${form.payrollCycleDay}` : 'Joining Date',
        form.pfEnabled ? 'PF' : '',
        form.esiEnabled ? 'ESI' : '',
      ]
        .filter(Boolean)
        .join(' · '),
      iconBg: 'bg-[#FEF3C7] dark:bg-yellow-950/70',
      iconColor: 'text-[#CA8A04] dark:text-yellow-400',
      icon: Wallet,
    },
    {
      id: 'weekly_offs',
      title: 'Weekly Offs',
      subtitle: 'Set weekly off days & shift offs',
      badge: weeklyOffSummary,
      iconBg: 'bg-[#FFE8EE] dark:bg-rose-950/70',
      iconColor: 'text-[#E11D48] dark:text-rose-400',
      icon: CalendarOff,
    },
    {
      id: 'holidays',
      title: 'Public Holidays',
      subtitle: 'Add company holiday calendar',
      badge: `${form.publicHolidays.length} holiday${form.publicHolidays.length === 1 ? '' : 's'}`,
      iconBg: 'bg-[#FFF3CC] dark:bg-amber-950/70',
      iconColor: 'text-[#D97706] dark:text-amber-400',
      icon: Umbrella,
    },
    ...(isSuperAdmin
      ? [
          {
            id: 'data_reset' as SettingsSectionId,
            title: 'Reset Attendance & Salary Entries',
            subtitle: 'Clear attendance & payroll entries while keeping employees',
            badge: `${attendance.length + payrolls.length + salaryPayments.length} entries`,
            iconBg: 'bg-[#FFE8EE] dark:bg-rose-950/70',
            iconColor: 'text-[#E11D48] dark:text-rose-400',
            icon: RotateCcw,
          },
        ]
      : []),
  ];

  const activeMeta = sections.find((s) => s.id === activeSection) || null;

  return (
    <form onSubmit={handleSave} className="max-w-3xl mx-auto space-y-4 pb-6">
      {/* Main Header or Sub-Screen Back Header */}
      {!activeSection ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_3px_12px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
              <Settings className="w-6 h-6 text-[#1A85FF] dark:text-blue-400" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#0F1F3D] dark:text-white tracking-tight leading-tight">
                Business Configuration
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                Manage company, shift, GPS, payroll &amp; policies
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && canEdit && (
              <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                Unsaved changes
              </span>
            )}
            <PWAInstallButton alwaysShowGuide />
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveSection(null)}
            className="inline-flex items-center gap-2.5 text-[#0F1F3D] dark:text-white font-display font-extrabold text-base sm:text-lg hover:text-[#0062E6] transition-colors min-h-[42px]"
          >
            <span className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shadow-2xs">
              <ArrowLeft className="w-4 h-4" />
            </span>
            <span className="truncate">{activeMeta?.title}</span>
          </button>

          {hasUnsavedChanges && canEdit && (
            <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-bold shrink-0">
              Unsaved
            </span>
          )}
        </div>
      )}

      {/* VIEW 1: SETTINGS DASHBOARD CARDS */}
      {!activeSection && (
        <div className="space-y-2.5">
          {sections.map((sec) => {
            const Icon = sec.icon;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl px-3.5 py-3 sm:px-4 sm:py-3.5 shadow-[0_3px_12px_rgba(15,23,42,0.04)] hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-[0_6px_18px_rgba(15,23,42,0.07)] flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] min-h-[70px]"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${sec.iconBg}`}
                  >
                    <Icon className={`w-5 h-5 ${sec.iconColor}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-extrabold text-[14px] sm:text-[15px] text-[#0F1F3D] dark:text-white leading-snug truncate">
                      {sec.title}
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                      {sec.subtitle}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden sm:inline-block px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 max-w-[140px] truncate">
                    {sec.badge}
                  </span>
                  <ChevronRight className="w-5 h-5 text-[#0F2C59] dark:text-slate-400 shrink-0" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* VIEW 2: OPENED SECTION SCREEN */}
      {activeSection === 'profile' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
          <div className="flex items-center gap-4">
            {form.businessLogoUrl ? (
              <img
                src={form.businessLogoUrl}
                alt="Business logo"
                className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#E6F2FF] dark:bg-blue-950/60 text-[#1A85FF] flex items-center justify-center shrink-0">
                <Building2 className="w-7 h-7" />
              </div>
            )}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#0F1F3D] dark:text-white">Business Logo</div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-xs font-bold text-[#0062E6] dark:text-blue-300 hover:bg-blue-100">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Logo
                  <input
                    type="file"
                    accept="image/*"
                    disabled={!canEdit}
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {form.businessLogoUrl && canEdit && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, businessLogoUrl: '' }))}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3.5 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Business Name *
              </label>
              <input
                type="text"
                required
                disabled={!canEdit}
                maxLength={120}
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Office Address (printed on PDF Payslips &amp; Receipts)
              </label>
              <textarea
                rows={3}
                disabled={!canEdit}
                maxLength={300}
                value={form.officeAddress}
                onChange={(e) => setForm({ ...form, officeAddress: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Contact Phone
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={30}
                  value={form.contactPhone || ''}
                  onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Contact Email
                </label>
                <input
                  type="email"
                  disabled={!canEdit}
                  maxLength={120}
                  value={form.contactEmail || ''}
                  onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                  placeholder="office@jaingases.in"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  GSTIN / Reg. Number
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={30}
                  value={form.gstNumber || ''}
                  onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })}
                  placeholder="Optional GSTIN"
                  className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSection === 'timings' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#EFF6FF] dark:bg-blue-950/50 border border-blue-100 dark:border-blue-800/70 flex items-center justify-between">
            <span className="font-bold text-[#0F3D7A] dark:text-blue-200">Scheduled Shift Duration</span>
            <span className="font-mono font-extrabold text-sm text-[#0062E6] dark:text-blue-300">
              {computeShiftDurationHours(form.workStartTime, form.workEndTime) ?? 0} Hours / Day
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Default Shift Start
              </label>
              <input
                type="time"
                disabled={!canEdit}
                value={form.workStartTime}
                onChange={(e) => setForm({ ...form, workStartTime: e.target.value })}
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Default Shift End
              </label>
              <input
                type="time"
                disabled={!canEdit}
                value={form.workEndTime}
                onChange={(e) => setForm({ ...form, workEndTime: e.target.value })}
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Half-Day Threshold (Hours)
              </label>
              <input
                type="number"
                step={0.5}
                min={1}
                max={12}
                disabled={!canEdit}
                value={form.halfDayHoursThreshold}
                onChange={(e) => setForm({ ...form, halfDayHoursThreshold: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Full-Day Threshold (Hours)
              </label>
              <input
                type="number"
                step={0.5}
                min={1}
                max={16}
                disabled={!canEdit}
                value={form.fullDayHoursThreshold}
                onChange={(e) => setForm({ ...form, fullDayHoursThreshold: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Named Multi-Shift Templates (Section 15) */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white">
              Named Shift Templates
            </div>
            {(form.shiftTemplates || []).length > 0 && (
              <div className="space-y-1.5">
                {(form.shiftTemplates || []).map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700"
                  >
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white">{st.name}</span>{' '}
                      <span className="font-mono text-slate-500">
                        {st.startTime} – {st.endTime} ({st.workingHours}h){st.isNightShift ? ' · Night' : ''}
                      </span>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            shiftTemplates: (form.shiftTemplates || []).filter((x) => x.id !== st.id),
                          })
                        }
                        className="text-rose-600 hover:underline font-bold"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canEdit && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                <input
                  type="text"
                  value={newShiftName}
                  onChange={(e) => setNewShiftName(e.target.value)}
                  placeholder="Shift name (e.g. Morning)"
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <input
                  type="time"
                  value={newShiftStart}
                  onChange={(e) => setNewShiftStart(e.target.value)}
                  className="px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <input
                  type="time"
                  value={newShiftEnd}
                  onChange={(e) => setNewShiftEnd(e.target.value)}
                  className="px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newShiftName.trim()) return;
                    const hrs = computeShiftDurationHours(newShiftStart, newShiftEnd) || 9;
                    const tpl = {
                      id: `shift_${Date.now()}`,
                      name: newShiftName.trim(),
                      startTime: newShiftStart,
                      endTime: newShiftEnd,
                      workingHours: hrs,
                      graceMinutes: form.gracePeriodMinutes || 15,
                      isNightShift: newShiftNight,
                    };
                    setForm({ ...form, shiftTemplates: [...(form.shiftTemplates || []), tpl] });
                    setNewShiftName('');
                    setNewShiftNight(false);
                  }}
                  className="px-3 py-2 rounded-xl bg-blue-600 text-white font-bold"
                >
                  + Add Shift
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSection === 'grace_overtime' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Late Arrival Grace Period (Minutes)
            </label>
            <input
              type="number"
              min={0}
              max={180}
              disabled={!canEdit}
              value={form.gracePeriodMinutes}
              onChange={(e) => setForm({ ...form, gracePeriodMinutes: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Employees checking in after shift start + {form.gracePeriodMinutes} minutes are automatically marked as Late.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Overtime Calculation
              </label>
              <select
                disabled={!canEdit}
                value={form.overtimeEnabled ? 'yes' : 'no'}
                onChange={(e) => setForm({ ...form, overtimeEnabled: e.target.value === 'yes' })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="yes">Enabled</option>
                <option value="no">Disabled</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Overtime Multiplier (e.g., 1.5×)
              </label>
              <input
                type="number"
                step={0.1}
                min={1}
                max={5}
                disabled={!canEdit || !form.overtimeEnabled}
                value={form.overtimeMultiplier}
                onChange={(e) => setForm({ ...form, overtimeMultiplier: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>
          </div>
        </div>
      )}

      {activeSection === 'overtime_config' && (
        <OvertimeConfigPanel
          employees={employees}
          settingsForm={form}
          onChangeSettings={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          draftRates={otDraftRates}
          onChangeDraftRate={(employeeId, rawValue) =>
            setOtDraftRates((prev) => ({ ...prev, [employeeId]: rawValue }))
          }
          onBulkStageRates={(updates) =>
            setOtDraftRates((prev) => ({ ...prev, ...updates }))
          }
          onSaveSingleEmployeeRate={saveSingleEmployeeOvertimeRate}
          onSaveAllDirtyRates={saveAllDirtyOvertimeRates}
          onDiscardDirtyRates={() => setOtDraftRates({})}
          canEditSettings={canEdit}
          canEditRates={canEditRates}
          savingRates={savingOtRates}
          dirtyEmployeeIds={dirtyOtEmployeeIds}
        />
      )}

      {activeSection === 'security' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Daily Rotating QR Secret Key
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                disabled={!canEdit}
                maxLength={64}
                value={form.qrRotationSecret}
                onChange={(e) => setForm({ ...form, qrRotationSecret: e.target.value })}
                className="flex-1 px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setForm({
                      ...form,
                      qrRotationSecret: `JAIN-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
                    });
                    notify('Generated new QR rotation secret. Save configuration to activate.', 'info');
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 font-bold inline-flex items-center gap-1.5 shrink-0"
                  title="Rotate Secret"
                >
                  <RefreshCw className="w-4 h-4" />
                  Rotate
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Combined with today&apos;s date to generate a tamper-proof daily QR code that expires automatically at midnight.
            </p>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Default GPS Geofence Radius (Meters)
            </label>
            <input
              type="number"
              min={20}
              max={50000}
              disabled={!canEdit}
              value={form.defaultRadiusMeters}
              onChange={(e) => setForm({ ...form, defaultRadiusMeters: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              GPS punches outside configured workplace geofences are automatically blocked and flagged.
            </p>
          </div>
        </div>
      )}

      {activeSection === 'gps_locations' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 text-xs">
          <div className="space-y-2.5">
            {form.workplaceLocations.length === 0 ? (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 text-center text-slate-500 dark:text-slate-400">
                No approved workplace GPS locations added yet.
              </div>
            ) : (
              form.workplaceLocations.map((loc) => (
                <div
                  key={loc.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-100/90 dark:bg-blue-950/70 text-[#1A85FF] flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#0F1F3D] dark:text-white truncate">
                        {loc.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2.5 py-1 rounded-full bg-[#DDFCE6] dark:bg-emerald-950/70 text-[#117A37] dark:text-emerald-300 font-bold text-[11px] tabular-nums">
                      Radius: {loc.radiusMeters} m
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            workplaceLocations: prev.workplaceLocations.filter((l) => l.id !== loc.id),
                          }))
                        }
                        aria-label={`Remove ${loc.name}`}
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {canEdit && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="font-bold text-[#0F1F3D] dark:text-white">Add Approved Workplace</div>
              <input
                type="text"
                placeholder="Location Name (e.g., Head Office – Ring Road)"
                value={newLocName}
                onChange={(e) => setNewLocName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="Latitude"
                  value={newLocLat}
                  onChange={(e) => setNewLocLat(e.target.value)}
                  className="px-3 py-2.5 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  placeholder="Longitude"
                  value={newLocLng}
                  onChange={(e) => setNewLocLng(e.target.value)}
                  className="px-3 py-2.5 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min={20}
                  max={50000}
                  placeholder="Radius (m)"
                  value={newLocRadius}
                  onChange={(e) => setNewLocRadius(Number(e.target.value))}
                  className="px-3 py-2.5 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={captureCurrentGpsForLocation}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 text-[#0062E6] dark:text-blue-300 font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Crosshair className="w-4 h-4" />
                  Use Current GPS
                </button>
                <button
                  type="button"
                  onClick={addLocation}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white font-bold inline-flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  Add Location
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSection === 'payroll_policy' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Payroll Cycle Mode
              </label>
              <select
                disabled={!canEdit}
                value={form.payrollCycleMode || 'joining_date'}
                onChange={(e) =>
                  setForm({ ...form, payrollCycleMode: e.target.value as PayrollCycleMode })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="joining_date">Individual Joining-Date Cycle (Default)</option>
                <option value="fixed_day">Fixed Monthly Cycle Day</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Month-End Date Policy (29/30/31)
              </label>
              <select
                disabled={!canEdit}
                value={form.endOfMonthPolicy || 'clamp_to_month_end'}
                onChange={(e) =>
                  setForm({ ...form, endOfMonthPolicy: e.target.value as EndOfMonthPolicy })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="clamp_to_month_end">Clamp to Month End (Default)</option>
                <option value="roll_to_first_next_month">Roll to 1st of Next Month</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {form.payrollCycleMode === 'fixed_day'
                  ? 'Fixed Payroll Cycle Day (1–28)'
                  : 'Fallback Cycle Day (Fixed Mode Only)'}
              </label>
              <input
                type="number"
                min={1}
                max={28}
                disabled={!canEdit || (form.payrollCycleMode || 'joining_date') !== 'fixed_day'}
                value={form.payrollCycleDay}
                onChange={(e) => setForm({ ...form, payrollCycleDay: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Salary Calculation Method
              </label>
              <select
                disabled={!canEdit}
                value={form.salaryCalculationMethod}
                onChange={(e) =>
                  setForm({ ...form, salaryCalculationMethod: e.target.value as SalaryCalculationMethod })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="calendar_days">Calendar Days (Cycle Length)</option>
                <option value="working_days">Working Days (Excl. Weekly Offs)</option>
                <option value="fixed_30">Fixed 30-Day Standard Month</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Medical Leave Salary Policy
              </label>
              <select
                disabled={!canEdit}
                value={form.medicalLeavePayMode || 'paid'}
                onChange={(e) =>
                  setForm({
                    ...form,
                    medicalLeavePayMode: e.target.value as MedicalLeavePayMode,
                  })
                }
                className="w-full px-3.5 py-2.5 text-sm border border-teal-200 dark:border-teal-800 rounded-xl bg-[#F2FEFC] dark:bg-teal-950/30 text-slate-900 dark:text-white font-semibold"
              >
                <option value="paid">Full Paid (100% Daily Pay — No Deduction)</option>
                <option value="half_paid">Half Paid (50% Daily Pay)</option>
                <option value="unpaid">Unpaid (Loss of Pay — 0%)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Annual Medical / Sick Leave Quota (Days)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                disabled={!canEdit}
                value={form.sickLeaveQuotaPerYear}
                onChange={(e) =>
                  setForm({
                    ...form,
                    sickLeaveQuotaPerYear: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Annual Earned Leave (EL) Quota (Days)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                disabled={!canEdit}
                value={form.earnedLeaveQuotaPerYear ?? form.paidLeaveQuotaPerYear}
                onChange={(e) =>
                  setForm({
                    ...form,
                    earnedLeaveQuotaPerYear: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
              />
            </div>
            <div className="sm:col-span-2 p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/70 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block font-bold text-slate-800 dark:text-slate-100">
                    Default Resignation Notice Period (Days)
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Used to auto-calculate Date of Leaving (Last Working Day) when an employee resigns.
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={180}
                  disabled={!canEdit}
                  value={form.defaultNoticePeriodDays ?? 30}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      defaultNoticePeriodDays: Math.min(
                        180,
                        Math.max(0, Number(e.target.value) || 0)
                      ),
                    })
                  }
                  className="w-24 px-3 py-2 font-mono text-sm font-bold text-center border border-amber-300 dark:border-amber-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[15, 30, 45, 60, 90].map((days) => (
                  <button
                    key={days}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setForm({ ...form, defaultNoticePeriodDays: days })}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition ${
                      (form.defaultNoticePeriodDays ?? 30) === days
                        ? 'bg-amber-600 text-white border-transparent'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-amber-200 dark:border-amber-800'
                    }`}
                  >
                    {days === 30 ? '30 Days (1 Month)' : days === 60 ? '60 Days (2 Months)' : `${days} Days`}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={Boolean(form.leaveCarryForwardEnabled)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      leaveCarryForwardEnabled: e.target.checked,
                      maxCarryForwardDays: form.maxCarryForwardDays ?? 10,
                    })
                  }
                  className="w-4 h-4 accent-[#0062E6] rounded"
                />
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Enable Annual Leave Carry-Forward
                </span>
              </label>
              {form.leaveCarryForwardEnabled && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500">Max days:</span>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    disabled={!canEdit}
                    value={form.maxCarryForwardDays ?? 10}
                    onChange={(e) =>
                      setForm({ ...form, maxCarryForwardDays: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-20 px-2.5 py-1.5 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900"
                  />
                </div>
              )}
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Perfect Attendance Monthly Bonus (₹)
              </label>
              <input
                type="number"
                min={0}
                max={50000}
                step={50}
                disabled={!canEdit}
                value={form.perfectAttendanceBonusAmount ?? 500}
                onChange={(e) =>
                  setForm({
                    ...form,
                    perfectAttendanceBonusAmount: Math.min(
                      50000,
                      Math.max(0, Number(e.target.value) || 0)
                    ),
                  })
                }
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Suggested bonus in Dashboard &amp; Payroll for staff with zero absences and zero late arrivals this month (set 0 to disable).
              </p>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Advance Risk Alert Threshold (% of Salary)
              </label>
              <input
                type="number"
                min={10}
                max={100}
                step={5}
                disabled={!canEdit}
                value={form.advanceRiskThresholdPct ?? 40}
                onChange={(e) =>
                  setForm({
                    ...form,
                    advanceRiskThresholdPct: Math.min(
                      100,
                      Math.max(10, Number(e.target.value) || 40)
                    ),
                  })
                }
                className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Flags staff on the Payout Planner when active salary advances reach or exceed this share of monthly salary.
              </p>
            </div>
          </div>

          {/* Optional PF (EPF) & ESI (ESIC) Statutory Compliance */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
            <div>
              <h3 className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white">
                Statutory Compliance — PF (EPF) &amp; ESI (ESIC)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Off by default. Enable here and opt in eligible staff inside their Employee Profile (with UAN / ESIC IP No.) to automatically calculate PF &amp; ESI on payroll, payslips, and the monthly PF/ESI register.
              </p>
            </div>

            {/* PF (EPF) Block */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-[#0F1F3D] dark:text-white text-xs sm:text-sm">
                    Provident Fund (EPF)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Standard India EPF: 12% Employee + 12% Employer capped at ₹15,000 basic wage (rounded to nearest ₹1)
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={Boolean(form.pfEnabled)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        pfEnabled: e.target.checked,
                        pfEmployeeRatePct: form.pfEmployeeRatePct ?? 12,
                        pfEmployerRatePct: form.pfEmployerRatePct ?? 12,
                        pfWageCeiling: form.pfWageCeiling ?? 15000,
                      })
                    }
                    className="w-5 h-5 accent-[#0062E6] rounded"
                  />
                  <span className="font-bold text-xs text-[#0F1F3D] dark:text-white">
                    {form.pfEnabled ? 'Enabled' : 'Off'}
                  </span>
                </label>
              </div>

              {form.pfEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Employee PF (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      step={0.25}
                      disabled={!canEdit}
                      value={form.pfEmployeeRatePct ?? 12}
                      onChange={(e) =>
                        setForm({ ...form, pfEmployeeRatePct: Math.max(0, Math.min(25, Number(e.target.value) || 0)) })
                      }
                      className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Employer PF (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      step={0.25}
                      disabled={!canEdit}
                      value={form.pfEmployerRatePct ?? 12}
                      onChange={(e) =>
                        setForm({ ...form, pfEmployerRatePct: Math.max(0, Math.min(25, Number(e.target.value) || 0)) })
                      }
                      className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      PF Wage Ceiling (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step={500}
                      disabled={!canEdit}
                      value={form.pfWageCeiling ?? 15000}
                      onChange={(e) =>
                        setForm({ ...form, pfWageCeiling: Math.max(0, Math.min(100000, Number(e.target.value) || 0)) })
                      }
                      className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                      Set 0 for uncapped full earned basic
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* ESI (ESIC) Block */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-[#0F1F3D] dark:text-white text-xs sm:text-sm">
                    Employees&apos; State Insurance (ESIC)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Standard India ESIC: 0.75% Employee + 3.25% Employer for gross salary ≤ ₹21,000 (rounded up to next ₹1)
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={Boolean(form.esiEnabled)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        esiEnabled: e.target.checked,
                        esiEmployeeRatePct: form.esiEmployeeRatePct ?? 0.75,
                        esiEmployerRatePct: form.esiEmployerRatePct ?? 3.25,
                        esiWageCeiling: form.esiWageCeiling ?? 21000,
                      })
                    }
                    className="w-5 h-5 accent-[#0062E6] rounded"
                  />
                  <span className="font-bold text-xs text-[#0F1F3D] dark:text-white">
                    {form.esiEnabled ? 'Enabled' : 'Off'}
                  </span>
                </label>
              </div>

              {form.esiEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Employee ESI (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.05}
                      disabled={!canEdit}
                      value={form.esiEmployeeRatePct ?? 0.75}
                      onChange={(e) =>
                        setForm({ ...form, esiEmployeeRatePct: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })
                      }
                      className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Employer ESI (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      step={0.05}
                      disabled={!canEdit}
                      value={form.esiEmployerRatePct ?? 3.25}
                      onChange={(e) =>
                        setForm({ ...form, esiEmployerRatePct: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })
                      }
                      className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                      ESI Eligibility Ceiling (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step={500}
                      disabled={!canEdit}
                      value={form.esiWageCeiling ?? 21000}
                      onChange={(e) =>
                        setForm({ ...form, esiWageCeiling: Math.max(0, Math.min(100000, Number(e.target.value) || 0)) })
                      }
                      className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                      Staff earning above ceiling are automatically exempt (0 = no cap)
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Notification Preferences & Employee Self-Service Permissions (Section 15) */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-2">
              <div className="font-display font-extrabold text-xs text-[#0F1F3D] dark:text-white">
                Employee Self-Service Permissions
              </div>
              {(
                [
                  { key: 'canApplyLeave', label: 'Employees can apply for leave' },
                  { key: 'canSubmitExpense', label: 'Employees can submit expense claims' },
                  { key: 'canRequestAdvance', label: 'Employees can request salary advance' },
                  { key: 'canUpdateTasks', label: 'Employees can update assigned tasks' },
                  { key: 'canViewDocuments', label: 'Employees can access shared documents' },
                ] as const
              ).map((perm) => (
                <label key={perm.key} className="flex items-center gap-2 cursor-pointer text-[11px]">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.employeePermissions?.[perm.key] !== false}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        employeePermissions: {
                          canApplyLeave: form.employeePermissions?.canApplyLeave !== false,
                          canSubmitExpense: form.employeePermissions?.canSubmitExpense !== false,
                          canRequestAdvance: form.employeePermissions?.canRequestAdvance !== false,
                          canUpdateTasks: form.employeePermissions?.canUpdateTasks !== false,
                          canViewDocuments: form.employeePermissions?.canViewDocuments !== false,
                          [perm.key]: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-[#0062E6] rounded"
                  />
                  <span className="text-slate-700 dark:text-slate-200 font-medium">{perm.label}</span>
                </label>
              ))}
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-2">
              <div className="font-display font-extrabold text-xs text-[#0F1F3D] dark:text-white">
                Admin Alert &amp; Notification Preferences
              </div>
              {(
                [
                  { key: 'leaveAlerts', label: 'Pending leave approval alerts' },
                  { key: 'expenseAlerts', label: 'Pending expense claim alerts' },
                  { key: 'expiryAlerts', label: 'Document & license expiry alerts' },
                  { key: 'taskAlerts', label: 'Daily work task reminders' },
                  { key: 'overtimeAlerts', label: 'Overtime / extra duty review alerts' },
                ] as const
              ).map((pref) => (
                <label key={pref.key} className="flex items-center gap-2 cursor-pointer text-[11px]">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={form.notificationPrefs?.[pref.key] !== false}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        notificationPrefs: {
                          leaveAlerts: form.notificationPrefs?.leaveAlerts !== false,
                          expenseAlerts: form.notificationPrefs?.expenseAlerts !== false,
                          expiryAlerts: form.notificationPrefs?.expiryAlerts !== false,
                          taskAlerts: form.notificationPrefs?.taskAlerts !== false,
                          overtimeAlerts: form.notificationPrefs?.overtimeAlerts !== false,
                          [pref.key]: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-[#0062E6] rounded"
                  />
                  <span className="text-slate-700 dark:text-slate-200 font-medium">{pref.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong className="text-[#0F1F3D] dark:text-white">Currency &amp; Cycle Policy:</strong>{' '}
            {form.currency} (₹) · {form.dateFormat}. Individual joining-date cycles start on each employee&apos;s
            joining day with zero date gaps or overlaps between consecutive periods.
          </div>
        </div>
      )}

      {activeSection === 'weekly_offs' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 text-xs">
          <p className="text-slate-500 dark:text-slate-400">
            Select default company weekly off days. Individual employee weekly offs can also be overridden on each employee&apos;s profile.
          </p>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
            {WEEKDAYS.map((d) => {
              const selected = form.weeklyOffDays.includes(d.idx);
              return (
                <button
                  key={d.idx}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => toggleWeeklyOff(d.idx)}
                  className={`py-3 px-2 rounded-2xl font-bold border flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
                    selected
                      ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-300'
                  }`}
                >
                  <span>{d.short}</span>
                  {selected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activeSection === 'holidays' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4 text-xs">
          <div className="space-y-2">
            {form.publicHolidays.length === 0 ? (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 text-center text-slate-500 dark:text-slate-400">
                No public holidays scheduled yet.
              </div>
            ) : (
              form.publicHolidays.map((h) => (
                <div
                  key={`${h.date}_${h.name}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#0F1F3D] dark:text-white truncate">
                      {h.name}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {formatDateDDMMYYYY(h.date)}
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          publicHolidays: prev.publicHolidays.filter(
                            (item) => !(item.date === h.date && item.name === h.name)
                          ),
                        }))
                      }
                      aria-label={`Remove ${h.name}`}
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {canEdit && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="font-bold text-[#0F1F3D] dark:text-white">Add Public Holiday</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="date"
                  value={newHolidayDate}
                  onChange={(e) => setNewHolidayDate(e.target.value)}
                  className="px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  placeholder="Holiday Name (e.g., Diwali, Holi)"
                  value={newHolidayName}
                  onChange={(e) => setNewHolidayName(e.target.value)}
                  className="px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={addHoliday}
                className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white font-bold inline-flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Plus className="w-4 h-4" />
                Add Holiday
              </button>
            </div>
          )}
        </div>
      )}

      {activeSection === 'data_reset' && isSuperAdmin && (
        <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-900/60 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
          <div className="bg-gradient-to-r from-[#EFF6FF] to-[#F5F9FF] dark:from-blue-950/45 dark:to-slate-900 px-5 py-4 border-b border-blue-100 dark:border-blue-900/50 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#1A85FF] to-[#0062E6] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white leading-tight">
                Push This Device&apos;s Data to Cloud
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                Upload all employees, attendance, advances, and payroll records currently on this screen to Firebase Cloud so your other devices and installed app match this screen.
              </p>
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void pushDeviceDataToCloud()}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] hover:opacity-95 text-white text-sm font-extrabold shadow-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Uploading to Cloud...' : 'Push All Local Data to Cloud Now'}</span>
            </button>
          </div>
        </div>

        {/* Full Workspace JSON Backup Export & Restore (Section 15 & 17) */}
        <div className="bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/60 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
          <div className="bg-gradient-to-r from-[#EBFBF2] to-[#F4FDF8] dark:from-emerald-950/45 dark:to-slate-900 px-5 py-4 border-b border-emerald-100 dark:border-emerald-900/50">
            <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white">
              Full Data Backup &amp; Restore (JSON)
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              Download a complete offline backup of all Jain Gases Agency records or restore from a previous backup file.
            </p>
          </div>
          <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={backupBusy}
              onClick={async () => {
                setBackupBusy(true);
                try {
                  const jsonText = await exportBackupJson();
                  const blob = new Blob([jsonText], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `JainGases_Backup_${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  notify('Full workspace backup downloaded.', 'success');
                } finally {
                  setBackupBusy(false);
                }
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50"
            >
              Download JSON Backup
            </button>
            <label className="cursor-pointer min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center justify-center hover:bg-slate-200/70">
              <span>{backupBusy ? 'Restoring...' : 'Restore from JSON File'}</span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={backupBusy}
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBackupBusy(true);
                  try {
                    const txt = await file.text();
                    await importBackupJson(txt);
                  } finally {
                    setBackupBusy(false);
                    e.target.value = '';
                  }
                }}
              />
            </label>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/60 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
          <div className="bg-gradient-to-r from-[#FFF1F3] via-[#FFF6F7] to-[#FFF9EB] dark:from-rose-950/45 dark:to-amber-950/30 px-5 py-4 border-b border-rose-100 dark:border-rose-900/50 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white leading-tight">
                Start Fresh · Clear Attendance &amp; Salary Entries
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                All <strong>{employees.length}</strong> registered employees, KYC documents, and business settings stay 100% safe.
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="cursor-pointer flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:border-blue-300 transition">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={resetAttendanceOpt}
                    onChange={(e) => {
                      setResetAttendanceOpt(e.target.checked);
                      setConfirmResetStep(false);
                    }}
                    className="w-4 h-4 accent-[#0062E6] rounded"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white">
                      Attendance &amp; Corrections
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Daily punch logs &amp; edit requests
                    </div>
                  </div>
                </div>
                <span className="font-mono font-bold text-xs text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                  {attendance.length + corrections.length}
                </span>
              </label>

              <label className="cursor-pointer flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:border-blue-300 transition">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={resetSalaryOpt}
                    onChange={(e) => {
                      setResetSalaryOpt(e.target.checked);
                      setConfirmResetStep(false);
                    }}
                    className="w-4 h-4 accent-[#0062E6] rounded"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white">
                      Salary &amp; Payment Entries
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Payroll cycles, payslips &amp; receipts
                    </div>
                  </div>
                </div>
                <span className="font-mono font-bold text-xs text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                  {payrolls.length + salaryPayments.length}
                </span>
              </label>

              <label className="cursor-pointer flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:border-blue-300 transition">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={resetLeavesOpt}
                    onChange={(e) => {
                      setResetLeavesOpt(e.target.checked);
                      setConfirmResetStep(false);
                    }}
                    className="w-4 h-4 accent-[#0062E6] rounded"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white">
                      Leave Applications
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Approved, pending &amp; rejected leaves
                    </div>
                  </div>
                </div>
                <span className="font-mono font-bold text-xs text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                  {leaves.length}
                </span>
              </label>

              <label className="cursor-pointer flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:border-blue-300 transition">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={resetAdvancesOpt}
                    onChange={(e) => {
                      setResetAdvancesOpt(e.target.checked);
                      setConfirmResetStep(false);
                    }}
                    className="w-4 h-4 accent-[#0062E6] rounded"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white">
                      Salary Advances (Optional)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Also wipe advance payments if checked
                    </div>
                  </div>
                </div>
                <span className="font-mono font-bold text-xs text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                  {advances.length}
                </span>
              </label>
            </div>

            <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                This permanently clears the checked entries from both this device and Firebase Cloud so you can start updating attendance and salaries fresh from Day 1.
              </p>
            </div>

            {confirmResetStep ? (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={resettingEntries}
                  onClick={() => setConfirmResetStep(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resettingEntries}
                  onClick={async () => {
                    setResettingEntries(true);
                    try {
                      await clearAttendanceAndSalaryEntries({
                        clearAttendance: resetAttendanceOpt,
                        clearSalary: resetSalaryOpt,
                        clearLeaves: resetLeavesOpt,
                        clearAdvances: resetAdvancesOpt,
                      });
                      setConfirmResetStep(false);
                    } finally {
                      setResettingEntries(false);
                    }
                  }}
                  className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-rose-600/25 inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {resettingEntries ? 'Clearing from Device & Cloud...' : 'Yes, Clear Selected Entries Now'}
                  </span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={
                  !resetAttendanceOpt && !resetSalaryOpt && !resetLeavesOpt && !resetAdvancesOpt
                }
                onClick={() => setConfirmResetStep(true)}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-red-600 hover:opacity-95 text-white text-sm font-extrabold shadow-md shadow-rose-600/20 inline-flex items-center justify-center gap-2 disabled:opacity-40 transition"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Clear Selected Attendance &amp; Salary Entries</span>
              </button>
            )}
          </div>
        </div>
        </div>
      )}

      {/* Prominent Full-Width Green Save CTA (hidden on Data Reset screen) */}
      {canEdit && activeSection !== 'data_reset' && (
        <div className="pt-1 flex items-center gap-2.5">
          {activeSection && (
            <button
              type="button"
              onClick={() => setActiveSection(null)}
              className="min-h-[48px] px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white hover:bg-slate-50 shrink-0"
            >
              All Sections
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[48px] rounded-2xl bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-sm font-bold hover:opacity-95 shadow-[0_6px_16px_rgba(20,150,66,0.28)] active:scale-[0.99] transition-all disabled:opacity-60"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>{saving ? 'Saving Configuration...' : 'Save Business Configuration'}</span>
          </button>
        </div>
      )}
    </form>
  );
};
