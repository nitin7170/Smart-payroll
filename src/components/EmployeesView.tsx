import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookUser,
  Briefcase,
  Building2,
  Calendar,
  CalendarCheck,
  Camera,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Clock,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileBadge2,
  FileText,
  Filter,
  HandCoins,
  Image as ImageIcon,
  IndianRupee,
  Languages,
  Layers,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  MoreVertical,
  PauseCircle,
  Phone,
  Plus,
  QrCode,
  Receipt,
  ScanLine,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  Employee,
  EmployeeStatus,
  PayrollRecord,
  SalaryAdvance,
  SalaryPayment,
  SalaryTemplate,
} from '../types/models';
import {
  computeShiftDurationHours,
  diffDaysISO,
  formatDateDDMMYYYY,
  formatINR,
  formatShortDate,
  generateNextEmployeeCode,
  getCurrentEmployeePayrollCycle,
  getPayrollPeriodLabel,
  getSelectableEmployeePayrollCycles,
  getTodayISO,
} from '../utils/calculations';
import {
  calculatePayrollWithBreakdown,
  computeEmployeePreviousBalance,
  generateEmployeePayrollStatement,
} from '../services/payrollService';
import {
  getPaymentMethodLabel,
  getPayrollPaymentSummary,
  getPayrollStatusLabel,
  isPayrollApprovedForPayment,
  isPayrollEditableStatus,
} from '../services/paymentService';
import {
  generatePaymentReceiptPDF,
  generatePayslipPDF,
  sharePaymentReceiptViaWhatsApp,
} from '../utils/exports';
import { IndividualAttendanceModal } from './attendance/IndividualAttendanceModal';
import { DocumentScannerModal, type KycDocField } from './employees/DocumentScannerModal';
import { AadhaarOfflineVerifyModal } from './employees/AadhaarOfflineVerifyModal';
import { EmployeeDocumentsExportModal } from './employees/EmployeeDocumentsExportModal';
import { SalaryPaymentModal } from './payroll/SalaryPaymentModal';
import { BilingualDigestModal } from './payroll/BilingualDigestModal';
import { isValidAadhaarNumber, normalizeAadhaarDigits } from '../utils/aadhaarOffline';
import {
  EmployeeExtraProfilePanels,
  EmployeeLifecyclePanel,
} from './employees/EmployeeExtraProfilePanels';
import { EditAdvanceModal } from './advances/EditAdvanceModal';
import { AdvanceReceiptPreviewModal } from './advances/AdvanceReceiptPreviewModal';
import { SalaryPaymentReceiptPreviewModal } from './payroll/SalaryPaymentReceiptPreviewModal';

const EMPTY_FORM = (nextCode: string): Omit<Employee, 'adminEmails' | 'clientUpdatedAt'> => ({
  id: nextCode,
  employeeCode: nextCode,
  fullName: '',
  email: '',
  employeeUid: '',
  mobile: '',
  address: '',
  joiningDate: getTodayISO(),
  designation: '',
  department: 'Operations',
  status: 'active',
  monthlySalary: 20000,
  dailyWage: 0,
  workingHours: 9,
  shiftStartTime: '09:30',
  shiftEndTime: '18:30',
  weeklyOff: 'Sunday',
  overtimeRatePerHour: 150,
  noticePeriodDays: 30,
  resignationStatus: '',
  resignationDate: '',
  lastWorkingDate: '',
  exitReason: '',
  noticeBuyoutOrWaived: false,
  bankName: '',
  bankAccountNumber: '',
  bankIfsc: '',
  upiId: '',
  preferredPayoutMode: '',
  aadhaarNumber: '',
  aadhaarDocUrl: '',
  aadhaarVerified: false,
  aadhaarVerifiedAt: '',
  aadhaarVerificationMethod: '',
  panNumber: '',
  panDocUrl: '',
  drivingLicenseNumber: '',
  drivingLicenseExpiry: '',
  drivingLicenseDocUrl: '',
  pfEnabled: false,
  uanNumber: '',
  esiEnabled: false,
  esicNumber: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  photoUrl: '',
});

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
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

const AVATAR_GRADIENTS = [
  'from-sky-400 to-blue-600',
  'from-emerald-400 to-teal-600',
  'from-violet-400 to-purple-600',
  'from-amber-400 to-orange-500',
  'from-rose-400 to-pink-600',
  'from-indigo-400 to-blue-600',
];

type ProfileSubTab =
  | 'overview'
  | 'personal'
  | 'employment'
  | 'salary'
  | 'attendance'
  | 'leave'
  | 'advances'
  | 'work_history'
  | 'expenses'
  | 'documents';

type RegistrationTab = 'personal' | 'job' | 'kyc' | 'bank';

const QUICK_ROLES = [
  'Delivery Boy',
  'Driver',
  'Godown Staff',
  'Helper',
  'Office Staff',
  'Accountant',
  'Supervisor',
  'Manager',
];

const QUICK_SALARIES = [10000, 12000, 15000, 18000, 20000, 25000];
const UPI_HANDLES = ['@ybl', '@okaxis', '@okhdfcbank', '@paytm', '@ibl'];

interface SelectedContactResult {
  name?: string[];
  tel?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: Array<'name' | 'tel' | 'email'>,
      options?: { multiple?: boolean }
    ) => Promise<SelectedContactResult[]>;
  };
}

function getInitials(name: string): string {
  const parts = (name || 'E').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % AVATAR_GRADIENTS.length;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function formatCompactPeriod(startISO: string, endISO: string): string {
  const fmt = (iso: string) => {
    if (!iso) return '—';
    const parts = iso.slice(0, 10).split('-').map(Number);
    if (parts.length !== 3) return iso;
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  };
  return `${fmt(startISO)} – ${fmt(endISO)}`;
}

function formatTenureLabel(joiningDateISO: string, todayISO: string): string {
  if (!joiningDateISO) return '';
  const start = new Date(`${joiningDateISO.slice(0, 10)}T00:00:00`);
  const end = new Date(`${todayISO.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return '';
  const diffDays = Math.floor((end.getTime() - start.getTime()) / 86400000);
  if (diffDays < 30) return diffDays <= 1 ? 'New Joiner' : `${diffDays} Days`;
  const totalMonths = Math.floor(diffDays / 30);
  if (totalMonths < 12) return `${totalMonths} Month${totalMonths === 1 ? '' : 's'}`;
  const years = Math.floor(totalMonths / 12);
  const remMonths = totalMonths % 12;
  return remMonths > 0 ? `${years}y ${remMonths}m` : `${years} Year${years === 1 ? '' : 's'}`;
}

function addDaysISO(isoDate: string, days: number): string {
  if (!isoDate || isoDate.length < 10) return getTodayISO();
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return getTodayISO();
  const dt = new Date(Date.UTC(y, m - 1, d + Math.max(0, Math.round(days))));
  return dt.toISOString().slice(0, 10);
}

function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function normalizePickedPhone(raw: string): string {
  const cleaned = raw.replace(/[^\d+\s-]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 20);
}

function parsePastedContactText(raw: string): { name: string; phone: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { name: '', phone: '' };
  const phoneMatch = trimmed.match(/(?:\+?\d[\d\s\-()]{7,18}\d)/);
  const phone = phoneMatch ? normalizePickedPhone(phoneMatch[0]) : '';
  const nameRaw = phoneMatch
    ? trimmed.replace(phoneMatch[0], ' ').replace(/[:\-|,/]+/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
  return { name: nameRaw.slice(0, 120), phone };
}

function parseVCardContact(vcfText: string): { name: string; phone: string } {
  const lines = vcfText.split(/\r?\n/);
  let name = '';
  let phone = '';
  for (const line of lines) {
    if (!name && /^FN[:;]/i.test(line)) {
      const idx = line.indexOf(':');
      if (idx !== -1) name = line.slice(idx + 1).trim();
    }
    if (!phone && /^TEL[:;]/i.test(line)) {
      const idx = line.indexOf(':');
      if (idx !== -1) phone = normalizePickedPhone(line.slice(idx + 1));
    }
  }
  return { name, phone };
}

function compressPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve('');
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formatAadhaarInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 12);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function compressDocumentImage(file: File, maxChars = 180000): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const tryEncode = (maxDim: number, quality: number): string => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return '';
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL('image/jpeg', quality);
        };

        const presets: Array<[number, number]> = [
          [960, 0.74],
          [820, 0.64],
          [700, 0.54],
          [580, 0.45],
        ];
        for (const [dim, q] of presets) {
          const out = tryEncode(dim, q);
          if (out.length <= maxChars) return resolve(out);
        }
        resolve(tryEncode(480, 0.4).slice(0, maxChars));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const EmployeesView: React.FC = () => {
  const {
    employees,
    attendance,
    leaves,
    payrolls,
    salaryPayments,
    advances,
    settings,
    currentUserProfile,
    navigationIntent,
    clearNavigationIntent,
    navigateTo,
    can,
    notify,
    saveEmployee,
    deleteEmployee,
    savePayroll,
    getAdminEmailsList,
  } = useApp();

  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const [vcfTargetField, setVcfTargetField] = useState<'mobile' | 'emergency'>('mobile');
  const [contactFallbackTarget, setContactFallbackTarget] = useState<'mobile' | 'emergency' | null>(
    null
  );
  const [pastedContactText, setPastedContactText] = useState('');
  const [docPreview, setDocPreview] = useState<{
    title: string;
    subtitle?: string;
    url: string;
  } | null>(null);
  const [scannerTarget, setScannerTarget] = useState<{
    field: KycDocField;
    label: string;
    hint: string;
  } | null>(null);

  const todayISO = getTodayISO();

  // Directory view states
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'on_notice' | EmployeeStatus>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [showDeptFilter, setShowDeptFilter] = useState(false);

  // Selected Profile Screen (stored by ID so edits immediately reflect live DB state)
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileSubTab>('overview');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string | null>(null);
  const [attendanceLogScope, setAttendanceLogScope] = useState<'period' | 'all'>('period');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [markAttendanceOpen, setMarkAttendanceOpen] = useState(false);
  const [paymentModalPayroll, setPaymentModalPayroll] = useState<PayrollRecord | null>(null);
  const [editingAdvance, setEditingAdvance] = useState<SalaryAdvance | null>(null);
  const [previewReceiptAdvance, setPreviewReceiptAdvance] = useState<SalaryAdvance | null>(null);
  const [previewPaymentReceipt, setPreviewPaymentReceipt] = useState<{
    payment: SalaryPayment;
    employee: Employee;
  } | null>(null);
  const canManageAdvances = can('manage_advances');
  const [bilingualDigestRecord, setBilingualDigestRecord] = useState<{
    payroll: PayrollRecord;
    employee: Employee;
    previousMonthBalance: number;
  } | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [docsExportTab, setDocsExportTab] = useState<
    'passbook' | 'salary_cert' | 'experience' | null
  >(null);

  // Reset selected pay period to current whenever switching to another employee
  useEffect(() => {
    setSelectedPeriodKey(null);
    setAttendanceLogScope('period');
  }, [selectedProfileId]);

  // Modals & Full-Page Registration Form state
  const [modalOpen, setModalOpen] = useState(false);
  const [regTab, setRegTab] = useState<RegistrationTab>('personal');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<Employee, 'adminEmails' | 'clientUpdatedAt'>>(() =>
    EMPTY_FORM(generateNextEmployeeCode(employees))
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [shiftEditEmp, setShiftEditEmp] = useState<Employee | null>(null);
  const [shiftEditStart, setShiftEditStart] = useState('09:30');
  const [shiftEditEnd, setShiftEditEnd] = useState('18:30');
  const [shiftEditHours, setShiftEditHours] = useState(9);
  const [shiftEditWeeklyOff, setShiftEditWeeklyOff] = useState('Sunday');
  const [appliedTemplateId, setAppliedTemplateId] = useState<string | null>(null);
  const [aadhaarVerifyOpen, setAadhaarVerifyOpen] = useState(false);

  const canEdit = can('manage_employees');
  const canDelete = can('delete_records');
  const canManagePayroll = can('manage_payroll');
  const salaryTemplates = useMemo(
    () => settings.salaryTemplates || [],
    [settings.salaryTemplates]
  );

  const selectedProfile = useMemo(
    () => (selectedProfileId ? employees.find((e) => e.id === selectedProfileId) || null : null),
    [employees, selectedProfileId]
  );

  useEffect(() => {
    if (!modalOpen) {
      setAppliedTemplateId(null);
    }
  }, [modalOpen]);

  const applyTemplateToForm = (tpl: SalaryTemplate) => {
    const start = tpl.shiftStartTime || settings.workStartTime || '09:30';
    const end = tpl.shiftEndTime || settings.workEndTime || '18:30';
    const hours = tpl.workingHours || computeShiftDurationHours(start, end) || 9;
    setForm((prev) => ({
      ...prev,
      monthlySalary: tpl.monthlySalary,
      dailyWage: tpl.dailyWage,
      workingHours: hours,
      shiftStartTime: start,
      shiftEndTime: end,
      weeklyOff: tpl.weeklyOff || prev.weeklyOff || 'Sunday',
      overtimeRatePerHour: tpl.overtimeRatePerHour,
      preferredPayoutMode: tpl.preferredPayoutMode || prev.preferredPayoutMode || '',
      department: tpl.department || prev.department,
      designation: tpl.designation || prev.designation,
    }));
    setAppliedTemplateId(tpl.id);
    notify(`Applied "${tpl.name}" salary structure template.`, 'info');
  };

  // Deep-link support from Dashboard "Add Employee", Payroll Templates, and Global Search
  useEffect(() => {
    if (!navigationIntent) return;
    if (navigationIntent.employeeSearch) {
      setSelectedProfileId(null);
      setSearch(navigationIntent.employeeSearch);
    }
    if (navigationIntent.openAddEmployee && canEdit) {
      setEditingId(null);
      const nextCode = generateNextEmployeeCode(employees);
      const defaultStart = settings.workStartTime || '09:30';
      const defaultEnd = settings.workEndTime || '18:30';
      const defaultHours = computeShiftDurationHours(defaultStart, defaultEnd) || 9;
      const matchedTemplate = navigationIntent.salaryTemplateId
        ? (settings.salaryTemplates || []).find((t) => t.id === navigationIntent.salaryTemplateId)
        : undefined;

      if (matchedTemplate) {
        const start = matchedTemplate.shiftStartTime || defaultStart;
        const end = matchedTemplate.shiftEndTime || defaultEnd;
        const hours = matchedTemplate.workingHours || computeShiftDurationHours(start, end) || defaultHours;
        setForm({
          ...EMPTY_FORM(nextCode),
          noticePeriodDays: settings.defaultNoticePeriodDays ?? 30,
          department: matchedTemplate.department || 'Operations',
          designation: matchedTemplate.designation || '',
          monthlySalary: matchedTemplate.monthlySalary,
          dailyWage: matchedTemplate.dailyWage,
          workingHours: hours,
          shiftStartTime: start,
          shiftEndTime: end,
          weeklyOff: matchedTemplate.weeklyOff || 'Sunday',
          overtimeRatePerHour: matchedTemplate.overtimeRatePerHour,
          preferredPayoutMode: matchedTemplate.preferredPayoutMode || '',
        });
        setAppliedTemplateId(matchedTemplate.id);
        notify(
          `Pre-filled new employee with "${matchedTemplate.name}" template.`,
          'info'
        );
      } else {
        setForm({
          ...EMPTY_FORM(nextCode),
          noticePeriodDays: settings.defaultNoticePeriodDays ?? 30,
          shiftStartTime: defaultStart,
          shiftEndTime: defaultEnd,
          workingHours: defaultHours,
        });
        setAppliedTemplateId(null);
      }
      setRegTab('personal');
      setModalOpen(true);
    }
    if (navigationIntent.openAddEmployee || navigationIntent.employeeSearch) {
      clearNavigationIntent();
    }
  }, [navigationIntent, canEdit, employees, settings, clearNavigationIntent, notify]);

  // Live KPI metrics from Firestore/Dexie records
  const stats = useMemo(() => {
    const activeCount = employees.filter((e) => e.status === 'active').length;
    const onNoticeCount = employees.filter(
      (e) => e.status === 'active' && e.resignationStatus === 'serving_notice'
    ).length;
    const inactiveCount = employees.filter((e) => e.status !== 'active').length;
    const deptSet = new Set(
      employees.map((e) => e.department?.trim()).filter((d): d is string => Boolean(d))
    );
    return {
      total: employees.length,
      activeCount,
      onNoticeCount,
      inactiveCount,
      departmentCount: deptSet.size,
    };
  }, [employees]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>(DEPARTMENTS);
    employees.forEach((e) => {
      if (e.department?.trim()) set.add(e.department.trim());
    });
    return Array.from(set);
  }, [employees]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter === 'active' && e.status !== 'active') return false;
      if (
        statusFilter === 'on_notice' &&
        !(e.status === 'active' && e.resignationStatus === 'serving_notice')
      ) {
        return false;
      }
      if (statusFilter === 'inactive' && e.status === 'active') return false;
      if (departmentFilter !== 'all' && e.department !== departmentFilter) return false;
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.mobile.includes(q)
      );
    });
  }, [employees, search, statusFilter, departmentFilter]);

  // Live selected-period Attendance & Payroll summary for selected Employee Profile
  const profileContext = useMemo(() => {
    if (!selectedProfile) return null;
    const availableCycles = getSelectableEmployeePayrollCycles(
      selectedProfile.joiningDate,
      settings,
      todayISO,
      12
    );
    const currentCycle =
      availableCycles.find((c) => c.isCurrent) ||
      availableCycles[availableCycles.length - 1] ||
      getCurrentEmployeePayrollCycle(selectedProfile.joiningDate, settings, todayISO);

    const matchedIdx = selectedPeriodKey
      ? availableCycles.findIndex((c) => `${c.startDate}_${c.endDate}` === selectedPeriodKey)
      : -1;
    const currentIdx = availableCycles.findIndex(
      (c) => c.startDate === currentCycle.startDate && c.endDate === currentCycle.endDate
    );
    const selectedCycleIndex =
      matchedIdx >= 0 ? matchedIdx : currentIdx >= 0 ? currentIdx : availableCycles.length - 1;
    const selectedCycle = availableCycles[selectedCycleIndex] || currentCycle;
    const prevCycle = selectedCycleIndex > 0 ? availableCycles[selectedCycleIndex - 1] : null;
    const nextCycle =
      selectedCycleIndex >= 0 && selectedCycleIndex < availableCycles.length - 1
        ? availableCycles[selectedCycleIndex + 1]
        : null;
    const isViewingCurrentCycle =
      selectedCycle.startDate === currentCycle.startDate &&
      selectedCycle.endDate === currentCycle.endDate;

    const existingSelectedPayroll =
      payrolls.find(
        (p) =>
          p.employeeId === selectedProfile.id &&
          p.payrollStartDate === selectedCycle.startDate &&
          p.payrollEndDate === selectedCycle.endDate
      ) || null;

    const existingCurrentPayroll =
      payrolls.find(
        (p) =>
          p.employeeId === selectedProfile.id &&
          p.payrollStartDate === currentCycle.startDate &&
          p.payrollEndDate === currentCycle.endDate
      ) || null;

    const empAllAdvances = advances
      .filter((a) => a.employeeId === selectedProfile.id)
      .sort(
        (a, b) =>
          (b.advanceDate || '').localeCompare(a.advanceDate || '') ||
          (b.clientUpdatedAt || 0) - (a.clientUpdatedAt || 0)
      );
    const empActiveAdvancesTotal =
      Math.round(
        empAllAdvances
          .filter((a) => a.status === 'active' && a.outstandingBalance > 0)
          .reduce((sum, a) => sum + a.outstandingBalance, 0) * 100
      ) / 100;
    const empTotalAdvancesGiven =
      Math.round(empAllAdvances.reduce((sum, a) => sum + a.amount, 0) * 100) / 100;
    const empTotalAdvancesRecovered =
      Math.round(empAllAdvances.reduce((sum, a) => sum + a.recoveredAmount, 0) * 100) / 100;

    const liveCalc = calculatePayrollWithBreakdown({
      employee: selectedProfile,
      payrollStartDate: selectedCycle.startDate,
      payrollEndDate: selectedCycle.endDate,
      cycleNumber: selectedCycle.cycleNumber,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      activeAdvances: advances,
      existingPayrolls: payrolls,
      excludePayrollId: existingSelectedPayroll?.id,
      settings,
      allowances: existingSelectedPayroll?.allowances ?? 0,
      bonus: existingSelectedPayroll?.bonus ?? 0,
      otherDeductions: existingSelectedPayroll?.otherDeductions ?? 0,
      overrideAdvanceRecovery: existingSelectedPayroll
        ? existingSelectedPayroll.advanceRecovery
        : undefined,
      referenceDateISO: todayISO,
      adminEmails: existingSelectedPayroll?.adminEmails || [],
    });

    const summaryRecord = existingSelectedPayroll || liveCalc.record;
    const empAttendance = attendance
      .filter((a) => a.employeeId === selectedProfile.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const periodAttendance = empAttendance.filter(
      (a) => a.date >= selectedCycle.startDate && a.date <= selectedCycle.endDate
    );
    const empPayrolls = payrolls
      .filter((p) => p.employeeId === selectedProfile.id)
      .sort((a, b) => (b.payrollStartDate || b.month).localeCompare(a.payrollStartDate || a.month));
    const empPayments = salaryPayments
      .filter((pm) => pm.employeeId === selectedProfile.id)
      .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '') || b.clientUpdatedAt - a.clientUpdatedAt);

    // Previous Month Carry-Forward Balance (prior unpaid due +₹X or extra-paid credit −₹X)
    const previousBalance = computeEmployeePreviousBalance({
      employee: selectedProfile,
      targetCycleStartDate: selectedCycle.startDate,
      payrolls,
      salaryPayments,
      attendanceRecords: attendance,
      approvedLeaves: leaves,
      settings,
      referenceDateISO: todayISO,
    });

    // Selected-period Paid vs Pending summary (credit-adjusted)
    const selectedPaymentSummary = existingSelectedPayroll
      ? getPayrollPaymentSummary(existingSelectedPayroll, empPayments, previousBalance.totalBalance)
      : null;
    const periodPaidSalary = Math.round((selectedPaymentSummary?.totalPaid ?? 0) * 100) / 100;
    const periodExtraPaid = Math.round((selectedPaymentSummary?.extraPaidAmount ?? 0) * 100) / 100;
    const periodEffectiveStatus = selectedPaymentSummary?.effectiveStatus || existingSelectedPayroll?.status;
    const periodPendingSalary = existingSelectedPayroll
      ? periodEffectiveStatus === 'paid'
        ? 0
        : Math.round(Math.max(0, selectedPaymentSummary?.remainingBalance ?? 0) * 100) / 100
      : Math.round(Math.max(0, summaryRecord.netSalary) * 100) / 100;
    const periodTotalSalary =
      Math.round(Math.max(periodPaidSalary + periodPendingSalary, summaryRecord.netSalary, 0) * 100) / 100;
    const periodPaidProgressPct =
      periodTotalSalary > 0
        ? Math.min(100, Math.round((periodPaidSalary / periodTotalSalary) * 100))
        : periodEffectiveStatus === 'paid'
        ? 100
        : 0;
    const periodLastPayment = selectedPaymentSummary?.activePayments[0] || null;
    const periodStatusText = existingSelectedPayroll
      ? getPayrollStatusLabel(periodEffectiveStatus || existingSelectedPayroll.status)
      : isViewingCurrentCycle
      ? 'Current cycle (live accrual)'
      : summaryRecord.netSalary > 0
      ? 'Payroll not generated yet'
      : 'No attendance logged in period';

    const totalPayableInclPrev =
      Math.round((summaryRecord.netSalary - periodPaidSalary + previousBalance.totalBalance) * 100) /
      100;

    // Lifetime aggregates (chronologically credit-adjusted so prior extra-paid offsets later cycles)
    let totalApprovedSalary = 0;
    let totalPaidSalary = 0;
    let totalOutstandingSalary = 0;
    let paidCyclesCount = 0;
    let pendingCyclesCount = 0;
    let runningEmpPrior = 0;

    const empPayrollsChrono = [...empPayrolls].sort((a, b) =>
      (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
    );
    for (const p of empPayrollsChrono) {
      const pSum = getPayrollPaymentSummary(p, empPayments, runningEmpPrior);
      const eff = pSum.effectiveStatus;
      if (isPayrollApprovedForPayment(eff) || eff === 'paid') {
        totalApprovedSalary += pSum.approvedAmount;
      }
      totalPaidSalary += pSum.totalPaid;
      runningEmpPrior = Math.round((runningEmpPrior + (p.netSalary - pSum.totalPaid)) * 100) / 100;
      if (eff === 'paid') {
        paidCyclesCount += 1;
      } else {
        totalOutstandingSalary += pSum.remainingBalance;
        if (pSum.remainingBalance > 0.005) {
          pendingCyclesCount += 1;
        }
      }
    }

    const currentCycleLiveNet = isViewingCurrentCycle
      ? summaryRecord.netSalary
      : calculatePayrollWithBreakdown({
          employee: selectedProfile,
          payrollStartDate: currentCycle.startDate,
          payrollEndDate: currentCycle.endDate,
          cycleNumber: currentCycle.cycleNumber,
          attendanceRecords: attendance,
          approvedLeaves: leaves,
          activeAdvances: advances,
          existingPayrolls: payrolls,
          excludePayrollId: existingCurrentPayroll?.id,
          settings,
          allowances: existingCurrentPayroll?.allowances ?? 0,
          bonus: existingCurrentPayroll?.bonus ?? 0,
          otherDeductions: existingCurrentPayroll?.otherDeductions ?? 0,
          overrideAdvanceRecovery: existingCurrentPayroll
            ? existingCurrentPayroll.advanceRecovery
            : undefined,
          referenceDateISO: todayISO,
          adminEmails: existingCurrentPayroll?.adminEmails || [],
        }).record.netSalary;

    const currentCycleUnbilledPending =
      !existingCurrentPayroll && currentCycleLiveNet > 0 ? currentCycleLiveNet : 0;
    const totalPendingToDate =
      Math.round((totalOutstandingSalary + currentCycleUnbilledPending) * 100) / 100;
    const totalPaidRounded = Math.round(totalPaidSalary * 100) / 100;
    const lifetimeTotal = Math.round((totalPaidRounded + totalPendingToDate) * 100) / 100;
    const paidProgressPct =
      lifetimeTotal > 0 ? Math.min(100, Math.round((totalPaidRounded / lifetimeTotal) * 100)) : 0;
    const lastActivePayment = empPayments.find((pm) => pm.status !== 'reversed') || null;

    return {
      availableCycles,
      currentCycle,
      selectedCycle,
      prevCycle,
      nextCycle,
      isViewingCurrentCycle,
      existingCurrentPayroll,
      existingSelectedPayroll,
      summaryRecord,
      breakdown: liveCalc.breakdown,
      empAttendance,
      periodAttendance,
      empPayrolls,
      empPayments,
      empAllAdvances,
      empActiveAdvancesTotal,
      empTotalAdvancesGiven,
      empTotalAdvancesRecovered,
      periodPaidSalary,
      periodExtraPaid,
      periodPendingSalary,
      periodTotalSalary,
      periodPaidProgressPct,
      periodLastPayment,
      periodStatusText,
      previousBalance,
      totalPayableInclPrev,
      totalApprovedSalary: Math.round(totalApprovedSalary * 100) / 100,
      totalPaidSalary: totalPaidRounded,
      totalOutstandingSalary: Math.round(totalOutstandingSalary * 100) / 100,
      totalPendingToDate,
      includesCurrentUnbilledCycle: currentCycleUnbilledPending > 0,
      paidCyclesCount,
      pendingCyclesCount: pendingCyclesCount + (currentCycleUnbilledPending > 0 ? 1 : 0),
      lifetimeTotal,
      paidProgressPct,
      lastActivePayment,
    };
  }, [selectedProfile, settings, todayISO, selectedPeriodKey, payrolls, salaryPayments, attendance, leaves, advances]);

  // Actions
  const openAddModal = () => {
    const nextCode = generateNextEmployeeCode(employees);
    const defaultStart = settings.workStartTime || '09:30';
    const defaultEnd = settings.workEndTime || '18:30';
    const defaultHours = computeShiftDurationHours(defaultStart, defaultEnd) || 9;
    setEditingId(null);
    setForm({
      ...EMPTY_FORM(nextCode),
      noticePeriodDays: settings.defaultNoticePeriodDays ?? 30,
      shiftStartTime: defaultStart,
      shiftEndTime: defaultEnd,
      workingHours: defaultHours,
    });
    setRegTab('personal');
    setModalOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditModal = (emp: Employee, initialTab: RegistrationTab = 'personal', presetInactive = false) => {
    const baseNotice = emp.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30;
    setEditingId(emp.id);
    setForm({
      id: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      email: emp.email,
      employeeUid: emp.employeeUid,
      mobile: emp.mobile,
      address: emp.address,
      joiningDate: emp.joiningDate,
      designation: emp.designation,
      department: emp.department,
      status: presetInactive ? 'inactive' : emp.status,
      monthlySalary: emp.monthlySalary,
      dailyWage: emp.dailyWage,
      workingHours: emp.workingHours,
      shiftStartTime: emp.shiftStartTime,
      shiftEndTime: emp.shiftEndTime,
      weeklyOff: emp.weeklyOff,
      overtimeRatePerHour: emp.overtimeRatePerHour,
      salaryCycleModeOverride: emp.salaryCycleModeOverride || '',
      salaryCycleDayOverride: emp.salaryCycleDayOverride ?? 0,
      salaryRevisions: emp.salaryRevisions || [],
      noticePeriodDays: baseNotice,
      resignationStatus: presetInactive ? 'left' : emp.resignationStatus || '',
      resignationDate: emp.resignationDate || (presetInactive ? todayISO : ''),
      lastWorkingDate: emp.lastWorkingDate || (presetInactive ? todayISO : ''),
      exitReason: emp.exitReason || '',
      noticeBuyoutOrWaived: Boolean(emp.noticeBuyoutOrWaived),
      finalSettlementStatus: emp.finalSettlementStatus || '',
      finalSettlementAmount: emp.finalSettlementAmount ?? 0,
      finalSettlementNotes: emp.finalSettlementNotes || '',
      bankName: emp.bankName,
      bankAccountNumber: emp.bankAccountNumber,
      bankIfsc: emp.bankIfsc,
      upiId: emp.upiId || '',
      preferredPayoutMode: emp.preferredPayoutMode || '',
      aadhaarNumber: emp.aadhaarNumber || '',
      aadhaarDocUrl: emp.aadhaarDocUrl || '',
      aadhaarVerified: Boolean(emp.aadhaarVerified),
      aadhaarVerifiedAt: emp.aadhaarVerifiedAt || '',
      aadhaarVerificationMethod: emp.aadhaarVerificationMethod || '',
      panNumber: emp.panNumber || '',
      panDocUrl: emp.panDocUrl || '',
      drivingLicenseNumber: emp.drivingLicenseNumber || '',
      drivingLicenseExpiry: emp.drivingLicenseExpiry || '',
      drivingLicenseDocUrl: emp.drivingLicenseDocUrl || '',
      pfEnabled: Boolean(emp.pfEnabled),
      uanNumber: emp.uanNumber || '',
      esiEnabled: Boolean(emp.esiEnabled),
      esicNumber: emp.esicNumber || '',
      emergencyContactName: emp.emergencyContactName,
      emergencyContactPhone: emp.emergencyContactPhone,
      photoUrl: emp.photoUrl,
    });
    setRegTab(initialTab);
    setModalOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openQuickShiftModal = (emp: Employee) => {
    setShiftEditEmp(emp);
    setShiftEditStart(emp.shiftStartTime || settings.workStartTime || '09:30');
    setShiftEditEnd(emp.shiftEndTime || settings.workEndTime || '18:30');
    setShiftEditHours(emp.workingHours || 9);
    setShiftEditWeeklyOff(emp.weeklyOff || 'Sunday');
  };

  const handleSaveQuickShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftEditEmp) return;
    const updated: Employee = {
      ...shiftEditEmp,
      shiftStartTime: shiftEditStart,
      shiftEndTime: shiftEditEnd,
      workingHours: Math.max(1, Number(shiftEditHours) || 9),
      weeklyOff: shiftEditWeeklyOff,
      clientUpdatedAt: Date.now(),
    };
    await saveEmployee(updated, false);
    setShiftEditEmp(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressPhotoFile(file);
      setForm((prev) => ({ ...prev, photoUrl: dataUrl }));
    } catch {
      notify('Could not process profile photo. Please try a JPG or PNG image.', 'error');
    }
  };

  const handleDocumentUpload = async (
    field: 'aadhaarDocUrl' | 'panDocUrl' | 'drivingLicenseDocUrl',
    label: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify(`Please select an image file (JPG, PNG, or WEBP) for ${label}.`, 'error');
      return;
    }
    try {
      const dataUrl = await compressDocumentImage(file);
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
      notify(`${label} image attached and optimized for cloud sync.`, 'success');
    } catch {
      notify(`Could not process ${label} image. Please try another photo.`, 'error');
    }
  };

  const applyPickedContact = (target: 'mobile' | 'emergency', phone: string, name?: string) => {
    const cleanedPhone = normalizePickedPhone(phone);
    if (!cleanedPhone) {
      notify('Selected contact does not contain a valid phone number.', 'error');
      return;
    }
    setForm((prev) => {
      if (target === 'mobile') {
        return {
          ...prev,
          mobile: cleanedPhone,
          fullName: prev.fullName.trim() ? prev.fullName : (name || '').trim().slice(0, 120),
        };
      }
      return {
        ...prev,
        emergencyContactPhone: cleanedPhone,
        emergencyContactName: prev.emergencyContactName.trim()
          ? prev.emergencyContactName
          : (name || '').trim().slice(0, 120),
      };
    });
    notify(`Imported phone number ${cleanedPhone}${name ? ` (${name})` : ''} from contacts.`);
  };

  const handlePickFromContacts = async (target: 'mobile' | 'emergency') => {
    setVcfTargetField(target);
    const nav = navigator as NavigatorWithContacts;
    const canUseNativeContactPicker =
      !isInsideIframe() && !!nav.contacts && typeof nav.contacts.select === 'function';

    if (canUseNativeContactPicker && nav.contacts) {
      try {
        const picked = await nav.contacts.select(['name', 'tel'], { multiple: false });
        if (!picked || picked.length === 0) return;
        const first = picked[0];
        applyPickedContact(target, first.tel?.[0] || '', first.name?.[0] || '');
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('abort') || msg.toLowerCase().includes('cancel')) {
          return;
        }
      }
    }

    // Open interactive fallback dialog (preserves native gesture for .vcf file upload & clipboard paste)
    setPastedContactText('');
    setContactFallbackTarget(target);
  };

  const handleVcfContactUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const { name, phone } = parseVCardContact(text);
    applyPickedContact(vcfTargetField, phone, name);
    setContactFallbackTarget(null);
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        notify('Tap inside the box below and paste your copied contact.', 'info');
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        notify('Clipboard is empty. Copy a phone number or contact first.', 'info');
        return;
      }
      setPastedContactText(clipText);
      const { name, phone } = parsePastedContactText(clipText);
      if (phone && contactFallbackTarget) {
        applyPickedContact(contactFallbackTarget, phone, name);
        setContactFallbackTarget(null);
      }
    } catch {
      notify('Long-press the text box below and tap Paste.', 'info');
    }
  };

  const handleApplyPastedContact = () => {
    if (!contactFallbackTarget) return;
    const { name, phone } = parsePastedContactText(pastedContactText);
    if (!phone) {
      notify('No valid phone number found. Include at least 8–10 digits.', 'error');
      return;
    }
    applyPickedContact(contactFallbackTarget, phone, name);
    setPastedContactText('');
    setContactFallbackTarget(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) {
      setRegTab('personal');
      notify('Please enter the employee Full Name.', 'error');
      return;
    }
    if (!form.mobile.trim()) {
      setRegTab('personal');
      notify('Please enter a valid Mobile Number.', 'error');
      return;
    }
    if (!form.joiningDate) {
      setRegTab('personal');
      notify('Please select a Joining Date.', 'error');
      return;
    }
    if (!form.designation.trim()) {
      setRegTab('job');
      notify('Please enter or select a Designation in Job & Pay.', 'error');
      return;
    }
    const isLeavingOrOnNotice =
      form.status !== 'active' || form.resignationStatus === 'serving_notice';
    if (isLeavingOrOnNotice && !form.lastWorkingDate?.trim()) {
      setRegTab('job');
      notify(
        'Date of Leaving (Last Working Day) is required when an employee is On Notice, Inactive, Terminated, or Archived.',
        'error'
      );
      return;
    }
    if (form.lastWorkingDate && form.joiningDate && form.lastWorkingDate < form.joiningDate) {
      setRegTab('job');
      notify('Date of Leaving cannot be earlier than the Joining Date.', 'error');
      return;
    }
    const existing = editingId ? employees.find((emp) => emp.id === editingId) : null;
    const normalizedNoticeDays = Math.min(
      180,
      Math.max(0, Math.round(Number(form.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30) || 0))
    );
    const resolvedResignationStatus: '' | 'serving_notice' | 'left' | 'withdrawn' =
      form.status !== 'active'
        ? 'left'
        : form.resignationStatus === 'serving_notice'
        ? 'serving_notice'
        : form.resignationStatus === 'withdrawn'
        ? 'withdrawn'
        : '';
    const record: Employee = {
      ...form,
      // Always preserve original document ID & Employee Code when editing
      id: existing ? existing.id : form.id,
      employeeCode: existing ? existing.employeeCode : form.employeeCode,
      fullName: form.fullName.trim(),
      email: form.email.trim().toLowerCase(),
      mobile: form.mobile.trim(),
      noticePeriodDays: normalizedNoticeDays,
      resignationStatus: resolvedResignationStatus,
      resignationDate: (form.resignationDate || '').trim().slice(0, 15),
      lastWorkingDate: isLeavingOrOnNotice
        ? (form.lastWorkingDate || '').trim().slice(0, 15)
        : '',
      exitReason: (form.exitReason || '').trim().slice(0, 200),
      noticeBuyoutOrWaived: Boolean(form.noticeBuyoutOrWaived),
      upiId: (form.upiId || '').trim().toLowerCase().replace(/\s+/g, '').slice(0, 100),
      preferredPayoutMode: form.preferredPayoutMode || '',
      aadhaarNumber: formatAadhaarInput(form.aadhaarNumber || '').slice(0, 20),
      aadhaarDocUrl: (form.aadhaarDocUrl || '').slice(0, 200000),
      aadhaarVerified: Boolean(form.aadhaarVerified),
      aadhaarVerifiedAt: (form.aadhaarVerifiedAt || '').trim().slice(0, 20),
      aadhaarVerificationMethod: form.aadhaarVerificationMethod || '',
      panNumber: (form.panNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20),
      panDocUrl: (form.panDocUrl || '').slice(0, 200000),
      drivingLicenseNumber: (form.drivingLicenseNumber || '').trim().toUpperCase().slice(0, 30),
      drivingLicenseExpiry: (form.drivingLicenseExpiry || '').trim().slice(0, 15),
      drivingLicenseDocUrl: (form.drivingLicenseDocUrl || '').slice(0, 200000),
      pfEnabled: Boolean(form.pfEnabled),
      uanNumber: (form.uanNumber || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 24),
      esiEnabled: Boolean(form.esiEnabled),
      esicNumber: (form.esicNumber || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 24),
      monthlySalary: Math.max(0, Number(form.monthlySalary) || 0),
      dailyWage: Math.max(0, Number(form.dailyWage) || 0),
      workingHours: Math.max(1, Number(form.workingHours) || 9),
      overtimeRatePerHour: Math.max(0, Number(form.overtimeRatePerHour) || 0),
      adminEmails: existing?.adminEmails?.length ? existing.adminEmails : getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveEmployee(record, !editingId);
    setModalOpen(false);
  };

  const toggleStatus = async (emp: Employee) => {
    if (emp.status === 'active') {
      if (!emp.lastWorkingDate) {
        openEditModal(emp, 'job', true);
        notify('Please enter Date of Leaving (Last Working Day) to mark employee Inactive.', 'info');
        return;
      }
      await saveEmployee(
        {
          ...emp,
          status: 'inactive',
          resignationStatus: 'left',
          clientUpdatedAt: Date.now(),
        },
        false
      );
      return;
    }
    await saveEmployee(
      {
        ...emp,
        status: 'active',
        resignationStatus: '',
        clientUpdatedAt: Date.now(),
      },
      false
    );
  };

  const handleProfilePrimaryPayrollAction = async () => {
    if (!selectedProfile || !profileContext || !canManagePayroll) return;
    const { selectedCycle, existingSelectedPayroll } = profileContext;

    if (!existingSelectedPayroll) {
      const outcome = generateEmployeePayrollStatement({
        employee: selectedProfile,
        cycle: selectedCycle,
        existingPayrolls: payrolls,
        attendanceRecords: attendance,
        approvedLeaves: leaves,
        activeAdvances: advances,
        settings,
        adminEmails: getAdminEmailsList(),
      });
      if (!outcome.ok) {
        notify(outcome.message, 'error');
        return;
      }
      await savePayroll(outcome.record, true);
      notify(
        `Generated payroll (${formatCompactPeriod(
          selectedCycle.startDate,
          selectedCycle.endDate
        )}) for ${selectedProfile.fullName}.`
      );
      return;
    }

    if (isPayrollEditableStatus(existingSelectedPayroll.status)) {
      await savePayroll(
        {
          ...existingSelectedPayroll,
          status: 'approved',
          approvedBy: currentUserProfile?.displayName || 'Admin',
          clientUpdatedAt: Date.now(),
        },
        false
      );
      notify(
        `Approved payroll (${formatCompactPeriod(
          selectedCycle.startDate,
          selectedCycle.endDate
        )}) for ${selectedProfile.fullName}.`
      );
      return;
    }

    if (isPayrollApprovedForPayment(existingSelectedPayroll.status)) {
      setPaymentModalPayroll(existingSelectedPayroll);
      return;
    }

    navigateTo('payroll', {
      payrollEmployeeId: selectedProfile.id,
      payrollRecordId: existingSelectedPayroll.id,
    });
  };

  const renderAvatar = (emp: Employee, size: 'md' | 'lg' = 'md') => {
    const dims = size === 'lg' ? 'w-14 h-14 text-lg' : 'w-11 h-11 text-sm';
    return (
      <div className="relative shrink-0">
        {emp.photoUrl ? (
          <img
            src={emp.photoUrl}
            alt={emp.fullName}
            className={`${dims} rounded-full object-cover border-2 border-white dark:border-slate-800 shadow-xs`}
            referrerPolicy="no-referrer"
          />
        ) : (
          <div
            className={`${dims} rounded-full bg-gradient-to-br ${getAvatarGradient(
              emp.id || emp.fullName
            )} text-white font-display font-extrabold flex items-center justify-center border-2 border-white dark:border-slate-800 shadow-xs`}
          >
            {getInitials(emp.fullName)}
          </div>
        )}
        <span
          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
            emp.status === 'active' ? 'bg-emerald-500' : 'bg-rose-400'
          }`}
        />
      </div>
    );
  };

  const renderStatusBadge = (emp: Employee) => {
    if (emp.status === 'active' && emp.resignationStatus === 'serving_notice') {
      const daysLeft = emp.lastWorkingDate ? diffDaysISO(todayISO, emp.lastWorkingDate) : null;
      const label =
        daysLeft === null
          ? 'On Notice'
          : daysLeft <= 0
          ? 'On Notice · Due'
          : `On Notice · ${daysLeft}d`;
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 bg-[#FFF3CC] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300">
          {label}
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize shrink-0 ${
          emp.status === 'active'
            ? 'bg-[#DDFCE6] text-[#15803D] dark:bg-emerald-950/70 dark:text-emerald-300'
            : 'bg-[#FFE4EA] text-[#D92D5C] dark:bg-rose-950/70 dark:text-rose-300'
        }`}
      >
        {emp.status}
      </span>
    );
  };

  // ============================================================================
  // SHARED MODALS (Add/Edit Employee, Quick Shift Edit, Delete Confirmation)
  // ============================================================================
  const renderModals = () => (
    <>
      {/* Hidden vCard fallback input for Contacts picker */}
      <input
        ref={vcfInputRef}
        type="file"
        accept=".vcf,text/vcard"
        onChange={handleVcfContactUpload}
        className="hidden"
      />

      {/* Full-Size KYC Document Lightbox Viewer (portaled above header/nav) */}
      {docPreview &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
            onClick={() => setDocPreview(null)}
          >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-display font-extrabold text-sm text-slate-900 dark:text-white truncate">
                  {docPreview.title}
                </h4>
                {docPreview.subtitle && (
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {docPreview.subtitle}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={docPreview.url}
                  download={`${docPreview.title.replace(/\s+/g, '_')}.jpg`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0062E6] text-white text-xs font-bold hover:bg-[#0051BF]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save
                </a>
                <button
                  type="button"
                  onClick={() => setDocPreview(null)}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-3 sm:p-4 bg-slate-50 dark:bg-slate-950 flex items-center justify-center max-h-[72vh] overflow-auto">
              <img
                src={docPreview.url}
                alt={docPreview.title}
                className="max-w-full max-h-[65vh] rounded-2xl object-contain shadow-sm"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
          </div>,
          document.body
        )}

      {/* Import Contact Fallback Modal (portaled above header/nav) */}
      {contactFallbackTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setContactFallbackTarget(null)}
          >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-[#059669] to-[#0D9488] px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center shrink-0">
                  <BookUser className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-extrabold text-sm text-white truncate">
                    Import Contact ({contactFallbackTarget === 'mobile' ? 'Mobile' : 'Emergency'})
                  </h3>
                  <p className="text-[11px] text-emerald-50/90 truncate">
                    Paste contact details or choose a .vcf card
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setContactFallbackTarget(null)}
                aria-label="Close import contact dialog"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 text-xs">
              {isInsideIframe() && (
                <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 p-3 space-y-2">
                  <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
                    <strong>Why phonebook didn&apos;t open here:</strong> Android Chrome blocks direct phonebook access inside preview frames. Once you open the app directly in Chrome or install it to your Home Screen, tapping <strong>Contacts</strong> opens your phonebook directly.
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open App Directly in Chrome
                  </a>
                </div>
              )}

              {/* Option 1: Smart Paste from Phonebook / WhatsApp */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-slate-800 dark:text-slate-100">
                    Paste Contact or Phone Number
                  </label>
                  <button
                    type="button"
                    onClick={() => void handlePasteFromClipboard()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] hover:bg-emerald-100"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Paste Clipboard
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={pastedContactText}
                  onChange={(e) => setPastedContactText(e.target.value)}
                  placeholder="e.g. Ramesh Kumar +91 98765 43210"
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white resize-none"
                />
                <button
                  type="button"
                  onClick={handleApplyPastedContact}
                  disabled={!pastedContactText.trim()}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0062E6] hover:bg-[#0051BF] disabled:opacity-40 text-white font-bold transition"
                >
                  <Check className="w-4 h-4" />
                  Fill Name &amp; Number
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                <span>OR</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
              </div>

              {/* Option 2: Native Label File Input for .vcf Contact Card */}
              <label className="w-full min-h-[44px] cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 font-bold transition">
                <Upload className="w-4 h-4 shrink-0" />
                <span>Select .vcf Contact File from Phone</span>
                <input
                  type="file"
                  accept=".vcf,text/vcard"
                  onChange={handleVcfContactUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>
          </div>,
          document.body
        )}

      {/* Quick Manual Shift Timing Modal (portaled above header/nav) */}
      {shiftEditEmp &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setShiftEditEmp(null)}
          >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-md w-full p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0062E6]" />
                <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
                  Edit Shift · {shiftEditEmp.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShiftEditEmp(null)}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveQuickShift} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Shift Start
                  </label>
                  <input
                    type="time"
                    required
                    value={shiftEditStart}
                    onChange={(e) => {
                      const next = e.target.value;
                      setShiftEditStart(next);
                      const hrs = computeShiftDurationHours(next, shiftEditEnd);
                      if (hrs !== null) setShiftEditHours(hrs);
                    }}
                    className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Shift End
                  </label>
                  <input
                    type="time"
                    required
                    value={shiftEditEnd}
                    onChange={(e) => {
                      const next = e.target.value;
                      setShiftEditEnd(next);
                      const hrs = computeShiftDurationHours(shiftEditStart, next);
                      if (hrs !== null) setShiftEditHours(hrs);
                    }}
                    className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Working Hours
                  </label>
                  <input
                    type="number"
                    step={0.5}
                    min={1}
                    max={24}
                    required
                    value={shiftEditHours}
                    onChange={(e) => setShiftEditHours(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Weekly Off
                  </label>
                  <select
                    value={shiftEditWeeklyOff}
                    onChange={(e) => setShiftEditWeeklyOff(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShiftEditEmp(null)}
                  className="px-4 py-2 text-xs font-bold border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold bg-[#16A34A] text-white rounded-xl hover:bg-[#15803D]"
                >
                  Save Shift
                </button>
              </div>
            </form>
          </div>
          </div>,
          document.body
        )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setConfirmDeleteId(null)}
          >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-sm w-full p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white">
              Delete Employee Record?
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This permanently removes employee <strong>{confirmDeleteId}</strong> from active rosters.
              Consider marking them Inactive instead to keep historical records intact.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 text-xs font-bold border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteId;
                  await deleteEmployee(target);
                  if (selectedProfileId === target) {
                    setSelectedProfileId(null);
                  }
                  setConfirmDeleteId(null);
                }}
                className="px-4 py-2 text-xs font-bold bg-rose-600 text-white rounded-xl hover:bg-rose-700"
              >
                Delete Permanently
              </button>
            </div>
          </div>
          </div>,
          document.body
        )}
      {paymentModalPayroll && (
        <SalaryPaymentModal
          payroll={paymentModalPayroll}
          employee={employees.find((e) => e.id === paymentModalPayroll.employeeId)}
          onClose={() => setPaymentModalPayroll(null)}
        />
      )}
      {editingAdvance && (
        <EditAdvanceModal
          advance={editingAdvance}
          employee={employees.find((e) => e.id === editingAdvance.employeeId)}
          onClose={() => setEditingAdvance(null)}
        />
      )}
      {previewReceiptAdvance && (
        <AdvanceReceiptPreviewModal
          advance={previewReceiptAdvance}
          employee={employees.find((e) => e.id === previewReceiptAdvance.employeeId)}
          settings={settings}
          mode="preview"
          onClose={() => setPreviewReceiptAdvance(null)}
          onNotify={notify}
        />
      )}
      {previewPaymentReceipt && (
        <SalaryPaymentReceiptPreviewModal
          payment={previewPaymentReceipt.payment}
          employee={previewPaymentReceipt.employee}
          settings={settings}
          mode="preview"
          onClose={() => setPreviewPaymentReceipt(null)}
          onNotify={notify}
        />
      )}
      {bilingualDigestRecord && (
        <BilingualDigestModal
          payroll={bilingualDigestRecord.payroll}
          employee={bilingualDigestRecord.employee}
          settings={settings}
          advances={advances}
          previousMonthBalance={bilingualDigestRecord.previousMonthBalance}
          onClose={() => setBilingualDigestRecord(null)}
          onNotify={notify}
        />
      )}

      {scannerTarget && (
        <DocumentScannerModal
          docField={scannerTarget.field}
          docLabel={scannerTarget.label}
          docHint={scannerTarget.hint}
          onCapture={(dataUrl, sizeKb) => {
            setForm((prev) => ({ ...prev, [scannerTarget.field]: dataUrl }));
            notify(`${scannerTarget.label} scanned and attached (${sizeKb} KB).`, 'success');
            setScannerTarget(null);
          }}
          onClose={() => setScannerTarget(null)}
        />
      )}

      {aadhaarVerifyOpen && (
        <AadhaarOfflineVerifyModal
          currentName={form.fullName}
          currentMobile={form.mobile}
          currentAddress={form.address}
          currentAadhaarNumber={form.aadhaarNumber || ''}
          onApplyVerified={({
            data,
            applyName,
            applyAddress,
            applyAadhaarNumber,
            applyPhoto,
          }) => {
            setForm((prev) => ({
              ...prev,
              aadhaarVerified: true,
              aadhaarVerifiedAt: todayISO,
              aadhaarVerificationMethod: data.source,
              fullName: applyName && data.fullName ? data.fullName.slice(0, 120) : prev.fullName,
              address: applyAddress && data.address ? data.address.slice(0, 300) : prev.address,
              aadhaarNumber:
                applyAadhaarNumber && data.aadhaarNumber
                  ? formatAadhaarInput(data.aadhaarNumber)
                  : prev.aadhaarNumber,
              photoUrl: applyPhoto && data.photoDataUrl ? data.photoDataUrl : prev.photoUrl,
            }));
            setAadhaarVerifyOpen(false);
            notify(
              `Aadhaar verified offline via ${data.source === 'uidai_xml' ? 'UIDAI Paperless e-KYC XML' : 'UIDAI Official QR'}.`,
              'success'
            );
          }}
          onClose={() => setAadhaarVerifyOpen(false)}
        />
      )}
    </>
  );

  // ============================================================================
  // SCREEN 3: VIBRANT FULL-PAGE EMPLOYEE REGISTRATION / EDIT WORKSPACE
  // ============================================================================
  if (modalOpen) {
    const kycAttachedCount = [
      Boolean(form.aadhaarNumber?.trim() || form.aadhaarDocUrl),
      Boolean(form.panNumber?.trim() || form.panDocUrl),
      Boolean(form.drivingLicenseNumber?.trim() || form.drivingLicenseDocUrl),
    ].filter(Boolean).length;

    const estDailyRate = form.monthlySalary > 0 ? Math.round(form.monthlySalary / 30) : 0;
    const estHourlyRate =
      estDailyRate > 0 && form.workingHours > 0
        ? Math.round(estDailyRate / Math.max(1, form.workingHours))
        : 0;

    const regSteps: {
      id: RegistrationTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      activeGrad: string;
      idleTint: string;
      badge?: string;
    }[] = [
      {
        id: 'personal',
        label: 'Personal',
        icon: User,
        activeGrad: 'from-[#1A85FF] to-[#0062E6] shadow-blue-500/30',
        idleTint: 'text-[#0062E6] dark:text-sky-400',
      },
      {
        id: 'job',
        label: 'Job & Pay',
        icon: Briefcase,
        activeGrad: 'from-[#10B981] to-[#059669] shadow-emerald-500/30',
        idleTint: 'text-emerald-600 dark:text-emerald-400',
      },
      {
        id: 'kyc',
        label: 'KYC Docs',
        icon: ShieldCheck,
        activeGrad: 'from-[#F59E0B] to-[#EA580C] shadow-amber-500/30',
        idleTint: 'text-amber-600 dark:text-amber-400',
        badge: kycAttachedCount > 0 ? `${kycAttachedCount}/3` : undefined,
      },
      {
        id: 'bank',
        label: 'Bank & SOS',
        icon: Wallet,
        activeGrad: 'from-[#6366F1] to-[#4F46E5] shadow-indigo-500/30',
        idleTint: 'text-indigo-600 dark:text-indigo-400',
      },
    ];

    const stepOrder: RegistrationTab[] = ['personal', 'job', 'kyc', 'bank'];
    const currentStepIdx = stepOrder.indexOf(regTab);
    const goPrevStep = () => {
      if (currentStepIdx > 0) setRegTab(stepOrder[currentStepIdx - 1]);
    };
    const goNextStep = () => {
      if (currentStepIdx < stepOrder.length - 1) setRegTab(stepOrder[currentStepIdx + 1]);
    };

    return (
      <div className="max-w-4xl mx-auto space-y-4 pb-8">
        {/* Top Page Back Bar */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            className="inline-flex items-center gap-2 min-h-[44px] pr-2 text-[#0F1F3D] dark:text-white font-display font-extrabold text-base sm:text-lg hover:text-[#0062E6] transition-colors"
          >
            <span className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE7F7] dark:border-slate-800 shadow-2xs flex items-center justify-center shrink-0">
              <ArrowLeft className="w-4.5 h-4.5" />
            </span>
            <span className="truncate">
              {editingId ? 'Edit Employee' : 'Register Employee'}
            </span>
          </button>
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
            {form.employeeCode} · Step {currentStepIdx + 1} of 4
          </div>
        </div>

        {/* Vibrant Hero Anchor: Live Interactive Staff ID Card Preview */}
        <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#0F62FE] via-[#1B7EFF] to-[#083B9C] p-4 sm:p-5 text-white shadow-[0_14px_34px_rgba(15,98,254,0.28)]">
          {/* Subtle Architectural Light Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-14 -right-12 w-48 h-48 rounded-full bg-white/15 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-10 w-44 h-44 rounded-full bg-sky-300/20 blur-2xl"
          />

          <div className="relative flex items-center gap-3.5 sm:gap-4">
            {/* Interactive Staff Photo Avatar */}
            <div className="relative shrink-0">
              <label className="block cursor-pointer group">
                {form.photoUrl ? (
                  <img
                    src={form.photoUrl}
                    alt="Employee profile"
                    className="w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-2xl object-cover ring-2 ring-white/80 shadow-md"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-2xl bg-white/18 border border-white/30 backdrop-blur-sm flex flex-col items-center justify-center shadow-inner group-hover:bg-white/25 transition">
                    {form.fullName.trim() ? (
                      <span className="font-display font-extrabold text-2xl tracking-tight text-white">
                        {getInitials(form.fullName)}
                      </span>
                    ) : (
                      <Camera className="w-7 h-7 text-white/95" />
                    )}
                    <span className="text-[10px] font-bold text-blue-100 mt-0.5">
                      Add Photo
                    </span>
                  </div>
                )}
                <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-[#FFD633] text-[#0F1F3D] border-2 border-[#1372F6] shadow-md flex items-center justify-center group-hover:scale-105 transition">
                  <Camera className="w-3.5 h-3.5" />
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              {form.photoUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, photoUrl: '' })}
                  aria-label="Remove profile photo"
                  className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-rose-500 text-white border-2 border-[#1372F6] flex items-center justify-center shadow-sm hover:bg-rose-600 transition"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Live Staff Identity Readout */}
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-[#FFD633] tracking-wide truncate">
                {settings.businessName || 'Jain Gases Agency'} · {form.employeeCode}
              </div>
              <h2 className="font-display font-extrabold text-lg sm:text-xl text-white leading-tight truncate mt-0.5">
                {form.fullName.trim() || 'New Staff Member'}
              </h2>
              <p className="text-xs text-blue-100/95 truncate mt-0.5">
                {form.designation.trim() || 'Add designation'} · {form.department}
                {form.mobile.trim() ? ` · ${form.mobile.trim()}` : ''}
              </p>
              {appliedTemplateId && (() => {
                const activeTpl = salaryTemplates.find((t) => t.id === appliedTemplateId);
                return activeTpl ? (
                  <p className="text-[11px] font-bold text-[#FFD633] truncate mt-0.5">
                    Template applied: {activeTpl.name}
                  </p>
                ) : null;
              })()}
            </div>
          </div>

          {/* Frosted Live Summary Strip */}
          <div className="relative grid grid-cols-3 divide-x divide-white/20 bg-white/12 backdrop-blur-xs border border-white/15 rounded-2xl mt-4 py-2.5 px-1 text-center">
            <div className="px-1.5">
              <div className="text-[10px] font-medium text-blue-100/90">
                {form.monthlySalary > 0 || !form.dailyWage ? 'Monthly Pay' : 'Daily Wage'}
              </div>
              <div className="font-mono font-extrabold text-xs sm:text-sm text-white tabular-nums mt-0.5 truncate">
                {form.monthlySalary > 0 || !form.dailyWage
                  ? formatINR(form.monthlySalary || 0)
                  : `${formatINR(form.dailyWage)}/day`}
              </div>
            </div>
            <div className="px-1.5">
              <div className="text-[10px] font-medium text-blue-100/90">Shift ({form.workingHours}h)</div>
              <div className="font-mono font-extrabold text-xs sm:text-sm text-white tabular-nums mt-0.5 truncate">
                {form.shiftStartTime}–{form.shiftEndTime}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRegTab('kyc')}
              className="px-1.5 hover:bg-white/10 rounded-r-xl transition text-center"
            >
              <div className="text-[10px] font-medium text-blue-100/90">KYC Docs</div>
              <div className="font-mono font-extrabold text-xs sm:text-sm text-[#FFD633] tabular-nums mt-0.5">
                {kycAttachedCount} / 3 Added
              </div>
            </button>
          </div>
        </div>

        {/* Vibrant 4-Tab Interactive Section Bar */}
        <div
          role="tablist"
          aria-label="Employee registration sections"
          className="grid grid-cols-4 gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-[#DCE7F7] dark:border-slate-800 shadow-[0_4px_16px_rgba(15,23,42,0.05)]"
        >
          {regSteps.map((step) => {
            const Icon = step.icon;
            const isActive = regTab === step.id;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setRegTab(step.id)}
                className={`relative flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 min-h-[52px] sm:min-h-[44px] px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all active:scale-[0.98] ${
                  isActive
                    ? `bg-gradient-to-r ${step.activeGrad} text-white shadow-md`
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : step.idleTint}`} />
                <span className="truncate whitespace-nowrap leading-none">{step.label}</span>
                {step.badge && !isActive && (
                  <span className="hidden sm:inline text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">
                    {step.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Form Body */}
        <form id="employee-registration-form" onSubmit={handleSubmit} className="space-y-4">
          {/* TAB 1: PERSONAL & CONTACT */}
          {regTab === 'personal' && (
            <div className="bg-white dark:bg-slate-900 border border-[#DCE7F7] dark:border-slate-800 rounded-[24px] overflow-hidden shadow-[0_4px_20px_rgba(15,23,42,0.04)]">
              <div className="bg-gradient-to-r from-[#EBF4FF] via-[#F2F8FF] to-[#EEFDF6] dark:from-blue-950/50 dark:via-slate-900 dark:to-emerald-950/20 px-4 sm:px-5 py-3.5 border-b border-[#E1ECFA] dark:border-slate-800 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1A85FF] to-[#0062E6] text-white flex items-center justify-center shadow-sm shrink-0">
                  <User className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white leading-tight">
                    Personal &amp; Contact Information
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Staff name, mobile number from phonebook &amp; joining date
                  </p>
                </div>
              </div>

              <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2.5 px-3 min-h-[48px] rounded-2xl bg-[#F5F9FF] dark:bg-slate-800/80 border border-[#D4E3F8] dark:border-slate-700 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-[#0062E6] focus-within:ring-4 focus-within:ring-blue-500/15 transition">
                    <span className="w-7 h-7 rounded-lg bg-[#E4F0FF] dark:bg-blue-950/70 text-[#0062E6] dark:text-sky-400 flex items-center justify-center shrink-0">
                      <User className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder="e.g., Ramesh Kumar"
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent py-2.5 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                    />
                  </div>
                </div>

                {/* Mobile Number + Contacts Picker */}
                <div>
                  <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                    Mobile Number <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0 flex items-center gap-2.5 px-3 min-h-[48px] rounded-2xl bg-[#F5F9FF] dark:bg-slate-800/80 border border-[#D4E3F8] dark:border-slate-700 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-[#0062E6] focus-within:ring-4 focus-within:ring-blue-500/15 transition">
                      <span className="w-7 h-7 rounded-lg bg-[#E4F0FF] dark:bg-blue-950/70 text-[#0062E6] dark:text-sky-400 flex items-center justify-center shrink-0">
                        <Phone className="w-3.5 h-3.5" />
                      </span>
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        maxLength={20}
                        placeholder="+91 98XXXXXXXX"
                        value={form.mobile}
                        onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                        className="flex-1 min-w-0 bg-transparent py-2.5 text-sm font-mono font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handlePickFromContacts('mobile')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[48px] rounded-2xl bg-gradient-to-r from-[#10B981] to-[#059669] text-white text-xs font-extrabold shadow-sm shadow-emerald-600/25 hover:opacity-95 active:scale-[0.98] whitespace-nowrap shrink-0 transition"
                      title="Pick mobile number from device Contacts"
                    >
                      <BookUser className="w-4 h-4" />
                      <span>Contacts</span>
                    </button>
                  </div>
                </div>

                {/* Joining Date */}
                <div>
                  <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                    Joining Date <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2.5 px-3 min-h-[48px] rounded-2xl bg-[#F5F9FF] dark:bg-slate-800/80 border border-[#D4E3F8] dark:border-slate-700 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-[#0062E6] focus-within:ring-4 focus-within:ring-blue-500/15 transition">
                    <span className="w-7 h-7 rounded-lg bg-[#E4F0FF] dark:bg-blue-950/70 text-[#0062E6] dark:text-sky-400 flex items-center justify-center shrink-0">
                      <Calendar className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="date"
                      value={form.joiningDate}
                      onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent py-2.5 text-sm font-mono font-semibold text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                </div>

                {/* Work Email */}
                <div>
                  <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                    Work Email <span className="font-medium text-slate-400">· Optional</span>
                  </label>
                  <div className="flex items-center gap-2.5 px-3 min-h-[48px] rounded-2xl bg-[#F5F9FF] dark:bg-slate-800/80 border border-[#D4E3F8] dark:border-slate-700 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-[#0062E6] focus-within:ring-4 focus-within:ring-blue-500/15 transition">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF2FF] dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                      <Mail className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="email"
                      maxLength={150}
                      placeholder="name@company.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent py-2.5 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                    />
                  </div>
                </div>

                {/* Residential Address */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                    Residential Address <span className="font-medium text-slate-400">· Optional</span>
                  </label>
                  <div className="flex items-center gap-2.5 px-3 min-h-[48px] rounded-2xl bg-[#F5F9FF] dark:bg-slate-800/80 border border-[#D4E3F8] dark:border-slate-700 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-[#0062E6] focus-within:ring-4 focus-within:ring-blue-500/15 transition">
                    <span className="w-7 h-7 rounded-lg bg-[#E6FAF0] dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <MapPin className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="House / Street / Locality / City"
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent py-2.5 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: JOB, SHIFT & SALARY */}
          {regTab === 'job' && (
            <div className="space-y-4">
              {/* Quick-Apply Salary Structure Template Bar */}
              <div className="bg-white dark:bg-slate-900 border border-[#D4E3F8] dark:border-slate-800 rounded-[24px] overflow-hidden shadow-[0_4px_20px_rgba(15,23,42,0.04)]">
                <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#F5F9FF] dark:bg-slate-900/70">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#0052CC] text-white flex items-center justify-center shrink-0">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white leading-tight">
                        Salary Structure Templates
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {salaryTemplates.length > 0
                          ? 'One tap fills salary, shift, weekly off, OT rate & default role'
                          : 'Save common pay structures in Payroll to speed up onboarding'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      navigateTo('payroll', { payrollViewTab: 'templates' });
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0052CC] dark:text-sky-400 hover:underline shrink-0"
                  >
                    <span>{salaryTemplates.length > 0 ? 'Manage Templates' : 'Create Templates'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {salaryTemplates.length > 0 && (
                  <div className="p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {salaryTemplates.map((tpl) => {
                      const isApplied = appliedTemplateId === tpl.id;
                      const payLabel =
                        tpl.monthlySalary > 0
                          ? `${formatINR(tpl.monthlySalary)}/mo`
                          : `${formatINR(tpl.dailyWage)}/day`;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyTemplateToForm(tpl)}
                          className={`text-left px-3.5 py-2.5 rounded-2xl border transition flex items-center justify-between gap-3 ${
                            isApplied
                              ? 'border-[#0052CC] bg-[#EBF5FF] dark:bg-blue-950/50 dark:border-sky-500 ring-2 ring-blue-500/15'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:border-[#BFD8FA] hover:bg-white dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                                {tpl.name}
                              </span>
                              {isApplied && (
                                <Check className="w-3.5 h-3.5 text-[#0052CC] dark:text-sky-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                              {payLabel} · {tpl.workingHours}h · Off: {tpl.weeklyOff}
                              {tpl.overtimeRatePerHour > 0
                                ? ` · OT ${formatINR(tpl.overtimeRatePerHour)}/hr`
                                : ''}
                            </p>
                          </div>
                          <span className="text-[11px] font-bold text-[#0052CC] dark:text-sky-400 shrink-0">
                            {isApplied ? 'Applied' : 'Apply'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Role & Department Card */}
              <div className="bg-white dark:bg-slate-900 border border-[#D4EEE0] dark:border-slate-800 rounded-[24px] overflow-hidden shadow-[0_4px_20px_rgba(15,23,42,0.04)]">
                <div className="bg-gradient-to-r from-[#E9FBF1] via-[#F2FEF7] to-[#EBF5FF] dark:from-emerald-950/45 dark:via-slate-900 dark:to-blue-950/25 px-4 sm:px-5 py-3.5 border-b border-[#D9F2E4] dark:border-slate-800 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#10B981] to-[#059669] text-white flex items-center justify-center shadow-sm shrink-0">
                    <Briefcase className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white leading-tight">
                      Role, Department &amp; Status
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Tap a quick role or department to fill instantly
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  {/* Designation + Quick Role Tap Chips */}
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Designation <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex items-center gap-2.5 px-3 min-h-[48px] rounded-2xl bg-[#F4FBF7] dark:bg-slate-800/80 border border-[#C9EBD8] dark:border-slate-700 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-emerald-500 focus-within:ring-4 focus-within:ring-emerald-500/15 transition">
                      <span className="w-7 h-7 rounded-lg bg-[#DCF8E9] dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Briefcase className="w-3.5 h-3.5" />
                      </span>
                      <input
                        type="text"
                        maxLength={100}
                        placeholder="e.g., Delivery Boy, Driver, Godown Staff"
                        value={form.designation}
                        onChange={(e) => setForm({ ...form, designation: e.target.value })}
                        className="flex-1 min-w-0 bg-transparent py-2.5 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {QUICK_ROLES.map((roleName) => {
                        const selected =
                          form.designation.trim().toLowerCase() === roleName.toLowerCase();
                        return (
                          <button
                            key={roleName}
                            type="button"
                            onClick={() => setForm({ ...form, designation: roleName })}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition whitespace-nowrap ${
                              selected
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            {roleName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Department Visual Selector */}
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Department <span className="text-rose-500">*</span>
                    </label>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                      {departmentOptions.map((dept) => {
                        const selected = form.department === dept;
                        return (
                          <button
                            key={dept}
                            type="button"
                            onClick={() => setForm({ ...form, department: dept })}
                            className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-bold border transition truncate ${
                              selected
                                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white border-transparent shadow-sm'
                                : 'bg-[#F8FAFD] dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-[#DDE7F6] dark:border-slate-700 hover:border-blue-300'
                            }`}
                          >
                            {dept}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Employment Status Segmented Control */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                        Employment Status
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'active', label: 'Active', activeClass: 'bg-emerald-600 text-white shadow-sm' },
                            { id: 'inactive', label: 'Inactive / Left', activeClass: 'bg-amber-500 text-white shadow-sm' },
                            { id: 'terminated', label: 'Terminated', activeClass: 'bg-rose-600 text-white shadow-sm' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              if (st.id === 'active') {
                                setForm({
                                  ...form,
                                  status: 'active',
                                  resignationStatus:
                                    form.resignationStatus === 'serving_notice' ? 'serving_notice' : '',
                                });
                              } else {
                                setForm({
                                  ...form,
                                  status: st.id,
                                  resignationStatus: 'left',
                                  lastWorkingDate: form.lastWorkingDate || todayISO,
                                  resignationDate: form.resignationDate || todayISO,
                                });
                              }
                            }}
                            className={`min-h-[42px] rounded-xl text-xs font-extrabold border transition ${
                              form.status === st.id
                                ? `${st.activeClass} border-transparent`
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Notice Period Policy Field */}
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-xs font-extrabold text-[#1E293B] dark:text-slate-200">
                          Notice Period Policy (Days)
                        </label>
                        <span className="text-[10px] font-semibold text-slate-400">
                          Default: {settings.defaultNoticePeriodDays ?? 30}d
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[15, 30, 45, 60, 90].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              const nextLwd =
                                form.resignationStatus === 'serving_notice' && form.resignationDate
                                  ? addDaysISO(form.resignationDate, d)
                                  : form.lastWorkingDate;
                              setForm({
                                ...form,
                                noticePeriodDays: d,
                                lastWorkingDate: nextLwd,
                              });
                            }}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                              (form.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30) === d
                                ? 'bg-[#0062E6] text-white border-transparent shadow-xs'
                                : 'bg-[#F8FAFD] dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-[#DDE7F6] dark:border-slate-700'
                            }`}
                          >
                            {d === 30 ? '30d (1 Mo)' : d === 60 ? '60d (2 Mo)' : `${d}d`}
                          </button>
                        ))}
                        <input
                          type="number"
                          min={0}
                          max={180}
                          value={form.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30}
                          onChange={(e) => {
                            const d = Math.min(180, Math.max(0, Number(e.target.value) || 0));
                            const nextLwd =
                              form.resignationStatus === 'serving_notice' && form.resignationDate
                                ? addDaysISO(form.resignationDate, d)
                                : form.lastWorkingDate;
                            setForm({
                              ...form,
                              noticePeriodDays: d,
                              lastWorkingDate: nextLwd,
                            });
                          }}
                          className="w-16 px-2.5 py-1.5 rounded-xl text-xs font-mono font-bold text-center border border-[#D4E3F8] dark:border-slate-700 bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                        />
                      </div>
                    </div>

                    {/* Serving Notice Toggle (when Active) */}
                    {form.status === 'active' && (
                      <label className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 cursor-pointer">
                        <div>
                          <div className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
                            Employee Serving Resignation Notice Period?
                          </div>
                          <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                            Keeps employee Active for attendance &amp; payroll until Date of Leaving.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={form.resignationStatus === 'serving_notice'}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            const rDate = form.resignationDate || todayISO;
                            const nDays =
                              form.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30;
                            setForm({
                              ...form,
                              resignationStatus: checked ? 'serving_notice' : '',
                              resignationDate: checked ? rDate : '',
                              lastWorkingDate: checked ? addDaysISO(rDate, nDays) : '',
                            });
                          }}
                          className="w-4 h-4 accent-amber-600 rounded shrink-0"
                        />
                      </label>
                    )}

                    {/* Mandatory Date of Leaving & Resignation Box (when Inactive/Terminated/Archived OR Serving Notice) */}
                    {(form.status !== 'active' || form.resignationStatus === 'serving_notice') && (
                      <div
                        className={`p-3.5 rounded-2xl border space-y-2.5 ${
                          form.status !== 'active'
                            ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
                            : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {form.status !== 'active'
                            ? 'Date of Leaving & Exit Details'
                            : 'Notice Period Schedule'}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                              Resignation Date
                            </label>
                            <input
                              type="date"
                              value={form.resignationDate || ''}
                              onChange={(e) => {
                                const nextR = e.target.value;
                                const nDays =
                                  form.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30;
                                setForm({
                                  ...form,
                                  resignationDate: nextR,
                                  lastWorkingDate:
                                    form.resignationStatus === 'serving_notice' && nextR
                                      ? addDaysISO(nextR, nDays)
                                      : form.lastWorkingDate,
                                });
                              }}
                              className="w-full px-3 py-2 min-h-[42px] text-xs font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-extrabold text-rose-700 dark:text-rose-300 mb-1">
                              Date of Leaving (Last Working Day) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="date"
                              required
                              value={form.lastWorkingDate || ''}
                              onChange={(e) => setForm({ ...form, lastWorkingDate: e.target.value })}
                              className="w-full px-3 py-2 min-h-[42px] text-xs font-mono font-bold border border-rose-300 dark:border-rose-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                            Exit / Resignation Reason <span className="font-normal text-slate-400">· Optional</span>
                          </label>
                          <input
                            type="text"
                            maxLength={200}
                            value={form.exitReason || ''}
                            onChange={(e) => setForm({ ...form, exitReason: e.target.value })}
                            placeholder="e.g. Better opportunity, Relocation, Personal..."
                            className="w-full px-3 py-2 min-h-[40px] text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Salary & Shift Card */}
              <div className="bg-white dark:bg-slate-900 border border-[#D4EEE0] dark:border-slate-800 rounded-[24px] p-4 sm:p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] space-y-4">
                {/* Highlighted Monthly Salary Box */}
                <div className="rounded-2xl bg-gradient-to-br from-[#ECFDF5] via-[#F2FEF8] to-[#E8F4FF] dark:from-emerald-950/40 dark:to-slate-800/80 border border-[#BCEBD2] dark:border-emerald-800/60 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                      Monthly Salary (₹) <span className="text-rose-500">*</span>
                    </label>
                    {estDailyRate > 0 && (
                      <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        ≈ {formatINR(estDailyRate)}/day · {formatINR(estHourlyRate)}/hr
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 px-3.5 min-h-[52px] rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 focus-within:ring-4 focus-within:ring-emerald-500/20 transition">
                    <span className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <IndianRupee className="w-4 h-4" />
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={form.monthlySalary}
                      onChange={(e) => setForm({ ...form, monthlySalary: Number(e.target.value) })}
                      className="flex-1 min-w-0 bg-transparent py-2 text-lg font-mono font-extrabold text-emerald-950 dark:text-white tabular-nums outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SALARIES.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setForm({ ...form, monthlySalary: amt })}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-mono font-bold tabular-nums transition ${
                          form.monthlySalary === amt
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-white/90 dark:bg-slate-900 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        ₹{(amt / 1000).toFixed(0)}k
                      </button>
                    ))}
                  </div>
                </div>

                {/* Daily Wage & Overtime */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Daily Wage <span className="font-medium text-slate-400">· Optional</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.dailyWage}
                      onChange={(e) => setForm({ ...form, dailyWage: Number(e.target.value) })}
                      className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Overtime (₹/hr)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.overtimeRatePerHour}
                      onChange={(e) =>
                        setForm({ ...form, overtimeRatePerHour: Number(e.target.value) })
                      }
                      className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none transition"
                    />
                  </div>
                </div>

                {/* Shift Timing & Hours */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Shift Start
                    </label>
                    <input
                      type="time"
                      value={form.shiftStartTime}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        const calcHrs = computeShiftDurationHours(nextStart, form.shiftEndTime);
                        setForm({
                          ...form,
                          shiftStartTime: nextStart,
                          workingHours: calcHrs ?? form.workingHours,
                        });
                      }}
                      className="w-full px-2.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Shift End
                    </label>
                    <input
                      type="time"
                      value={form.shiftEndTime}
                      onChange={(e) => {
                        const nextEnd = e.target.value;
                        const calcHrs = computeShiftDurationHours(form.shiftStartTime, nextEnd);
                        setForm({
                          ...form,
                          shiftEndTime: nextEnd,
                          workingHours: calcHrs ?? form.workingHours,
                        });
                      }}
                      className="w-full px-2.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Hrs / Day
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={form.workingHours}
                      onChange={(e) => setForm({ ...form, workingHours: Number(e.target.value) })}
                      className="w-full px-2.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none"
                    />
                  </div>
                </div>

                {/* Individual Salary Cycle Configuration (Section 4 & 7) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                      Salary Cycle Rule
                    </label>
                    <select
                      value={form.salaryCycleModeOverride || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          salaryCycleModeOverride: e.target.value as '' | 'joining_date' | 'fixed_day',
                        })
                      }
                      className="w-full px-3 py-2.5 min-h-[46px] text-xs font-bold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="">Company Default ({settings.payrollCycleMode === 'joining_date' ? 'Joining Date' : `Fixed Day ${settings.payrollCycleDay}`})</option>
                      <option value="joining_date">Employee Joining Date Cycle</option>
                      <option value="fixed_day">Custom Fixed Cycle Day</option>
                    </select>
                  </div>
                  {form.salaryCycleModeOverride === 'fixed_day' && (
                    <div>
                      <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                        Cycle Start Day (1–31)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={form.salaryCycleDayOverride ?? settings.payrollCycleDay ?? 1}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            salaryCycleDayOverride: Math.max(1, Math.min(31, Number(e.target.value) || 1)),
                          })
                        }
                        className="w-full px-3 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>

                {/* Weekly Off Tappable Day Bar */}
                <div>
                  <label className="block text-xs font-extrabold text-[#1E293B] dark:text-slate-200 mb-1.5">
                    Weekly Off Day
                  </label>
                  <div className="grid grid-cols-7 gap-1">
                    {DAYS_OF_WEEK.map((day) => {
                      const active = form.weeklyOff === day;
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => setForm({ ...form, weeklyOff: day })}
                          className={`min-h-[42px] rounded-xl text-[11px] font-extrabold transition ${
                            active
                              ? 'bg-[#0062E6] text-white shadow-sm'
                              : 'bg-[#F5F9FF] dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-50'
                          }`}
                        >
                          {day.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Statutory PF (EPF) & ESI (ESIC) Opt-In */}
                <div className="rounded-2xl border border-indigo-100 dark:border-indigo-900/50 bg-[#F7F9FF] dark:bg-indigo-950/20 p-3.5 space-y-3">
                  <div>
                    <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white">
                      Statutory PF &amp; ESI (Optional)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {settings.pfEnabled || settings.esiEnabled
                        ? 'Select applicable statutory deductions for this employee.'
                        : 'Agency-level PF/ESI is currently Off in Settings → Payroll Policy. You can still store UAN / ESIC numbers now.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="text-xs font-bold text-[#0F1F3D] dark:text-white">
                          PF (EPF) Applicable
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(form.pfEnabled)}
                          onChange={(e) => setForm({ ...form, pfEnabled: e.target.checked })}
                          className="w-4 h-4 accent-[#0062E6] rounded"
                        />
                      </label>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          UAN Number (12 digits)
                        </label>
                        <input
                          type="text"
                          maxLength={24}
                          placeholder="e.g., 100912345678"
                          value={form.uanNumber || ''}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              uanNumber: e.target.value.toUpperCase().replace(/\s+/g, '').slice(0, 24),
                            })
                          }
                          className="w-full px-3 py-2 text-xs font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-3">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="text-xs font-bold text-[#0F1F3D] dark:text-white">
                          ESI (ESIC) Applicable
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(form.esiEnabled)}
                          onChange={(e) => setForm({ ...form, esiEnabled: e.target.checked })}
                          className="w-4 h-4 accent-[#0062E6] rounded"
                        />
                      </label>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          ESIC IP Number
                        </label>
                        <input
                          type="text"
                          maxLength={24}
                          placeholder="e.g., 3112345678"
                          value={form.esicNumber || ''}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              esicNumber: e.target.value.toUpperCase().replace(/\s+/g, '').slice(0, 24),
                            })
                          }
                          className="w-full px-3 py-2 text-xs font-mono font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: IDENTITY & KYC DOCUMENTS (CAMERA SCAN + FILE UPLOAD + VISUAL STATUS) */}
          {regTab === 'kyc' && (() => {
            const getDataUrlSizeKb = (url?: string): number => {
              if (!url) return 0;
              if (url.startsWith('data:')) {
                const commaIdx = url.indexOf(',');
                const b64 = commaIdx >= 0 ? url.slice(commaIdx + 1) : url;
                return Math.max(1, Math.round(((b64.length * 3) / 4) / 1024));
              }
              return 0;
            };

            const aadhaarHasPhoto = Boolean(form.aadhaarDocUrl);
            const panHasPhoto = Boolean(form.panDocUrl);
            const dlHasPhoto = Boolean(form.drivingLicenseDocUrl);
            const uploadedPhotoCount = [aadhaarHasPhoto, panHasPhoto, dlHasPhoto].filter(Boolean).length;

            const renderDocStatus = (hasPhoto: boolean, hasNumber: boolean, url?: string) => {
              if (hasPhoto) {
                const kb = getDataUrlSizeKb(url);
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{kb > 0 ? `Uploaded · ${kb} KB` : 'Uploaded'}</span>
                  </span>
                );
              }
              if (hasNumber) {
                return (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 shrink-0">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>No Photo</span>
                  </span>
                );
              }
              return (
                <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 shrink-0">
                  Pending
                </span>
              );
            };

            return (
              <div className="bg-white dark:bg-slate-900 border border-[#F2DFBA] dark:border-slate-800 rounded-[24px] overflow-hidden shadow-[0_4px_20px_rgba(15,23,42,0.04)]">
                {/* KYC Header */}
                <div className="bg-gradient-to-r from-[#FFF7E6] via-[#FFFBF0] to-[#ECFEFF] dark:from-amber-950/40 dark:via-slate-900 dark:to-teal-950/30 px-4 sm:px-5 py-3.5 border-b border-[#F4E3C3] dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F59E0B] to-[#EA580C] text-white flex items-center justify-center shadow-sm shrink-0">
                      <ShieldCheck className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white leading-tight truncate">
                        Identity &amp; KYC Documents
                      </h3>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        Scan cards directly with camera or upload image files · All optional
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {uploadedPhotoCount}/3 Scanned
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {kycAttachedCount}/3 Filled
                    </div>
                  </div>
                </div>

                {/* Visual Document Checklist & Upload Progress Strip */}
                <div className="px-4 sm:px-5 py-3 bg-slate-50/80 dark:bg-slate-950/40 border-b border-slate-200/80 dark:border-slate-800 space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { label: 'Aadhaar', uploaded: aadhaarHasPhoto, hasNum: Boolean(form.aadhaarNumber?.trim()) },
                      { label: 'PAN', uploaded: panHasPhoto, hasNum: Boolean(form.panNumber?.trim()) },
                      { label: 'Licence', uploaded: dlHasPhoto, hasNum: Boolean(form.drivingLicenseNumber?.trim()) },
                    ].map((item) => (
                      <div key={item.label} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full transition-colors ${
                            item.uploaded
                              ? 'bg-emerald-500'
                              : item.hasNum
                              ? 'bg-amber-400'
                              : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                        />
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                            {item.label}
                          </span>
                          <span
                            className={`font-semibold truncate ${
                              item.uploaded
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : item.hasNum
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {item.uploaded ? 'Uploaded' : item.hasNum ? 'No Photo' : 'Pending'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Styled Indian Aadhaar Card */}
                  <div
                    className={`rounded-2xl overflow-hidden bg-gradient-to-b from-[#F4F9FF] to-[#FFFFFF] dark:from-slate-800/90 dark:to-slate-900 border shadow-xs flex flex-col transition-colors ${
                      aadhaarHasPhoto
                        ? 'border-emerald-300 dark:border-emerald-700/70'
                        : 'border-[#C8DFF9] dark:border-slate-700'
                    }`}
                  >
                    <div className="h-1.5 bg-gradient-to-r from-[#FF9933] via-[#FFFFFF] to-[#138808]" />
                    <div className="p-3.5 flex-1 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-[#E4F0FF] dark:bg-blue-950/70 text-[#0062E6] dark:text-sky-400 flex items-center justify-center shrink-0">
                            <CreditCard className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                              Aadhaar Card
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              12-digit UID
                            </div>
                          </div>
                        </div>
                        {renderDocStatus(
                          aadhaarHasPhoto,
                          Boolean(form.aadhaarNumber?.trim()),
                          form.aadhaarDocUrl
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={14}
                          placeholder="1234 5678 9012"
                          value={form.aadhaarNumber || ''}
                          onChange={(e) => {
                            const formatted = formatAadhaarInput(e.target.value);
                            const digitsChanged =
                              normalizeAadhaarDigits(formatted) !==
                              normalizeAadhaarDigits(form.aadhaarNumber || '');
                            setForm({
                              ...form,
                              aadhaarNumber: formatted,
                              ...(digitsChanged
                                ? {
                                    aadhaarVerified: false,
                                    aadhaarVerifiedAt: '',
                                    aadhaarVerificationMethod: '',
                                  }
                                : {}),
                            });
                          }}
                          className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono font-bold tracking-wider tabular-nums border border-[#C6DCF7] dark:border-slate-600 rounded-xl bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-[#0062E6] focus:ring-2 focus:ring-blue-500/20 outline-none"
                        />

                        {(() => {
                          const aadhaarDigits = normalizeAadhaarDigits(form.aadhaarNumber || '');
                          const checksumValid =
                            aadhaarDigits.length === 12 && isValidAadhaarNumber(aadhaarDigits);
                          const checksumInvalid =
                            aadhaarDigits.length === 12 && !checksumValid;
                          return (
                            <div className="space-y-1.5">
                              {checksumValid && (
                                <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    Valid Aadhaar checksum
                                    {form.aadhaarVerified
                                      ? ` · UIDAI Verified (${form.aadhaarVerificationMethod === 'uidai_xml' ? 'XML' : 'QR'})`
                                      : ''}
                                  </span>
                                </div>
                              )}
                              {checksumInvalid && (
                                <div className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Invalid Aadhaar number (checksum mismatch)</span>
                                </div>
                              )}
                              {!checksumValid && !checksumInvalid && form.aadhaarVerified && (
                                <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    UIDAI Verified ({form.aadhaarVerificationMethod === 'uidai_xml' ? 'e-KYC XML' : 'Official QR'})
                                  </span>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => setAadhaarVerifyOpen(true)}
                                className={`w-full min-h-[38px] px-3 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition ${
                                  form.aadhaarVerified
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70'
                                    : 'bg-[#EEF5FF] dark:bg-slate-800 border-[#C6DCF7] dark:border-slate-600 text-[#0052CC] dark:text-sky-300 hover:bg-blue-100/80 dark:hover:bg-slate-700'
                                }`}
                              >
                                {form.aadhaarVerified ? (
                                  <>
                                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                    <span>UIDAI Verified · Re-verify</span>
                                  </>
                                ) : (
                                  <>
                                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                                    <span>Verify via UIDAI QR / XML</span>
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })()}
                      </div>

                      {form.aadhaarDocUrl ? (
                        <div className="space-y-2 mt-auto">
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                title: 'Aadhaar Card',
                                subtitle: form.aadhaarNumber || form.fullName,
                                url: form.aadhaarDocUrl || '',
                              })
                            }
                            className="relative group w-full h-32 rounded-xl overflow-hidden border border-emerald-300 dark:border-emerald-700 bg-white block shadow-2xs"
                          >
                            <img
                              src={form.aadhaarDocUrl}
                              alt="Aadhaar Card preview"
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Saved
                            </span>
                            <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-bold inline-flex items-center gap-1">
                              <Eye className="w-3 h-3" /> View
                            </span>
                          </button>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setScannerTarget({
                                  field: 'aadhaarDocUrl',
                                  label: 'Aadhaar Card',
                                  hint: 'Align the 12-digit Aadhaar front side inside the guide frame',
                                })
                              }
                              className="inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-[#0052CC] hover:bg-[#0041A3] text-white text-[11px] font-bold transition"
                            >
                              <ScanLine className="w-3.5 h-3.5" /> Rescan
                            </button>
                            <label className="cursor-pointer inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-blue-50 dark:bg-slate-800 border border-[#C6DCF7] dark:border-slate-600 text-[11px] font-bold text-[#0062E6] dark:text-sky-300 hover:bg-blue-100">
                              <Upload className="w-3.5 h-3.5" /> File
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  void handleDocumentUpload('aadhaarDocUrl', 'Aadhaar Card', e)
                                }
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setForm({ ...form, aadhaarDocUrl: '' })}
                              className="inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/50 text-[11px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Clear
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-auto rounded-xl border border-dashed border-[#A8CCF5] dark:border-slate-600 bg-white/90 dark:bg-slate-950/50 p-3 flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setScannerTarget({
                                field: 'aadhaarDocUrl',
                                label: 'Aadhaar Card',
                                hint: 'Align the 12-digit Aadhaar front side inside the guide frame',
                              })
                            }
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#0052CC] hover:bg-[#0041A3] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-2xs transition"
                          >
                            <Camera className="w-4 h-4" />
                            <span>Scan with Camera</span>
                          </button>
                          <label className="cursor-pointer w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-50/80 dark:bg-slate-800 border border-[#C6DCF7] dark:border-slate-600 hover:bg-blue-100/70 dark:hover:bg-slate-700 text-xs font-bold text-[#0052CC] dark:text-sky-300 inline-flex items-center justify-center gap-1.5 transition">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload Image File</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) =>
                                void handleDocumentUpload('aadhaarDocUrl', 'Aadhaar Card', e)
                              }
                              className="hidden"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Styled Indian PAN Card */}
                  <div
                    className={`rounded-2xl overflow-hidden bg-gradient-to-b from-[#FFF9EB] to-[#FFFFFF] dark:from-slate-800/90 dark:to-slate-900 border shadow-xs flex flex-col transition-colors ${
                      panHasPhoto
                        ? 'border-emerald-300 dark:border-emerald-700/70'
                        : 'border-[#F2D9A2] dark:border-slate-700'
                    }`}
                  >
                    <div className="h-1.5 bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#EA580C]" />
                    <div className="p-3.5 flex-1 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-[#FEF0D1] dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                              PAN Card
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              10-char Tax ID
                            </div>
                          </div>
                        </div>
                        {renderDocStatus(
                          panHasPhoto,
                          Boolean(form.panNumber?.trim()),
                          form.panDocUrl
                        )}
                      </div>

                      <input
                        type="text"
                        maxLength={10}
                        placeholder="ABCDE1234F"
                        value={form.panNumber || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            panNumber: e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9]/g, '')
                              .slice(0, 10),
                          })
                        }
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono font-bold uppercase tracking-wider border border-[#ECD39A] dark:border-slate-600 rounded-xl bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none"
                      />

                      {form.panDocUrl ? (
                        <div className="space-y-2 mt-auto">
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                title: 'PAN Card',
                                subtitle: form.panNumber || form.fullName,
                                url: form.panDocUrl || '',
                              })
                            }
                            className="relative group w-full h-32 rounded-xl overflow-hidden border border-emerald-300 dark:border-emerald-700 bg-white block shadow-2xs"
                          >
                            <img
                              src={form.panDocUrl}
                              alt="PAN Card preview"
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Saved
                            </span>
                            <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-bold inline-flex items-center gap-1">
                              <Eye className="w-3 h-3" /> View
                            </span>
                          </button>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setScannerTarget({
                                  field: 'panDocUrl',
                                  label: 'PAN Card',
                                  hint: 'Align the Income Tax PAN card inside the guide frame',
                                })
                              }
                              className="inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition"
                            >
                              <ScanLine className="w-3.5 h-3.5" /> Rescan
                            </button>
                            <label className="cursor-pointer inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-amber-50 dark:bg-slate-800 border border-[#ECD39A] dark:border-slate-600 text-[11px] font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100">
                              <Upload className="w-3.5 h-3.5" /> File
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  void handleDocumentUpload('panDocUrl', 'PAN Card', e)
                                }
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setForm({ ...form, panDocUrl: '' })}
                              className="inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/50 text-[11px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Clear
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-auto rounded-xl border border-dashed border-[#E8C57B] dark:border-slate-600 bg-white/90 dark:bg-slate-950/50 p-3 flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setScannerTarget({
                                field: 'panDocUrl',
                                label: 'PAN Card',
                                hint: 'Align the Income Tax PAN card inside the guide frame',
                              })
                            }
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-2xs transition"
                          >
                            <Camera className="w-4 h-4" />
                            <span>Scan with Camera</span>
                          </button>
                          <label className="cursor-pointer w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-50/80 dark:bg-slate-800 border border-[#ECD39A] dark:border-slate-600 hover:bg-amber-100/70 dark:hover:bg-slate-700 text-xs font-bold text-amber-800 dark:text-amber-300 inline-flex items-center justify-center gap-1.5 transition">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload Image File</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) =>
                                void handleDocumentUpload('panDocUrl', 'PAN Card', e)
                              }
                              className="hidden"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Styled Indian Driving Licence Card */}
                  <div
                    className={`rounded-2xl overflow-hidden bg-gradient-to-b from-[#EEFDFA] to-[#FFFFFF] dark:from-slate-800/90 dark:to-slate-900 border shadow-xs flex flex-col transition-colors ${
                      dlHasPhoto
                        ? 'border-emerald-300 dark:border-emerald-700/70'
                        : 'border-[#B5E8DF] dark:border-slate-700'
                    }`}
                  >
                    <div className="h-1.5 bg-gradient-to-r from-[#0D9488] via-[#14B8A6] to-[#059669]" />
                    <div className="p-3.5 flex-1 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-[#D8F9F2] dark:bg-teal-950/70 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                            <Car className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-[#0F1F3D] dark:text-white truncate">
                              Driving Licence
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              Driver / Delivery ID
                            </div>
                          </div>
                        </div>
                        {renderDocStatus(
                          dlHasPhoto,
                          Boolean(form.drivingLicenseNumber?.trim()),
                          form.drivingLicenseDocUrl
                        )}
                      </div>

                      <input
                        type="text"
                        maxLength={30}
                        placeholder="DL-0420220012345"
                        value={form.drivingLicenseNumber || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            drivingLicenseNumber: e.target.value.toUpperCase().slice(0, 30),
                          })
                        }
                        className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono font-bold uppercase tracking-wide border border-[#A5E0D6] dark:border-slate-600 rounded-xl bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 outline-none"
                      />

                      <div>
                        <label className="block text-[11px] font-bold text-teal-900 dark:text-teal-200 mb-1">
                          Licence Expiry Date (30-Day Renewal Radar)
                        </label>
                        <input
                          type="date"
                          value={form.drivingLicenseExpiry || ''}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              drivingLicenseExpiry: e.target.value.slice(0, 15),
                            })
                          }
                          className="w-full px-3 py-2 min-h-[40px] text-xs font-mono font-bold border border-[#A5E0D6] dark:border-slate-600 rounded-xl bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 outline-none"
                        />
                      </div>

                      {form.drivingLicenseDocUrl ? (
                        <div className="space-y-2 mt-auto">
                          <button
                            type="button"
                            onClick={() =>
                              setDocPreview({
                                title: 'Driving Licence',
                                subtitle: form.drivingLicenseNumber || form.fullName,
                                url: form.drivingLicenseDocUrl || '',
                              })
                            }
                            className="relative group w-full h-32 rounded-xl overflow-hidden border border-emerald-300 dark:border-emerald-700 bg-white block shadow-2xs"
                          >
                            <img
                              src={form.drivingLicenseDocUrl}
                              alt="Driving Licence preview"
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Saved
                            </span>
                            <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-bold inline-flex items-center gap-1">
                              <Eye className="w-3 h-3" /> View
                            </span>
                          </button>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setScannerTarget({
                                  field: 'drivingLicenseDocUrl',
                                  label: 'Driving Licence',
                                  hint: 'Align the Driving Licence card inside the guide frame',
                                })
                              }
                              className="inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold transition"
                            >
                              <ScanLine className="w-3.5 h-3.5" /> Rescan
                            </button>
                            <label className="cursor-pointer inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-teal-50 dark:bg-slate-800 border border-[#A5E0D6] dark:border-slate-600 text-[11px] font-bold text-teal-800 dark:text-teal-300 hover:bg-teal-100">
                              <Upload className="w-3.5 h-3.5" /> File
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  void handleDocumentUpload(
                                    'drivingLicenseDocUrl',
                                    'Driving Licence',
                                    e
                                  )
                                }
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setForm({ ...form, drivingLicenseDocUrl: '' })}
                              className="inline-flex items-center justify-center gap-1 min-h-[38px] rounded-xl bg-rose-50 dark:bg-rose-950/50 text-[11px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Clear
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-auto rounded-xl border border-dashed border-[#8DDAD0] dark:border-slate-600 bg-white/90 dark:bg-slate-950/50 p-3 flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setScannerTarget({
                                field: 'drivingLicenseDocUrl',
                                label: 'Driving Licence',
                                hint: 'Align the Driving Licence card inside the guide frame',
                              })
                            }
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-2xs transition"
                          >
                            <Camera className="w-4 h-4" />
                            <span>Scan with Camera</span>
                          </button>
                          <label className="cursor-pointer w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-50/80 dark:bg-slate-800 border border-[#A5E0D6] dark:border-slate-600 hover:bg-teal-100/70 dark:hover:bg-slate-700 text-xs font-bold text-teal-800 dark:text-teal-300 inline-flex items-center justify-center gap-1.5 transition">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload Image File</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) =>
                                void handleDocumentUpload(
                                  'drivingLicenseDocUrl',
                                  'Driving Licence',
                                  e
                                )
                              }
                              className="hidden"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB 4: BANK, UPI & EMERGENCY CONTACT */}
          {regTab === 'bank' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Bank & UPI Card */}
              <div className="bg-white dark:bg-slate-900 border border-[#DCE5FA] dark:border-slate-800 rounded-[24px] overflow-hidden shadow-[0_4px_20px_rgba(15,23,42,0.04)]">
                <div className="bg-gradient-to-r from-[#EEF2FF] via-[#F2F6FF] to-[#EBF5FF] dark:from-indigo-950/50 dark:to-slate-900 px-4 py-3.5 border-b border-[#E0E7FA] dark:border-slate-800 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#6366F1] to-[#4F46E5] text-white flex items-center justify-center shadow-sm shrink-0">
                    <Wallet className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h3 className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white leading-tight">
                      UPI &amp; Bank Account
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      For 1-tap salary &amp; advance transfers
                    </p>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <label className="block text-xs font-extrabold text-indigo-900 dark:text-indigo-200 mb-1">
                      UPI ID (GPay / PhonePe / Paytm)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., 9876543210@ybl"
                      maxLength={100}
                      value={form.upiId || ''}
                      onChange={(e) =>
                        setForm({ ...form, upiId: e.target.value.replace(/\s+/g, '') })
                      }
                      className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono font-bold border border-[#C7D4FA] dark:border-indigo-800 rounded-2xl bg-[#F3F6FF] dark:bg-indigo-950/35 text-slate-900 dark:text-white focus:bg-white focus:border-indigo-500 outline-none transition"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {UPI_HANDLES.map((handle) => (
                        <button
                          key={handle}
                          type="button"
                          onClick={() => {
                            const base = (
                              form.upiId?.split('@')[0] ||
                              form.mobile.replace(/\D/g, '').slice(-10) ||
                              ''
                            ).trim();
                            if (base) {
                              setForm({ ...form, upiId: `${base}${handle}` });
                            } else {
                              setForm({ ...form, upiId: handle });
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-mono font-bold hover:bg-indigo-100 transition"
                        >
                          {handle}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                      Preferred Salary Payout Mode
                    </label>
                    <select
                      value={form.preferredPayoutMode || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          preferredPayoutMode: e.target.value as '' | 'upi' | 'cash' | 'bank_transfer',
                        })
                      }
                      className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none transition"
                    >
                      <option value="">Auto (UPI if set, else Cash)</option>
                      <option value="upi">UPI Transfer</option>
                      <option value="cash">Cash (Include in Note Denomination Sheet)</option>
                      <option value="bank_transfer">Bank Transfer (NEFT / IMPS)</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    placeholder="Bank Name (e.g., SBI / HDFC Bank)"
                    maxLength={100}
                    value={form.bankName}
                    onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                    className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none transition"
                  />
                  <input
                    type="text"
                    placeholder="Account Number"
                    maxLength={40}
                    value={form.bankAccountNumber}
                    onChange={(e) => setForm({ ...form, bankAccountNumber: e.target.value })}
                    className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none transition"
                  />
                  <input
                    type="text"
                    placeholder="IFSC Code"
                    maxLength={20}
                    value={form.bankIfsc}
                    onChange={(e) => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })}
                    className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold uppercase border border-[#D4E3F8] dark:border-slate-700 rounded-2xl bg-[#F5F9FF] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-[#0062E6] outline-none transition"
                  />
                </div>
              </div>

              {/* Emergency Contact Card */}
              <div className="bg-white dark:bg-slate-900 border border-[#F8DCE4] dark:border-slate-800 rounded-[24px] overflow-hidden shadow-[0_4px_20px_rgba(15,23,42,0.04)] flex flex-col">
                <div className="bg-gradient-to-r from-[#FFF0F3] via-[#FFF5F7] to-[#FFF7ED] dark:from-rose-950/45 dark:to-slate-900 px-4 py-3.5 border-b border-[#FBE2E8] dark:border-slate-800 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F43F5E] to-[#E11D48] text-white flex items-center justify-center shadow-sm shrink-0">
                    <Phone className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h3 className="font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white leading-tight">
                      Emergency Contact (SOS)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Family or guardian contact · Optional
                    </p>
                  </div>
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col">
                  <input
                    type="text"
                    placeholder="Family / Guardian Name"
                    maxLength={120}
                    value={form.emergencyContactName}
                    onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                    className="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold border border-[#F5D6DF] dark:border-slate-700 rounded-2xl bg-[#FFF9FA] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-rose-500 outline-none transition"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="Emergency Phone Number"
                      maxLength={20}
                      value={form.emergencyContactPhone}
                      onChange={(e) =>
                        setForm({ ...form, emergencyContactPhone: e.target.value })
                      }
                      className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[46px] text-sm font-mono font-semibold border border-[#F5D6DF] dark:border-slate-700 rounded-2xl bg-[#FFF9FA] dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white focus:border-rose-500 outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => void handlePickFromContacts('emergency')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[46px] rounded-2xl bg-gradient-to-r from-[#10B981] to-[#059669] text-white text-xs font-extrabold shadow-sm hover:opacity-95 whitespace-nowrap shrink-0 transition"
                      title="Pick emergency contact from Contacts"
                    >
                      <BookUser className="w-4 h-4" />
                      <span>Contacts</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1 mt-auto">
                    Recommended for delivery drivers and field staff so management can reach family quickly if needed.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Action Bar (cleanly in document flow, always reachable above bottom nav) */}
          <div className="bg-white dark:bg-slate-900 border border-[#DCE7F7] dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-[0_6px_22px_rgba(15,23,42,0.06)] flex flex-wrap items-center justify-between gap-2.5">
            {currentStepIdx > 0 ? (
              <button
                type="button"
                onClick={goPrevStep}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold inline-flex items-center gap-1.5 transition"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold transition"
              >
                Cancel
              </button>
            )}

            <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end">
              {currentStepIdx < stepOrder.length - 1 && (
                <button
                  type="button"
                  onClick={goNextStep}
                  className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#EBF4FF] dark:bg-blue-950/60 border border-[#BFD8FA] dark:border-blue-800 text-[#0062E6] dark:text-sky-300 text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-blue-100 transition whitespace-nowrap"
                >
                  <span>Next</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                className="flex-1 sm:flex-none min-h-[46px] px-5 sm:px-6 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] via-[#0062E6] to-[#0050C8] hover:opacity-95 active:scale-[0.98] text-white text-xs sm:text-sm font-extrabold shadow-md shadow-blue-600/25 inline-flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>{editingId ? 'Save Changes' : 'Register Employee'}</span>
              </button>
            </div>
          </div>
        </form>

        {renderModals()}
      </div>
    );
  }

  // ============================================================================
  // SCREEN 2: INDIVIDUAL EMPLOYEE PROFILE
  // ============================================================================
  if (selectedProfile && profileContext) {
    const {
      availableCycles,
      currentCycle,
      selectedCycle,
      prevCycle,
      nextCycle,
      isViewingCurrentCycle,
      existingSelectedPayroll,
      summaryRecord,
      empAttendance,
      periodAttendance,
      empPayrolls,
      empAllAdvances,
      empActiveAdvancesTotal,
      empTotalAdvancesGiven,
      empTotalAdvancesRecovered,
      periodPaidSalary,
      periodExtraPaid,
      periodPendingSalary,
      periodTotalSalary,
      periodPaidProgressPct,
      periodLastPayment,
      periodStatusText,
      previousBalance,
      totalPayableInclPrev,
    } = profileContext;

    const tenure = formatTenureLabel(selectedProfile.joiningDate, todayISO);
    const totalOffAndHolidayCurrent = summaryRecord.weeklyOffDays + summaryRecord.holidayDays;
    const isExtraPaid = summaryRecord.netSalary < 0;
    const selectedPeriodCompact = formatCompactPeriod(
      selectedCycle.startDate,
      selectedCycle.endDate
    );
    const selectedCycleKey = `${selectedCycle.startDate}_${selectedCycle.endDate}`;
    const visibleAttendanceRows =
      attendanceLogScope === 'period' ? periodAttendance : empAttendance;
    const markAttendanceDefaultDate = isViewingCurrentCycle
      ? todayISO
      : selectedCycle.endDate < todayISO
      ? selectedCycle.endDate
      : selectedCycle.startDate;

    return (
      <div className="max-w-3xl mx-auto space-y-4 pb-6">
        {/* Top Bar: ← Employee Profile ... Edit | ⋮ */}
        <div className="flex items-center justify-between pt-0.5">
          <button
            type="button"
            onClick={() => {
              setSelectedProfileId(null);
              setProfileMenuOpen(false);
              setMoreMenuOpen(false);
            }}
            className="inline-flex items-center gap-2.5 text-slate-900 dark:text-white font-display font-extrabold text-lg hover:text-blue-600 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Employee Profile</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setDocsExportTab('passbook')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#0052CC] dark:text-sky-300 text-xs font-bold hover:bg-blue-100/80 dark:hover:bg-blue-950 transition-colors"
              title="Download Annual Passbook, Salary Certificate & Experience Letter PDFs"
            >
              <FileBadge2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Passbook &amp; PDFs</span>
              <span className="sm:hidden">PDFs</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => openEditModal(selectedProfile)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Edit Employee"
                aria-label="Edit Employee"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="More options"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-40 py-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setDocsExportTab('passbook');
                      }}
                      className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <FileBadge2 className="w-4 h-4 text-[#0062E6]" />
                      Passbook &amp; Certificates
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            openEditModal(selectedProfile);
                          }}
                          className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                        >
                          <Edit3 className="w-4 h-4 text-blue-600" />
                          Edit Full Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            openQuickShiftModal(selectedProfile);
                          }}
                          className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                        >
                          <Clock className="w-4 h-4 text-amber-600" />
                          Edit Shift Timing
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            void toggleStatus(selectedProfile);
                          }}
                          className="w-full px-3.5 py-2.5 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                        >
                          {selectedProfile.status === 'active' ? (
                            <>
                              <UserX className="w-4 h-4 text-amber-600" />
                              Mark Inactive
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-4 h-4 text-emerald-600" />
                              Mark Active
                            </>
                          )}
                        </button>
                      </>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setConfirmDeleteId(selectedProfile.id);
                        }}
                        className="w-full px-3.5 py-2.5 text-left font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete Employee
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Hero Profile Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            {renderAvatar(selectedProfile, 'lg')}
            <div className="min-w-0">
              <div className="font-display font-extrabold text-base text-slate-900 dark:text-white truncate">
                {selectedProfile.fullName}
              </div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                {selectedProfile.employeeCode} · {selectedProfile.department}
                {selectedProfile.designation &&
                selectedProfile.designation.toLowerCase() !==
                  selectedProfile.department.toLowerCase()
                  ? ` (${selectedProfile.designation})`
                  : ''}
              </div>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                <Calendar className="w-3.5 h-3.5 text-[#1A85FF] shrink-0" />
                <span>
                  Joined: {formatShortDate(selectedProfile.joiningDate)}
                  {tenure ? ` (${tenure})` : ''}
                </span>
              </div>
              {selectedProfile.status === 'active' &&
                selectedProfile.resignationStatus === 'serving_notice' &&
                selectedProfile.lastWorkingDate && (
                  <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                    Notice Period · LWD: {formatShortDate(selectedProfile.lastWorkingDate)}
                  </div>
                )}
              {selectedProfile.status !== 'active' && selectedProfile.lastWorkingDate && (
                <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                  Left: {formatShortDate(selectedProfile.lastWorkingDate)}
                </div>
              )}
            </div>
          </div>
          <div className="self-start">{renderStatusBadge(selectedProfile)}</div>
        </div>

        {/* 4 Pastel Quick Module Tiles (Attendance | Payroll | Pay Advance | Documents) */}
        <div className="grid grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setProfileTab('attendance')}
            className={`rounded-2xl bg-gradient-to-b from-[#E4F3FF] to-[#CBE7FF] dark:from-sky-950/70 dark:to-sky-900/40 border p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-all active:scale-95 ${
              profileTab === 'attendance'
                ? 'border-blue-500 ring-2 ring-blue-500/20'
                : 'border-sky-200/70 dark:border-sky-800/70'
            }`}
          >
            <CalendarCheck className="w-5 h-5 text-[#0062E6] dark:text-sky-300" />
            <span className="text-[11px] font-bold text-slate-800 dark:text-sky-100">Attendance</span>
          </button>

          <button
            type="button"
            onClick={() => setProfileTab('salary')}
            className={`rounded-2xl bg-gradient-to-b from-[#FFF5CC] to-[#FFE594] dark:from-amber-950/70 dark:to-amber-900/40 border p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-all active:scale-95 ${
              profileTab === 'salary'
                ? 'border-amber-500 ring-2 ring-amber-500/20'
                : 'border-amber-200/70 dark:border-amber-800/70'
            }`}
          >
            <Wallet className="w-5 h-5 text-amber-600 dark:text-amber-300" />
            <span className="text-[11px] font-bold text-slate-800 dark:text-amber-100">Payroll</span>
          </button>

          <button
            type="button"
            onClick={() => setProfileTab('advances')}
            className={`rounded-2xl bg-gradient-to-b from-[#DFFCE8] to-[#C0F4D1] dark:from-emerald-950/70 dark:to-emerald-900/40 border p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-all active:scale-95 ${
              profileTab === 'advances'
                ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                : 'border-emerald-200/70 dark:border-emerald-800/70'
            }`}
          >
            <HandCoins className="w-5 h-5 text-emerald-600 dark:text-emerald-300" />
            <span className="text-[11px] font-bold text-slate-800 dark:text-emerald-100">Advances</span>
          </button>

          <button
            type="button"
            onClick={() => setProfileTab('documents')}
            className={`rounded-2xl bg-gradient-to-b from-[#F2E8FF] to-[#DFCEFF] dark:from-purple-950/70 dark:to-purple-900/40 border p-2.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs transition-all active:scale-95 ${
              profileTab === 'documents'
                ? 'border-purple-500 ring-2 ring-purple-500/20'
                : 'border-purple-200/70 dark:border-purple-800/70'
            }`}
          >
            <FileText className="w-5 h-5 text-purple-600 dark:text-purple-300" />
            <span className="text-[11px] font-bold text-slate-800 dark:text-purple-100">Documents</span>
          </button>
        </div>

        {/* 5 Sub-Navigation Pills: Overview | Personal | Employment | Salary | More ▾ */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'personal', label: 'Personal' },
              { id: 'employment', label: 'Employment' },
              { id: 'salary', label: 'Salary' },
            ] as const
          ).map((tab) => {
            const active = profileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setProfileTab(tab.id);
                  setMoreMenuOpen(false);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                  active
                    ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}

          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                profileTab === 'attendance' ||
                profileTab === 'leave' ||
                profileTab === 'advances' ||
                profileTab === 'work_history' ||
                profileTab === 'expenses' ||
                profileTab === 'documents'
                  ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800'
              }`}
            >
              <span>
                {profileTab === 'attendance'
                  ? 'Attendance'
                  : profileTab === 'leave'
                  ? 'Leave'
                  : profileTab === 'advances'
                  ? 'Advances'
                  : profileTab === 'work_history'
                  ? 'Work History'
                  : profileTab === 'expenses'
                  ? 'Expenses'
                  : profileTab === 'documents'
                  ? 'Documents'
                  : 'More'}
              </span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {moreMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMoreMenuOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-40 py-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileTab('attendance');
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Attendance Logs ({empAttendance.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileTab('leave');
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Leave &amp; Balances
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileTab('advances');
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Salary Advances
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileTab('work_history');
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Work History
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileTab('expenses');
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Expense Claims
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileTab('documents');
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Bank &amp; Documents
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Period Switcher Bar (Overview, Employment, Salary, Attendance) */}
        {(profileTab === 'overview' ||
          profileTab === 'employment' ||
          profileTab === 'salary' ||
          profileTab === 'attendance') && (
          <div
            className={`rounded-2xl border p-2.5 shadow-2xs flex items-center justify-between gap-2 transition-colors ${
              isViewingCurrentCycle
                ? 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
                : 'bg-[#EEF6FF] dark:bg-blue-950/50 border-blue-200 dark:border-blue-800'
            }`}
          >
            <button
              type="button"
              disabled={!prevCycle}
              onClick={() =>
                prevCycle && setSelectedPeriodKey(`${prevCycle.startDate}_${prevCycle.endDate}`)
              }
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-100 hover:text-[#0062E6] disabled:opacity-35 flex items-center justify-center shrink-0 transition-colors active:scale-95"
              title="Previous Pay Period"
              aria-label="Previous Pay Period"
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            </button>

            <div className="flex-1 min-w-0 flex items-center justify-center gap-1.5">
              <div className="relative flex-1 max-w-[260px] min-w-0">
                <select
                  aria-label="Select employee pay period"
                  value={selectedCycleKey}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    setSelectedPeriodKey(
                      nextKey === `${currentCycle.startDate}_${currentCycle.endDate}`
                        ? null
                        : nextKey
                    );
                  }}
                  className="w-full appearance-none pl-3 pr-7 py-1.5 rounded-xl bg-transparent font-display font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white text-center cursor-pointer outline-none focus:ring-2 focus:ring-blue-500/30 truncate"
                >
                  {[...availableCycles].reverse().map((cycle) => {
                    const key = `${cycle.startDate}_${cycle.endDate}`;
                    const isCur =
                      cycle.startDate === currentCycle.startDate &&
                      cycle.endDate === currentCycle.endDate;
                    return (
                      <option key={key} value={key} className="text-slate-900 bg-white">
                        {formatCompactPeriod(cycle.startDate, cycle.endDate)}
                        {` ${cycle.endDate.slice(0, 4)}`}
                        {isCur ? ' (Current)' : ''}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>

              {!isViewingCurrentCycle && (
                <button
                  type="button"
                  onClick={() => setSelectedPeriodKey(null)}
                  className="px-2.5 py-1 rounded-full bg-[#0062E6] text-white text-[10px] font-bold whitespace-nowrap shrink-0 hover:bg-blue-700 active:scale-95 transition-all"
                >
                  Current
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!nextCycle}
              onClick={() =>
                nextCycle &&
                setSelectedPeriodKey(
                  nextCycle.startDate === currentCycle.startDate &&
                    nextCycle.endDate === currentCycle.endDate
                    ? null
                    : `${nextCycle.startDate}_${nextCycle.endDate}`
                )
              }
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-100 hover:text-[#0062E6] disabled:opacity-35 flex items-center justify-center shrink-0 transition-colors active:scale-95"
              title="Next Pay Period"
              aria-label="Next Pay Period"
            >
              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        )}

        {/* ============================================================ */}
        {/* PROFILE TAB 1: OVERVIEW (Selected Period Financial & Work)   */}
        {/* ============================================================ */}
        {profileTab === 'overview' && (
          <div className="space-y-4">
            {/* FINANCIAL SNAPSHOT CARD: Selected Period Paid vs Pending */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-display font-extrabold text-slate-900 dark:text-white min-w-0">
                  <Receipt className="w-4 h-4 text-[#16A34A] shrink-0" />
                  <span className="truncate">Salary Paid vs Pending</span>
                  {!isViewingCurrentCycle && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/70 text-[#0062E6] dark:text-sky-300 text-[10px] font-bold shrink-0">
                      {selectedPeriodCompact}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setProfileTab('salary')}
                  className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline shrink-0"
                >
                  <span>Payment History</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-gradient-to-br from-[#E2FDE9] to-[#CBF6D9] dark:from-emerald-950/60 dark:to-emerald-900/40 border border-emerald-200/70 dark:border-emerald-800/70 p-3">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-emerald-950/80 dark:text-emerald-200">
                      {isViewingCurrentCycle ? 'Paid (This Period)' : 'Paid (Selected)'}
                    </span>
                    <div className="w-6 h-6 rounded-full bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                    </div>
                  </div>
                  <div className="font-display tabular-nums text-xl sm:text-2xl font-extrabold text-emerald-950 dark:text-white mt-1 leading-tight truncate">
                    {formatINR(periodPaidSalary)}
                  </div>
                  <div className="text-[10px] font-semibold text-emerald-900/75 dark:text-emerald-300/80 mt-0.5 truncate">
                    {periodLastPayment
                      ? `Paid on ${formatDateDDMMYYYY(periodLastPayment.paymentDate)}`
                      : existingSelectedPayroll?.status === 'paid'
                      ? 'Cycle settled'
                      : 'No payouts in this period'}
                  </div>
                </div>

                <div
                  className={`rounded-2xl border p-3 ${
                    periodExtraPaid > 0
                      ? 'bg-gradient-to-br from-[#FFE8EE] to-[#FFD2DE] dark:from-rose-950/60 dark:to-rose-900/40 border-rose-200/80 dark:border-rose-800/70'
                      : periodPendingSalary > 0
                      ? 'bg-gradient-to-br from-[#FFF5CC] to-[#FFE699] dark:from-amber-950/60 dark:to-amber-900/40 border-amber-200/70 dark:border-amber-800/70'
                      : 'bg-gradient-to-br from-[#E6F3FF] to-[#D1EAFF] dark:from-sky-950/60 dark:to-sky-900/40 border-sky-200/70 dark:border-sky-800/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-bold ${
                        periodExtraPaid > 0
                          ? 'text-rose-950/85 dark:text-rose-200'
                          : periodPendingSalary > 0
                          ? 'text-amber-950/85 dark:text-amber-200'
                          : 'text-sky-950/85 dark:text-sky-200'
                      }`}
                    >
                      {periodExtraPaid > 0
                        ? 'Extra Paid (Credit)'
                        : isViewingCurrentCycle
                        ? 'Pending (This Period)'
                        : 'Pending (Selected)'}
                    </span>
                    <div
                      className={`w-6 h-6 rounded-full text-white flex items-center justify-center shrink-0 ${
                        periodExtraPaid > 0
                          ? 'bg-rose-500'
                          : periodPendingSalary > 0
                          ? 'bg-amber-500'
                          : 'bg-[#0062E6]'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 stroke-[2.6]" />
                    </div>
                  </div>
                  <div className="font-display tabular-nums text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 leading-tight truncate">
                    {periodExtraPaid > 0
                      ? formatINR(periodExtraPaid)
                      : formatINR(periodPendingSalary)}
                  </div>
                  <div
                    className={`text-[10px] font-semibold mt-0.5 truncate ${
                      periodExtraPaid > 0
                        ? 'text-rose-800/85 dark:text-rose-300/85'
                        : periodPendingSalary > 0
                        ? 'text-amber-900/80 dark:text-amber-300/85'
                        : 'text-sky-900/75 dark:text-sky-300/85'
                    }`}
                  >
                    {periodExtraPaid > 0
                      ? 'Carries forward as credit to next month'
                      : periodPendingSalary > 0
                      ? periodStatusText
                      : existingSelectedPayroll?.status === 'paid'
                      ? 'Period salary settled'
                      : periodStatusText}
                  </div>
                </div>
              </div>

              {/* Settlement Progress Bar */}
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      periodPaidProgressPct >= 100
                        ? 'bg-[#16A34A]'
                        : periodPaidProgressPct > 0
                        ? 'bg-gradient-to-r from-[#16A34A] to-[#1A85FF]'
                        : 'bg-amber-400'
                    }`}
                    style={{ width: `${periodPaidProgressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    {periodPaidProgressPct}% paid · {selectedPeriodCompact}
                  </span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    Total: {formatINR(periodTotalSalary)}
                  </span>
                </div>
              </div>

              {/* Previous Month Balance (Carry-Forward) Strip */}
              {previousBalance.totalBalance !== 0 && (
                <div
                  className={`rounded-2xl border p-3 space-y-2 text-xs ${
                    previousBalance.totalBalance > 0
                      ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80'
                      : 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className={`font-display font-extrabold ${
                          previousBalance.totalBalance > 0
                            ? 'text-amber-950 dark:text-amber-200'
                            : 'text-emerald-950 dark:text-emerald-200'
                        }`}
                      >
                        {previousBalance.totalBalance > 0
                          ? 'Previous Month Balance (Due)'
                          : 'Previous Month Balance (Extra Paid)'}
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-300">
                        Tap a period below to inspect earlier months
                      </div>
                    </div>
                    <span
                      className={`font-display tabular-nums text-sm font-extrabold shrink-0 ${
                        previousBalance.totalBalance > 0
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {previousBalance.totalBalance > 0
                        ? `+${formatINR(previousBalance.totalBalance)}`
                        : `−${formatINR(Math.abs(previousBalance.totalBalance))}`}
                    </span>
                  </div>

                  {previousBalance.items.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {previousBalance.items.map((item) => (
                        <button
                          key={`${item.startDate}_${item.endDate}`}
                          type="button"
                          onClick={() =>
                            setSelectedPeriodKey(`${item.startDate}_${item.endDate}`)
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition hover:opacity-85 ${
                            item.balance > 0
                              ? 'bg-white/85 dark:bg-amber-900/40 border-amber-200 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                              : 'bg-white/85 dark:bg-emerald-900/40 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                          }`}
                        >
                          <span>{item.periodLabel}:</span>
                          <span className="font-mono">
                            {item.balance > 0
                              ? `+${formatINR(item.balance)}`
                              : `−${formatINR(Math.abs(item.balance))}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Total Payable (incl. Prev. Balance)
                    </span>
                    <span
                      className={`font-display tabular-nums text-sm font-extrabold ${
                        totalPayableInclPrev < 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-[#0052CC] dark:text-sky-300'
                      }`}
                    >
                      {totalPayableInclPrev < 0
                        ? `Credit ${formatINR(Math.abs(totalPayableInclPrev))}`
                        : formatINR(totalPayableInclPrev)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 2×2 Info Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3 shadow-2xs flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#E4F3FF] dark:bg-sky-950/60 text-[#0062E6] dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {selectedProfile.monthlySalary > 0
                      ? formatINR(selectedProfile.monthlySalary)
                      : formatINR(selectedProfile.dailyWage)}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {selectedProfile.monthlySalary > 0 ? 'Monthly Salary' : 'Daily Wage'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => canEdit && openQuickShiftModal(selectedProfile)}
                className="text-left bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3 shadow-2xs flex items-center gap-2.5 hover:border-amber-200 transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-[#FFF3D6] dark:bg-amber-950/60 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {selectedProfile.shiftStartTime} – {selectedProfile.shiftEndTime}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Shift Timing
                  </div>
                </div>
              </button>

              <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3 shadow-2xs flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FFE4EA] dark:bg-rose-950/60 text-rose-500 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {selectedProfile.weeklyOff}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Weekly Off
                  </div>
                </div>
              </div>

              {/* Interactive Pay Period Tile — tap to switch directly to previous/next month */}
              <div
                className={`relative rounded-2xl p-3 shadow-2xs border flex items-center gap-2.5 transition-colors ${
                  isViewingCurrentCycle
                    ? 'bg-white dark:bg-slate-900 border-emerald-200/80 dark:border-emerald-800/70 hover:border-emerald-400'
                    : 'bg-[#EEF6FF] dark:bg-blue-950/60 border-blue-300 dark:border-blue-700'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isViewingCurrentCycle
                      ? 'bg-[#DFFCE8] dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300'
                      : 'bg-blue-100 dark:bg-blue-900/70 text-[#0062E6] dark:text-sky-300'
                  }`}
                >
                  <CalendarCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="relative flex items-center">
                    <select
                      aria-label="Change pay period"
                      value={selectedCycleKey}
                      onChange={(e) => {
                        const nextKey = e.target.value;
                        setSelectedPeriodKey(
                          nextKey === `${currentCycle.startDate}_${currentCycle.endDate}`
                            ? null
                            : nextKey
                        );
                      }}
                      className="w-full appearance-none bg-transparent font-display text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white pr-4 cursor-pointer outline-none truncate"
                    >
                      {[...availableCycles].reverse().map((cycle) => {
                        const key = `${cycle.startDate}_${cycle.endDate}`;
                        const isCur =
                          cycle.startDate === currentCycle.startDate &&
                          cycle.endDate === currentCycle.endDate;
                        return (
                          <option key={key} value={key} className="text-slate-900 bg-white">
                            {formatCompactPeriod(cycle.startDate, cycle.endDate)}
                            {isCur ? ' (Current)' : ` ${cycle.endDate.slice(0, 4)}`}
                          </option>
                        );
                      })}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-0 top-1/2 -translate-y-1/2" />
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                    {isViewingCurrentCycle ? 'Current Pay Period · Tap to change' : 'Selected Pay Period'}
                  </div>
                </div>
              </div>
            </div>

            {/* Attendance (Selected Period) Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-display font-extrabold text-slate-900 dark:text-white min-w-0">
                  <Calendar className="w-4 h-4 text-[#1A85FF] shrink-0" />
                  <span>Attendance</span>
                  <span className="text-xs font-medium text-slate-400 truncate">
                    ({isViewingCurrentCycle ? 'Current Period' : selectedPeriodCompact})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttendanceLogScope('period');
                    setProfileTab('attendance');
                  }}
                  className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline shrink-0"
                >
                  <span>View Details</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div className="rounded-2xl bg-[#E3FCEB] dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-800/60 p-2.5 text-center">
                  <div className="w-6 h-6 mx-auto rounded-full bg-emerald-500 text-white flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                  </div>
                  <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                    {summaryRecord.presentDays}
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-300">
                    Present
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FFE4EA] dark:bg-rose-950/50 border border-rose-200/60 dark:border-rose-800/60 p-2.5 text-center">
                  <div className="w-6 h-6 mx-auto rounded-full bg-rose-500 text-white flex items-center justify-center">
                    <X className="w-3.5 h-3.5 stroke-[2.8]" />
                  </div>
                  <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                    {summaryRecord.absentDays}
                  </div>
                  <div className="text-[11px] font-semibold text-rose-900/80 dark:text-rose-300">
                    Absent
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FFF4CC] dark:bg-amber-950/50 border border-amber-200/60 dark:border-amber-800/60 p-2.5 text-center">
                  <div className="w-6 h-6 mx-auto rounded-full bg-amber-500 text-white flex items-center justify-center">
                    <Clock className="w-3.5 h-3.5 stroke-[2.5]" />
                  </div>
                  <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                    {summaryRecord.halfDays}
                  </div>
                  <div className="text-[11px] font-semibold text-amber-900/80 dark:text-amber-300">
                    Half Day
                  </div>
                </div>

                <div className="rounded-2xl bg-[#EFE5FF] dark:bg-purple-950/50 border border-purple-200/60 dark:border-purple-800/60 p-2.5 text-center">
                  <div className="w-6 h-6 mx-auto rounded-full bg-purple-500 text-white flex items-center justify-center">
                    <Calendar className="w-3.5 h-3.5 stroke-[2.4]" />
                  </div>
                  <div className="font-display tabular-nums text-lg font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
                    {totalOffAndHolidayCurrent}
                  </div>
                  <div className="text-[11px] font-semibold text-purple-900/80 dark:text-purple-300">
                    Off / Hol
                  </div>
                </div>
              </div>
            </div>

            {/* Payroll Summary (Selected Period) Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-display font-extrabold text-slate-900 dark:text-white min-w-0">
                  <Wallet className="w-4 h-4 text-[#1A85FF] shrink-0" />
                  <span>Payroll Summary</span>
                  <span className="text-xs font-medium text-slate-400 truncate">
                    ({isViewingCurrentCycle ? 'Current Period' : selectedPeriodCompact})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('payroll', { payrollEmployeeId: selectedProfile.id })}
                  className="inline-flex items-center gap-0.5 text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline shrink-0"
                >
                  <span>View Details</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-[#E5FAEC] dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-800/60 p-2.5 flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Wallet className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display tabular-nums text-xs sm:text-sm font-extrabold text-emerald-950 dark:text-emerald-100 truncate">
                      {formatINR(summaryRecord.grossEarnings)}
                    </div>
                    <div className="text-[10px] font-semibold text-emerald-800/80 dark:text-emerald-300">
                      Earnings
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FFE8EE] dark:bg-rose-950/50 border border-rose-200/60 dark:border-rose-800/60 p-2.5 flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                    <Layers className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display tabular-nums text-xs sm:text-sm font-extrabold text-rose-950 dark:text-rose-100 truncate">
                      {formatINR(summaryRecord.totalDeductions)}
                    </div>
                    <div className="text-[10px] font-semibold text-rose-800/80 dark:text-rose-300">
                      Deductions
                    </div>
                  </div>
                </div>

                <div
                  className={`rounded-2xl border p-2.5 flex items-center gap-2 ${
                    isExtraPaid
                      ? 'bg-[#FFE4EA] dark:bg-rose-950/70 border-rose-300/70 dark:border-rose-700'
                      : 'bg-[#E6F3FF] dark:bg-blue-950/60 border-sky-200/70 dark:border-sky-800'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                      isExtraPaid
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'bg-[#1A85FF]/15 text-[#0062E6] dark:text-sky-300'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`font-display tabular-nums text-xs sm:text-sm font-extrabold truncate ${
                        isExtraPaid
                          ? 'text-rose-700 dark:text-rose-200'
                          : 'text-[#0052CC] dark:text-white'
                      }`}
                    >
                      {formatINR(summaryRecord.netSalary)}
                    </div>
                    <div
                      className={`text-[10px] font-semibold truncate ${
                        isExtraPaid
                          ? 'text-rose-700/90 dark:text-rose-300'
                          : 'text-sky-900/80 dark:text-sky-300'
                      }`}
                    >
                      {isExtraPaid ? 'Extra Paid' : 'Net Payable'}
                    </div>
                  </div>
                </div>
              </div>

              {(summaryRecord.advanceRecovery > 0 || empActiveAdvancesTotal > 0) && (
                <button
                  type="button"
                  onClick={() => navigateTo('advances')}
                  className="w-full rounded-2xl bg-[#FFF6D6] dark:bg-amber-950/45 border border-amber-200/80 dark:border-amber-800/70 px-3 py-2 flex items-center justify-between gap-2 text-xs hover:opacity-95 transition-opacity"
                >
                  <span className="inline-flex items-center gap-1.5 font-bold text-amber-950 dark:text-amber-200 truncate">
                    <HandCoins className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="truncate">
                      {summaryRecord.advanceRecovery > 0
                        ? `Advance Deducted: −${formatINR(summaryRecord.advanceRecovery)}`
                        : 'Active Salary Advance'}
                    </span>
                  </span>
                  <span className="font-mono font-extrabold text-amber-800 dark:text-amber-300 shrink-0">
                    {empActiveAdvancesTotal > 0
                      ? `Bal: ${formatINR(empActiveAdvancesTotal)}`
                      : 'View →'}
                  </span>
                </button>
              )}
            </div>

            {/* Bottom Action Buttons: Payslip | EN/हिंदी Digest | Approve Payroll */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => generatePayslipPDF(summaryRecord, selectedProfile, settings)}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0062E6] dark:text-sky-300 text-xs sm:text-sm font-bold hover:bg-blue-50/60 dark:hover:bg-slate-800 shadow-2xs"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Payslip PDF</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setBilingualDigestRecord({
                    payroll: summaryRecord,
                    employee: selectedProfile,
                    previousMonthBalance: previousBalance.totalBalance,
                  })
                }
                className="inline-flex items-center justify-center gap-2 px-3.5 py-3 rounded-2xl bg-[#EBF5FF] dark:bg-blue-950/50 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 text-xs sm:text-sm font-bold hover:bg-blue-100/70 dark:hover:bg-blue-950/70 shadow-2xs"
              >
                <Languages className="w-4 h-4 shrink-0" />
                <span>EN / हिंदी Digest</span>
              </button>

              {canManagePayroll ? (
                <button
                  type="button"
                  onClick={() => void handleProfilePrimaryPayrollAction()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-bold shadow-[0_4px_12px_rgba(22,163,74,0.28)]"
                >
                  <Check className="w-4 h-4 stroke-[2.8] shrink-0" />
                  <span>
                    {!existingSelectedPayroll
                      ? 'Generate Payroll'
                      : isPayrollEditableStatus(existingSelectedPayroll.status)
                      ? 'Approve Payroll'
                      : isPayrollApprovedForPayment(existingSelectedPayroll.status)
                      ? 'Mark Salary as Paid'
                      : 'View Paid Payroll'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateTo('payroll')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold shadow-xs"
                >
                  <Wallet className="w-4 h-4 shrink-0" />
                  <span>View Payroll</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* PROFILE TAB 2: PERSONAL DETAILS                              */}
        {/* ============================================================ */}
        {profileTab === 'personal' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                Personal &amp; Contact Information
              </h3>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openEditModal(selectedProfile)}
                  className="text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                >
                  Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <div className="text-[11px] text-slate-500">Mobile Number</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedProfile.mobile || '—'}
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 flex items-start gap-2.5">
                <Mail className="w-4 h-4 text-purple-600 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Work Email</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                    {selectedProfile.email || '—'}
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 flex items-start gap-2.5 sm:col-span-2">
                <MapPin className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                <div>
                  <div className="text-[11px] text-slate-500">Residential Address</div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedProfile.address || 'Not provided'}
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/50 flex items-start gap-2.5 sm:col-span-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                <div>
                  <div className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                    Emergency Contact
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedProfile.emergencyContactName || '—'} ·{' '}
                    <span className="font-mono">{selectedProfile.emergencyContactPhone || '—'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* PROFILE TAB 3: EMPLOYMENT & SHIFT                            */}
        {/* ============================================================ */}
        {profileTab === 'employment' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                Employment &amp; Shift Configuration
              </h3>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openQuickShiftModal(selectedProfile)}
                  className="text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                >
                  Edit Shift
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Employee ID</div>
                <div className="font-mono font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {selectedProfile.employeeCode}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Joining Date</div>
                <div className="font-mono font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {formatDateDDMMYYYY(selectedProfile.joiningDate)}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Designation</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedProfile.designation || '—'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Department</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedProfile.department}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Shift Timing</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedProfile.shiftStartTime} – {selectedProfile.shiftEndTime} ({selectedProfile.workingHours}h)
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Weekly Off</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedProfile.weeklyOff}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Notice Period Policy</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedProfile.noticePeriodDays ?? settings.defaultNoticePeriodDays ?? 30} Days
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Date of Leaving (LWD)</div>
                <div
                  className={`font-mono font-bold mt-0.5 ${
                    selectedProfile.lastWorkingDate
                      ? selectedProfile.status === 'active'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-rose-700 dark:text-rose-300'
                      : 'text-slate-400'
                  }`}
                >
                  {selectedProfile.lastWorkingDate
                    ? formatDateDDMMYYYY(selectedProfile.lastWorkingDate)
                    : 'Active'}
                </div>
              </div>
              <div className="col-span-2 p-3.5 rounded-2xl bg-[#E8F3FF] dark:bg-blue-950/50 border border-sky-200/70 dark:border-sky-800">
                <div className="text-[11px] font-bold text-[#0F3D8A] dark:text-sky-300">
                  {isViewingCurrentCycle
                    ? `Current Payroll Cycle (Cycle #${selectedCycle.cycleNumber})`
                    : `Selected Payroll Period (${selectedPeriodCompact})`}
                </div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-1">
                  {selectedCycle.shortLabel} · Due: {formatDateDDMMYYYY(selectedCycle.dueDate)}
                </div>
              </div>
            </div>
            <EmployeeLifecyclePanel employee={selectedProfile} canManage={canEdit} />
          </div>
        )}

        {/* EXTRA PROFILE TABS: LEAVE, ADVANCES, WORK HISTORY, EXPENSES (Section 4) */}
        {(profileTab === 'leave' ||
          profileTab === 'advances' ||
          profileTab === 'work_history' ||
          profileTab === 'expenses') && (
          <EmployeeExtraProfilePanels employee={selectedProfile} activeTab={profileTab} />
        )}

        {/* ============================================================ */}
        {/* PROFILE TAB 4: SALARY & PAYMENT HISTORY                      */}
        {/* ============================================================ */}
        {profileTab === 'salary' && (
          <div className="space-y-4">
            {/* Selected Period Salary Snapshot */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  {isViewingCurrentCycle
                    ? 'Current Period Summary'
                    : `Period Summary (${selectedPeriodCompact})`}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[#0062E6] dark:text-sky-300 text-[10px] font-bold">
                  {periodStatusText}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-2xl bg-[#E4F3FF] dark:bg-sky-950/40">
                  <div className="text-[10px] font-bold text-sky-800 dark:text-sky-300">
                    Net Salary
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                    {formatINR(summaryRecord.netSalary)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#E5FAEC] dark:bg-emerald-950/40">
                  <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                    Paid
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-1 truncate">
                    {formatINR(periodPaidSalary)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#FFF3CC] dark:bg-amber-950/40">
                  <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300">
                    Pending
                  </div>
                  <div className="font-display tabular-nums text-sm font-extrabold text-amber-800 dark:text-amber-200 mt-1 truncate">
                    {formatINR(periodPendingSalary)}
                  </div>
                </div>
              </div>

              {previousBalance.totalBalance !== 0 && (
                <div
                  className={`rounded-2xl border p-2.5 flex items-center justify-between gap-2 text-xs ${
                    previousBalance.totalBalance > 0
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                  }`}
                >
                  <span className="font-bold">
                    Previous Month Balance (
                    {previousBalance.totalBalance > 0 ? 'Due' : 'Extra Paid Credit'})
                  </span>
                  <span className="font-mono font-extrabold">
                    {previousBalance.totalBalance > 0
                      ? `+${formatINR(previousBalance.totalBalance)}`
                      : `−${formatINR(Math.abs(previousBalance.totalBalance))}`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[11px] text-slate-500">Monthly Salary</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {formatINR(selectedProfile.monthlySalary)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[11px] text-slate-500">
                    {summaryRecord.advanceRecovery > 0 ? 'Advance Ded.' : 'OT Rate'}
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {summaryRecord.advanceRecovery > 0
                      ? `−${formatINR(summaryRecord.advanceRecovery)}`
                      : `${formatINR(selectedProfile.overtimeRatePerHour)}/hr`}
                  </span>
                </div>
              </div>
            </div>

            {/* Datewise Salary Advances Given Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
                    <HandCoins className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white truncate">
                    Salary Advances Given ({empAllAdvances.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('advances')}
                  className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline shrink-0"
                >
                  {canManagePayroll ? '+ Pay Advance →' : 'View All →'}
                </button>
              </div>

              {empAllAdvances.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  No salary advances recorded for this employee.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-2xl bg-[#FFF6CC] dark:bg-amber-950/40">
                      <div className="text-[10px] font-bold text-amber-900/80 dark:text-amber-300">
                        Total Given
                      </div>
                      <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 truncate">
                        {formatINR(empTotalAdvancesGiven)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-2xl bg-[#E2FDE9] dark:bg-emerald-950/40">
                      <div className="text-[10px] font-bold text-emerald-900/80 dark:text-emerald-300">
                        Recovered
                      </div>
                      <div className="font-display tabular-nums text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5 truncate">
                        {formatINR(empTotalAdvancesRecovered)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-2xl bg-[#FFE8EE] dark:bg-rose-950/40">
                      <div className="text-[10px] font-bold text-rose-900/80 dark:text-rose-300">
                        Outstanding
                      </div>
                      <div className="font-display tabular-nums text-sm font-extrabold text-rose-700 dark:text-rose-300 mt-0.5 truncate">
                        {formatINR(empActiveAdvancesTotal)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {empAllAdvances.map((adv) => {
                      const inSelectedPeriod =
                        adv.advanceDate >= selectedCycle.startDate &&
                        adv.advanceDate <= selectedCycle.endDate;
                      const isActiveAdv = adv.status === 'active' && adv.outstandingBalance > 0;
                      return (
                        <div
                          key={adv.id}
                          className={`rounded-2xl border px-3 py-2.5 space-y-1 ${
                            isActiveAdv
                              ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/60'
                              : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                                  <Calendar className="w-3 h-3 text-amber-600 shrink-0" />
                                  <span>{formatShortDate(adv.advanceDate)}</span>
                                </span>
                                {adv.adjustedInPreviousMonth && (
                                  <span className="px-1.5 py-0.2 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 text-[10px] font-bold">
                                    Adjusted in Prev Month
                                    {adv.targetPayrollLabel ? ` · ${adv.targetPayrollLabel}` : ''}
                                  </span>
                                )}
                                {inSelectedPeriod && !adv.adjustedInPreviousMonth && (
                                  <span className="px-1.5 py-0.2 rounded-md bg-blue-100 dark:bg-blue-950/70 text-[#0052CC] dark:text-sky-300 text-[10px] font-bold">
                                    Selected Period
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
                                    isActiveAdv
                                      ? 'bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                                      : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                  }`}
                                >
                                  {isActiveAdv ? 'Active' : 'Settled'}
                                </span>
                              </div>
                              {adv.reason && (
                                <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                                  {adv.reason}
                                </div>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-display tabular-nums text-sm font-extrabold text-slate-900 dark:text-white">
                                {formatINR(adv.amount)}
                              </div>
                              <div className="text-[10px] font-semibold text-slate-500">Given</div>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 text-[11px]">
                            <span className="text-slate-600 dark:text-slate-300">
                              Recovered:{' '}
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                {formatINR(adv.recoveredAmount)}
                              </span>
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`font-mono font-bold ${
                                  isActiveAdv
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {isActiveAdv ? `Bal: ${formatINR(adv.outstandingBalance)}` : 'Bal: ₹0'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setPreviewReceiptAdvance(adv)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EBF3FF] dark:bg-blue-950/60 border border-[#CFE0F7] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-blue-950 text-[10px] font-bold transition-colors"
                              >
                                <Receipt className="w-2.5 h-2.5 shrink-0" />
                                <span>Receipt</span>
                              </button>
                              {canManageAdvances && (
                                <button
                                  type="button"
                                  onClick={() => setEditingAdvance(adv)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-[#CFE0F7] dark:border-slate-700 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 text-[10px] font-bold transition-colors"
                                >
                                  <Edit3 className="w-2.5 h-2.5 shrink-0" />
                                  <span>Edit</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Salary Periods & Payment Breakdown */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  Salary &amp; Payment History ({empPayrolls.length})
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    navigateTo('payroll', { payrollEmployeeId: selectedProfile.id })
                  }
                  className="text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                >
                  Open Payroll →
                </button>
              </div>

              {empPayrolls.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No saved payroll statements yet for this employee.
                </p>
              ) : (
                <div className="space-y-3">
                  {empPayrolls.map((p) => {
                    const pSum = getPayrollPaymentSummary(p, profileContext.empPayments);
                    const statusBadgeClass =
                      p.status === 'paid'
                        ? 'bg-[#D1FAE5] text-[#047857]'
                        : p.status === 'partially_paid'
                        ? 'bg-[#E0E7FF] text-[#3730A3]'
                        : p.status === 'payment_pending'
                        ? 'bg-[#FFEDD5] text-[#C2410C]'
                        : p.status === 'approved'
                        ? 'bg-[#D8F8E2] text-[#15803D]'
                        : p.status === 'under_review'
                        ? 'bg-[#FFF1C2] text-[#B45309]'
                        : 'bg-slate-100 text-slate-700';

                    const isSelectedRow =
                      p.payrollStartDate === selectedCycle.startDate &&
                      p.payrollEndDate === selectedCycle.endDate;

                    return (
                      <div
                        key={p.id}
                        className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                          isSelectedRow
                            ? 'border-blue-400 dark:border-blue-600 bg-blue-50/50 dark:bg-blue-950/30 ring-1 ring-blue-300/60'
                            : 'border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {getPayrollPeriodLabel(p)}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                              Earned {formatINR(p.grossEarnings)} − Ded {formatINR(p.totalDeductions)}
                            </div>
                            <span
                              className={`inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${statusBadgeClass}`}
                            >
                              {getPayrollStatusLabel(p.status)}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-display tabular-nums text-base font-extrabold ${
                                p.netSalary < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {formatINR(p.netSalary)}
                            </div>
                            <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
                              Paid {formatINR(pSum.totalPaid)}
                              {pSum.remainingBalance > 0 && p.status !== 'paid'
                                ? ` · Due ${formatINR(pSum.remainingBalance)}`
                                : ''}
                            </div>
                          </div>
                        </div>

                        {/* Linked Salary Payment Receipts for this period */}
                        {pSum.allPayments.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                            {pSum.allPayments.map((pm) => (
                              <div
                                key={pm.id}
                                className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 rounded-xl px-2.5 py-2 border border-slate-100 dark:border-slate-800"
                              >
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={
                                        pm.status === 'reversed'
                                          ? 'line-through text-rose-600'
                                          : 'text-emerald-700 dark:text-emerald-300'
                                      }
                                    >
                                      {formatINR(pm.amountPaid)}
                                    </span>
                                    <span className="text-[10px] font-semibold text-slate-500">
                                      · {getPaymentMethodLabel(pm.paymentMethod)}
                                    </span>
                                    {pm.status === 'reversed' && (
                                      <span className="text-[10px] font-bold text-rose-600">
                                        (Reversed)
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500 truncate">
                                    {formatDateDDMMYYYY(pm.paymentDate)}
                                    {pm.transactionRef ? ` · Ref: ${pm.transactionRef}` : ` · ${pm.receiptNumber}`}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewPaymentReceipt({
                                        payment: pm,
                                        employee: selectedProfile,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EEF5FF] dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#0062E6] dark:text-sky-300 text-[10px] font-bold hover:opacity-90"
                                  >
                                    <ImageIcon className="w-3 h-3" />
                                    Image
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      generatePaymentReceiptPDF(pm, selectedProfile, settings)
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#0062E6] dark:text-sky-300 text-[10px] font-bold hover:opacity-90"
                                  >
                                    <Receipt className="w-3 h-3" />
                                    PDF
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void sharePaymentReceiptViaWhatsApp({
                                        payment: pm,
                                        employee: selectedProfile,
                                        settings,
                                      })
                                    }
                                    className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:opacity-90"
                                    title="Share text receipt on WhatsApp"
                                    aria-label="Share text receipt on WhatsApp"
                                  >
                                    <Share2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => generatePayslipPDF(p, selectedProfile, settings)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download Payslip
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setBilingualDigestRecord({
                                  payroll: p,
                                  employee: selectedProfile,
                                  previousMonthBalance: 0,
                                })
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                            >
                              <Languages className="w-3.5 h-3.5" />
                              EN / हिंदी
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              navigateTo('payroll', {
                                payrollEmployeeId: selectedProfile.id,
                                payrollRecordId: p.id,
                              })
                            }
                            className={`px-3 py-1 rounded-xl text-[11px] font-bold ${
                              canManagePayroll && isPayrollApprovedForPayment(p.status)
                                ? 'bg-[#16A34A] text-white shadow-2xs'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {canManagePayroll && isPayrollApprovedForPayment(p.status)
                              ? 'Mark Paid →'
                              : 'Details →'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* PROFILE TAB 5: ATTENDANCE LOGS (Filtered to Selected Period) */}
        {/* ============================================================ */}
        {profileTab === 'attendance' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  Attendance Logs ({visibleAttendanceRows.length})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {attendanceLogScope === 'period'
                    ? `Showing ${selectedPeriodCompact}`
                    : 'Showing all recorded attendance'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {can('manage_attendance') && (
                  <button
                    type="button"
                    onClick={() => setMarkAttendanceOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold shadow-2xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Attendance
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigateTo('attendance', { attendanceDate: markAttendanceDefaultDate })}
                  className="text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                >
                  All Staff →
                </button>
              </div>
            </div>

            {/* Period vs All History Quick Toggle */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAttendanceLogScope('period')}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                  attendanceLogScope === 'period'
                    ? 'bg-[#0062E6] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {selectedPeriodCompact} ({periodAttendance.length})
              </button>
              <button
                type="button"
                onClick={() => setAttendanceLogScope('all')}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                  attendanceLogScope === 'all'
                    ? 'bg-[#0062E6] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                All History ({empAttendance.length})
              </button>
            </div>

            {visibleAttendanceRows.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {attendanceLogScope === 'period'
                  ? `No attendance logs recorded for ${selectedPeriodCompact}.`
                  : 'No attendance logs recorded yet for this employee.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {visibleAttendanceRows.slice(0, 60).map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {formatDateDDMMYYYY(a.date)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        In: {a.checkInTime || '—'} · Out: {a.checkOutTime || '—'}
                        {a.isLate ? ` · Late ${a.lateMinutes}m` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                          a.status === 'present'
                            ? 'bg-[#DDFCE6] text-emerald-700'
                            : a.status === 'absent'
                            ? 'bg-[#FFE4EA] text-rose-700'
                            : a.status === 'half_day'
                            ? 'bg-[#FFF4CC] text-amber-800'
                            : a.status === 'medical_leave'
                            ? 'bg-[#DFFAF5] text-teal-700'
                            : 'bg-[#EFE5FF] text-purple-700'
                        }`}
                      >
                        {a.status.replace('_', ' ')}
                      </span>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {a.workHours}h{a.overtimeHours > 0 ? ` (+${a.overtimeHours}h OT)` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* PROFILE TAB 6: BANK & DOCUMENTS                              */}
        {/* ============================================================ */}
        {profileTab === 'documents' && (
          <div className="space-y-4 text-xs">
            {/* Official Passbook & HR Certificates Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileBadge2 className="w-4 h-4 text-[#0062E6] dark:text-sky-400 shrink-0" />
                  <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                    Annual Passbook &amp; Official Certificates
                  </h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Instant Letterhead PDF
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDocsExportTab('passbook')}
                  className="p-3 rounded-2xl bg-[#EEF6FF] dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/70 text-left hover:bg-blue-100/70 dark:hover:bg-blue-950/60 transition-colors"
                >
                  <div className="font-bold text-[#0052CC] dark:text-sky-300 flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Annual Passbook</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    Full FY / CY salary, PF/ESI &amp; advance ledger
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setDocsExportTab('salary_cert')}
                  className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/70 text-left hover:bg-emerald-100/70 dark:hover:bg-emerald-950/55 transition-colors"
                >
                  <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>Salary Certificate</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    For bank loans, KYC &amp; address verification
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setDocsExportTab('experience')}
                  className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/70 text-left hover:bg-amber-100/70 dark:hover:bg-amber-950/55 transition-colors"
                >
                  <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <FileBadge2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Experience Letter</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    Official tenure &amp; service letter PDF
                  </div>
                </button>
              </div>
            </div>

            {/* Identity & KYC Documents Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                    Identity &amp; KYC Documents
                  </h3>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedProfile)}
                    className="text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                  >
                    Upload / Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    label: 'Aadhaar Card',
                    number: selectedProfile.aadhaarNumber,
                    url: selectedProfile.aadhaarDocUrl,
                    tone: 'bg-[#F4F9FF] dark:bg-blue-950/30 border-blue-100 dark:border-blue-900/50',
                    icon: CreditCard,
                    iconColor: 'text-[#0062E6] dark:text-sky-400',
                  },
                  {
                    label: 'PAN Card',
                    number: selectedProfile.panNumber,
                    url: selectedProfile.panDocUrl,
                    tone: 'bg-[#FFFBF2] dark:bg-amber-950/25 border-amber-100 dark:border-amber-900/50',
                    icon: FileText,
                    iconColor: 'text-amber-600 dark:text-amber-400',
                  },
                  {
                    label: 'Driving Licence',
                    number: selectedProfile.drivingLicenseNumber,
                    url: selectedProfile.drivingLicenseDocUrl,
                    tone: 'bg-[#F2FEFC] dark:bg-teal-950/25 border-teal-100 dark:border-teal-900/50',
                    icon: Car,
                    iconColor: 'text-teal-600 dark:text-teal-400',
                  },
                ].map((docItem) => {
                  const Icon = docItem.icon;
                  return (
                    <div
                      key={docItem.label}
                      className={`p-3.5 rounded-2xl border space-y-2.5 ${docItem.tone}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${docItem.iconColor}`} />
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {docItem.label}
                          </span>
                        </div>
                        {docItem.label === 'Aadhaar Card' && selectedProfile.aadhaarVerified && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>UIDAI Verified</span>
                          </span>
                        )}
                      </div>
                      <div className="font-mono font-bold tabular-nums text-slate-800 dark:text-slate-100 break-all">
                        {docItem.number || (
                          <span className="font-sans font-normal text-slate-400">Not added</span>
                        )}
                      </div>
                      {docItem.label === 'Aadhaar Card' && selectedProfile.aadhaarVerified && (
                        <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          Verified via{' '}
                          {selectedProfile.aadhaarVerificationMethod === 'uidai_xml'
                            ? 'UIDAI e-KYC XML'
                            : 'UIDAI Official QR'}
                          {selectedProfile.aadhaarVerifiedAt
                            ? ` on ${formatDateDDMMYYYY(selectedProfile.aadhaarVerifiedAt)}`
                            : ''}
                        </div>
                      )}
                      {docItem.label === 'Driving Licence' && selectedProfile.drivingLicenseExpiry && (() => {
                        const daysLeft = diffDaysISO(todayISO, selectedProfile.drivingLicenseExpiry.slice(0, 10));
                        const tone =
                          daysLeft < 0
                            ? 'text-rose-700 dark:text-rose-300'
                            : daysLeft <= 30
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300';
                        return (
                          <div className={`text-[11px] font-bold tabular-nums ${tone}`}>
                            {daysLeft < 0
                              ? `Expired ${Math.abs(daysLeft)}d ago (${formatShortDate(selectedProfile.drivingLicenseExpiry)})`
                              : daysLeft <= 30
                              ? `Renew in ${daysLeft}d (${formatShortDate(selectedProfile.drivingLicenseExpiry)})`
                              : `Valid till ${formatShortDate(selectedProfile.drivingLicenseExpiry)}`}
                          </div>
                        );
                      })()}
                      {docItem.url ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDocPreview({
                              title: `${selectedProfile.fullName} — ${docItem.label}`,
                              subtitle: docItem.number || selectedProfile.employeeCode,
                              url: docItem.url || '',
                            })
                          }
                          className="relative group w-full h-24 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white block"
                        >
                          <img
                            src={docItem.url}
                            alt={`${docItem.label} copy`}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                          <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-1 text-white font-bold text-[11px]">
                            <Eye className="w-3.5 h-3.5" /> View Full Image
                          </span>
                        </button>
                      ) : (
                        <div className="h-14 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center text-[11px] text-slate-400">
                          No image uploaded
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bank Account & Official Records Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  Bank Account &amp; Official Records
                </h3>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedProfile)}
                    className="text-xs font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                  >
                    Update Details
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#F5F7FF] dark:bg-indigo-950/35 border border-indigo-100 dark:border-indigo-900/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                      PF (EPF) · UAN
                    </span>
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      {selectedProfile.pfEnabled
                        ? settings.pfEnabled
                          ? 'Active'
                          : 'Opted In (Agency Off)'
                        : 'Not Enrolled'}
                    </span>
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 break-all tabular-nums">
                    {selectedProfile.uanNumber || 'Not added'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#F2FEFC] dark:bg-teal-950/35 border border-teal-100 dark:border-teal-900/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                      ESI (ESIC) · IP No.
                    </span>
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      {selectedProfile.esiEnabled
                        ? settings.esiEnabled
                          ? 'Active'
                          : 'Opted In (Agency Off)'
                        : 'Not Enrolled'}
                    </span>
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 break-all tabular-nums">
                    {selectedProfile.esicNumber || 'Not added'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#EEF6FF] dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/60">
                  <div className="text-[11px] font-semibold text-blue-700 dark:text-sky-300">UPI ID (Direct Pay)</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 break-all">
                    {selectedProfile.upiId || 'Not set — tap Update Details'}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1">
                    Preferred Payout:{' '}
                    <span className="text-slate-800 dark:text-slate-200 font-bold">
                      {selectedProfile.preferredPayoutMode === 'cash'
                        ? 'Cash'
                        : selectedProfile.preferredPayoutMode === 'upi'
                        ? 'UPI Transfer'
                        : selectedProfile.preferredPayoutMode === 'bank_transfer'
                        ? 'Bank Transfer'
                        : selectedProfile.upiId?.trim()
                        ? 'Auto (UPI)'
                        : 'Auto (Cash)'}
                    </span>
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500">Bank Name</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedProfile.bankName || 'Not provided'}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500">Account Number</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedProfile.bankAccountNumber || 'Not provided'}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500">IFSC Code</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedProfile.bankIfsc || 'Not provided'}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500">Payslips Available</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {empPayrolls.length} PDF statement{empPayrolls.length === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {renderModals()}
        {markAttendanceOpen && selectedProfile && can('manage_attendance') && (
          <IndividualAttendanceModal
            initialEmployee={selectedProfile}
            lockEmployee
            initialDate={markAttendanceDefaultDate}
            onClose={() => setMarkAttendanceOpen(false)}
          />
        )}
        {docsExportTab && selectedProfile && (
          <EmployeeDocumentsExportModal
            employee={selectedProfile}
            settings={settings}
            payrolls={payrolls}
            salaryPayments={salaryPayments}
            advances={advances}
            attendance={attendance}
            initialTab={docsExportTab}
            onClose={() => setDocsExportTab(null)}
            onNotify={notify}
          />
        )}
      </div>
    );
  }

  // ============================================================================
  // SCREEN 1: EMPLOYEES DIRECTORY (DEFAULT SCREEN)
  // ============================================================================
  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-4">
      {/* 1. Header Row */}
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#E4F2FF] to-[#C8E4FF] dark:from-blue-950/80 dark:to-sky-900/50 border border-sky-200/80 dark:border-sky-800 flex items-center justify-center shadow-xs shrink-0">
          <Users className="w-6 h-6 text-[#0062E6] dark:text-sky-300" />
        </div>
        <div>
          <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
            Employees
          </h2>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
            Manage your team and employee records
          </p>
        </div>
      </div>

      {/* 2. 4 Pastel KPI Cards (Total Staff | Active | Inactive | Departments) */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className="rounded-2xl bg-gradient-to-b from-[#E1FDE8] to-[#C4F5D3] dark:from-emerald-950/70 dark:to-emerald-900/40 border border-emerald-200/70 dark:border-emerald-800/70 p-2.5 sm:p-3.5 text-center shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="w-7 h-7 mx-auto rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
          <div className="font-display tabular-nums text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
            {stats.total}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-emerald-950/80 dark:text-emerald-200 truncate">
            Total Staff
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('active')}
          className="rounded-2xl bg-gradient-to-b from-[#E4F3FF] to-[#C9E5FF] dark:from-sky-950/70 dark:to-sky-900/40 border border-sky-200/70 dark:border-sky-800/70 p-2.5 sm:p-3.5 text-center shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="w-7 h-7 mx-auto rounded-full bg-[#1A85FF] text-white flex items-center justify-center">
            <Check className="w-3.5 h-3.5 stroke-[2.8]" />
          </div>
          <div className="font-display tabular-nums text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
            {stats.activeCount}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-sky-950/80 dark:text-sky-200 truncate">
            Active
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('inactive')}
          className="rounded-2xl bg-gradient-to-b from-[#FFE6EC] to-[#FFCCD8] dark:from-rose-950/70 dark:to-rose-900/40 border border-rose-200/70 dark:border-rose-800/70 p-2.5 sm:p-3.5 text-center shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="w-7 h-7 mx-auto rounded-full bg-rose-500 text-white flex items-center justify-center">
            <PauseCircle className="w-4 h-4" />
          </div>
          <div className="font-display tabular-nums text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
            {stats.inactiveCount}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-rose-950/80 dark:text-rose-200 truncate">
            Inactive
          </div>
        </button>

        <button
          type="button"
          onClick={() => setShowDeptFilter((v) => !v)}
          className="rounded-2xl bg-gradient-to-b from-[#F2E9FF] to-[#DFCEFF] dark:from-purple-950/70 dark:to-purple-900/40 border border-purple-200/70 dark:border-purple-800/70 p-2.5 sm:p-3.5 text-center shadow-2xs hover:opacity-95 transition-opacity"
        >
          <div className="w-7 h-7 mx-auto rounded-full bg-purple-600/15 text-purple-700 dark:text-purple-300 flex items-center justify-center">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="font-display tabular-nums text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 leading-tight">
            {stats.departmentCount}
          </div>
          <div className="text-[10px] sm:text-xs font-bold text-purple-950/80 dark:text-purple-200 truncate">
            Departments
          </div>
        </button>
      </div>

      {/* 3. Search Bar + Department Filter Button */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, ID, mobile or designation..."
            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl text-slate-800 dark:text-white shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowDeptFilter((v) => !v)}
          className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 transition-colors ${
            showDeptFilter || departmentFilter !== 'all'
              ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-[#0062E6] dark:text-sky-300'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
          title="Filter by Department"
          aria-label="Filter by Department"
        >
          <Filter className="w-4 h-4" />
        </button>
      </div>

      {/* Expandable Department Filter Chips */}
      {showDeptFilter && (
        <div className="flex items-center gap-1.5 flex-wrap bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-2.5">
          <button
            type="button"
            onClick={() => setDepartmentFilter('all')}
            className={`px-3 py-1 rounded-full text-[11px] font-bold ${
              departmentFilter === 'all'
                ? 'bg-[#0062E6] text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            All Departments
          </button>
          {departmentOptions.map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setDepartmentFilter(dept)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                departmentFilter === dept
                  ? 'bg-[#0062E6] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {dept}
            </button>
          ))}
        </div>
      )}

      {/* 4. Status Filter Pills (All | Active | Inactive) + List/Grid View Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all' as const, label: `All (${stats.total})` },
              { id: 'active' as const, label: `Active (${stats.activeCount})` },
              ...(stats.onNoticeCount > 0
                ? [{ id: 'on_notice' as const, label: `On Notice (${stats.onNoticeCount})` }]
                : []),
              { id: 'inactive' as const, label: `Inactive (${stats.inactiveCount})` },
            ]
          ).map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                  active
                    ? pill.id === 'on_notice'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                    : pill.id === 'on_notice'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center p-1 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`p-1.5 rounded-lg transition-colors ${
              viewMode === 'list'
                ? 'bg-blue-50 dark:bg-blue-950/60 text-[#0062E6] dark:text-sky-300'
                : 'text-slate-400'
            }`}
            aria-label="List view"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded-lg transition-colors ${
              viewMode === 'grid'
                ? 'bg-blue-50 dark:bg-blue-950/60 text-[#0062E6] dark:text-sky-300'
                : 'text-slate-400'
            }`}
            aria-label="Grid view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 5. Employee List Heading + "+ Add Employee" Button */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-2 font-display font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">
          <List className="w-4 h-4 text-[#0062E6]" />
          <span>Employee List</span>
          {departmentFilter !== 'all' && (
            <span className="text-[11px] font-bold text-[#0062E6] bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-full">
              {departmentFilter}
            </span>
          )}
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-[0_4px_12px_rgba(0,98,230,0.28)] hover:opacity-95 active:scale-95 transition-all"
          >
            <Plus className="w-4 h-4 stroke-[2.6]" />
            <span>Add Employee</span>
          </button>
        )}
      </div>

      {/* 6. Employee Cards (List or 2-Col Grid) */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-slate-800 text-[#1A85FF] flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div className="font-display font-bold text-sm text-slate-900 dark:text-white">
            {employees.length === 0 ? 'No employees registered yet' : 'No matching employees found'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {employees.length === 0
              ? 'Tap "+ Add Employee" to register your first team member (auto-assigned EMP-001).'
              : 'Try adjusting your search or department filter.'}
          </p>
        </div>
      ) : (
        <div
          className={
            viewMode === 'grid'
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
              : 'space-y-3'
          }
        >
          {filtered.map((emp) => (
            <button
              key={emp.id}
              type="button"
              onClick={() => {
                setSelectedProfileId(emp.id);
                setProfileTab('overview');
                setProfileMenuOpen(false);
                setMoreMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-full text-left bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-[0_4px_16px_rgba(15,23,42,0.05)] hover:border-blue-200 dark:hover:border-blue-800 transition-all active:scale-[0.99] space-y-3"
            >
              {/* Top Row: Avatar + Name/Code/Dept + Status Pill & Chevron */}
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  {renderAvatar(emp, 'md')}
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-sm sm:text-[15px] text-slate-900 dark:text-white truncate">
                      {emp.fullName}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                      {emp.employeeCode} · {emp.designation || emp.department}
                    </div>
                    {emp.status === 'active' &&
                      emp.resignationStatus === 'serving_notice' &&
                      emp.lastWorkingDate && (
                        <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 truncate">
                          LWD: {formatDateDDMMYYYY(emp.lastWorkingDate)}
                        </div>
                      )}
                    {emp.status !== 'active' && emp.lastWorkingDate && (
                      <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 truncate">
                        Left: {formatDateDDMMYYYY(emp.lastWorkingDate)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {renderStatusBadge(emp)}
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </div>

              {/* Bottom 3-Column Meta Row: Monthly Salary | Shift Timing | Weekly Off */}
              <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-[#E4F3FF] dark:bg-sky-950/60 text-[#0062E6] dark:text-sky-300 flex items-center justify-center shrink-0">
                    <IndianRupee className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display tabular-nums text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {emp.monthlySalary > 0
                        ? formatINR(emp.monthlySalary)
                        : formatINR(emp.dailyWage)}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {emp.monthlySalary > 0 ? 'Monthly Salary' : 'Daily Wage'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-[#EEF2FF] dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <Calendar className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-extrabold text-slate-900 dark:text-white truncate">
                      {emp.shiftStartTime} – {emp.shiftEndTime}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Shift Timing
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-[#FFE4EA] dark:bg-rose-950/60 text-rose-500 dark:text-rose-300 flex items-center justify-center shrink-0">
                    <Calendar className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {(emp.weeklyOff || 'Sunday').slice(0, 3)}
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Weekly Off
                    </div>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {renderModals()}
    </div>
  );
};
