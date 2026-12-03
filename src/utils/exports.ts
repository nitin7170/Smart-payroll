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
  const combinedOtherDeductions =
    Math.round(((payroll.otherDeductions || 0) + (payroll.advanceRecovery || 0)) * 100) / 100;
  if (combinedOtherDeductions > 0) {
    deductionRows.push(['Other Deductions', formatINRPlain(combinedOtherDeductions)]);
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
  if (hasCompanyBank) {
    autoTable(doc, {
      startY: afterEarnY + 29,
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
  const bodyRows: [string, string, string, string][] = [
    ['Employee Name', employee?.fullName || advance.employeeName, 'Employee ID', empCode],
    ['Department', employee?.department || '—', 'Designation', employee?.designation || '—'],
    ['Payment Date', formatDateDDMMYYYY(advance.advanceDate), 'Remarks / Reason', advance.reason || 'Salary Advance'],
    ['Advance Amount', formatINRPlain(advance.amount), 'Monthly Recovery', `${formatINRPlain(advance.monthlyRecoveryAmount)} / mo`],
    ['Total Recovered', formatINRPlain(advance.recoveredAmount), 'Outstanding Balance', formatINRPlain(advance.outstandingBalance)],
    ['Status', isSettled ? 'SETTLED / COMPLETED' : 'ACTIVE', 'Recorded By', advance.recordedBy || 'Administrator'],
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
