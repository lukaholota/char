type Layout = { type: "u8" | "i8" | "u16" | "i16" | "u32" | "f32" | "steps"; at: number; count: number; width?: number };
type Values = Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array | Float32Array | Int32Array;
export type HeroPack<Facts> = Facts & { read: (name: string) => Values };

const TYPES = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array } as const;

/// Формат описано в scripts/world3d/figures/binary_pack.py.
export async function loadHeroPack<Facts>(url: string, signal?: AbortSignal): Promise<HeroPack<Facts>> {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error(`Не вдалося завантажити ${url}: ${response.status}`);
  const buffer = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return openHeroPack(buffer);
}

export function openHeroPack<Facts>(buffer: ArrayBuffer): HeroPack<Facts> {
  const headerLength = new DataView(buffer).getUint32(0, true);
  const { arrays, ...facts } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))) as { arrays: Record<string, Layout> };
  const start = 4 + headerLength;
  const read = (name: string): Values => {
    const { type, at, count, width = 1 } = arrays[name];
    return type === "steps" ? joinSteps(new Uint8Array(buffer, start + at, count * 2), count, width) : new TYPES[type](buffer, start + at, count);
  };
  return { ...(facts as Facts), read };
}

function joinSteps(bytes: Uint8Array, count: number, width: number): Int32Array {
  const values = new Int32Array(count);
  const rows = count / width;
  for (let column = 0; column < width; column += 1) {
    let value = 0;
    for (let row = 0; row < rows; row += 1) {
      const at = column * rows + row;
      const folded = bytes[at] | (bytes[count + at] << 8);
      value += folded & 1 ? -(folded + 1) / 2 : folded / 2;
      values[row * width + column] = value;
    }
  }
  return values;
}
