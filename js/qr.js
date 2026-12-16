// @ts-check
/**
 * Small QR Code encoder (byte mode, error correction L or M, versions 1-10).
 * Written in-house so the booth needs no network and the repo has no third-party code.
 * Follows ISO/IEC 18004: Reed-Solomon over GF(256) with polynomial 0x11D,
 * BCH-coded format and version info, all eight masks scored with the standard penalty rules.
 */

/** @typedef {"L" | "M"} Ecc */

const ECC_FORMAT_BITS = { L: 1, M: 0 };
// Index = version. From the standard's error correction table.
const ECC_PER_BLOCK = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
};
const NUM_BLOCKS = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
};
export const MAX_VERSION = 10;

/**
 * @param {number} x
 * @param {number} y GF(256) multiply
 */
export function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

/** @param {number} degree */
export function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

/**
 * Error correction codewords for one block.
 * @param {number[]} data
 * @param {number[]} divisor
 */
export function rsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ /** @type {number} */ (result.shift());
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
  }
  return result;
}

/** @param {number} ver */
export function rawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

/**
 * @param {number} ver
 * @param {Ecc} ecc
 */
export function dataCodewords(ver, ecc) {
  return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ecc][ver] * NUM_BLOCKS[ecc][ver];
}

/** @param {number} ver */
export function alignmentPositions(ver) {
  if (ver === 1) return [];
  const size = ver * 4 + 17;
  const numAlign = Math.floor(ver / 7) + 2;
  const step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}

/**
 * 15-bit format word (already XOR-masked with 0x5412).
 * @param {Ecc} ecc
 * @param {number} mask
 */
export function formatBits(ecc, mask) {
  const data = (ECC_FORMAT_BITS[ecc] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

/**
 * 18-bit version word for versions 7+.
 * @param {number} ver
 */
export function versionBits(ver) {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

/**
 * @param {number} x
 * @param {number} i
 */
const bit = (x, i) => ((x >>> i) & 1) !== 0;

/**
 * @param {number} mask
 * @param {number} x
 * @param {number} y
 */
export function maskHit(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

/**
 * Data bits → codewords, with terminator and pad bytes.
 * @param {Uint8Array} bytes
 * @param {number} ver
 * @param {Ecc} ecc
 */
function encodeData(bytes, ver, ecc) {
  /** @type {number[]} */
  const bits = [];
  const push = (/** @type {number} */ v, /** @type {number} */ n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const cap = dataCodewords(ver, ecc) * 8;
  push(0, Math.min(4, cap - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    out.push(v);
  }
  return out;
}

/**
 * Split into blocks, add RS codewords, interleave.
 * @param {number[]} data
 * @param {number} ver
 * @param {Ecc} ecc
 */
export function addEccAndInterleave(data, ver, ecc) {
  const numBlocks = NUM_BLOCKS[ecc][ver];
  const blockEccLen = ECC_PER_BLOCK[ecc][ver];
  const rawCodewords = Math.floor(rawDataModules(ver) / 8);
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);
  const div = rsDivisor(blockEccLen);
  /** @type {number[][]} */
  const blocks = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
    k += dat.length;
    const ecc2 = rsRemainder(dat, div);
    if (i < numShortBlocks) dat.push(0);
    blocks.push(dat.concat(ecc2));
  }
  const result = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) result.push(block[i]);
    });
  }
  return result;
}

/**
 * Builds the module grid for one version (function patterns only).
 * @param {number} ver
 */
function makeGrid(ver) {
  const size = ver * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {boolean} */ dark) => {
    modules[y][x] = dark;
    isFunc[y][x] = true;
  };
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const al = alignmentPositions(ver);
  const last = al.length - 1;
  al.forEach((ax, i) => al.forEach((ay, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (ver >= 7) {
    const vb = versionBits(ver);
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(a, b, bit(vb, i));
      set(b, a, bit(vb, i));
    }
  }
  return { size, modules, isFunc, set };
}

/**
 * @param {{ size: number, set: (x: number, y: number, d: boolean) => void }} g
 * @param {number} bits
 */
function drawFormat(g, bits) {
  const { size, set } = g;
  for (let i = 0; i <= 5; i++) set(8, i, bit(bits, i));
  set(8, 7, bit(bits, 6));
  set(8, 8, bit(bits, 7));
  set(7, 8, bit(bits, 8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(bits, i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(bits, i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(bits, i));
  set(8, size - 8, true); // the always-dark module
}

/**
 * Zigzag order of data module coordinates.
 * @param {number} size
 * @param {boolean[][]} isFunc
 */
export function dataModuleOrder(size, isFunc) {
  /** @type {[number, number][]} */
  const order = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunc[y][x]) order.push([x, y]);
      }
    }
  }
  return order;
}

/**
 * Standard penalty score (lower is better).
 * @param {boolean[][]} m
 */
export function penalty(m) {
  const size = m.length;
  let score = 0;
  const lines = [];
  for (let y = 0; y < size; y++) lines.push(m[y]);
  for (let x = 0; x < size; x++) lines.push(m.map((row) => row[x]));
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += 3 + (run - 5); run = 1; }
    }
    const s = line.map((d) => (d ? "1" : "0")).join("");
    for (const pat of ["10111010000", "00001011101"]) {
      for (let i = s.indexOf(pat); i !== -1; i = s.indexOf(pat, i + 1)) score += 40;
    }
  }
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x < size - 1 && y < size - 1) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3;
      }
    }
  }
  score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  return score;
}

/**
 * Encode text as a QR code.
 * @param {string} text
 * @param {Ecc} [ecc]
 * @param {number} [forceMask] for tests
 * @returns {{ version: number, size: number, mask: number, modules: boolean[][] }}
 */
export function encodeQR(text, ecc = "M", forceMask) {
  const bytes = new TextEncoder().encode(text);
  let ver = 1;
  for (; ver <= MAX_VERSION; ver++) {
    const need = 4 + (ver < 10 ? 8 : 16) + bytes.length * 8;
    if (need <= dataCodewords(ver, ecc) * 8) break;
  }
  if (ver > MAX_VERSION) throw new Error(`QR text too long (${bytes.length} bytes)`);
  const codewords = addEccAndInterleave(encodeData(bytes, ver, ecc), ver, ecc);
  /** @typedef {{ p: number, mask: number, g: ReturnType<typeof makeGrid> }} Candidate */
  /** @type {Candidate | null} */
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    if (forceMask !== undefined && mask !== forceMask) continue;
    const g = makeGrid(ver);
    drawFormat(g, formatBits(ecc, mask)); // reserve format area before placing data
    const order = dataModuleOrder(g.size, g.isFunc);
    order.forEach(([x, y], i) => {
      const dark = i < codewords.length * 8 && bit(codewords[i >>> 3], 7 - (i & 7));
      g.modules[y][x] = dark !== maskHit(mask, x, y);
    });
    const p = penalty(g.modules);
    if (!best || p < best.p) best = { p, mask, g };
  }
  const b = /** @type {Candidate} */ (best);
  return { version: ver, size: b.g.size, mask: b.mask, modules: b.g.modules };
}

/**
 * Minimal decoder used by the tests to check the encoder end to end:
 * reads format info, unmasks, de-interleaves, checks every RS block's syndromes, parses byte mode.
 * @param {boolean[][]} modules
 */
export function decodeQR(modules) {
  const size = modules.length;
  const ver = (size - 17) / 4;
  let fmt = 0;
  const rd = (/** @type {number} */ x, /** @type {number} */ y) => (modules[y][x] ? 1 : 0);
  const fbits = [];
  for (let i = 0; i <= 5; i++) fbits[i] = rd(8, i);
  fbits[6] = rd(8, 7); fbits[7] = rd(8, 8); fbits[8] = rd(7, 8);
  for (let i = 9; i < 15; i++) fbits[i] = rd(14 - i, 8);
  fbits.forEach((b, i) => { fmt |= b << i; });
  /** @type {Ecc | null} */
  let ecc = null;
  let mask = -1;
  for (const e of /** @type {Ecc[]} */ (["L", "M"])) for (let m = 0; m < 8; m++) if (formatBits(e, m) === fmt) { ecc = e; mask = m; }
  if (!ecc) throw new Error("format info not recognised");
  const g = makeGrid(ver);
  drawFormat(g, 0);
  const order = dataModuleOrder(size, g.isFunc);
  const total = Math.floor(rawDataModules(ver) / 8);
  const cw = new Array(total).fill(0);
  order.forEach(([x, y], i) => {
    if (i >= total * 8) return;
    const v = modules[y][x] !== maskHit(mask, x, y);
    if (v) cw[i >>> 3] |= 1 << (7 - (i & 7));
  });
  // de-interleave
  const numBlocks = NUM_BLOCKS[ecc][ver];
  const eccLen = ECC_PER_BLOCK[ecc][ver];
  const numShort = numBlocks - (total % numBlocks);
  const shortLen = Math.floor(total / numBlocks);
  /** @type {number[][]} */
  const blocks = Array.from({ length: numBlocks }, () => []);
  let k = 0;
  for (let i = 0; i < shortLen + 1; i++) {
    for (let j = 0; j < numBlocks; j++) {
      if (i === shortLen - eccLen && j < numShort) continue; // short blocks have one data byte less
      blocks[j].push(cw[k++]);
    }
  }
  // Syndrome check: the block polynomial must vanish at alpha^0 to alpha^(eccLen-1).
  for (const blk of blocks) {
    let a = 1;
    for (let s = 0; s < eccLen; s++) {
      let acc = 0;
      for (const c of blk) acc = gfMul(acc, a) ^ c;
      if (acc !== 0) throw new Error("RS syndrome not zero");
      a = gfMul(a, 2);
    }
  }
  const data = blocks.flatMap((b) => b.slice(0, b.length - eccLen));
  const bits = data.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >>> (7 - i)) & 1));
  let p = 0;
  const take = (/** @type {number} */ n) => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | bits[p++]; return v; };
  if (take(4) !== 0b0100) throw new Error("not byte mode");
  const len = take(ver < 10 ? 8 : 16);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = take(8);
  return { text: new TextDecoder().decode(out), version: ver, ecc, mask };
}

/**
 * Draw a QR code onto a canvas with a quiet zone.
 * @param {CanvasRenderingContext2D} g
 * @param {boolean[][]} modules
 * @param {number} x
 * @param {number} y
 * @param {number} px total size in px
 */
export function drawQR(g, modules, x, y, px) {
  const n = modules.length + 8; // 4-module quiet zone each side
  const cell = px / n;
  g.fillStyle = "#FFFFFF";
  g.fillRect(x, y, px, px);
  g.fillStyle = "#0B1428";
  modules.forEach((row, r) => row.forEach((d, c) => {
    if (d) g.fillRect(Math.floor(x + (c + 4) * cell), Math.floor(y + (r + 4) * cell), Math.ceil(cell), Math.ceil(cell));
  }));
}
