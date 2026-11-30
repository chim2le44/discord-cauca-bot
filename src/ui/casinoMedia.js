import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import zlib from 'node:zlib';

const WIDTH = 480;
const HEIGHT = 300;
const REVEAL_WIDTH = 400;
const REVEAL_HEIGHT = 250;
export const REVEAL_DURATION_MS = 6550;
const CX = 240;
const CY = 144;
const PLATE_X = CX - 132;
const PLATE_Y = CY - 132;

const SLOT_CENTERS = [
  [193, 171], // 0: Bottom-Left
  [287, 171], // 1: Bottom-Right
  [240, 90]   // 2: Top
];

const BOWL_HALF = 108;
const BOWL_R = 99;
const LID_CLOSED = [CX, CY];
const LID_PEEK_1 = [304, 107];
const LID_PEEK_2 = [176, 107];
const LID_PEEK_3 = [240, 218];
const LID_EXIT = [460, 255];

const DEFAULT_ASSETS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../assets/casino'
);

// ============================================================================
// Pure-JS PNG Codec & GIF89a LZW Encoder (0 external dependencies)
// ============================================================================
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = data.length;
  const out = Buffer.allocUnsafe(len + 12);
  out.writeUInt32BE(len, 0);
  out.write(type, 4, 4, 'ascii');
  if (len > 0) data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + len)), 8 + len);
  return out;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24 || buf.subarray(0, 8).compare(PNG_SIG) !== 0) {
    throw new Error('Invalid PNG signature');
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = null;
  let trns = null;
  const idatParts = [];

  let off = 8;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8) throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * channels;
  const inflated = zlib.inflateSync(Buffer.concat(idatParts));
  const raw = new Uint8Array(height * stride);

  let srcOff = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = inflated[srcOff++];
    const rowOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = inflated[srcOff++];
      const a = x >= channels ? raw[rowOff + x - channels] : 0;
      const b = y > 0 ? raw[prevOff + x] : 0;
      const c = (y > 0 && x >= channels) ? raw[prevOff + x - channels] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      raw[rowOff + x] = recon;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  const pxCount = width * height;
  if (colorType === 6) {
    rgba.set(raw);
  } else if (colorType === 2) {
    for (let i = 0; i < pxCount; i += 1) {
      rgba[i * 4] = raw[i * 3];
      rgba[i * 4 + 1] = raw[i * 3 + 1];
      rgba[i * 4 + 2] = raw[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  } else if (colorType === 0) {
    for (let i = 0; i < pxCount; i += 1) {
      const g = raw[i];
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = 255;
    }
  } else if (colorType === 4) {
    for (let i = 0; i < pxCount; i += 1) {
      const g = raw[i * 2];
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = raw[i * 2 + 1];
    }
  } else if (colorType === 3 && palette) {
    for (let i = 0; i < pxCount; i += 1) {
      const idx = raw[i];
      rgba[i * 4] = palette[idx * 3] || 0;
      rgba[i * 4 + 1] = palette[idx * 3 + 1] || 0;
      rgba[i * 4 + 2] = palette[idx * 3 + 2] || 0;
      rgba[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  } else {
    throw new Error(`Unsupported PNG colorType=${colorType}`);
  }

  return { width, height, data: rgba };
}

export function encodePng(rgba, width, height) {
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const dstOff = y * (stride + 1);
    raw[dstOff] = 0;
    const srcOff = y * stride;
    for (let i = 0; i < stride; i += 1) {
      raw[dstOff + 1 + i] = rgba[srcOff + i];
    }
  }

  return Buffer.concat([
    PNG_SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function hexRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function buildCuratedPalette() {
  const palette = [];
  const levels = [0, 51, 102, 153, 204, 255];
  for (const r of levels) {
    for (const g of levels) {
      for (const b of levels) {
        palette.push([r, g, b]);
      }
    }
  }

  const curatedHex = [
    '#1A0406', '#2A070A', '#3A0C10', '#4D1016', '#60141B', '#781921', '#8F1D26',
    '#78350F', '#92400E', '#B45309', '#D97706', '#EAB308', '#FACC15', '#FDE047', '#FEF08A',
    '#9E9484', '#B5AB9A', '#C9C0B1', '#DCD5C8', '#EAE4D8', '#F3EFE6', '#F8F5EE', '#FFFDF8',
    '#6B3420', '#8B472E', '#A85C3E', '#C47B5B',
    '#172554', '#1E3A8A', '#1D4ED8', '#2563EB', '#3B82F6', '#60A5FA',
    '#1C1917', '#DC2626', '#EF4444', '#15803D', '#22C55E', '#EA580C', '#0F766E'
  ];
  for (const hex of curatedHex) {
    palette.push(hexRgb(hex));
  }
  return palette;
}

function createQuantizer(palette) {
  const lut = new Uint8Array(32 * 32 * 32);
  const len = palette.length;

  for (let r5 = 0; r5 < 32; r5 += 1) {
    const r = (r5 << 3) | (r5 >> 2);
    for (let g5 = 0; g5 < 32; g5 += 1) {
      const g = (g5 << 3) | (g5 >> 2);
      for (let b5 = 0; b5 < 32; b5 += 1) {
        const b = (b5 << 3) | (b5 >> 2);
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < len; i += 1) {
          const p = palette[i];
          const dr = r - p[0];
          const dg = g - p[1];
          const db = b - p[2];
          const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        lut[(r5 << 10) | (g5 << 5) | b5] = bestIdx;
      }
    }
  }

  const bayer2x2 = [-5, 3, 5, -3];

  return function quantize(rgba, width, height) {
    const out = new Uint8Array(width * height);
    let idx = 0;
    for (let y = 0; y < height; y += 1) {
      const yBit = (y & 1) << 1;
      for (let x = 0; x < width; x += 1) {
        const off = idx << 2;
        const dither = bayer2x2[yBit | (x & 1)];
        let r = rgba[off] + dither;
        let g = rgba[off + 1] + dither;
        let b = rgba[off + 2] + dither;
        if (r < 0) r = 0; else if (r > 255) r = 255;
        if (g < 0) g = 0; else if (g > 255) g = 255;
        if (b < 0) b = 0; else if (b > 255) b = 255;
        out[idx] = lut[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)];
        idx += 1;
      }
    }
    return out;
  };
}

const LZW_HASH_SIZE = 16384;
const LZW_HASH_MASK = LZW_HASH_SIZE - 1;
const LZW_HASH_KEYS = new Int32Array(LZW_HASH_SIZE);
const LZW_HASH_VALS = new Int16Array(LZW_HASH_SIZE);

function lzwEncode(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;

  const outBytes = [];
  let curByte = 0;
  let curBits = 0;

  function writeBits(code, size) {
    curByte |= (code << curBits);
    curBits += size;
    while (curBits >= 8) {
      outBytes.push(curByte & 0xff);
      curByte >>= 8;
      curBits -= 8;
    }
  }

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  function resetDict() {
    LZW_HASH_KEYS.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  }

  resetDict();
  writeBits(clearCode, codeSize);

  if (indices.length === 0) {
    writeBits(eoiCode, codeSize);
    if (curBits > 0) outBytes.push(curByte & 0xff);
    return outBytes;
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i += 1) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let slot = ((key * 2654435761) >>> 18) & LZW_HASH_MASK;
    let found = -1;
    while (LZW_HASH_KEYS[slot] !== -1) {
      if (LZW_HASH_KEYS[slot] === key) {
        found = LZW_HASH_VALS[slot];
        break;
      }
      slot = (slot + 1) & LZW_HASH_MASK;
    }

    if (found !== -1) {
      prefix = found;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        LZW_HASH_KEYS[slot] = key;
        LZW_HASH_VALS[slot] = nextCode;
        if (nextCode === (1 << codeSize) && codeSize < 12) {
          codeSize += 1;
        }
        nextCode += 1;
      } else {
        writeBits(clearCode, codeSize);
        resetDict();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (curBits > 0) outBytes.push(curByte & 0xff);
  return outBytes;
}

function encodeGif({ width, height, frames, palette, quantize, loop = null }) {
  const chunks = [];

  const header = Buffer.alloc(13);
  header.write('GIF89a', 0, 6, 'ascii');
  header.writeUInt16LE(width, 6);
  header.writeUInt16LE(height, 8);
  header[10] = 0xf7;
  header[11] = 0;
  header[12] = 0;
  chunks.push(header);

  const gct = Buffer.alloc(768);
  for (let i = 0; i < 256; i += 1) {
    const c = palette[i] || [0, 0, 0];
    gct[i * 3] = c[0];
    gct[i * 3 + 1] = c[1];
    gct[i * 3 + 2] = c[2];
  }
  chunks.push(gct);

  if (loop === 0) {
    chunks.push(Buffer.from([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00
    ]));
  }

  let prevIndexed = null;
  for (let f = 0; f < frames.length; f += 1) {
    const frame = frames[f];
    const currIndexed = quantize(frame.rgba, width, height);

    let minX = 0;
    let minY = 0;
    let maxX = width - 1;
    let maxY = height - 1;

    if (prevIndexed !== null) {
      minX = width;
      minY = height;
      maxX = -1;
      maxY = -1;
      for (let y = 0; y < height; y += 1) {
        const rowOff = y * width;
        for (let x = 0; x < width; x += 1) {
          const idx = rowOff + x;
          if (currIndexed[idx] !== prevIndexed[idx]) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) {
        minX = 0; minY = 0; maxX = 0; maxY = 0;
      }
    }

    const rectW = maxX - minX + 1;
    const rectH = maxY - minY + 1;

    const gce = Buffer.alloc(8);
    gce[0] = 0x21;
    gce[1] = 0xf9;
    gce[2] = 0x04;
    gce[3] = 0x04; // disposal 1
    gce.writeUInt16LE(Math.max(2, Math.round((frame.delayMs || 90) / 10)), 4);
    gce[6] = 0;
    gce[7] = 0;
    chunks.push(gce);

    const imgDesc = Buffer.alloc(10);
    imgDesc[0] = 0x2c;
    imgDesc.writeUInt16LE(minX, 1);
    imgDesc.writeUInt16LE(minY, 3);
    imgDesc.writeUInt16LE(rectW, 5);
    imgDesc.writeUInt16LE(rectH, 7);
    imgDesc[9] = 0;
    chunks.push(imgDesc);

    const rectIndices = new Uint8Array(rectW * rectH);
    let ptr = 0;
    for (let y = minY; y <= maxY; y += 1) {
      const rowOff = y * width + minX;
      rectIndices.set(currIndexed.subarray(rowOff, rowOff + rectW), ptr);
      ptr += rectW;
    }

    const lzwData = lzwEncode(rectIndices, 8);
    const subParts = [Buffer.from([8])];
    for (let pos = 0; pos < lzwData.length; pos += 255) {
      const len = Math.min(255, lzwData.length - pos);
      const block = Buffer.allocUnsafe(len + 1);
      block[0] = len;
      for (let j = 0; j < len; j += 1) block[1 + j] = lzwData[pos + j];
      subParts.push(block);
    }
    subParts.push(Buffer.from([0]));
    chunks.push(Buffer.concat(subParts));

    prevIndexed = currIndexed;
  }

  chunks.push(Buffer.from([0x3b]));
  return Buffer.concat(chunks);
}

// ============================================================================
// Software Compositing Helpers
// ============================================================================
function createCanvas(width, height, fillRgba = null) {
  const data = new Uint8ClampedArray(width * height * 4);
  if (fillRgba) {
    const [r, g, b, a = 255] = fillRgba;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
  return { width, height, data };
}

function cloneCanvas(src) {
  return { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
}

function blendPixel(c, x, y, r, g, b, a) {
  if (a <= 0) return;
  const xi = x | 0;
  const yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= c.width || yi >= c.height) return;
  const off = (yi * c.width + xi) * 4;
  if (a >= 255 && c.data[off + 3] >= 255) {
    c.data[off] = r;
    c.data[off + 1] = g;
    c.data[off + 2] = b;
    c.data[off + 3] = 255;
    return;
  }
  const sa = a / 255;
  const da = c.data[off + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  const invSa = 1 - sa;
  c.data[off] = (r * sa + c.data[off] * da * invSa) / outA;
  c.data[off + 1] = (g * sa + c.data[off + 1] * da * invSa) / outA;
  c.data[off + 2] = (b * sa + c.data[off + 2] * da * invSa) / outA;
  c.data[off + 3] = outA * 255;
}

function fillCircle(c, cx, cy, radius, rgb, alpha = 255) {
  const [r, g, b] = rgb;
  const x0 = Math.max(0, Math.floor(cx - radius - 1));
  const x1 = Math.min(c.width - 1, Math.ceil(cx + radius + 1));
  const y0 = Math.max(0, Math.floor(cy - radius - 1));
  const y1 = Math.min(c.height - 1, Math.ceil(cy + radius + 1));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= radius + 0.8) {
        const edge = d > radius - 0.8 ? Math.max(0, Math.min(1, (radius + 0.8 - d) / 1.6)) : 1;
        blendPixel(c, x, y, r, g, b, alpha * edge);
      }
    }
  }
}

function strokeCircle(c, cx, cy, radius, thickness, rgb, alpha = 255) {
  const [r, g, b] = rgb;
  const halfT = thickness / 2;
  const x0 = Math.max(0, Math.floor(cx - radius - halfT - 2));
  const x1 = Math.min(c.width - 1, Math.ceil(cx + radius + halfT + 2));
  const y0 = Math.max(0, Math.floor(cy - radius - halfT - 2));
  const y1 = Math.min(c.height - 1, Math.ceil(cy + radius + halfT + 2));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const distPx = Math.abs(Math.hypot(x - cx, y - cy) - radius);
      if (distPx <= halfT + 0.8) {
        blendPixel(c, x, y, r, g, b, alpha * Math.max(0, Math.min(1, halfT + 0.8 - distPx)));
      }
    }
  }
}

function fillRoundedRect(c, x, y, w, h, radius, rgb, alpha = 255) {
  const [r, g, b] = rgb;
  const rad = Math.min(radius, w / 2, h / 2);
  const x0 = Math.max(0, Math.floor(x - 1));
  const x1 = Math.min(c.width - 1, Math.ceil(x + w + 1));
  const y0 = Math.max(0, Math.floor(y - 1));
  const y1 = Math.min(c.height - 1, Math.ceil(y + h + 1));
  const cxL = x + rad;
  const cxR = x + w - rad;
  const cyT = y + rad;
  const cyB = y + h - rad;
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const qx = px < cxL ? cxL - px : (px > cxR ? px - cxR : 0);
      const qy = py < cyT ? cyT - py : (py > cyB ? py - cyB : 0);
      const sdf = (qx > 0 && qy > 0)
        ? Math.hypot(qx, qy) - rad
        : Math.max(x - px, px - (x + w), y - py, py - (y + h));
      if (sdf <= 0.8) {
        blendPixel(c, px, py, r, g, b, alpha * Math.max(0, Math.min(1, 0.8 - sdf)));
      }
    }
  }
}

function strokeRoundedRect(c, x, y, w, h, radius, thickness, rgb, alpha = 255) {
  const [r, g, b] = rgb;
  const rad = Math.min(radius, w / 2, h / 2);
  const halfT = thickness / 2;
  const x0 = Math.max(0, Math.floor(x - halfT - 2));
  const x1 = Math.min(c.width - 1, Math.ceil(x + w + halfT + 2));
  const y0 = Math.max(0, Math.floor(y - halfT - 2));
  const y1 = Math.min(c.height - 1, Math.ceil(y + h + halfT + 2));
  const cxL = x + rad;
  const cxR = x + w - rad;
  const cyT = y + rad;
  const cyB = y + h - rad;
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const qx = px < cxL ? cxL - px : (px > cxR ? px - cxR : 0);
      const qy = py < cyT ? cyT - py : (py > cyB ? py - cyB : 0);
      const sdf = (qx > 0 && qy > 0)
        ? Math.hypot(qx, qy) - rad
        : Math.max(x - px, px - (x + w), y - py, py - (y + h));
      const dist = Math.abs(sdf);
      if (dist <= halfT + 0.8) {
        blendPixel(c, px, py, r, g, b, alpha * Math.max(0, Math.min(1, halfT + 0.8 - dist)));
      }
    }
  }
}

function drawLine(c, x0, y0, x1, y1, thickness, rgb, alpha = 255) {
  const [r, g, b] = rgb;
  const halfT = thickness / 2;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - halfT - 2));
  const maxX = Math.min(c.width - 1, Math.ceil(Math.max(x0, x1) + halfT + 2));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - halfT - 2));
  const maxY = Math.min(c.height - 1, Math.ceil(Math.max(y0, y1) + halfT + 2));
  const vx = x1 - x0;
  const vy = y1 - y0;
  const len2 = vx * vx + vy * vy || 1;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / len2));
      const dist = Math.hypot(x - (x0 + vx * t), y - (y0 + vy * t));
      if (dist <= halfT + 0.8) {
        blendPixel(c, x, y, r, g, b, alpha * Math.max(0, Math.min(1, halfT + 0.8 - dist)));
      }
    }
  }
}

function blitCanvas(dst, src, dx, dy, globalAlpha = 1) {
  if (globalAlpha <= 0) return;
  const ix = Math.round(dx);
  const iy = Math.round(dy);
  const startX = Math.max(0, -ix);
  const startY = Math.max(0, -iy);
  const endX = Math.min(src.width, dst.width - ix);
  const endY = Math.min(src.height, dst.height - iy);

  for (let sy = startY; sy < endY; sy += 1) {
    const dyOff = (iy + sy) * dst.width + ix;
    const syOff = sy * src.width;
    for (let sx = startX; sx < endX; sx += 1) {
      const sIdx = (syOff + sx) * 4;
      const sa = (src.data[sIdx + 3] * globalAlpha) / 255;
      if (sa <= 0.003) continue;
      const dIdx = (dyOff + sx) * 4;
      if (sa >= 0.996) {
        dst.data[dIdx] = src.data[sIdx];
        dst.data[dIdx + 1] = src.data[sIdx + 1];
        dst.data[dIdx + 2] = src.data[sIdx + 2];
        dst.data[dIdx + 3] = 255;
      } else {
        const inv = 1 - sa;
        dst.data[dIdx] = src.data[sIdx] * sa + dst.data[dIdx] * inv;
        dst.data[dIdx + 1] = src.data[sIdx + 1] * sa + dst.data[dIdx + 1] * inv;
        dst.data[dIdx + 2] = src.data[sIdx + 2] * sa + dst.data[dIdx + 2] * inv;
        dst.data[dIdx + 3] = Math.min(255, dst.data[dIdx + 3] + src.data[sIdx + 3] * globalAlpha * (1 - dst.data[dIdx + 3] / 255));
      }
    }
  }
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function quadBezier(p0, ctrl, p1, t) {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * ctrl[0] + t * t * p1[0],
    u * u * p0[1] + 2 * u * t * ctrl[1] + t * t * p1[1]
  ];
}

// ============================================================================
// Casino Media Renderer Factory
// ============================================================================
export function createCasinoMediaRenderer({ assetsDir = DEFAULT_ASSETS_DIR } = {}) {
  let cache = null;
  let loadFailed = false;
  let warnedMissing = false;

  const palette = buildCuratedPalette();
  let quantize = null;

  function loadAssets() {
    if (cache) return cache;
    if (loadFailed) return null;

    try {
      const readSprite = (rel) => decodePng(fs.readFileSync(path.join(assetsDir, rel)));

      const bgNormal = readSprite('bg_normal.png');
      const bgJackpot = readSprite('bg_jackpot.png');
      const plate = readSprite('plate.png');
      const bowl = readSprite('bowl.png');

      const dice = {};
      const diceLg = {};
      for (let v = 1; v <= 6; v += 1) {
        dice[v] = readSprite(`die_${v}.png`);
        diceLg[v] = readSprite(`die_lg_${v}.png`);
      }

      const mascots = {};
      const mascotsLg = {};
      for (const id of ['bau', 'cua', 'tom', 'ca', 'ga', 'nai']) {
        mascots[id] = readSprite(`bc_${id}.png`);
        mascotsLg[id] = readSprite(`bc_lg_${id}.png`);
      }

      const badges = {};
      const badgeIds = [
        'word_tai', 'word_xiu', 'word_boba', 'word_nohu', 'word_tamlinh', 'dot', 'x3',
        'face_bau', 'face_cua', 'face_tom', 'face_ca', 'face_ga', 'face_nai'
      ];
      for (let n = 3; n <= 18; n += 1) badgeIds.push(`num_${n}`);
      for (const id of badgeIds) {
        badges[id] = readSprite(path.join('badges', `${id}.png`));
      }

      const bgNormalWithPlate = cloneCanvas(bgNormal);
      blitCanvas(bgNormalWithPlate, plate, PLATE_X, PLATE_Y, 1);
      const bgJackpotWithPlate = cloneCanvas(bgJackpot);
      blitCanvas(bgJackpotWithPlate, plate, PLATE_X, PLATE_Y, 1);

      quantize = createQuantizer(palette);
      cache = {
        bgNormal,
        bgJackpot,
        bgNormalWithPlate,
        bgJackpotWithPlate,
        plate,
        bowl,
        dice,
        diceLg,
        mascots,
        mascotsLg,
        badges
      };
      return cache;
    } catch (err) {
      loadFailed = true;
      if (!warnedMissing) {
        warnedMissing = true;
        console.warn('[CasinoMedia] Khong the nap sprite tai', assetsDir, '-', err?.message || err);
      }
      return null;
    }
  }

  function isAvailable() {
    return loadAssets() !== null;
  }

  function describeOutcome(assets, gameType, result) {
    if (gameType === 'tx') {
      const dice = Array.isArray(result?.dice) && result.dice.length === 3 ? result.dice : [1, 1, 1];
      const sum = Number.isInteger(result?.sum) ? result.sum : dice[0] + dice[1] + dice[2];
      const side = result?.side || (sum >= 11 ? 'tai' : 'xiu');
      const isTriple = Boolean(result?.isTriple || (dice[0] === dice[1] && dice[1] === dice[2]));
      const hasBurst = isTriple && (result?.jackpotBurst || 0) > 0;
      const accentType = isTriple ? 'jackpot' : side;
      const wordId = isTriple ? (hasBurst ? 'word_nohu' : 'word_boba') : (side === 'tai' ? 'word_tai' : 'word_xiu');
      const badgeSprites = [assets.badges[wordId], assets.badges.dot, assets.badges[`num_${sum}`]].filter(Boolean);
      const tileSprites = dice.map((d) => assets.dice[Math.min(6, Math.max(1, Number(d) || 1))]);
      const tileSpritesLg = dice.map((d) => assets.diceLg[Math.min(6, Math.max(1, Number(d) || 1))]);
      return {
        tileSprites,
        tileSpritesLg,
        badgeSprites,
        accentType,
        isSpecial: isTriple,
        highlightIndices: isTriple ? [0, 1, 2] : []
      };
    }

    const faces = Array.isArray(result?.faces) && result.faces.length === 3
      ? result.faces
      : ['bau', 'cua', 'tom'];
    const counts = new Map();
    for (const f of faces) counts.set(f, (counts.get(f) || 0) + 1);
    const isTriple = counts.size === 1;
    const pairIndices = [];
    if (!isTriple) {
      for (let i = 0; i < 3; i += 1) {
        if ((counts.get(faces[i]) || 0) >= 2) pairIndices.push(i);
      }
    }
    const tileSprites = faces.map((f) => assets.mascots[f] || assets.mascots.bau);
    const tileSpritesLg = faces.map((f) => assets.mascotsLg[f] || assets.mascotsLg.bau);
    const badgeSprites = isTriple
      ? [assets.badges.word_tamlinh, assets.badges.dot, assets.badges[`face_${faces[0]}`], assets.badges.x3].filter(Boolean)
      : [
          assets.badges[`face_${faces[0]}`],
          assets.badges.dot,
          assets.badges[`face_${faces[1]}`],
          assets.badges.dot,
          assets.badges[`face_${faces[2]}`]
        ].filter(Boolean);

    return {
      tileSprites,
      tileSpritesLg,
      badgeSprites,
      accentType: isTriple ? 'jackpot' : 'bc',
      isSpecial: isTriple,
      highlightIndices: isTriple ? [0, 1, 2] : pairIndices
    };
  }

  function drawTiles(canvas, tileSprites, highlightSet) {
    for (let i = 0; i < 3; i += 1) {
      const [sx, sy] = SLOT_CENTERS[i];
      const sprite = tileSprites[i];
      if (highlightSet.includes(i)) {
        strokeCircle(canvas, sx, sy, 31, 2.6, hexRgb('#FDE047'), 175);
      }
      blitCanvas(canvas, sprite, sx - sprite.width / 2, sy - sprite.height / 2, 1);
    }
  }

  function drawBowlAt(canvas, bowlSprite, lidX, lidY, alpha = 1, shadowOffset = 6) {
    if (alpha <= 0.01) return;
    fillCircle(
      canvas,
      lidX + shadowOffset,
      lidY + shadowOffset,
      BOWL_R + 2,
      hexRgb('#1A0406'),
      Math.round(135 * alpha)
    );
    blitCanvas(canvas, bowlSprite, lidX - BOWL_HALF, lidY - BOWL_HALF, alpha);
  }

  function drawSparkles(canvas, phase, isSpecial) {
    const count = isSpecial ? 18 : 8;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + phase * 0.45;
      const dist = (isSpecial ? 78 : 104) + ((i * 29 + Math.floor(phase * 30)) % (isSpecial ? 76 : 34));
      const sx = CX + Math.cos(ang) * dist;
      const sy = CY + Math.sin(ang) * dist;
      const col = i % 2 === 0 ? hexRgb('#FEF08A') : hexRgb('#FACC15');
      const r = (i % 3 === 0) ? 3.0 : 1.9;
      fillCircle(canvas, sx, sy, r, col, isSpecial ? 235 : 175);
      if (isSpecial && i % 3 === 0) {
        drawLine(canvas, sx - 6, sy, sx + 6, sy, 1.4, col, 210);
        drawLine(canvas, sx, sy - 6, sx, sy + 6, 1.4, col, 210);
      }
    }
  }

  function drawSunburst(canvas, phase) {
    const gold = hexRgb('#FDE047');
    for (let i = 0; i < 12; i += 1) {
      const ang = (i / 12) * Math.PI * 2 + phase;
      drawLine(
        canvas,
        CX + Math.cos(ang) * 40,
        CY + Math.sin(ang) * 40,
        CX + Math.cos(ang) * 145,
        CY + Math.sin(ang) * 145,
        2.5,
        gold,
        85
      );
    }
  }

  function drawBadgeRibbon(canvas, badgeSprites, accentType) {
    const boxW = 316;
    const boxH = 40;
    const x = Math.round((WIDTH - boxW) / 2);
    const y = 248;

    const fillHex = accentType === 'jackpot'
      ? '#B45309'
      : (accentType === 'xiu' ? '#1E3A8A' : (accentType === 'bc' ? '#60141B' : '#991B1B'));
    const borderHex = accentType === 'jackpot' ? '#FEF08A' : '#FACC15';

    fillRoundedRect(canvas, x + 2, y + 3, boxW, boxH, 11, hexRgb('#1A0406'), 185);
    fillRoundedRect(canvas, x, y, boxW, boxH, 11, hexRgb(fillHex), 245);
    strokeRoundedRect(canvas, x, y, boxW, boxH, 11, 2.2, hexRgb(borderHex), 255);
    strokeRoundedRect(canvas, x + 4, y + 4, boxW - 8, boxH - 8, 8, 1, hexRgb('#EAB308'), 170);

    const gap = 8;
    const totalW = badgeSprites.reduce((sum, s) => sum + s.width, 0) + Math.max(0, badgeSprites.length - 1) * gap;
    let curX = Math.round(CX - totalW / 2);
    for (const spr of badgeSprites) {
      const drawY = Math.round(y + (boxH - spr.height) / 2);
      blitCanvas(canvas, spr, curX, drawY, 1);
      curX += spr.width + gap;
    }
  }

  const REVEAL_SCALE_LUT = (() => {
    const xRatio = (WIDTH - 1) / Math.max(1, REVEAL_WIDTH - 1);
    const yRatio = (HEIGHT - 1) / Math.max(1, REVEAL_HEIGHT - 1);
    const x0 = new Uint16Array(REVEAL_WIDTH);
    const x1 = new Uint16Array(REVEAL_WIDTH);
    const wx = new Float32Array(REVEAL_WIDTH);
    const wx0 = new Float32Array(REVEAL_WIDTH);
    for (let dx = 0; dx < REVEAL_WIDTH; dx += 1) {
      const sxf = dx * xRatio;
      const ix0 = Math.floor(sxf);
      x0[dx] = ix0 * 4;
      x1[dx] = Math.min(WIDTH - 1, ix0 + 1) * 4;
      const f = sxf - ix0;
      wx[dx] = f;
      wx0[dx] = 1 - f;
    }
    const y0 = new Uint32Array(REVEAL_HEIGHT);
    const y1 = new Uint32Array(REVEAL_HEIGHT);
    const wy = new Float32Array(REVEAL_HEIGHT);
    const wy0 = new Float32Array(REVEAL_HEIGHT);
    for (let dy = 0; dy < REVEAL_HEIGHT; dy += 1) {
      const syf = dy * yRatio;
      const iy0 = Math.floor(syf);
      y0[dy] = iy0 * WIDTH * 4;
      y1[dy] = Math.min(HEIGHT - 1, iy0 + 1) * WIDTH * 4;
      const f = syf - iy0;
      wy[dy] = f;
      wy0[dy] = 1 - f;
    }
    return { x0, x1, wx, wx0, y0, y1, wy, wy0 };
  })();

  function scaleRevealRgba(src) {
    const dst = new Uint8Array(REVEAL_WIDTH * REVEAL_HEIGHT * 4);
    const { x0: x0Arr, x1: x1Arr, wx: wxArr, wx0: wx0Arr, y0: y0Arr, y1: y1Arr, wy: wyArr, wy0: wy0Arr } = REVEAL_SCALE_LUT;
    for (let dy = 0; dy < REVEAL_HEIGHT; dy += 1) {
      const row0 = y0Arr[dy];
      const row1 = y1Arr[dy];
      const wy = wyArr[dy];
      const wy0 = wy0Arr[dy];
      const dstRow = dy * REVEAL_WIDTH * 4;
      for (let dx = 0; dx < REVEAL_WIDTH; dx += 1) {
        const i00 = row0 + x0Arr[dx];
        const i10 = row0 + x1Arr[dx];
        const i01 = row1 + x0Arr[dx];
        const i11 = row1 + x1Arr[dx];
        const wx = wxArr[dx];
        const wx0 = wx0Arr[dx];
        const w00 = wx0 * wy0;
        const w10 = wx * wy0;
        const w01 = wx0 * wy;
        const w11 = wx * wy;
        const di = dstRow + dx * 4;
        dst[di] = (src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11 + 0.5) | 0;
        dst[di + 1] = (src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11 + 0.5) | 0;
        dst[di + 2] = (src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11 + 0.5) | 0;
        dst[di + 3] = (src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11 + 0.5) | 0;
      }
    }
    return dst;
  }

  /** Render ~6.55s 20 FPS (50ms/frame) 400x250 top-down 3-corner sequential peek GIF (plays once). */
  function renderReveal({ gameType, result }) {
    const assets = loadAssets();
    if (!assets) return null;

    const info = describeOutcome(assets, gameType, result);
    const baseBg = info.isSpecial ? assets.bgJackpot : assets.bgNormal;
    const baseBgWithPlate = info.isSpecial ? assets.bgJackpotWithPlate : assets.bgNormalWithPlate;
    const frames = [];
    const FRAME_MS = 50; // 20 FPS
    const pushScaledFrame = (c, delayMs) => {
      frames.push({
        rgba: scaleRevealRgba(c.data),
        delayMs
      });
    };

    // Stage 1: Smooth vigorous top-down wrist rattle (16 * 50ms = 800ms)
    for (let i = 0; i < 16; i += 1) {
      const c = cloneCanvas(baseBg);
      const t = i / 15;
      const env = Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (1 - 0.15 * Math.max(0, t - 0.7) / 0.3);
      const ang = t * Math.PI * 2 * 4.2;
      const shakeX = Math.round(Math.sin(ang) * 11 * env);
      const shakeY = Math.round(Math.cos(ang * 1.45) * 7 * env);

      blitCanvas(c, assets.plate, PLATE_X + Math.round(shakeX * 0.25), PLATE_Y + Math.round(shakeY * 0.25), 1);
      for (const side of [-1, 1]) {
        const ax = CX + shakeX + side * 114;
        const ay = CY + shakeY;
        drawLine(c, ax, ay - 22, ax + side * 6, ay, 2.2, hexRgb('#FDE047'), 155);
        drawLine(c, ax + side * 6, ay, ax, ay + 22, 2.2, hexRgb('#FDE047'), 155);
      }
      drawBowlAt(c, assets.bowl, CX + shakeX, CY + shakeY, 1, 6);
      if (i > 2) drawSparkles(c, i * 0.16, false);
      pushScaledFrame(c, FRAME_MS);
    }

    // Stage 2: Settle thump at center + gold ring + pause (5 * 50ms + 170ms = 420ms)
    for (let i = 0; i < 6; i += 1) {
      const c = cloneCanvas(baseBgWithPlate);
      const t = i / 5;
      const ringR = BOWL_R + t * 24;
      const ringA = Math.round(180 * (1 - t));
      if (ringA > 4) strokeCircle(c, CX, CY, ringR, 2.2, hexRgb('#FACC15'), ringA);
      drawBowlAt(c, assets.bowl, CX, CY, 1, 5);
      pushScaledFrame(c, i === 5 ? 170 : FRAME_MS);
    }

    // Stage 3: Slide smoothly to corner 1 -> hold exposing ONLY slot 0 (11 * 50ms + 600ms = 1150ms)
    for (let i = 0; i < 12; i += 1) {
      const c = cloneCanvas(baseBgWithPlate);
      const moveT = easeInOutQuad((i + 1) / 12);
      const lx = lerp(LID_CLOSED[0], LID_PEEK_1[0], moveT);
      const ly = lerp(LID_CLOSED[1], LID_PEEK_1[1], moveT);
      drawTiles(c, info.tileSprites, i >= 10 ? [0] : []);
      drawBowlAt(c, assets.bowl, lx, ly, 1, 8);
      pushScaledFrame(c, i === 11 ? 600 : FRAME_MS);
    }

    // Stage 4: Curve smoothly through center to corner 2 -> hold exposing ONLY slot 1 (13 * 50ms + 630ms = 1280ms)
    for (let i = 0; i < 14; i += 1) {
      const c = cloneCanvas(baseBgWithPlate);
      const moveT = easeInOutQuad((i + 1) / 14);
      const [lx, ly] = quadBezier(LID_PEEK_1, [240, 146], LID_PEEK_2, moveT);
      drawTiles(c, info.tileSprites, i >= 12 ? [1] : []);
      drawBowlAt(c, assets.bowl, lx, ly, 1, 8);
      pushScaledFrame(c, i === 13 ? 630 : FRAME_MS);
    }

    // Stage 5: Deliberate suspenseful curve to corner 3 -> hold exposing ONLY slot 2 (15 * 50ms + 750ms = 1500ms)
    for (let i = 0; i < 16; i += 1) {
      const c = cloneCanvas(baseBgWithPlate);
      const rawT = (i + 1) / 16;
      const moveT = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 4;
      const [lx, ly] = quadBezier(LID_PEEK_2, [232, 152], LID_PEEK_3, moveT);
      drawTiles(c, info.tileSprites, i >= 14 ? [2] : []);
      drawBowlAt(c, assets.bowl, lx, ly, 1, 8);
      pushScaledFrame(c, i === 15 ? 750 : FRAME_MS);
    }

    // Stage 6: Slide lid smoothly off + burst result badge (15 * 50ms + 650ms = 1400ms)
    for (let i = 0; i < 16; i += 1) {
      const c = cloneCanvas(baseBgWithPlate);
      const exitT = Math.min(1, (i + 1) / 10);
      const easeExit = easeOutCubic(exitT);
      const lx = lerp(LID_PEEK_3[0], LID_EXIT[0], easeExit);
      const ly = lerp(LID_PEEK_3[1], LID_EXIT[1], easeExit);
      const lidAlpha = exitT < 1 ? Math.max(0, 1 - exitT * 0.92) : 0;

      if (info.isSpecial) drawSunburst(c, i * 0.1);

      const activeHighlights = i >= 6 ? info.highlightIndices : [];
      drawTiles(c, info.tileSprites, activeHighlights);
      drawBowlAt(c, assets.bowl, lx, ly, lidAlpha, 10);

      if (i >= 4) drawSparkles(c, i * 0.16, info.isSpecial);
      if (i >= 6) drawBadgeRibbon(c, info.badgeSprites, info.accentType);
      pushScaledFrame(c, i === 15 ? 650 : FRAME_MS);
    }

    return {
      name: 'reveal.gif',
      buffer: encodeGif({ width: REVEAL_WIDTH, height: REVEAL_HEIGHT, frames, palette, quantize, loop: null })
    };
  }

  function drawCompactSettledStrip(c, info, { isSpecial = false, sparklePhase = 0 } = {}) {
    const stripW = 480;
    const stripH = 104;

    if (isSpecial) {
      // Festive imperial crimson-gold lacquer compact banner
      fillRoundedRect(c, 2, 2, stripW - 4, stripH - 4, 12, hexRgb('#4D1016'), 255);
      strokeRoundedRect(c, 2, 2, stripW - 4, stripH - 4, 12, 2.2, hexRgb('#FDE047'), 255);
      strokeRoundedRect(c, 6, 6, stripW - 12, stripH - 12, 9, 1, hexRgb('#EAB308'), 175);
      for (let s = 0; s < 14; s += 1) {
        const ang = (s / 14) * Math.PI * 2 + sparklePhase;
        const sx = 240 + Math.cos(ang) * 210;
        const sy = 52 + Math.sin(ang * 2) * 38;
        const col = s % 2 === 0 ? hexRgb('#FEF08A') : hexRgb('#FACC15');
        fillCircle(c, sx, sy, s % 3 === 0 ? 2.6 : 1.7, col, 225);
      }
    }

    // 3 large crisp 76x76 individual dice / mascot tiles on the left
    const tileXs = [8, 92, 176];
    const tileY = 14;
    for (let i = 0; i < 3; i += 1) {
      const tx = tileXs[i];
      if (info.highlightIndices.includes(i)) {
        strokeRoundedRect(c, tx - 3, tileY - 3, 82, 82, 14, 2.6, hexRgb('#FDE047'), 230);
      }
      blitCanvas(c, info.tileSpritesLg[i], tx, tileY, 1);
    }

    // Compact sleek result pill on the right
    const pillX = 262;
    const pillY = 27;
    const pillW = 208;
    const pillH = 50;
    const fillHex = info.accentType === 'jackpot'
      ? '#B45309'
      : (info.accentType === 'xiu' ? '#1E3A8A' : (info.accentType === 'bc' ? '#60141B' : '#991B1B'));
    const borderHex = info.accentType === 'jackpot' ? '#FEF08A' : '#FACC15';

    fillRoundedRect(c, pillX + 2, pillY + 3, pillW, pillH, 12, hexRgb('#1A0406'), 180);
    fillRoundedRect(c, pillX, pillY, pillW, pillH, 12, hexRgb(fillHex), 245);
    strokeRoundedRect(c, pillX, pillY, pillW, pillH, 12, 2.0, hexRgb(borderHex), 255);
    strokeRoundedRect(c, pillX + 4, pillY + 4, pillW - 8, pillH - 8, 9, 1.0, hexRgb('#EAB308'), 160);

    const gap = 6;
    const totalW = info.badgeSprites.reduce((sum, s) => sum + s.width, 0)
      + Math.max(0, info.badgeSprites.length - 1) * gap;
    let curX = Math.round(pillX + pillW / 2 - totalW / 2);
    for (const spr of info.badgeSprites) {
      const drawY = Math.round(pillY + (pillH - spr.height) / 2);
      blitCanvas(c, spr, curX, drawY, 1);
      curX += spr.width + gap;
    }
  }

  /** Render compact settled media (480x104): collapses bowl animation into 3 crisp tiles + badge. */
  function renderSettled({ gameType, result }) {
    const assets = loadAssets();
    if (!assets) return null;

    const info = describeOutcome(assets, gameType, result);
    const W = 480;
    const H = 104;

    if (info.isSpecial) {
      const frames = [];
      for (let f = 0; f < 28; f += 1) {
        const c = createCanvas(W, H, [43, 45, 49, 255]);
        drawCompactSettledStrip(c, info, { isSpecial: true, sparklePhase: (f / 28) * Math.PI * 2 });
        frames.push({ rgba: c.data, delayMs: 40 });
      }
      return {
        name: 'celebration.gif',
        buffer: encodeGif({ width: W, height: H, frames, palette, quantize, loop: 0 })
      };
    }

    const c = createCanvas(W, H); // transparent outer background for native Discord card look
    drawCompactSettledStrip(c, info, { isSpecial: false });
    return {
      name: 'result.png',
      buffer: encodePng(c.data, W, H)
    };
  }

  return {
    isAvailable,
    renderReveal,
    renderSettled
  };
}

export const defaultCasinoMediaRenderer = createCasinoMediaRenderer();

const WORKER_URL = new URL('./casinoMediaWorker.js', import.meta.url);

export function createAsyncCasinoMediaRenderer({ assetsDir = DEFAULT_ASSETS_DIR, timeoutMs = 8000, maxQueue = 3 } = {}) {
  let worker = null;
  let seq = 0;
  let terminated = false;
  const pending = new Map();

  function clearAllPending() {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.resolve(null);
    }
    pending.clear();
  }

  function ensureWorker() {
    if (terminated) return null;
    if (worker) return worker;
    const w = new Worker(WORKER_URL);
    w.unref?.();
    w.on('message', (msg) => {
      const entry = pending.get(msg?.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(msg.id);
      if (msg.media?.data && msg.media?.name) {
        entry.resolve({ name: msg.media.name, buffer: Buffer.from(msg.media.data) });
      } else {
        entry.resolve(null);
      }
    });
    w.on('error', () => {
      if (worker === w) worker = null;
      clearAllPending();
    });
    w.on('exit', () => {
      if (worker === w) worker = null;
      clearAllPending();
    });
    worker = w;
    return worker;
  }

  function runTask(method, payload) {
    if (terminated || pending.size >= maxQueue) return Promise.resolve(null);
    const w = ensureWorker();
    if (!w) return Promise.resolve(null);

    return new Promise((resolve) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve(null);
      }, timeoutMs);
      timer.unref?.();
      pending.set(id, { resolve, timer });
      try {
        w.postMessage({ id, method, payload, assetsDir });
      } catch {
        clearTimeout(timer);
        pending.delete(id);
        resolve(null);
      }
    });
  }

  async function terminate() {
    terminated = true;
    clearAllPending();
    if (worker) {
      const w = worker;
      worker = null;
      await w.terminate().catch(() => {});
    }
  }

  return {
    renderRevealAsync: (payload) => runTask('renderReveal', payload),
    renderSettledAsync: (payload) => runTask('renderSettled', payload),
    terminate
  };
}

export const defaultAsyncCasinoMediaRenderer = createAsyncCasinoMediaRenderer();
