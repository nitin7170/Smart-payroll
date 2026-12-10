import type { BusinessSettings, Employee, SalaryAdvance } from '../types/models';
import {
  formatDateDDMMYYYY,
  formatINR,
  numberToIndianWords,
} from './calculations';
import type { DigestLanguage } from './bilingualDigest';

export interface GeneratedAdvanceReceiptImage {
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
      // Handle overly long single token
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
        else reject(new Error('Unable to export receipt image.'));
      },
      'image/png',
      1.0
    );
  });
}

export async function generateAdvanceReceiptImage(params: {
  advance: SalaryAdvance;
  employee: Employee | undefined;
  settings: BusinessSettings;
  lang: DigestLanguage;
}): Promise<GeneratedAdvanceReceiptImage> {
  const { advance, employee, settings, lang } = params;
  const isHi = lang === 'hi';
  const isSettled = advance.status === 'settled' || advance.outstandingBalance <= 0;

  const empName = employee?.fullName || advance.employeeName || 'Employee';
  const empCode = employee?.employeeCode || advance.employeeId || '—';
  const deptDesig = [employee?.designation, employee?.department].filter(Boolean).join(' · ') || '—';
  const paymentDateStr = formatDateDDMMYYYY(advance.advanceDate);
  const businessName = settings.businessName || 'Jain Gases Agency';
  const businessMeta = [settings.officeAddress, settings.contactPhone ? `Ph: ${settings.contactPhone}` : '']
    .filter(Boolean)
    .join(' · ');

  const assignedCycleValue =
    advance.adjustedInPreviousMonth && advance.targetPayrollLabel
      ? isHi
        ? `पिछले माह में समायोजित (${advance.targetPayrollLabel})`
        : `Adjusted in Prev Month (${advance.targetPayrollLabel})`
      : advance.targetPayrollLabel ||
        (isHi ? 'ऑटो (वर्तमान / अगला वेतन चक्र)' : 'Auto (Same / Next Unpaid Cycle)');

  const reasonValue = advance.reason || (isHi ? 'वेतन एडवांस' : 'Salary Advance');
  const recordedByValue = advance.recordedBy || (isHi ? 'एडमिन' : 'Admin');
  const wordsLine = isHi
    ? `मासिक कटौती योजना: ${
        advance.monthlyRecoveryAmount > 0
          ? `${formatINR(advance.monthlyRecoveryAmount)} / माह`
          : 'अगले वेतन में समायोजन'
      }`
    : `In words: ${numberToIndianWords(advance.amount)}`;

  const width = 900;
  const outerPad = 36;
  const cardX = outerPad;
  const cardY = outerPad;
  const cardW = width - outerPad * 2;
  const innerPad = 40;
  const contentX = cardX + innerPad;
  const contentW = cardW - innerPad * 2;

  // Measure dynamic row text heights first using a scratch context
  const scratch = document.createElement('canvas').getContext('2d');
  if (!scratch) {
    throw new Error('Canvas 2D context unavailable.');
  }

  const colGap = 28;
  const halfColW = (contentW - colGap) / 2;

  scratch.font = `600 22px ${FONT_STACK}`;
  const detailPairs: Array<{
    leftLabel: string;
    leftValue: string;
    rightLabel: string;
    rightValue: string;
    highlightRight?: boolean;
  }> = [
    {
      leftLabel: isHi ? 'कर्मचारी का नाम' : 'Employee Name',
      leftValue: `${empName} (${empCode})`,
      rightLabel: isHi ? 'पद / विभाग' : 'Role & Department',
      rightValue: deptDesig,
    },
    {
      leftLabel: isHi ? 'भुगतान दिनांक' : 'Payment Date',
      leftValue: paymentDateStr,
      rightLabel: isHi ? 'नियत वेतन चक्र' : 'Assigned Salary Cycle',
      rightValue: assignedCycleValue,
      highlightRight: Boolean(advance.adjustedInPreviousMonth),
    },
    {
      leftLabel: isHi ? 'कारण / विवरण' : 'Reason / Remarks',
      leftValue: reasonValue,
      rightLabel: isHi ? 'दर्जकर्ता' : 'Recorded By',
      rightValue: recordedByValue,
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
  const summaryH = 122;
  const recoveryNoteH = !isHi && advance.monthlyRecoveryAmount > 0 ? 48 : 0;
  const footerH = 140;

  const cardH =
    headerH +
    32 +
    heroH +
    28 +
    detailsTotalH +
    20 +
    summaryH +
    (recoveryNoteH ? recoveryNoteH + 16 : 0) +
    footerH;
  const height = cardH + outerPad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas context.');
  }

  // 1. Clean Neutral Outer Backdrop (looks crisp in both light & dark WhatsApp themes)
  ctx.fillStyle = '#EEF2F7';
  ctx.fillRect(0, 0, width, height);

  // Subtle card shadow
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Hairline outer border
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2. Navy Brand Header Banner
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
  headerGrad.addColorStop(0, '#0B192C');
  headerGrad.addColorStop(1, '#163560');
  drawTopRoundedRect(ctx, cardX, cardY, cardW, headerH, 28);
  ctx.fillStyle = headerGrad;
  ctx.fill();

  // Load business logo safely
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
    const initials = businessName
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

  // Business name + address on left
  const titleX = logoX + logoBoxSize + 20;
  const rightMetaW = 240;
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
      isHi ? 'अधिकृत वेतन एडवांस वाउचर' : 'Authorized Salary Advance Voucher',
      titleX,
      cardY + 102
    );
  }

  // Receipt title + ref on right
  const rightEdge = cardX + cardW - innerPad;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7DD3FC';
  ctx.font = `800 18px ${FONT_STACK}`;
  ctx.fillText(isHi ? 'एडवांस भुगतान रसीद' : 'ADVANCE RECEIPT', rightEdge, cardY + 60);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 16px ${MONO_STACK}`;
  ctx.fillText(advance.id, rightEdge, cardY + 88);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(
    isHi ? `दिनांक: ${paymentDateStr}` : `Date: ${paymentDateStr}`,
    rightEdge,
    cardY + 114
  );

  // 3. Hero Amount Banner
  let cursorY = cardY + headerH + 32;
  drawRoundedRect(ctx, contentX, cursorY, contentW, heroH, 20);
  ctx.fillStyle = isSettled ? '#ECFDF5' : '#EFF6FF';
  ctx.fill();
  ctx.strokeStyle = isSettled ? '#A7F3D0' : '#BFDBFE';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top row inside hero: label + status
  ctx.textAlign = 'left';
  ctx.fillStyle = isSettled ? '#047857' : '#1D4ED8';
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillText(
    isHi ? 'दिया गया वेतन एडवांस' : 'SALARY ADVANCE GIVEN',
    contentX + 24,
    cursorY + 38
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isSettled ? '#065F46' : '#B45309';
  ctx.font = `800 16px ${FONT_STACK}`;
  ctx.fillText(
    isSettled
      ? isHi
        ? 'स्थिति: पूर्ण चुकता'
        : 'STATUS: SETTLED'
      : isHi
      ? 'स्थिति: सक्रिय (बकाया)'
      : 'STATUS: ACTIVE',
    contentX + contentW - 24,
    cursorY + 38
  );

  // Main amount
  ctx.textAlign = 'left';
  ctx.fillStyle = isSettled ? '#064E3B' : '#0F172A';
  ctx.font = `800 54px ${FONT_STACK}`;
  ctx.fillText(formatINR(advance.amount), contentX + 24, cursorY + 102);

  // Amount in words / subtitle
  ctx.fillStyle = '#475569';
  ctx.font = `500 18px ${FONT_STACK}`;
  wordsLines.forEach((line, idx) => {
    ctx.fillText(line, contentX + 24, cursorY + 132 + idx * 24);
  });

  // 4. Structured 2-Column Details Grid
  cursorY += heroH + 28;
  detailPairs.forEach((pair, rowIndex) => {
    const rowH = rowHeights[rowIndex];
    const leftX = contentX;
    const rightX = contentX + halfColW + colGap;

    // Labels
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 15px ${FONT_STACK}`;
    ctx.fillText(pair.leftLabel, leftX, cursorY + 18);
    ctx.fillText(pair.rightLabel, rightX, cursorY + 18);

    // Values
    ctx.font = `700 21px ${FONT_STACK}`;
    ctx.fillStyle = '#0F172A';
    const leftLines = wrapTextLines(ctx, pair.leftValue, halfColW, 2);
    leftLines.forEach((line, idx) => {
      ctx.fillText(line, leftX, cursorY + 48 + idx * 28);
    });

    ctx.fillStyle = pair.highlightRight ? '#4338CA' : '#0F172A';
    const rightLines = wrapTextLines(ctx, pair.rightValue, halfColW, 2);
    rightLines.forEach((line, idx) => {
      ctx.fillText(line, rightX, cursorY + 48 + idx * 28);
    });

    cursorY += rowH;
    // Hairline row divider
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
      label: isHi ? 'कुल एडवांस' : 'Advance Given',
      value: formatINR(advance.amount),
      color: '#0F172A',
    },
    {
      label: isHi ? 'वसूल / कटौती' : 'Recovered',
      value: formatINR(advance.recoveredAmount),
      color: '#059669',
    },
    {
      label: isHi ? 'बकाया राशि' : 'Remaining Balance',
      value: formatINR(advance.outstandingBalance),
      color: advance.outstandingBalance > 0 ? '#D97706' : '#059669',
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

  // Optional Monthly Recovery Note (English)
  if (recoveryNoteH > 0) {
    cursorY += 16;
    drawRoundedRect(ctx, contentX, cursorY, contentW, recoveryNoteH, 12);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(
      `Monthly Recovery Plan: ${formatINR(advance.monthlyRecoveryAmount)} / month`,
      contentX + 20,
      cursorY + 30
    );
    cursorY += recoveryNoteH;
  }

  // 6. Signature & Footer
  const sigLineY = cursorY + 66;
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1.5;

  // Left signature line
  ctx.beginPath();
  ctx.moveTo(contentX, sigLineY);
  ctx.lineTo(contentX + 240, sigLineY);
  ctx.stroke();

  // Right signature line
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

  // Quiet bottom timestamp line
  const generatedDate = formatDateDDMMYYYY(new Date().toISOString().slice(0, 10));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 13.5px ${FONT_STACK}`;
  ctx.fillText(
    isHi
      ? `${businessName} द्वारा इलेक्ट्रॉनिक रूप से जनरेट · ${advance.id} · ${generatedDate}`
      : `Generated electronically via ${businessName} · ${advance.id} · ${generatedDate}`,
    width / 2,
    cardY + cardH - 22
  );

  const blob = await canvasToBlob(canvas);
  const dataUrl = canvas.toDataURL('image/png');
  const safeEmpCode = empCode.replace(/[^a-zA-Z0-9_-]/g, '') || 'EMP';
  const fileName = `AdvanceReceipt_${safeEmpCode}_${advance.advanceDate}_${lang.toUpperCase()}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return { dataUrl, blob, file, fileName, width, height };
}

export function downloadAdvanceReceiptImage(dataUrl: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function shareAdvanceReceiptImageFile(params: {
  image: GeneratedAdvanceReceiptImage;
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
      // Fall through to PNG download if Web Share with files is blocked (e.g., desktop / embedded iframe)
    }
  }

  downloadAdvanceReceiptImage(image.dataUrl, image.fileName);
  return 'downloaded';
}
