import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Briefcase,
  Check,
  Clock,
  Copy,
  Edit3,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  Employee,
  SalaryTemplate,
  SalaryTemplateEmploymentType,
} from '../../types/models';
import { computeShiftDurationHours, formatINR } from '../../utils/calculations';

interface SalaryTemplatesScreenProps {
  settings: BusinessSettings;
  employees: Employee[];
  canEditTemplates: boolean;
  canManageEmployees: boolean;
  onBack: () => void;
  onSaveTemplates: (nextTemplates: SalaryTemplate[]) => Promise<void>;
  onUseTemplateForNewEmployee: (template: SalaryTemplate) => void;
  onApplyTemplateToEmployees: (
    template: SalaryTemplate,
    targetEmployees: Employee[],
    options: { updateShift: boolean; updateRole: boolean }
  ) => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const MAX_TEMPLATES = 20;

const DAYS_OF_WEEK = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const DEPARTMENTS = [
  'Operations',
  'Drivers',
  'Labours',
  'Sales',
  'Accounts',
  'Administration',
  'Inventory',
  'Dispatch',
  'Management',
];

const EMPLOYMENT_TYPE_LABELS: Record<SalaryTemplateEmploymentType, string> = {
  full_time: 'Full-time',
  contractor: 'Contractor',
  part_time: 'Part-time',
  custom: 'Custom',
};

export const STARTER_SALARY_TEMPLATES: Omit<SalaryTemplate, 'id'>[] = [
  {
    name: 'Full-time Monthly',
    employmentType: 'full_time',
    description: 'Standard full-time monthly salaried staff with 9-hour shift and Sunday off.',
    department: 'Operations',
    designation: 'Office / Operations Staff',
    monthlySalary: 18000,
    dailyWage: 0,
    workingHours: 9,
    shiftStartTime: '09:30',
    shiftEndTime: '18:30',
    weeklyOff: 'Sunday',
    overtimeRatePerHour: 120,
    preferredPayoutMode: 'upi',
  },
  {
    name: 'Contractor (Daily Wage)',
    employmentType: 'contractor',
    description: 'Flexible daily-wage contractor paid per worked day with cash or UPI settlement.',
    department: 'Labours',
    designation: 'Contract Helper',
    monthlySalary: 0,
    dailyWage: 650,
    workingHours: 8,
    shiftStartTime: '09:00',
    shiftEndTime: '17:00',
    weeklyOff: 'Sunday',
    overtimeRatePerHour: 100,
    preferredPayoutMode: 'cash',
  },
  {
    name: 'Delivery Driver',
    employmentType: 'full_time',
    description: 'Full-time field delivery driver with 10-hour shift and custom hourly overtime.',
    department: 'Drivers',
    designation: 'Delivery Driver',
    monthlySalary: 20000,
    dailyWage: 0,
    workingHours: 10,
    shiftStartTime: '08:30',
    shiftEndTime: '18:30',
    weeklyOff: 'Sunday',
    overtimeRatePerHour: 150,
    preferredPayoutMode: 'upi',
  },
  {
    name: 'Part-time Support',
    employmentType: 'part_time',
    description: 'Half-day / 5-hour support shift with fixed monthly stipend.',
    department: 'Administration',
    designation: 'Part-time Assistant',
    monthlySalary: 10000,
    dailyWage: 0,
    workingHours: 5,
    shiftStartTime: '10:00',
    shiftEndTime: '15:00',
    weeklyOff: 'Sunday',
    overtimeRatePerHour: 0,
    preferredPayoutMode: 'upi',
  },
];

interface TemplateFormState {
  id: string;
  name: string;
  employmentType: SalaryTemplateEmploymentType;
  description: string;
  department: string;
  designation: string;
  payBasis: 'monthly' | 'daily';
  monthlySalary: string;
  dailyWage: string;
  shiftStartTime: string;
  shiftEndTime: string;
  workingHours: string;
  weeklyOff: string;
  overtimeRatePerHour: string;
  preferredPayoutMode: '' | 'upi' | 'cash' | 'bank_transfer';
}

function buildEmptyForm(settings: BusinessSettings): TemplateFormState {
  const start = settings.workStartTime || '09:30';
  const end = settings.workEndTime || '18:30';
  const hrs = computeShiftDurationHours(start, end) || 9;
  return {
    id: `tpl_${Date.now()}`,
    name: '',
    employmentType: 'full_time',
    description: '',
    department: 'Operations',
    designation: '',
    payBasis: 'monthly',
    monthlySalary: '18000',
    dailyWage: '0',
    shiftStartTime: start,
    shiftEndTime: end,
    workingHours: String(hrs),
    weeklyOff: 'Sunday',
    overtimeRatePerHour: '0',
    preferredPayoutMode: '',
  };
}

function templateToForm(tpl: SalaryTemplate): TemplateFormState {
  const payBasis: 'monthly' | 'daily' =
    tpl.dailyWage > 0 && tpl.monthlySalary === 0 ? 'daily' : 'monthly';
  return {
    id: tpl.id,
    name: tpl.name,
    employmentType: tpl.employmentType || 'full_time',
    description: tpl.description || '',
    department: tpl.department || 'Operations',
    designation: tpl.designation || '',
    payBasis,
    monthlySalary: String(tpl.monthlySalary || 0),
    dailyWage: String(tpl.dailyWage || 0),
    shiftStartTime: tpl.shiftStartTime || '09:30',
    shiftEndTime: tpl.shiftEndTime || '18:30',
    workingHours: String(tpl.workingHours || 9),
    weeklyOff: tpl.weeklyOff || 'Sunday',
    overtimeRatePerHour: String(tpl.overtimeRatePerHour || 0),
    preferredPayoutMode: tpl.preferredPayoutMode || '',
  };
}

export const SalaryTemplatesScreen: React.FC<SalaryTemplatesScreenProps> = ({
  settings,
  employees,
  canEditTemplates,
  canManageEmployees,
  onBack,
  onSaveTemplates,
  onUseTemplateForNewEmployee,
  onApplyTemplateToEmployees,
  onNotify,
}) => {
  const templates = useMemo(
    () => settings.salaryTemplates || [],
    [settings.salaryTemplates]
  );

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | SalaryTemplateEmploymentType>('all');
  const [saving, setSaving] = useState(false);

  // Create / Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [form, setForm] = useState<TemplateFormState>(() => buildEmptyForm(settings));

  // Delete confirmation modal
  const [deletingTemplate, setDeletingTemplate] = useState<SalaryTemplate | null>(null);

  // Apply to existing employees modal
  const [applyingTemplate, setApplyingTemplate] = useState<SalaryTemplate | null>(null);
  const [applySearch, setApplySearch] = useState('');
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [applyUpdateShift, setApplyUpdateShift] = useState(true);
  const [applyUpdateRole, setApplyUpdateRole] = useState(false);
  const [applyingToStaff, setApplyingToStaff] = useState(false);

  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => e.status === 'active')
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [employees]
  );

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (typeFilter !== 'all' && t.employmentType !== typeFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.designation || '').toLowerCase().includes(q) ||
        (t.department || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
      );
    });
  }, [templates, search, typeFilter]);

  const summary = useMemo(() => {
    const monthlyCount = templates.filter((t) => t.monthlySalary > 0).length;
    const dailyCount = templates.filter((t) => t.dailyWage > 0 && t.monthlySalary === 0).length;
    return {
      total: templates.length,
      monthlyCount,
      dailyCount,
    };
  }, [templates]);

  const openCreateModal = (preset?: Omit<SalaryTemplate, 'id'>) => {
    if (templates.length >= MAX_TEMPLATES) {
      onNotify(`Maximum ${MAX_TEMPLATES} salary templates allowed.`, 'error');
      return;
    }
    setEditingTemplateId(null);
    if (preset) {
      setForm(templateToForm({ ...preset, id: `tpl_${Date.now()}` }));
    } else {
      setForm(buildEmptyForm(settings));
    }
    setEditorOpen(true);
  };

  const openEditModal = (tpl: SalaryTemplate) => {
    setEditingTemplateId(tpl.id);
    setForm(templateToForm(tpl));
    setEditorOpen(true);
  };

  const handleDuplicateTemplate = async (tpl: SalaryTemplate) => {
    if (!canEditTemplates || saving) return;
    if (templates.length >= MAX_TEMPLATES) {
      onNotify(`Maximum ${MAX_TEMPLATES} salary templates allowed.`, 'error');
      return;
    }
    setSaving(true);
    try {
      const copy: SalaryTemplate = {
        ...tpl,
        id: `tpl_${Date.now()}`,
        name: `${tpl.name} (Copy)`.slice(0, 60),
      };
      await onSaveTemplates([...templates, copy]);
      onNotify(`Duplicated template "${tpl.name}".`, 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadStarterPresets = async () => {
    if (!canEditTemplates || saving) return;
    const existingNames = new Set(templates.map((t) => t.name.trim().toLowerCase()));
    const availableSlots = Math.max(0, MAX_TEMPLATES - templates.length);
    const toAdd = STARTER_SALARY_TEMPLATES.filter(
      (p) => !existingNames.has(p.name.toLowerCase())
    )
      .slice(0, availableSlots)
      .map((p, idx) => ({
        ...p,
        id: `tpl_${Date.now()}_${idx}`,
      }));

    if (toAdd.length === 0) {
      onNotify('All starter salary templates are already added.', 'info');
      return;
    }
    setSaving(true);
    try {
      await onSaveTemplates([...templates, ...toAdd]);
      onNotify(`Added ${toAdd.length} starter salary templates.`, 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditTemplates || saving) return;
    const trimmedName = form.name.trim().slice(0, 60);
    if (!trimmedName) {
      onNotify('Please enter a template name (e.g., Full-time Monthly).', 'error');
      return;
    }

    const monthlySalary =
      form.payBasis === 'monthly'
        ? Math.min(10000000, Math.max(0, Math.round(Number(form.monthlySalary) || 0)))
        : 0;
    const dailyWage =
      form.payBasis === 'daily'
        ? Math.min(500000, Math.max(0, Math.round(Number(form.dailyWage) || 0)))
        : 0;

    if (monthlySalary <= 0 && dailyWage <= 0) {
      onNotify(
        form.payBasis === 'monthly'
          ? 'Please enter a valid Monthly Salary greater than ₹0.'
          : 'Please enter a valid Daily Wage greater than ₹0.',
        'error'
      );
      return;
    }

    const computedHours =
      Math.max(1, Math.min(24, Number(form.workingHours) || computeShiftDurationHours(form.shiftStartTime, form.shiftEndTime) || 9));

    const nextTemplate: SalaryTemplate = {
      id: editingTemplateId || `tpl_${Date.now()}`,
      name: trimmedName,
      employmentType: form.employmentType,
      description: form.description.trim().slice(0, 140),
      department: (form.department || 'Operations').trim().slice(0, 100),
      designation: form.designation.trim().slice(0, 100),
      monthlySalary,
      dailyWage,
      workingHours: computedHours,
      shiftStartTime: (form.shiftStartTime || '09:30').slice(0, 10),
      shiftEndTime: (form.shiftEndTime || '18:30').slice(0, 10),
      weeklyOff: (form.weeklyOff || 'Sunday').slice(0, 20),
      overtimeRatePerHour: Math.min(
        100000,
        Math.max(0, Math.round((Number(form.overtimeRatePerHour) || 0) * 100) / 100)
      ),
      preferredPayoutMode: form.preferredPayoutMode || '',
    };

    setSaving(true);
    try {
      const updated = editingTemplateId
        ? templates.map((t) => (t.id === editingTemplateId ? nextTemplate : t))
        : [...templates, nextTemplate];
      await onSaveTemplates(updated.slice(0, MAX_TEMPLATES));
      setEditorOpen(false);
      onNotify(
        editingTemplateId
          ? `Updated salary template "${nextTemplate.name}".`
          : `Saved salary template "${nextTemplate.name}".`,
        'success'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTemplate || !canEditTemplates || saving) return;
    setSaving(true);
    try {
      const next = templates.filter((t) => t.id !== deletingTemplate.id);
      await onSaveTemplates(next);
      onNotify(`Deleted template "${deletingTemplate.name}".`, 'info');
      setDeletingTemplate(null);
    } finally {
      setSaving(false);
    }
  };

  const openApplyToStaffModal = (tpl: SalaryTemplate) => {
    setApplyingTemplate(tpl);
    setApplySearch('');
    setSelectedEmpIds([]);
    setApplyUpdateShift(true);
    setApplyUpdateRole(false);
  };

  const handleConfirmApplyToStaff = async () => {
    if (!applyingTemplate || selectedEmpIds.length === 0 || applyingToStaff) return;
    const targets = activeEmployees.filter((e) => selectedEmpIds.includes(e.id));
    if (targets.length === 0) return;
    setApplyingToStaff(true);
    try {
      await onApplyTemplateToEmployees(applyingTemplate, targets, {
        updateShift: applyUpdateShift,
        updateRole: applyUpdateRole,
      });
      setApplyingTemplate(null);
      setSelectedEmpIds([]);
    } finally {
      setApplyingToStaff(false);
    }
  };

  const applyCandidates = useMemo(() => {
    const q = applySearch.trim().toLowerCase();
    return activeEmployees.filter((e) => {
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q) ||
        (e.designation || '').toLowerCase().includes(q)
      );
    });
  }, [activeEmployees, applySearch]);

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2.5 text-[#0F1F3D] dark:text-white font-display font-extrabold text-lg hover:text-[#0062E6] transition-colors min-w-0"
        >
          <span className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shadow-2xs shrink-0">
            <ArrowLeft className="w-4 h-4" />
          </span>
          <div className="text-left min-w-0">
            <div className="leading-tight truncate">Salary Structure Templates</div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              Save reusable pay packages for fast employee onboarding
            </div>
          </div>
        </button>

        {canEditTemplates && (
          <div className="flex items-center gap-2 shrink-0">
            {templates.length < MAX_TEMPLATES && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleLoadStarterPresets()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden sm:inline">Starter Presets</span>
                <span className="sm:hidden">Presets</span>
              </button>
            )}
            <button
              type="button"
              disabled={saving || templates.length >= MAX_TEMPLATES}
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-extrabold shadow-md shadow-blue-600/20 hover:opacity-95 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>New Template</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact Summary Card */}
      <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800">
        <div className="pr-3">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Saved Templates
          </div>
          <div className="font-display font-extrabold text-xl sm:text-2xl text-[#0F1F3D] dark:text-white tabular-nums mt-0.5">
            {summary.total}
            <span className="text-xs font-semibold text-slate-400">/{MAX_TEMPLATES}</span>
          </div>
        </div>
        <div className="px-3">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Monthly Structures
          </div>
          <div className="font-display font-extrabold text-xl sm:text-2xl text-[#0062E6] dark:text-sky-400 tabular-nums mt-0.5">
            {summary.monthlyCount}
          </div>
        </div>
        <div className="pl-3">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Daily Wage / Contract
          </div>
          <div className="font-display font-extrabold text-xl sm:text-2xl text-[#16A34A] dark:text-emerald-400 tabular-nums mt-0.5">
            {summary.dailyCount}
          </div>
        </div>
      </div>

      {/* Search & Employment Type Filter */}
      {templates.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search templates by name, role, or department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-3.5 py-2.5 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-2xl text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'full_time', label: 'Full-time' },
                { id: 'contractor', label: 'Contractor' },
                { id: 'part_time', label: 'Part-time' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                  typeFilter === opt.id
                    ? 'bg-[#0062E6] text-white shadow-2xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty State with Instant Starter Templates */}
      {templates.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-6 sm:p-8 text-center space-y-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
          <div className="w-12 h-12 rounded-2xl bg-[#EBF5FF] dark:bg-blue-950/60 text-[#0062E6] dark:text-sky-400 flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white">
              No Salary Structure Templates Yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Save common compensation packages such as Full-time Monthly, Contractor, or Delivery Driver so you can onboard new employees in one tap.
            </p>
          </div>
          {canEditTemplates && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleLoadStarterPresets()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#EBF5FF] dark:bg-blue-950/60 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 text-xs font-extrabold hover:bg-blue-100/70 transition"
              >
                <Sparkles className="w-4 h-4" />
                <span>Add 4 Starter Templates</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-extrabold shadow-md shadow-blue-600/20 hover:opacity-95 transition"
              >
                <Plus className="w-4 h-4" />
                <span>Create Custom Template</span>
              </button>
            </div>
          )}
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No salary templates match your search or category filter.
        </div>
      ) : (
        /* Template Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredTemplates.map((tpl) => {
            const isDaily = tpl.dailyWage > 0 && tpl.monthlySalary === 0;
            const payoutLabel =
              tpl.preferredPayoutMode === 'upi'
                ? 'UPI'
                : tpl.preferredPayoutMode === 'cash'
                ? 'Cash'
                : tpl.preferredPayoutMode === 'bank_transfer'
                ? 'Bank Transfer'
                : 'Auto';

            return (
              <article
                key={tpl.id}
                className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Title & Pay Amount */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white leading-tight truncate">
                          {tpl.name}
                        </h3>
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#0062E6] dark:text-sky-400">
                          {EMPLOYMENT_TYPE_LABELS[tpl.employmentType] || 'Custom'}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {[tpl.designation, tpl.department].filter(Boolean).join(' · ') || 'General Role'}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-display font-extrabold text-lg sm:text-xl text-[#0F1F3D] dark:text-white tabular-nums leading-none">
                        {isDaily ? formatINR(tpl.dailyWage) : formatINR(tpl.monthlySalary)}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 mt-0.5">
                        {isDaily ? 'per worked day' : 'per month'}
                      </div>
                    </div>
                  </div>

                  {tpl.description && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                      {tpl.description}
                    </p>
                  )}

                  {/* Structure Specs Strip */}
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-mono tabular-nums truncate">
                        {tpl.shiftStartTime}–{tpl.shiftEndTime} ({tpl.workingHours}h)
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 truncate">
                      Off: <strong className="text-slate-800 dark:text-slate-100">{tpl.weeklyOff || 'Sunday'}</strong>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 tabular-nums truncate">
                      OT:{' '}
                      <strong className="text-slate-800 dark:text-slate-100">
                        {tpl.overtimeRatePerHour > 0
                          ? `${formatINR(tpl.overtimeRatePerHour)}/hr`
                          : `Auto (${settings.overtimeMultiplier || 1.5}×)`}
                      </strong>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 truncate">
                      Payout: <strong className="text-slate-800 dark:text-slate-100">{payoutLabel}</strong>
                    </div>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {canManageEmployees && (
                      <button
                        type="button"
                        onClick={() => onUseTemplateForNewEmployee(tpl)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-bold shadow-2xs transition"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>New Employee</span>
                      </button>
                    )}
                    {canManageEmployees && activeEmployees.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openApplyToStaffModal(tpl)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/60 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 text-[11px] font-bold hover:bg-blue-100/70 transition"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Apply to Staff</span>
                      </button>
                    )}
                  </div>

                  {canEditTemplates && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(tpl)}
                        title="Edit template"
                        aria-label={`Edit ${tpl.name}`}
                        className="p-1.5 rounded-xl text-slate-500 hover:text-[#0062E6] hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={saving || templates.length >= MAX_TEMPLATES}
                        onClick={() => void handleDuplicateTemplate(tpl)}
                        title="Duplicate template"
                        aria-label={`Duplicate ${tpl.name}`}
                        className="p-1.5 rounded-xl text-slate-500 hover:text-[#0062E6] hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-40"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setDeletingTemplate(tpl)}
                        title="Delete template"
                        aria-label={`Delete ${tpl.name}`}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT TEMPLATE MODAL */}
      {editorOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setEditorOpen(false)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/60 text-[#0062E6] dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Briefcase className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white leading-tight truncate">
                      {editingTemplateId ? 'Edit Salary Template' : 'Create Salary Template'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      Define reusable pay, shift &amp; overtime structure
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  aria-label="Close template editor"
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitTemplate} className="overflow-y-auto flex-1 p-5 space-y-4 text-xs">
                {/* Quick-Fill Starter Presets when creating */}
                {!editingTemplateId && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      Quick-fill from preset:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {STARTER_SALARY_TEMPLATES.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() =>
                            setForm(templateToForm({ ...preset, id: form.id }))
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-700 dark:text-slate-200 hover:text-[#0062E6] text-[11px] font-bold transition"
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Name & Employment Type */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Template Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      placeholder="e.g., Full-time Monthly, Contractor"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Category
                    </label>
                    <select
                      value={form.employmentType}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          employmentType: e.target.value as SalaryTemplateEmploymentType,
                        })
                      }
                      className="w-full px-3 py-2.5 text-sm font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                    >
                      <option value="full_time">Full-time</option>
                      <option value="contractor">Contractor</option>
                      <option value="part_time">Part-time</option>
                      <option value="custom">Custom</option>
                    </select>
                  </div>
                </div>

                {/* Pay Basis Toggle + Salary Amount + OT Rate */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Pay Basis
                    </span>
                    <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            payBasis: 'monthly',
                            monthlySalary: form.monthlySalary === '0' ? '18000' : form.monthlySalary,
                            dailyWage: '0',
                          })
                        }
                        className={`px-3 py-1.5 rounded-lg transition ${
                          form.payBasis === 'monthly'
                            ? 'bg-white dark:bg-slate-900 text-[#0062E6] dark:text-sky-400 shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Monthly Salary
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            payBasis: 'daily',
                            dailyWage: form.dailyWage === '0' ? '650' : form.dailyWage,
                            monthlySalary: '0',
                          })
                        }
                        className={`px-3 py-1.5 rounded-lg transition ${
                          form.payBasis === 'daily'
                            ? 'bg-white dark:bg-slate-900 text-[#16A34A] dark:text-emerald-400 shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        Daily Wage
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {form.payBasis === 'monthly' ? (
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                          Monthly Salary (₹) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={10000000}
                          step={500}
                          value={form.monthlySalary}
                          onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })}
                          className="w-full px-3.5 py-2.5 font-mono text-sm font-bold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                          Daily Wage (₹ / Day) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={500000}
                          step={50}
                          value={form.dailyWage}
                          onChange={(e) => setForm({ ...form, dailyWage: e.target.value })}
                          className="w-full px-3.5 py-2.5 font-mono text-sm font-bold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Overtime Rate (₹/hr · 0 = Auto)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        step={10}
                        value={form.overtimeRatePerHour}
                        onChange={(e) =>
                          setForm({ ...form, overtimeRatePerHour: e.target.value })
                        }
                        className="w-full px-3.5 py-2.5 font-mono text-sm font-bold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                      />
                    </div>
                  </div>
                </div>

                {/* Shift Timing, Hours & Weekly Off */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Shift Start
                    </label>
                    <input
                      type="time"
                      value={form.shiftStartTime}
                      onChange={(e) => {
                        const start = e.target.value;
                        const hrs = computeShiftDurationHours(start, form.shiftEndTime);
                        setForm({
                          ...form,
                          shiftStartTime: start,
                          workingHours: hrs !== null && hrs > 0 ? String(hrs) : form.workingHours,
                        });
                      }}
                      className="w-full px-2.5 py-2.5 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Shift End
                    </label>
                    <input
                      type="time"
                      value={form.shiftEndTime}
                      onChange={(e) => {
                        const end = e.target.value;
                        const hrs = computeShiftDurationHours(form.shiftStartTime, end);
                        setForm({
                          ...form,
                          shiftEndTime: end,
                          workingHours: hrs !== null && hrs > 0 ? String(hrs) : form.workingHours,
                        });
                      }}
                      className="w-full px-2.5 py-2.5 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Hours / Day
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      step={0.5}
                      value={form.workingHours}
                      onChange={(e) => setForm({ ...form, workingHours: e.target.value })}
                      className="w-full px-2.5 py-2.5 font-mono text-xs font-bold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Weekly Off
                    </label>
                    <select
                      value={form.weeklyOff}
                      onChange={(e) => setForm({ ...form, weeklyOff: e.target.value })}
                      className="w-full px-2.5 py-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {DAYS_OF_WEEK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Default Role, Department & Payout Mode */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Default Designation
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="e.g., Delivery Driver"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      className="w-full px-3 py-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Department
                    </label>
                    <select
                      value={form.department}
                      onChange={(e) => setForm({ ...form, department: e.target.value })}
                      className="w-full px-3 py-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Payout Mode
                    </label>
                    <select
                      value={form.preferredPayoutMode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          preferredPayoutMode: e.target.value as
                            | ''
                            | 'upi'
                            | 'cash'
                            | 'bank_transfer',
                        })
                      }
                      className="w-full px-3 py-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="">Auto</option>
                      <option value="upi">UPI Transfer</option>
                      <option value="cash">Cash</option>
                      <option value="bank_transfer">Bank Transfer</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Short Description (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    placeholder="Notes about this salary package..."
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditorOpen(false)}
                    className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] px-5 py-2 rounded-2xl bg-gradient-to-r from-[#22B55A] to-[#139642] text-white font-extrabold shadow-md shadow-emerald-600/20 inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      {saving
                        ? 'Saving...'
                        : editingTemplateId
                        ? 'Update Template'
                        : 'Save Template'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* APPLY TEMPLATE TO EXISTING STAFF MODAL */}
      {applyingTemplate &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setApplyingTemplate(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white truncate">
                    Apply &ldquo;{applyingTemplate.name}&rdquo;
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                    {applyingTemplate.dailyWage > 0 && applyingTemplate.monthlySalary === 0
                      ? `${formatINR(applyingTemplate.dailyWage)}/day`
                      : `${formatINR(applyingTemplate.monthlySalary)}/mo`}{' '}
                    · {applyingTemplate.shiftStartTime}–{applyingTemplate.shiftEndTime} · OT{' '}
                    {applyingTemplate.overtimeRatePerHour > 0
                      ? `${formatINR(applyingTemplate.overtimeRatePerHour)}/hr`
                      : 'Auto'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setApplyingTemplate(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
                <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 px-3.5 py-2.5">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyUpdateShift}
                      onChange={(e) => setApplyUpdateShift(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#0062E6]"
                    />
                    <span>Update shift &amp; weekly off</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyUpdateRole}
                      onChange={(e) => setApplyUpdateRole(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#0062E6]"
                    />
                    <span>Update role &amp; department</span>
                  </label>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Filter active employees..."
                    value={applySearch}
                    onChange={(e) => setApplySearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                  />
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                  {applyCandidates.map((emp) => {
                    const checked = selectedEmpIds.includes(emp.id);
                    return (
                      <label
                        key={emp.id}
                        className="py-2.5 px-2 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-xl"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedEmpIds((prev) =>
                                prev.includes(emp.id)
                                  ? prev.filter((id) => id !== emp.id)
                                  : [...prev, emp.id]
                              )
                            }
                            className="w-4 h-4 rounded accent-[#0062E6] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {emp.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {emp.employeeCode} · {emp.designation || emp.department}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px] text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
                          {emp.monthlySalary > 0
                            ? `${formatINR(emp.monthlySalary)}/mo`
                            : `${formatINR(emp.dailyWage)}/day`}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                  {selectedEmpIds.length} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={applyingToStaff}
                    onClick={() => setApplyingTemplate(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={selectedEmpIds.length === 0 || applyingToStaff}
                    onClick={() => void handleConfirmApplyToStaff()}
                    className="px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-extrabold disabled:opacity-40"
                  >
                    {applyingToStaff
                      ? 'Applying...'
                      : `Apply to ${selectedEmpIds.length} Staff`}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* DELETE TEMPLATE CONFIRMATION */}
      {deletingTemplate &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setDeletingTemplate(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                Delete Salary Template?
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Remove <strong>{deletingTemplate.name}</strong> from your saved salary templates? Existing employees who used this template will keep their current salaries unchanged.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setDeletingTemplate(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleConfirmDelete()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {saving ? 'Deleting...' : 'Delete Template'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
