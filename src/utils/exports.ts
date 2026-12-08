import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  AttendanceRecord,
  BusinessSettings,
  Employee,
  PayrollRecord,
  SalaryAdvance,
  SalaryPayment,
} from '../types/models';
import {
  calculateAttendanceMetrics,
  formatDateDDMMYYYY,
  formatINRPlain,
  getPayrollPeriodLabel,
  numberToIndianWords,
} from './calculations';
import {
  buildPaymentWhatsAppText,
  getPaymentMethodLabel,
} from '../services/paymentService';

// 1. Professional PDF Payslip Generator
export function generatePayslipPDF(
  payroll: PayrollRecord,
  employee: Employee | undefined,
  settings: BusinessSettings
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner (Dark Navy #0B192C)
  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 38, 'F');

  // Emerald Accent Rule
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 38, pageWidth, 2, 'F');

  const effectiveLogoUrl = (settings.payslipLogoUrl || settings.businessLogoUrl || '').trim();
  const effectiveAddress = (
    settings.payslipAddress ||
    settings.officeAddress ||
    'Authorized Payroll Statement'
  ).trim();
  const showBankDetails = settings.payslipShowBankDetails !== false;

  let textStartX = 14;
  if (effectiveLogoUrl && effectiveLogoUrl.startsWith('data:image/')) {
    try {
      const format = effectiveLogoUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(effectiveLogoUrl, format, 14, 7.5, 22, 22);
      textStartX = 40;
    } catch {
      // Ignore malformed logo data URL and render text cleanly
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.businessName.toUpperCase(), textStartX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const maxAddrWidth = Math.max(60, pageWidth - textStartX - 66);
  const addressLines = doc.splitTextToSize(effectiveAddress, maxAddrWidth).slice(0, 2);
  doc.text(addressLines, textStartX, 21.5);
  doc.text(
    'PAYROLL STATEMENT',
    textStartX,
    addressLines.length > 1 ? 33 : 29.5
  );

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('SALARY PAYSLIP', pageWidth - 14, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(getPayrollPeriodLabel(payroll), pageWidth - 14, 22, { align: 'right' });
  doc.setFontSize(8.5);
  doc.text(
    `Cycle #${payroll.cycleNumber || 1} · Status: ${payroll.status.toUpperCase()}`,
    pageWidth - 14,
    29,
    { align: 'right' }
  );

  // Employee Details Table
  const empDetailRows: string[][] = [
    ['Employee Name', payroll.employeeName, 'Employee ID', employee?.employeeCode || payroll.employeeId],
    ['Designation', payroll.designation || employee?.designation || '—', 'Department', payroll.department || employee?.department || '—'],
    ['Joining Date', formatDateDDMMYYYY(payroll.joiningDate || employee?.joiningDate || ''), 'Payroll Start Date', formatDateDDMMYYYY(payroll.payrollStartDate || '')],
    ['Mobile', employee?.mobile || '—', 'Payroll End Date', formatDateDDMMYYYY(payroll.payrollEndDate || '')],
  ];
  if (showBankDetails) {
    empDetailRows.push([
      'Employee Bank',
      employee?.bankName || '—',
      'Account / IFSC',
      employee?.bankAccountNumber
        ? `${employee.bankAccountNumber}${employee.bankIfsc ? ` (${employee.bankIfsc})` : ''}`
        : employee?.upiId
        ? `UPI: ${employee.upiId}`
        : '—',
    ]);
  }
  if (
    employee?.uanNumber?.trim() ||
    employee?.esicNumber?.trim() ||
    (payroll.pfEmployeeDeduction || 0) > 0 ||
    (payroll.esiEmployeeDeduction || 0) > 0
  ) {
    empDetailRows.push([
      'EPF UAN No.',
      employee?.uanNumber?.trim() || '—',
      'ESIC IP No.',
      employee?.esicNumber?.trim() || '—',
    ]);
  }
  empDetailRows.push([
    'Payment Status',
    payroll.status.toUpperCase(),
    'Payment Date / Ref',
    payroll.paymentDate
      ? `${formatDateDDMMYYYY(payroll.paymentDate)} · ${payroll.transactionRef || payroll.paymentMethod.toUpperCase()}`
      : 'Pending Disbursement',
  ]);

  autoTable(doc, {
    startY: 46,
    theme: 'grid',
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 9 },
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    head: [['Employee Information', '', 'Payroll Cycle & Banking', '']],
    body: empDetailRows,
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 34, fillColor: [248, 250, 252] },
      1: { cellWidth: 57 },
      2: { fontStyle: 'bold', cellWidth: 36, fillColor: [248, 250, 252] },
      3: { cellWidth: 55 },
    },
  });

  const afterEmpY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Attendance Summary Grid
  autoTable(doc, {
    startY: afterEmpY,
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: [255, 255, 255], fontSize: 8 },
    styles: { fontSize: 8, halign: 'center', cellPadding: 2.2, lineColor: [226, 232, 240] },
    head: [[
      'Total Days',
      'Payable',
      'Present',
      'Half Day',
      'Paid Leave',
      'Medical',
      'Unpaid/Abs',
      'Off / Hol.',
      'OT (Hrs)',
    ]],
    body: [[
      String(payroll.totalDaysInMonth),
      String(payroll.payableWorkingDays),
      String(payroll.presentDays),
      String(payroll.halfDays),
      String(payroll.paidLeaveDays),
      String(payroll.medicalLeaveDays || 0),
      String(payroll.unpaidLeaveDays + payroll.absentDays),
      String(payroll.weeklyOffDays + payroll.holidayDays),
      String(payroll.overtimeHours),
    ]],
  });

  const afterAttY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Earnings vs Deductions Table
  const earningRows: [string, string][] = [
    [
      `Salary Earned (${payroll.payableWorkingDays} payable day${payroll.payableWorkingDays === 1 ? '' : 's'})`,
      formatINRPlain(payroll.monthlyBasicSalary),
    ],
  ];
  if (payroll.overtimePay > 0) {
    earningRows.push([`Overtime Pay (${payroll.overtimeHours} hrs)`, formatINRPlain(payroll.overtimePay)]);
  }
  if (payroll.allowances > 0) {
    earningRows.push(['Allowances', formatINRPlain(payroll.allowances)]);
  }
  if (payroll.bonus > 0) {
    earningRows.push(['Performance Bonus', formatINRPlain(payroll.bonus)]);
  }

  const deductionRows: [string, string][] = [];
  if ((payroll.pfEmployeeDeduction || 0) > 0) {
    deductionRows.push([
      `Employee PF (EPF ${settings.pfEmployeeRatePct ?? 12}%)`,
      formatINRPlain(payroll.pfEmployeeDeduction || 0),
    ]);
  }
  if ((payroll.esiEmployeeDeduction || 0) > 0) {
    deductionRows.push([
      `Employee ESI (ESIC ${settings.esiEmployeeRatePct ?? 0.75}%)`,
      formatINRPlain(payroll.esiEmployeeDeduction || 0),
    ]);
  }
  if ((payroll.advanceRecovery || 0) > 0) {
    deductionRows.push(['Salary Advance Recovery', formatINRPlain(payroll.advanceRecovery)]);
  }
  if ((payroll.otherDeductions || 0) > 0) {
    deductionRows.push(['Other Deductions', formatINRPlain(payroll.otherDeductions)]);
  }
  if (payroll.unpaidLeaveDeduction > 0) {
    deductionRows.push(['Unpaid Leave / Absent Deduction', formatINRPlain(payroll.unpaidLeaveDeduction)]);
  }
  if (deductionRows.length === 0) {
    deductionRows.push(['No Deductions', formatINRPlain(0)]);
  }

  const maxRows = Math.max(earningRows.length, deductionRows.length);
  const tableBody: unknown[][] = [];
  for (let i = 0; i < maxRows; i++) {
    const eRow = earningRows[i] || ['', ''];
    const dRow = deductionRows[i] || ['', ''];
    tableBody.push([eRow[0], eRow[1], dRow[0], dRow[1]]);
  }
  tableBody.push([
    { content: 'Total Earned', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
    { content: formatINRPlain(payroll.grossEarnings), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
    { content: 'Total Deductions', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
    { content: formatINRPlain(payroll.totalDeductions), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
  ]);

  autoTable(doc, {
    startY: afterAttY,
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 9, cellPadding: 3, lineColor: [226, 232, 240] },
    head: [['Earnings', 'Amount (INR)', 'Deductions', 'Amount (INR)']],
    body: tableBody as never,
    columnStyles: {
      1: { halign: 'right', cellWidth: 38 },
      3: { halign: 'right', cellWidth: 38 },
    },
  });

  const afterEarnY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Final Balance Highlight Box (Green = To Pay, Rose = Extra Paid / Recoverable, Blue = Settled)
  const isExtraGiven = payroll.netSalary < 0;
  const isSettled = payroll.netSalary === 0;
  if (isExtraGiven) {
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(225, 29, 72);
  } else if (isSettled) {
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(37, 99, 235);
  } else {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(5, 150, 105);
  }
  doc.roundedRect(14, afterEarnY, pageWidth - 28, 24, 2, 2, 'FD');

  if (isExtraGiven) {
    doc.setTextColor(159, 18, 57);
  } else if (isSettled) {
    doc.setTextColor(30, 64, 175);
  } else {
    doc.setTextColor(6, 78, 59);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    isExtraGiven
      ? 'EXTRA PAID (TO RECOVER FROM EMPLOYEE)'
      : isSettled
      ? 'FINAL BALANCE (ALL SETTLED)'
      : 'NET SALARY TO PAY EMPLOYEE',
    20,
    afterEarnY + 8
  );

  doc.setFontSize(15);
  doc.text(formatINRPlain(payroll.netSalary), pageWidth - 20, afterEarnY + 9, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    isExtraGiven
      ? `Extra Paid to Employee: ${numberToIndianWords(Math.abs(payroll.netSalary))} (Earned ${formatINRPlain(payroll.grossEarnings)} - Deductions ${formatINRPlain(payroll.totalDeductions)})`
      : `In Words: ${numberToIndianWords(payroll.netSalary)}`,
    20,
    afterEarnY + 18
  );

  // Optional Employer / Disbursing Bank Details Section
  const hasCompanyBank =
    showBankDetails &&
    Boolean(
      settings.payslipBankName?.trim() ||
        settings.payslipBankAccountNumber?.trim() ||
        settings.payslipBankIfsc?.trim() ||
        settings.payslipBankBranch?.trim()
    );

  let nextSectionY = afterEarnY + 30;
  const erPf = payroll.pfEmployerContribution || 0;
  const erEsi = payroll.esiEmployerContribution || 0;
  if (erPf > 0 || erEsi > 0) {
    const parts: string[] = [];
    if (erPf > 0) parts.push(`Employer EPF (${settings.pfEmployerRatePct ?? 12}%): ${formatINRPlain(erPf)}`);
    if (erEsi > 0) parts.push(`Employer ESIC (${settings.esiEmployerRatePct ?? 3.25}%): ${formatINRPlain(erEsi)}`);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      sanitizePdfText(`Employer Statutory Contributions (not deducted from salary): ${parts.join('  |  ')}`),
      14,
      afterEarnY + 29
    );
    nextSectionY = afterEarnY + 35;
  }

  if (hasCompanyBank) {
    autoTable(doc, {
      startY: nextSectionY,
      theme: 'grid',
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 8.5 },
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
      head: [['Employer / Disbursing Bank Details', '', '', '']],
      body: [[
        'Bank Name',
        settings.payslipBankName?.trim() || '—',
        'Account No.',
        settings.payslipBankAccountNumber?.trim() || '—',
      ], [
        'IFSC Code',
        settings.payslipBankIfsc?.trim() || '—',
        'Branch / UPI',
        settings.payslipBankBranch?.trim() || '—',
      ]],
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 28, fillColor: [248, 250, 252] },
        1: { cellWidth: 63 },
        2: { fontStyle: 'bold', cellWidth: 28, fillColor: [248, 250, 252] },
        3: { cellWidth: 63 },
      },
    });
    nextSectionY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // Signatures & Footer
  const sigY = Math.min(272, nextSectionY + 14);
  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 74, sigY);
  doc.line(pageWidth - 74, sigY, pageWidth - 14, sigY);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Employer / Authorized Signatory', 14, sigY + 5);
  doc.text('Employee Signature', pageWidth - 14, sigY + 5, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated electronically via ${settings.businessName} · Currency: ${settings.currency} · Generated on ${formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}`,
    pageWidth / 2,
    286,
    { align: 'center' }
  );

  const periodTag = payroll.payrollStartDate && payroll.payrollEndDate
    ? `${payroll.payrollStartDate}_to_${payroll.payrollEndDate}`
    : payroll.month;
  doc.save(`Payslip_${employee?.employeeCode || payroll.employeeId}_${periodTag}.pdf`);
}

// 1B. Professional PDF Salary Payment Receipt Generator
export function generatePaymentReceiptPDF(
  payment: SalaryPayment,
  employee: Employee | undefined,
  settings: BusinessSettings
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Branded Blue Header Banner
  doc.setFillColor(0, 98, 230);
  doc.rect(0, 0, pageWidth, 38, 'F');
  doc.setFillColor(22, 163, 74);
  doc.rect(0, 38, pageWidth, 2.5, 'F');

  let textStartX = 14;
  if (settings.businessLogoUrl && settings.businessLogoUrl.startsWith('data:image/')) {
    try {
      const format = settings.businessLogoUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(settings.businessLogoUrl, format, 14, 7, 22, 22);
      textStartX = 40;
    } catch {
      // Ignore malformed logo data URL and render text cleanly
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.businessName.toUpperCase(), textStartX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(224, 242, 254);
  doc.text(settings.officeAddress || 'Authorized Salary Disbursement Receipt', textStartX, 22);
  doc.text('JAIN ATTENDANCE & PAYROLL MANAGEMENT', textStartX, 29);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('PAYMENT RECEIPT', pageWidth - 14, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Receipt #: ${payment.receiptNumber}`, pageWidth - 14, 22, { align: 'right' });
  const statusLabel =
    payment.status === 'reversed'
      ? 'STATUS: REVERSED'
      : payment.remainingBalanceAfter > 0
      ? 'STATUS: PARTIALLY PAID'
      : 'STATUS: PAID IN FULL';
  doc.setFont('helvetica', 'bold');
  doc.text(statusLabel, pageWidth - 14, 29, { align: 'right' });

  // Amount Paid Highlight Card
  const isReversed = payment.status === 'reversed';
  const isPartial = !isReversed && payment.remainingBalanceAfter > 0;
  if (isReversed) {
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(225, 29, 72);
  } else if (isPartial) {
    doc.setFillColor(255, 247, 237);
    doc.setDrawColor(234, 88, 12);
  } else {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(22, 163, 74);
  }
  doc.roundedRect(14, 47, pageWidth - 28, 26, 3, 3, 'FD');

  doc.setTextColor(isReversed ? 159 : isPartial ? 154 : 6, isReversed ? 18 : isPartial ? 52 : 95, isReversed ? 57 : isPartial ? 18 : 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    isReversed
      ? 'REVERSED SALARY PAYMENT'
      : isPartial
      ? 'PARTIAL SALARY PAYMENT RECEIVED'
      : 'SALARY AMOUNT PAID',
    20,
    55
  );
  doc.setFontSize(18);
  doc.text(formatINRPlain(payment.amountPaid), pageWidth - 20, 57, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`In Words: ${numberToIndianWords(payment.amountPaid)}`, 20, 67);

  // Payment & Employee Details Table
  const periodDisplay = `${formatDateDDMMYYYY(payment.payrollStartDate)} to ${formatDateDDMMYYYY(payment.payrollEndDate)}`;
  const bodyRows: [string, string, string, string][] = [
    ['Employee Name', payment.employeeName, 'Employee ID', payment.employeeCode || employee?.employeeCode || payment.employeeId],
    ['Department', employee?.department || '—', 'Designation', employee?.designation || '—'],
    ['Salary Period', periodDisplay, 'Payment Date', formatDateDDMMYYYY(payment.paymentDate)],
    ['Payment Method', getPaymentMethodLabel(payment.paymentMethod), 'Transaction Ref', payment.transactionRef || '—'],
    ['Approved Net Salary', formatINRPlain(payment.approvedNetSalary), 'Amount Paid (This Tx)', formatINRPlain(payment.amountPaid)],
    ['Total Paid to Date', formatINRPlain(payment.cumulativePaidAfter), 'Remaining Balance', formatINRPlain(payment.remainingBalanceAfter)],
    ['Payment Status', payment.status === 'reversed' ? 'REVERSED' : payment.remainingBalanceAfter > 0 ? 'PARTIALLY PAID' : 'PAID', 'Recorded By', payment.recordedByName || 'Administrator'],
  ];

  if (payment.remarks) {
    bodyRows.push(['Payment Remarks', payment.remarks, 'Receipt No.', payment.receiptNumber]);
  }
  if (payment.status === 'reversed') {
    bodyRows.push([
      'Reversed By',
      payment.reversedByName || 'Administrator',
      'Reversal Reason',
      payment.reversalReason || 'Authorized reversal',
    ]);
  }

  autoTable(doc, {
    startY: 80,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 8.8, cellPadding: 3, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    head: [['Transaction & Employee Details', '', 'Disbursement Summary', '']],
    body: bodyRows,
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 38, fillColor: [248, 250, 252] },
      1: { cellWidth: 53 },
      2: { fontStyle: 'bold', cellWidth: 38, fillColor: [248, 250, 252] },
      3: { cellWidth: 53 },
    },
  });

  const afterTableY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;

  // Signature lines
  const sigY = Math.min(255, afterTableY + 26);
  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 76, sigY);
  doc.line(pageWidth - 76, sigY, pageWidth - 14, sigY);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Authorized Signatory (Employer)', 14, sigY + 5);
  doc.text('Employee Acknowledgement', pageWidth - 14, sigY + 5, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated electronically via ${settings.businessName} · Receipt ${payment.receiptNumber} · Payment ID ${payment.id}`,
    pageWidth / 2,
    286,
    { align: 'center' }
  );

  const safeEmpCode = (payment.employeeCode || payment.employeeId).replace(/[^a-zA-Z0-9_-]/g, '');
  doc.save(`PaymentReceipt_${safeEmpCode}_${payment.receiptNumber}.pdf`);
  return doc;
}

// 1C. WhatsApp Receipt Sharing Helper (safe inside iframe / mobile Android Web Share)
export async function sharePaymentReceiptViaWhatsApp(params: {
  payment: SalaryPayment;
  employee: Employee | undefined;
  settings: BusinessSettings;
}): Promise<'shared' | 'whatsapp' | 'copied'> {
  const { payment, employee, settings } = params;
  const text = buildPaymentWhatsAppText({
    payment,
    businessName: settings.businessName,
  });

  // Prefer native Web Share API on Android mobile when available
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `Salary Payment Receipt ${payment.receiptNumber}`,
        text,
      });
      return 'shared';
    } catch {
      // User cancelled or Web Share unsupported in embedded context; fall through to WhatsApp link
    }
  }

  const cleanDigits = (employee?.mobile || '').replace(/\D/g, '');
  const phonePrefix =
    cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits.length >= 11 ? cleanDigits : '';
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

// 1D. Professional PDF Salary Advance Payment Receipt / Voucher Generator
function buildAdvanceReceiptDoc(
  advance: SalaryAdvance,
  employee: Employee | undefined,
  settings: BusinessSettings
): { doc: jsPDF; fileName: string } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Branded Blue Header Banner
  doc.setFillColor(0, 98, 230);
  doc.rect(0, 0, pageWidth, 38, 'F');
  doc.setFillColor(22, 163, 74);
  doc.rect(0, 38, pageWidth, 2.5, 'F');

  let textStartX = 14;
  if (settings.businessLogoUrl && settings.businessLogoUrl.startsWith('data:image/')) {
    try {
      const format = settings.businessLogoUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(settings.businessLogoUrl, format, 14, 7, 22, 22);
      textStartX = 40;
    } catch {
      // Ignore malformed logo data URL
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.businessName.toUpperCase(), textStartX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(224, 242, 254);
  doc.text(settings.officeAddress || 'Authorized Salary Advance Voucher', textStartX, 22);
  doc.text('JAIN ATTENDANCE & PAYROLL MANAGEMENT', textStartX, 29);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('ADVANCE RECEIPT', pageWidth - 14, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Ref #: ${advance.id}`, pageWidth - 14, 22, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.text(
    advance.status === 'settled' ? 'STATUS: SETTLED' : 'STATUS: ACTIVE',
    pageWidth - 14,
    29,
    { align: 'right' }
  );

  // Amount Paid Highlight Card
  const isSettled = advance.status === 'settled' || advance.outstandingBalance <= 0;
  if (isSettled) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(22, 163, 74);
  } else {
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(0, 98, 230);
  }
  doc.roundedRect(14, 47, pageWidth - 28, 26, 3, 3, 'FD');

  doc.setTextColor(isSettled ? 6 : 15, isSettled ? 95 : 55, isSettled ? 70 : 145);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('SALARY ADVANCE DISBURSED', 20, 55);
  doc.setFontSize(18);
  doc.text(formatINRPlain(advance.amount), pageWidth - 20, 57, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`In Words: ${numberToIndianWords(advance.amount)}`, 20, 67);

  // Details Table
  const empCode = employee?.employeeCode || advance.employeeId;
  const assignedCycleText =
    advance.adjustedInPreviousMonth && advance.targetPayrollLabel
      ? `Adjusted in Prev Month (${advance.targetPayrollLabel})`
      : advance.targetPayrollLabel || 'Auto (Same / Next Unpaid)';
  const bodyRows: [string, string, string, string][] = [
    ['Employee Name', employee?.fullName || advance.employeeName, 'Employee ID', empCode],
    ['Department', employee?.department || '—', 'Designation', employee?.designation || '—'],
    ['Payment Date', formatDateDDMMYYYY(advance.advanceDate), 'Remarks / Reason', advance.reason || 'Salary Advance'],
    ['Assigned Salary Cycle', assignedCycleText, 'Monthly Recovery', `${formatINRPlain(advance.monthlyRecoveryAmount)} / mo`],
    ['Advance Amount', formatINRPlain(advance.amount), 'Total Recovered', formatINRPlain(advance.recoveredAmount)],
    ['Remaining Balance', formatINRPlain(advance.outstandingBalance), 'Status / Recorded By', `${isSettled ? 'SETTLED' : 'ACTIVE'} · ${advance.recordedBy || 'Admin'}`],
  ];

  autoTable(doc, {
    startY: 80,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
    styles: { fontSize: 8.8, cellPadding: 3, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    head: [['Advance & Employee Details', '', 'Recovery Summary', '']],
    body: bodyRows,
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 36, fillColor: [248, 250, 252] },
      1: { cellWidth: 55 },
      2: { fontStyle: 'bold', cellWidth: 38, fillColor: [248, 250, 252] },
      3: { cellWidth: 53 },
    },
  });

  const afterTableY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  const sigY = Math.min(255, afterTableY + 26);

  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 76, sigY);
  doc.line(pageWidth - 76, sigY, pageWidth - 14, sigY);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Authorized Signatory (Employer)', 14, sigY + 5);
  doc.text('Employee Acknowledgement', pageWidth - 14, sigY + 5, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated electronically via ${settings.businessName} · Voucher ${advance.id} · ${formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}`,
    pageWidth / 2,
    286,
    { align: 'center' }
  );

  const safeEmpCode = empCode.replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `AdvanceReceipt_${safeEmpCode}_${advance.advanceDate}.pdf`;
  return { doc, fileName };
}

export function generateAdvanceReceiptPDF(
  advance: SalaryAdvance,
  employee: Employee | undefined,
  settings: BusinessSettings
): jsPDF {
  const { doc, fileName } = buildAdvanceReceiptDoc(advance, employee, settings);
  doc.save(fileName);
  return doc;
}

export async function shareAdvanceReceipt(params: {
  advance: SalaryAdvance;
  employee: Employee | undefined;
  settings: BusinessSettings;
}): Promise<'shared_file' | 'shared_text' | 'whatsapp' | 'copied'> {
  const { advance, employee, settings } = params;
  const empName = employee?.fullName || advance.employeeName;
  const empCode = employee?.employeeCode || advance.employeeId;
  const statusText = advance.status === 'settled' ? 'Completed / Settled' : 'Active';

  const text = [
    `*${settings.businessName}*`,
    `Salary Advance Receipt`,
    `-------------------------`,
    `Employee: ${empName} (${empCode})`,
    `Date: ${formatDateDDMMYYYY(advance.advanceDate)}`,
    ...(advance.adjustedInPreviousMonth && advance.targetPayrollLabel
      ? [`Salary Cycle: Adjusted in Prev Month (${advance.targetPayrollLabel})`]
      : []),
    `Reason: ${advance.reason || 'Salary Advance'}`,
    `Advance Paid: ${formatINRPlain(advance.amount)}`,
    `Recovered: ${formatINRPlain(advance.recoveredAmount)}`,
    `Outstanding: ${formatINRPlain(advance.outstandingBalance)}`,
    `Status: ${statusText}`,
    `Ref: ${advance.id}`,
  ].join('\n');

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    // Try sharing the actual PDF file first on supported mobile browsers
    try {
      const { doc, fileName } = buildAdvanceReceiptDoc(advance, employee, settings);
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          title: `Advance Receipt — ${empName}`,
          text,
          files: [pdfFile],
        });
        return 'shared_file';
      }
    } catch {
      // Fall through to text share
    }

    try {
      await navigator.share({
        title: `Advance Receipt — ${empName}`,
        text,
      });
      return 'shared_text';
    } catch {
      // User cancelled or embedded iframe blocked Web Share; fall through to WhatsApp link
    }
  }

  const cleanDigits = (employee?.mobile || '').replace(/\D/g, '');
  const phonePrefix =
    cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits.length >= 11 ? cleanDigits : '';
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

function sanitizePdfText(value: string | number): string {
  return String(value ?? '')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u00b7/g, '|')
    .replace(/\u20b9/g, 'Rs.');
}

function stripExtension(name: string, ext: string): string {
  const lower = name.toLowerCase();
  return lower.endsWith(ext) ? name.slice(0, -ext.length) : name;
}

// 2. Generic Table Report PDF Export
export function exportReportToPDF(params: {
  title: string;
  subtitle: string;
  businessName: string;
  headers: string[];
  rows: (string | number)[][];
  fileName: string;
  landscape?: boolean;
}): void {
  const { title, subtitle, businessName, headers, rows, fileName, landscape = true } = params;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(sanitizePdfText(`${businessName} - ${title}`), 12, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(sanitizePdfText(subtitle), 12, 18);

  autoTable(doc, {
    startY: 30,
    head: [headers.map((h) => sanitizePdfText(h))],
    body: rows.map((r) => r.map((c) => sanitizePdfText(c))),
    headStyles: { fillColor: [11, 25, 44], textColor: [255, 255, 255], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(`${stripExtension(fileName, '.pdf')}.pdf`);
}

// 3. Excel (.xlsx) Export
export function exportReportToExcel(params: {
  sheetName: string;
  headers: string[];
  rows: (string | number)[][];
  fileName: string;
}): void {
  const worksheet = XLSX.utils.aoa_to_sheet([params.headers, ...params.rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, params.sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${stripExtension(params.fileName, '.xlsx')}.xlsx`);
}

// 4. CSV Export
export function exportReportToCSV(params: {
  headers: string[];
  rows: (string | number)[][];
  fileName: string;
}): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    params.headers.map(escape).join(','),
    ...params.rows.map((row) => row.map(escape).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${stripExtension(params.fileName, '.csv')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// 5. Biometric Excel / CSV File Parser + Sample Template Generator
export interface BiometricImportRow {
  rowNumber: number;
  employeeCode: string;
  date: string;
  checkIn: string;
  checkOut: string;
  matchedEmployee?: Employee;
  isDuplicate: boolean;
  error?: string;
  record?: AttendanceRecord;
}

export function downloadBiometricTemplate(): void {
  const headers = ['Employee ID', 'Date (YYYY-MM-DD)', 'Check In (HH:mm)', 'Check Out (HH:mm)'];
  const sampleDate = new Date().toISOString().slice(0, 10);
  const rows = [
    ['EMP-001', sampleDate, '09:24', '18:38'],
    ['EMP-002', sampleDate, '09:42', '18:31'],
    ['EMP-003', sampleDate, '09:55', '19:15'],
  ];
  exportReportToExcel({
    sheetName: 'BiometricLogs',
    headers,
    rows,
    fileName: 'Jain_Biometric_Import_Template',
  });
}

function normalizeDateInput(val: unknown): string {
  if (typeof val === 'number') {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const ddmmyyyy = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (ddmmyyyy) return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
  return str;
}

function normalizeTimeInput(val: unknown): string {
  if (typeof val === 'number' && val >= 0 && val < 1) {
    const totalMins = Math.round(val * 24 * 60);
    const h = Math.floor(totalMins / 60) % 24;
    const m = totalMins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const str = String(val ?? '').trim();
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    return `${match[1].padStart(2, '0')}:${match[2]}`;
  }
  return str;
}

export async function parseBiometricFile(params: {
  file: File;
  employees: Employee[];
  existingAttendance: AttendanceRecord[];
  settings: BusinessSettings;
  markedBy: string;
  adminEmails: string[];
}): Promise<BiometricImportRow[]> {
  const { file, employees, existingAttendance, settings, markedBy, adminEmails } = params;
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const empByCode = new Map<string, Employee>();
  for (const e of employees) {
    empByCode.set(e.employeeCode.toUpperCase(), e);
    empByCode.set(e.id.toUpperCase(), e);
  }

  const existingKeys = new Set(existingAttendance.map((a) => `${a.employeeId}_${a.date}`));
  const seenInFile = new Set<string>();
  const now = Date.now();

  return rawRows.map((row, idx) => {
    const keys = Object.keys(row);
    const findVal = (patterns: string[]) => {
      const k = keys.find((key) =>
        patterns.some((p) => key.toLowerCase().includes(p))
      );
      return k ? row[k] : '';
    };

    const employeeCode = String(findVal(['emp', 'id', 'code'])).trim().toUpperCase();
    const date = normalizeDateInput(findVal(['date', 'day']));
    const checkIn = normalizeTimeInput(findVal(['in', 'punch in', 'start']));
    const checkOut = normalizeTimeInput(findVal(['out', 'punch out', 'end']));

    const matchedEmployee = empByCode.get(employeeCode);
    const key = matchedEmployee ? `${matchedEmployee.id}_${date}` : '';
    const isDuplicate = Boolean(key && (existingKeys.has(key) || seenInFile.has(key)));

    let error: string | undefined;
    if (!employeeCode) {
      error = 'Missing Employee ID';
    } else if (!matchedEmployee) {
      error = `Unknown Employee ID "${employeeCode}"`;
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      error = `Invalid date "${date}" (use YYYY-MM-DD or DD-MM-YYYY)`;
    } else if (!checkIn) {
      error = 'Missing check-in time';
    } else if (isDuplicate) {
      error = 'Duplicate entry (attendance already exists for this employee & date)';
    }

    let record: AttendanceRecord | undefined;
    if (!error && matchedEmployee) {
      seenInFile.add(key);
      const metrics = calculateAttendanceMetrics({
        checkInTime: checkIn,
        checkOutTime: checkOut,
        employee: matchedEmployee,
        settings,
      });

      record = {
        id: `${matchedEmployee.id}_${date}`,
        employeeId: matchedEmployee.id,
        employeeName: matchedEmployee.fullName,
        employeeUid: matchedEmployee.employeeUid || '',
        date,
        status: metrics.computedStatus,
        method: 'biometric',
        shiftName: matchedEmployee.shiftStartTime === '09:00' ? 'Morning Shift' : 'General Shift',
        checkInTime: checkIn,
        checkOutTime: checkOut,
        workHours: metrics.workHours,
        isLate: metrics.isLate,
        lateMinutes: metrics.lateMinutes,
        isEarlyDeparture: metrics.isEarlyDeparture,
        earlyDepartureMinutes: metrics.earlyDepartureMinutes,
        overtimeHours: metrics.overtimeHours,
        missingCheckOut: metrics.missingCheckOut,
        checkInLat: 0,
        checkInLng: 0,
        checkOutLat: 0,
        checkOutLng: 0,
        distanceMeters: 0,
        locationSuspicious: false,
        suspiciousReason: '',
        qrTokenUsed: '',
        notes: `Imported from ${file.name}`,
        markedBy,
        adminEmails: adminEmails.slice(0, 10),
        clientUpdatedAt: now,
      };
    }

    return {
      rowNumber: idx + 2,
      employeeCode,
      date,
      checkIn,
      checkOut,
      matchedEmployee,
      isDuplicate,
      error,
      record,
    };
  });
}

// ============================================================================
// 6. FULL-YEAR EMPLOYEE PASSBOOK (FY Apr-Mar / CY Jan-Dec) & OFFICIAL CERTIFICATES
// ============================================================================

export type AnnualPassbookPeriodType = 'financial_year' | 'calendar_year';

export interface AnnualPassbookSummary {
  periodLabel: string;
  startISO: string;
  endISO: string;
  payrolls: PayrollRecord[];
  payments: SalaryPayment[];
  advances: SalaryAdvance[];
  loggedPresentDays: number;
  loggedHalfDays: number;
  loggedAbsentDays: number;
  totalPayCycles: number;
  totalPayableDays: number;
  totalGrossEarned: number;
  totalPfEmployee: number;
  totalEsiEmployee: number;
  totalPfEmployer: number;
  totalEsiEmployer: number;
  totalAdvanceRecovered: number;
  totalOtherDeductions: number;
  totalDeductions: number;
  totalNetSalary: number;
  totalAdvancesGiven: number;
  totalSalaryDisbursed: number;
  closingBalance: number;
}

function round2Export(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function computeAnnualPassbookData(params: {
  employee: Employee;
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
  attendance: AttendanceRecord[];
  periodType: AnnualPassbookPeriodType;
  yearStart: number;
}): AnnualPassbookSummary {
  const { employee, payrolls, salaryPayments, advances, attendance, periodType, yearStart } = params;

  const startISO =
    periodType === 'financial_year' ? `${yearStart}-04-01` : `${yearStart}-01-01`;
  const endISO =
    periodType === 'financial_year' ? `${yearStart + 1}-03-31` : `${yearStart}-12-31`;
  const periodLabel =
    periodType === 'financial_year'
      ? `FY ${yearStart}-${String(yearStart + 1).slice(-2)} (Apr ${yearStart} - Mar ${yearStart + 1})`
      : `Calendar Year ${yearStart} (Jan ${yearStart} - Dec ${yearStart})`;

  const periodPayrolls = payrolls
    .filter((p) => {
      if (p.employeeId !== employee.id) return false;
      const anchor = p.payrollStartDate || (p.month ? `${p.month}-01` : '');
      return anchor >= startISO && anchor <= endISO;
    })
    .sort((a, b) =>
      (a.payrollStartDate || a.month).localeCompare(b.payrollStartDate || b.month)
    );

  const periodPayments = salaryPayments
    .filter(
      (p) =>
        p.employeeId === employee.id &&
        p.status !== 'reversed' &&
        p.paymentDate >= startISO &&
        p.paymentDate <= endISO
    )
    .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));

  const periodAdvances = advances
    .filter(
      (a) =>
        a.employeeId === employee.id &&
        a.advanceDate >= startISO &&
        a.advanceDate <= endISO
    )
    .sort((a, b) => a.advanceDate.localeCompare(b.advanceDate));

  const periodAtt = attendance.filter(
    (a) => a.employeeId === employee.id && a.date >= startISO && a.date <= endISO
  );

  let loggedPresentDays = 0;
  let loggedHalfDays = 0;
  let loggedAbsentDays = 0;
  for (const a of periodAtt) {
    if (a.status === 'present') loggedPresentDays += 1;
    else if (a.status === 'half_day') loggedHalfDays += 1;
    else if (a.status === 'absent') loggedAbsentDays += 1;
  }

  let totalPayableDays = 0;
  let totalGrossEarned = 0;
  let totalPfEmployee = 0;
  let totalEsiEmployee = 0;
  let totalPfEmployer = 0;
  let totalEsiEmployer = 0;
  let totalAdvanceRecovered = 0;
  let totalOtherDeductions = 0;
  let totalDeductions = 0;
  let totalNetSalary = 0;

  const paymentPayrollIds = new Set(periodPayments.map((p) => p.payrollId));
  let legacyPaidFallback = 0;

  for (const p of periodPayrolls) {
    totalPayableDays += p.payableWorkingDays || 0;
    totalGrossEarned += p.grossEarnings || 0;
    totalPfEmployee += p.pfEmployeeDeduction || 0;
    totalEsiEmployee += p.esiEmployeeDeduction || 0;
    totalPfEmployer += p.pfEmployerContribution || 0;
    totalEsiEmployer += p.esiEmployerContribution || 0;
    totalAdvanceRecovered += p.advanceRecovery || 0;
    totalOtherDeductions += (p.otherDeductions || 0) + (p.unpaidLeaveDeduction || 0);
    totalDeductions += p.totalDeductions || 0;
    totalNetSalary += p.netSalary || 0;

    if (p.status === 'paid' && !paymentPayrollIds.has(p.id) && p.netSalary > 0) {
      legacyPaidFallback += p.netSalary;
    }
  }

  const totalAdvancesGiven = round2Export(
    periodAdvances.reduce((s, a) => s + (a.amount || 0), 0)
  );
  const directSalaryPaid = round2Export(
    periodPayments.reduce((s, p) => s + (p.amountPaid || 0), 0)
  );
  const totalSalaryDisbursed = round2Export(directSalaryPaid + legacyPaidFallback);
  const closingBalance = round2Export(totalNetSalary - totalSalaryDisbursed);

  return {
    periodLabel,
    startISO,
    endISO,
    payrolls: periodPayrolls,
    payments: periodPayments,
    advances: periodAdvances,
    loggedPresentDays,
    loggedHalfDays,
    loggedAbsentDays,
    totalPayCycles: periodPayrolls.length,
    totalPayableDays: round2Export(totalPayableDays),
    totalGrossEarned: round2Export(totalGrossEarned),
    totalPfEmployee: round2Export(totalPfEmployee),
    totalEsiEmployee: round2Export(totalEsiEmployee),
    totalPfEmployer: round2Export(totalPfEmployer),
    totalEsiEmployer: round2Export(totalEsiEmployer),
    totalAdvanceRecovered: round2Export(totalAdvanceRecovered),
    totalOtherDeductions: round2Export(totalOtherDeductions),
    totalDeductions: round2Export(totalDeductions),
    totalNetSalary: round2Export(totalNetSalary),
    totalAdvancesGiven,
    totalSalaryDisbursed,
    closingBalance,
  };
}

export function generateEmployeeAnnualPassbookPDF(params: {
  employee: Employee;
  settings: BusinessSettings;
  payrolls: PayrollRecord[];
  salaryPayments: SalaryPayment[];
  advances: SalaryAdvance[];
  attendance: AttendanceRecord[];
  periodType: AnnualPassbookPeriodType;
  yearStart: number;
}): void {
  const { employee, settings, periodType, yearStart } = params;
  const data = computeAnnualPassbookData(params);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 36, 'F');
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 36, pageWidth, 2, 'F');

  const effectiveLogoUrl = (settings.payslipLogoUrl || settings.businessLogoUrl || '').trim();
  const effectiveAddress = (
    settings.payslipAddress ||
    settings.officeAddress ||
    'Authorized Annual Statement'
  ).trim();

  let textStartX = 14;
  if (effectiveLogoUrl && effectiveLogoUrl.startsWith('data:image/')) {
    try {
      const format = effectiveLogoUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(effectiveLogoUrl, format, 14, 7, 21, 21);
      textStartX = 39;
    } catch {
      // Ignore invalid logo data URL
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(sanitizePdfText(settings.businessName.toUpperCase()), textStartX, 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(203, 213, 225);
  const addrLines = doc
    .splitTextToSize(sanitizePdfText(effectiveAddress), Math.max(55, pageWidth - textStartX - 68))
    .slice(0, 2);
  doc.text(addrLines, textStartX, 20.5);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('ANNUAL PASSBOOK', pageWidth - 14, 14.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    sanitizePdfText(
      periodType === 'financial_year'
        ? `FY ${yearStart}-${String(yearStart + 1).slice(-2)}`
        : `CY ${yearStart}`
    ),
    pageWidth - 14,
    21,
    { align: 'right' }
  );
  doc.setFontSize(7.8);
  doc.text(
    `${formatDateDDMMYYYY(data.startISO)} to ${formatDateDDMMYYYY(data.endISO)}`,
    pageWidth - 14,
    27.5,
    { align: 'right' }
  );

  // Employee Profile & Statutory IDs
  const empRows: string[][] = [
    ['Employee Name', employee.fullName, 'Employee Code', employee.employeeCode],
    ['Designation', employee.designation || '-', 'Department', employee.department || '-'],
    ['Joining Date', formatDateDDMMYYYY(employee.joiningDate || ''), 'Mobile', employee.mobile || '-'],
    [
      'Base Pay',
      employee.monthlySalary > 0
        ? `${formatINRPlain(employee.monthlySalary)} / month`
        : `${formatINRPlain(employee.dailyWage)} / day`,
      'Bank / UPI',
      employee.bankAccountNumber
        ? `${employee.bankName || ''} ${employee.bankAccountNumber}`.trim()
        : employee.upiId || '-',
    ],
  ];
  if (employee.uanNumber?.trim() || employee.esicNumber?.trim() || employee.panNumber?.trim()) {
    empRows.push([
      'EPF UAN / PAN',
      [employee.uanNumber?.trim() ? `UAN: ${employee.uanNumber.trim()}` : '', employee.panNumber?.trim() ? `PAN: ${employee.panNumber.trim()}` : '']
        .filter(Boolean)
        .join(' | ') || '-',
      'ESIC IP No.',
      employee.esicNumber?.trim() || '-',
    ]);
  }

  autoTable(doc, {
    startY: 43,
    theme: 'grid',
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 8.5 },
    styles: { fontSize: 8.2, cellPadding: 2.2, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    head: [['Employee Information', '', 'Employment & Statutory Profile', '']],
    body: empRows.map((r) => r.map((c) => sanitizePdfText(c))),
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 32, fillColor: [248, 250, 252] },
      1: { cellWidth: 59 },
      2: { fontStyle: 'bold', cellWidth: 32, fillColor: [248, 250, 252] },
      3: { cellWidth: 59 },
    },
  });

  const afterProfileY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  // Annual Summary KPI Table
  const summaryRows: string[][] = [
    [
      'Payroll Cycles Recorded',
      `${data.totalPayCycles} cycles (${data.totalPayableDays} payable days)`,
      'Gross Earnings (YTD)',
      formatINRPlain(data.totalGrossEarned),
    ],
    [
      'Employee PF / ESI Deducted',
      `${formatINRPlain(data.totalPfEmployee)} / ${formatINRPlain(data.totalEsiEmployee)}`,
      'Employer PF / ESI Share',
      `${formatINRPlain(data.totalPfEmployer)} / ${formatINRPlain(data.totalEsiEmployer)}`,
    ],
    [
      'Advances Disbursed (Period)',
      formatINRPlain(data.totalAdvancesGiven),
      'Advances Recovered in Payroll',
      formatINRPlain(data.totalAdvanceRecovered),
    ],
    [
      'Net Salary Earned (YTD)',
      formatINRPlain(data.totalNetSalary),
      'Total Salary Disbursed',
      formatINRPlain(data.totalSalaryDisbursed),
    ],
    [
      'Logged Attendance (P / H / A)',
      `${data.loggedPresentDays}P / ${data.loggedHalfDays}H / ${data.loggedAbsentDays}A`,
      data.closingBalance < 0 ? 'Closing Balance (Extra Paid)' : 'Closing Balance (Due)',
      formatINRPlain(Math.abs(data.closingBalance)),
    ],
  ];

  autoTable(doc, {
    startY: afterProfileY,
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: [255, 255, 255], fontSize: 8.5 },
    styles: { fontSize: 8.2, cellPadding: 2.3, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    head: [[`Annual Financial Summary (${sanitizePdfText(data.periodLabel)})`, '', '', '']],
    body: summaryRows.map((r) => r.map((c) => sanitizePdfText(c))),
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 48, fillColor: [248, 250, 252] },
      1: { cellWidth: 43 },
      2: { fontStyle: 'bold', cellWidth: 48, fillColor: [248, 250, 252] },
      3: { cellWidth: 43, halign: 'right', fontStyle: 'bold' },
    },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // Table 1: Month-by-Month Payroll Ledger
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Monthly Payroll Ledger', 14, afterSummaryY);

  const payrollBody: unknown[][] =
    data.payrolls.length > 0
      ? data.payrolls.map((p) => [
          sanitizePdfText(getPayrollPeriodLabel(p)),
          String(p.payableWorkingDays),
          formatINRPlain(p.grossEarnings),
          formatINRPlain((p.pfEmployeeDeduction || 0) + (p.esiEmployeeDeduction || 0)),
          formatINRPlain(p.advanceRecovery || 0),
          formatINRPlain((p.otherDeductions || 0) + (p.unpaidLeaveDeduction || 0)),
          formatINRPlain(p.netSalary),
          p.status.replace(/_/g, ' ').toUpperCase(),
        ])
      : [['No payroll statements generated in this period', '-', '-', '-', '-', '-', '-', '-']];

  if (data.payrolls.length > 0) {
    payrollBody.push([
      { content: 'TOTAL', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      { content: String(data.totalPayableDays), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
      { content: formatINRPlain(data.totalGrossEarned), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
      { content: formatINRPlain(data.totalPfEmployee + data.totalEsiEmployee), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
      { content: formatINRPlain(data.totalAdvanceRecovered), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
      { content: formatINRPlain(data.totalOtherDeductions), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
      { content: formatINRPlain(data.totalNetSalary), styles: { fontStyle: 'bold', fillColor: [241, 245, 249], halign: 'right' } },
      { content: '', styles: { fillColor: [241, 245, 249] } },
    ]);
  }

  autoTable(doc, {
    startY: afterSummaryY + 2.5,
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: [255, 255, 255], fontSize: 7.5 },
    styles: { fontSize: 7.4, cellPadding: 2, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    head: [['Pay Period', 'Days', 'Gross', 'PF+ESI', 'Adv. Rec.', 'Other Ded.', 'Net Salary', 'Status']],
    body: payrollBody as never,
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const afterLedgerY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  // Table 2: Disbursements & Advances Transaction Log
  const txRows: Array<{ date: string; type: string; detail: string; mode: string; amount: string }> = [
    ...data.payments.map((p) => ({
      date: p.paymentDate,
      type: 'Salary Payment',
      detail: `${p.receiptNumber}${p.transactionRef ? ` (${p.transactionRef})` : ''}`,
      mode: getPaymentMethodLabel(p.paymentMethod),
      amount: formatINRPlain(p.amountPaid),
    })),
    ...data.advances.map((a) => ({
      date: a.advanceDate,
      type: 'Salary Advance',
      detail: `${a.reason || 'Advance'} (${a.status === 'settled' ? 'Settled' : `Bal ${formatINRPlain(a.outstandingBalance)}`})`,
      mode: 'Advance',
      amount: formatINRPlain(a.amount),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  let startTxY = afterLedgerY;
  if (startTxY > 245) {
    doc.addPage();
    startTxY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Disbursement & Advance Transaction History', 14, startTxY);

  autoTable(doc, {
    startY: startTxY + 2.5,
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 7.5 },
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    head: [['Date', 'Transaction Type', 'Reference / Remarks', 'Mode', 'Amount']],
    body:
      txRows.length > 0
        ? txRows.map((t) => [
            formatDateDDMMYYYY(t.date),
            t.type,
            sanitizePdfText(t.detail),
            sanitizePdfText(t.mode),
            t.amount,
          ])
        : [['-', 'No disbursements or advances recorded in this period', '-', '-', '-']],
    columnStyles: {
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Signatures on final page
  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  let sigY = finalY;
  if (sigY > 268) {
    doc.addPage();
    sigY = 30;
  }

  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 74, sigY);
  doc.line(pageWidth - 74, sigY, pageWidth - 14, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Authorized Signatory (Employer)', 14, sigY + 5);
  doc.text('Employee Signature', pageWidth - 14, sigY + 5, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    sanitizePdfText(
      `Generated via ${settings.businessName} | ${data.periodLabel} | Generated on ${formatDateDDMMYYYY(
        new Date().toISOString().slice(0, 10)
      )}`
    ),
    pageWidth / 2,
    287,
    { align: 'center' }
  );

  const safeCode = (employee.employeeCode || employee.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const tag =
    periodType === 'financial_year'
      ? `FY${yearStart}-${String(yearStart + 1).slice(-2)}`
      : `CY${yearStart}`;
  doc.save(`AnnualPassbook_${safeCode}_${tag}.pdf`);
}

export type EmployeeCertificateType = 'salary_certificate' | 'experience_letter';

export function generateEmployeeCertificatePDF(params: {
  type: EmployeeCertificateType;
  employee: Employee;
  settings: BusinessSettings;
  payrolls: PayrollRecord[];
  purpose?: string;
  includeRecentSalaryTable?: boolean;
  employmentStatus?: 'currently_employed' | 'relieved';
  relievingDate?: string;
  remarks?: string;
  issueDate?: string;
}): void {
  const {
    type,
    employee,
    settings,
    payrolls,
    purpose = 'Official Verification / Bank Purpose',
    includeRecentSalaryTable = true,
    employmentStatus = employee.status === 'active' ? 'currently_employed' : 'relieved',
    relievingDate = '',
    remarks = '',
    issueDate = new Date().toISOString().slice(0, 10),
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 18;
  const contentWidth = pageWidth - marginX * 2;

  // Official Agency Letterhead Banner
  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 34, pageWidth, 2, 'F');

  const effectiveLogoUrl = (settings.payslipLogoUrl || settings.businessLogoUrl || '').trim();
  const effectiveAddress = (
    settings.payslipAddress ||
    settings.officeAddress ||
    ''
  ).trim();

  let textStartX = marginX;
  if (effectiveLogoUrl && effectiveLogoUrl.startsWith('data:image/')) {
    try {
      const format = effectiveLogoUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(effectiveLogoUrl, format, marginX, 6.5, 20, 20);
      textStartX = marginX + 25;
    } catch {
      // Ignore invalid logo
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(sanitizePdfText(settings.businessName.toUpperCase()), textStartX, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(203, 213, 225);
  if (effectiveAddress) {
    const lines = doc.splitTextToSize(sanitizePdfText(effectiveAddress), pageWidth - textStartX - marginX).slice(0, 2);
    doc.text(lines, textStartX, 21.5);
  }

  // Reference Number & Issue Date Row
  const refPrefix = type === 'salary_certificate' ? 'SAL' : 'EXP';
  const refNo = `REF/${refPrefix}/${issueDate.slice(0, 4)}/${employee.employeeCode || employee.id}`;
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(sanitizePdfText(`Ref. No.: ${refNo}`), marginX, 46);
  doc.text(`Date: ${formatDateDDMMYYYY(issueDate)}`, pageWidth - marginX, 46, { align: 'right' });

  // Formal Title
  doc.setTextColor(11, 25, 44);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('TO WHOMSOEVER IT MAY CONCERN', pageWidth / 2, 60, { align: 'center' });
  doc.setDrawColor(11, 25, 44);
  doc.setLineWidth(0.5);
  doc.line(pageWidth / 2 - 44, 62, pageWidth / 2 + 44, 62);

  doc.setFontSize(10.5);
  doc.setTextColor(5, 150, 105);
  doc.text(
    type === 'salary_certificate'
      ? 'SALARY & EMPLOYMENT CERTIFICATE'
      : 'EXPERIENCE & SERVICE CERTIFICATE',
    pageWidth / 2,
    69,
    { align: 'center' }
  );

  let cursorY = 82;
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);

  const joiningFormatted = employee.joiningDate
    ? formatDateDDMMYYYY(employee.joiningDate)
    : 'the date of joining';
  const roleDesc = [employee.designation, employee.department].filter(Boolean).join(' - ') || 'Staff Member';

  const writeParagraph = (text: string, gapAfter = 6) => {
    const wrapped = doc.splitTextToSize(sanitizePdfText(text), contentWidth);
    doc.text(wrapped, marginX, cursorY, { lineHeightFactor: 1.45 });
    cursorY += wrapped.length * 5.8 + gapAfter;
  };

  if (type === 'salary_certificate') {
    const payPhrase =
      employee.monthlySalary > 0
        ? `a gross monthly salary of ${formatINRPlain(employee.monthlySalary)} (${numberToIndianWords(
            employee.monthlySalary
          )})`
        : `a daily wage rate of ${formatINRPlain(employee.dailyWage)} (${numberToIndianWords(
            employee.dailyWage
          )}) per working day`;

    const statusPhrase =
      employmentStatus === 'currently_employed'
        ? `is currently employed with ${settings.businessName} since ${joiningFormatted}`
        : `was employed with ${settings.businessName} from ${joiningFormatted}${
            relievingDate ? ` to ${formatDateDDMMYYYY(relievingDate)}` : ''
          }`;

    writeParagraph(
      `This is to certify that ${employee.fullName} (Employee ID: ${employee.employeeCode}), working as ${roleDesc}, ${statusPhrase}.`
    );

    writeParagraph(
      `As per our official payroll records, ${employee.fullName} draws ${payPhrase}.`
    );

    // Compact Employee & Statutory Identification Box
    const idRows: string[][] = [
      ['Employee Name', employee.fullName, 'Employee Code', employee.employeeCode],
      ['Designation', employee.designation || '-', 'Department', employee.department || '-'],
      ['Date of Joining', joiningFormatted, 'Base Remuneration', employee.monthlySalary > 0 ? `${formatINRPlain(employee.monthlySalary)} / month` : `${formatINRPlain(employee.dailyWage)} / day`],
    ];
    if (employee.panNumber?.trim() || employee.uanNumber?.trim() || employee.esicNumber?.trim()) {
      idRows.push([
        'PAN / EPF UAN',
        [employee.panNumber?.trim() || '-', employee.uanNumber?.trim() ? `UAN ${employee.uanNumber.trim()}` : '']
          .filter(Boolean)
          .join(' | '),
        'ESIC IP No.',
        employee.esicNumber?.trim() || '-',
      ]);
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59], lineColor: [203, 213, 225] },
      body: idRows.map((r) => r.map((c) => sanitizePdfText(c))),
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 32, fillColor: [248, 250, 252] },
        1: { cellWidth: 55 },
        2: { fontStyle: 'bold', cellWidth: 32, fillColor: [248, 250, 252] },
        3: { cellWidth: 55 },
      },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

    // Optional Recent Payroll Summary Table (last 6 statements)
    const recentPayrolls = payrolls
      .filter((p) => p.employeeId === employee.id)
      .sort((a, b) =>
        (b.payrollStartDate || b.month).localeCompare(a.payrollStartDate || a.month)
      )
      .slice(0, 6)
      .reverse();

    if (includeRecentSalaryTable && recentPayrolls.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('Recent Salary Disbursement Summary:', marginX, cursorY);
      cursorY += 3;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        headStyles: { fillColor: [11, 25, 44], textColor: [255, 255, 255], fontSize: 8 },
        styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
        head: [['Pay Period', 'Payable Days', 'Gross Earned', 'Deductions', 'Net Salary']],
        body: recentPayrolls.map((p) => [
          sanitizePdfText(getPayrollPeriodLabel(p)),
          String(p.payableWorkingDays),
          formatINRPlain(p.grossEarnings),
          formatINRPlain(p.totalDeductions),
          formatINRPlain(p.netSalary),
        ]),
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
        },
      });
      cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    writeParagraph(
      `This certificate is issued upon the specific request of the employee for the purpose of ${
        purpose.trim() || 'official verification'
      }, without any financial guarantee or liability on the part of ${settings.businessName}.`
    );
  } else {
    // Experience / Employment Service Letter
    const endPhrase =
      employmentStatus === 'relieved' && relievingDate
        ? `to ${formatDateDDMMYYYY(relievingDate)}`
        : employmentStatus === 'relieved'
        ? 'until their date of relieving'
        : 'to the present date and continues to be a valued member of our team';

    writeParagraph(
      `This is to certify that ${employee.fullName} (Employee ID: ${employee.employeeCode}) has been employed with ${settings.businessName} in the capacity of ${roleDesc} from ${joiningFormatted} ${endPhrase}.`
    );

    const defaultRemarks =
      'During the tenure with our agency, we have found their work performance, punctuality, integrity, and professional conduct to be consistently sincere and satisfactory.';
    writeParagraph(remarks.trim() || defaultRemarks);

    if (employmentStatus === 'relieved') {
      writeParagraph(
        `We thank ${employee.fullName} for their dedicated service and contribution to ${settings.businessName} and wish them every success in all future endeavors.`
      );
    } else {
      writeParagraph(
        `This employment verification letter is issued at the request of ${employee.fullName} for official reference.`
      );
    }

    // Service Summary Box
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: { fontSize: 8.8, cellPadding: 2.8, textColor: [30, 41, 59], lineColor: [203, 213, 225] },
      body: [
        ['Employee Name', employee.fullName, 'Employee Code', employee.employeeCode],
        ['Designation', employee.designation || '-', 'Department', employee.department || '-'],
        [
          'Date of Joining',
          joiningFormatted,
          employmentStatus === 'relieved' ? 'Relieving Date' : 'Employment Status',
          employmentStatus === 'relieved'
            ? relievingDate
              ? formatDateDDMMYYYY(relievingDate)
              : 'Relieved'
            : 'Currently Employed (Active)',
        ],
      ].map((r) => r.map((c) => sanitizePdfText(c))),
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 34, fillColor: [248, 250, 252] },
        1: { cellWidth: 53 },
        2: { fontStyle: 'bold', cellWidth: 36, fillColor: [248, 250, 252] },
        3: { cellWidth: 51 },
      },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
  }

  // Authorized Signatory & Stamp Block
  const sigStartY = Math.min(242, Math.max(cursorY + 12, 200));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 25, 44);
  doc.text(sanitizePdfText(`For ${settings.businessName}`), marginX, sigStartY);

  doc.setDrawColor(148, 163, 184);
  doc.line(marginX, sigStartY + 20, marginX + 62, sigStartY + 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Authorized Signatory', marginX, sigStartY + 25);
  doc.text('(Name, Designation & Agency Seal)', marginX, sigStartY + 30);

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    sanitizePdfText(
      `${settings.businessName} | Official Document Ref: ${refNo} | Issued on ${formatDateDDMMYYYY(issueDate)}`
    ),
    pageWidth / 2,
    286,
    { align: 'center' }
  );

  const safeCode = (employee.employeeCode || employee.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const prefix = type === 'salary_certificate' ? 'SalaryCertificate' : 'ExperienceLetter';
  doc.save(`${prefix}_${safeCode}_${issueDate}.pdf`);
}

