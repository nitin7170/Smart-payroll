import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  MessageCircle,
  ShieldAlert,
} from 'lucide-react';
import type { Employee } from '../../types/models';
import { diffDaysISO, formatDateDDMMYYYY, formatShortDate } from '../../utils/calculations';

interface ComplianceExpiryRadarProps {
  id?: string;
  businessName?: string;
  employees: Employee[];
  todayISO: string;
  onOpenEmployee: (query: string) => void;
}

interface ComplianceAlertItem {
  employee: Employee;
  severity: 'expired' | 'expiring_soon' | 'missing_expiry' | 'missing_kyc';
  daysRemaining: number | null;
  expiryISO?: string;
  label: string;
  detail: string;
}

function buildDlReminderWhatsAppUrl(
  emp: Employee,
  item: ComplianceAlertItem,
  businessName: string
): string {
  const cleanDigits = (emp.mobile || '').replace(/\D/g, '');
  const phonePrefix =
    cleanDigits.length === 10
      ? `91${cleanDigits}`
      : cleanDigits.length >= 11
      ? cleanDigits
      : '';

  const dlNum = emp.drivingLicenseNumber?.trim() || 'Not on file';
  const expFormatted = item.expiryISO ? formatDateDDMMYYYY(item.expiryISO) : '';

  let lines: string[];
  if (item.severity === 'expired') {
    lines = [
      `*${businessName} — Driving License Renewal Alert*`,
      `Dear *${emp.fullName}*,`,
      `Your Driving License (${dlNum}) expired on *${expFormatted}* (${Math.abs(
        item.daysRemaining ?? 0
      )} days ago). Please renew it immediately and submit the updated copy at the office.`,
      ``,
      `*सूचना (Hindi):* आपका ड्राइविंग लाइसेंस (${dlNum}) दिनांक *${expFormatted}* को समाप्त हो चुका है। कृपया तुरंत नवीनीकरण (Renewal) करवाकर ऑफिस में कॉपी जमा करें।`,
    ];
  } else if (item.severity === 'expiring_soon') {
    const daysText =
      item.daysRemaining === 0 ? 'today' : `in ${item.daysRemaining} day(s)`;
    lines = [
      `*${businessName} — Driving License Expiry Reminder*`,
      `Dear *${emp.fullName}*,`,
      `Your Driving License (${dlNum}) is expiring ${daysText} on *${expFormatted}*. Please apply for renewal soon and share the renewed copy with the office.`,
      ``,
      `*सूचना (Hindi):* आपका ड्राइविंग लाइसेंस (${dlNum}) दिनांक *${expFormatted}* को समाप्त होने वाला है। कृपया समय पर नवीनीकरण करवाकर नई कॉपी ऑफिस में जमा करें।`,
    ];
  } else {
    lines = [
      `*${businessName} — Driving License Record Update*`,
      `Dear *${emp.fullName}*,`,
      `Please submit your valid Driving License copy and expiry date at the office so we can update your compliance records.`,
      ``,
      `*सूचना (Hindi):* कृपया अपना वैध ड्राइविंग लाइसेंस एवं उसकी समाप्ति तिथि (Expiry Date) ऑफिस में जमा करें।`,
    ];
  }

  const text = lines.join('\n');
  return phonePrefix
    ? `https://wa.me/${phonePrefix}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export const ComplianceExpiryRadar: React.FC<ComplianceExpiryRadarProps> = ({
  id,
  businessName = 'Jain Gases Agency',
  employees,
  todayISO,
  onOpenEmployee,
}) => {
  const [showAll, setShowAll] = useState(false);

  const radar = useMemo(() => {
    const active = employees.filter((e) => e.status === 'active');
    const alerts: ComplianceAlertItem[] = [];
    let validLicenseCount = 0;

    for (const emp of active) {
      const roleText = `${emp.designation || ''} ${emp.department || ''}`.toLowerCase();
      const isDriverRole =
        roleText.includes('driver') ||
        roleText.includes('delivery') ||
        roleText.includes('vehicle');
      const hasDLNumber = Boolean(emp.drivingLicenseNumber?.trim());
      const hasDLExpiry = Boolean(emp.drivingLicenseExpiry?.trim());

      if (hasDLExpiry && emp.drivingLicenseExpiry) {
        const expiryISO = emp.drivingLicenseExpiry.slice(0, 10);
        const daysLeft = diffDaysISO(todayISO, expiryISO);
        if (daysLeft < 0) {
          alerts.push({
            employee: emp,
            severity: 'expired',
            daysRemaining: daysLeft,
            expiryISO,
            label: `Expired ${Math.abs(daysLeft)}d ago`,
            detail: `DL ${emp.drivingLicenseNumber || '—'} · Exp ${formatShortDate(expiryISO)}`,
          });
        } else if (daysLeft <= 30) {
          alerts.push({
            employee: emp,
            severity: 'expiring_soon',
            daysRemaining: daysLeft,
            expiryISO,
            label: daysLeft === 0 ? 'Expires today' : `${daysLeft}d left`,
            detail: `DL ${emp.drivingLicenseNumber || '—'} · Exp ${formatShortDate(expiryISO)}`,
          });
        } else {
          validLicenseCount += 1;
        }
      } else if (hasDLNumber || isDriverRole) {
        alerts.push({
          employee: emp,
          severity: 'missing_expiry',
          daysRemaining: null,
          label: hasDLNumber ? 'Set DL expiry' : 'Add Driving License',
          detail: hasDLNumber
            ? `DL ${emp.drivingLicenseNumber} missing renewal date`
            : `${emp.designation || 'Driver'} · No DL on file`,
        });
      }
    }

    const kycMissingCount = active.filter(
      (e) => !e.aadhaarNumber?.trim() || !e.panNumber?.trim()
    ).length;

    const severityRank: Record<ComplianceAlertItem['severity'], number> = {
      expired: 0,
      expiring_soon: 1,
      missing_expiry: 2,
      missing_kyc: 3,
    };

    alerts.sort((a, b) => {
      if (severityRank[a.severity] !== severityRank[b.severity]) {
        return severityRank[a.severity] - severityRank[b.severity];
      }
      return (a.daysRemaining ?? 999) - (b.daysRemaining ?? 999);
    });

    const urgentCount = alerts.filter(
      (a) => a.severity === 'expired' || a.severity === 'expiring_soon'
    ).length;

    return {
      alerts,
      urgentCount,
      validLicenseCount,
      kycMissingCount,
      totalActive: active.length,
    };
  }, [employees, todayISO]);

  const visibleAlerts = showAll ? radar.alerts : radar.alerts.slice(0, 5);

  return (
    <section
      id={id}
      aria-label="Driving License and Document Expiry Radar"
      className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3 scroll-mt-20"
    >
      <div className="space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert
              className={`w-4 h-4 shrink-0 ${
                radar.urgentCount > 0 ? 'text-[#E11D48]' : 'text-[#1A85FF]'
              }`}
            />
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm sm:text-[15px] text-[#0F1F3D] dark:text-white leading-tight truncate">
                License &amp; Document Radar
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                30-day DL renewal window · {radar.validLicenseCount} valid
              </p>
            </div>
          </div>
          {radar.urgentCount > 0 && (
            <span className="shrink-0 text-xs font-extrabold text-[#BE123C] dark:text-rose-400 tabular-nums">
              {radar.urgentCount} urgent
            </span>
          )}
        </div>

        {/* Alert Rows */}
        {radar.alerts.length === 0 ? (
          <div className="py-4 flex items-center gap-2.5 text-xs text-[#117A37] dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-semibold">
              All tracked driving licenses are valid beyond the next 30 days.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleAlerts.map((item) => {
              const waUrl = buildDlReminderWhatsAppUrl(
                item.employee,
                item,
                businessName
              );
              return (
                <div
                  key={`${item.employee.id}_${item.severity}`}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenEmployee(
                        item.employee.employeeCode || item.employee.fullName
                      )
                    }
                    className="flex items-center gap-2 min-w-0 flex-1 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-1 -mx-1 py-1 transition-colors"
                  >
                    <AlertCircle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        item.severity === 'expired'
                          ? 'text-[#E11D48]'
                          : item.severity === 'expiring_soon'
                          ? 'text-[#D97706]'
                          : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-[#0F1F3D] dark:text-white truncate">
                          {item.employee.fullName}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold tabular-nums shrink-0 ${
                            item.severity === 'expired'
                              ? 'text-[#BE123C] dark:text-rose-400'
                              : item.severity === 'expiring_soon'
                              ? 'text-[#B45309] dark:text-amber-400'
                              : 'text-[#1A85FF] dark:text-blue-400'
                          }`}
                        >
                          · {item.label}
                        </span>
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                        {item.detail}
                      </div>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>

                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Send WhatsApp DL renewal reminder to ${item.employee.fullName}`}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">Remind</span>
                  </a>
                </div>
              );
            })}
          </div>
        )}

        {radar.alerts.length > 5 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="w-full pt-1 text-center text-[11px] font-bold text-[#1A85FF] hover:underline"
          >
            {showAll
              ? 'Show top 5 only'
              : `Show all ${radar.alerts.length} alerts`}
          </button>
        )}
      </div>

      {/* Footer KYC Note */}
      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
        <span>
          {radar.kycMissingCount > 0
            ? `${radar.kycMissingCount} of ${radar.totalActive} staff missing Aadhaar or PAN`
            : `All ${radar.totalActive} active staff have Aadhaar & PAN on file`}
        </span>
        <button
          type="button"
          onClick={() => onOpenEmployee('')}
          className="font-bold text-[#1A85FF] hover:underline shrink-0"
        >
          Manage Docs
        </button>
      </div>
    </section>
  );
};
