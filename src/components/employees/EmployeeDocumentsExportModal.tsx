import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BookOpen,
  Download,
  FileBadge2,
  FileText,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  BusinessSettings,
  Employee,
  PayrollRecord,
  SalaryAdvance,
  SalaryPayment,
} from '../../types/models';
import { formatINR, getTodayISO } from '../../utils/calculations';
import {
  computeAnnualPassbookData,
  generateEmployeeAnnualPassbookPDF,
  generateEmployeeCertificatePDF,
  type AnnualPassbookPeriodType,
} from '../../utils/exports';

type ExportModalTab = 'passbook' | 'salary_cert' | 'experience';

interface EmployeeDocumentsExportModalProps {
  employee: Employee;
  settings: BusinessSettings;
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
  attendance: AttendanceRecord[];
  initialTab?: ExportModalTab;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const PURPOSE_PRESETS = [
  'Bank Loan Application',
  'Address & Identity Proof',
  'Credit Card / Finance',
  'Visa / Travel Verification',
  'School / College Admission',
];

export const EmployeeDocumentsExportModal: React.FC<EmployeeDocumentsExportModalProps> = ({
  employee,
  settings,
  payrolls,
  salaryPayments,
  advances,
  attendance,
  initialTab = 'passbook',
  onClose,
  onNotify,
}) => {
  const todayISO = getTodayISO();
  const currentYear = Number(todayISO.slice(0, 4)) || new Date().getFullYear();
  const currentMonth = Number(todayISO.slice(5, 7)) || new Date().getMonth() + 1;
  const defaultFYStart = currentMonth >= 4 ? currentYear : currentYear - 1;

  const [tab, setTab] = useState<ExportModalTab>(initialTab);
  const [periodType, setPeriodType] = useState<AnnualPassbookPeriodType>('financial_year');
  const [yearStart, setYearStart] = useState<number>(defaultFYStart);

  // Salary Certificate state
  const [purpose, setPurpose] = useState('Bank Loan Application');
  const [includeSalaryTable, setIncludeSalaryTable] = useState(true);
  const [issueDate, setIssueDate] = useState(todayISO);

  // Experience Letter state
  const [empStatus, setEmpStatus] = useState<'currently_employed' | 'relieved'>(
    employee.status === 'active' ? 'currently_employed' : 'relieved'
  );
  const [relievingDate, setRelievingDate] = useState('');
  const [remarks, setRemarks] = useState('');

  // Collect selectable years from joining date, payrolls, payments, and current year
  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1, defaultFYStart]);
    if (employee.joiningDate && /^\d{4}/.test(employee.joiningDate)) {
      const jy = Number(employee.joiningDate.slice(0, 4));
      for (let y = jy; y <= currentYear + 1; y++) {
        years.add(y);
      }
    }
    payrolls.forEach((p) => {
      if (p.employeeId !== employee.id) return;
      const y = Number((p.payrollStartDate || p.month || '').slice(0, 4));
      if (y > 2000) years.add(y);
    });
    return Array.from(years)
      .filter((y) => y >= 2015 && y <= currentYear + 1)
      .sort((a, b) => b - a);
  }, [employee.id, employee.joiningDate, payrolls, currentYear, defaultFYStart]);

  const passbookSummary = useMemo(
    () =>
      computeAnnualPassbookData({
        employee,
        payrolls,
        salaryPayments,
        advances,
        attendance,
        periodType,
        yearStart,
      }),
    [employee, payrolls, salaryPayments, advances, attendance, periodType, yearStart]
  );

  const empPayrollCount = useMemo(
    () => payrolls.filter((p) => p.employeeId === employee.id).length,
    [payrolls, employee.id]
  );

  const handleDownloadPassbook = () => {
    generateEmployeeAnnualPassbookPDF({
      employee,
      settings,
      payrolls,
      salaryPayments,
      advances,
      attendance,
      periodType,
      yearStart,
    });
    onNotify?.(`Annual Passbook PDF downloaded for ${employee.fullName}.`, 'success');
  };

  const handleDownloadSalaryCert = () => {
    generateEmployeeCertificatePDF({
      type: 'salary_certificate',
      employee,
      settings,
      payrolls,
      purpose,
      includeRecentSalaryTable: includeSalaryTable,
      employmentStatus: employee.status === 'active' ? 'currently_employed' : 'relieved',
      issueDate,
    });
    onNotify?.(`Salary Certificate PDF downloaded for ${employee.fullName}.`, 'success');
  };

  const handleDownloadExperienceLetter = () => {
    generateEmployeeCertificatePDF({
      type: 'experience_letter',
      employee,
      settings,
      payrolls,
      employmentStatus: empStatus,
      relievingDate,
      remarks,
      issueDate,
    });
    onNotify?.(`Experience Letter PDF downloaded for ${employee.fullName}.`, 'success');
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[130] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Employee Passbook and Official Certificates"
    >
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-blue-100 dark:bg-blue-950/70 text-[#0052CC] dark:text-sky-300 flex items-center justify-center shrink-0">
              <FileBadge2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base text-slate-900 dark:text-white truncate">
                Passbook &amp; Official Certificates
              </h3>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {employee.fullName} ({employee.employeeCode}) · {settings.businessName} Letterhead
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Passbook and Certificates Modal"
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'passbook', label: 'Annual Passbook', icon: BookOpen },
                { id: 'salary_cert', label: 'Salary Certificate', icon: FileText },
                { id: 'experience', label: 'Experience Letter', icon: Award },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-bold transition-all ${
                    active
                      ? 'bg-[#0062E6] text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* TAB 1: ANNUAL PASSBOOK */}
          {tab === 'passbook' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                    Accounting Year Type
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPeriodType('financial_year')}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
                        periodType === 'financial_year'
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-400 dark:border-blue-700 text-[#0052CC] dark:text-sky-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Financial (Apr–Mar)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriodType('calendar_year')}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
                        periodType === 'calendar_year'
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-400 dark:border-blue-700 text-[#0052CC] dark:text-sky-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Calendar (Jan–Dec)
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="passbook-year-select"
                    className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5"
                  >
                    Select Year
                  </label>
                  <select
                    id="passbook-year-select"
                    value={yearStart}
                    onChange={(e) => setYearStart(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {periodType === 'financial_year'
                          ? `FY ${y}-${String(y + 1).slice(-2)} (Apr ${y} – Mar ${y + 1})`
                          : `Calendar Year ${y} (Jan ${y} – Dec ${y})`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live YTD Summary Preview */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    {passbookSummary.periodLabel}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {passbookSummary.totalPayCycles} pay cycle
                    {passbookSummary.totalPayCycles === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500">Gross Earned</div>
                    <div className="font-display font-extrabold text-sm text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {formatINR(passbookSummary.totalGrossEarned)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500">PF + ESI (Emp)</div>
                    <div className="font-display font-extrabold text-sm text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {formatINR(
                        passbookSummary.totalPfEmployee + passbookSummary.totalEsiEmployee
                      )}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500">Advances Given</div>
                    <div className="font-display font-extrabold text-sm text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
                      {formatINR(passbookSummary.totalAdvancesGiven)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500">Net Salary Earned</div>
                    <div className="font-display font-extrabold text-sm text-[#0052CC] dark:text-sky-300 tabular-nums mt-0.5">
                      {formatINR(passbookSummary.totalNetSalary)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500">Salary Disbursed</div>
                    <div className="font-display font-extrabold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                      {formatINR(passbookSummary.totalSalaryDisbursed)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-[10px] font-semibold text-slate-500">
                      {passbookSummary.closingBalance < 0 ? 'Extra Paid' : 'Closing Balance'}
                    </div>
                    <div
                      className={`font-display font-extrabold text-sm tabular-nums mt-0.5 ${
                        passbookSummary.closingBalance < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatINR(Math.abs(passbookSummary.closingBalance))}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Includes full month-by-month payroll ledger, statutory PF/ESI totals, salary disbursements, advance history, and signature block.
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadPassbook}
                className="w-full py-3 px-4 rounded-2xl bg-[#0062E6] hover:bg-[#0052CC] text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Annual Passbook PDF</span>
              </button>
            </>
          )}

          {/* TAB 2: SALARY CERTIFICATE */}
          {tab === 'salary_cert' && (
            <>
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="cert-purpose"
                    className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5"
                  >
                    Certificate Purpose
                  </label>
                  <input
                    id="cert-purpose"
                    type="text"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    placeholder="e.g. Bank Loan Application"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {PURPOSE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPurpose(preset)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                          purpose === preset
                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-400 text-[#0052CC] dark:text-sky-300'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="sal-cert-date"
                      className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5"
                    >
                      Issue Date
                    </label>
                    <input
                      id="sal-cert-date"
                      type="date"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="flex items-end">
                    <label className="w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSalaryTable}
                        onChange={(e) => setIncludeSalaryTable(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#0062E6]"
                      />
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Include recent {Math.min(6, empPayrollCount)} payroll rows
                      </span>
                    </label>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    What&apos;s included on {settings.businessName} letterhead:
                  </div>
                  <div>
                    • Certified monthly salary (
                    {employee.monthlySalary > 0
                      ? formatINR(employee.monthlySalary)
                      : `${formatINR(employee.dailyWage)}/day`}
                    ) in figures &amp; Indian words
                  </div>
                  <div>• Employee ID, Designation, Department, DOJ &amp; PAN/UAN/ESIC details</div>
                  <div>• Official reference number, date, and Authorized Signatory &amp; Seal block</div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadSalaryCert}
                className="w-full py-3 px-4 rounded-2xl bg-[#0062E6] hover:bg-[#0052CC] text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Salary Certificate PDF</span>
              </button>
            </>
          )}

          {/* TAB 3: EXPERIENCE LETTER */}
          {tab === 'experience' && (
            <>
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                    Employment Status for Letter
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEmpStatus('currently_employed')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        empStatus === 'currently_employed'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Currently Employed
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmpStatus('relieved')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                        empStatus === 'relieved'
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-400 text-[#0052CC] dark:text-sky-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Relieved / Former Staff
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="exp-issue-date"
                      className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5"
                    >
                      Issue Date
                    </label>
                    <input
                      id="exp-issue-date"
                      type="date"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                  </div>
                  {empStatus === 'relieved' && (
                    <div>
                      <label
                        htmlFor="exp-relieving-date"
                        className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5"
                      >
                        Last Working / Relieving Date
                      </label>
                      <input
                        id="exp-relieving-date"
                        type="date"
                        value={relievingDate}
                        onChange={(e) => setRelievingDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-blue-500"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="exp-remarks"
                    className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5"
                  >
                    Conduct &amp; Performance Remarks (Optional)
                  </label>
                  <textarea
                    id="exp-remarks"
                    rows={3}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Leave blank to use standard professional appreciation remarks..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadExperienceLetter}
                className="w-full py-3 px-4 rounded-2xl bg-[#0062E6] hover:bg-[#0052CC] text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Experience Letter PDF</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
