import React, { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import type { Employee } from '../../types/models';
import { diffDaysISO, formatShortDate } from '../../utils/calculations';

interface ComplianceExpiryRadarProps {
  employees: Employee[];
  todayISO: string;
  onOpenEmployee: (query: string) => void;
}

interface ComplianceAlertItem {
  employee: Employee;
  severity: 'expired' | 'expiring_soon' | 'missing_expiry' | 'missing_kyc';
  daysRemaining: number | null;
  label: string;
  detail: string;
}

export const ComplianceExpiryRadar: React.FC<ComplianceExpiryRadarProps> = ({
  employees,
  todayISO,
  onOpenEmployee,
}) => {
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
            label: `Expired ${Math.abs(daysLeft)}d ago`,
            detail: `DL ${emp.drivingLicenseNumber || ''} · Exp ${formatShortDate(expiryISO)}`,
          });
        } else if (daysLeft <= 30) {
          alerts.push({
            employee: emp,
            severity: 'expiring_soon',
            daysRemaining: daysLeft,
            label: daysLeft === 0 ? 'Expires today' : `${daysLeft}d left`,
            detail: `DL ${emp.drivingLicenseNumber || ''} · Exp ${formatShortDate(expiryISO)}`,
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

  return (
    <section
      aria-label="Driving License and Document Expiry Radar"
      className="bg-white dark:bg-slate-900 border border-[#E3ECF8] dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-[0_4px_16px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3"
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
            {radar.alerts.slice(0, 5).map((item) => (
              <button
                key={`${item.employee.id}_${item.severity}`}
                type="button"
                onClick={() =>
                  onOpenEmployee(item.employee.employeeCode || item.employee.fullName)
                }
                className="w-full py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 rounded-lg px-1 -mx-1 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle
                    className={`w-3.5 h-3.5 shrink-0 ${
                      item.severity === 'expired'
                        ? 'text-[#E11D48]'
                        : item.severity === 'expiring_soon'
                        ? 'text-[#D97706]'
                        : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0F1F3D] dark:text-white truncate">
                      {item.employee.fullName}
                    </div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {item.detail}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`text-[11px] font-extrabold tabular-nums ${
                      item.severity === 'expired'
                        ? 'text-[#BE123C] dark:text-rose-400'
                        : item.severity === 'expiring_soon'
                        ? 'text-[#B45309] dark:text-amber-400'
                        : 'text-[#1A85FF] dark:text-blue-400'
                    }`}
                  >
                    {item.label}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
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
