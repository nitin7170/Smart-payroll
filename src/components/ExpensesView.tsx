import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  Plus,
  Receipt,
  Search,
  Share2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  ExpenseCategory,
  ExpenseClaim,
  ExpenseStatus,
  PaymentMethod,
} from '../types/models';
import { formatDateDDMMYYYY, formatINR, getTodayISO } from '../utils/calculations';
import { exportReportToCSV } from '../utils/exports';
import { ExpenseReceiptPreviewModal } from './expenses/ExpenseReceiptPreviewModal';

const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: 'food', label: 'Food' },
  { value: 'travel', label: 'Travel' },
  { value: 'fuel', label: 'Fuel' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'medical', label: 'Medical' },
  { value: 'other', label: 'Other' },
];

const PAYMENT_METHODS: { value: Exclude<PaymentMethod, ''>; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

function statusBadge(status: ExpenseStatus): { label: string; cls: string } {
  switch (status) {
    case 'submitted':
      return { label: 'Submitted', cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800' };
    case 'under_review':
      return { label: 'Under Review', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' };
    case 'approved':
      return { label: 'Approved', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800' };
    case 'payment_pending':
      return { label: 'Payment Pending', cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800' };
    case 'reimbursed':
      return { label: 'Reimbursed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800' };
    case 'rejected':
      return { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800' };
  }
}

async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxSide = 780;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w > h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.65));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const ExpensesView: React.FC = () => {
  const {
    role,
    currentUserProfile,
    employees,
    expenses,
    settings,
    saveExpense,
    deleteExpense,
    getAdminEmailsList,
    notify,
  } = useApp();

  const isAdmin = role !== 'EMPLOYEE';
  const canApprove = role === 'SUPER_ADMIN' || role === 'ACCOUNTS_ADMIN' || role === 'HR_ADMIN';

  const myEmployee = useMemo(
    () =>
      employees.find(
        (e) =>
          e.id === currentUserProfile?.employeeId ||
          e.employeeUid === currentUserProfile?.uid
      ),
    [employees, currentUserProfile]
  );

  const [scopeTab, setScopeTab] = useState<'employee' | 'business'>('employee');
  const [statusFilter, setStatusFilter] = useState<'all' | ExpenseStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [search, setSearch] = useState('');

  // Form modal
  const [showForm, setShowForm] = useState(false);
  const [formScope, setFormScope] = useState<'employee' | 'business'>('employee');
  const [formEmpId, setFormEmpId] = useState('');
  const [formDate, setFormDate] = useState(getTodayISO());
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('fuel');
  const [formAmount, setFormAmount] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formReceiptUrl, setFormReceiptUrl] = useState('');
  const [saving, setSaving] = useState(false);

  // Reimbursement modal
  const [reimburseTarget, setReimburseTarget] = useState<ExpenseClaim | null>(null);
  const [reimburseDate, setReimburseDate] = useState(getTodayISO());
  const [reimburseMethod, setReimburseMethod] = useState<Exclude<PaymentMethod, ''>>('upi');
  const [reimburseRef, setReimburseRef] = useState('');
  const [reimburseNote, setReimburseNote] = useState('');

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<ExpenseClaim | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  // Uploaded bill photo preview & generated payment receipt preview
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [paymentReceiptPreview, setPaymentReceiptPreview] = useState<{
    expense: ExpenseClaim;
    mode: 'recorded' | 'preview';
  } | null>(null);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const scopedExpenses = useMemo(() => {
    const base = isAdmin
      ? expenses.filter((e) => e.expenseScope === scopeTab)
      : expenses.filter(
          (e) =>
            e.expenseScope === 'employee' &&
            (e.employeeUid === currentUserProfile?.uid ||
              (myEmployee && e.employeeId === myEmployee.id))
        );
    return base.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [expenses, isAdmin, scopeTab, currentUserProfile?.uid, myEmployee]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedExpenses.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (
        q &&
        !e.employeeName.toLowerCase().includes(q) &&
        !e.description.toLowerCase().includes(q) &&
        !e.claimCode.toLowerCase().includes(q) &&
        !e.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedExpenses, statusFilter, categoryFilter, search]);

  const metrics = useMemo(() => {
    const pendingCount = scopedExpenses.filter(
      (e) => e.status === 'submitted' || e.status === 'under_review'
    ).length;
    const pendingPayAmount = scopedExpenses
      .filter((e) => e.status === 'approved' || e.status === 'payment_pending')
      .reduce((s, e) => s + e.amount, 0);
    const reimbursedAmount = scopedExpenses
      .filter((e) => e.status === 'reimbursed')
      .reduce((s, e) => s + e.amount, 0);
    const totalSubmitted = scopedExpenses
      .filter((e) => e.status !== 'rejected')
      .reduce((s, e) => s + e.amount, 0);
    return { pendingCount, pendingPayAmount, reimbursedAmount, totalSubmitted };
  }, [scopedExpenses]);

  const openNewClaim = (scope: 'employee' | 'business') => {
    setFormScope(isAdmin ? scope : 'employee');
    setFormEmpId(myEmployee?.id || activeEmployees[0]?.id || '');
    setFormDate(getTodayISO());
    setFormCategory('fuel');
    setFormAmount('');
    setFormDescription('');
    setFormReceiptUrl('');
    setShowForm(true);
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressReceiptImage(file);
      setFormReceiptUrl(dataUrl);
      notify('Receipt image attached.', 'success');
    } catch {
      notify('Could not process receipt image.', 'error');
    }
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(formAmount);
    if (!amountNum || amountNum <= 0) {
      notify('Enter a valid expense amount.', 'error');
      return;
    }
    if (!formDescription.trim()) {
      notify('Please describe the expense.', 'error');
      return;
    }

    const emp =
      formScope === 'business'
        ? null
        : isAdmin
        ? employees.find((x) => x.id === formEmpId) || null
        : myEmployee || null;

    if (formScope === 'employee' && !emp) {
      notify('Select an employee for this claim.', 'error');
      return;
    }

    const empId = emp?.id || 'BUSINESS';
    const dupKey = `${formScope}_${empId}_${formDate}_${formCategory}_${Math.round(amountNum)}`;
    const existingDup = expenses.find(
      (x) => x.duplicateKey === dupKey && x.status !== 'rejected'
    );
    if (existingDup) {
      notify(
        `Possible duplicate claim detected (${existingDup.claimCode}). Please verify before resubmitting.`,
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const id = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const claimCode = `EXP-${String(expenses.length + 1).padStart(4, '0')}`;
      const record: ExpenseClaim = {
        id,
        claimCode,
        expenseScope: formScope,
        employeeId: emp?.id || '',
        employeeName: emp?.fullName || (formScope === 'business' ? 'Jain Gases Agency (Business)' : currentUserProfile?.displayName || 'Employee'),
        employeeUid: emp?.employeeUid || (!isAdmin ? currentUserProfile?.uid || '' : ''),
        expenseDate: formDate,
        category: formCategory,
        amount: Math.round(amountNum * 100) / 100,
        description: formDescription.trim(),
        receiptUrl: formReceiptUrl,
        status: formScope === 'business' && canApprove ? 'reimbursed' : 'submitted',
        approvedBy: formScope === 'business' && canApprove ? currentUserProfile?.displayName || 'Admin' : '',
        reviewNote: '',
        reimbursementDate: formScope === 'business' && canApprove ? formDate : '',
        reimbursementMethod: formScope === 'business' && canApprove ? 'cash' : '',
        transactionRef: '',
        duplicateKey: dupKey,
        adminEmails: getAdminEmailsList(),
        clientUpdatedAt: Date.now(),
      };
      await saveExpense(record, true);
      setShowForm(false);
      if (record.status === 'reimbursed') {
        setPaymentReceiptPreview({ expense: record, mode: 'recorded' });
      }
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (claim: ExpenseClaim, nextStatus: ExpenseStatus, note = '') => {
    await saveExpense(
      {
        ...claim,
        status: nextStatus,
        approvedBy:
          nextStatus === 'approved' || nextStatus === 'payment_pending' || nextStatus === 'reimbursed' || nextStatus === 'rejected'
            ? currentUserProfile?.displayName || 'Admin'
            : claim.approvedBy,
        reviewNote: note || claim.reviewNote,
        clientUpdatedAt: Date.now(),
      },
      false
    );
  };

  const handleConfirmReimburse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reimburseTarget) return;
    const updatedClaim: ExpenseClaim = {
      ...reimburseTarget,
      status: 'reimbursed',
      approvedBy: reimburseTarget.approvedBy || currentUserProfile?.displayName || 'Admin',
      reimbursementDate: reimburseDate,
      reimbursementMethod: reimburseMethod,
      transactionRef: reimburseRef.trim(),
      reviewNote: reimburseNote.trim() || reimburseTarget.reviewNote,
      clientUpdatedAt: Date.now(),
    };
    await saveExpense(updatedClaim, false);
    setReimburseTarget(null);
    setReimburseRef('');
    setReimburseNote('');
    setPaymentReceiptPreview({ expense: updatedClaim, mode: 'recorded' });
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    await updateStatus(rejectTarget, 'rejected', rejectNote.trim() || 'Rejected by administrator');
    setRejectTarget(null);
    setRejectNote('');
  };

  const handleExport = () => {
    const headers = [
      'Claim Code',
      'Scope',
      'Employee',
      'Date',
      'Category',
      'Amount',
      'Description',
      'Status',
      'Approved By',
      'Reimbursed Date',
      'Method',
      'Transaction Ref',
    ];
    const rows = filtered.map((e) => [
      e.claimCode,
      e.expenseScope,
      e.employeeName,
      formatDateDDMMYYYY(e.expenseDate),
      e.category,
      e.amount,
      e.description,
      e.status,
      e.approvedBy || '-',
      e.reimbursementDate ? formatDateDDMMYYYY(e.reimbursementDate) : '-',
      e.reimbursementMethod || '-',
      e.transactionRef || '-',
    ]);
    exportReportToCSV({ headers, rows, fileName: `JainGases_Expenses_${scopeTab}_${getTodayISO()}` });
  };

  const canSubmit = isAdmin || settings.employeePermissions?.canSubmitExpense !== false;

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white tracking-tight">
            Expense Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isAdmin
              ? 'Approve employee claims, track reimbursements & log agency expenses'
              : 'Submit expense claims with receipts and track reimbursement status'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-blue-300 transition-colors"
          >
            <Download className="w-4 h-4 text-blue-600" />
            Export CSV
          </button>
          {canSubmit && (
            <button
              type="button"
              onClick={() => openNewClaim(isAdmin ? scopeTab : 'employee')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-[0_6px_16px_rgba(0,98,230,0.28)] active:scale-95 transition-transform"
            >
              <Plus className="w-4 h-4" />
              {scopeTab === 'business' && isAdmin ? 'Log Business Expense' : 'New Expense Claim'}
            </button>
          )}
        </div>
      </div>

      {/* Scope Switcher (Admin Only) */}
      {isAdmin && (
        <div className="inline-flex p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <button
            type="button"
            onClick={() => setScopeTab('employee')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              scopeTab === 'employee'
                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            Employee Claims
          </button>
          <button
            type="button"
            onClick={() => setScopeTab('business')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              scopeTab === 'business'
                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Business Expenses
          </button>
        </div>
      )}

      {/* Pastel Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl p-4 bg-[#EEF5FF] dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
            Total Claimed
          </div>
          <div className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white mt-1">
            {formatINR(metrics.totalSubmitted)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {scopedExpenses.length} record(s)
          </div>
        </div>
        <div className="rounded-2xl p-4 bg-[#FFF7E6] dark:bg-amber-950/40 border border-amber-100 dark:border-amber-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Pending Review
          </div>
          <div className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white mt-1">
            {metrics.pendingCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Awaiting approval
          </div>
        </div>
        <div className="rounded-2xl p-4 bg-[#F5EEFF] dark:bg-purple-950/40 border border-purple-100 dark:border-purple-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
            Payable Pending
          </div>
          <div className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white mt-1">
            {formatINR(metrics.pendingPayAmount)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Approved, not yet paid
          </div>
        </div>
        <div className="rounded-2xl p-4 bg-[#EBFBF2] dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Reimbursed / Paid
          </div>
          <div className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white mt-1">
            {formatINR(metrics.reimbursedAmount)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Completed payouts
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by employee, claim ID, or description..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ExpenseStatus)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="payment_pending">Payment Pending</option>
            <option value="reimbursed">Reimbursed</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* Expense List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
          <Receipt className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <div className="font-display font-bold text-base text-slate-900 dark:text-white">
            No expenses found
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Submit a new expense claim or adjust filters to view records.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((claim) => {
            const badge = statusBadge(claim.status);
            return (
              <div
                key={claim.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono font-bold text-blue-600 dark:text-blue-400">
                        {claim.claimCode}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">
                        {claim.category}
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white mt-1">
                      {claim.employeeName}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {claim.description}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>Date: {formatDateDDMMYYYY(claim.expenseDate)}</span>
                      {claim.approvedBy && <span>Reviewed by: {claim.approvedBy}</span>}
                      {claim.reimbursementDate && (
                        <span>
                          Paid: {formatDateDDMMYYYY(claim.reimbursementDate)} ({claim.reimbursementMethod.toUpperCase()}
                          {claim.transactionRef ? ` · ${claim.transactionRef}` : ''})
                        </span>
                      )}
                    </div>
                    {claim.reviewNote && (
                      <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 italic">
                        Note: {claim.reviewNote}
                      </div>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-display font-extrabold text-lg text-slate-900 dark:text-white">
                      {formatINR(claim.amount)}
                    </div>
                    {claim.receiptUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewUrl(claim.receiptUrl)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Receipt
                      </button>
                    )}
                  </div>
                </div>

                {/* Action Bar */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canApprove && claim.status === 'submitted' && (
                      <button
                        type="button"
                        onClick={() => void updateStatus(claim, 'under_review')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Mark Under Review
                      </button>
                    )}
                    {canApprove && (claim.status === 'submitted' || claim.status === 'under_review') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void updateStatus(claim, 'payment_pending')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(claim);
                            setRejectNote('');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </>
                    )}
                    {canApprove && (claim.status === 'approved' || claim.status === 'payment_pending') && (
                      <button
                        type="button"
                        onClick={() => {
                          setReimburseTarget(claim);
                          setReimburseDate(getTodayISO());
                          setReimburseMethod('upi');
                          setReimburseRef('');
                          setReimburseNote('');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        Record Reimbursement
                      </button>
                    )}
                    {claim.status === 'reimbursed' && (
                      <button
                        type="button"
                        onClick={() =>
                          setPaymentReceiptPreview({ expense: claim, mode: 'preview' })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E7F8EE] dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-bold transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Receipt / Share</span>
                        <Share2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {role === 'SUPER_ADMIN' && (
                    <button
                      type="button"
                      onClick={() => void deleteExpense(claim.id)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Delete expense"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Expense Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowForm(false)}
        >
          <form
            onSubmit={handleSubmitClaim}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#0062E6] to-[#1E8EFF] text-white flex items-center justify-between">
              <div className="font-display font-bold text-base">
                {formScope === 'business' ? 'Log Business Expense' : 'Submit Expense Claim'}
              </div>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 rounded-xl hover:bg-white/15">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 overflow-y-auto">
              {isAdmin && formScope === 'employee' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Employee
                  </label>
                  <select
                    required
                    value={formEmpId}
                    onChange={(e) => setFormEmpId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="">Select employee</option>
                    {activeEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.employeeCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Expense Date
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Amount ({settings.currency})
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="e.g. 450"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Description / Purpose
                </label>
                <textarea
                  required
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Describe what this expense was for..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Receipt Photo (Optional)
                </label>
                <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:border-blue-400 transition-colors text-xs font-bold text-slate-600 dark:text-slate-300">
                  <Camera className="w-4 h-4 text-blue-600" />
                  {formReceiptUrl ? 'Change Receipt Photo' : 'Attach Bill / Receipt Photo'}
                  <input type="file" accept="image/*" className="hidden" onChange={handleReceiptChange} />
                </label>
                {formReceiptUrl && (
                  <img
                    src={formReceiptUrl}
                    alt="Receipt preview"
                    className="mt-2 w-full h-32 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
                  />
                )}
              </div>

              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Duplicate claims with the same employee, date, category, and amount are automatically blocked.
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Submit Expense'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reimbursement Modal */}
      {reimburseTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReimburseTarget(null)}
        >
          <form
            onSubmit={handleConfirmReimburse}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between">
              <div className="font-display font-bold text-base">Record Reimbursement</div>
              <button type="button" onClick={() => setReimburseTarget(null)} className="p-1 rounded-xl hover:bg-white/15">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 text-xs">
                <div className="font-bold text-slate-900 dark:text-white">
                  {reimburseTarget.employeeName} · {reimburseTarget.claimCode}
                </div>
                <div className="text-emerald-700 dark:text-emerald-300 font-extrabold text-base mt-0.5">
                  {formatINR(reimburseTarget.amount)}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={reimburseDate}
                    onChange={(e) => setReimburseDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Method</label>
                  <select
                    value={reimburseMethod}
                    onChange={(e) => setReimburseMethod(e.target.value as Exclude<PaymentMethod, ''>)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Transaction Reference / UTR</label>
                <input
                  type="text"
                  value={reimburseRef}
                  onChange={(e) => setReimburseRef(e.target.value)}
                  placeholder="Optional UTR / receipt reference"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Remarks</label>
                <input
                  type="text"
                  value={reimburseNote}
                  onChange={(e) => setReimburseNote(e.target.value)}
                  placeholder="Optional payout remark"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setReimburseTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                Mark Reimbursed
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={handleConfirmReject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-3.5"
          >
            <div className="font-display font-bold text-base text-slate-900 dark:text-white">
              Reject Expense Claim {rejectTarget.claimCode}
            </div>
            <textarea
              required
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Enter reason for rejection..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
                Confirm Reject
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div className="relative max-w-lg w-full bg-white dark:bg-slate-900 rounded-3xl p-3" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-slate-900/80 text-white"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={previewUrl} alt="Expense receipt" className="w-full max-h-[75vh] object-contain rounded-2xl" />
          </div>
        </div>
      )}
      {/* Generated Payment Receipt Preview Modal */}
      {paymentReceiptPreview && (
        <ExpenseReceiptPreviewModal
          expense={paymentReceiptPreview.expense}
          employee={employees.find((emp) => emp.id === paymentReceiptPreview.expense.employeeId)}
          settings={settings}
          mode={paymentReceiptPreview.mode}
          onClose={() => setPaymentReceiptPreview(null)}
          onNotify={notify}
        />
      )}
    </div>
  );
};
