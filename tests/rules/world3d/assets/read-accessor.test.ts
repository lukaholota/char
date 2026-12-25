import { describe, expect, it } from "vitest";
import type { Gltf } from "@/rules/world3d/assets/gltf-schema";
import { AssetRefusal } from "@/rules/world3d/assets/limits";
import { readAccessor } from "@/rules/world3d/assets/read-accessor";

const [INT8, UINT8, INT16, UINT16, FLOAT] = [5120, 5121, 5122, 5123, 5126];
const join = (...chunks: ArrayBufferView[]) => new Uint8Array(chunks.flatMap(({ buffer }) => [...new Uint8Array(buffer)]));
const read = (accessor: object, bin: Uint8Array, views = [{ byteOffset: 0, byteLength: bin.byteLength }]) => {
  const gltf = { accessors: [{ byteOffset: 0, type: "SCALAR", ...accessor }], bufferViews: views } as unknown as Gltf;
  return [...readAccessor({ gltf, bin, spent: { numbers: 0 } }, 0, ["SCALAR"], "ваги кісток").values];
};

describe("числа зі стиснених файлів", () => {
  it.each([
    ["байти зі знаком", INT8, new Int8Array([127, -127, -128, 0]), [1, -1, -1, 0]], ["байти", UINT8, new Uint8Array([255, 0, 51, 0]), [1, 0, 0.2, 0]],
    ["короткі зі знаком", INT16, new Int16Array([32767, -32767, -32768, 0]), [1, -1, -1, 0]], ["короткі", UINT16, new Uint16Array([65535, 0, 13107, 0]), [1, 0, 0.2, 0]],
  ])("%s: нормалізовані лежать від −1 до 1, решта лишаються собою", (_, componentType, stored, wanted) => {
    const numbers = read({ componentType, count: 4, bufferView: 0, normalized: true }, join(stored));
    numbers.forEach((value, at) => expect(value).toBeCloseTo(wanted[at], 5));
    expect(read({ componentType, count: 4, bufferView: 0 }, join(stored))).toEqual([...stored]);
  });
});

describe("розріджені дані", () => {
  /// Чотири числа, з яких другий і четвертий рядки змінено.
  const bin = (rows: number[]) => join(new Float32Array([1, 2, 3, 4]), new Uint16Array(rows), new Float32Array([20, 40]));
  const views = [{ byteOffset: 0, byteLength: 16 }, { byteOffset: 16, byteLength: 4 }, { byteOffset: 20, byteLength: 8 }];
  const sparse = (patch: object = {}) => ({ count: 2, indices: { bufferView: 1, byteOffset: 0, componentType: UINT16 }, values: { bufferView: 2, byteOffset: 0 }, ...patch });
  const accessor = { componentType: FLOAT, count: 4, bufferView: 0 };

  it("міняють лише названі рядки, а без основи решта — нулі", () => {
    expect(read({ ...accessor, sparse: sparse() }, bin([1, 3]), views)).toEqual([1, 20, 3, 40]);
    expect(read({ ...accessor, bufferView: undefined, sparse: sparse() }, bin([1, 3]), views)).toEqual([0, 20, 0, 40]);
  });

  it.each([
    ["рядок за межами", { sparse: sparse() }, [1, 4], /за межі даних/], ["змін більше, ніж рядків", { sparse: sparse({ count: 5 }) }, [1, 3], /невідомому вигляді/],
    ["номери рядків невідомого типу", { sparse: sparse({ indices: { bufferView: 1, byteOffset: 0, componentType: 1 } }) }, [1, 3], /невідомому вигляді/],
    ["немає місця у файлі", { bufferView: undefined }, [1, 3], /за межі даних/], ["довші за файл", { count: 5 }, [1, 3], /за межі даних/],
  ])("зламані дають зрозумілу відмову: %s", (_, patch, rows, reason) => {
    const attempt = () => read({ ...accessor, ...patch }, bin(rows), views);
    expect(attempt).toThrow(AssetRefusal);
    expect(attempt).toThrow(reason);
  });
});
