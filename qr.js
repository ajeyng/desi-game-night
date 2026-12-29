// Makes a QR code (byte mode, medium error correction, up to 180 characters).
// Returns a square grid of true/false.
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

const rawCodewords = (v) => {
  let bits = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2;
    bits -= (25 * n - 10) * n - 55;
    if (v >= 7) bits -= 36;
  }
  return bits >> 3;
};

function mul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >> 7) * 0x11d) ^ (((y >> i) & 1) * x);
  return z;
}

function eccFor(data, degree) {
  const gen = Array(degree).fill(0);
  gen[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) gen[j] = mul(gen[j], root) ^ (gen[j + 1] || 0);
    root = mul(root, 2);
  }
  const rem = Array(degree).fill(0);
  for (const b of data) {
    const f = b ^ rem.shift();
    rem.push(0);
    gen.forEach((c, i) => { rem[i] ^= mul(c, f); });
  }
  return rem;
}

export const maskAt = (m, x, y) => [
  (x + y) % 2, y % 2, x % 3, (x + y) % 3, (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  ((x * y) % 2) + ((x * y) % 3), (((x * y) % 2) + ((x * y) % 3)) % 2, (((x + y) % 2) + ((x * y) % 3)) % 2,
][m] === 0;

function penalty(g) {
  const n = g.length;
  let score = 0, dark = 0;
  for (const get of [(a, b) => g[a][b], (a, b) => g[b][a]]) {
    for (let a = 0; a < n; a++) {
      let run = 1, line = "";
      for (let b = 0; b < n; b++) {
        line += get(a, b) ? 1 : 0;
        if (b && get(a, b) === get(a, b - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1;
      }
      for (const p of ["10111010000", "00001011101"]) for (let i = line.indexOf(p); i >= 0; i = line.indexOf(p, i + 1)) score += 40;
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (g[y][x]) dark++;
    if (x && y && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x] && g[y][x] === g[y - 1][x - 1]) score += 3;
  }
  return score + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}

export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  while (v <= 9 && rawCodewords(v) - ECC[v] * BLOCKS[v] < bytes.length + 2) v++;
  if (v > 9) return null;

  const capacity = rawCodewords(v) - ECC[v] * BLOCKS[v];
  let bits = "0100" + bytes.length.toString(2).padStart(8, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("") + "0000";
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);

  const raw = rawCodewords(v), count = BLOCKS[v];
  const shortBlocks = count - (raw % count), shortLen = Math.floor(raw / count) - ECC[v];
  const parts = [];
  for (let i = 0, k = 0; i < count; i++) {
    const d = data.slice(k, (k += shortLen + (i < shortBlocks ? 0 : 1)));
    parts.push({ d, e: eccFor(d, ECC[v]) });
  }
  const all = [];
  for (let i = 0; i <= shortLen; i++) for (const p of parts) if (i < p.d.length) all.push(p.d[i]);
  for (let i = 0; i < ECC[v]; i++) for (const p of parts) all.push(p.e[i]);

  const n = v * 4 + 17;
  const g = Array.from({ length: n }, () => Array(n).fill(false));
  const fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const put = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { g[y][x] = !!on; fixed[y][x] = true; } };

  for (let i = 0; i < n; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      put(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  const last = ALIGN[v].length - 1;
  ALIGN[v].forEach((cx, i) => ALIGN[v].forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));

  const format = (mask) => {
    let rem = mask; // medium correction is 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const f = ((mask << 10) | rem) ^ 0x5412;
    const bit = (i) => (f >> i) & 1;
    for (let i = 0; i <= 5; i++) put(8, i, bit(i));
    put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8));
    for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) put(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) put(8, n - 15 + i, bit(i));
    put(8, n - 8, true);
  };
  format(0);
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const info = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3), b = Math.floor(i / 3);
      put(a, b, (info >> i) & 1);
      put(b, a, (info >> i) & 1);
    }
  }

  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - step : step;
      if (!fixed[y][x] && k < all.length * 8) { g[y][x] = !!((all[k >> 3] >> (7 - (k & 7))) & 1); k++; }
    }
  }

  const flip = (m) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && maskAt(m, x, y)) g[y][x] = !g[y][x]; };
  let best = 0, low = Infinity;
  for (let m = 0; m < 8; m++) {
    format(m); flip(m);
    const p = penalty(g);
    if (p < low) { low = p; best = m; }
    flip(m);
  }
  format(best); flip(best);
  return g;
}
