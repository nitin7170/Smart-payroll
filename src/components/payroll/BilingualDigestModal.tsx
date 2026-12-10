import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Languages,
  Loader2,
  MessageSquareText,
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
import {
  downloadPayslipImage,
  generatePayslipSummaryImage,
  sharePayslipImageFile,
  type GeneratedPayslipImage,
} from '../../utils/payslipReceiptImage';
import { getPayrollPeriodLabel } from '../../utils/calculations';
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

type PreviewFormat = 'image' | 'text';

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
  const [formatTab, setFormatTab] = useState<PreviewFormat>('image');
  const [generatedImage, setGeneratedImage] = useState<GeneratedPayslipImage | null>(null);
  const [isRendering, setIsRendering] = useState<boolean>(true);
  const [renderError, setRenderError] = useState<string>('');
  const [isSharingImage, setIsSharingImage] = useState<boolean>(false);
  const [isSharingText, setIsSharingText] = useState<boolean>(false);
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

  useEffect(() => {
    let cancelled = false;
    setIsRendering(true);
    setRenderError('');

    generatePayslipSummaryImage({
      payroll,
      employee,
      settings,
      advances,
      previousMonthBalance,
      lang,
    })
      .then((res) => {
        if (!cancelled) {
          setGeneratedImage(res);
          setIsRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRenderError('Could not render salary statement image preview. Please try again.');
          setIsRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [payroll, employee, settings, advances, previousMonthBalance, lang]);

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
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Could not access clipboard.', 'error');
    }
  };

  const handleShareImage = async () => {
    if (!generatedImage || isSharingImage) return;
    setIsSharingImage(true);
    try {
      const title =
        lang === 'hi'
          ? `वेतन पर्ची — ${empName}`
          : `Salary Statement — ${empName}`;
      const outcome = await sharePayslipImageFile({
        image: generatedImage,
        title,
        captionText: previewText,
      });
      if (outcome === 'shared_image') {
        onNotify(
          lang === 'hi'
            ? 'Hindi salary statement image shared.'
            : 'Salary statement image shared.',
          'success'
        );
      } else if (outcome === 'downloaded') {
        onNotify(
          'Salary statement image saved to your device. Attach it in WhatsApp to send.',
          'info'
        );
      }
    } finally {
      setIsSharingImage(false);
    }
  };

  const handleShareWhatsApp = async () => {
    if (isSharingText) return;
    setIsSharingText(true);
    try {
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
    } finally {
      setIsSharingText(false);
    }
  };

  const handleSavePNG = () => {
    if (!generatedImage) return;
    downloadPayslipImage(generatedImage.dataUrl, generatedImage.fileName);
    onNotify(`Salary statement image downloaded for ${empName}.`, 'success');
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

  const modalContent = (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Bilingual Payslip & Receipt Preview"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-[28px] sm:rounded-[26px] w-full max-w-lg max-h-[94dvh] overflow-hidden shadow-2xl flex flex-col my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#0B192C] via-[#12284B] to-[#1A3B6E] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 text-white flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-[16px] leading-tight text-white truncate">
                Salary Statement Preview
              </h3>
              <p className="text-[11px] font-medium text-white/85 mt-0.5 truncate">
                {empName} · {getPayrollPeriodLabel(payroll)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close salary statement preview"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar: Format Switch + Language Switch */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setFormatTab('image')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] transition whitespace-nowrap ${
                formatTab === 'image'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#1A85FF]" />
              <span>Image Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setFormatTab('text')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] transition whitespace-nowrap ${
                formatTab === 'text'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5 text-emerald-600" />
              <span>Text Preview</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-bold">
            <Languages className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 shrink-0" />
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 rounded-lg transition whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-[#1A85FF] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`px-2.5 py-1 rounded-lg transition whitespace-nowrap ${
                lang === 'hi'
                  ? 'bg-[#16A34A] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              हिंदी
            </button>
          </div>
        </div>

        {/* Live Preview Area */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-100/80 dark:bg-slate-950/70 space-y-3">
          {formatTab === 'image' ? (
            <>
              <div className="rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-[#EEF2F7] dark:bg-slate-900 shadow-xs min-h-[260px] flex items-center justify-center">
                {isRendering ? (
                  <div className="py-16 flex flex-col items-center gap-2 text-slate-500 dark:text-slate-400 text-xs font-medium">
                    <Loader2 className="w-6 h-6 animate-spin text-[#1A85FF]" />
                    <span>Generating payslip preview…</span>
                  </div>
                ) : renderError ? (
                  <div className="py-12 px-4 text-center text-xs text-rose-600 dark:text-rose-400 font-semibold">
                    {renderError}
                  </div>
                ) : generatedImage ? (
                  <img
                    src={generatedImage.dataUrl}
                    alt={`Salary statement for ${empName}`}
                    className="w-full h-auto block select-none"
                  />
                ) : null}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed px-2">
                Tap <strong className="text-slate-700 dark:text-slate-200">Share Image</strong> to
                send this salary statement picture via WhatsApp, or use{' '}
                <strong className="text-slate-700 dark:text-slate-200">WhatsApp Text</strong> or{' '}
                <strong className="text-slate-700 dark:text-slate-200">PDF</strong>.
              </p>
            </>
          ) : (
            <div className="rounded-2xl bg-[#E7FFDB] dark:bg-emerald-950/60 border border-emerald-200/90 dark:border-emerald-800/70 p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-emerald-200/70 dark:border-emerald-800/60">
                <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                  {lang === 'hi' ? 'WhatsApp संदेश पूर्वावलोकन (हिंदी)' : 'WhatsApp Message Preview (English)'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 hover:underline"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 break-words">
                {previewText}
              </pre>
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar */}
        <div className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!generatedImage || isRendering || isSharingImage}
              onClick={() => void handleShareImage()}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] hover:opacity-95 disabled:opacity-50 text-white text-xs font-extrabold shadow-md shadow-blue-600/20 active:scale-[0.98] transition whitespace-nowrap"
            >
              {isSharingImage ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Share2 className="w-4 h-4 shrink-0" />
              )}
              <span>Share Image</span>
            </button>

            <button
              type="button"
              disabled={isSharingText}
              onClick={() => void handleShareWhatsApp()}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-gradient-to-r from-[#16A34A] to-[#059669] hover:opacity-95 disabled:opacity-50 text-white text-xs font-extrabold shadow-md shadow-emerald-600/20 active:scale-[0.98] transition whitespace-nowrap"
            >
              {isSharingText ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <MessageSquareText className="w-4 h-4 shrink-0" />
              )}
              <span>WhatsApp Text</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!generatedImage || isRendering}
              onClick={handleSavePNG}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-xs font-bold transition whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#1A85FF] shrink-0" />
              <span>Save Image</span>
            </button>

            <button
              type="button"
              onClick={() => {
                generatePayslipPDF(payroll, employee, settings);
                onNotify(`Payslip PDF downloaded for ${empName}.`, 'success');
              }}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold transition whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
