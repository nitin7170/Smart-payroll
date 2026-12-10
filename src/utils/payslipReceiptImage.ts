import type {
  BusinessSettings,
  Employee,
  PayrollRecord,
  SalaryAdvance,
} from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  getPayrollPeriodLabel,
  numberToIndianWords,
} from './calculations';
import type { DigestLanguage } from './bilingualDigest';

export interface GeneratedPayslipImage {
  dataUrl: string;
  blob: Blob;
  file: File;
  fileName: string;
  width: number;
  height: number;
}

const FONT_STACK =
  '"Plus Jakarta Sans", "Noto Sans Devanagari", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const MONO_STACK =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTopRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const cleaned = String(text || '').trim();
  if (!cleaned) return ['—'];
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) break;
      }
      let trimmedWord = word;
      while (ctx.measureText(trimmedWord).width > maxWidth && trimmedWord.length > 3) {
        trimmedWord = `${trimmedWord.slice(0, -2)}…`;
      }
      current = trimmedWord;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.length ? lines : ['—'];
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const trimmed = (src || '').trim();
    if (!trimmed) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!trimmed.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = trimmed;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Unable to export salary statement image.'));
      },
      'image/png',
      1.0
    );
  });
}

export async function generatePayslipSummaryImage(params: {
  payroll: PayrollRecord;
  employee: Employee | undefined;
  settings: BusinessSettings;
  advances: SalaryAdvance[];
  previousMonthBalance?: number;
  lang: DigestLanguage;
}): Promise<GeneratedPayslipImage> {
  const { payroll, employee, settings, advances, previousMonthBalance = 0, lang } = params;
  const isHi = lang === 'hi';

  const empName = employee?.fullName || payroll.employeeName || 'Employee';
  const empCode = employee?.employeeCode || payroll.employeeId || '—';
  const deptDesig = [employee?.designation, employee?.department].filter(Boolean).join(' · ') || '—';
  const periodLabel = getPayrollPeriodLabel(payroll);
  const businessName = settings.businessName || 'Jain Gases Agency';
  const businessMeta = [
    settings.payslipAddress || settings.officeAddress,
    settings.contactPhone ? `Ph: ${settings.contactPhone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const adjustedNet = Math.round((payroll.netSalary + previousMonthBalance) * 100) / 100;
  const isNegativeNet = adjustedNet < 0;
  const activeAdvanceBalance = advances
    .filter((a) => a.employeeId === payroll.employeeId && a.status !== 'settled' && a.outstandingBalance > 0)
    .reduce((sum, a) => sum + a.outstandingBalance, 0);

  const earnedBasicSalary = Math.max(
    0,
    Math.round(
      (payroll.grossEarnings -
        (payroll.overtimePay || 0) -
        (payroll.allowances || 0) -
        (payroll.bonus || 0)) *
        100
    ) / 100
  );

  const earningsRows: Array<[string, string]> = [
    [isHi ? 'मूल अर्जित वेतन' : 'Earned Basic Salary', formatINR(earnedBasicSalary)],
    ...(payroll.overtimePay > 0
      ? [[isHi ? `ओवरटाइम (${payroll.overtimeHours}h)` : `Overtime (${payroll.overtimeHours}h)`, formatINR(payroll.overtimePay)] as [string, string]]
      : []),
    ...(payroll.allowances > 0
      ? [[isHi ? 'भत्ते (Allowances)' : 'Allowances', formatINR(payroll.allowances)] as [string, string]]
      : []),
    ...(payroll.bonus > 0
      ? [[isHi ? 'बोनस (Bonus)' : 'Bonus', formatINR(payroll.bonus)] as [string, string]]
      : []),
  ];

  const deductionRows: Array<[string, string]> = [
    ...(payroll.advanceRecovery > 0
      ? [[isHi ? 'एडवांस कटौती' : 'Advance Recovery', `-${formatINR(payroll.advanceRecovery)}`] as [string, string]]
      : []),
    ...(payroll.unpaidLeaveDeduction > 0
      ? [[isHi ? 'अनुपस्थिति / अवकाश कटौती' : 'Absent / Unpaid Leave', `-${formatINR(payroll.unpaidLeaveDeduction)}`] as [string, string]]
      : []),
    ...((payroll.pfEmployeeDeduction || 0) > 0
      ? [[isHi ? 'पीएफ कटौती (PF)' : 'PF Deduction', `-${formatINR(payroll.pfEmployeeDeduction || 0)}`] as [string, string]]
      : []),
    ...((payroll.esiEmployeeDeduction || 0) > 0
      ? [[isHi ? 'ईएसआई कटौती (ESI)' : 'ESI Deduction', `-${formatINR(payroll.esiEmployeeDeduction || 0)}`] as [string, string]]
      : []),
    ...(payroll.otherDeductions > 0
      ? [[isHi ? 'अन्य कटौती' : 'Other Deductions', `-${formatINR(payroll.otherDeductions)}`] as [string, string]]
      : []),
  ];
  if (deductionRows.length === 0) {
    deductionRows.push([isHi ? 'कोई कटौती नहीं' : 'No Deductions', formatINR(0)]);
  }

  const width = 900;
  const outerPad = 36;
  const cardX = outerPad;
  const cardY = outerPad;
  const cardW = width - outerPad * 2;
  const innerPad = 40;
  const contentX = cardX + innerPad;
  const contentW = cardW - innerPad * 2;

  const headerH = businessMeta ? 156 : 136;
  const empStripH = 88;
  const heroH = 148;
  const attStripH = 92;
  const breakdownRows = Math.max(earningsRows.length, deductionRows.length);
  const breakdownH = 68 + breakdownRows * 38 + 46;
  const prevBalH = Math.abs(previousMonthBalance) >= 0.5 ? 64 : 0;
  const advStripH = activeAdvanceBalance > 0 ? 54 : 0;
  const footerH = 128;

  const cardH =
    headerH +
    24 +
    empStripH +
    20 +
    heroH +
    (prevBalH ? 14 + prevBalH : 0) +
    20 +
    attStripH +
    20 +
    breakdownH +
    (advStripH ? 16 + advStripH : 0) +
    footerH;
  const height = cardH + outerPad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // Backdrop
  ctx.fillStyle = '#EEF2F7';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header Banner
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
  headerGrad.addColorStop(0, '#0B192C');
  headerGrad.addColorStop(1, '#12365E');
  drawTopRoundedRect(ctx, cardX, cardY, cardW, headerH, 28);
  ctx.fillStyle = headerGrad;
  ctx.fill();

  const logoSrc = (settings.payslipLogoUrl || settings.businessLogoUrl || '').trim();
  const logoImg = await loadImageSafe(logoSrc);
  const logoBoxSize = 68;
  const logoX = contentX;
  const logoY = cardY + Math.round((headerH - logoBoxSize) / 2);

  drawRoundedRect(ctx, logoX, logoY, logoBoxSize, logoBoxSize, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, logoX + 4, logoY + 4, logoBoxSize - 8, logoBoxSize - 8, 12);
    ctx.clip();
    const ratio = Math.min((logoBoxSize - 8) / logoImg.width, (logoBoxSize - 8) / logoImg.height);
    const drawW = logoImg.width * ratio;
    const drawH = logoImg.height * ratio;
    ctx.drawImage(
      logoImg,
      logoX + (logoBoxSize - drawW) / 2,
      logoY + (logoBoxSize - drawH) / 2,
      drawW,
      drawH
    );
    ctx.restore();
  } else {
    const initials =
      businessName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'JG';
    ctx.fillStyle = '#0B192C';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2 + 1);
  }

  const titleX = logoX + logoBoxSize + 20;
  const rightMetaW = 260;
  const maxBrandW = cardX + cardW - innerPad - rightMetaW - titleX - 16;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 30px ${FONT_STACK}`;
  ctx.fillText(wrapTextLines(ctx, businessName, maxBrandW, 1)[0], titleX, cardY + (businessMeta ? 66 : 74));

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 17px ${FONT_STACK}`;
  if (businessMeta) {
    wrapTextLines(ctx, businessMeta, maxBrandW, 2).forEach((line, idx) => {
      ctx.fillText(line, titleX, cardY + 98 + idx * 23);
    });
  } else {
    ctx.fillText(isHi ? 'मासिक वेतन विवरण पत्र' : 'Monthly Salary Statement', titleX, cardY + 102);
  }

  const rightEdge = cardX + cardW - innerPad;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#93C5FD';
  ctx.font = `800 18px ${FONT_STACK}`;
  ctx.fillText(isHi ? 'वेतन पर्ची (PAYSLIP)' : 'SALARY STATEMENT', rightEdge, cardY + 60);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 16px ${FONT_STACK}`;
  ctx.fillText(periodLabel, rightEdge, cardY + 88);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 14px ${MONO_STACK}`;
  ctx.fillText(empCode, rightEdge, cardY + 114);

  // Employee Info Strip
  let cursorY = cardY + headerH + 24;
  drawRoundedRect(ctx, contentX, cursorY, contentW, empStripH, 16);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.fillText(isHi ? 'कर्मचारी' : 'Employee', contentX + 20, cursorY + 30);
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 22px ${FONT_STACK}`;
  ctx.fillText(`${empName} (${empCode})`, contentX + 20, cursorY + 62);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.fillText(isHi ? 'पद / विभाग · मासिक वेतन' : 'Role · Monthly Salary', contentX + contentW - 20, cursorY + 30);
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText(`${deptDesig} · ${formatINR(payroll.monthlyBasicSalary)}`, contentX + contentW - 20, cursorY + 62);

  cursorY += empStripH + 20;

  // Net Payable Hero Box
  drawRoundedRect(ctx, contentX, cursorY, contentW, heroH, 20);
  ctx.fillStyle = isNegativeNet ? '#FFF1F2' : '#ECFDF5';
  ctx.fill();
  ctx.strokeStyle = isNegativeNet ? '#FECDD3' : '#A7F3D0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = isNegativeNet ? '#BE123C' : '#047857';
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillText(
    isNegativeNet
      ? isHi
        ? 'अतिरिक्त भुगतान (कर्मचारी पर बकाया)'
        : 'EXTRA PAID (EMPLOYEE OWES)'
      : isHi
      ? 'कुल देय शुद्ध वेतन'
      : 'TOTAL NET PAYABLE SALARY',
    contentX + 24,
    cursorY + 38
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isNegativeNet ? '#9F1239' : '#065F46';
  ctx.font = `800 15px ${FONT_STACK}`;
  ctx.fillText(
    `${isHi ? 'स्थिति' : 'STATUS'}: ${payroll.status.replace('_', ' ').toUpperCase()}`,
    contentX + contentW - 24,
    cursorY + 38
  );

  ctx.textAlign = 'left';
  ctx.fillStyle = isNegativeNet ? '#9F1239' : '#064E3B';
  ctx.font = `800 52px ${FONT_STACK}`;
  ctx.fillText(formatINR(Math.abs(adjustedNet)), contentX + 24, cursorY + 100);

  ctx.fillStyle = '#475569';
  ctx.font = `500 16.5px ${FONT_STACK}`;
  ctx.fillText(
    isHi
      ? `इस माह का शुद्ध वेतन: ${formatINR(payroll.netSalary)}`
      : `In words: ${numberToIndianWords(Math.abs(adjustedNet))}`,
    contentX + 24,
    cursorY + 130
  );

  cursorY += heroH;

  // Previous Balance Strip (if any)
  if (prevBalH > 0) {
    cursorY += 14;
    drawRoundedRect(ctx, contentX, cursorY, contentW, prevBalH, 14);
    ctx.fillStyle = previousMonthBalance > 0 ? '#FFFBEB' : '#FFF1F2';
    ctx.fill();
    ctx.strokeStyle = previousMonthBalance > 0 ? '#FDE68A' : '#FECDD3';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = previousMonthBalance > 0 ? '#92400E' : '#9F1239';
    ctx.font = `700 17px ${FONT_STACK}`;
    ctx.fillText(
      isHi ? 'पिछले माह का शेष (Carry Forward)' : 'Previous Month Carry-Forward Balance',
      contentX + 20,
      cursorY + 38
    );
    ctx.textAlign = 'right';
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillText(
      `${previousMonthBalance > 0 ? '+' : '-'}${formatINR(Math.abs(previousMonthBalance))}`,
      contentX + contentW - 20,
      cursorY + 39
    );
    cursorY += prevBalH;
  }

  // Attendance Summary 4-Column Strip
  cursorY += 20;
  drawRoundedRect(ctx, contentX, cursorY, contentW, attStripH, 16);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const attCols = [
    { label: isHi ? 'उपस्थित (Present)' : 'Present', value: `${payroll.presentDays}`, color: '#059669' },
    { label: isHi ? 'आधा दिन (Half)' : 'Half Day', value: `${payroll.halfDays}`, color: '#D97706' },
    { label: isHi ? 'अनुपस्थित (Absent)' : 'Absent', value: `${payroll.absentDays}`, color: '#E11D48' },
    { label: isHi ? 'वेतन योग्य दिन' : 'Payable Days', value: `${payroll.payableWorkingDays}/${payroll.totalDaysInMonth}`, color: '#1D4ED8' },
  ];
  const attW = contentW / 4;
  attCols.forEach((col, i) => {
    const cx = contentX + i * attW + attW / 2;
    if (i > 0) {
      ctx.beginPath();
      ctx.moveTo(contentX + i * attW, cursorY + 18);
      ctx.lineTo(contentX + i * attW, cursorY + attStripH - 18);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 14px ${FONT_STACK}`;
    ctx.fillText(col.label, cx, cursorY + 34);
    ctx.fillStyle = col.color;
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.fillText(col.value, cx, cursorY + 70);
  });

  cursorY += attStripH + 20;

  // Earnings vs Deductions 2-Column Breakdown
  const halfW = (contentW - 20) / 2;
  const leftBoxX = contentX;
  const rightBoxX = contentX + halfW + 20;

  drawRoundedRect(ctx, leftBoxX, cursorY, halfW, breakdownH, 16);
  ctx.fillStyle = '#F0FDF4';
  ctx.fill();
  ctx.strokeStyle = '#BBF7D0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawRoundedRect(ctx, rightBoxX, cursorY, halfW, breakdownH, 16);
  ctx.fillStyle = '#FFF1F2';
  ctx.fill();
  ctx.strokeStyle = '#FECDD3';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#166534';
  ctx.font = `800 16px ${FONT_STACK}`;
  ctx.fillText(isHi ? 'आय / कमाई (EARNINGS)' : 'EARNINGS', leftBoxX + 18, cursorY + 34);

  ctx.fillStyle = '#9F1239';
  ctx.fillText(isHi ? 'कटौती (DEDUCTIONS)' : 'DEDUCTIONS', rightBoxX + 18, cursorY + 34);

  earningsRows.forEach(([lbl, val], idx) => {
    const ry = cursorY + 74 + idx * 38;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(lbl, leftBoxX + 18, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 17px ${FONT_STACK}`;
    ctx.fillText(val, leftBoxX + halfW - 18, ry);
  });

  deductionRows.forEach(([lbl, val], idx) => {
    const ry = cursorY + 74 + idx * 38;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(lbl, rightBoxX + 18, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#BE123C';
    ctx.font = `700 17px ${FONT_STACK}`;
    ctx.fillText(val, rightBoxX + halfW - 18, ry);
  });

  // Box Totals
  const totY = cursorY + breakdownH - 18;
  ctx.beginPath();
  ctx.moveTo(leftBoxX + 18, totY - 26);
  ctx.lineTo(leftBoxX + halfW - 18, totY - 26);
  ctx.strokeStyle = '#86EFAC';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(rightBoxX + 18, totY - 26);
  ctx.lineTo(rightBoxX + halfW - 18, totY - 26);
  ctx.strokeStyle = '#FDA4AF';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#166534';
  ctx.font = `800 17px ${FONT_STACK}`;
  ctx.fillText(isHi ? 'कुल कमाई' : 'Gross Earnings', leftBoxX + 18, totY);
  ctx.textAlign = 'right';
  ctx.fillText(formatINR(payroll.grossEarnings), leftBoxX + halfW - 18, totY);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#9F1239';
  ctx.fillText(isHi ? 'कुल कटौती' : 'Total Deductions', rightBoxX + 18, totY);
  ctx.textAlign = 'right';
  ctx.fillText(`-${formatINR(payroll.totalDeductions)}`, rightBoxX + halfW - 18, totY);

  cursorY += breakdownH;

  // Optional Active Advance Balance Notice
  if (advStripH > 0) {
    cursorY += 16;
    drawRoundedRect(ctx, contentX, cursorY, contentW, advStripH, 12);
    ctx.fillStyle = '#FFF7ED';
    ctx.fill();
    ctx.strokeStyle = '#FED7AA';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9A3412';
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillText(
      isHi ? 'वर्तमान बकाया एडवांस शेष:' : 'Current Outstanding Advance Balance:',
      contentX + 20,
      cursorY + 34
    );
    ctx.textAlign = 'right';
    ctx.font = `800 18px ${FONT_STACK}`;
    ctx.fillText(formatINR(activeAdvanceBalance), contentX + contentW - 20, cursorY + 34);
    cursorY += advStripH;
  }

  // Signatures & Footer
  const sigLineY = cursorY + 60;
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  ctx.moveTo(contentX, sigLineY);
  ctx.lineTo(contentX + 240, sigLineY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(contentX + contentW - 240, sigLineY);
  ctx.lineTo(contentX + contentW, sigLineY);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `600 15px ${FONT_STACK}`;
  ctx.textAlign = 'left';
  ctx.fillText(isHi ? 'अधिकृत हस्ताक्षर (नियोक्ता)' : 'Authorized Signatory', contentX, sigLineY + 24);
  ctx.textAlign = 'right';
  ctx.fillText(isHi ? 'कर्मचारी स्वीकृति' : 'Employee Acknowledgement', contentX + contentW, sigLineY + 24);

  const generatedDate = formatDateDDMMYYYY(new Date().toISOString().slice(0, 10));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 13.5px ${FONT_STACK}`;
  ctx.fillText(
    isHi
      ? `${businessName} द्वारा इलेक्ट्रॉनिक रूप से जनरेट · ${generatedDate}`
      : `Generated electronically via ${businessName} · ${generatedDate}`,
    width / 2,
    cardY + cardH - 20
  );

  const blob = await canvasToBlob(canvas);
  const dataUrl = canvas.toDataURL('image/png');
  const safeCode = empCode.replace(/[^a-zA-Z0-9_-]/g, '') || 'EMP';
  const fileName = `Payslip_${safeCode}_${payroll.payrollStartDate}_${lang.toUpperCase()}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return { dataUrl, blob, file, fileName, width, height };
}

export function downloadPayslipImage(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function sharePayslipImageFile(params: {
  image: GeneratedPayslipImage;
  title: string;
  captionText?: string;
}): Promise<'shared_image' | 'cancelled' | 'downloaded'> {
  const { image, title, captionText } = params;
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const canShareFiles =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [image.file] });
      if (canShareFiles) {
        await navigator.share({
          title,
          text: captionText,
          files: [image.file],
        });
        return 'shared_image';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  downloadPayslipImage(image.dataUrl, image.fileName);
  return 'downloaded';
}
