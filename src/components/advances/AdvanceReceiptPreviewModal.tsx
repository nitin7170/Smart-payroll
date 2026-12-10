import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Languages,
  Loader2,
  MessageSquareText,
  Share2,
  X,
} from 'lucide-react';
import type { BusinessSettings, Employee, SalaryAdvance } from '../../types/models';
import {
  buildBilingualAdvanceText,
  shareTextToWhatsAppOrDevice,
  type DigestLanguage,
} from '../../utils/bilingualDigest';
import {
  downloadAdvanceReceiptImage,
  generateAdvanceReceiptImage,
  shareAdvanceReceiptImageFile,
  type GeneratedAdvanceReceiptImage,
} from '../../utils/advanceReceiptImage';
import { generateAdvanceReceiptPDF } from '../../utils/exports';

interface AdvanceReceiptPreviewModalProps {
  advance: SalaryAdvance;
  employee: Employee | undefined;
  settings: BusinessSettings;
  initialLang?: DigestLanguage;
  mode?: 'recorded' | 'preview';
  onClose: () => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type PreviewFormat = 'image' | 'text';

export const AdvanceReceiptPreviewModal: React.FC<AdvanceReceiptPreviewModalProps> = ({
  advance,
  employee,
  settings,
  initialLang = 'en',
  mode = 'preview',
  onClose,
  onNotify,
}) => {
  const [lang, setLang] = useState<DigestLanguage>(initialLang);
  const [formatTab, setFormatTab] = useState<PreviewFormat>('image');
  const [generatedImage, setGeneratedImage] = useState<GeneratedAdvanceReceiptImage | null>(null);
  const [isRendering, setIsRendering] = useState<boolean>(true);
  const [renderError, setRenderError] = useState<string>('');
  const [isSharingImage, setIsSharingImage] = useState<boolean>(false);
  const [isSharingText, setIsSharingText] = useState<boolean>(false);
  const [copiedText, setCopiedText] = useState<boolean>(false);

  const empName = employee?.fullName || advance.employeeName;

  const whatsappText = useMemo(
    () =>
      buildBilingualAdvanceText({
        advance,
        employee,
        settings,
        lang,
      }),
    [advance, employee, settings, lang]
  );

  useEffect(() => {
    let cancelled = false;
    setIsRendering(true);
    setRenderError('');

    generateAdvanceReceiptImage({
      advance,
      employee,
      settings,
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
          setRenderError('Could not render receipt image preview. Please try again.');
          setIsRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [advance, employee, settings, lang]);

  const handleShareImage = async () => {
    if (!generatedImage || isSharingImage) return;
    setIsSharingImage(true);
    try {
      const title =
        lang === 'hi'
          ? `वेतन एडवांस रसीद — ${empName}`
          : `Salary Advance Receipt — ${empName}`;
      const outcome = await shareAdvanceReceiptImageFile({
        image: generatedImage,
        title,
        captionText: whatsappText,
      });
      if (outcome === 'shared_image') {
        onNotify(
          lang === 'hi'
            ? 'Hindi advance receipt image shared.'
            : 'Advance receipt image shared.',
          'success'
        );
      } else if (outcome === 'downloaded') {
        onNotify(
          'Receipt image saved to your device. Attach it in WhatsApp to send.',
          'info'
        );
      }
    } finally {
      setIsSharingImage(false);
    }
  };

  const handleShareTextWhatsApp = async () => {
    if (isSharingText) return;
    setIsSharingText(true);
    try {
      const title =
        lang === 'hi'
          ? `वेतन एडवांस रसीद — ${empName}`
          : `Salary Advance Receipt — ${empName}`;
      const res = await shareTextToWhatsAppOrDevice({
        title,
        text: whatsappText,
        mobile: employee?.mobile,
      });
      if (res === 'shared') {
        onNotify(
          lang === 'hi'
            ? 'Hindi advance text receipt shared.'
            : 'Advance text receipt shared.',
          'success'
        );
      } else if (res === 'whatsapp') {
        onNotify(
          lang === 'hi'
            ? 'Opening WhatsApp with Hindi text receipt.'
            : 'Opening WhatsApp with English text receipt.',
          'info'
        );
      } else {
        onNotify('Advance text receipt copied to clipboard.', 'info');
      }
    } finally {
      setIsSharingText(false);
    }
  };

  const handleSavePNG = () => {
    if (!generatedImage) return;
    downloadAdvanceReceiptImage(generatedImage.dataUrl, generatedImage.fileName);
    onNotify(`Receipt image downloaded for ${empName}.`, 'success');
  };

  const handleDownloadPDF = () => {
    generateAdvanceReceiptPDF(advance, employee, settings);
    onNotify(`Advance receipt PDF downloaded for ${empName}.`, 'success');
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopiedText(true);
      onNotify('Receipt text copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedText(false), 1800);
    } catch {
      onNotify('Unable to copy text automatically.', 'info');
    }
  };

  const isRecorded = mode === 'recorded';

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isRecorded ? 'Advance Payment Recorded' : 'Advance Receipt Preview'}
    >
      <div className="bg-white dark:bg-slate-900 rounded-t-[28px] sm:rounded-[26px] border border-slate-200 dark:border-slate-800 max-w-lg w-full max-h-[94dvh] flex flex-col shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div
          className={`px-5 py-4 flex items-center justify-between gap-3 shrink-0 ${
            isRecorded
              ? 'bg-gradient-to-r from-[#10B981] via-[#16A34A] to-[#059669]'
              : 'bg-gradient-to-r from-[#0B192C] via-[#12284B] to-[#1A3B6E]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-white shrink-0">
              {isRecorded ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <ImageIcon className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-[16px] leading-tight text-white truncate">
                {isRecorded ? 'Advance Payment Recorded' : 'Advance Receipt Preview'}
              </h3>
              <p className="text-[11px] font-medium text-white/85 mt-0.5 truncate">
                {empName} · Share as image or WhatsApp text
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt preview"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar: Format Switch + Language Switch */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {/* Format Segmented Control */}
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

          {/* Language Switcher */}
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

        {/* Scrollable Live Preview Area */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-100/80 dark:bg-slate-950/70 space-y-3">
          {formatTab === 'image' ? (
            <>
              <div className="rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-[#EEF2F7] dark:bg-slate-900 shadow-xs min-h-[260px] flex items-center justify-center">
                {isRendering ? (
                  <div className="py-16 flex flex-col items-center gap-2 text-slate-500 dark:text-slate-400 text-xs font-medium">
                    <Loader2 className="w-6 h-6 animate-spin text-[#1A85FF]" />
                    <span>Generating receipt preview…</span>
                  </div>
                ) : renderError ? (
                  <div className="py-12 px-4 text-center text-xs text-rose-600 dark:text-rose-400 font-semibold">
                    {renderError}
                  </div>
                ) : generatedImage ? (
                  <img
                    src={generatedImage.dataUrl}
                    alt={`Advance payment receipt for ${empName}`}
                    className="w-full h-auto block select-none"
                  />
                ) : null}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed px-2">
                Tap <strong className="text-slate-700 dark:text-slate-200">Share Image</strong> to
                send this receipt picture via WhatsApp (pick the employee&apos;s chat), or use{' '}
                <strong className="text-slate-700 dark:text-slate-200">WhatsApp Text</strong> to
                open their chat directly.
              </p>
            </>
          ) : (
            <div className="space-y-3">
              {/* Clean WhatsApp Message Preview Card */}
              <div className="rounded-2xl bg-[#E7FFDB] dark:bg-emerald-950/60 border border-emerald-200/90 dark:border-emerald-800/70 p-4 shadow-xs">
                <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-emerald-200/70 dark:border-emerald-800/60">
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    WhatsApp Message Preview ({lang === 'hi' ? 'हिंदी' : 'English'})
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 hover:underline"
                  >
                    {copiedText ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-900 dark:text-slate-100 break-words">
                  {whatsappText}
                </pre>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed px-2">
                {employee?.mobile
                  ? `Opens directly in WhatsApp for ${empName} (${employee.mobile}).`
                  : 'Opens WhatsApp so you can pick the employee contact and send.'}
              </p>
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar (Both Image & Text Options Preserved) */}
        <div className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Primary Share Row: Image + WhatsApp Text */}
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
              onClick={() => void handleShareTextWhatsApp()}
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

          {/* Secondary Utility Row: Save PNG + Download PDF + Done */}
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
              onClick={handleDownloadPDF}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] inline-flex items-center justify-center px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold transition whitespace-nowrap"
            >
              Done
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
