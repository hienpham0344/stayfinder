/**
 * Self-contained ISO/IEC 18004 QR Code matrix generator (Versions 1-10, EC Level L, UTF-8 Byte mode)
 * + EMVCo VietQR (CRC-16/CCITT-FALSE) & SePay transfer payload formatter.
 */

type VersionSpec = {
  version: number;
  totalCodewords: number;
  ecPerBlock: number;
  group1Blocks: number;
  group1DataCodewords: number;
  group2Blocks: number;
  group2DataCodewords: number;
  alignments: readonly number[];
};

const VERSION_SPECS: readonly VersionSpec[] = [
  { version: 1, totalCodewords: 26, ecPerBlock: 7, group1Blocks: 1, group1DataCodewords: 19, group2Blocks: 0, group2DataCodewords: 0, alignments: [] },
  { version: 2, totalCodewords: 44, ecPerBlock: 10, group1Blocks: 1, group1DataCodewords: 34, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 18] },
  { version: 3, totalCodewords: 70, ecPerBlock: 15, group1Blocks: 1, group1DataCodewords: 55, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 22] },
  { version: 4, totalCodewords: 100, ecPerBlock: 20, group1Blocks: 1, group1DataCodewords: 80, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 26] },
  { version: 5, totalCodewords: 134, ecPerBlock: 26, group1Blocks: 1, group1DataCodewords: 108, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 30] },
  { version: 6, totalCodewords: 172, ecPerBlock: 18, group1Blocks: 2, group1DataCodewords: 68, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 34] },
  { version: 7, totalCodewords: 196, ecPerBlock: 20, group1Blocks: 2, group1DataCodewords: 78, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecPerBlock: 24, group1Blocks: 2, group1DataCodewords: 97, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecPerBlock: 30, group1Blocks: 2, group1DataCodewords: 116, group2Blocks: 0, group2DataCodewords: 0, alignments: [6, 26, 46] },
  { version: 10, totalCodewords: 346, ecPerBlock: 18, group1Blocks: 2, group1DataCodewords: 68, group2Blocks: 2, group2DataCodewords: 69, alignments: [6, 28, 50] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

export function reedSolomonRemainder(data: Uint8Array, degree: number): Uint8Array {
  const gen = rsGeneratorPoly(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[degree - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < degree; j += 1) rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function dataCapacityBytes(spec: VersionSpec): number {
  const dataCodewords = spec.group1Blocks * spec.group1DataCodewords + spec.group2Blocks * spec.group2DataCodewords;
  const countBits = spec.version >= 10 ? 16 : 8;
  return Math.floor((dataCodewords * 8 - 4 - countBits) / 8);
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const totalData = spec.group1Blocks * spec.group1DataCodewords + spec.group2Blocks * spec.group2DataCodewords;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, spec.version >= 10 ? 16 : 8);
  for (const byte of bytes) pushBits(byte, 8);
  const maxBits = totalData * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  pushBits(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);
  const out = new Uint8Array(totalData);
  const byteLen = bits.length / 8;
  for (let i = 0; i < byteLen; i += 1) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i * 8 + j];
    out[i] = b;
  }
  const pads = [0xec, 0x11];
  for (let i = byteLen; i < totalData; i += 1) out[i] = pads[(i - byteLen) % 2];
  return out;
}

function interleaveBlocks(data: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.group1Blocks; i += 1) {
    const block = data.slice(offset, offset + spec.group1DataCodewords);
    offset += spec.group1DataCodewords;
    dataBlocks.push(block);
    ecBlocks.push(reedSolomonRemainder(block, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.group2Blocks; i += 1) {
    const block = data.slice(offset, offset + spec.group2DataCodewords);
    offset += spec.group2DataCodewords;
    dataBlocks.push(block);
    ecBlocks.push(reedSolomonRemainder(block, spec.ecPerBlock));
  }
  const result = new Uint8Array(spec.totalCodewords);
  let pos = 0;
  const maxDataLen = Math.max(spec.group1DataCodewords, spec.group2DataCodewords);
  for (let col = 0; col < maxDataLen; col += 1) {
    for (const block of dataBlocks) if (col < block.length) result[pos++] = block[col];
  }
  for (let col = 0; col < spec.ecPerBlock; col += 1) {
    for (const block of ecBlocks) result[pos++] = block[col];
  }
  return result;
}

export function computeFormatBits(ecIndicator: number, mask: number): number {
  const data = ((ecIndicator & 0b11) << 3) | (mask & 0b111);
  let rem = data << 10;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if ((rem >>> bit) & 1) rem ^= 0x537 << (bit - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function computeVersionBits(version: number): number {
  let rem = version << 12;
  for (let bit = 17; bit >= 12; bit -= 1) {
    if ((rem >>> bit) & 1) rem ^= 0x1f25 << (bit - 12);
  }
  return (version << 12) | rem;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return ((((r * c) % 2) + ((r * c) % 3)) % 2) === 0;
    default: return ((((r + c) % 2) + ((r * c) % 3)) % 2) === 0;
  }
}

function drawFormatBits(modules: Uint8Array[], isFunc: boolean[][], mask: number) {
  const size = modules.length;
  const bits = computeFormatBits(0b01, mask); // 0b01 = Level L
  const setFn = (r: number, c: number, dark: boolean) => {
    modules[r][c] = dark ? 1 : 0;
    isFunc[r][c] = true;
  };
  for (let i = 0; i <= 5; i += 1) setFn(i, 8, ((bits >>> i) & 1) !== 0);
  setFn(7, 8, ((bits >>> 6) & 1) !== 0);
  setFn(8, 8, ((bits >>> 7) & 1) !== 0);
  setFn(8, 7, ((bits >>> 8) & 1) !== 0);
  for (let i = 9; i < 15; i += 1) setFn(8, 14 - i, ((bits >>> i) & 1) !== 0);

  for (let i = 0; i < 8; i += 1) setFn(8, size - 1 - i, ((bits >>> i) & 1) !== 0);
  for (let i = 8; i < 15; i += 1) setFn(size - 15 + i, 8, ((bits >>> i) & 1) !== 0);
  setFn(size - 8, 8, true); // Dark module
}

function penaltyScore(modules: Uint8Array[]): number {
  const size = modules.length;
  let score = 0;
  const linePenalty = (get: (i: number) => number) => {
    let runColor = get(0);
    let runLen = 1;
    for (let i = 1; i < size; i += 1) {
      const c = get(i);
      if (c === runColor) {
        runLen += 1;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = c;
        runLen = 1;
      }
    }
  };
  for (let r = 0; r < size; r += 1) linePenalty((c) => modules[r][c]);
  for (let c = 0; c < size; c += 1) linePenalty((r) => modules[r][c]);
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) score += 3;
    }
  }
  let dark = 0;
  for (let r = 0; r < size; r += 1) for (let c = 0; c < size; c += 1) dark += modules[r][c];
  const k = Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1;
  if (k > 0) score += k * 10;
  return score;
}

export type QrMatrix = { version: number; size: number; modules: boolean[][] };

export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSION_SPECS.find((item) => bytes.length <= dataCapacityBytes(item));
  if (!spec) throw new Error('Nội dung mã QR vượt quá dung lượng hỗ trợ.');
  const size = spec.version * 4 + 17;
  const baseModules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    baseModules[r][c] = dark ? 1 : 0;
    isFunc[r][c] = true;
  };

  // Timing patterns
  for (let i = 0; i < size; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }
  // Finder patterns + separators
  const drawFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFunc(topR + dr, leftC + dc, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  const aligns = spec.alignments;
  for (let i = 0; i < aligns.length; i += 1) {
    for (let j = 0; j < aligns.length; j += 1) {
      if ((i === 0 && j === 0) || (i === 0 && j === aligns.length - 1) || (i === aligns.length - 1 && j === 0)) continue;
      const cr = aligns[i];
      const cc = aligns[j];
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setFunc(cr + dr, cc + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format & version areas
  drawFormatBits(baseModules, isFunc, 0);
  if (spec.version >= 7) {
    const vBits = computeVersionBits(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >>> i) & 1) !== 0;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }

  // Zig-zag codeword bit placement
  const codewords = interleaveBlocks(encodeDataCodewords(bytes, spec), spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((size - 1 - right) & 2) === 0;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFunc[r][c]) {
          const dark = bitIdx < totalBits && ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
          baseModules[r][c] = dark ? 1 : 0;
          bitIdx += 1;
        }
      }
    }
  }

  // Evaluate all 8 masks & pick lowest penalty
  let bestMask = 0;
  let bestScore = Infinity;
  let bestModules = baseModules;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = baseModules.map((row) => new Uint8Array(row));
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isFunc[r][c] && maskBit(mask, r, c)) candidate[r][c] ^= 1;
      }
    }
    drawFormatBits(candidate, isFunc, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
      bestModules = candidate;
    }
  }
  void bestMask;
  return {
    version: spec.version,
    size,
    modules: bestModules.map((row) => Array.from(row, (v) => v === 1)),
  };
}

export function qrMatrixToSvgPath(matrix: QrMatrix, quietZone = 4): { viewBoxSize: number; path: string } {
  const parts: string[] = [];
  for (let r = 0; r < matrix.size; r += 1) {
    let c = 0;
    while (c < matrix.size) {
      if (!matrix.modules[r][c]) {
        c += 1;
        continue;
      }
      let end = c + 1;
      while (end < matrix.size && matrix.modules[r][end]) end += 1;
      const x = c + quietZone;
      const y = r + quietZone;
      parts.push(`M${x} ${y}h${end - c}v1h-${end - c}Z`);
      c = end;
    }
  }
  return { viewBoxSize: matrix.size + quietZone * 2, path: parts.join('') };
}

const NAPAS_BANK_BINS: Readonly<Record<string, string>> = {
  MB: '970422', MBBANK: '970422',
  VCB: '970436', VIETCOMBANK: '970436',
  TCB: '970407', TECHCOMBANK: '970407',
  ICB: '970415', VIETINBANK: '970415', CTG: '970415',
  BIDV: '970418',
  ACB: '970416',
  TPB: '970423', TPBANK: '970423',
  VPB: '970432', VPBANK: '970432',
  STB: '970403', SACOMBANK: '970403',
  VBA: '970405', AGRIBANK: '970405',
  HDB: '970437', HDBANK: '970437',
  OCB: '970448',
  MSB: '970426',
  VIB: '970441',
  SHB: '970443',
  SEAB: '970440', SEABANK: '970440',
};

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function resolveNapasBin(bankCode?: string | null): string | null {
  if (!bankCode) return null;
  const normalized = bankCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^9704\d{2}$/.test(normalized)) return normalized;
  return NAPAS_BANK_BINS[normalized] ?? null;
}

export function buildSepayQrPayload(params: {
  accountNumber: string;
  amount: number;
  paymentCode: string;
  bankCode?: string | null;
}): string {
  const account = params.accountNumber.trim();
  const amountInt = Math.max(0, Math.round(params.amount));
  const memo = params.paymentCode.trim();
  const bin = resolveNapasBin(params.bankCode);
  if (bin && /^[A-Za-z0-9]{4,24}$/.test(account) && amountInt > 0) {
    const beneficiary = tlv('00', bin) + tlv('01', account);
    const merchantInfo = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
    const additional = memo ? tlv('62', tlv('08', memo.slice(0, 50))) : '';
    const body =
      tlv('00', '01') +
      tlv('01', '12') +
      tlv('38', merchantInfo) +
      tlv('53', '704') +
      tlv('54', String(amountInt)) +
      tlv('58', 'VN') +
      additional +
      '6304';
    return body + crc16CcittFalse(body);
  }
  const bank = params.bankCode?.trim() || 'SEPAY_SANDBOX';
  const query = new URLSearchParams({
    acc: account,
    bank,
    amount: String(amountInt),
    des: memo,
  });
  return `stayfinder://sepay-transfer?${query.toString()}`;
}
