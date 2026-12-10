import type { BusinessSettings, Employee, SalaryPayment } from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRPlain,
  formatShortDate,
  numberToIndianWords,
} from './calculations';
import { getPaymentMethodLabel } from '../services/paymentService';
import type { DigestLanguage } from './bilingualDigest';

function formatCompactPeriod(startDate: string, endDate: string): string {
  if (!startDate || !endDate) return startDate || endDate || '—';
  return `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`;
}

export interface GeneratedPaymentReceiptImage {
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
        else reject(new Error('Unable to export salary payment receipt image.'));
      },
      'image/png',
      1.0
    );
  });
}

export function buildBilingualSalaryPaymentText(params: {
  payment: SalaryPayment;
  employee: Employee | undefined;
  settings: BusinessSettings;
  lang: DigestLanguage;
}): string {
  const { payment, employee, settings, lang } = params;
  const empName = employee?.fullName || payment.employeeName;
  const empCode = employee?.employeeCode || payment.employeeCode || payment.employeeId;
  const periodLabel = formatCompactPeriod(payment.payrollStartDate, payment.payrollEndDate);
  const methodLabel = getPaymentMethodLabel(payment.paymentMethod);

  if (lang === 'hi') {
    const statusText =
      payment.status === 'reversed'
        ? 'रद्द / वापस (Reversed)'
        : payment.status === 'partial'
        ? 'आंशिक भुगतान (Partial)'
        : 'पूर्ण भुगतान (Paid)';
    return [
      `*${settings.businessName}*`,
      `वेतन भुगतान रसीद (Salary Payment Receipt)`,
      `━━━━━━━━━━━━━━━━━━`,
      `रसीद क्र.: ${payment.receiptNumber}`,
      `कर्मचारी: *${empName}* (${empCode})`,
      `वेतन अवधि: ${periodLabel}`,
      `भुगतान दिनांक: ${formatDateDDMMYYYY(payment.paymentDate)}`,
      `भुगतान माध्यम: ${methodLabel}`,
      ...(payment.transactionRef ? [`ट्रांज़ैक्शन Ref: ${payment.transactionRef}`] : []),
      `भुगतान राशि: *${formatINR(payment.amountPaid)}*`,
      `कुल भुगतान: ${formatINR(payment.cumulativePaidAfter)}`,
      `शेष बकाया: *${formatINR(payment.remainingBalanceAfter)}*`,
      `स्थिति: ${statusText}`,
      ...(payment.remarks ? [`टिप्पणी: ${payment.remarks}`] : []),
    ].join('\n');
  }

  const statusText =
    payment.status === 'reversed'
      ? 'REVERSED'
      : payment.status === 'partial'
      ? 'PARTIALLY PAID'
      : 'PAID IN FULL';
  return [
    `*${settings.businessName}*`,
    `Salary Payment Receipt`,
    `━━━━━━━━━━━━━━━━━━`,
    `Receipt No: ${payment.receiptNumber}`,
    `Employee: *${empName}* (${empCode})`,
    `Salary Period: ${periodLabel}`,
    `Payment Date: ${formatDateDDMMYYYY(payment.paymentDate)}`,
    `Mode: ${methodLabel}`,
    ...(payment.transactionRef ? [`Ref / UTR: ${payment.transactionRef}`] : []),
    `Amount Paid: *${formatINRPlain(payment.amountPaid)}*`,
    `Total Paid: ${formatINRPlain(payment.cumulativePaidAfter)}`,
    `Balance Remaining: *${formatINRPlain(payment.remainingBalanceAfter)}*`,
    `Status: ${statusText}`,
    ...(payment.remarks ? [`Remarks: ${payment.remarks}`] : []),
  ].join('\n');
}

export async function generatePaymentReceiptImage(params: {
  payment: SalaryPayment;
  employee: Employee | undefined;
  settings: BusinessSettings;
  lang: DigestLanguage;
}): Promise<GeneratedPaymentReceiptImage> {
  const { payment, employee, settings, lang } = params;
  const isHi = lang === 'hi';
  const isReversed = payment.status === 'reversed';
  const isPartial = payment.status === 'partial';

  const empName = employee?.fullName || payment.employeeName || 'Employee';
  const empCode = employee?.employeeCode || payment.employeeCode || payment.employeeId || '—';
  const deptDesig = [employee?.designation, employee?.department].filter(Boolean).join(' · ') || '—';
  const paymentDateStr = formatDateDDMMYYYY(payment.paymentDate);
  const periodLabel = formatCompactPeriod(payment.payrollStartDate, payment.payrollEndDate);
  const methodLabel = getPaymentMethodLabel(payment.paymentMethod);
  const businessName = settings.businessName || 'Jain Gases Agency';
  const businessMeta = [
    settings.payslipAddress || settings.officeAddress,
    settings.contactPhone ? `Ph: ${settings.contactPhone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const wordsLine = isHi
    ? `भुगतान माध्यम: ${methodLabel} · वेतन अवधि: ${periodLabel}`
    : `In words: ${numberToIndianWords(payment.amountPaid)}`;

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
      leftLabel: isHi ? 'कर्मचारी का नाम' : 'Employee Name',
      leftValue: `${empName} (${empCode})`,
      rightLabel: isHi ? 'पद / विभाग' : 'Role & Department',
      rightValue: deptDesig,
    },
    {
      leftLabel: isHi ? 'वेतन अवधि' : 'Salary Period',
      leftValue: periodLabel,
      rightLabel: isHi ? 'भुगतान दिनांक व माध्यम' : 'Payment Date & Mode',
      rightValue: `${paymentDateStr} · ${methodLabel}`,
    },
    {
      leftLabel: isHi ? 'ट्रांज़ैक्शन संदर्भ / UTR' : 'Transaction Ref / UTR',
      leftValue: payment.transactionRef || '—',
      rightLabel: isHi ? 'दर्जकर्ता' : 'Recorded By',
      rightValue: payment.recordedByName || (isHi ? 'एडमिन' : 'Admin'),
    },
  ];

  if (payment.remarks) {
    detailPairs.push({
      leftLabel: isHi ? 'टिप्पणी / विवरण' : 'Remarks',
      leftValue: payment.remarks,
      rightLabel: isHi ? 'रसीद संख्या' : 'Receipt Number',
      rightValue: payment.receiptNumber,
    });
  }

  const rowHeights = detailPairs.map((pair) => {
    const leftLines = wrapTextLines(scratch, pair.leftValue, halfColW, 2);
    const rightLines = wrapTextLines(scratch, pair.rightValue, halfColW, 2);
    const maxLines = Math.max(leftLines.length, rightLines.length);
    return 26 + maxLines * 28 + 20;
  });

  scratch.font = `500 18px ${FONT_STACK}`;
  const wordsLines = wrapTextLines(scratch, wordsLine, contentW - 48, 2);

  const reversalNoticeText = isReversed
    ? isHi
      ? `यह भुगतान रद्द किया गया (${payment.reversedByName || 'एडमिन'}): ${payment.reversalReason || '—'}`
      : `Reversed by ${payment.reversedByName || 'Admin'}: ${payment.reversalReason || '—'}`
    : '';
  const reversalLines = isReversed
    ? wrapTextLines(scratch, reversalNoticeText, contentW - 40, 2)
    : [];
  const reversalBoxH = isReversed ? 26 + reversalLines.length * 24 + 16 : 0;

  const headerH = businessMeta ? 156 : 136;
  const heroH = 148 + (wordsLines.length - 1) * 24;
  const detailsTotalH = rowHeights.reduce((sum, h) => sum + h, 0) + 12;
  const summaryH = 122;
  const footerH = 140;

  const cardH =
    headerH +
    32 +
    heroH +
    (reversalBoxH ? reversalBoxH + 18 : 0) +
    28 +
    detailsTotalH +
    20 +
    summaryH +
    footerH;
  const height = cardH + outerPad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas context.');
  }

  // 1. Neutral Outer Backdrop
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

  // 2. Top Brand Header Banner (Deep Navy -> Slate Blue)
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

  // Left brand text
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
      isHi ? 'अधिकृत वेतन भुगतान वाउचर' : 'Authorized Salary Disbursement Receipt',
      titleX,
      cardY + 102
    );
  }

  // Right receipt tag & number
  const rightEdge = cardX + cardW - innerPad;
  ctx.textAlign = 'right';
  ctx.fillStyle = isReversed ? '#FDA4AF' : '#6EE7B7';
  ctx.font = `800 18px ${FONT_STACK}`;
  ctx.fillText(isHi ? 'वेतन भुगतान रसीद' : 'SALARY RECEIPT', rightEdge, cardY + 60);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 16px ${MONO_STACK}`;
  ctx.fillText(payment.receiptNumber, rightEdge, cardY + 88);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(
    isHi ? `दिनांक: ${paymentDateStr}` : `Date: ${paymentDateStr}`,
    rightEdge,
    cardY + 114
  );

  // 3. Hero Amount Block
  let cursorY = cardY + headerH + 32;
  drawRoundedRect(ctx, contentX, cursorY, contentW, heroH, 20);
  ctx.fillStyle = isReversed ? '#FFF1F2' : isPartial ? '#EEF2FF' : '#ECFDF5';
  ctx.fill();
  ctx.strokeStyle = isReversed ? '#FECDD3' : isPartial ? '#C7D2FE' : '#A7F3D0';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = isReversed ? '#BE123C' : isPartial ? '#4338CA' : '#047857';
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillText(
    isHi ? 'भुगतान की गई वेतन राशि' : 'SALARY AMOUNT PAID',
    contentX + 24,
    cursorY + 38
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isReversed ? '#9F1239' : isPartial ? '#3730A3' : '#065F46';
  ctx.font = `800 16px ${FONT_STACK}`;
  const statusLabel = isReversed
    ? isHi
      ? 'स्थिति: रद्द (REVERSED)'
      : 'STATUS: REVERSED'
    : isPartial
    ? isHi
      ? 'स्थिति: आंशिक भुगतान'
      : 'STATUS: PARTIAL PAYMENT'
    : isHi
    ? 'स्थिति: पूर्ण भुगतान'
    : 'STATUS: PAID IN FULL';
  ctx.fillText(statusLabel, contentX + contentW - 24, cursorY + 38);

  ctx.textAlign = 'left';
  ctx.fillStyle = isReversed ? '#9F1239' : '#064E3B';
  ctx.font = `800 54px ${FONT_STACK}`;
  ctx.fillText(formatINR(payment.amountPaid), contentX + 24, cursorY + 102);

  ctx.fillStyle = '#475569';
  ctx.font = `500 18px ${FONT_STACK}`;
  wordsLines.forEach((line, idx) => {
    ctx.fillText(line, contentX + 24, cursorY + 132 + idx * 24);
  });

  cursorY += heroH;

  // Optional Reversal Banner
  if (reversalBoxH > 0) {
    cursorY += 18;
    drawRoundedRect(ctx, contentX, cursorY, contentW, reversalBoxH, 14);
    ctx.fillStyle = '#FFE4E6';
    ctx.fill();
    ctx.strokeStyle = '#FDA4AF';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9F1239';
    ctx.font = `600 16px ${FONT_STACK}`;
    reversalLines.forEach((line, idx) => {
      ctx.fillText(line, contentX + 20, cursorY + 30 + idx * 24);
    });
    cursorY += reversalBoxH;
  }

  // 4. 2-Column Structured Details Grid
  cursorY += 28;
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

  // 5. Financial Summary Strip (3 balanced columns)
  cursorY += 24;
  drawRoundedRect(ctx, contentX, cursorY, contentW, summaryH, 18);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const summaryCols = [
    {
      label: isHi ? 'स्वीकृत शुद्ध वेतन' : 'Approved Net Salary',
      value: formatINR(payment.approvedNetSalary),
      color: '#0F172A',
    },
    {
      label: isHi ? 'कुल भुगतान' : 'Total Paid',
      value: formatINR(payment.cumulativePaidAfter),
      color: '#059669',
    },
    {
      label: isHi ? 'शेष बकाया' : 'Remaining Balance',
      value: formatINR(payment.remainingBalanceAfter),
      color: payment.remainingBalanceAfter > 0 ? '#D97706' : '#059669',
    },
  ];

  const colW = contentW / 3;
  summaryCols.forEach((col, idx) => {
    const cx = contentX + idx * colW + colW / 2;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(contentX + idx * colW, cursorY + 22);
      ctx.lineTo(contentX + idx * colW, cursorY + summaryH - 22);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 15px ${FONT_STACK}`;
    ctx.fillText(col.label, cx, cursorY + 44);

    ctx.fillStyle = col.color;
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.fillText(col.value, cx, cursorY + 88);
  });

  cursorY += summaryH;

  // 6. Signature & Electronic Footer
  const sigLineY = cursorY + 66;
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
  ctx.fillText(
    isHi ? 'कर्मचारी स्वीकृति' : 'Employee Acknowledgement',
    contentX + contentW,
    sigLineY + 24
  );

  const generatedDate = formatDateDDMMYYYY(new Date().toISOString().slice(0, 10));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 13.5px ${FONT_STACK}`;
  ctx.fillText(
    isHi
      ? `${businessName} द्वारा इलेक्ट्रॉनिक रूप से जनरेट · ${payment.receiptNumber} · ${generatedDate}`
      : `Generated electronically via ${businessName} · ${payment.receiptNumber} · ${generatedDate}`,
    width / 2,
    cardY + cardH - 22
  );

  const blob = await canvasToBlob(canvas);
  const dataUrl = canvas.toDataURL('image/png');
  const safeEmpCode = empCode.replace(/[^a-zA-Z0-9_-]/g, '') || 'EMP';
  const safeReceipt = payment.receiptNumber.replace(/[^a-zA-Z0-9_-]/g, '') || 'RCP';
  const fileName = `SalaryReceipt_${safeEmpCode}_${safeReceipt}_${lang.toUpperCase()}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return { dataUrl, blob, file, fileName, width, height };
}

export function downloadPaymentReceiptImage(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function sharePaymentReceiptImageFile(params: {
  image: GeneratedPaymentReceiptImage;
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

  downloadPaymentReceiptImage(image.dataUrl, image.fileName);
  return 'downloaded';
}
