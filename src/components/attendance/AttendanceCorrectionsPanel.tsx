import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  List,
  MessageSquare,
  Paperclip,
  PlusCircle,
  Send,
  User,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AttendanceCorrection,
  AttendanceRecord,
  AttendanceStatus,
  BusinessSettings,
  Employee,
} from '../../types/models';
import { formatDateDDMMYYYY } from '../../utils/calculations';

interface AttendanceCorrectionsPanelProps {
  canManage: boolean;
  activeEmployees: Employee[];
  allEmployees: Employee[];
  selectedEmpId: string;
  onSelectEmpId: (id: string) => void;
  activeEmployee?: Employee;
  corrections: AttendanceCorrection[];
  missingCheckoutRecords: AttendanceRecord[];
  settings: BusinessSettings;
  todayISO: string;
  statusOptions: { value: AttendanceStatus; label: string }[];
  onSubmitCorrection: (payload: {
    date: string;
    checkIn: string;
    checkOut: string;
    status: AttendanceStatus;
    reason: string;
  }) => Promise<void>;
  onReviewCorrection: (
    corr: AttendanceCorrection,
    decision: 'approved' | 'rejected'
  ) => Promise<void>;
  onCloseMissingCheckout: (emp: Employee, record: AttendanceRecord) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type CorrectionFilterTab = 'new' | 'mine' | 'pending' | 'approved' | 'rejected';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_ATTACHMENT_EXTS = ['.pdf', '.jpg', '.jpeg', '.png'];

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const mon = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

function formatWeekdayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  const wd = dt.toLocaleDateString('en-US', { weekday: 'short' });
  const mon = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${wd}, ${String(d).padStart(2, '0')} ${mon} ${y}`;
}

function formatTime12Hr(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return '—';
  const [rawH, rawM] = hhmm.split(':').map(Number);
  if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
  const period = rawH >= 12 ? 'PM' : 'AM';
  const h12 = rawH % 12 === 0 ? 12 : rawH % 12;
  return `${String(h12).padStart(2, '0')}:${String(rawM).padStart(2, '0')} ${period}`;
}

export const AttendanceCorrectionsPanel: React.FC<AttendanceCorrectionsPanelProps> = ({
  canManage,
  activeEmployees,
  allEmployees,
  selectedEmpId,
  onSelectEmpId,
  activeEmployee,
  corrections,
  missingCheckoutRecords,
  settings,
  todayISO,
  statusOptions,
  onSubmitCorrection,
  onReviewCorrection,
  onCloseMissingCheckout,
  onNotify,
}) => {
  const [activeTile, setActiveTile] = useState<CorrectionFilterTab>('new');
  const [corrDate, setCorrDate] = useState(todayISO);
  const [corrStatus, setCorrStatus] = useState<AttendanceStatus>('present');
  const [corrIn, setCorrIn] = useState(
    activeEmployee?.shiftStartTime || settings.workStartTime || '09:30'
  );
  const [corrOut, setCorrOut] = useState(
    activeEmployee?.shiftEndTime || settings.workEndTime || '18:30'
  );
  const [corrReason, setCorrReason] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showAllRequests, setShowAllRequests] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestsCardRef = useRef<HTMLDivElement | null>(null);

  const empById = useMemo(() => new Map(allEmployees.map((e) => [e.id, e])), [allEmployees]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    corrections.forEach((c) => {
      if (c.status === 'pending') pending += 1;
      else if (c.status === 'approved') approved += 1;
      else if (c.status === 'rejected') rejected += 1;
    });
    return { pending, approved, rejected };
  }, [corrections]);

  const filteredCorrections = useMemo(() => {
    let list = [...corrections].sort((a, b) => b.clientUpdatedAt - a.clientUpdatedAt);
    if (activeTile === 'mine' && activeEmployee) {
      list = list.filter((c) => c.employeeId === activeEmployee.id);
    } else if (activeTile === 'pending') {
      list = list.filter((c) => c.status === 'pending');
    } else if (activeTile === 'approved') {
      list = list.filter((c) => c.status === 'approved');
    } else if (activeTile === 'rejected') {
      list = list.filter((c) => c.status === 'rejected');
    }
    return showAllRequests ? list : list.slice(0, 6);
  }, [corrections, activeTile, activeEmployee, showAllRequests]);

  const handleTileClick = (tile: CorrectionFilterTab) => {
    setActiveTile(tile);
    if (tile !== 'new' && requestsCardRef.current) {
      requestsCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const validExt = ALLOWED_ATTACHMENT_EXTS.some((ext) => lower.endsWith(ext));
    if (!validExt) {
      onNotify('Only PDF, JPG, and PNG attachments are supported.', 'error');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      onNotify('Attachment exceeds the 5 MB size limit.', 'error');
      e.target.value = '';
      return;
    }
    setAttachmentName(file.name);
    onNotify(`Attached supporting document: ${file.name}`, 'info');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = corrReason.trim();
    if (!trimmed) {
      onNotify('Please provide a reason for the attendance correction.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const fullReason = attachmentName
        ? `${trimmed} [Attachment: ${attachmentName}]`.slice(0, 400)
        : trimmed.slice(0, 400);
      await onSubmitCorrection({
        date: corrDate,
        checkIn: corrIn,
        checkOut: corrOut,
        status: corrStatus,
        reason: fullReason,
      });
      setCorrReason('');
      setAttachmentName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setSubmitting(false);
    }
  };

  const statusPillStyle = (status: AttendanceCorrection['status']) => {
    if (status === 'approved') {
      return 'bg-[#DDFCE6] text-[#117A37] dark:bg-emerald-950/70 dark:text-emerald-300';
    }
    if (status === 'rejected') {
      return 'bg-[#FFE4EA] text-[#C81E3D] dark:bg-rose-950/70 dark:text-rose-300';
    }
    return 'bg-[#FFF3CC] text-[#B45309] dark:bg-amber-950/70 dark:text-amber-300';
  };

  const statusSelectTone = (status: AttendanceStatus) => {
    if (status === 'present') {
      return 'bg-[#EEFBF3] dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200';
    }
    if (status === 'absent') {
      return 'bg-[#FFF1F2] dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200';
    }
    if (status === 'half_day') {
      return 'bg-[#FFF7ED] dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200';
    }
    if (status === 'medical_leave') {
      return 'bg-[#ECFEFC] dark:bg-teal-950/40 border-teal-200 dark:border-teal-800/60 text-teal-900 dark:text-teal-200';
    }
    return 'bg-[#F5F2FF] dark:bg-purple-950/40 border-purple-200 dark:border-purple-800/60 text-purple-900 dark:text-purple-200';
  };

  return (
    <div className="space-y-4">
      {/* Screen Header matching reference */}
      <div className="flex items-center gap-3 px-0.5">
        <div className="w-11 h-11 rounded-2xl bg-[#E6F2FF] dark:bg-blue-950/70 text-[#1A85FF] dark:text-blue-400 flex items-center justify-center shrink-0">
          <ClipboardList className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="font-display font-extrabold text-base sm:text-lg text-[#0F1F3D] dark:text-white leading-tight">
            Attendance Corrections
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Request and track attendance changes
          </p>
        </div>
      </div>

      {/* 5-Tile Action & Status Filter Strip */}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
        {/* New Request */}
        <button
          type="button"
          onClick={() => handleTileClick('new')}
          className={`relative rounded-2xl py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center transition-all active:scale-[0.97] ${
            activeTile === 'new'
              ? 'bg-gradient-to-b from-[#1A85FF] to-[#0062E6] text-white shadow-[0_6px_14px_rgba(0,98,230,0.28)]'
              : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[#0F1F3D] dark:text-slate-200 hover:bg-blue-50/40'
          }`}
        >
          <PlusCircle
            className={`w-5 h-5 ${activeTile === 'new' ? 'text-white' : 'text-[#1A85FF]'}`}
          />
          <span className="text-[10px] sm:text-[11px] font-bold leading-tight">New Request</span>
        </button>

        {/* My Requests */}
        <button
          type="button"
          onClick={() => handleTileClick('mine')}
          className={`relative rounded-2xl py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center transition-all active:scale-[0.97] ${
            activeTile === 'mine'
              ? 'bg-gradient-to-b from-[#1A85FF] to-[#0062E6] text-white shadow-[0_6px_14px_rgba(0,98,230,0.28)]'
              : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[#0F1F3D] dark:text-slate-200 hover:bg-blue-50/40'
          }`}
        >
          <List
            className={`w-5 h-5 ${
              activeTile === 'mine' ? 'text-white' : 'text-slate-700 dark:text-slate-300'
            }`}
          />
          <span className="text-[10px] sm:text-[11px] font-bold leading-tight">My Requests</span>
        </button>

        {/* Pending */}
        <button
          type="button"
          onClick={() => handleTileClick('pending')}
          className={`relative rounded-2xl py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center transition-all active:scale-[0.97] ${
            activeTile === 'pending'
              ? 'bg-[#FFF5D6] dark:bg-amber-950/60 border-2 border-[#F59E0B] text-[#92400E] dark:text-amber-200'
              : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[#0F1F3D] dark:text-slate-200 hover:bg-amber-50/40'
          }`}
        >
          <span className="absolute -top-1.5 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#F59E0B] text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs tabular-nums">
            {counts.pending}
          </span>
          <Clock className="w-5 h-5 text-[#F59E0B]" />
          <span className="text-[10px] sm:text-[11px] font-bold leading-tight">Pending</span>
        </button>

        {/* Approved */}
        <button
          type="button"
          onClick={() => handleTileClick('approved')}
          className={`relative rounded-2xl py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center transition-all active:scale-[0.97] ${
            activeTile === 'approved'
              ? 'bg-[#E7F8EC] dark:bg-emerald-950/60 border-2 border-[#16A34A] text-[#117A37] dark:text-emerald-200'
              : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[#0F1F3D] dark:text-slate-200 hover:bg-emerald-50/40'
          }`}
        >
          <span className="absolute -top-1.5 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#16A34A] text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs tabular-nums">
            {counts.approved}
          </span>
          <CheckCircle2 className="w-5 h-5 text-[#16A34A]" />
          <span className="text-[10px] sm:text-[11px] font-bold leading-tight">Approved</span>
        </button>

        {/* Rejected */}
        <button
          type="button"
          onClick={() => handleTileClick('rejected')}
          className={`relative rounded-2xl py-2.5 px-1 flex flex-col items-center justify-center gap-1 text-center transition-all active:scale-[0.97] ${
            activeTile === 'rejected'
              ? 'bg-[#FFF0F2] dark:bg-rose-950/60 border-2 border-[#E11D48] text-[#BE123C] dark:text-rose-200'
              : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[#0F1F3D] dark:text-slate-200 hover:bg-rose-50/40'
          }`}
        >
          <span className="absolute -top-1.5 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#E11D48] text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs tabular-nums">
            {counts.rejected}
          </span>
          <XCircle className="w-5 h-5 text-[#E11D48]" />
          <span className="text-[10px] sm:text-[11px] font-bold leading-tight">Rejected</span>
        </button>
      </div>

      {/* Main Content Grid: Form + Recent Requests Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Submit Attendance Correction Request Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-4"
        >
          <h3 className="font-display font-extrabold text-[15px] sm:text-base text-[#0F1F3D] dark:text-white">
            Submit Attendance Correction Request
          </h3>

          {/* Employee Selector with Avatar */}
          {canManage && (
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                <User className="w-3.5 h-3.5 text-[#1A85FF]" />
                <span>Employee</span>
              </label>
              <div className="relative flex items-center">
                <div className="pointer-events-none absolute left-2.5 flex items-center">
                  {activeEmployee?.photoUrl ? (
                    <img
                      src={activeEmployee.photoUrl}
                      alt={activeEmployee.fullName}
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1A85FF] to-[#0062E6] text-white text-[10px] font-extrabold flex items-center justify-center">
                      {activeEmployee ? getInitials(activeEmployee.fullName) : 'ST'}
                    </div>
                  )}
                </div>
                <select
                  value={selectedEmpId}
                  onChange={(e) => onSelectEmpId(e.target.value)}
                  className="w-full appearance-none pl-11 pr-9 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#0F1F3D] dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50/70 dark:bg-slate-800 focus:outline-none focus:border-blue-400 truncate"
                >
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.fullName} ({emp.designation || emp.department})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3" />
              </div>
            </div>
          )}

          {/* 2x2 Date / Status / Check-In / Check-Out Grid */}
          <div className="grid grid-cols-2 gap-3">
            {/* Attendance Date */}
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#1A85FF]" />
                <span>Attendance Date</span>
              </label>
              <div className="relative">
                <div className="w-full min-h-[42px] px-3 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-xs font-bold text-[#0F1F3D] dark:text-white flex items-center justify-between gap-1 pointer-events-none">
                  <span className="truncate">{formatWeekdayDate(corrDate)}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
                <input
                  type="date"
                  required
                  value={corrDate}
                  onChange={(e) => setCorrDate(e.target.value)}
                  aria-label="Attendance Date"
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </div>
            </div>

            {/* Requested Status */}
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>Requested Status</span>
              </label>
              <div className="relative flex items-center">
                <select
                  value={corrStatus}
                  onChange={(e) => setCorrStatus(e.target.value as AttendanceStatus)}
                  className={`w-full appearance-none pl-3 pr-8 py-2 min-h-[42px] text-xs font-bold border rounded-2xl focus:outline-none ${statusSelectTone(
                    corrStatus
                  )}`}
                >
                  {statusOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
              </div>
            </div>

            {/* Check-In Time */}
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                <Clock className="w-3.5 h-3.5 text-[#1A85FF]" />
                <span>Check-In Time</span>
              </label>
              <div className="relative">
                <div className="w-full min-h-[42px] px-3 py-2 rounded-2xl border border-[#DCE6F5] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0F1F3D] dark:text-white flex items-center justify-between gap-1 pointer-events-none tabular-nums">
                  <span>{formatTime12Hr(corrIn)}</span>
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
                <input
                  type="time"
                  aria-label="Check-In Time"
                  value={corrIn}
                  onChange={(e) => setCorrIn(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </div>
            </div>

            {/* Check-Out Time */}
            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                <Clock className="w-3.5 h-3.5 text-[#1A85FF]" />
                <span>Check-Out Time</span>
              </label>
              <div className="relative">
                <div className="w-full min-h-[42px] px-3 py-2 rounded-2xl border border-[#DCE6F5] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0F1F3D] dark:text-white flex items-center justify-between gap-1 pointer-events-none tabular-nums">
                  <span>{formatTime12Hr(corrOut)}</span>
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
                <input
                  type="time"
                  aria-label="Check-Out Time"
                  value={corrOut}
                  onChange={(e) => setCorrOut(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </div>
            </div>
          </div>

          {/* Reason for Correction */}
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#1A85FF]" />
              <span>
                Reason for Correction <span className="text-rose-500">*</span>
              </span>
            </label>
            <textarea
              rows={3}
              required
              maxLength={250}
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              placeholder="Explain missed punch, client visit, biometric error, or other reason..."
              className="w-full px-3.5 py-2.5 text-xs sm:text-sm text-[#0F1F3D] dark:text-white border border-slate-200 dark:border-slate-700 rounded-2xl bg-slate-50/70 dark:bg-slate-800 focus:outline-none focus:border-blue-400 resize-none"
            />
            <div className="text-right text-[10px] font-mono text-slate-400 mt-1 tabular-nums">
              {corrReason.length} / 250
            </div>
          </div>

          {/* Supporting Attachment (Optional) */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <Paperclip className="w-3.5 h-3.5 text-[#1A85FF]" />
              <span>Supporting Attachment (Optional)</span>
            </label>
            <div className="flex items-center gap-2.5 p-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0F1F3D] dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 shadow-2xs"
              >
                Choose File
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex-1">
                {attachmentName || 'No file selected'}
              </span>
              {attachmentName && (
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentName('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label="Remove attachment"
                  className="p-1 text-slate-400 hover:text-rose-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-slate-500">
              (PDF, JPG, PNG – Max 5 MB)
            </p>
          </div>

          {/* Submit CTA */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] px-5 py-3 rounded-full bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_16px_rgba(0,98,230,0.3)] hover:opacity-95 active:scale-[0.98] disabled:opacity-50 transition-all"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>{submitting ? 'Submitting...' : 'Submit Correction Request'}</span>
          </button>
        </form>

        {/* Right Column: Recent Correction Requests + Missing Check-Outs */}
        <div ref={requestsCardRef} className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-display font-extrabold text-[15px] text-[#0F1F3D] dark:text-white truncate">
                  Recent Correction Requests
                </h3>
                {activeTile !== 'new' && (
                  <span className="px-2 py-0.5 rounded-full bg-[#EEF6FF] dark:bg-blue-950/60 text-[#1A85FF] text-[10px] font-bold capitalize shrink-0">
                    {activeTile === 'mine' ? 'Selected Staff' : activeTile}
                  </span>
                )}
              </div>
              {corrections.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllRequests((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline shrink-0"
                >
                  <span>{showAllRequests ? 'Show Less' : 'View All'}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
              {filteredCorrections.length === 0 ? (
                <div className="py-10 px-5 text-center space-y-1.5">
                  <div className="text-xs font-bold text-[#0F1F3D] dark:text-white">
                    No correction requests found
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeTile === 'new'
                      ? 'Submitted correction requests will appear here for review and tracking.'
                      : `There are currently no requests under "${activeTile}".`}
                  </p>
                </div>
              ) : (
                filteredCorrections.map((c) => {
                  const emp = empById.get(c.employeeId);
                  const isOpen = expandedId === c.id || (c.status === 'pending' && canManage);
                  return (
                    <div
                      key={c.id}
                      className="px-4 py-3.5 hover:bg-blue-50/25 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedId((prev) => (prev === c.id ? null : c.id))}
                        className="w-full text-left flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#EEF6FF] dark:bg-blue-950/60 text-[#1A85FF] flex items-center justify-center shrink-0 mt-0.5">
                            <Calendar className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-[13px] font-extrabold text-[#0F1F3D] dark:text-white truncate">
                              {formatReadableDate(c.date)}
                            </div>
                            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                              {emp?.employeeCode ? `${emp.employeeCode} — ` : ''}
                              {c.employeeName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">
                              {c.requestedStatus.replace('_', ' ')} ·{' '}
                              {formatTime12Hr(c.requestedCheckIn)} –{' '}
                              {formatTime12Hr(c.requestedCheckOut)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${statusPillStyle(
                              c.status
                            )}`}
                          >
                            {c.status}
                          </span>
                          <ChevronRight
                            className={`w-4 h-4 text-slate-400 transition-transform ${
                              isOpen ? 'rotate-90' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {isOpen && (
                        <div className="mt-2.5 ml-[52px] space-y-2.5 text-xs">
                          <p className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 leading-relaxed">
                            {c.reason}
                          </p>
                          {c.reviewedBy && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Reviewed by <strong>{c.reviewedBy}</strong>
                              {c.reviewNote ? ` · ${c.reviewNote}` : ''}
                            </div>
                          )}
                          {c.status === 'pending' && canManage && (
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => void onReviewCorrection(c, 'approved')}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs hover:opacity-95"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve &amp; Apply
                              </button>
                              <button
                                type="button"
                                onClick={() => void onReviewCorrection(c, 'rejected')}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold hover:bg-rose-100"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Missing Check-Out Alerts (preserved from existing app) */}
          {missingCheckoutRecords.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-900/60 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
              <div className="px-4 sm:px-5 py-3.5 bg-[#FFF9EB] dark:bg-amber-950/35 border-b border-amber-200/70 dark:border-amber-900/50 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <h3 className="font-display font-extrabold text-sm text-amber-900 dark:text-amber-200">
                  Missing Check-Out Alerts ({missingCheckoutRecords.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {missingCheckoutRecords.map((m) => (
                  <div
                    key={m.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F1F3D] dark:text-white truncate">
                        {m.employeeName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateDDMMYYYY(m.date)} · In {formatTime12Hr(m.checkInTime)}
                      </div>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          const emp = empById.get(m.employeeId);
                          if (emp) {
                            void onCloseMissingCheckout(emp, m);
                          }
                        }}
                        className="shrink-0 px-3 py-1.5 rounded-xl bg-[#E7F8EC] dark:bg-emerald-950/70 text-[#117A37] dark:text-emerald-300 font-bold hover:opacity-90"
                      >
                        Close at {settings.workEndTime}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
