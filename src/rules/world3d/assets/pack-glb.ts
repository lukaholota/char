const padToFour = (size: number) => Math.ceil(size / 4) * 4;

export function packGlb(gltf: object, bin: Uint8Array): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonSize = padToFour(json.byteLength);
  const binSize = padToFour(bin.byteLength);
  const file = new Uint8Array(20 + jsonSize + (binSize ? 8 + binSize : 0));
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.byteLength, jsonSize, 0x4e4f534a].forEach((value, at) => view.setUint32(at * 4, value, true));
  file.fill(0x20, 20, 20 + jsonSize).set(json, 20);
  if (!binSize) return file;
  view.setUint32(20 + jsonSize, binSize, true);
  view.setUint32(24 + jsonSize, 0x004e4942, true);
  file.set(bin, 28 + jsonSize);
  return file;
}

/// Складає шматки в одне сховище, кожен — з адреси, кратної чотирьом, як вимагає glTF.
export class BinChunks {
  private readonly chunks: Uint8Array[] = [];
  size = 0;

  add(bytes: Uint8Array): number {
    const at = this.size;
    this.chunks.push(bytes);
    this.size += padToFour(bytes.byteLength);
    return at;
  }

  join(): Uint8Array {
    const bin = new Uint8Array(this.size);
    let at = 0;
    for (const chunk of this.chunks) {
      bin.set(chunk, at);
      at += padToFour(chunk.byteLength);
    }
    return bin;
  }
}
