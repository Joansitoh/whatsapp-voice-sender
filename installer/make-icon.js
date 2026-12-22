// Packs the extension's PNG icons into installer/icon.ico. Run: node installer/make-icon.js
'use strict';
const fs = require('fs');
const path = require('path');

const images = [16, 32, 48, 128].map((size) => ({
  size,
  data: fs.readFileSync(path.join(__dirname, `../extension/icons/icon${size}.png`)),
}));
const header = Buffer.alloc(6 + images.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(({ size, data }, i) => {
  const at = 6 + i * 16;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(data.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([header, ...images.map((i) => i.data)]));
