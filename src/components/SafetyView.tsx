import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Download,
  Flame,
  HardHat,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  SafetyRecord,
  SafetyRecordStatus,
  SafetyRecordType,
} from '../types/models';
import { formatDateDDMMYYYY, getTodayISO } from '../utils/calculations';
import { exportReportToCSV } from '../utils/exports';

const TRAINING_CATEGORIES = [
  'Fire Safety & Extinguisher Drill',
  'Safe Handling & Storage Procedure',
  'Emergency Evacuation Training',
  'PPE & Workplace Hygiene',
  'First Aid & CPR',
  'Other Safety Training',
];

const PPE_ITEMS = [
  'Safety Shoes (Steel Toe)',
  'Heavy Duty Gloves',
  'Safety Helmet',
  'Fire-Resistant Apron / Suit',
  'Safety Goggles',
  'Reflective Vest',
  'Ear Protection',
  'Other PPE',
];

function daysUntil(isoDate: string): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`).getTime();
  const now = new Date(`${getTodayISO()}T00:00:00`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.round((target - now) / (1000 * 60 * 60 * 24));
}

export const SafetyView: React.FC = () => {
  const {
    role,
    currentUserProfile,
    employees,
    safetyRecords,
    saveSafetyRecord,
    deleteSafetyRecord,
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

  const [activeSubTab, setActiveSubTab] = useState<SafetyRecordType>('training');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

  // Form states
  const [formType, setFormType] = useState<SafetyRecordType>('training');
  const [formEmpId, setFormEmpId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState(TRAINING_CATEGORIES[0]);
  const [formDate, setFormDate] = useState(getTodayISO());
  const [formExpiryDate, setFormExpiryDate] = useState('');
  const [formQuantity, setFormQuantity] = useState(1);
  const [formSeverity, setFormSeverity] = useState<'' | 'low' | 'medium' | 'high'>('low');
  const [formTrainerOrIssuer, setFormTrainerOrIssuer] = useState('');
  const [formCorrectiveAction, setFormCorrectiveAction] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );

  const visibleRecords = useMemo(() => {
    const scoped = isAdmin
      ? safetyRecords
      : safetyRecords.filter(
          (r) =>
            r.employeeUid === currentUserProfile?.uid ||
            (myEmployee && r.employeeId === myEmployee.id)
        );
    return scoped.sort((a, b) => b.date.localeCompare(a.date));
  }, [safetyRecords, isAdmin, currentUserProfile?.uid, myEmployee]);

  const tabRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleRecords.filter((r) => {
      if (r.recordType !== activeSubTab) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.employeeName.toLowerCase().includes(q) &&
        !r.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [visibleRecords, activeSubTab, search]);

  const stats = useMemo(() => {
    const trainings = visibleRecords.filter((r) => r.recordType === 'training').length;
    const ppe = visibleRecords.filter((r) => r.recordType === 'ppe').length;
    const openIncidents = visibleRecords.filter(
      (r) => r.recordType === 'incident' && r.status !== 'resolved'
    ).length;
    const expiringSoon = visibleRecords.filter((r) => {
      const d = daysUntil(r.expiryOrReplacementDate);
      return d !== null && d <= 30;
    }).length;
    return { trainings, ppe, openIncidents, expiringSoon };
  }, [visibleRecords]);

  const openModal = (type: SafetyRecordType) => {
    setFormType(type);
    setFormEmpId(activeEmployees[0]?.id || '');
    setFormTitle('');
    setFormCategory(type === 'training' ? TRAINING_CATEGORIES[0] : type === 'ppe' ? PPE_ITEMS[0] : 'Near Miss');
    setFormDate(getTodayISO());
    setFormExpiryDate('');
    setFormQuantity(1);
    setFormSeverity(type === 'incident' ? 'medium' : '');
    setFormTrainerOrIssuer(currentUserProfile?.displayName || '');
    setFormCorrectiveAction('');
    setFormNotes('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === formEmpId);
    if (!emp && formType !== 'incident') {
      notify('Please select an employee.', 'error');
      return;
    }
    const titleVal = formTitle.trim() || formCategory;
    const dLeft = daysUntil(formExpiryDate);
    let status: SafetyRecordStatus = 'active';
    if (formType === 'incident') status = 'open';
    else if (dLeft !== null && dLeft <= 30) status = 'expiring';

    const record: SafetyRecord = {
      id: `saf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      recordType: formType,
      employeeId: emp?.id || '',
      employeeName: emp?.fullName || 'Agency-Wide',
      employeeUid: emp?.employeeUid || '',
      title: titleVal,
      category: formCategory,
      date: formDate,
      expiryOrReplacementDate: formExpiryDate,
      quantity: formType === 'ppe' ? Math.max(1, Number(formQuantity) || 1) : 1,
      severity: formType === 'incident' ? formSeverity || 'low' : '',
      status,
      trainerOrIssuer: formTrainerOrIssuer.trim(),
      correctiveAction: formCorrectiveAction.trim(),
      acknowledgedByEmployee: false,
      acknowledgedAt: '',
      notes: formNotes.trim(),
      attachmentUrl: '',
      adminEmails: getAdminEmailsList(),
      clientUpdatedAt: Date.now(),
    };
    await saveSafetyRecord(record, true);
    setShowForm(false);
  };

  const handleAcknowledge = async (rec: SafetyRecord) => {
    await saveSafetyRecord(
      {
        ...rec,
        acknowledgedByEmployee: true,
        acknowledgedAt: new Date().toISOString(),
        clientUpdatedAt: Date.now(),
      },
      false
    );
  };

  const handleToggleResolve = async (rec: SafetyRecord) => {
    const nextStatus: SafetyRecordStatus = rec.status === 'resolved' ? 'open' : 'resolved';
    await saveSafetyRecord(
      {
        ...rec,
        status: nextStatus,
        clientUpdatedAt: Date.now(),
      },
      false
    );
  };

  const handleExport = () => {
    const headers = [
      'Type',
      'Employee',
      'Title',
      'Category',
      'Date',
      'Renewal / Replacement',
      'Qty',
      'Severity',
      'Status',
      'Trainer / Issuer',
      'Employee Acknowledged',
      'Corrective Action',
      'Notes',
    ];
    const rows = tabRecords.map((r) => [
      r.recordType,
      r.employeeName,
      r.title,
      r.category,
      formatDateDDMMYYYY(r.date),
      r.expiryOrReplacementDate ? formatDateDDMMYYYY(r.expiryOrReplacementDate) : '-',
      r.quantity,
      r.severity || '-',
      r.status,
      r.trainerOrIssuer || '-',
      r.acknowledgedByEmployee ? 'Yes' : 'No',
      r.correctiveAction || '-',
      r.notes || '-',
    ]);
    exportReportToCSV({ headers, rows, fileName: `JainGases_Safety_${activeSubTab}_${getTodayISO()}` });
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white tracking-tight">
            Safety &amp; Compliance
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Fire safety training register, PPE equipment issue log &amp; incident reporting
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            <Download className="w-4 h-4 text-blue-600" />
            Export CSV
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => openModal(activeSubTab)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold shadow-[0_6px_16px_rgba(0,98,230,0.28)] active:scale-95 transition-transform"
            >
              <Plus className="w-4 h-4" />
              Add {activeSubTab === 'training' ? 'Training' : activeSubTab === 'ppe' ? 'PPE Issue' : 'Incident'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl p-4 bg-[#EEF5FF] dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
            Safety Trainings
          </div>
          <div className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-1">
            {stats.trainings}
          </div>
        </div>
        <div className="rounded-2xl p-4 bg-[#EBFBF2] dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            PPE Issued
          </div>
          <div className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-1">
            {stats.ppe}
          </div>
        </div>
        <div className="rounded-2xl p-4 bg-[#FFF7E6] dark:bg-amber-950/40 border border-amber-100 dark:border-amber-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Renewals Due (30d)
          </div>
          <div className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-1">
            {stats.expiringSoon}
          </div>
        </div>
        <div className="rounded-2xl p-4 bg-[#FFF0F3] dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/60">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
            Open Incidents
          </div>
          <div className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-1">
            {stats.openIncidents}
          </div>
        </div>
      </div>

      {/* Sub-Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveSubTab('training')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'training'
                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Safety Training
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('ppe')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'ppe'
                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <HardHat className="w-3.5 h-3.5" />
            PPE Issue Register
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('incident')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              activeSubTab === 'incident'
                ? 'bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            Incidents &amp; Near-Miss
          </button>
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee or title..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium"
          />
        </div>
      </div>

      {/* Records List */}
      {tabRecords.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
          <ShieldCheck className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <div className="font-display font-bold text-base text-slate-900 dark:text-white">
            No {activeSubTab === 'training' ? 'training' : activeSubTab === 'ppe' ? 'PPE issue' : 'incident'} records yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isAdmin ? 'Click the Add button above to create a compliance record.' : 'Records assigned to you will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {tabRecords.map((rec) => {
            const dLeft = daysUntil(rec.expiryOrReplacementDate);
            const isExpired = dLeft !== null && dLeft < 0;
            const isDueSoon = dLeft !== null && dLeft >= 0 && dLeft <= 30;
            const isOwnRecord =
              !isAdmin &&
              (rec.employeeUid === currentUserProfile?.uid ||
                (myEmployee && rec.employeeId === myEmployee.id));

            return (
              <div
                key={rec.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                        {rec.title}
                      </span>
                      {rec.recordType === 'ppe' && (
                        <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
                          Qty: {rec.quantity}
                        </span>
                      )}
                      {rec.recordType === 'incident' && rec.severity && (
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold uppercase ${
                            rec.severity === 'high'
                              ? 'bg-rose-100 text-rose-700'
                              : rec.severity === 'medium'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {rec.severity} severity
                        </span>
                      )}
                      {isExpired && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          Expired
                        </span>
                      )}
                      {isDueSoon && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          Due in {dLeft}d
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-semibold text-blue-700 dark:text-blue-400 mt-0.5">
                      {rec.employeeName} · {rec.category}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>Date: {formatDateDDMMYYYY(rec.date)}</span>
                      {rec.expiryOrReplacementDate && (
                        <span>
                          {rec.recordType === 'ppe' ? 'Replace by' : 'Renewal due'}:{' '}
                          {formatDateDDMMYYYY(rec.expiryOrReplacementDate)}
                        </span>
                      )}
                      {rec.trainerOrIssuer && (
                        <span>
                          {rec.recordType === 'training' ? 'Trainer' : 'Recorded by'}: {rec.trainerOrIssuer}
                        </span>
                      )}
                    </div>
                    {rec.correctiveAction && (
                      <div className="mt-1.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3 py-2">
                        <span className="font-bold">Corrective Action:</span> {rec.correctiveAction}
                      </div>
                    )}
                    {rec.notes && (
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{rec.notes}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {rec.acknowledgedByEmployee ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Acknowledged
                      </span>
                    ) : isOwnRecord ? (
                      <button
                        type="button"
                        onClick={() => void handleAcknowledge(rec)}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                      >
                        Acknowledge Receipt
                      </button>
                    ) : (
                      rec.recordType !== 'incident' && (
                        <span className="text-[11px] font-semibold text-slate-400">Pending Ack</span>
                      )
                    )}

                    {isAdmin && rec.recordType === 'incident' && (
                      <button
                        type="button"
                        onClick={() => void handleToggleResolve(rec)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                          rec.status === 'resolved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-blue-600 text-white'
                        }`}
                      >
                        {rec.status === 'resolved' ? 'Resolved' : 'Mark Resolved'}
                      </button>
                    )}

                    {role === 'SUPER_ADMIN' && (
                      <button
                        type="button"
                        onClick={() => void deleteSafetyRecord(rec.id)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Safety Record Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowForm(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#0062E6] to-[#1E8EFF] text-white flex items-center justify-between">
              <div className="font-display font-bold text-base">
                {formType === 'training'
                  ? 'Log Safety Training'
                  : formType === 'ppe'
                  ? 'Issue Safety Equipment (PPE)'
                  : 'Log Incident / Near-Miss'}
              </div>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 rounded-xl hover:bg-white/15">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold mb-1">
                  Employee {formType === 'incident' ? '(Optional)' : ''}
                </label>
                <select
                  required={formType !== 'incident'}
                  value={formEmpId}
                  onChange={(e) => setFormEmpId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="">{formType === 'incident' ? 'Agency-Wide / General' : 'Select employee'}</option>
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  {formType === 'training' ? 'Training Type' : formType === 'ppe' ? 'PPE Item' : 'Incident Category'}
                </label>
                {formType === 'training' ? (
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {TRAINING_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                ) : formType === 'ppe' ? (
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {PPE_ITEMS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="Near Miss">Near Miss</option>
                    <option value="Minor Injury">Minor Injury</option>
                    <option value="Equipment Fault">Equipment Fault</option>
                    <option value="Fire / Gas Hazard">Fire / Gas Hazard</option>
                    <option value="Other Incident">Other Incident</option>
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Title / Summary</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={formCategory}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                {formType !== 'incident' ? (
                  <div>
                    <label className="block text-xs font-bold mb-1">
                      {formType === 'ppe' ? 'Replacement Due' : 'Renewal / Expiry'}
                    </label>
                    <input
                      type="date"
                      value={formExpiryDate}
                      onChange={(e) => setFormExpiryDate(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold mb-1">Severity</label>
                    <select
                      value={formSeverity}
                      onChange={(e) => setFormSeverity(e.target.value as 'low' | 'medium' | 'high')}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                )}
              </div>

              {formType === 'ppe' && (
                <div>
                  <label className="block text-xs font-bold mb-1">Quantity Issued</label>
                  <input
                    type="number"
                    min={1}
                    value={formQuantity}
                    onChange={(e) => setFormQuantity(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1">
                  {formType === 'training' ? 'Trainer / Instructor' : 'Issued / Recorded By'}
                </label>
                <input
                  type="text"
                  value={formTrainerOrIssuer}
                  onChange={(e) => setFormTrainerOrIssuer(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              {formType === 'incident' && (
                <div>
                  <label className="block text-xs font-bold mb-1">Corrective Action</label>
                  <textarea
                    rows={2}
                    value={formCorrectiveAction}
                    onChange={(e) => setFormCorrectiveAction(e.target.value)}
                    placeholder="Steps taken to prevent recurrence..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1">Remarks / Notes</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600">
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold"
              >
                Save Record
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
