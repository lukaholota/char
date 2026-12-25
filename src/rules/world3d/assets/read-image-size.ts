export type ImageSize = { type: "png" | "jpeg" | "webp"; width: number; height: number };

const isAscii = (bytes: Uint8Array, at: number, text: string) => [...text].every((letter, step) => bytes[at + step] === letter.charCodeAt(0));

/// Розмір картинки з її заголовка: щоб відмовити гігантській текстурі до розпакування. null — не PNG, JPEG чи WebP.
export function readImageSize(bytes: Uint8Array): ImageSize | null {
  if (bytes.byteLength < 30) return null;
  const size = readPng(bytes) ?? readWebp(bytes) ?? readJpeg(bytes);
  return size && size.width > 0 && size.height > 0 ? size : null;
}

function readPng(bytes: Uint8Array): ImageSize | null {
  if (bytes[0] !== 0x89 || !isAscii(bytes, 1, "PNG") || !isAscii(bytes, 12, "IHDR")) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { type: "png", width: view.getUint32(16), height: view.getUint32(20) };
}

function readWebp(bytes: Uint8Array): ImageSize | null {
  if (!isAscii(bytes, 0, "RIFF") || !isAscii(bytes, 8, "WEBP")) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  if (isAscii(bytes, 12, "VP8 ")) return { type: "webp", width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  if (isAscii(bytes, 12, "VP8L")) {
    const packed = view.getUint32(21, true);
    return { type: "webp", width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 };
  }
  if (!isAscii(bytes, 12, "VP8X")) return null;
  return { type: "webp", width: (view.getUint32(24, true) & 0xffffff) + 1, height: (view.getUint16(27, true) | (bytes[29] << 16)) + 1 };
}

function readJpeg(bytes: Uint8Array): ImageSize | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 2; at + 9 < bytes.byteLength; ) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { type: "jpeg", width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    /// TEM, RST, SOI та EOI не мають довжини: за хибною довжиною читач проскочив би справжній кадр.
    const isBare = marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9);
    at += marker === 0xff ? 1 : isBare ? 2 : 2 + view.getUint16(at + 2);
  }
  return null;
}
