/**
 * Zero-API-key UIDAI Offline Aadhaar Verification utilities:
 * 1. Verhoeff mathematical checksum validator for 12-digit Aadhaar numbers.
 * 2. UIDAI Legacy XML QR parser (<PrintLetterBarcodeData ... />).
 * 3. UIDAI Secure QR (v2/v3/v4 BigInt + zlib/gzip compressed bytes) parser.
 * 4. UIDAI Offline Paperless e-KYC XML parser (<OfflinePaperlessKyc>) with optional
 *    Share-Code + Mobile SHA-256 hash verification (Web Crypto API).
 */

// Verhoeff multiplication, permutation, and inverse tables
const VERHOEFF_D: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function normalizeAadhaarDigits(input: string): string {
  return (input || '').replace(/\D/g, '').slice(0, 12);
}

/**
 * Validates a 12-digit Indian Aadhaar number using UIDAI's Verhoeff checksum algorithm.
 * Valid Aadhaar numbers never begin with 0 or 1.
 */
export function isValidAadhaarNumber(input: string): boolean {
  const digits = normalizeAadhaarDigits(input);
  if (digits.length !== 12) return false;
  if (digits[0] === '0' || digits[0] === '1') return false;

  let c = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]);
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][digit]];
  }
  return c === 0;
}

export interface ParsedAadhaarOfflineData {
  source: 'uidai_qr' | 'uidai_xml';
  formatLabel: string;
  aadhaarNumber?: string; // Full 12 digits (legacy XML QR)
  last4Digits?: string; // Last 4 digits (Secure QR / Paperless e-KYC XML)
  referenceId?: string;
  fullName: string;
  dob?: string;
  gender?: string;
  careOf?: string;
  address: string;
  pincode?: string;
  mobileHash?: string; // SHA-256 hash of mobile + shareCode (when present)
  photoDataUrl?: string; // Embedded JPEG photo from Offline XML <Pht>
  hasDigitalSignature: boolean;
}

function joinAddressParts(parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => (p || '').trim())
    .filter((p) => p.length > 0 && p.toLowerCase() !== 'null')
    .join(', ');
}

function bytesFromDecimalBigInt(decimalStr: string): Uint8Array {
  let n = BigInt(decimalStr.trim());
  if (n <= 0n) return new Uint8Array(0);
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.push(Number(n & 0xffn));
    n >>= 8n;
  }
  bytes.reverse();
  return new Uint8Array(bytes);
}

async function decompressBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;

  // Try standard zlib ('deflate'), then 'gzip', then raw deflate
  const formats: Array<'deflate' | 'gzip' | 'deflate-raw'> = ['deflate', 'gzip', 'deflate-raw'];
  for (const fmt of formats) {
    try {
      const ds = new DecompressionStream(fmt);
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(compressed.byteLength);
      copy.set(compressed);
      await writer.write(copy);
      await writer.close();

      const reader = ds.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.byteLength;
        }
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
      }
      if (out.byteLength > 20) return out;
    } catch {
      // Try next stream format
    }
  }
  return null;
}

function splitBytesByDelimiter(bytes: Uint8Array, delimiter = 0xff, maxFields = 18): string[] {
  const decoder = new TextDecoder('iso-8859-1');
  const fields: string[] = [];
  let start = 0;

  for (let i = 0; i < bytes.length && fields.length < maxFields; i++) {
    if (bytes[i] === delimiter) {
      fields.push(decoder.decode(bytes.subarray(start, i)));
      start = i + 1;
    }
  }
  return fields;
}

function parseLegacyXmlQr(raw: string): ParsedAadhaarOfflineData | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('<') || !trimmed.includes('PrintLetterBarcodeData')) {
    return null;
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'text/xml');
  const node = doc.querySelector('PrintLetterBarcodeData');
  if (!node) return null;

  const uid = normalizeAadhaarDigits(node.getAttribute('uid') || '');
  const fullName = (node.getAttribute('name') || '').trim();
  if (!fullName && !uid) return null;

  const address = joinAddressParts([
    node.getAttribute('co'),
    node.getAttribute('house'),
    node.getAttribute('street'),
    node.getAttribute('lm'),
    node.getAttribute('loc'),
    node.getAttribute('vtc'),
    node.getAttribute('subdist'),
    node.getAttribute('dist'),
    node.getAttribute('state'),
    node.getAttribute('pc'),
  ]);

  return {
    source: 'uidai_qr',
    formatLabel: 'UIDAI Aadhaar XML QR',
    aadhaarNumber: uid.length === 12 ? uid : undefined,
    last4Digits: uid.length >= 4 ? uid.slice(-4) : undefined,
    fullName,
    dob: (node.getAttribute('dob') || node.getAttribute('yob') || '').trim() || undefined,
    gender: (node.getAttribute('gender') || '').trim() || undefined,
    careOf: (node.getAttribute('co') || '').trim() || undefined,
    address,
    pincode: (node.getAttribute('pc') || '').trim() || undefined,
    hasDigitalSignature: false,
  };
}

/**
 * Parses UIDAI Secure QR code payload (either BigInt numeric v2/v3/v4 Secure QR or Legacy XML QR).
 */
export async function parseAadhaarQrPayload(
  rawQrText: string
): Promise<ParsedAadhaarOfflineData | null> {
  const trimmed = (rawQrText || '').trim();
  if (!trimmed) return null;

  // 1. Legacy XML QR format
  if (trimmed.startsWith('<')) {
    return parseLegacyXmlQr(trimmed);
  }

  // 2. New UIDAI Secure QR (pure base-10 huge integer)
  if (/^\d{50,}$/.test(trimmed)) {
    try {
      const compressed = bytesFromDecimalBigInt(trimmed);
      const decompressed = await decompressBytes(compressed);
      if (!decompressed) return null;

      // In UIDAI Secure QR v2+, the first field is version ('V2'/'V3'/'V4'), followed by email/mobile indicator.
      // In v1, field 0 is email/mobile indicator ('0'|'1'|'2'|'3').
      const rawFields = splitBytesByDelimiter(decompressed, 0xff, 20);
      if (rawFields.length < 8) return null;

      let offset = 0;
      let formatLabel = 'UIDAI Secure QR';
      if (/^V\d+$/i.test(rawFields[0].trim())) {
        formatLabel = `UIDAI Secure QR (${rawFields[0].trim().toUpperCase()})`;
        offset = 1;
      }

      const indicator = rawFields[offset]?.trim() || '0';
      const referenceId = (rawFields[offset + 1] || '').trim();
      const fullName = (rawFields[offset + 2] || '').trim();
      const dob = (rawFields[offset + 3] || '').trim();
      const gender = (rawFields[offset + 4] || '').trim();
      const careOf = (rawFields[offset + 5] || '').trim();
      const district = (rawFields[offset + 6] || '').trim();
      const landmark = (rawFields[offset + 7] || '').trim();
      const house = (rawFields[offset + 8] || '').trim();
      const location = (rawFields[offset + 9] || '').trim();
      const pincode = (rawFields[offset + 10] || '').trim();
      const postOffice = (rawFields[offset + 11] || '').trim();
      const state = (rawFields[offset + 12] || '').trim();
      const street = (rawFields[offset + 13] || '').trim();
      const subDistrict = (rawFields[offset + 14] || '').trim();
      const vtc = (rawFields[offset + 15] || '').trim();

      if (!fullName) return null;

      const last4Digits =
        referenceId.length >= 4 && /^\d{4}/.test(referenceId)
          ? referenceId.slice(0, 4)
          : undefined;

      const address = joinAddressParts([
        careOf,
        house,
        street,
        landmark,
        location,
        vtc,
        postOffice,
        subDistrict,
        district,
        state,
        pincode,
      ]);

      // Note: Secure QR carries a 256-byte UIDAI RSA signature at the tail of the decompressed payload.
      const hasMobileHash = indicator === '2' || indicator === '3';
      void hasMobileHash;

      return {
        source: 'uidai_qr',
        formatLabel,
        referenceId: referenceId || undefined,
        last4Digits,
        fullName,
        dob: dob || undefined,
        gender: gender || undefined,
        careOf: careOf || undefined,
        address,
        pincode: pincode || undefined,
        hasDigitalSignature: decompressed.byteLength > 280,
      };
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Parses UIDAI Offline Paperless e-KYC XML downloaded from myaadhaar.uidai.gov.in.
 */
export function parseUidaiOfflineKycXml(xmlText: string): ParsedAadhaarOfflineData | null {
  const trimmed = (xmlText || '').trim();
  if (!trimmed.startsWith('<')) return null;

  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'text/xml');
  if (doc.querySelector('parsererror')) return null;

  const root = doc.querySelector('OfflinePaperlessKyc');
  const poi = doc.querySelector('Poi');
  const poa = doc.querySelector('Poa');
  if (!root && !poi) return null;

  const referenceId = (root?.getAttribute('referenceId') || '').trim();
  const fullName = (poi?.getAttribute('name') || '').trim();
  if (!fullName) return null;

  const last4Digits =
    referenceId.length >= 4 && /^\d{4}/.test(referenceId)
      ? referenceId.slice(0, 4)
      : undefined;

  const address = joinAddressParts([
    poa?.getAttribute('careof'),
    poa?.getAttribute('house'),
    poa?.getAttribute('street'),
    poa?.getAttribute('landmark'),
    poa?.getAttribute('loc'),
    poa?.getAttribute('vtc'),
    poa?.getAttribute('po'),
    poa?.getAttribute('subdist'),
    poa?.getAttribute('dist'),
    poa?.getAttribute('state'),
    poa?.getAttribute('pc'),
  ]);

  const rawPht = (doc.querySelector('Pht')?.textContent || '').replace(/\s+/g, '');
  const photoDataUrl =
    rawPht.length > 100 && rawPht.length < 140000
      ? `data:image/jpeg;base64,${rawPht}`
      : undefined;

  const hasDigitalSignature = Boolean(
    doc.querySelector('Signature') || doc.getElementsByTagName('Signature').length > 0
  );

  return {
    source: 'uidai_xml',
    formatLabel: 'UIDAI Offline Paperless e-KYC XML',
    referenceId: referenceId || undefined,
    last4Digits,
    fullName,
    dob: (poi?.getAttribute('dob') || '').trim() || undefined,
    gender: (poi?.getAttribute('gender') || '').trim() || undefined,
    careOf: (poa?.getAttribute('careof') || '').trim() || undefined,
    address,
    pincode: (poa?.getAttribute('pc') || '').trim() || undefined,
    mobileHash: (poi?.getAttribute('m') || '').trim() || undefined,
    photoDataUrl,
    hasDigitalSignature,
  };
}

/**
 * Verifies a 10-digit mobile number against UIDAI's Offline e-KYC mobile SHA-256 hash.
 * Per UIDAI spec: hash = SHA256^(N)(mobile + shareCode), where N = max(1, lastDigitOfAadhaar).
 */
export async function verifyUidaiMobileHash(params: {
  mobileNumber: string;
  shareCode: string;
  expectedHash: string;
  aadhaarLastDigit: number;
}): Promise<boolean> {
  const { mobileNumber, shareCode, expectedHash, aadhaarLastDigit } = params;
  const cleanMobile = mobileNumber.replace(/\D/g, '').slice(-10);
  const cleanShare = shareCode.trim();
  const expected = expectedHash.trim().toLowerCase();
  if (cleanMobile.length !== 10 || !cleanShare || !expected || !crypto?.subtle) {
    return false;
  }

  const iterations = aadhaarLastDigit === 0 ? 1 : Math.min(9, Math.max(1, aadhaarLastDigit));
  const encoder = new TextEncoder();
  let current = `${cleanMobile}${cleanShare}`;

  for (let i = 0; i < iterations; i++) {
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(current));
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    current = hex;
  }

  return current.toLowerCase() === expected;
}
