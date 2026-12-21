export const modelVersion = 'potion-73908c34-latin-q4-v1';
export const dimensions = 256;
const stride = 152;

export function dot(a: Float32Array, b: Float32Array) {
  let sum = 0;
  for (let i = 0; i < dimensions; i++) sum += a[i]! * b[i]!;
  return sum;
}
export function normalize(v: Float32Array) {
  const len = Math.sqrt(dot(v, v));
  if (len > 0) for (let i = 0; i < v.length; i++) v[i] = v[i]! / len;
  return v;
}

// A sorted, fixed-width table avoids materializing a large dictionary in JS.
// Keep only public vocabulary rows in this cache, never full queries.
export class WordVectors {
  private view: DataView;
  private count: number;
  private cache = new Map<number, Float32Array>();
  constructor(bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.count = this.view.getUint32(4, true);
    if (
      this.view.getUint32(0) !== 0x52563031 ||
      this.count !== 160518 ||
      this.count * stride + 8 !== bytes.length
    )
      throw new Error('Invalid search model');
  }
  word(token: string): Float32Array | undefined {
    if (!/^[a-z]{2,19}$/.test(token)) return;
    let lo = 0,
      hi = this.count - 1;
    while (lo <= hi) {
      const index = (lo + hi) >>> 1,
        start = 8 + index * stride;
      let order = 0;
      for (let i = 0; i <= token.length; i++) {
        order = (token.charCodeAt(i) || 0) - this.view.getUint8(start + i);
        if (order !== 0) break;
      }
      if (order > 0) lo = index + 1;
      else if (order < 0) hi = index - 1;
      else {
        const cached = this.cache.get(index);
        if (cached) return cached;
        const row = new Float32Array(dimensions),
          scale = this.view.getFloat32(start + 20, true);
        for (let i = 0; i < dimensions; i += 2) {
          const packed = this.view.getUint8(start + 24 + i / 2);
          row[i] = ((packed & 15) - 7) * scale;
          row[i + 1] = ((packed >> 4) - 7) * scale;
        }
        if (this.cache.size >= 2048) this.cache.clear();
        this.cache.set(index, normalize(row));
        return row;
      }
    }
  }
  embed(tokens: string[]) {
    const v = new Float32Array(dimensions);
    for (const token of tokens) {
      const part = this.word(token);
      if (part) for (let i = 0; i < dimensions; i++) v[i] = v[i]! + part[i]!;
    }
    return normalize(v);
  }
}
