import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Download,
  Image as ImageIcon,
  Landmark,
  MapPin,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BusinessSettings, Employee, PayrollRecord } from '../../types/models';
import { generatePayslipPDF } from '../../utils/exports';
import { getTodayISO } from '../../utils/calculations';

interface PayslipCustomizationModalProps {
  settings: BusinessSettings;
  samplePayroll?: PayrollRecord | null;
  sampleEmployee?: Employee;
  canSave: boolean;
  onSave: (updated: BusinessSettings) => Promise<void>;
  onClose: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

function buildFallbackSamplePayroll(
  sampleEmployee?: Employee
): PayrollRecord {
  const today = getTodayISO();
  const ym = today.slice(0, 7);
  return {
    id: 'sample_preview',
    employeeId: sampleEmployee?.id || 'EMP001',
    employeeUid: sampleEmployee?.employeeUid || '',
    employeeName: sampleEmployee?.fullName || 'Rajesh Sharma',
    department: sampleEmployee?.department || 'Operations',
    designation: sampleEmployee?.designation || 'Delivery Executive',
    joiningDate: sampleEmployee?.joiningDate || `${ym}-01`,
    payrollStartDate: `${ym}-01`,
    payrollEndDate: today,
    cycleNumber: 1,
    month: ym,
    totalDaysInMonth: 30,
    payableWorkingDays: 28,
    presentDays: 24,
    halfDays: 0,
    absentDays: 2,
    paidLeaveDays: 0,
    medicalLeaveDays: 0,
    unpaidLeaveDays: 0,
    weeklyOffDays: 4,
    holidayDays: 0,
    overtimeHours: 4,
    monthlyBasicSalary: 18667,
    overtimePay: 600,
    allowances: 500,
    bonus: 500,
    grossEarnings: 20267,
    advanceRecovery: 1000,
    unpaidLeaveDeduction: 1333,
    otherDeductions: 0,
    totalDeductions: 2333,
    netSalary: 17934,
    status: 'approved',
    paymentDate: '',
    paymentMethod: '',
    transactionRef: '',
    notes: '',
    approvedBy: 'Admin',
    adminEmails: [],
    clientUpdatedAt: Date.now(),
  };
}

export const PayslipCustomizationModal: React.FC<PayslipCustomizationModalProps> = ({
  settings,
  samplePayroll,
  sampleEmployee,
  canSave,
  onSave,
  onClose,
  onNotify,
}) => {
  const [payslipLogoUrl, setPayslipLogoUrl] = useState<string>(
    settings.payslipLogoUrl || ''
  );
  const [payslipAddress, setPayslipAddress] = useState<string>(
    settings.payslipAddress ?? settings.officeAddress ?? ''
  );
  const [payslipBankName, setPayslipBankName] = useState<string>(
    settings.payslipBankName || ''
  );
  const [payslipBankAccountNumber, setPayslipBankAccountNumber] = useState<string>(
    settings.payslipBankAccountNumber || ''
  );
  const [payslipBankIfsc, setPayslipBankIfsc] = useState<string>(
    settings.payslipBankIfsc || ''
  );
  const [payslipBankBranch, setPayslipBankBranch] = useState<string>(
    settings.payslipBankBranch || ''
  );
  const [payslipShowBankDetails, setPayslipShowBankDetails] = useState<boolean>(
    settings.payslipShowBankDetails !== false
  );
  const [saving, setSaving] = useState(false);

  const effectiveLogo = (payslipLogoUrl || settings.businessLogoUrl || '').trim();
  const effectiveAddress = (
    payslipAddress.trim() ||
    settings.officeAddress ||
    'Authorized Payroll Statement'
  ).trim();

  const draftSettings: BusinessSettings = useMemo(
    () => ({
      ...settings,
      payslipLogoUrl: payslipLogoUrl.slice(0, 150000),
      payslipAddress: payslipAddress.trim().slice(0, 300),
      payslipBankName: payslipBankName.trim().slice(0, 100),
      payslipBankAccountNumber: payslipBankAccountNumber.trim().slice(0, 40),
      payslipBankIfsc: payslipBankIfsc.trim().toUpperCase().slice(0, 20),
      payslipBankBranch: payslipBankBranch.trim().slice(0, 100),
      payslipShowBankDetails,
    }),
    [
      settings,
      payslipLogoUrl,
      payslipAddress,
      payslipBankName,
      payslipBankAccountNumber,
      payslipBankIfsc,
      payslipBankBranch,
      payslipShowBankDetails,
    ]
  );

  const hasCompanyBank = Boolean(
    payslipBankName.trim() ||
      payslipBankAccountNumber.trim() ||
      payslipBankIfsc.trim() ||
      payslipBankBranch.trim()
  );

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a PNG or JPG image file for the payslip logo.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Preserve aspect ratio with clean white backing so transparent PNGs stay legible on dark header
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        const scale = Math.min(size / img.width, size / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);

        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > 140000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (dataUrl.length > 148000) {
          onNotify('Logo image is too large even after compression. Try a simpler image.', 'error');
          return;
        }
        setPayslipLogoUrl(dataUrl);
        onNotify('Payslip logo preview updated. Save to apply to all PDF payslips.', 'info');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadSample = () => {
    const rec = samplePayroll || buildFallbackSamplePayroll(sampleEmployee);
    generatePayslipPDF(rec, sampleEmployee, draftSettings);
    onNotify('Downloaded sample PDF payslip with your current customization.', 'info');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      await onSave(draftSettings);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/60 text-[#0062E6] dark:text-sky-400 flex items-center justify-center shrink-0">
              <Building2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base text-[#0F1F3D] dark:text-white leading-tight truncate">
                Customize PDF Payslip
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                Configure company logo, address &amp; bank details printed on generated payslips
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payslip customization"
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-5 space-y-5 text-xs">
          {/* Live Mini PDF Payslip Header & Footer Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Live PDF Header &amp; Bank Preview
              </span>
              <button
                type="button"
                onClick={handleDownloadSample}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Sample PDF</span>
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs bg-white dark:bg-slate-950">
              {/* Simulated PDF Dark Navy Banner */}
              <div className="bg-[#0B192C] text-white px-4 py-3.5 border-b-[3px] border-[#059669] flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {effectiveLogo && effectiveLogo.startsWith('data:image/') ? (
                    <img
                      src={effectiveLogo}
                      alt="Payslip Logo"
                      className="w-11 h-11 rounded-lg object-contain bg-white p-0.5 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-5 h-5 text-slate-300" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-display font-extrabold text-sm tracking-wide uppercase truncate">
                      {settings.businessName}
                    </div>
                    <div className="text-[11px] text-slate-300 leading-snug line-clamp-2 mt-0.5">
                      {effectiveAddress}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display font-extrabold text-xs tracking-wide">
                    SALARY PAYSLIP
                  </div>
                  <div className="text-[10px] text-slate-300 mt-0.5">
                    Cycle #1 · APPROVED
                  </div>
                </div>
              </div>

              {/* Simulated Bank Details Strip */}
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 text-[11px]">
                {!payslipShowBankDetails ? (
                  <div className="text-slate-400 italic">
                    Bank details are hidden on generated PDF payslips.
                  </div>
                ) : hasCompanyBank ? (
                  <div className="space-y-1">
                    <div className="font-bold text-slate-700 dark:text-slate-200">
                      Employer / Disbursing Bank Details
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="truncate">
                        Bank: <strong className="text-slate-900 dark:text-white">{payslipBankName || '—'}</strong>
                      </span>
                      <span className="truncate font-mono">
                        A/C: <strong className="text-slate-900 dark:text-white">{payslipBankAccountNumber || '—'}</strong>
                      </span>
                      <span className="truncate font-mono">
                        IFSC: <strong className="text-slate-900 dark:text-white">{payslipBankIfsc || '—'}</strong>
                      </span>
                      <span className="truncate">
                        Branch/UPI: <strong className="text-slate-900 dark:text-white">{payslipBankBranch || '—'}</strong>
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-slate-500 dark:text-slate-400">
                    Employee bank details will appear automatically; add company bank details below to include an Employer Disbursing Bank section.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 1. Payslip Logo */}
          <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white">
                <ImageIcon className="w-4 h-4 text-[#0062E6] dark:text-sky-400" />
                <span>Payslip Logo</span>
              </div>
              {payslipLogoUrl && (
                <button
                  type="button"
                  onClick={() => setPayslipLogoUrl('')}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{settings.businessLogoUrl ? 'Revert to Business Logo' : 'Remove Logo'}</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {effectiveLogo && effectiveLogo.startsWith('data:image/') ? (
                <img
                  src={effectiveLogo}
                  alt="Selected payslip logo"
                  className="w-14 h-14 rounded-2xl object-contain bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center text-slate-400 shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}

              <div className="flex-1 min-w-[200px] space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EBF5FF] dark:bg-blue-950/60 border border-[#BFD8FA] dark:border-blue-800 text-[#0052CC] dark:text-sky-300 font-bold hover:bg-blue-100/70 transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Payslip Logo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={!canSave}
                      onChange={handleLogoFileChange}
                      className="hidden"
                    />
                  </label>
                  {settings.businessLogoUrl && payslipLogoUrl && (
                    <button
                      type="button"
                      onClick={() => setPayslipLogoUrl('')}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Use Business Logo</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Square PNG or JPG works best (automatically optimized for crisp PDF headers).
                </p>
              </div>
            </div>
          </div>

          {/* 2. Company Address */}
          <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="payslip-address-input"
                className="flex items-center gap-1.5 font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white"
              >
                <MapPin className="w-4 h-4 text-[#0062E6] dark:text-sky-400" />
                <span>Company Address on Payslip</span>
              </label>
              {settings.officeAddress && payslipAddress.trim() !== settings.officeAddress.trim() && (
                <button
                  type="button"
                  onClick={() => setPayslipAddress(settings.officeAddress)}
                  className="text-[11px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline"
                >
                  Copy Office Address
                </button>
              )}
            </div>
            <textarea
              id="payslip-address-input"
              rows={2}
              maxLength={300}
              disabled={!canSave}
              placeholder="e.g., Plot 14, Industrial Area, Ring Road, Jaipur - 302013 | GSTIN: 08ABCDE1234F1Z5"
              value={payslipAddress}
              onChange={(e) => setPayslipAddress(e.target.value.slice(0, 300))}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6] resize-none disabled:opacity-50"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Leave blank to inherit the default office address from Settings.</span>
              <span className="font-mono tabular-nums">{payslipAddress.length}/300</span>
            </div>
          </div>

          {/* 3. Bank Details */}
          <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-display font-extrabold text-sm text-[#0F1F3D] dark:text-white">
                <Landmark className="w-4 h-4 text-[#0062E6] dark:text-sky-400" />
                <span>Bank Details on Payslip</span>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none font-bold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  disabled={!canSave}
                  checked={payslipShowBankDetails}
                  onChange={(e) => setPayslipShowBankDetails(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#0062E6]"
                />
                <span>Show bank details on PDF</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Employer / Disbursing Bank Name
                </label>
                <input
                  type="text"
                  maxLength={100}
                  disabled={!canSave || !payslipShowBankDetails}
                  placeholder="e.g., State Bank of India"
                  value={payslipBankName}
                  onChange={(e) => setPayslipBankName(e.target.value.slice(0, 100))}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Account Number
                </label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={!canSave || !payslipShowBankDetails}
                  placeholder="e.g., 301245678901"
                  value={payslipBankAccountNumber}
                  onChange={(e) => setPayslipBankAccountNumber(e.target.value.slice(0, 40))}
                  className="w-full px-3.5 py-2.5 font-mono text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  IFSC Code
                </label>
                <input
                  type="text"
                  maxLength={20}
                  disabled={!canSave || !payslipShowBankDetails}
                  placeholder="e.g., SBIN0001234"
                  value={payslipBankIfsc}
                  onChange={(e) =>
                    setPayslipBankIfsc(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)
                    )
                  }
                  className="w-full px-3.5 py-2.5 font-mono uppercase text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6] disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Branch Name / Company UPI ID
                </label>
                <input
                  type="text"
                  maxLength={100}
                  disabled={!canSave || !payslipShowBankDetails}
                  placeholder="e.g., Main Market Branch / jaingases@sbi"
                  value={payslipBankBranch}
                  onChange={(e) => setPayslipBankBranch(e.target.value.slice(0, 100))}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-[#0062E6] disabled:opacity-50"
                />
              </div>
            </div>
          </div>

          {/* Footer Action Row */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={handleDownloadSample}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0062E6] dark:text-sky-300 font-bold inline-flex items-center gap-1.5 hover:bg-blue-50/60 dark:hover:bg-slate-700 transition"
            >
              <Download className="w-4 h-4" />
              <span>Preview PDF</span>
            </button>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold"
              >
                Cancel
              </button>
              {canSave && (
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#22B55A] to-[#139642] hover:opacity-95 text-white font-extrabold shadow-md shadow-emerald-600/20 inline-flex items-center gap-1.5 disabled:opacity-60 transition"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Payslip Settings'}</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
