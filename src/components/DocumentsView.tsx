import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  FileBadge,
  FileText,
  FolderArchive,
  Lock,
  Plus,
  Search,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { BusinessDocument, BusinessDocumentCategory } from '../types/models';
import { formatDateDDMMYYYY, getTodayISO } from '../utils/calculations';

const DOC_CATEGORIES: { value: BusinessDocumentCategory; label: string }[] = [
  { value: 'employment', label: 'Employment' },
  { value: 'safety', label: 'Safety' },
  { value: 'training', label: 'Training' },
  { value: 'expense', label: 'Expense' },
  { value: 'business', label: 'Business' },
];

function daysUntil(isoDate: string): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`).getTime();
  const now = new Date(`${getTodayISO()}T00:00:00`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.round((target - now) / (1000 * 60 * 60 * 24));
}

async function compressDocFile(file: File): Promise<string> {
  if (file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Read failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const maxSide = 900;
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
          if (!ctx) return reject(new Error('Canvas error'));
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.68));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }
  if (file.size > 140 * 1024) {
    throw new Error('Non-image files must be under 140KB for cloud sync.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Read failed'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

export const DocumentsView: React.FC = () => {
  const {
    role,
    currentUserProfile,
    employees,
    businessDocuments,
    saveBusinessDocument,
    deleteBusinessDocument,
    getAdminEmailsList,
    notify,
  } = useApp();

  const isAdmin = role !== 'EMPLOYEE';
  const myEmployee = useMemo(
    () =>
      employees.find(
        (e) =>
          e.id === currentUserProfile?.employeeId ||
          e.employeeUid === currentUserProfile?.uid
      ),
    [employees, currentUserProfile]
  );

  const [viewMode, setViewMode] = useState<'vault' | 'kyc'>('vault');
  const [categoryFilter, setCategoryFilter] = useState<'all' | BusinessDocumentCategory>('all');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string } | null>(null);

  // Form
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<BusinessDocumentCategory>('business');
  const [formEmpId, setFormEmpId] = useState('');
  const [formDocNumber, setFormDocNumber] = useState('');
  const [formIssueDate, setFormIssueDate] = useState(getTodayISO());
  const [formExpiryDate, setFormExpiryDate] = useState('');
  const [formFileUrl, setFormFileUrl] = useState('');
  const [formEmployeeVisible, setFormEmployeeVisible] = useState(true);
  const [formNotes, setFormNotes] = useState('');

  const visibleDocs = useMemo(() => {
    const base = isAdmin
      ? businessDocuments
      : businessDocuments.filter(
          (d) =>
            d.employeeVisible &&
            (d.employeeId === '' ||
              d.employeeUid === currentUserProfile?.uid ||
              (myEmployee && d.employeeId === myEmployee.id))
        );
    const q = search.trim().toLowerCase();
    return base
      .filter((d) => {
        if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
        if (
          q &&
          !d.title.toLowerCase().includes(q) &&
          !d.employeeName.toLowerCase().includes(q) &&
          !d.documentNumber.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.clientUpdatedAt - a.clientUpdatedAt);
  }, [businessDocuments, isAdmin, currentUserProfile?.uid, myEmployee, categoryFilter, search]);

  // Aggregated Employee KYC Documents from employee profiles
  const kycDocs = useMemo(() => {
    const targetEmployees = isAdmin
      ? employees
      : myEmployee
      ? [myEmployee]
      : [];
    const items: {
      id: string;
      employeeName: string;
      employeeCode: string;
      docType: string;
      number: string;
      expiryDate: string;
      url: string;
      verified?: boolean;
    }[] = [];

    for (const emp of targetEmployees) {
      if (emp.aadhaarNumber || emp.aadhaarDocUrl) {
        items.push({
          id: `${emp.id}_aadhaar`,
          employeeName: emp.fullName,
          employeeCode: emp.employeeCode,
          docType: 'Aadhaar Card',
          number: emp.aadhaarNumber || 'On file',
          expiryDate: '',
          url: emp.aadhaarDocUrl || '',
          verified: emp.aadhaarVerified,
        });
      }
      if (emp.panNumber || emp.panDocUrl) {
        items.push({
          id: `${emp.id}_pan`,
          employeeName: emp.fullName,
          employeeCode: emp.employeeCode,
          docType: 'PAN Card',
          number: emp.panNumber || 'On file',
          expiryDate: '',
          url: emp.panDocUrl || '',
        });
      }
      if (emp.drivingLicenseNumber || emp.drivingLicenseDocUrl || emp.drivingLicenseExpiry) {
        items.push({
          id: `${emp.id}_dl`,
          employeeName: emp.fullName,
          employeeCode: emp.employeeCode,
          docType: 'Driving License',
          number: emp.drivingLicenseNumber || 'On file',
          expiryDate: emp.drivingLicenseExpiry || '',
          url: emp.drivingLicenseDocUrl || '',
        });
      }
    }
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) =>
        !q ||
        i.employeeName.toLowerCase().includes(q) ||
        i.docType.toLowerCase().includes(q) ||
        i.number.toLowerCase().includes(q)
    );
  }, [employees, isAdmin, myEmployee, search]);

  const expiringCount = useMemo(() => {
    const docAlerts = visibleDocs.filter((d) => {
      const left = daysUntil(d.expiryDate);
      return left !== null && left <= 30;
    }).length;
    const dlAlerts = kycDocs.filter((k) => {
      const left = daysUntil(k.expiryDate);
      return left !== null && left <= 30;
    }).length;
    return docAlerts + dlAlerts;
  }, [visibleDocs, kycDocs]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressDocFile(file);
      setFormFileUrl(url);
      notify('Document attached.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach file.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      notify('Enter a document title.', 'error');
      return;
    }
    const emp = employees.find((x) => x.id === formEmpId) || null;
    const item: BusinessDocument = {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: formTitle.trim(),
      category: formCategory,
      employeeId: emp?.id || '',
      employeeName: emp?.fullName || 'Company-Wide',
      employeeUid: emp?.employeeUid || '',
      documentNumber: formDocNumber.trim(),
      issueDate: formIssueDate,
      expiryDate: formExpiryDate,
      fileUrl: formFileUrl,
      employeeVisible: formEmployeeVisible,
      notes: formNotes.trim(),
      uploadedBy: currentUserProfile?.displayName || 'Admin',
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveBusinessDocument(item, true);
    setShowModal(false);
    setFormTitle('');
    setFormDocNumber('');
    setFormExpiryDate('');
    setFormFileUrl('');
    setFormNotes('');
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white tracking-tight">
            Documents &amp; Records
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Centralized repository for employment, safety, training &amp; agency compliance documents
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-[0_6px_16px_rgba(0,98,230,0.28)] active:scale-95 transition-transform self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Upload Document
          </button>
        )}
      </div>

      {/* Expiry Alert Banner */}
      {expiringCount > 0 && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-3.5 flex items-center gap-3 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <span className="font-bold">{expiringCount} document(s)</span> are expired or expiring within 30 days. Review and renew promptly.
          </div>
        </div>
      )}

      {/* Mode Switch & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <button
            type="button"
            onClick={() => setViewMode('vault')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              viewMode === 'vault'
                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FolderArchive className="w-3.5 h-3.5" />
            Document Vault ({visibleDocs.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('kyc')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              viewMode === 'kyc'
                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileBadge className="w-3.5 h-3.5" />
            Employee KYC ({kycDocs.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {viewMode === 'vault' && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | BusinessDocumentCategory)}
              className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              <option value="all">All Categories</option>
              {DOC_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          )}
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Vault List */}
      {viewMode === 'vault' ? (
        visibleDocs.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <div className="font-display font-bold text-base text-slate-900 dark:text-white">
              No uploaded documents yet
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isAdmin ? 'Upload employment letters, safety certificates, licenses, or agency policies.' : 'Permitted personal and company documents will appear here.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleDocs.map((docItem) => {
              const dLeft = daysUntil(docItem.expiryDate);
              const isExpired = dLeft !== null && dLeft < 0;
              const isSoon = dLeft !== null && dLeft >= 0 && dLeft <= 30;
              return (
                <div
                  key={docItem.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-[10px] font-bold uppercase">
                          {docItem.category}
                        </span>
                        {docItem.employeeVisible ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600">
                            <Unlock className="w-3 h-3" /> Shared
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                            <Lock className="w-3 h-3" /> Admin Only
                          </span>
                        )}
                        {isExpired && (
                          <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[10px] font-bold">
                            Expired
                          </span>
                        )}
                        {isSoon && (
                          <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-bold">
                            Expires in {dLeft}d
                          </span>
                        )}
                      </div>
                      {role === 'SUPER_ADMIN' && (
                        <button
                          type="button"
                          onClick={() => void deleteBusinessDocument(docItem.id)}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="font-display font-bold text-sm text-slate-900 dark:text-white mt-2">
                      {docItem.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {docItem.employeeName}
                      {docItem.documentNumber ? ` · Ref: ${docItem.documentNumber}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1.5 flex flex-wrap gap-x-3">
                      {docItem.issueDate && <span>Issued: {formatDateDDMMYYYY(docItem.issueDate)}</span>}
                      {docItem.expiryDate && <span>Expires: {formatDateDDMMYYYY(docItem.expiryDate)}</span>}
                    </div>
                    {docItem.notes && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{docItem.notes}</div>
                    )}
                  </div>

                  {docItem.fileUrl && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ title: docItem.title, url: docItem.fileUrl })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Attachment
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {kycDocs.length === 0 ? (
            <div className="md:col-span-2 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
              No employee KYC records found. Add Aadhaar, PAN, or Driving License details inside Employee Profiles.
            </div>
          ) : (
            kycDocs.map((k) => {
              const dLeft = daysUntil(k.expiryDate);
              return (
                <div
                  key={k.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-sm text-slate-900 dark:text-white">
                        {k.docType}
                      </span>
                      {k.verified && (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          UIDAI Verified
                        </span>
                      )}
                      {dLeft !== null && dLeft <= 30 && (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[10px] font-bold">
                          {dLeft < 0 ? 'Expired' : `Expires in ${dLeft}d`}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {k.employeeName} ({k.employeeCode})
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {k.number}
                      {k.expiryDate ? ` · Valid till ${formatDateDDMMYYYY(k.expiryDate)}` : ''}
                    </div>
                  </div>
                  {k.url && (
                    <button
                      type="button"
                      onClick={() => setPreviewDoc({ title: `${k.employeeName} — ${k.docType}`, url: k.url })}
                      className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-bold shrink-0"
                    >
                      View
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Upload Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#0062E6] to-[#1E8EFF] text-white flex items-center justify-between">
              <div className="font-display font-bold text-base">Upload Document</div>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 rounded-xl hover:bg-white/15">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold mb-1">Document Title</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Fire NOC Certificate 2026"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as BusinessDocumentCategory)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {DOC_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Ref / License No.</label>
                  <input
                    type="text"
                    value={formDocNumber}
                    onChange={(e) => setFormDocNumber(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Assign to Employee (or Company-Wide)</label>
                <select
                  value={formEmpId}
                  onChange={(e) => setFormEmpId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="">Company-Wide Document</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} ({e.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={formIssueDate}
                    onChange={(e) => setFormIssueDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Expiry Date (Optional)</label>
                  <input
                    type="date"
                    value={formExpiryDate}
                    onChange={(e) => setFormExpiryDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Attach Image / Document</label>
                <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:border-blue-400 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <Upload className="w-4 h-4 text-blue-600" />
                  {formFileUrl ? 'File Attached (Tap to Replace)' : 'Choose File / Photo'}
                  <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleFilePick} />
                </label>
              </div>
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formEmployeeVisible}
                  onChange={(e) => setFormEmployeeVisible(e.target.checked)}
                  className="w-4 h-4 accent-[#0062E6] rounded"
                />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Allow assigned employee (or all staff if company-wide) to view this document
                </span>
              </label>
              <div>
                <label className="block text-xs font-bold mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold"
              >
                Save Document
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div className="max-w-xl w-full bg-white dark:bg-slate-900 rounded-3xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="font-display font-bold text-sm truncate">{previewDoc.title}</div>
              <button type="button" onClick={() => setPreviewDoc(null)} className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex flex-col items-center justify-center max-h-[75vh] overflow-auto">
              {previewDoc.url.startsWith('data:image/') ? (
                <img src={previewDoc.url} alt={previewDoc.title} className="max-w-full max-h-[65vh] rounded-2xl object-contain" />
              ) : (
                <div className="py-8 text-center space-y-3">
                  <FileText className="w-12 h-12 text-blue-600 mx-auto" />
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Document attached. Click below to download it to your device.
                  </div>
                  <a
                    href={previewDoc.url}
                    download={previewDoc.title}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                  >
                    Download File
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
