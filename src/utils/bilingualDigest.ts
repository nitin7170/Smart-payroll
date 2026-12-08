import type {
  BusinessSettings,
  Employee,
  PayrollRecord,
  SalaryAdvance,
} from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRPlain,
  getPayrollPeriodLabel,
} from './calculations';

export type DigestLanguage = 'en' | 'hi';

export interface SalaryDigestParams {
  payroll: PayrollRecord;
  employee: Employee | undefined;
  settings: BusinessSettings;
  advances?: SalaryAdvance[];
  previousMonthBalance?: number; // >0 = previous due to pay employee, <0 = extra paid to recover
  lang: DigestLanguage;
}

function getPeriodAdvances(
  payroll: PayrollRecord,
  advances: SalaryAdvance[] = []
): SalaryAdvance[] {
  return advances
    .filter((a) => {
      if (a.employeeId !== payroll.employeeId) return false;
      if (a.approvalStatus === 'rejected') return false;
      if (payroll.payrollStartDate && payroll.payrollEndDate) {
        const assignedHere =
          Boolean(a.targetPayrollEndDate) &&
          a.targetPayrollEndDate === payroll.payrollEndDate &&
          (!a.targetPayrollStartDate || a.targetPayrollStartDate === payroll.payrollStartDate);
        if (assignedHere) return true;
        if (a.advanceDate) {
          return (
            a.advanceDate >= payroll.payrollStartDate &&
            a.advanceDate <= payroll.payrollEndDate
          );
        }
      }
      return a.advanceDate?.startsWith(payroll.month);
    })
    .sort((a, b) => a.advanceDate.localeCompare(b.advanceDate));
}

function formatStatusLabel(status: PayrollRecord['status'], lang: DigestLanguage): string {
  if (lang === 'hi') {
    switch (status) {
      case 'paid':
        return 'भुगतान पूर्ण (Paid)';
      case 'partially_paid':
        return 'आंशिक भुगतान (Partially Paid)';
      case 'approved':
      case 'payment_pending':
        return 'भुगतान शेष (Pending)';
      case 'under_review':
        return 'समीक्षा में (Under Review)';
      default:
        return 'ड्राफ्ट (Draft)';
    }
  }
  return status.replace(/_/g, ' ').toUpperCase();
}

export function buildBilingualSalaryDigestText(params: SalaryDigestParams): string {
  const { payroll, employee, settings, advances = [], previousMonthBalance = 0, lang } = params;
  const periodLabel = getPayrollPeriodLabel(payroll);
  const empName = employee?.fullName || payroll.employeeName;
  const empCode = employee?.employeeCode || payroll.employeeId;
  const periodAdvances = getPeriodAdvances(payroll, advances);
  const adjustedNet = Math.round((payroll.netSalary + previousMonthBalance) * 100) / 100;

  if (lang === 'hi') {
    const lines: string[] = [
      `*${settings.businessName}*`,
      `वेतन एवं उपस्थिति सारांश (Salary Digest)`,
      `━━━━━━━━━━━━━━━━━━`,
      `कर्मचारी: *${empName}* (${empCode})`,
      `अवधि: ${periodLabel}`,
      `स्थिति: ${formatStatusLabel(payroll.status, 'hi')}`,
      ``,
      `*उपस्थिति विवरण (Attendance):*`,
      `• कुल दिन: ${payroll.totalDaysInMonth} | देय दिन: ${payroll.payableWorkingDays}`,
      `• उपस्थित: ${payroll.presentDays} | हाफ-डे: ${payroll.halfDays} | अनुपस्थित: ${payroll.absentDays}`,
      `• पेड लीव: ${payroll.paidLeaveDays}${payroll.medicalLeaveDays ? ` | मेडिकल: ${payroll.medicalLeaveDays}` : ''} | साप्ताहिक अवकाश/छुट्टी: ${payroll.weeklyOffDays + payroll.holidayDays}`,
    ];

    if (payroll.overtimeHours > 0) {
      lines.push(`• ओवरटाइम: ${payroll.overtimeHours} घंटे (${formatINR(payroll.overtimePay)})`);
    }

    lines.push(
      ``,
      `*वेतन गणना (Salary Breakdown):*`,
      `• कुल कमाई (Gross): ${formatINR(payroll.grossEarnings)}`
    );

    if (payroll.bonus > 0) {
      lines.push(`  (इसमें बोनस शामिल: ${formatINR(payroll.bonus)})`);
    }
    if (payroll.allowances > 0) {
      lines.push(`  (भत्ते / Allowances: ${formatINR(payroll.allowances)})`);
    }
    if ((payroll.pfEmployeeDeduction || 0) > 0) {
      lines.push(`• PF कटौती (EPF): −${formatINR(payroll.pfEmployeeDeduction || 0)}`);
    }
    if ((payroll.esiEmployeeDeduction || 0) > 0) {
      lines.push(`• ESI कटौती (ESIC): −${formatINR(payroll.esiEmployeeDeduction || 0)}`);
    }
    if (payroll.advanceRecovery > 0) {
      lines.push(`• एडवांस कटौती: −${formatINR(payroll.advanceRecovery)}`);
    }
    if (payroll.unpaidLeaveDeduction > 0) {
      lines.push(`• अनुपस्थिति / लीव कटौती: −${formatINR(payroll.unpaidLeaveDeduction)}`);
    }
    if (payroll.otherDeductions > 0) {
      lines.push(`• अन्य कटौती: −${formatINR(payroll.otherDeductions)}`);
    }

    if (periodAdvances.length > 0) {
      lines.push(``, `*इस अवधि में दिए गए एडवांस (Datewise):*`);
      periodAdvances.forEach((adv) => {
        lines.push(
          `• ${formatDateDDMMYYYY(adv.advanceDate)}: ${formatINR(adv.amount)} (${adv.reason || 'एडवांस'})`
        );
      });
    }

    if (previousMonthBalance !== 0) {
      lines.push(
        ``,
        previousMonthBalance > 0
          ? `• पिछले महीने का बकाया (जोड़ें): +${formatINR(previousMonthBalance)}`
          : `• पिछले महीने का अतिरिक्त भुगतान (घटाएं): −${formatINR(Math.abs(previousMonthBalance))}`
      );
    }

    lines.push(
      ``,
      `━━━━━━━━━━━━━━━━━━`,
      adjustedNet < 0
        ? `*अतिरिक्त दिया गया (वसूली शेष): ${formatINR(Math.abs(adjustedNet))}*`
        : `*कुल देय शुद्ध वेतन (Net Payable): ${formatINR(adjustedNet)}*`,
      `धन्यवाद — ${settings.businessName}`
    );

    return lines.join('\n');
  }

  // English Digest
  const lines: string[] = [
    `*${settings.businessName}*`,
    `Monthly Salary & Attendance Digest`,
    `━━━━━━━━━━━━━━━━━━`,
    `Employee: *${empName}* (${empCode})`,
    `Pay Period: ${periodLabel}`,
    `Status: ${formatStatusLabel(payroll.status, 'en')}`,
    ``,
    `*Attendance Summary:*`,
    `• Total Days: ${payroll.totalDaysInMonth} | Payable Days: ${payroll.payableWorkingDays}`,
    `• Present: ${payroll.presentDays} | Half Day: ${payroll.halfDays} | Absent: ${payroll.absentDays}`,
    `• Paid Leave: ${payroll.paidLeaveDays}${payroll.medicalLeaveDays ? ` | Medical: ${payroll.medicalLeaveDays}` : ''} | Off/Holiday: ${payroll.weeklyOffDays + payroll.holidayDays}`,
  ];

  if (payroll.overtimeHours > 0) {
    lines.push(`• Overtime: ${payroll.overtimeHours} hrs (${formatINR(payroll.overtimePay)})`);
  }

  lines.push(
    ``,
    `*Salary Breakdown:*`,
    `• Gross Earnings: ${formatINR(payroll.grossEarnings)}`
  );

  if (payroll.bonus > 0) {
    lines.push(`  (Includes Bonus: ${formatINR(payroll.bonus)})`);
  }
  if (payroll.allowances > 0) {
    lines.push(`  (Allowances: ${formatINR(payroll.allowances)})`);
  }
  if ((payroll.pfEmployeeDeduction || 0) > 0) {
    lines.push(`• Employee PF (EPF): −${formatINR(payroll.pfEmployeeDeduction || 0)}`);
  }
  if ((payroll.esiEmployeeDeduction || 0) > 0) {
    lines.push(`• Employee ESI (ESIC): −${formatINR(payroll.esiEmployeeDeduction || 0)}`);
  }
  if (payroll.advanceRecovery > 0) {
    lines.push(`• Advance Deduction: −${formatINR(payroll.advanceRecovery)}`);
  }
  if (payroll.unpaidLeaveDeduction > 0) {
    lines.push(`• Absent / Leave Deduction: −${formatINR(payroll.unpaidLeaveDeduction)}`);
  }
  if (payroll.otherDeductions > 0) {
    lines.push(`• Other Deductions: −${formatINR(payroll.otherDeductions)}`);
  }

  if (periodAdvances.length > 0) {
    lines.push(``, `*Datewise Advances Given (This Period):*`);
    periodAdvances.forEach((adv) => {
      const prevTag = adv.adjustedInPreviousMonth ? ' [Adjusted in Prev Month]' : '';
      lines.push(
        `• ${formatDateDDMMYYYY(adv.advanceDate)}: ${formatINR(adv.amount)} (${adv.reason || 'Advance'})${prevTag}`
      );
    });
  }

  if (previousMonthBalance !== 0) {
    lines.push(
      ``,
      previousMonthBalance > 0
        ? `• Previous Month Balance Due: +${formatINR(previousMonthBalance)}`
        : `• Previous Month Extra Paid: −${formatINR(Math.abs(previousMonthBalance))}`
    );
  }

  lines.push(
    ``,
    `━━━━━━━━━━━━━━━━━━`,
    adjustedNet < 0
      ? `*Extra Paid (To Recover): ${formatINR(Math.abs(adjustedNet))}*`
      : `*Net Payable Salary: ${formatINR(adjustedNet)}*`,
    `Regards — ${settings.businessName}`
  );

  return lines.join('\n');
}

export async function shareTextToWhatsAppOrDevice(params: {
  title: string;
  text: string;
  mobile?: string;
}): Promise<'shared' | 'whatsapp' | 'copied'> {
  const { title, text, mobile } = params;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch {
      // Fall through to WhatsApp link or clipboard
    }
  }

  const cleanDigits = (mobile || '').replace(/\D/g, '');
  const phonePrefix =
    cleanDigits.length === 10
      ? `91${cleanDigits}`
      : cleanDigits.length >= 11
      ? cleanDigits
      : '';
  const waUrl = phonePrefix
    ? `https://wa.me/${phonePrefix}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  try {
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return 'whatsapp';
  } catch {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    return 'copied';
  }
}

export async function shareBilingualSalaryDigest(
  params: SalaryDigestParams
): Promise<'shared' | 'whatsapp' | 'copied'> {
  const text = buildBilingualSalaryDigestText(params);
  const empName = params.employee?.fullName || params.payroll.employeeName;
  const title =
    params.lang === 'hi'
      ? `वेतन पर्ची — ${empName}`
      : `Salary Payslip — ${empName}`;
  return shareTextToWhatsAppOrDevice({
    title,
    text,
    mobile: params.employee?.mobile,
  });
}

export function buildBilingualAdvanceText(params: {
  advance: SalaryAdvance;
  employee: Employee | undefined;
  settings: BusinessSettings;
  lang: DigestLanguage;
}): string {
  const { advance, employee, settings, lang } = params;
  const empName = employee?.fullName || advance.employeeName;
  const empCode = employee?.employeeCode || advance.employeeId;

  if (lang === 'hi') {
    const statusText = advance.status === 'settled' ? 'पूर्ण चुकता (Settled)' : 'सक्रिय (Active)';
    return [
      `*${settings.businessName}*`,
      `वेतन एडवांस रसीद (Advance Receipt)`,
      `━━━━━━━━━━━━━━━━━━`,
      `कर्मचारी: *${empName}* (${empCode})`,
      `दिनांक: ${formatDateDDMMYYYY(advance.advanceDate)}`,
      ...(advance.adjustedInPreviousMonth && advance.targetPayrollLabel
        ? [`वेतन अवधि: पिछले महीने में समायोजित (${advance.targetPayrollLabel})`]
        : []),
      `कारण: ${advance.reason || 'वेतन एडवांस'}`,
      `दिया गया एडवांस: *${formatINR(advance.amount)}*`,
      `वसूल राशि: ${formatINR(advance.recoveredAmount)}`,
      `बकाया राशि: *${formatINR(advance.outstandingBalance)}*`,
      `स्थिति: ${statusText}`,
      `रसीद क्र.: ${advance.id}`,
    ].join('\n');
  }

  const statusText = advance.status === 'settled' ? 'Completed / Settled' : 'Active';
  return [
    `*${settings.businessName}*`,
    `Salary Advance Receipt`,
    `━━━━━━━━━━━━━━━━━━`,
    `Employee: *${empName}* (${empCode})`,
    `Date: ${formatDateDDMMYYYY(advance.advanceDate)}`,
    ...(advance.adjustedInPreviousMonth && advance.targetPayrollLabel
      ? [`Salary Cycle: Adjusted in Prev Month (${advance.targetPayrollLabel})`]
      : []),
    `Reason: ${advance.reason || 'Salary Advance'}`,
    `Advance Paid: *${formatINRPlain(advance.amount)}*`,
    `Recovered: ${formatINRPlain(advance.recoveredAmount)}`,
    `Outstanding: *${formatINRPlain(advance.outstandingBalance)}*`,
    `Status: ${statusText}`,
    `Ref: ${advance.id}`,
  ].join('\n');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Native browser print via hidden iframe so Devanagari Hindi text renders crisply without window.open popups
export function printBilingualPayslip(params: SalaryDigestParams): void {
  const { payroll, employee, settings, advances = [], previousMonthBalance = 0, lang } = params;
  const isHi = lang === 'hi';
  const empName = employee?.fullName || payroll.employeeName;
  const empCode = employee?.employeeCode || payroll.employeeId;
  const periodLabel = getPayrollPeriodLabel(payroll);
  const periodAdvances = getPeriodAdvances(payroll, advances);
  const adjustedNet = Math.round((payroll.netSalary + previousMonthBalance) * 100) / 100;
  const effectiveLogoUrl = (settings.payslipLogoUrl || settings.businessLogoUrl || '').trim();
  const effectiveAddress = (settings.payslipAddress || settings.officeAddress || '').trim();
  const showBankDetails = settings.payslipShowBankDetails !== false;
  const hasCompanyBank =
    showBankDetails &&
    Boolean(
      settings.payslipBankName?.trim() ||
        settings.payslipBankAccountNumber?.trim() ||
        settings.payslipBankIfsc?.trim() ||
        settings.payslipBankBranch?.trim()
    );

  const html = `<!doctype html>
<html lang="${isHi ? 'hi' : 'en'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(isHi ? `वेतन पर्ची - ${empName}` : `Payslip - ${empName}`)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Noto Sans Devanagari', 'Segoe UI', system-ui, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; }
    .sheet { max-width: 720px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 14px; overflow: hidden; }
    .header { background: #0b192c; color: #fff; padding: 20px 24px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 4px solid #16a34a; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; background: #fff; flex-shrink: 0; }
    .header h1 { margin: 0; font-size: 18px; letter-spacing: 0.02em; }
    .header p { margin: 4px 0 0; font-size: 12px; color: #cbd5e1; }
    .header .right { text-align: right; flex-shrink: 0; }
    .body { padding: 20px 24px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px 20px; font-size: 12px; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid #e2e8f0; }
    .row { display: flex; justify-content: space-between; gap: 8px; }
    .lbl { color: #64748b; }
    .val { font-weight: 700; text-align: right; }
    .att { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 16px; }
    .att-cell { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 6px; text-align: center; background: #f8fafc; }
    .att-cell .k { font-size: 10px; color: #64748b; }
    .att-cell .v { font-size: 15px; font-weight: 800; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 14px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .net-box { background: ${adjustedNet < 0 ? '#fff1f2' : '#ecfdf5'}; border: 1.5px solid ${adjustedNet < 0 ? '#e11d48' : '#16a34a'}; border-radius: 10px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; }
    .net-box .t { font-size: 12px; font-weight: 700; color: ${adjustedNet < 0 ? '#9f1239' : '#065f46'}; }
    .net-box .amt { font-size: 22px; font-weight: 800; color: ${adjustedNet < 0 ? '#be123c' : '#047857'}; font-variant-numeric: tabular-nums; }
    .bank-box { margin-top: 12px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; background: #f8fafc; font-size: 11px; }
    .bank-box h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
    .bank-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 16px; }
    .sigs { display: flex; justify-content: space-between; margin-top: 38px; font-size: 11px; color: #64748b; }
    .sig-line { width: 180px; border-top: 1px solid #94a3b8; padding-top: 6px; text-align: center; }
    @media print { body { padding: 0; } .sheet { border: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        ${effectiveLogoUrl && effectiveLogoUrl.startsWith('data:image/') ? `<img src="${escapeHtml(effectiveLogoUrl)}" alt="Logo" />` : ''}
        <div>
          <h1>${escapeHtml(settings.businessName)}</h1>
          <p>${escapeHtml(effectiveAddress)}</p>
        </div>
      </div>
      <div class="right">
        <h1>${isHi ? 'वेतन पर्ची (PAYSLIP)' : 'SALARY PAYSLIP'}</h1>
        <p>${escapeHtml(periodLabel)}</p>
        <p>${escapeHtml(formatStatusLabel(payroll.status, lang))}</p>
      </div>
    </div>
    <div class="body">
      <div class="grid">
        <div class="row"><span class="lbl">${isHi ? 'कर्मचारी का नाम' : 'Employee Name'}</span><span class="val">${escapeHtml(empName)}</span></div>
        <div class="row"><span class="lbl">${isHi ? 'कर्मचारी आईडी' : 'Employee ID'}</span><span class="val">${escapeHtml(empCode)}</span></div>
        <div class="row"><span class="lbl">${isHi ? 'पद / विभाग' : 'Role / Dept'}</span><span class="val">${escapeHtml(`${payroll.designation || employee?.designation || '—'} · ${payroll.department || employee?.department || '—'}`)}</span></div>
        <div class="row"><span class="lbl">${isHi ? 'मोबाइल नंबर' : 'Mobile'}</span><span class="val">${escapeHtml(employee?.mobile || '—')}</span></div>
        ${
          showBankDetails && (employee?.bankName || employee?.bankAccountNumber || employee?.upiId)
            ? `<div class="row"><span class="lbl">${isHi ? 'बैंक' : 'Employee Bank'}</span><span class="val">${escapeHtml(employee?.bankName || '—')}</span></div>
               <div class="row"><span class="lbl">${isHi ? 'खाता / UPI' : 'Account / UPI'}</span><span class="val">${escapeHtml(employee?.bankAccountNumber ? `${employee.bankAccountNumber}${employee.bankIfsc ? ` (${employee.bankIfsc})` : ''}` : employee?.upiId || '—')}</span></div>`
            : ''
        }
        ${
          employee?.uanNumber?.trim() || employee?.esicNumber?.trim()
            ? `<div class="row"><span class="lbl">${isHi ? 'EPF UAN नंबर' : 'EPF UAN No.'}</span><span class="val">${escapeHtml(employee?.uanNumber?.trim() || '—')}</span></div>
               <div class="row"><span class="lbl">${isHi ? 'ESIC IP नंबर' : 'ESIC IP No.'}</span><span class="val">${escapeHtml(employee?.esicNumber?.trim() || '—')}</span></div>`
            : ''
        }
      </div>

      <div class="att">
        <div class="att-cell"><div class="k">${isHi ? 'कुल दिन' : 'Total'}</div><div class="v">${payroll.totalDaysInMonth}</div></div>
        <div class="att-cell"><div class="k">${isHi ? 'उपस्थित' : 'Present'}</div><div class="v">${payroll.presentDays}</div></div>
        <div class="att-cell"><div class="k">${isHi ? 'हाफ-डे' : 'Half Day'}</div><div class="v">${payroll.halfDays}</div></div>
        <div class="att-cell"><div class="k">${isHi ? 'अनुपस्थित' : 'Absent'}</div><div class="v">${payroll.absentDays}</div></div>
        <div class="att-cell"><div class="k">${isHi ? 'लीव/अवकाश' : 'Leave/Off'}</div><div class="v">${payroll.paidLeaveDays + (payroll.medicalLeaveDays || 0) + payroll.weeklyOffDays + payroll.holidayDays}</div></div>
        <div class="att-cell"><div class="k">${isHi ? 'ओवरटाइम' : 'OT Hrs'}</div><div class="v">${payroll.overtimeHours}</div></div>
      </div>

      <table>
        <thead>
          <tr>
            <th>${isHi ? 'कमाई (Earnings)' : 'Earnings'}</th>
            <th class="num">${isHi ? 'राशि' : 'Amount'}</th>
            <th>${isHi ? 'कटौती (Deductions)' : 'Deductions'}</th>
            <th class="num">${isHi ? 'राशि' : 'Amount'}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${isHi ? `अर्जित मूल वेतन (${payroll.payableWorkingDays} दिन)` : `Earned Basic (${payroll.payableWorkingDays} days)`}</td>
            <td class="num">${escapeHtml(formatINR(payroll.monthlyBasicSalary))}</td>
            <td>${isHi ? 'एडवांस कटौती' : 'Advance Recovery'}</td>
            <td class="num">${escapeHtml(formatINR(payroll.advanceRecovery || 0))}</td>
          </tr>
          <tr>
            <td>${isHi ? `ओवरटाइम (${payroll.overtimeHours} घंटे)` : `Overtime (${payroll.overtimeHours} hrs)`}</td>
            <td class="num">${escapeHtml(formatINR(payroll.overtimePay || 0))}</td>
            <td>${isHi ? 'अनुपस्थिति / लीव कटौती' : 'Absent / Leave Deduction'}</td>
            <td class="num">${escapeHtml(formatINR(payroll.unpaidLeaveDeduction || 0))}</td>
          </tr>
          <tr>
            <td>${isHi ? 'भत्ते एवं बोनस (Allowances + Bonus)' : 'Allowances & Bonus'}</td>
            <td class="num">${escapeHtml(formatINR((payroll.allowances || 0) + (payroll.bonus || 0)))}</td>
            <td>${isHi ? 'अन्य कटौती' : 'Other Deductions'}</td>
            <td class="num">${escapeHtml(formatINR(payroll.otherDeductions || 0))}</td>
          </tr>
          ${
            (payroll.pfEmployeeDeduction || 0) > 0 || (payroll.esiEmployeeDeduction || 0) > 0
              ? `<tr>
                  <td>${(payroll.pfEmployeeDeduction || 0) > 0 ? (isHi ? 'नियोक्ता PF अंशदान (जानकारी हेतु)' : 'Employer PF Share (Info)') : '—'}</td>
                  <td class="num">${(payroll.pfEmployerContribution || 0) > 0 ? escapeHtml(formatINR(payroll.pfEmployerContribution || 0)) : '—'}</td>
                  <td>${isHi ? 'कर्मचारी PF कटौती (EPF)' : 'Employee PF (EPF)'}</td>
                  <td class="num">${escapeHtml(formatINR(payroll.pfEmployeeDeduction || 0))}</td>
                </tr>
                ${
                  (payroll.esiEmployeeDeduction || 0) > 0 || (payroll.esiEmployerContribution || 0) > 0
                    ? `<tr>
                        <td>${isHi ? 'नियोक्ता ESI अंशदान (जानकारी हेतु)' : 'Employer ESI Share (Info)'}</td>
                        <td class="num">${escapeHtml(formatINR(payroll.esiEmployerContribution || 0))}</td>
                        <td>${isHi ? 'कर्मचारी ESI कटौती (ESIC)' : 'Employee ESI (ESIC)'}</td>
                        <td class="num">${escapeHtml(formatINR(payroll.esiEmployeeDeduction || 0))}</td>
                      </tr>`
                    : ''
                }`
              : ''
          }
          <tr>
            <th>${isHi ? 'कुल कमाई (Gross)' : 'Gross Earnings'}</th>
            <th class="num">${escapeHtml(formatINR(payroll.grossEarnings))}</th>
            <th>${isHi ? 'कुल कटौती' : 'Total Deductions'}</th>
            <th class="num">${escapeHtml(formatINR(payroll.totalDeductions))}</th>
          </tr>
        </tbody>
      </table>

      ${
        periodAdvances.length > 0
          ? `<table>
        <thead>
          <tr>
            <th colspan="3">${isHi ? 'इस अवधि में दिए गए एडवांस (तिथि अनुसार)' : 'Datewise Advances Given (This Period)'}</th>
          </tr>
          <tr>
            <th>${isHi ? 'दिनांक' : 'Date'}</th>
            <th>${isHi ? 'विवरण / कारण' : 'Reason'}</th>
            <th class="num">${isHi ? 'राशि' : 'Amount'}</th>
          </tr>
        </thead>
        <tbody>
          ${periodAdvances
            .map(
              (a) =>
                `<tr><td>${escapeHtml(formatDateDDMMYYYY(a.advanceDate))}</td><td>${escapeHtml(a.reason || (isHi ? 'वेतन एडवांस' : 'Salary Advance'))}</td><td class="num">${escapeHtml(formatINR(a.amount))}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>`
          : ''
      }

      ${
        previousMonthBalance !== 0
          ? `<p style="font-size:12px;margin:0 0 12px;font-weight:700;color:${previousMonthBalance > 0 ? '#0f766e' : '#be123c'};">
              ${
                isHi
                  ? previousMonthBalance > 0
                    ? `पिछले महीने का बकाया (जोड़ें): +${escapeHtml(formatINR(previousMonthBalance))}`
                    : `पिछले महीने का अतिरिक्त भुगतान (घटाएं): −${escapeHtml(formatINR(Math.abs(previousMonthBalance)))}`
                  : previousMonthBalance > 0
                  ? `Previous Month Balance Due: +${escapeHtml(formatINR(previousMonthBalance))}`
                  : `Previous Month Extra Paid: −${escapeHtml(formatINR(Math.abs(previousMonthBalance)))}`
              }
            </p>`
          : ''
      }

      <div class="net-box">
        <div class="t">
          ${
            adjustedNet < 0
              ? isHi
                ? 'अतिरिक्त भुगतान (कर्मचारी से वसूली योग्य)'
                : 'EXTRA PAID (TO RECOVER)'
              : isHi
              ? 'कुल देय शुद्ध वेतन (NET PAYABLE)'
              : 'NET PAYABLE SALARY'
          }
        </div>
        <div class="amt">${escapeHtml(formatINR(Math.abs(adjustedNet)))}</div>
      </div>

      ${
        hasCompanyBank
          ? `<div class="bank-box">
              <h3>${isHi ? 'कंपनी / भुगतान बैंक विवरण (Employer Bank Details)' : 'Employer / Disbursing Bank Details'}</h3>
              <div class="bank-grid">
                <div class="row"><span class="lbl">${isHi ? 'बैंक का नाम' : 'Bank Name'}</span><span class="val">${escapeHtml(settings.payslipBankName?.trim() || '—')}</span></div>
                <div class="row"><span class="lbl">${isHi ? 'खाता संख्या' : 'Account No.'}</span><span class="val">${escapeHtml(settings.payslipBankAccountNumber?.trim() || '—')}</span></div>
                <div class="row"><span class="lbl">IFSC</span><span class="val">${escapeHtml(settings.payslipBankIfsc?.trim() || '—')}</span></div>
                <div class="row"><span class="lbl">${isHi ? 'शाखा / UPI' : 'Branch / UPI'}</span><span class="val">${escapeHtml(settings.payslipBankBranch?.trim() || '—')}</span></div>
              </div>
            </div>`
          : ''
      }

      <div class="sigs">
        <div class="sig-line">${isHi ? 'अधिकृत हस्ताक्षर (नियोक्ता)' : 'Authorized Signatory'}</div>
        <div class="sig-line">${isHi ? 'कर्मचारी हस्ताक्षर' : 'Employee Signature'}</div>
      </div>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }
  }, 250);
}
