import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  QrCode,
  Save,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Employee } from '../../types/models';
import { formatINR } from '../../utils/calculations';
import {
  buildUpiPaymentUri,
  generateUpiQrDataUrl,
  isValidUpiId,
  normalizeUpiId,
} from '../../utils/upi';

interface UpiPayPanelProps {
  employee: Employee | undefined;
  payeeName: string;
  amount: number;
  note: string;
  transactionRef?: string;
  compact?: boolean;
  onUpiLaunched?: () => void;
}

export const UpiPayPanel: React.FC<UpiPayPanelProps> = ({
  employee,
  payeeName,
  amount,
  note,
  transactionRef,
  compact = false,
  onUpiLaunched,
}) => {
  const { saveEmployee, can, notify } = useApp();

  const savedUpiId = normalizeUpiId(employee?.upiId);
  const [upiInput, setUpiInput] = useState<string>(savedUpiId);
  const [editingUpi, setEditingUpi] = useState<boolean>(!savedUpiId);
  const [savingUpi, setSavingUpi] = useState<boolean>(false);
  const [showQr, setShowQr] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  // Sync if user switches employee (e.g. inside Pay Advance modal)
  useEffect(() => {
    const next = normalizeUpiId(employee?.upiId);
    setUpiInput(next);
    setEditingUpi(!next);
    setShowQr(false);
  }, [employee?.id, employee?.upiId]);

  const activeUpiId = normalizeUpiId(upiInput);
  const upiValid = isValidUpiId(activeUpiId);

  const upiUri = useMemo(() => {
    if (!upiValid) return '';
    return buildUpiPaymentUri({
      upiId: activeUpiId,
      payeeName: employee?.fullName || payeeName,
      amount,
      note,
      transactionRef,
    });
  }, [upiValid, activeUpiId, employee?.fullName, payeeName, amount, note, transactionRef]);

  useEffect(() => {
    let active = true;
    if (!showQr || !upiUri) {
      setQrDataUrl('');
      return;
    }
    void generateUpiQrDataUrl(upiUri)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [showQr, upiUri]);

  const handleSaveEmployeeUpi = async () => {
    if (!employee || !upiValid) {
      notify('Enter a valid UPI ID (example: name@okaxis or 9876543210@ybl).', 'error');
      return;
    }
    setSavingUpi(true);
    try {
      await saveEmployee(
        {
          ...employee,
          upiId: activeUpiId,
          clientUpdatedAt: Date.now(),
        },
        false
      );
      setEditingUpi(false);
      notify(`Saved UPI ID ${activeUpiId} for ${employee.fullName}.`);
    } finally {
      setSavingUpi(false);
    }
  };

  const handleCopyUpi = async () => {
    if (!activeUpiId) return;
    try {
      await navigator.clipboard.writeText(activeUpiId);
      setCopied(true);
      notify(`Copied UPI ID: ${activeUpiId}`, 'info');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Unable to copy automatically. Select the UPI ID to copy.', 'info');
    }
  };

  const canSaveToProfile = Boolean(employee && can('manage_employees'));

  return (
    <div
      className={`rounded-2xl bg-gradient-to-br from-[#EEF6FF] via-[#F5FAFF] to-[#E6F8EE] dark:from-blue-950/50 dark:via-slate-800/80 dark:to-emerald-950/40 border border-blue-200/80 dark:border-blue-800/70 ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#1A85FF] to-[#16A34A] text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Smartphone className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-extrabold text-xs text-slate-900 dark:text-white leading-tight">
              Direct UPI Online Pay
            </div>
            <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
              GPay · PhonePe · Paytm · BHIM · Scan QR
            </div>
          </div>
        </div>

        {savedUpiId && !editingUpi && (
          <button
            type="button"
            onClick={() => setEditingUpi(true)}
            className="text-[11px] font-bold text-[#0062E6] dark:text-sky-400 hover:underline shrink-0"
          >
            Change UPI
          </button>
        )}
      </div>

      {/* Employee UPI ID Input or Saved Display */}
      {editingUpi ? (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
            Employee UPI ID (VPA)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={upiInput}
              maxLength={100}
              onChange={(e) => setUpiInput(e.target.value)}
              placeholder="e.g., 9876543210@ybl or name@okaxis"
              className="flex-1 min-w-0 px-3 py-2 font-mono text-xs border border-blue-200 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-[#0062E6] outline-none"
            />
            {canSaveToProfile && (
              <button
                type="button"
                disabled={!upiValid || savingUpi}
                onClick={() => void handleSaveEmployeeUpi()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#0062E6] hover:bg-[#0052CC] disabled:opacity-45 text-white text-[11px] font-bold shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingUpi ? 'Saving' : 'Save'}</span>
              </button>
            )}
          </div>
          {activeUpiId && !upiValid && (
            <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              Format should look like <span className="font-mono">username@bank</span> (e.g.,{' '}
              <span className="font-mono">9876543210@ybl</span>)
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-blue-100 dark:border-slate-700">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-slate-400">Saved Employee UPI ID</div>
            <div className="font-mono font-bold text-xs text-slate-900 dark:text-white truncate">
              {activeUpiId}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyUpi()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      )}

      {/* Action Buttons: Open UPI App + Show QR */}
      {upiValid && amount > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-12 gap-2">
            <a
              href={upiUri}
              onClick={() => onUpiLaunched?.()}
              className="col-span-8 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#1A85FF] to-[#0062E6] hover:opacity-95 active:scale-[0.99] transition-all text-white font-display font-extrabold text-xs shadow-[0_4px_12px_rgba(0,98,230,0.28)]"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Pay {formatINR(amount)} via UPI</span>
            </a>

            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              className={`col-span-4 inline-flex items-center justify-center gap-1 px-2.5 py-2.5 rounded-xl border text-xs font-bold transition-colors ${
                showQr
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                  : 'bg-white dark:bg-slate-900 border-blue-200 dark:border-slate-700 text-[#0062E6] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" />
              <span>{showQr ? 'Hide QR' : 'Scan QR'}</span>
            </button>
          </div>

          {/* Scannable UPI QR Code */}
          {showQr && qrDataUrl && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 flex flex-col items-center text-center gap-1.5">
              <img
                src={qrDataUrl}
                alt={`UPI QR code for ${employee?.fullName || payeeName}`}
                className="w-44 h-44 rounded-xl border border-slate-100"
              />
              <div className="font-display font-extrabold text-sm text-slate-900 dark:text-white tabular-nums">
                {formatINR(amount)} → {employee?.fullName || payeeName}
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {activeUpiId}
              </div>
              <div className="text-[10px] text-slate-400">
                Scan with GPay, PhonePe, Paytm or any UPI app — amount is pre-filled
              </div>
            </div>
          )}

          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-snug">
            After paying in your UPI app, paste the 12-digit <strong>UPI Ref / UTR</strong> below and confirm to save the payment receipt.
          </p>
        </div>
      )}
    </div>
  );
};
