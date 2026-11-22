import QRCode from 'qrcode';

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;

export function normalizeUpiId(raw: string | undefined | null): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, '').slice(0, 100);
}

export function isValidUpiId(raw: string | undefined | null): boolean {
  const clean = normalizeUpiId(raw);
  return UPI_ID_REGEX.test(clean);
}

export interface UpiPayLinkParams {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
  transactionRef?: string;
}

/**
 * Builds an official NPCI UPI deep-link URI (`upi://pay?...`) compatible with
 * Google Pay, PhonePe, Paytm, BHIM, and all Indian banking UPI apps.
 */
export function buildUpiPaymentUri(params: UpiPayLinkParams): string {
  const pa = normalizeUpiId(params.upiId);
  const pn = (params.payeeName || 'Employee').trim().slice(0, 60);
  const am = Math.max(0, Math.round(params.amount * 100) / 100).toFixed(2);
  const tn = (params.note || 'Salary Payment').replace(/[^\w\s\-./]/g, '').trim().slice(0, 80);

  const search = new URLSearchParams();
  search.set('pa', pa);
  search.set('pn', pn);
  if (Number(am) > 0) {
    search.set('am', am);
  }
  search.set('cu', 'INR');
  if (tn) {
    search.set('tn', tn);
  }
  if (params.transactionRef) {
    const cleanTr = params.transactionRef.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 35);
    if (cleanTr) search.set('tr', cleanTr);
  }
  return `upi://pay?${search.toString()}`;
}

export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  return QRCode.toDataURL(upiUri, {
    width: 220,
    margin: 2,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}
