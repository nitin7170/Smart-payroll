import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  FileSpreadsheet,
  Fingerprint,
  Info,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AuditLog,
  BusinessSettings,
  Employee,
} from '../../types/models';
import { calculateAttendanceMetrics } from '../../utils/calculations';
import {
  downloadBiometricTemplate,
  parseBiometricFile,
  type BiometricImportRow,
} from '../../utils/exports';

interface BiometricImportPanelProps {
  employees: Employee[];
  attendance: AttendanceRecord[];
  auditLogs: AuditLog[];
  settings: BusinessSettings;
  markedBy: string;
  adminEmails: string[];
  onCommitImport: (records: AttendanceRecord[], fileName: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function formatLateDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatAuditTimestamp(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const day = String(dt.getDate()).padStart(2, '0');
  const mon = dt.toLocaleDateString('en-US', { month: 'short' });
  const yr = dt.getFullYear();
  const time = dt.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${day} ${mon} ${yr}, ${time}`;
}

export const BiometricImportPanel: React.FC<BiometricImportPanelProps> = ({
  employees,
  attendance,
  auditLogs,
  settings,
  markedBy,
  adminEmails,
  onCommitImport,
  onNotify,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [rawRows, setRawRows] = useState<BiometricImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [codeMapping, setCodeMapping] = useState<Record<string, string>>({});
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [validationFilter, setValidationFilter] = useState<'all' | 'valid' | 'issues'>('all');
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [showAllImports, setShowAllImports] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  // Dynamically recompute rows whenever the user maps an unmatched biometric Employee ID
  const evaluatedRows = useMemo(() => {
    const existingKeys = new Set(attendance.map((a) => `${a.employeeId}_${a.date}`));
    const seenInFile = new Set<string>();
    const now = Date.now();

    return rawRows.map((row) => {
      const mappedId = codeMapping[row.employeeCode];
      const matchedEmp = mappedId ? employeeById.get(mappedId) : row.matchedEmployee;

      if (!row.employeeCode || !row.date) {
        return {
          ...row,
          matchedEmployee: matchedEmp,
          error: 'Missing Employee ID or Date',
          category: 'invalid' as const,
          record: undefined,
        };
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
        return {
          ...row,
          matchedEmployee: matchedEmp,
          error: `Invalid date format "${row.date}" (expected YYYY-MM-DD)`,
          category: 'invalid' as const,
          record: undefined,
        };
      }

      if (!matchedEmp) {
        return {
          ...row,
          matchedEmployee: undefined,
          error: `Unmapped Employee ID "${row.employeeCode}"`,
          category: 'unmapped' as const,
          record: undefined,
        };
      }

      const key = `${matchedEmp.id}_${row.date}`;
      if (existingKeys.has(key)) {
        return {
          ...row,
          matchedEmployee: matchedEmp,
          error: 'Duplicate: attendance already exists in database',
          category: 'duplicate' as const,
          record: undefined,
        };
      }

      if (seenInFile.has(key)) {
        return {
          ...row,
          matchedEmployee: matchedEmp,
          error: 'Duplicate row inside uploaded file',
          category: 'duplicate' as const,
          record: undefined,
        };
      }
      seenInFile.add(key);

      // If no override was applied and original record is already valid, preserve it
      if (!mappedId && row.record && !row.error) {
        return {
          ...row,
          matchedEmployee: matchedEmp,
          error: undefined,
          category: 'valid' as const,
          record: row.record,
        };
      }

      const metrics = calculateAttendanceMetrics({
        checkInTime: row.checkIn,
        checkOutTime: row.checkOut,
        employee: matchedEmp,
        settings,
      });

      const rec: AttendanceRecord = {
        id: key,
        employeeId: matchedEmp.id,
        employeeName: matchedEmp.fullName,
        employeeUid: matchedEmp.employeeUid || '',
        date: row.date,
        status: metrics.computedStatus,
        method: 'biometric',
        shiftName:
          `Shift (${matchedEmp.shiftStartTime || settings.workStartTime}–${
            matchedEmp.shiftEndTime || settings.workEndTime
          })`.slice(0, 50),
        checkInTime: row.checkIn,
        checkOutTime: row.checkOut,
        workHours: metrics.workHours,
        isLate: metrics.isLate,
        lateMinutes: metrics.lateMinutes,
        isEarlyDeparture: metrics.isEarlyDeparture,
        earlyDepartureMinutes: metrics.earlyDepartureMinutes,
        overtimeHours: metrics.overtimeHours,
        missingCheckOut: metrics.missingCheckOut,
        checkInLat: 0,
        checkInLng: 0,
        checkOutLat: 0,
        checkOutLng: 0,
        distanceMeters: 0,
        locationSuspicious: false,
        suspiciousReason: '',
        qrTokenUsed: '',
        notes: 'Imported from biometric device log',
        markedBy,
        adminEmails,
        clientUpdatedAt: now,
      };

      return {
        ...row,
        matchedEmployee: matchedEmp,
        error: undefined,
        category: 'valid' as const,
        record: rec,
      };
    });
  }, [rawRows, codeMapping, employeeById, attendance, settings, markedBy, adminEmails]);

  const unmatchedCodes = useMemo(() => {
    const codes = new Set<string>();
    rawRows.forEach((r) => {
      if (r.employeeCode && !r.matchedEmployee) {
        codes.add(r.employeeCode);
      }
    });
    return Array.from(codes);
  }, [rawRows]);

  const stats = useMemo(() => {
    const valid = evaluatedRows.filter((r) => r.category === 'valid' && r.record);
    const duplicates = evaluatedRows.filter((r) => r.category === 'duplicate');
    const invalid = evaluatedRows.filter(
      (r) => r.category === 'invalid' || r.category === 'unmapped'
    );
    const lateCount = valid.filter((r) => r.record?.isLate).length;
    const totalOt = valid.reduce((sum, r) => sum + (r.record?.overtimeHours || 0), 0);
    return {
      total: evaluatedRows.length,
      valid,
      duplicates,
      invalid,
      lateCount,
      totalOt: Math.round(totalOt * 100) / 100,
    };
  }, [evaluatedRows]);

  const filteredValidationRows = useMemo(() => {
    if (validationFilter === 'valid') return evaluatedRows.filter((r) => r.category === 'valid');
    if (validationFilter === 'issues') return evaluatedRows.filter((r) => r.category !== 'valid');
    return evaluatedRows;
  }, [evaluatedRows, validationFilter]);

  const recentBiometricImports = useMemo(() => {
    const list = auditLogs
      .filter((log) => log.summary.toLowerCase().includes('biometric'))
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
    return showAllImports ? list.slice(0, 20) : list.slice(0, 4);
  }, [auditLogs, showAllImports]);

  const processSelectedFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      onNotify('Unsupported file format. Please upload a .CSV or .XLSX file.', 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      onNotify('File exceeds the 10 MB size limit.', 'error');
      return;
    }
    setIsParsing(true);
    try {
      const parsed = await parseBiometricFile({
        file,
        employees,
        existingAttendance: attendance,
        settings,
        markedBy,
        adminEmails,
      });
      if (parsed.length === 0) {
        onNotify('No punch rows found in the uploaded file.', 'error');
        return;
      }
      setImportFileName(file.name);
      setRawRows(parsed);
      setCodeMapping({});
      setValidationFilter('all');
      setStep(2);
      onNotify(`Parsed ${parsed.length} row(s) from ${file.name}.`, 'success');
    } catch {
      onNotify('Unable to read the uploaded file. Check the format against Sample Excel.', 'error');
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  };

  const handleReset = () => {
    setRawRows([]);
    setImportFileName('');
    setCodeMapping({});
    setStep(1);
  };

  const handleConfirmImport = async () => {
    const validRecords = stats.valid.map((r) => r.record!).filter(Boolean);
    if (validRecords.length === 0) {
      onNotify('No valid non-duplicate rows available to import.', 'error');
      return;
    }
    setIsImporting(true);
    try {
      await onCommitImport(validRecords, importFileName);
      handleReset();
    } finally {
      setIsImporting(false);
    }
  };

  const STEPS = [
    { num: 1 as const, label: 'Upload File' },
    { num: 2 as const, label: 'Preview & Map' },
    { num: 3 as const, label: 'Validate' },
    { num: 4 as const, label: 'Import' },
  ];

  const extractImportMeta = (summary: string) => {
    const fileMatch = summary.match(/\(([^)]+)\)/);
    const countMatch = summary.match(/(\d+)\s+attendance\s+records?/i);
    return {
      fileName: fileMatch ? fileMatch[1] : summary,
      recordsLabel: countMatch ? `${countMatch[1]} Records` : 'Imported',
    };
  };

  return (
    <div className="space-y-4">
      {/* Main 4-Step Biometric Import Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.05)] space-y-5">
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F2FF] dark:bg-blue-950/70 text-[#1A85FF] dark:text-blue-400 flex items-center justify-center shrink-0">
            <Fingerprint className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-extrabold text-[15px] sm:text-base text-[#0F1F3D] dark:text-white leading-snug">
              Biometric Device CSV &amp; Excel Import
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Upload punch logs exported from ZKTeco / eSSL / biometric devices. Maps Employee IDs, calculates late arrivals &amp; overtime, and flags duplicate or invalid entries.
            </p>
          </div>
        </div>

        {/* 4-Step Workflow Stepper */}
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {STEPS.map((s) => {
            const isActive = step === s.num;
            const isDone = step > s.num;
            const canClick = s.num === 1 || rawRows.length > 0;
            return (
              <button
                key={s.num}
                type="button"
                disabled={!canClick}
                onClick={() => canClick && setStep(s.num)}
                className={`flex flex-col items-center gap-1.5 py-2 px-1 rounded-2xl transition-all ${
                  isActive
                    ? 'bg-[#EEF6FF] dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800'
                    : 'border border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50'
                } disabled:opacity-60`}
              >
                <span
                  className={`w-7 h-7 rounded-full text-xs font-extrabold flex items-center justify-center ${
                    isDone
                      ? 'bg-[#16A34A] text-white'
                      : isActive
                      ? 'bg-[#1A85FF] text-white shadow-[0_3px_8px_rgba(26,133,255,0.35)]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : s.num}
                </span>
                <span
                  className={`text-[10px] sm:text-[11px] font-bold text-center leading-tight ${
                    isActive
                      ? 'text-[#1A85FF] dark:text-blue-400'
                      : isDone
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {s.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* STEP 1: UPLOAD FILE */}
        {step === 1 && (
          <div className="space-y-3.5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-all ${
                isDragging
                  ? 'border-[#1A85FF] bg-[#EEF6FF] dark:bg-blue-950/40'
                  : 'border-blue-200 dark:border-blue-800/70 bg-[#F7FAFF] dark:bg-slate-800/40 hover:border-[#1A85FF]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl bg-[#E6F2FF] dark:bg-blue-950/70 text-[#1A85FF] flex items-center justify-center mx-auto mb-3">
                <CloudUpload className="w-6 h-6" />
              </div>
              <div className="text-sm font-extrabold text-[#0F1F3D] dark:text-white">
                {isParsing ? 'Parsing attendance file...' : 'Drag & drop your file here or tap to select'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Supported formats: .CSV, .XLSX (Max 10 MB)
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={downloadBiometricTemplate}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F1F3D] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>Download Sample Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setGuidelinesOpen(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F1F3D] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                <Info className="w-4 h-4 text-[#1A85FF] shrink-0" />
                <span>View Import Guidelines</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: PREVIEW & MAP EMPLOYEE IDs */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[#EEF6FF] dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/60 text-xs">
              <div>
                <span className="font-extrabold text-[#0F1F3D] dark:text-white">
                  {importFileName}
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  {' '}
                  · {evaluatedRows.length} rows detected
                </span>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="text-[#1A85FF] font-bold hover:underline"
              >
                Choose Another File
              </button>
            </div>

            {/* Interactive Unmatched Employee ID Mapping */}
            {unmatchedCodes.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Map Unmatched Biometric IDs ({unmatchedCodes.length})</span>
                </div>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  These device codes were not found automatically. Map each code to an employee below to include their punch logs.
                </p>
                <div className="space-y-2">
                  {unmatchedCodes.map((code) => (
                    <div
                      key={code}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-amber-200/80 dark:border-amber-800/50"
                    >
                      <span className="font-mono text-xs font-bold text-[#0F1F3D] dark:text-white sm:w-32 shrink-0">
                        Device ID: {code}
                      </span>
                      <select
                        value={codeMapping[code] || ''}
                        onChange={(e) =>
                          setCodeMapping((prev) => ({
                            ...prev,
                            [code]: e.target.value,
                          }))
                        }
                        className="flex-1 px-3 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-[#0F1F3D] dark:text-white"
                      >
                        <option value="">-- Skip / Do not map --</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.employeeCode} — {emp.fullName} ({emp.department})
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Table */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-2xl max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Row</th>
                    <th className="py-2.5 px-3">File Code</th>
                    <th className="py-2.5 px-3">Mapped Employee</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">In / Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {evaluatedRows.slice(0, 50).map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="py-2 px-3 font-mono text-slate-500">{row.rowNumber}</td>
                      <td className="py-2 px-3 font-mono font-bold text-[#0F1F3D] dark:text-white">
                        {row.employeeCode || '—'}
                      </td>
                      <td className="py-2 px-3">
                        {row.matchedEmployee ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {row.matchedEmployee.fullName}
                          </span>
                        ) : (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            Unmapped
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums">{row.date || '—'}</td>
                      <td className="py-2 px-3 font-mono tabular-nums">
                        {row.checkIn || '—'} / {row.checkOut || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-[0_4px_12px_rgba(0,98,230,0.28)]"
              >
                <span>Validate Records</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: VALIDATE RECORDS & IDENTIFY DUPLICATES */}
        {step === 3 && (
          <div className="space-y-4">
            {/* Validation KPI Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-2xl bg-[#E7F8EC] dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 text-center">
                <div className="font-display font-extrabold text-xl text-emerald-800 dark:text-emerald-300 tabular-nums">
                  {stats.valid.length}
                </div>
                <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  Valid &amp; Ready
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#FFF6DF] dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 text-center">
                <div className="font-display font-extrabold text-xl text-amber-800 dark:text-amber-300 tabular-nums">
                  {stats.duplicates.length}
                </div>
                <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                  Duplicates
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#FFF0F2] dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/60 text-center">
                <div className="font-display font-extrabold text-xl text-rose-700 dark:text-rose-300 tabular-nums">
                  {stats.invalid.length}
                </div>
                <div className="text-[11px] font-bold text-rose-700 dark:text-rose-400">
                  Invalid / Unmapped
                </div>
              </div>
            </div>

            {/* Filter Chips */}
            <div className="flex items-center gap-2 text-xs">
              {(
                [
                  { key: 'all', label: `All (${stats.total})` },
                  { key: 'valid', label: `Ready (${stats.valid.length})` },
                  {
                    key: 'issues',
                    label: `Issues (${stats.duplicates.length + stats.invalid.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setValidationFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-full font-bold transition-colors ${
                    validationFilter === tab.key
                      ? 'bg-[#1A85FF] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Validation Results Table */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-2xl max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Row</th>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">Date / Time</th>
                    <th className="py-2.5 px-3">Validation Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredValidationRows.map((row) => (
                    <tr
                      key={row.rowNumber}
                      className={
                        row.category === 'duplicate'
                          ? 'bg-amber-50/40 dark:bg-amber-950/15'
                          : row.category !== 'valid'
                          ? 'bg-rose-50/40 dark:bg-rose-950/15'
                          : ''
                      }
                    >
                      <td className="py-2.5 px-3 font-mono text-slate-500">{row.rowNumber}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#0F1F3D] dark:text-white">
                          {row.matchedEmployee?.fullName || 'Unmatched'}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {row.employeeCode || 'No ID'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                        <div>{row.date || '—'}</div>
                        <div className="text-slate-500">
                          {row.checkIn || '—'} – {row.checkOut || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {row.error ? (
                          <span
                            className={`font-bold ${
                              row.category === 'duplicate'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {row.error}
                          </span>
                        ) : (
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">
                            Ready ({row.record?.workHours}h
                            {row.record?.isLate
                              ? ` · Late +${formatLateDuration(row.record.lateMinutes)}`
                              : ''}
                            {row.record && row.record.overtimeHours > 0
                              ? ` · +${row.record.overtimeHours}h OT`
                              : ''}
                            )
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Map
              </button>
              <button
                type="button"
                disabled={stats.valid.length === 0}
                onClick={() => setStep(4)}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-[0_4px_12px_rgba(0,98,230,0.28)] disabled:opacity-45"
              >
                <span>Review &amp; Import ({stats.valid.length})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: CONFIRM & IMPORT */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#F1FCF5] dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60 space-y-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-[#16A34A]" />
                <span>Ready to Commit Biometric Attendance</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800">
                  <div className="text-slate-500">Valid Records</div>
                  <div className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white">
                    {stats.valid.length}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800">
                  <div className="text-slate-500">Late Arrivals</div>
                  <div className="font-display font-extrabold text-base text-amber-700 dark:text-amber-400">
                    {stats.lateCount}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800">
                  <div className="text-slate-500">Overtime Hours</div>
                  <div className="font-display font-extrabold text-base text-[#1A85FF]">
                    {stats.totalOt}h
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800">
                  <div className="text-slate-500">Skipped Rows</div>
                  <div className="font-display font-extrabold text-base text-slate-600 dark:text-slate-300">
                    {stats.duplicates.length + stats.invalid.length}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                Source file: <strong>{importFileName}</strong>. All records save locally to IndexedDB first, sync automatically to Cloud Firestore, and create a permanent audit log entry.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={isImporting || stats.valid.length === 0}
                onClick={() => void handleConfirmImport()}
                className="min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-[#22B55A] to-[#139642] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-[0_6px_14px_rgba(20,150,66,0.28)] hover:opacity-95 disabled:opacity-45"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isImporting
                    ? 'Importing...'
                    : `Confirm & Import ${stats.valid.length} Record(s)`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recent Imports History Card (sourced live from auditLogs) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="font-display font-extrabold text-[15px] text-[#0F1F3D] dark:text-white">
            Recent Imports
          </h3>
          {recentBiometricImports.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAllImports((v) => !v)}
              className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1A85FF] hover:underline"
            >
              <span>{showAllImports ? 'Show Less' : 'View All'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {recentBiometricImports.length === 0 ? (
            <div className="py-8 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
              No biometric CSV/Excel imports completed yet. Completed imports will appear here automatically.
            </div>
          ) : (
            recentBiometricImports.map((log) => {
              const meta = extractImportMeta(log.summary);
              return (
                <div
                  key={log.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-blue-50/30 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#E7F8EC] dark:bg-emerald-950/70 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-[13px] font-bold text-[#0F1F3D] dark:text-white truncate">
                        {meta.fileName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {formatAuditTimestamp(log.timestampIso)} · {meta.recordsLabel}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#DDFCE6] dark:bg-emerald-950/80 text-[#117A37] dark:text-emerald-300 text-[11px] font-bold">
                    <Check className="w-3 h-3" />
                    Success
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Import Guidelines Modal */}
      {guidelinesOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGuidelinesOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-[#1A85FF]" />
                <h4 className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white">
                  Biometric Import Guidelines
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setGuidelinesOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
              <li>
                <strong>Supported Files:</strong> <code>.CSV</code>, <code>.XLSX</code>, and{' '}
                <code>.XLS</code> exports up to 10 MB (ZKTeco, eSSL, Hikvision, Realtime).
              </li>
              <li>
                <strong>Required Columns:</strong> <code>EmployeeCode</code> (or{' '}
                <code>Employee ID</code>), <code>Date</code> (<code>YYYY-MM-DD</code>),{' '}
                <code>CheckIn</code> (<code>HH:MM</code>), and <code>CheckOut</code> (
                <code>HH:MM</code>).
              </li>
              <li>
                <strong>Employee ID Mapping:</strong> Any device ID that doesn&apos;t match an existing employee code can be mapped interactively in Step 2.
              </li>
              <li>
                <strong>Duplicate &amp; Error Guard:</strong> Existing attendance records in IndexedDB/Firestore and duplicate rows within the file are automatically skipped so historical data is never overwritten accidentally.
              </li>
              <li>
                <strong>Automatic Calculations:</strong> Grace period, late arrival minutes, early exit, work hours, and overtime are computed from each employee&apos;s saved shift &amp; Business Configuration rules.
              </li>
            </ul>
            <button
              type="button"
              onClick={() => setGuidelinesOpen(false)}
              className="w-full min-h-[44px] rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] text-white text-xs font-bold"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
