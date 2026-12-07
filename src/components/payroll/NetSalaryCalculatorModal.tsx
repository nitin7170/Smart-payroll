import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRightLeft,
  Calculator,
  Check,
  Copy,
  Pin,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  Employee,
  PayrollRecord,
  SalaryAdvance,
  SalaryTemplate,
} from '../../types/models';
import { formatINR } from '../../utils/calculations';

interface NetSalaryCalculatorModalProps {
  employees: Employee[];
  settings: BusinessSettings;
  advances: SalaryAdvance[];
  initialEmployee?: Employee | null;
  initialPayroll?: PayrollRecord | null;
  onClose: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type PayBasis = 'monthly' | 'daily';
type TdsMode = 'percent' | 'flat' | 'auto_new_regime';
type ScenarioPresetId = 'standard' | 'statutory' | 'salaried_tds' | 'contractor';

interface CalculatorState {
  payBasis: PayBasis;
  monthlySalary: number;
  cycleDays: number;
  payableDays: number;
  dailyWage: number;
  workedDays: number;
  allowances: number;
  bonus: number;
  overtimeHours: number;
  overtimeRate: number;
  // Statutory & Tax
  pfEnabled: boolean;
  pfRatePct: number;
  pfBasicSharePct: number;
  pfWageCapEnabled: boolean;
  esicEnabled: boolean;
  esicRatePct: number;
  professionalTax: number;
  tdsMode: TdsMode;
  tdsPercent: number;
  tdsFlatMonthly: number;
  // Other deductions
  advanceRecovery: number;
  otherDeductions: number;
}

interface PinnedSnapshot {
  label: string;
  grossEarnings: number;
  totalDeductions: number;
  netTakeHome: number;
  employerCost: number;
}

const DEFAULT_STATE: CalculatorState = {
  payBasis: 'monthly',
  monthlySalary: 25000,
  cycleDays: 30,
  payableDays: 30,
  dailyWage: 700,
  workedDays: 26,
  allowances: 0,
  bonus: 0,
  overtimeHours: 0,
  overtimeRate: 120,
  pfEnabled: false,
  pfRatePct: 12,
  pfBasicSharePct: 50,
  pfWageCapEnabled: true,
  esicEnabled: false,
  esicRatePct: 0.75,
  professionalTax: 0,
  tdsMode: 'percent',
  tdsPercent: 0,
  tdsFlatMonthly: 0,
  advanceRecovery: 0,
  otherDeductions: 0,
};

const SCENARIO_PRESETS: Array<{
  id: ScenarioPresetId;
  label: string;
  summary: string;
}> = [
  { id: 'standard', label: 'No Tax / Clean', summary: 'Zero statutory deductions' },
  { id: 'statutory', label: 'PF + ESIC + PT', summary: '12% PF, 0.75% ESIC, ₹200 PT' },
  { id: 'salaried_tds', label: 'Salaried + TDS', summary: 'PF, ₹200 PT, New Regime TDS' },
  { id: 'contractor', label: 'Contractor (194C)', summary: 'Daily wage + 1% TDS' },
];

/**
 * Estimates monthly TDS under India's FY 2025-26 New Tax Regime
 * (₹75,000 standard deduction + Section 87A rebate up to ₹12,00,000 taxable income + 4% cess).
 */
function estimateNewRegimeMonthlyTds(monthlyGross: number): {
  monthlyTds: number;
  annualTaxable: number;
  annualTax: number;
} {
  const annualGross = Math.max(0, monthlyGross * 12);
  const standardDeduction = 75000;
  const annualTaxable = Math.max(0, annualGross - standardDeduction);

  // Section 87A rebate: zero income tax when taxable income <= ₹12,00,000
  if (annualTaxable <= 1200000) {
    return { monthlyTds: 0, annualTaxable, annualTax: 0 };
  }

  let tax = 0;
  const slabs: Array<[number, number, number]> = [
    [0, 400000, 0],
    [400000, 800000, 0.05],
    [800000, 1200000, 0.1],
    [1200000, 1600000, 0.15],
    [1600000, 2000000, 0.2],
    [2000000, 2400000, 0.25],
    [2400000, Infinity, 0.3],
  ];

  for (const [low, high, rate] of slabs) {
    if (annualTaxable > low) {
      const slice = Math.min(annualTaxable, high) - low;
      tax += slice * rate;
    }
  }

  // Marginal relief just above ₹12,00,000 so tax never exceeds income above ₹12L
  const excessOverRebate = annualTaxable - 1200000;
  if (tax > excessOverRebate) {
    tax = excessOverRebate;
  }

  const totalWithCess = Math.round(tax * 1.04);
  return {
    monthlyTds: Math.round(totalWithCess / 12),
    annualTaxable,
    annualTax: totalWithCess,
  };
}

function clampNumber(raw: string, max = 10000000): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(parsed, max);
}

export const NetSalaryCalculatorModal: React.FC<NetSalaryCalculatorModalProps> = ({
  employees,
  settings,
  advances,
  initialEmployee,
  initialPayroll,
  onClose,
  onNotify,
}) => {
  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'active')
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [employees]
  );

  const salaryTemplates = useMemo(
    () => settings.salaryTemplates || [],
    [settings.salaryTemplates]
  );

  const buildStateFromEmployee = (
    emp: Employee,
    payroll?: PayrollRecord | null
  ): CalculatorState => {
    const isDaily = (!emp.monthlySalary || emp.monthlySalary <= 0) && (emp.dailyWage || 0) > 0;
    const empPendingAdvance = advances
      .filter((a) => a.employeeId === emp.id && a.status !== 'settled' && a.outstandingBalance > 0)
      .reduce((sum, a) => sum + (a.outstandingBalance || 0), 0);

    const cycleDays = payroll?.totalDaysInMonth || 30;
    const payableDays = payroll
      ? Math.min(cycleDays, Math.max(0, payroll.presentDays + payroll.halfDays * 0.5 + payroll.paidLeaveDays))
      : cycleDays;

    const computedHourlyFallback =
      emp.overtimeRatePerHour > 0
        ? emp.overtimeRatePerHour
        : emp.monthlySalary > 0
        ? Math.round(
            (emp.monthlySalary / Math.max(1, cycleDays) / Math.max(1, emp.workingHours || 9)) *
              (settings.overtimeMultiplier || 1)
          )
        : emp.dailyWage > 0
        ? Math.round((emp.dailyWage / Math.max(1, emp.workingHours || 9)) * (settings.overtimeMultiplier || 1))
        : 0;

    return {
      ...DEFAULT_STATE,
      payBasis: isDaily ? 'daily' : 'monthly',
      monthlySalary: emp.monthlySalary || 0,
      cycleDays,
      payableDays: Number(payableDays.toFixed(1)),
      dailyWage: emp.dailyWage || 0,
      workedDays: payroll ? Number(payableDays.toFixed(1)) : 26,
      allowances: payroll?.allowances || 0,
      bonus: payroll?.bonus || 0,
      overtimeHours: payroll?.overtimeHours || 0,
      overtimeRate: computedHourlyFallback,
      advanceRecovery: payroll?.advanceRecovery ?? empPendingAdvance,
      otherDeductions: payroll?.otherDeductions || 0,
    };
  };

  const [state, setState] = useState<CalculatorState>(() =>
    initialEmployee ? buildStateFromEmployee(initialEmployee, initialPayroll) : DEFAULT_STATE
  );
  const [selectedSourceKey, setSelectedSourceKey] = useState<string>(() =>
    initialEmployee ? `emp:${initialEmployee.id}` : 'custom'
  );
  const [activePreset, setActivePreset] = useState<ScenarioPresetId | 'custom'>('standard');
  const [pinned, setPinned] = useState<PinnedSnapshot | null>(null);
  const [copied, setCopied] = useState(false);

  // Close on Escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleLoadSource = (value: string) => {
    setSelectedSourceKey(value);
    if (value === 'custom') {
      return;
    }
    if (value.startsWith('emp:')) {
      const empId = value.slice(4);
      const emp = employees.find((e) => e.id === empId);
      if (emp) {
        setState((prev) => ({
          ...prev,
          ...buildStateFromEmployee(emp, emp.id === initialPayroll?.employeeId ? initialPayroll : null),
          // Preserve currently configured tax switches so admins can test the same tax scenario across staff
          pfEnabled: prev.pfEnabled,
          pfRatePct: prev.pfRatePct,
          pfBasicSharePct: prev.pfBasicSharePct,
          pfWageCapEnabled: prev.pfWageCapEnabled,
          esicEnabled: prev.esicEnabled,
          esicRatePct: prev.esicRatePct,
          professionalTax: prev.professionalTax,
          tdsMode: prev.tdsMode,
          tdsPercent: prev.tdsPercent,
          tdsFlatMonthly: prev.tdsFlatMonthly,
        }));
      }
      return;
    }
    if (value.startsWith('tpl:')) {
      const tplId = value.slice(4);
      const tpl: SalaryTemplate | undefined = salaryTemplates.find((t) => t.id === tplId);
      if (tpl) {
        const isDaily = (!tpl.monthlySalary || tpl.monthlySalary <= 0) && tpl.dailyWage > 0;
        setState((prev) => ({
          ...prev,
          payBasis: isDaily ? 'daily' : 'monthly',
          monthlySalary: tpl.monthlySalary || 0,
          cycleDays: 30,
          payableDays: 30,
          dailyWage: tpl.dailyWage || 0,
          workedDays: 26,
          overtimeRate: tpl.overtimeRatePerHour || 0,
          allowances: 0,
          bonus: 0,
          overtimeHours: 0,
          advanceRecovery: 0,
          otherDeductions: 0,
        }));
      }
    }
  };

  const applyPreset = (preset: ScenarioPresetId) => {
    setActivePreset(preset);
    if (preset === 'standard') {
      setState((prev) => ({
        ...prev,
        pfEnabled: false,
        esicEnabled: false,
        professionalTax: 0,
        tdsMode: 'percent',
        tdsPercent: 0,
        tdsFlatMonthly: 0,
      }));
    } else if (preset === 'statutory') {
      setState((prev) => ({
        ...prev,
        pfEnabled: true,
        pfRatePct: 12,
        pfBasicSharePct: 50,
        pfWageCapEnabled: true,
        esicEnabled: true,
        esicRatePct: 0.75,
        professionalTax: 200,
        tdsMode: 'percent',
        tdsPercent: 0,
        tdsFlatMonthly: 0,
      }));
    } else if (preset === 'salaried_tds') {
      setState((prev) => ({
        ...prev,
        pfEnabled: true,
        pfRatePct: 12,
        pfBasicSharePct: 50,
        pfWageCapEnabled: true,
        esicEnabled: false,
        professionalTax: 200,
        tdsMode: 'auto_new_regime',
        tdsPercent: 0,
        tdsFlatMonthly: 0,
      }));
    } else if (preset === 'contractor') {
      setState((prev) => ({
        ...prev,
        payBasis: prev.dailyWage > 0 ? 'daily' : prev.payBasis,
        pfEnabled: false,
        esicEnabled: false,
        professionalTax: 0,
        tdsMode: 'percent',
        tdsPercent: 1,
        tdsFlatMonthly: 0,
      }));
    }
  };

  const updateField = <K extends keyof CalculatorState>(key: K, value: CalculatorState[K]) => {
    setState((prev) => ({ ...prev, [key]: value }));
    if (
      key === 'pfEnabled' ||
      key === 'pfRatePct' ||
      key === 'esicEnabled' ||
      key === 'professionalTax' ||
      key === 'tdsMode' ||
      key === 'tdsPercent' ||
      key === 'tdsFlatMonthly'
    ) {
      setActivePreset('custom');
    }
  };

  const handleReset = () => {
    setSelectedSourceKey('custom');
    setActivePreset('standard');
    setState(DEFAULT_STATE);
    setPinned(null);
  };

  // Live calculation breakdown
  const calc = useMemo(() => {
    const safeCycleDays = Math.max(1, state.cycleDays || 30);
    const baseEarned =
      state.payBasis === 'monthly'
        ? Math.round((state.monthlySalary / safeCycleDays) * Math.min(safeCycleDays, Math.max(0, state.payableDays)))
        : Math.round(state.dailyWage * Math.max(0, state.workedDays));

    const overtimePay = Math.round(Math.max(0, state.overtimeHours) * Math.max(0, state.overtimeRate));
    const allowances = Math.round(Math.max(0, state.allowances));
    const bonus = Math.round(Math.max(0, state.bonus));
    const grossEarnings = baseEarned + allowances + bonus + overtimePay;

    // PF calculation on Basic share of base earned
    const pfBasicBase = Math.round(baseEarned * (Math.min(100, Math.max(0, state.pfBasicSharePct)) / 100));
    const effectivePfWage = state.pfWageCapEnabled ? Math.min(pfBasicBase, 15000) : pfBasicBase;
    const employeePf = state.pfEnabled
      ? Math.round((effectivePfWage * Math.min(100, Math.max(0, state.pfRatePct))) / 100)
      : 0;
    const employerPf = state.pfEnabled ? Math.round((effectivePfWage * 12) / 100) : 0;

    // ESIC calculation (standard ceiling ₹21,000 gross/mo)
    const esicOverCeiling = grossEarnings > 21000;
    const employeeEsic =
      state.esicEnabled && grossEarnings > 0
        ? Math.ceil((grossEarnings * Math.min(20, Math.max(0, state.esicRatePct))) / 100)
        : 0;
    const employerEsic =
      state.esicEnabled && grossEarnings > 0 ? Math.ceil((grossEarnings * 3.25) / 100) : 0;

    const professionalTax = Math.round(Math.max(0, state.professionalTax));

    // Income Tax / TDS
    let tdsAmount = 0;
    let annualTaxableNewRegime = 0;
    if (state.tdsMode === 'percent') {
      tdsAmount = Math.round((grossEarnings * Math.min(50, Math.max(0, state.tdsPercent))) / 100);
    } else if (state.tdsMode === 'flat') {
      tdsAmount = Math.round(Math.max(0, state.tdsFlatMonthly));
    } else {
      const est = estimateNewRegimeMonthlyTds(grossEarnings);
      tdsAmount = est.monthlyTds;
      annualTaxableNewRegime = est.annualTaxable;
    }

    const statutoryAndTaxTotal = employeePf + employeeEsic + professionalTax + tdsAmount;
    const advanceRecovery = Math.round(Math.max(0, state.advanceRecovery));
    const otherDeductions = Math.round(Math.max(0, state.otherDeductions));
    const otherDeductionsTotal = advanceRecovery + otherDeductions;

    const totalDeductions = statutoryAndTaxTotal + otherDeductionsTotal;
    const netTakeHome = grossEarnings - totalDeductions;
    const annualizedNet = netTakeHome * 12;
    const employerCost = grossEarnings + employerPf + employerEsic;

    const takeHomeRatio =
      grossEarnings > 0 ? Math.max(0, Math.min(100, (netTakeHome / grossEarnings) * 100)) : 0;
    const taxRatio =
      grossEarnings > 0
        ? Math.max(0, Math.min(100, (statutoryAndTaxTotal / grossEarnings) * 100))
        : 0;
    const otherRatio =
      grossEarnings > 0
        ? Math.max(0, Math.min(100, (otherDeductionsTotal / grossEarnings) * 100))
        : 0;

    return {
      baseEarned,
      allowances,
      bonus,
      overtimePay,
      grossEarnings,
      pfBasicBase,
      effectivePfWage,
      employeePf,
      employerPf,
      esicOverCeiling,
      employeeEsic,
      employerEsic,
      professionalTax,
      tdsAmount,
      annualTaxableNewRegime,
      statutoryAndTaxTotal,
      advanceRecovery,
      otherDeductions,
      otherDeductionsTotal,
      totalDeductions,
      netTakeHome,
      annualizedNet,
      employerCost,
      takeHomeRatio,
      taxRatio,
      otherRatio,
    };
  }, [state]);

  const handlePinBaseline = () => {
    const presetLabel =
      activePreset === 'custom'
        ? 'Custom Scenario'
        : SCENARIO_PRESETS.find((p) => p.id === activePreset)?.label || 'Scenario';
    setPinned({
      label: presetLabel,
      grossEarnings: calc.grossEarnings,
      totalDeductions: calc.totalDeductions,
      netTakeHome: calc.netTakeHome,
      employerCost: calc.employerCost,
    });
    onNotify('Pinned current simulation as baseline for comparison.', 'info');
  };

  const handleCopyBreakdown = async () => {
    const lines = [
      `${settings.businessName || 'Jain Gases Agency'} — Net Salary Simulation`,
      `Pay Basis: ${
        state.payBasis === 'monthly'
          ? `Monthly (${formatINR(state.monthlySalary)} × ${state.payableDays}/${state.cycleDays} days)`
          : `Daily Wage (${formatINR(state.dailyWage)}/day × ${state.workedDays} days)`
      }`,
      `----------------------------------------`,
      `Base Earned:        ${formatINR(calc.baseEarned)}`,
      ...(calc.allowances > 0 ? [`Allowances:         +${formatINR(calc.allowances)}`] : []),
      ...(calc.bonus > 0 ? [`Bonus / Incentive:  +${formatINR(calc.bonus)}`] : []),
      ...(calc.overtimePay > 0
        ? [`Overtime (${state.overtimeHours}h):   +${formatINR(calc.overtimePay)}`]
        : []),
      `Gross Earnings:     ${formatINR(calc.grossEarnings)}`,
      `----------------------------------------`,
      ...(calc.employeePf > 0 ? [`Employee PF:        -${formatINR(calc.employeePf)}`] : []),
      ...(calc.employeeEsic > 0 ? [`Employee ESIC:      -${formatINR(calc.employeeEsic)}`] : []),
      ...(calc.professionalTax > 0 ? [`Professional Tax:   -${formatINR(calc.professionalTax)}`] : []),
      ...(calc.tdsAmount > 0 ? [`Income Tax / TDS:   -${formatINR(calc.tdsAmount)}`] : []),
      ...(calc.advanceRecovery > 0 ? [`Advance Recovery:   -${formatINR(calc.advanceRecovery)}`] : []),
      ...(calc.otherDeductions > 0 ? [`Other Deductions:   -${formatINR(calc.otherDeductions)}`] : []),
      `Total Deductions:   -${formatINR(calc.totalDeductions)}`,
      `========================================`,
      `Net Take-Home Pay:  ${formatINR(calc.netTakeHome)}`,
      `Annualized Net:     ${formatINR(calc.annualizedNet)} / yr`,
      ...(calc.employerCost > calc.grossEarnings
        ? [`Total Employer Cost: ${formatINR(calc.employerCost)} / mo`]
        : []),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      onNotify('Salary simulation breakdown copied to clipboard.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Could not access clipboard in this browser.', 'error');
    }
  };

  const netDelta = pinned ? calc.netTakeHome - pinned.netTakeHome : 0;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="net-salary-calc-title"
    >
      <div className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/70 text-[#0052CC] dark:text-sky-400 flex items-center justify-center shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="net-salary-calc-title"
                className="font-display font-extrabold text-base sm:text-lg text-slate-900 dark:text-white tracking-tight leading-tight truncate"
              >
                Net Salary Calculator
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                Simulate take-home pay across tax, PF, ESIC, and deduction scenarios — does not alter saved payrolls
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
              title="Reset calculator inputs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close calculator"
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Prefill & Scenario Preset Toolbar */}
        <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
          {/* Load from Employee or Template */}
          <div className="flex items-center gap-2.5 min-w-0">
            <label
              htmlFor="calc-source-select"
              className="text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              Prefill from
            </label>
            <select
              id="calc-source-select"
              value={selectedSourceKey}
              onChange={(e) => handleLoadSource(e.target.value)}
              className="flex-1 lg:w-64 min-w-0 px-3 py-2 text-xs font-semibold rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:border-[#0052CC]"
            >
              <option value="custom">Custom / Manual Entry</option>
              {activeEmployees.length > 0 && (
                <optgroup label="Active Staff">
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={`emp:${emp.id}`}>
                      {emp.fullName} (
                      {emp.monthlySalary > 0
                        ? `${formatINR(emp.monthlySalary)}/mo`
                        : `${formatINR(emp.dailyWage || 0)}/day`}
                      )
                    </option>
                  ))}
                </optgroup>
              )}
              {salaryTemplates.length > 0 && (
                <optgroup label="Saved Salary Templates">
                  {salaryTemplates.map((tpl) => (
                    <option key={tpl.id} value={`tpl:${tpl.id}`}>
                      {tpl.name} (
                      {tpl.monthlySalary > 0
                        ? `${formatINR(tpl.monthlySalary)}/mo`
                        : `${formatINR(tpl.dailyWage)}/day`}
                      )
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Scenario Presets */}
          <div className="grid grid-cols-2 sm:inline-flex sm:items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 w-full lg:w-auto">
            {SCENARIO_PRESETS.map((preset) => {
              const isActive = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  title={preset.summary}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition text-center whitespace-nowrap ${
                    isActive
                      ? 'bg-white dark:bg-slate-900 text-[#0052CC] dark:text-sky-400 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          {/* LEFT COLUMN: Inputs */}
          <div className="lg:col-span-7 p-5 space-y-6">
            {/* Section 1: Earnings & Attendance */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  1. Base Pay &amp; Earnings
                </h3>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => updateField('payBasis', 'monthly')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition whitespace-nowrap ${
                      state.payBasis === 'monthly'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => updateField('payBasis', 'daily')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition whitespace-nowrap ${
                      state.payBasis === 'daily'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Daily Wage
                  </button>
                </div>
              </div>

              {state.payBasis === 'monthly' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Monthly Salary (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={state.monthlySalary || ''}
                      onChange={(e) => updateField('monthlySalary', clampNumber(e.target.value))}
                      placeholder="25000"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Payable Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={state.cycleDays}
                      step={0.5}
                      value={state.payableDays}
                      onChange={(e) =>
                        updateField('payableDays', Math.min(state.cycleDays, clampNumber(e.target.value, 31)))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Cycle Days
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={state.cycleDays}
                      onChange={(e) => {
                        const nextCycle = Math.max(1, Math.min(31, clampNumber(e.target.value, 31) || 30));
                        setState((prev) => ({
                          ...prev,
                          cycleDays: nextCycle,
                          payableDays: Math.min(prev.payableDays, nextCycle),
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Daily Wage Rate (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={state.dailyWage || ''}
                      onChange={(e) => updateField('dailyWage', clampNumber(e.target.value))}
                      placeholder="700"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Worked Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={31}
                      step={0.5}
                      value={state.workedDays}
                      onChange={(e) => updateField('workedDays', clampNumber(e.target.value, 31))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                    />
                  </div>
                </div>
              )}

              {/* Allowances, Bonus & Overtime */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Allowances (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={state.allowances || ''}
                    onChange={(e) => updateField('allowances', clampNumber(e.target.value))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Bonus (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={state.bonus || ''}
                    onChange={(e) => updateField('bonus', clampNumber(e.target.value))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    OT Hours
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    step={0.5}
                    value={state.overtimeHours || ''}
                    onChange={(e) => updateField('overtimeHours', clampNumber(e.target.value, 200))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    OT Rate (₹/hr)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={10}
                    value={state.overtimeRate || ''}
                    onChange={(e) => updateField('overtimeRate', clampNumber(e.target.value, 10000))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                  />
                </div>
              </div>
            </section>

            {/* Section 2: Taxes & Statutory Deductions */}
            <section className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  2. Taxes &amp; Statutory Deductions
                </h3>
                <span className="text-xs font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                  −{formatINR(calc.statutoryAndTaxTotal)}/mo
                </span>
              </div>

              {/* Employee PF Row */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={state.pfEnabled}
                      onChange={(e) => updateField('pfEnabled', e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#0052CC] focus:ring-[#0052CC]"
                    />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Employee Provident Fund (EPF)
                    </span>
                  </label>
                  <span className="text-xs font-mono font-bold tabular-nums text-slate-700 dark:text-slate-300">
                    {state.pfEnabled ? `−${formatINR(calc.employeePf)}` : 'Off'}
                  </span>
                </div>

                {state.pfEnabled && (
                  <div className="pl-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        PF Rate (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step={0.5}
                        value={state.pfRatePct}
                        onChange={(e) => updateField('pfRatePct', clampNumber(e.target.value, 50))}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Basic Share (%)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        step={5}
                        value={state.pfBasicSharePct}
                        onChange={(e) => updateField('pfBasicSharePct', clampNumber(e.target.value, 100))}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                    <label className="flex items-center gap-2 py-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={state.pfWageCapEnabled}
                        onChange={(e) => updateField('pfWageCapEnabled', e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-[#0052CC]"
                      />
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Cap at ₹15k basic
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Employee ESIC Row */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={state.esicEnabled}
                      onChange={(e) => updateField('esicEnabled', e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#0052CC] focus:ring-[#0052CC]"
                    />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      ESIC Contribution
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      · Employee {state.esicRatePct}%
                    </span>
                  </label>
                  <span className="text-xs font-mono font-bold tabular-nums text-slate-700 dark:text-slate-300">
                    {state.esicEnabled ? `−${formatINR(calc.employeeEsic)}` : 'Off'}
                  </span>
                </div>
                {state.esicEnabled && calc.esicOverCeiling && (
                  <p className="pl-6 text-[11px] text-amber-700 dark:text-amber-400">
                    Note: Gross exceeds standard ₹21,000 ESIC wage ceiling — still applied here for simulation.
                  </p>
                )}
              </div>

              {/* Professional Tax + Income Tax / TDS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Professional Tax (₹/mo)
                    </label>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold">
                      {[0, 150, 200].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => updateField('professionalTax', val)}
                          className={`underline-offset-2 hover:underline tabular-nums ${
                            state.professionalTax === val
                              ? 'text-[#0052CC] dark:text-sky-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          ₹{val}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={2500}
                    step={50}
                    value={state.professionalTax || ''}
                    onChange={(e) => updateField('professionalTax', clampNumber(e.target.value, 2500))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Income Tax / TDS
                    </label>
                    <span className="text-[11px] font-mono font-bold tabular-nums text-slate-500 dark:text-slate-400">
                      −{formatINR(calc.tdsAmount)}/mo
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={state.tdsMode}
                      onChange={(e) => updateField('tdsMode', e.target.value as TdsMode)}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none focus:border-[#0052CC]"
                    >
                      <option value="percent">% of Gross</option>
                      <option value="flat">Flat ₹/mo</option>
                      <option value="auto_new_regime">Auto (New Regime)</option>
                    </select>
                    {state.tdsMode === 'percent' && (
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step={0.5}
                        value={state.tdsPercent || ''}
                        onChange={(e) => updateField('tdsPercent', clampNumber(e.target.value, 50))}
                        placeholder="0%"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                      />
                    )}
                    {state.tdsMode === 'flat' && (
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={state.tdsFlatMonthly || ''}
                        onChange={(e) => updateField('tdsFlatMonthly', clampNumber(e.target.value))}
                        placeholder="0"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                      />
                    )}
                    {state.tdsMode === 'auto_new_regime' && (
                      <div className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200 truncate">
                        {formatINR(calc.tdsAmount)}/mo
                      </div>
                    )}
                  </div>
                  {state.tdsMode === 'auto_new_regime' && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      Est. taxable: {formatINR(calc.annualTaxableNewRegime)}/yr (₹75k std. deduction; ₹0 tax up to ₹12L)
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Section 3: Advances & Other Deductions */}
            <section className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  3. Advances &amp; Other Deductions
                </h3>
                <span className="text-xs font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  −{formatINR(calc.otherDeductionsTotal)}/mo
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Advance Recovery (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={state.advanceRecovery || ''}
                    onChange={(e) => updateField('advanceRecovery', clampNumber(e.target.value))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Other Deductions / Penalties (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={state.otherDeductions || ''}
                    onChange={(e) => updateField('otherDeductions', clampNumber(e.target.value))}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#0052CC]"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: Live Take-Home Output & Comparison */}
          <div className="lg:col-span-5 p-5 bg-slate-50/60 dark:bg-slate-950/40 flex flex-col justify-between gap-5">
            <div className="space-y-5">
              {/* Dominant Take-Home Readout */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    Estimated Net Take-Home
                  </span>
                  <span className="text-xs font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {calc.takeHomeRatio.toFixed(1)}% of gross
                  </span>
                </div>
                <div
                  className={`font-display font-extrabold text-3xl sm:text-4xl font-mono tabular-nums tracking-tight ${
                    calc.netTakeHome < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {formatINR(calc.netTakeHome)}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>Annualized: {formatINR(calc.annualizedNet)}/yr</span>
                  <span aria-hidden="true">·</span>
                  <span>Gross: {formatINR(calc.grossEarnings)}/mo</span>
                </div>

                {/* Composition Bar */}
                <div className="pt-2 space-y-1.5">
                  <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${calc.takeHomeRatio}%` }}
                    />
                    <div
                      className="h-full bg-amber-500 transition-all duration-200"
                      style={{ width: `${calc.taxRatio}%` }}
                    />
                    <div
                      className="h-full bg-rose-500 transition-all duration-200"
                      style={{ width: `${calc.otherRatio}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Net {calc.takeHomeRatio.toFixed(0)}%
                    </span>
                    <span className="text-amber-700 dark:text-amber-400">
                      Tax/Stat {calc.taxRatio.toFixed(0)}%
                    </span>
                    <span className="text-rose-600 dark:text-rose-400">
                      Other {calc.otherRatio.toFixed(0)}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Pinned Baseline Comparison (when active) */}
              {pinned && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-[#0052CC] dark:text-sky-400" />
                      vs. Baseline ({pinned.label})
                    </span>
                    <button
                      type="button"
                      onClick={() => setPinned(null)}
                      className="text-[11px] font-bold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex items-baseline justify-between text-xs font-mono tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">
                      Baseline Net: {formatINR(pinned.netTakeHome)}
                    </span>
                    <span
                      className={`font-extrabold ${
                        netDelta > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : netDelta < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {netDelta > 0 ? `+${formatINR(netDelta)}` : formatINR(netDelta)}/mo
                    </span>
                  </div>
                </div>
              )}

              {/* Statement Line-Item Breakdown */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>
                    {state.payBasis === 'monthly'
                      ? `Base Earned (${state.payableDays}/${state.cycleDays}d)`
                      : `Daily Wages (${state.workedDays}d)`}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(calc.baseEarned)}
                  </span>
                </div>
                {calc.allowances > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Allowances</span>
                    <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{formatINR(calc.allowances)}
                    </span>
                  </div>
                )}
                {calc.bonus > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Bonus / Incentive</span>
                    <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{formatINR(calc.bonus)}
                    </span>
                  </div>
                )}
                {calc.overtimePay > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Overtime ({state.overtimeHours}h)</span>
                    <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{formatINR(calc.overtimePay)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-dashed border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white">
                  <span>Gross Earnings</span>
                  <span className="font-mono tabular-nums">{formatINR(calc.grossEarnings)}</span>
                </div>

                {/* Deductions Lines */}
                {calc.employeePf > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Employee PF ({state.pfRatePct}%)</span>
                    <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      −{formatINR(calc.employeePf)}
                    </span>
                  </div>
                )}
                {calc.employeeEsic > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Employee ESIC ({state.esicRatePct}%)</span>
                    <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      −{formatINR(calc.employeeEsic)}
                    </span>
                  </div>
                )}
                {calc.professionalTax > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Professional Tax</span>
                    <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      −{formatINR(calc.professionalTax)}
                    </span>
                  </div>
                )}
                {calc.tdsAmount > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>
                      Income Tax / TDS
                      {state.tdsMode === 'percent' ? ` (${state.tdsPercent}%)` : ''}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      −{formatINR(calc.tdsAmount)}
                    </span>
                  </div>
                )}
                {calc.advanceRecovery > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Advance Recovery</span>
                    <span className="font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      −{formatINR(calc.advanceRecovery)}
                    </span>
                  </div>
                )}
                {calc.otherDeductions > 0 && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Other Deductions</span>
                    <span className="font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      −{formatINR(calc.otherDeductions)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-dashed border-slate-200 dark:border-slate-700 font-bold text-rose-600 dark:text-rose-400">
                  <span>Total Deductions</span>
                  <span className="font-mono tabular-nums">−{formatINR(calc.totalDeductions)}</span>
                </div>

                {/* Employer CTC Outflow (when PF/ESIC enabled) */}
                {(calc.employerPf > 0 || calc.employerEsic > 0) && (
                  <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <div className="flex items-center justify-between font-bold text-slate-700 dark:text-slate-200">
                      <span>Total Employer Cost (CTC)</span>
                      <span className="font-mono tabular-nums">{formatINR(calc.employerCost)}/mo</span>
                    </div>
                    <div className="flex items-center justify-between tabular-nums">
                      <span>
                        Includes Employer PF ({formatINR(calc.employerPf)})
                        {calc.employerEsic > 0 ? ` + ESIC (${formatINR(calc.employerEsic)})` : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePinBaseline}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
              >
                <Pin className="w-3.5 h-3.5 text-[#0052CC] dark:text-sky-400" />
                <span>{pinned ? 'Update Baseline' : 'Pin Baseline'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyBreakdown}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0052CC] hover:bg-[#0041A3] text-white text-xs font-bold transition whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Summary'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
