// Repack the two public files from minishlab/potion-multilingual-128M
// revision 73908c3438cf03b6a01bcb9611d62b23d0726f08. This is a maintainer
// tool. Neither this code nor a Hugging Face client runs on a phone.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function read(file, hash) {
  const data = fs.readFileSync(path.join(process.argv[2], file));
  if (createHash('sha256').update(data).digest('hex') !== hash) throw Error('Unexpected ' + file);
  return data;
}
const weights = read(
  'model.safetensors',
  '14b5eb39cb4ce5666da8ad1f3dc6be4346e9b2d601c073302fa0a31bf7943397',
);
const vocab = JSON.parse(
  read('tokenizer.json', '19f1909063da3cfe3bd83a782381f040dccea475f4816de11116444a73e1b6a1'),
).model.vocab;
const start = 8 + weights.readUInt32LE(0);
const vectors = new Float32Array(weights.buffer, weights.byteOffset + start);
const rows = vocab
  .map(([token], id) => [token.replace('▁', '_'), id])
  .filter(([key]) => /^_[a-z]{2,19}$/.test(key))
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
const rowSize = 20 + 4 + 128,
  bytes = Buffer.alloc(8 + rows.length * rowSize);
bytes.write('RV01');
bytes.writeUInt32LE(rows.length, 4);
for (const [index, [key, id]] of rows.entries()) {
  const offset = 8 + index * rowSize;
  bytes.write(key.slice(1), offset);
  const v = vectors.subarray(id * 256, (id + 1) * 256);
  const scale = Math.max(...v.map(Math.abs)) / 7 || 1;
  bytes.writeFloatLE(scale, offset + 20);
  for (let d = 0; d < 256; d += 2) {
    const a = Math.round(v[d] / scale) + 7,
      b = Math.round(v[d + 1] / scale) + 7;
    bytes[offset + 24 + d / 2] = (b << 4) | a;
  }
}
fs.mkdirSync('assets/models', { recursive: true });
fs.writeFileSync('assets/models/potion.rvec', bytes);
console.log(rows.length, bytes.length, createHash('sha256').update(bytes).digest('hex'));
