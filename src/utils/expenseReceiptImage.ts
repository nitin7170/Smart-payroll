import jsPDF from 'jspdf';
import type { BusinessSettings, Employee, ExpenseClaim } from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRPlain,
  numberToIndianWords,
} from './calculations';
import { getPaymentMethodLabel } from '../services/paymentService';
import type { DigestLanguage } from './bilingualDigest';

export interface GeneratedExpenseReceiptImage {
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

const CATEGORY_LABELS_HI: Record<string, string> = {
  food: 'भोजन (Food)',
  travel: 'यात्रा (Travel)',
  fuel: 'ईंधन (Fuel)',
  mobile: 'मोबाइल (Mobile)',
  medical: 'चिकित्सा (Medical)',
  other: 'अन्य (Other)',
};

const CATEGORY_LABELS_EN: Record<string, string> = {
  food: 'Food',
  travel: 'Travel',
  fuel: 'Fuel',
  mobile: 'Mobile',
  medical: 'Medical',
  other: 'Other',
};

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
  maxLines = 3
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
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(`${last}…`).width > maxWidth && last.length > 2) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = `${last.replace(/…$/, '')}…`;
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
        else reject(new Error('Unable to export expense payment receipt image.'));
      },
      'image/png',
      1.0
    );
  });
}

export function buildBilingualExpensePaymentText(params: {
  expense: ExpenseClaim;
  employee: Employee | undefined;
  settings: BusinessSettings;
  lang: DigestLanguage;
}): string {
  const { expense, employee, settings, lang } = params;
  const isBusiness = expense.expenseScope === 'business';
  const payeeName = employee?.fullName || expense.employeeName;
  const empCode = employee?.employeeCode ? ` (${employee.employeeCode})` : '';
  const paidDate = formatDateDDMMYYYY(expense.reimbursementDate || expense.expenseDate);
  const methodLabel = expense.reimbursementMethod
    ? getPaymentMethodLabel(expense.reimbursementMethod)
    : 'Cash';

  if (lang === 'hi') {
    const title = isBusiness
      ? 'व्यवसाय व्यय भुगतान रसीद (Business Expense Receipt)'
      : 'व्यय प्रतिपूर्ति भुगतान रसीद (Expense Reimbursement Receipt)';
    const catLabel = CATEGORY_LABELS_HI[expense.category] || expense.category;
    return [
      `*${settings.businessName}*`,
      title,
      `━━━━━━━━━━━━━━━━━━`,
      `रसीद / क्लेम क्र.: ${expense.claimCode}`,
      `${isBusiness ? 'खाता' : 'कर्मचारी'}: *${payeeName}*${empCode}`,
      `श्रेणी: ${catLabel}`,
      `व्यय दिनांक: ${formatDateDDMMYYYY(expense.expenseDate)}`,
      `भुगतान दिनांक: ${paidDate}`,
      `भुगतान माध्यम: ${methodLabel}`,
      ...(expense.transactionRef ? [`ट्रांज़ैक्शन Ref: ${expense.transactionRef}`] : []),
      `भुगतान राशि: *${formatINR(expense.amount)}*`,
      `विवरण: ${expense.description}`,
      ...(expense.reviewNote ? [`टिप्पणी: ${expense.reviewNote}`] : []),
      `स्थिति: भुगतान पूर्ण (Paid / Reimbursed)`,
    ].join('\n');
  }

  const title = isBusiness
    ? 'Business Expense Payment Receipt'
    : 'Expense Reimbursement Payment Receipt';
  const catLabel = CATEGORY_LABELS_EN[expense.category] || expense.category;
  return [
    `*${settings.businessName}*`,
    title,
    `━━━━━━━━━━━━━━━━━━`,
    `Receipt / Claim No: ${expense.claimCode}`,
    `${isBusiness ? 'Account' : 'Employee'}: *${payeeName}*${empCode}`,
    `Category: ${catLabel}`,
    `Expense Date: ${formatDateDDMMYYYY(expense.expenseDate)}`,
    `Payment Date: ${paidDate}`,
    `Payment Mode: ${methodLabel}`,
    ...(expense.transactionRef ? [`Ref / UTR: ${expense.transactionRef}`] : []),
    `Amount Paid: *${formatINRPlain(expense.amount)}*`,
    `Description: ${expense.description}`,
    ...(expense.reviewNote ? [`Remarks: ${expense.reviewNote}`] : []),
    `Status: PAID / REIMBURSED`,
  ].join('\n');
}

export async function generateExpenseReceiptImage(params: {
  expense: ExpenseClaim;
  employee: Employee | undefined;
  settings: BusinessSettings;
  lang: DigestLanguage;
}): Promise<GeneratedExpenseReceiptImage> {
  const { expense, employee, settings, lang } = params;
  const isHi = lang === 'hi';
  const isBusiness = expense.expenseScope === 'business';
  const payeeName = employee?.fullName || expense.employeeName || 'Employee';
  const empCode = employee?.employeeCode || '';
  const paidDateStr = formatDateDDMMYYYY(expense.reimbursementDate || expense.expenseDate);
  const expDateStr = formatDateDDMMYYYY(expense.expenseDate);
  const methodLabel = expense.reimbursementMethod
    ? getPaymentMethodLabel(expense.reimbursementMethod)
    : isHi
    ? 'नकद (Cash)'
    : 'Cash';
  const catLabel = isHi
    ? CATEGORY_LABELS_HI[expense.category] || expense.category
    : CATEGORY_LABELS_EN[expense.category] || expense.category;
  const businessName = settings.businessName || 'Jain Gases Agency';
  const businessMeta = [
    settings.payslipAddress || settings.officeAddress,
    settings.contactPhone ? `Ph: ${settings.contactPhone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const wordsLine = isHi
    ? `भुगतान माध्यम: ${methodLabel} · श्रेणी: ${catLabel}`
    : `In words: ${numberToIndianWords(expense.amount)}`;

  const width = 900;
  const outerPad = 36;
  const cardX = outerPad;
  const cardY = outerPad;
  const cardW = width - outerPad * 2;
  const innerPad = 40;
  const contentX = cardX + innerPad;
  const contentW = cardW - innerPad * 2;

  const scratch = document.createElement('canvas').getContext('2d');
  if (!scratch) {
    throw new Error('Canvas 2D context unavailable.');
  }

  const colGap = 28;
  const halfColW = (contentW - colGap) / 2;

  scratch.font = `600 21px ${FONT_STACK}`;
  const detailPairs: Array<{
    leftLabel: string;
    leftValue: string;
    rightLabel: string;
    rightValue: string;
  }> = [
    {
      leftLabel: isBusiness
        ? isHi
          ? 'व्यय खाता'
          : 'Expense Account'
        : isHi
        ? 'कर्मचारी का नाम'
        : 'Employee Name',
      leftValue: empCode ? `${payeeName} (${empCode})` : payeeName,
      rightLabel: isHi ? 'व्यय श्रेणी' : 'Expense Category',
      rightValue: catLabel,
    },
    {
      leftLabel: isHi ? 'व्यय दिनांक' : 'Expense Date',
      leftValue: expDateStr,
      rightLabel: isHi ? 'भुगतान दिनांक व माध्यम' : 'Payment Date & Mode',
      rightValue: `${paidDateStr} · ${methodLabel}`,
    },
    {
      leftLabel: isHi ? 'ट्रांज़ैक्शन संदर्भ / UTR' : 'Transaction Ref / UTR',
      leftValue: expense.transactionRef || '—',
      rightLabel: isHi ? 'स्वीकृति / भुगतानकर्ता' : 'Approved / Paid By',
      rightValue: expense.approvedBy || (isHi ? 'एडमिन' : 'Admin'),
    },
    {
      leftLabel: isHi ? 'व्यय का विवरण' : 'Description / Purpose',
      leftValue: expense.description || '—',
      rightLabel: isHi ? 'टिप्पणी' : 'Remarks',
      rightValue: expense.reviewNote || '—',
    },
  ];

  const rowHeights = detailPairs.map((pair) => {
    const leftLines = wrapTextLines(scratch, pair.leftValue, halfColW, 2);
    const rightLines = wrapTextLines(scratch, pair.rightValue, halfColW, 2);
    const maxLines = Math.max(leftLines.length, rightLines.length);
    return 26 + maxLines * 28 + 20;
  });

  scratch.font = `500 18px ${FONT_STACK}`;
  const wordsLines = wrapTextLines(scratch, wordsLine, contentW - 48, 2);

  const headerH = businessMeta ? 156 : 136;
  const heroH = 148 + (wordsLines.length - 1) * 24;
  const detailsTotalH = rowHeights.reduce((sum, h) => sum + h, 0) + 12;
  const footerH = 142;

  const cardH = headerH + 32 + heroH + 28 + detailsTotalH + footerH;
  const height = cardH + outerPad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas context.');
  }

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

  // Brand Header Banner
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
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'JG';
    ctx.fillStyle = '#0B192C';
    ctx.font = `800 26px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2 + 1);
  }

  const titleX = logoX + logoBoxSize + 20;
  const rightMetaW = 250;
  const maxBrandW = cardX + cardW - innerPad - rightMetaW - titleX - 16;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 30px ${FONT_STACK}`;
  const brandLines = wrapTextLines(ctx, businessName, maxBrandW, 1);
  ctx.fillText(brandLines[0], titleX, cardY + (businessMeta ? 66 : 74));

  ctx.fillStyle = '#CBD5E1';
  ctx.font = `500 17px ${FONT_STACK}`;
  if (businessMeta) {
    const metaLines = wrapTextLines(ctx, businessMeta, maxBrandW, 2);
    metaLines.forEach((line, idx) => {
      ctx.fillText(line, titleX, cardY + 98 + idx * 23);
    });
  } else {
    ctx.fillText(
      isHi ? 'अधिकृत व्यय भुगतान वाउचर' : 'Authorized Expense Payment Voucher',
      titleX,
      cardY + 102
    );
  }

  const rightEdge = cardX + cardW - innerPad;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6EE7B7';
  ctx.font = `800 18px ${FONT_STACK}`;
  ctx.fillText(
    isBusiness
      ? isHi
        ? 'व्यय भुगतान रसीद'
        : 'EXPENSE RECEIPT'
      : isHi
      ? 'प्रतिपूर्ति रसीद'
      : 'REIMBURSEMENT',
    rightEdge,
    cardY + 60
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 16px ${MONO_STACK}`;
  ctx.fillText(expense.claimCode, rightEdge, cardY + 88);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(
    isHi ? `दिनांक: ${paidDateStr}` : `Date: ${paidDateStr}`,
    rightEdge,
    cardY + 114
  );

  // Hero Amount Block
  let cursorY = cardY + headerH + 32;
  drawRoundedRect(ctx, contentX, cursorY, contentW, heroH, 20);
  ctx.fillStyle = '#ECFDF5';
  ctx.fill();
  ctx.strokeStyle = '#A7F3D0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#047857';
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillText(
    isBusiness
      ? isHi
        ? 'भुगतान की गई व्यय राशि'
        : 'EXPENSE AMOUNT PAID'
      : isHi
      ? 'प्रतिपूर्ति भुगतान राशि'
      : 'REIMBURSEMENT PAID',
    contentX + 24,
    cursorY + 38
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#065F46';
  ctx.font = `800 16px ${FONT_STACK}`;
  ctx.fillText(
    isHi ? 'स्थिति: भुगतान पूर्ण' : 'STATUS: PAID / REIMBURSED',
    contentX + contentW - 24,
    cursorY + 38
  );

  ctx.textAlign = 'left';
  ctx.fillStyle = '#064E3B';
  ctx.font = `800 54px ${FONT_STACK}`;
  ctx.fillText(formatINR(expense.amount), contentX + 24, cursorY + 102);

  ctx.fillStyle = '#475569';
  ctx.font = `500 18px ${FONT_STACK}`;
  wordsLines.forEach((line, idx) => {
    ctx.fillText(line, contentX + 24, cursorY + 132 + idx * 24);
  });

  cursorY += heroH + 28;

  // 2-Column Details Grid
  detailPairs.forEach((pair, rowIndex) => {
    const rowH = rowHeights[rowIndex];
    const leftX = contentX;
    const rightX = contentX + halfColW + colGap;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 15px ${FONT_STACK}`;
    ctx.fillText(pair.leftLabel, leftX, cursorY + 18);
    ctx.fillText(pair.rightLabel, rightX, cursorY + 18);

    ctx.font = `700 21px ${FONT_STACK}`;
    ctx.fillStyle = '#0F172A';
    const leftLines = wrapTextLines(ctx, pair.leftValue, halfColW, 2);
    leftLines.forEach((line, idx) => {
      ctx.fillText(line, leftX, cursorY + 48 + idx * 28);
    });

    const rightLines = wrapTextLines(ctx, pair.rightValue, halfColW, 2);
    rightLines.forEach((line, idx) => {
      ctx.fillText(line, rightX, cursorY + 48 + idx * 28);
    });

    cursorY += rowH;
    ctx.beginPath();
    ctx.moveTo(contentX, cursorY - 6);
    ctx.lineTo(contentX + contentW, cursorY - 6);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // Signatures & Footer
  const sigLineY = cursorY + 68;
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
  ctx.fillText(
    isHi ? 'अधिकृत हस्ताक्षर (नियोक्ता)' : 'Authorized Signatory',
    contentX,
    sigLineY + 24
  );
  ctx.textAlign = 'right';
  ctx.fillText(
    isBusiness
      ? isHi
        ? 'प्राप्तकर्ता हस्ताक्षर'
        : 'Receiver Acknowledgement'
      : isHi
      ? 'कर्मचारी स्वीकृति'
      : 'Employee Acknowledgement',
    contentX + contentW,
    sigLineY + 24
  );

  const generatedDate = formatDateDDMMYYYY(new Date().toISOString().slice(0, 10));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 13.5px ${FONT_STACK}`;
  ctx.fillText(
    isHi
      ? `${businessName} द्वारा इलेक्ट्रॉनिक रूप से जनरेट · ${expense.claimCode} · ${generatedDate}`
      : `Generated electronically via ${businessName} · ${expense.claimCode} · ${generatedDate}`,
    width / 2,
    cardY + cardH - 22
  );

  const blob = await canvasToBlob(canvas);
  const dataUrl = canvas.toDataURL('image/png');
  const safeCode = expense.claimCode.replace(/[^a-zA-Z0-9_-]/g, '') || 'EXP';
  const fileName = `ExpenseReceipt_${safeCode}_${lang.toUpperCase()}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return { dataUrl, blob, file, fileName, width, height };
}

export function downloadExpenseReceiptImage(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function shareExpenseReceiptImageFile(params: {
  image: GeneratedExpenseReceiptImage;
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
  downloadExpenseReceiptImage(image.dataUrl, image.fileName);
  return 'downloaded';
}

export function generateExpenseReceiptPDF(
  expense: ExpenseClaim,
  employee: Employee | undefined,
  settings: BusinessSettings
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const isBusiness = expense.expenseScope === 'business';
  const payeeName = employee?.fullName || expense.employeeName;
  const paidDate = formatDateDDMMYYYY(expense.reimbursementDate || expense.expenseDate);
  const methodLabel = expense.reimbursementMethod
    ? getPaymentMethodLabel(expense.reimbursementMethod)
    : 'Cash';

  // Header band
  doc.setFillColor(11, 25, 44);
  doc.rect(0, 0, pageW, 92, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings.businessName || 'Jain Gases Agency', 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    isBusiness ? 'BUSINESS EXPENSE PAYMENT VOUCHER' : 'EXPENSE REIMBURSEMENT RECEIPT',
    40,
    62
  );
  doc.text(`Claim No: ${expense.claimCode}`, pageW - 40, 42, { align: 'right' });
  doc.text(`Paid Date: ${paidDate}`, pageW - 40, 62, { align: 'right' });

  // Amount banner
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(40, 114, pageW - 80, 74, 10, 10, 'FD');
  doc.setTextColor(4, 120, 87);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(isBusiness ? 'EXPENSE AMOUNT PAID' : 'REIMBURSEMENT PAID', 58, 138);
  doc.setTextColor(6, 78, 59);
  doc.setFontSize(22);
  doc.text(formatINRPlain(expense.amount), 58, 168);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`In words: ${numberToIndianWords(expense.amount)}`, 220, 165);

  // Details table
  let y = 224;
  const rows: Array<[string, string]> = [
    [isBusiness ? 'Account' : 'Employee', `${payeeName}${employee?.employeeCode ? ` (${employee.employeeCode})` : ''}`],
    ['Category', CATEGORY_LABELS_EN[expense.category] || expense.category],
    ['Expense Date', formatDateDDMMYYYY(expense.expenseDate)],
    ['Payment Date', paidDate],
    ['Payment Mode', methodLabel],
    ['Transaction Ref / UTR', expense.transactionRef || '—'],
    ['Approved / Paid By', expense.approvedBy || 'Admin'],
    ['Description', expense.description || '—'],
    ...(expense.reviewNote ? [['Remarks', expense.reviewNote] as [string, string]] : []),
    ['Status', 'PAID / REIMBURSED'],
  ];

  rows.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(label, 44, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(value, pageW - 220);
    doc.text(wrapped, 190, y);
    const lineH = Math.max(24, wrapped.length * 14 + 10);
    doc.setDrawColor(226, 232, 240);
    doc.line(40, y + lineH - 14, pageW - 40, y + lineH - 14);
    y += lineH;
  });

  // Signatures
  const sigY = Math.min(720, y + 60);
  doc.setDrawColor(148, 163, 184);
  doc.line(40, sigY, 210, sigY);
  doc.line(pageW - 210, sigY, pageW - 40, sigY);
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Authorized Signatory', 40, sigY + 16);
  doc.text(isBusiness ? 'Receiver Acknowledgement' : 'Employee Acknowledgement', pageW - 40, sigY + 16, {
    align: 'right',
  });

  const safeCode = expense.claimCode.replace(/[^a-zA-Z0-9_-]/g, '') || 'EXP';
  doc.save(`ExpenseReceipt_${safeCode}.pdf`);
}
