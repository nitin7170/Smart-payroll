import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Pure-Node PNG encoder for crisp navy + emerald brand icons with safe-zone maskable variant
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = maskable ? 0.16 : 0.0;
  const scale = 1 - pad * 2;

  const setPx = (x, y, r, g, b, a = 255) => {
    const idx = (y * size + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Base dark navy #0B192C
      let r = 11, g = 25, b = 44;

      // Normalized coordinates in [0, 1] inside safe zone
      const nx = (x / size - pad) / scale;
      const ny = (y / size - pad) / scale;

      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        // Subtle inner frame border (#10B981 at low opacity blended onto navy)
        const inOuter = nx >= 0.07 && nx <= 0.93 && ny >= 0.07 && ny <= 0.93;
        const inInner = nx >= 0.088 && nx <= 0.912 && ny >= 0.088 && ny <= 0.912;
        if (inOuter && !inInner) {
          r = 14; g = 65; b = 72;
        }

        // Bold geometric "J" mark in crisp white
        const topBar = nx >= 0.31 && nx <= 0.56 && ny >= 0.28 && ny <= 0.37;
        const stem = nx >= 0.45 && nx <= 0.56 && ny >= 0.28 && ny <= 0.62;
        const cxJ = 0.405;
        const cyJ = 0.61;
        const distJ = Math.hypot(nx - cxJ, ny - cyJ);
        const hook = ny >= 0.60 && distJ <= 0.155 && distJ >= 0.065;

        if (topBar || stem || hook) {
          r = 255; g = 255; b = 255;
        }

        // Emerald verification badge circle + white check
        const cxC = 0.66;
        const cyC = 0.63;
        const distC = Math.hypot(nx - cxC, ny - cyC);
        if (distC <= 0.125) {
          r = 5; g = 150; b = 105; // #059669
          // White checkmark strokes inside circle
          const dx = nx - cxC;
          const dy = ny - cyC;
          // Segment 1: (-0.05, 0.0) to (-0.015, 0.038)
          const d1 = Math.abs((dy - 0.038) - ((0.038 - 0.0) / (-0.015 - -0.05)) * (dx - -0.015));
          const in1 = dx >= -0.055 && dx <= -0.01 && dy >= -0.01 && dy <= 0.05 && d1 < 0.017;
          // Segment 2: (-0.015, 0.038) to (0.055, -0.035)
          const d2 = Math.abs((dy - 0.038) - ((-0.035 - 0.038) / (0.055 - -0.015)) * (dx - -0.015));
          const in2 = dx >= -0.02 && dx <= 0.06 && dy >= -0.045 && dy <= 0.048 && d2 < 0.017;
          if (in1 || in2) {
            r = 255; g = 255; b = 255;
          }
        }
      }

      setPx(x, y, r, g, b, 255);
    }
  }

  return encodePNG(size, size, rgba);
}

const pubDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(pubDir, { recursive: true });
fs.writeFileSync(path.join(pubDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(pubDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(pubDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), renderIcon(180, false));
console.log('Generated PWA PNG icons successfully.');
