// Self-contained ISO/IEC 18004 QR Code SVG generator (Versions 1-15, EC Level L, Byte mode) + ODK Zlib encoder
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyMul(p, q) {
  const out = new Array(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++) {
    for (let j = 0; j < q.length; j++) out[i + j] ^= gfMul(p[i], q[j]);
  }
  return out;
}

function rsGenPoly(ecCount) {
  let g = [1];
  for (let i = 0; i < ecCount; i++) g = polyMul(g, [1, GF_EXP[i]]);
  return g;
}

function rsRemainder(data, ecCount) {
  const gen = rsGenPoly(ecCount);
  const res = data.concat(new Array(ecCount).fill(0));
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], factor);
    }
  }
  return res.slice(data.length);
}

// Exact ISO/IEC 18004 Table 9 parameters for EC Level L (Versions 1..15)
const VERSIONS = [
  { v: 1, size: 21, dataBytes: 19, ecPerBlock: 7, blocks: [19], align: [] },
  { v: 2, size: 25, dataBytes: 34, ecPerBlock: 10, blocks: [34], align: [6, 18] },
  { v: 3, size: 29, dataBytes: 55, ecPerBlock: 15, blocks: [55], align: [6, 22] },
  { v: 4, size: 33, dataBytes: 80, ecPerBlock: 20, blocks: [80], align: [6, 26] },
  { v: 5, size: 37, dataBytes: 108, ecPerBlock: 26, blocks: [108], align: [6, 30] },
  { v: 6, size: 41, dataBytes: 136, ecPerBlock: 18, blocks: [68, 68], align: [6, 34] },
  { v: 7, size: 45, dataBytes: 156, ecPerBlock: 20, blocks: [78, 78], align: [6, 22, 38] },
  { v: 8, size: 49, dataBytes: 194, ecPerBlock: 24, blocks: [97, 97], align: [6, 24, 42] },
  { v: 9, size: 53, dataBytes: 232, ecPerBlock: 30, blocks: [116, 116], align: [6, 26, 46] },
  { v: 10, size: 57, dataBytes: 274, ecPerBlock: 18, blocks: [68, 68, 69, 69], align: [6, 28, 50] },
  { v: 11, size: 61, dataBytes: 324, ecPerBlock: 20, blocks: [81, 81, 81, 81], align: [6, 30, 54] },
  { v: 12, size: 65, dataBytes: 370, ecPerBlock: 24, blocks: [92, 92, 93, 93], align: [6, 32, 58] },
  { v: 13, size: 69, dataBytes: 428, ecPerBlock: 26, blocks: [107, 107, 107, 107], align: [6, 34, 62] },
  { v: 14, size: 73, dataBytes: 461, ecPerBlock: 30, blocks: [115, 115, 115, 116], align: [6, 26, 46, 66] },
  { v: 15, size: 77, dataBytes: 523, ecPerBlock: 22, blocks: [87, 87, 87, 87, 87, 88], align: [6, 26, 48, 70] }
];

const FORMAT_BITS_L_MASK0 = 0x77c4; // EC=L (01), Mask=0 (000) -> BCH(15,5) + 0x5412

function encodeVersionBch(v) {
  let d = v << 12;
  const g = 0x1f25;
  for (let i = 17; i >= 12; i--) {
    if ((d >> i) & 1) d ^= g << (i - 12);
  }
  return (v << 12) | d;
}

function placeFinder(grid, fixed, r0, c0) {
  const n = grid.length;
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || c < 0 || r >= n || c >= n) continue;
      const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const dark = inBox && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
      grid[r][c] = dark ? 1 : 0;
      fixed[r][c] = true;
    }
  }
}

function placeAlignment(grid, fixed, cr, cc) {
  const n = grid.length;
  // ISO 18004 Section 6.3.6: skip alignment centers overlapping the 3 finder patterns
  if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= n - 9) || (cr >= n - 9 && cc <= 8)) return;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = cr + dr;
      const c = cc + dc;
      const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
      grid[r][c] = dark ? 1 : 0;
      fixed[r][c] = true;
    }
  }
}

function placeVersionInfo(grid, fixed, version) {
  if (version < 7) return;
  const n = grid.length;
  const bits = encodeVersionBch(version);
  for (let i = 0; i < 18; i++) {
    const bit = (bits >> i) & 1;
    const row = Math.floor(i / 3);
    const col = i % 3;
    // Top-right 6x3 block
    grid[row][n - 11 + col] = bit;
    fixed[row][n - 11 + col] = true;
    // Bottom-left 3x6 block
    grid[n - 11 + col][row] = bit;
    fixed[n - 11 + col][row] = true;
  }
}

export function buildQrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(String(text || '')));
  const spec = VERSIONS.find((s) => {
    const hdrBytes = s.v <= 9 ? 2 : 3; // 4-bit mode + 8/16-bit len + 4-bit terminator
    return s.dataBytes >= bytes.length + hdrBytes;
  }) || VERSIONS[VERSIONS.length - 1];

  const lenBits = spec.v <= 9 ? 8 : 16;
  const hdrOverhead = spec.v <= 9 ? 2 : 3;
  const payload = bytes.slice(0, spec.dataBytes - hdrOverhead);

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4);
  pushBits(payload.length, lenBits);
  payload.forEach((b) => pushBits(b, 8));
  const maxBits = spec.dataBytes * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataCodewords.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < spec.dataBytes) {
    dataCodewords.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  let cursor = 0;
  const dataBlocks = [];
  const ecBlocks = [];
  spec.blocks.forEach((len) => {
    const blk = dataCodewords.slice(cursor, cursor + len);
    cursor += len;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, spec.ecPerBlock));
  });

  const interleaved = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    dataBlocks.forEach((b) => { if (i < b.length) interleaved.push(b[i]); });
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    ecBlocks.forEach((b) => { if (i < b.length) interleaved.push(b[i]); });
  }

  const size = spec.size;
  const grid = Array.from({ length: size }, () => new Array(size).fill(0));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));

  placeFinder(grid, fixed, 0, 0);
  placeFinder(grid, fixed, 0, size - 7);
  placeFinder(grid, fixed, size - 7, 0);

  if (spec.align.length >= 2) {
    for (const r of spec.align) {
      for (const c of spec.align) placeAlignment(grid, fixed, r, c);
    }
  }

  for (let i = 8; i < size - 8; i++) {
    grid[6][i] = i % 2 === 0 ? 1 : 0;
    grid[i][6] = i % 2 === 0 ? 1 : 0;
    fixed[6][i] = true;
    fixed[i][6] = true;
  }
  grid[size - 8][8] = 1;
  fixed[size - 8][8] = true;

  placeVersionInfo(grid, fixed, spec.v);

  // Reserve and write format info (EC=L, mask=0)
  for (let i = 0; i < 15; i++) {
    const bit = (FORMAT_BITS_L_MASK0 >> i) & 1;
    if (i < 6) grid[i][8] = bit;
    else if (i < 8) grid[i + 1][8] = bit;
    else grid[size - 15 + i][8] = bit;
    if (i < 6) fixed[i][8] = true;
    else if (i < 8) fixed[i + 1][8] = true;
    else fixed[size - 15 + i][8] = true;

    if (i < 8) {
      grid[8][size - 1 - i] = bit;
      fixed[8][size - 1 - i] = true;
    } else if (i < 9) {
      grid[8][15 - i] = bit;
      fixed[8][15 - i] = true;
    } else {
      grid[8][15 - i - 1] = bit;
      fixed[8][15 - i - 1] = true;
    }
  }

  const fullBits = [];
  interleaved.forEach((b) => {
    for (let i = 7; i >= 0; i--) fullBits.push((b >> i) & 1);
  });

  let bitIdx = 0;
  let dir = -1;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = dir === -1 ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!fixed[r][c]) {
          const val = bitIdx < fullBits.length ? fullBits[bitIdx++] : 0;
          grid[r][c] = ((r + c) % 2 === 0) ? (val ^ 1) : val;
        }
      }
    }
    dir *= -1;
  }

  return grid;
}

export async function encodeOdkQrPayload(configObj) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(configObj));
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  writer.write(jsonBytes);
  writer.close();
  const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  let binary = '';
  for (let i = 0; i < compressed.length; i++) binary += String.fromCharCode(compressed[i]);
  return btoa(binary);
}

export function renderQrSvg(text, pixelSize = 220) {
  const matrix = buildQrMatrix(text);
  const n = matrix.length;
  const quiet = 4;
  const total = n + quiet * 2;
  let rects = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#0f172a"/>`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR Code de configuração ODK"><rect width="${total}" height="${total}" fill="#ffffff"/>${rects}</svg>`;
}
