import React, { useMemo, useState } from 'react';
import {
  Check,
  Coins,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import type { BusinessSettings, Employee } from '../../types/models';
import { formatINR } from '../../utils/calculations';

interface OvertimeConfigPanelProps {
  employees: Employee[];
  settingsForm: BusinessSettings;
  onChangeSettings: (patch: Partial<BusinessSettings>) => void;
  draftRates: Record<string, string>;
  onChangeDraftRate: (employeeId: string, rawValue: string) => void;
  onBulkStageRates: (updates: Record<string, string>) => void;
  onSaveSingleEmployeeRate: (emp: Employee) => Promise<void>;
  onSaveAllDirtyRates: () => Promise<void>;
  onDiscardDirtyRates: () => void;
  canEditSettings: boolean;
  canEditRates: boolean;
  savingRates: boolean;
  dirtyEmployeeIds: string[];
}

function computeAutoHourlyRate(
  emp: Employee,
  overtimeMultiplier: number
): number {
  const workHrs = emp.workingHours && emp.workingHours > 0 ? emp.workingHours : 8;
  const dailyRate =
    emp.dailyWage && emp.dailyWage > 0
      ? emp.dailyWage
      : (emp.monthlySalary || 0) / 30;
  const raw = (dailyRate / workHrs) * (overtimeMultiplier || 1.5);
  return Math.round(raw * 100) / 100;
}

export const OvertimeConfigPanel: React.FC<OvertimeConfigPanelProps> = ({
  employees,
  settingsForm,
  onChangeSettings,
  draftRates,
  onChangeDraftRate,
  onBulkStageRates,
  onSaveSingleEmployeeRate,
  onSaveAllDirtyRates,
  onDiscardDirtyRates,
  canEditSettings,
  canEditRates,
  savingRates,
  dirtyEmployeeIds,
}) => {
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [bulkRateInput, setBulkRateInput] = useState('');
  const [savingEmpId, setSavingEmpId] = useState<string | null>(null);

  const multiplier = Number(settingsForm.overtimeMultiplier) || 1.5;

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((e) => (showInactive ? true : e.status === 'active'))
      .filter((e) => {
        if (!q) return true;
        return (
          e.fullName.toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          (e.department || '').toLowerCase().includes(q) ||
          (e.designation || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [employees, search, showInactive]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const summaryStats = useMemo(() => {
    let customCount = 0;
    let totalEffective = 0;
    for (const emp of activeEmployees) {
      const draftStr = draftRates[emp.id];
      const parsed =
        draftStr !== undefined
          ? Math.max(0, Number(draftStr) || 0)
          : Math.max(0, Number(emp.overtimeRatePerHour) || 0);
      if (parsed > 0) {
        customCount += 1;
        totalEffective += parsed;
      } else {
        totalEffective += computeAutoHourlyRate(emp, multiplier);
      }
    }
    const avgRate =
      activeEmployees.length > 0
        ? Math.round(totalEffective / activeEmployees.length)
        : 0;
    return {
      activeCount: activeEmployees.length,
      customCount,
      autoCount: activeEmployees.length - customCount,
      avgRate,
    };
  }, [activeEmployees, draftRates, multiplier]);

  const dirtySet = useMemo(() => new Set(dirtyEmployeeIds), [dirtyEmployeeIds]);

  const handleApplyBulkToVisible = () => {
    const num = Number(bulkRateInput);
    if (!Number.isFinite(num) || num < 0) return;
    const clamped = Math.min(100000, Math.round(num * 100) / 100);
    const updates: Record<string, string> = {};
    for (const emp of filteredEmployees) {
      updates[emp.id] = String(clamped);
    }
    onBulkStageRates(updates);
    setBulkRateInput('');
  };

  const handleResetVisibleToAuto = () => {
    const updates: Record<string, string> = {};
    for (const emp of filteredEmployees) {
      updates[emp.id] = '0';
    }
    onBulkStageRates(updates);
  };

  const handleRowSave = async (emp: Employee) => {
    setSavingEmpId(emp.id);
    try {
      await onSaveSingleEmployeeRate(emp);
    } finally {
      setSavingEmpId(null);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* 1. Global Overtime Policy & Summary Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Coins className="w-4 h-4 text-[#0062E6] dark:text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white leading-tight">
                Global Overtime Rule &amp; Fallback Rate
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Custom per-employee hourly rates take priority; employees set to ₹0 use the automatic salary multiplier.
              </p>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Custom Rates Set
            </div>
            <div className="font-display font-extrabold text-lg sm:text-xl text-[#0F1F3D] dark:text-white tabular-nums mt-0.5">
              {summaryStats.customCount}
              <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                /{summaryStats.activeCount}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Auto Multiplier
            </div>
            <div className="font-display font-extrabold text-lg sm:text-xl text-[#0F1F3D] dark:text-white tabular-nums mt-0.5">
              {summaryStats.autoCount}
              <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 ml-1">
                staff
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Avg Effective OT
            </div>
            <div className="font-display font-extrabold text-lg sm:text-xl text-[#0062E6] dark:text-sky-400 tabular-nums mt-0.5">
              {formatINR(summaryStats.avgRate)}
              <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                /hr
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Overtime Pay in Payroll
            </label>
            <select
              disabled={!canEditSettings}
              value={settingsForm.overtimeEnabled ? 'yes' : 'no'}
              onChange={(e) =>
                onChangeSettings({ overtimeEnabled: e.target.value === 'yes' })
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
            >
              <option value="yes">Enabled (Pay Overtime Hours)</option>
              <option value="no">Disabled (₹0 Overtime Pay)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Default Fallback Multiplier (when rate is ₹0)
            </label>
            <input
              type="number"
              step={0.1}
              min={1}
              max={5}
              disabled={!canEditSettings || !settingsForm.overtimeEnabled}
              value={settingsForm.overtimeMultiplier}
              onChange={(e) =>
                onChangeSettings({
                  overtimeMultiplier: Math.min(
                    5,
                    Math.max(1, Number(e.target.value) || 1)
                  ),
                })
              }
              className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50"
            />
          </div>
        </div>
      </div>

      {/* 2. Per-Employee Hourly Overtime Rates Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[#0062E6] dark:text-sky-400 shrink-0" />
            <h3 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white">
              Per-Employee Hourly Overtime Rates
            </h3>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-[#0062E6]"
            />
            <span>Include inactive staff</span>
          </label>
        </div>

        {/* Search + Bulk Rate Controls */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search employee, code, or department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
            />
          </div>

          {canEditRates && filteredEmployees.length > 0 && (
            <div className="flex items-center gap-1.5">
              <div className="relative w-32 sm:w-36">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs font-bold">
                  ₹
                </span>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step={10}
                  placeholder="Bulk ₹/hr"
                  value={bulkRateInput}
                  onChange={(e) => setBulkRateInput(e.target.value)}
                  className="w-full pl-7 pr-2.5 py-2.5 font-mono text-xs sm:text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                />
              </div>
              <button
                type="button"
                disabled={bulkRateInput.trim() === ''}
                onClick={handleApplyBulkToVisible}
                className="px-3 py-2.5 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/60 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 font-bold text-xs hover:bg-blue-100/70 disabled:opacity-40 whitespace-nowrap transition"
              >
                Apply All
              </button>
              <button
                type="button"
                onClick={handleResetVisibleToAuto}
                title="Reset listed employees to automatic multiplier (₹0)"
                className="px-2.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#0062E6] font-bold text-xs inline-flex items-center gap-1 whitespace-nowrap transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Auto</span>
              </button>
            </div>
          )}
        </div>

        {/* Unsaved Employee Rates Banner */}
        {canEditRates && dirtyEmployeeIds.length > 0 && (
          <div className="rounded-2xl bg-[#FFFBEB] dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
              {dirtyEmployeeIds.length} employee overtime{' '}
              {dirtyEmployeeIds.length === 1 ? 'rate' : 'rates'} modified — save to apply to payroll
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingRates}
                onClick={onDiscardDirtyRates}
                className="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 font-bold text-[11px] hover:bg-amber-50 disabled:opacity-50"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={savingRates}
                onClick={() => void onSaveAllDirtyRates()}
                className="px-3.5 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-[11px] inline-flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingRates
                    ? 'Saving...'
                    : `Save ${dirtyEmployeeIds.length} Rate${dirtyEmployeeIds.length === 1 ? '' : 's'}`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Employee Rate Rows */}
        {filteredEmployees.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No employees match your filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredEmployees.map((emp) => {
              const rawVal =
                draftRates[emp.id] !== undefined
                  ? draftRates[emp.id]
                  : String(emp.overtimeRatePerHour ?? 0);
              const numericVal = Math.max(0, Number(rawVal) || 0);
              const autoRate = computeAutoHourlyRate(emp, multiplier);
              const isCustom = numericVal > 0;
              const isDirty = dirtySet.has(emp.id);
              const isRowSaving = savingEmpId === emp.id;

              return (
                <div
                  key={emp.id}
                  className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                    isDirty
                      ? 'bg-blue-50/40 dark:bg-blue-950/20 -mx-2 px-2 rounded-2xl'
                      : ''
                  }`}
                >
                  {/* Left: Employee Identity & Base Pay */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[13px] text-[#0F1F3D] dark:text-white truncate">
                        {emp.fullName}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        {emp.employeeCode}
                      </span>
                      {emp.status !== 'active' && (
                        <span className="text-[10px] font-bold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                          {emp.status}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span>{emp.designation || emp.department || 'Staff'}</span>
                      <span>·</span>
                      <span>
                        {emp.monthlySalary > 0
                          ? `${formatINR(emp.monthlySalary)}/mo`
                          : `${formatINR(emp.dailyWage)}/day`}
                      </span>
                      <span>·</span>
                      <span>{emp.workingHours || 8}h shift</span>
                      <span>·</span>
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">
                        Auto ({multiplier}×): {formatINR(autoRate)}/hr
                      </span>
                    </div>
                  </div>

                  {/* Right: Rate Input + Effective Mode + Row Save */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div className="text-right min-w-[92px]">
                      <div
                        className={`text-[11px] font-bold tabular-nums ${
                          !settingsForm.overtimeEnabled
                            ? 'text-slate-400 line-through'
                            : isCustom
                            ? 'text-[#0062E6] dark:text-sky-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isCustom
                          ? `${formatINR(numericVal)}/hr`
                          : `${formatINR(autoRate)}/hr`}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                        {!settingsForm.overtimeEnabled
                          ? 'OT Disabled'
                          : isCustom
                          ? 'Custom rate'
                          : 'Auto fallback'}
                      </div>
                    </div>

                    <div className="relative w-28">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs font-bold">
                        ₹
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        step={5}
                        disabled={!canEditRates || savingRates || isRowSaving}
                        aria-label={`Hourly overtime rate for ${emp.fullName}`}
                        value={rawVal}
                        onChange={(e) => onChangeDraftRate(emp.id, e.target.value)}
                        className={`w-full pl-6 pr-2 py-2 font-mono text-xs sm:text-sm font-bold border rounded-xl bg-slate-50/80 dark:bg-slate-800 text-slate-900 dark:text-white outline-none transition tabular-nums disabled:opacity-50 ${
                          isDirty
                            ? 'border-[#0062E6] ring-2 ring-blue-500/15'
                            : 'border-slate-200 dark:border-slate-700 focus:border-[#0062E6]'
                        }`}
                      />
                    </div>

                    {canEditRates && isCustom && (
                      <button
                        type="button"
                        disabled={savingRates || isRowSaving}
                        onClick={() => onChangeDraftRate(emp.id, '0')}
                        title="Use automatic multiplier rate (₹0)"
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#0062E6] hover:border-blue-300 dark:hover:border-blue-700 transition disabled:opacity-40"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {canEditRates && isDirty && (
                      <button
                        type="button"
                        disabled={savingRates || isRowSaving}
                        onClick={() => void handleRowSave(emp)}
                        title="Save this employee's overtime rate"
                        className="px-2.5 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-[11px] inline-flex items-center gap-1 shadow-2xs disabled:opacity-50 transition"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isRowSaving ? '...' : 'Save'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!canEditRates && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            Only Super Admins and HR Admins can modify per-employee hourly overtime rates.
          </p>
        )}
      </div>
    </div>
  );
};
