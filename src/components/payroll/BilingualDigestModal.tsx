import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Languages,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  Employee,
  PayrollRecord,
  SalaryAdvance,
} from '../../types/models';
import {
  buildBilingualSalaryDigestText,
  printBilingualPayslip,
  shareBilingualSalaryDigest,
  type DigestLanguage,
} from '../../utils/bilingualDigest';
import { formatINR, getPayrollPeriodLabel } from '../../utils/calculations';
import { generatePayslipPDF } from '../../utils/exports';

interface BilingualDigestModalProps {
  payroll: PayrollRecord;
  employee: Employee | undefined;
  settings: BusinessSettings;
  advances: SalaryAdvance[];
  previousMonthBalance?: number;
  onClose: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const BilingualDigestModal: React.FC<BilingualDigestModalProps> = ({
  payroll,
  employee,
  settings,
  advances,
  previousMonthBalance = 0,
  onClose,
  onNotify,
}) => {
  const [lang, setLang] = useState<DigestLanguage>('hi');
  const [copied, setCopied] = useState(false);

  const previewText = useMemo(
    () =>
      buildBilingualSalaryDigestText({
        payroll,
        employee,
        settings,
        advances,
        previousMonthBalance,
        lang,
      }),
    [payroll, employee, settings, advances, previousMonthBalance, lang]
  );

  const empName = employee?.fullName || payroll.employeeName;
  const adjustedNet = Math.round((payroll.netSalary + previousMonthBalance) * 100) / 100;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      setCopied(true);
      onNotify(
        lang === 'hi'
          ? 'हिंदी वेतन सारांश कॉपी हो गया।'
          : 'English salary digest copied to clipboard.',
        'success'
      );
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Could not access clipboard.', 'error');
    }
  };

  const handleShareWhatsApp = async () => {
    const res = await shareBilingualSalaryDigest({
      payroll,
      employee,
      settings,
      advances,
      previousMonthBalance,
      lang,
    });
    if (res === 'shared') {
      onNotify('Salary digest shared.', 'success');
    } else if (res === 'whatsapp') {
      onNotify(
        lang === 'hi'
          ? 'WhatsApp पर हिंदी वेतन सारांश खुल रहा है।'
          : 'Opening WhatsApp with salary digest.',
        'info'
      );
    } else {
      onNotify('Salary digest copied to clipboard.', 'info');
    }
  };

  const handlePrint = () => {
    printBilingualPayslip({
      payroll,
      employee,
      settings,
      advances,
      previousMonthBalance,
      lang,
    });
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 pb-24 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-[#DCE6F5] dark:border-slate-700 rounded-3xl w-full max-w-lg max-h-[88vh] overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#EEF5FF] dark:bg-blue-950/60 text-[#1A85FF] flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-sm sm:text-base text-[#0F1F3D] dark:text-white truncate">
                Bilingual Payslip &amp; WhatsApp Digest
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {empName} · {getPayrollPeriodLabel(payroll)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bilingual digest modal"
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Language Toggle + Net Highlight */}
        <div className="px-5 pt-3.5 pb-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div
            role="group"
            aria-label="Select payslip language"
            className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold"
          >
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors ${
                lang === 'hi'
                  ? 'bg-[#1A85FF] text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0F1F3D] dark:hover:text-white'
              }`}
            >
              हिंदी (Hindi)
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors ${
                lang === 'en'
                  ? 'bg-[#1A85FF] text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0F1F3D] dark:hover:text-white'
              }`}
            >
              English
            </button>
          </div>

          <div className="text-right tabular-nums">
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              {adjustedNet < 0
                ? lang === 'hi'
                  ? 'अतिरिक्त भुगतान'
                  : 'Extra Paid'
                : lang === 'hi'
                ? 'कुल देय वेतन'
                : 'Net Payable'}
            </div>
            <div
              className={`font-display font-extrabold text-base leading-tight ${
                adjustedNet < 0
                  ? 'text-[#BE123C] dark:text-rose-400'
                  : 'text-[#117A37] dark:text-emerald-400'
              }`}
            >
              {formatINR(Math.abs(adjustedNet))}
            </div>
          </div>
        </div>

        {/* Scrollable WhatsApp Message Preview */}
        <div className="px-5 py-2.5 overflow-y-auto flex-1">
          <div className="rounded-2xl bg-[#F4FBF6] dark:bg-emerald-950/25 border border-[#CFEFD9] dark:border-emerald-900/60 p-3.5">
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-emerald-200/60 dark:border-emerald-900/60">
              <span className="text-[11px] font-bold text-[#117A37] dark:text-emerald-300">
                {lang === 'hi' ? 'WhatsApp संदेश पूर्वावलोकन' : 'WhatsApp Message Preview'}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1A85FF] hover:underline"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#0F1F3D] dark:text-slate-200">
              {previewText}
            </pre>
          </div>
        </div>

        {/* Actions Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2 shrink-0 bg-slate-50/50 dark:bg-slate-900/80">
          <button
            type="button"
            onClick={() => void handleShareWhatsApp()}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#0E873B] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_5px_14px_rgba(22,163,74,0.28)] hover:opacity-95 active:scale-[0.99] transition-all"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'hi'
                ? 'WhatsApp पर हिंदी सारांश भेजें'
                : 'Send English Digest on WhatsApp'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] px-3 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-blue-50/50 dark:hover:bg-slate-700 transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[#1A85FF]" />
              <span>{lang === 'hi' ? 'हिंदी प्रिंट / PDF' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                generatePayslipPDF(payroll, employee, settings);
                onNotify(`Payslip PDF downloaded for ${empName}.`, 'success');
              }}
              className="min-h-[40px] px-3 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-[#DCE6F5] dark:border-slate-700 text-[#0F1F3D] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-blue-50/50 dark:hover:bg-slate-700 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#1A85FF]" />
              <span>Standard PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
