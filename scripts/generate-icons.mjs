import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const outputDir = new URL("../public/icons/", import.meta.url);
mkdirSync(outputDir, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  writeFileSync(new URL(`yunai-icon-${size}.png`, outputDir), createPng(size));
}

function createPng(size) {
  const bytesPerPixel = 4;
  const rowLength = size * bytesPerPixel + 1;
  const raw = Buffer.alloc(rowLength * size);
  const scale = size / 128;

  for (let y = 0; y < size; y += 1) {
    raw[y * rowLength] = 0;
    for (let x = 0; x < size; x += 1) {
      const px = x / scale;
      const py = y / scale;
      const color = sample(px, py);
      const offset = y * rowLength + 1 + x * bytesPerPixel;
      raw[offset] = color[0];
      raw[offset + 1] = color[1];
      raw[offset + 2] = color[2];
      raw[offset + 3] = color[3];
    }
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr(size, size)),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

function sample(x, y) {
  const dx = x - 64;
  const dy = y - 64;
  const distance = Math.sqrt(dx * dx + dy * dy);

  if (distance > 57) {
    return [0, 0, 0, 0];
  }

  if (distance > 55) {
    return [221, 234, 255, 255];
  }

  if (isSparkleStroke(x, y) || isPlusStroke(x, y)) {
    return [62, 92, 230, 255];
  }

  return [238, 245, 255, 255];
}

function isSparkleStroke(x, y) {
  const points = [
    [59, 36],
    [66, 57],
    [87, 64],
    [66, 71],
    [59, 92],
    [52, 71],
    [31, 64],
    [52, 57]
  ];
  const strokeWidth = 5.8;

  for (let i = 0; i < points.length; i += 1) {
    const start = points[i];
    const end = points[(i + 1) % points.length];
    if (distanceToSegment(x, y, start[0], start[1], end[0], end[1]) <= strokeWidth / 2) {
      return true;
    }
  }

  return false;
}

function isPlusStroke(x, y) {
  const strokeWidth = 5.8;
  return (
    distanceToSegment(x, y, 83, 32, 83, 47) <= strokeWidth / 2 ||
    distanceToSegment(x, y, 75.5, 39.5, 90.5, 39.5) <= strokeWidth / 2
  );
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return Math.hypot(px - x, py - y);
}

function ihdr(width, height) {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = 8;
  data[9] = 6;
  data[10] = 0;
  data[11] = 0;
  data[12] = 0;
  return data;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuffer, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
