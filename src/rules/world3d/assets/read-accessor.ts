import { ASSET_LIMITS, AssetRefusal, requireWithin, writeNumber } from "./limits";
import type { OpenModel } from "./read-glb";

const WIDTHS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 } as const;
/// Найбільше значення цілого типу: на нього ділимо нормалізовані дані.
const TYPES: Record<number, { bytes: number; full: number; read(view: DataView, at: number): number }> = {
  5120: { bytes: 1, full: 127, read: (view, at) => view.getInt8(at) }, 5121: { bytes: 1, full: 255, read: (view, at) => view.getUint8(at) },
  5122: { bytes: 2, full: 32767, read: (view, at) => view.getInt16(at, true) }, 5123: { bytes: 2, full: 65535, read: (view, at) => view.getUint16(at, true) },
  5125: { bytes: 4, full: 1, read: (view, at) => view.getUint32(at, true) }, 5126: { bytes: 4, full: 1, read: (view, at) => view.getFloat32(at, true) },
};
export type AccessorType = keyof typeof WIDTHS;

/// Єдине місце, де числа файла займають памʼять: спершу звіряємо місце у файлі й спільну межу, тоді виділяємо. mostRows — скільки рядків потрібно, якщо не всі.
export function readAccessor({ gltf, bin, spent }: Pick<OpenModel, "gltf" | "bin" | "spent">, at: number, types: readonly AccessorType[], what: string, mostRows = Infinity): { values: Float32Array | Uint32Array; width: number; count: number } {
  const accessor = gltf.accessors[at];
  const type = TYPES[accessor?.componentType ?? 0];
  if (!accessor || !type || !types.includes(accessor.type)) throw new AssetRefusal(`Файл пошкоджено: ${what} записано в невідомому вигляді. Збережіть його ще раз.`);
  const width = WIDTHS[accessor.type];
  const count = Math.min(accessor.count, mostRows);
  const view = accessor.bufferView !== undefined || !accessor.sparse ? findBytes({ gltf, bin }, accessor, width * type.bytes, what) : null;
  requireWithin(spent.numbers + count * width, ASSET_LIMITS.decodedNumbers, "Чисел у моделі разом", "Спростіть геометрію, приберіть зайві форми й анімації.");
  spent.numbers += count * width;
  const values = accessor.componentType === 5125 ? new Uint32Array(count * width) : new Float32Array(count * width);
  const readRow = (view: Bytes, from: number, row: number) => {
    for (let column = 0; column < width; column += 1) {
      const value = type.read(view.data, from * view.stride + column * type.bytes);
      if (!Number.isFinite(value)) throw new AssetRefusal(`У моделі ${what} має нескінченне чи порожнє число (рядок ${writeNumber(row + 1)}). Перевірте геометрію: Mesh → Clean Up.`);
      values[row * width + column] = accessor.normalized && type.full > 1 ? Math.max(-1, value / type.full) : value;
    }
  };
  if (view) for (let row = 0; row < count; row += 1) readRow(view, row, row);
  if (accessor.sparse) {
    const { indices, values: changed, count: size } = accessor.sparse;
    const place = TYPES[indices.componentType];
    if (!place || size > accessor.count) throw new AssetRefusal(`Файл пошкоджено: ${what} записано в невідомому вигляді. Збережіть його ще раз.`);
    const rows = findBytes({ gltf, bin }, { ...indices, count: size }, place.bytes, what);
    const rest = findBytes({ gltf, bin }, { ...changed, count: size }, width * type.bytes, what);
    for (let at = 0; at < size; at += 1) {
      const row = place.read(rows.data, at * rows.stride);
      if (!(row >= 0 && row < accessor.count)) throw new AssetRefusal(`Файл пошкоджено: ${what} виходить за межі даних. Збережіть його ще раз.`);
      if (row < count) readRow(rest, at, row);
    }
  }
  return { values, width, count };
}

type Bytes = { data: DataView; stride: number };

function findBytes({ gltf, bin }: Pick<OpenModel, "gltf" | "bin">, accessor: { bufferView?: number; byteOffset: number; count: number }, rowBytes: number, what: string): Bytes {
  const view = gltf.bufferViews[accessor.bufferView ?? -1];
  const stride = view?.byteStride ?? rowBytes;
  if (!view || stride < rowBytes || accessor.byteOffset + stride * (accessor.count - 1) + rowBytes > view.byteLength) throw new AssetRefusal(`Файл пошкоджено: ${what} виходить за межі даних. Збережіть його ще раз.`);
  return { data: new DataView(bin.buffer, bin.byteOffset + view.byteOffset + accessor.byteOffset, view.byteLength - accessor.byteOffset), stride };
}
