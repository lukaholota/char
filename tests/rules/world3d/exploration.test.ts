import { describe, expect, it } from "vitest";
import { findExploredSize, fitExplored, listExploredCells, mergeExplored, packExplored, parseExplorationSave, parseExplored, type Explored, type ExploredBox } from "@/rules/world3d/sight/exploration";

const SIZE: Explored["size"] = [5, 3, 4];
const pack = (cells: number[], size = SIZE) => packExplored(size, Uint8Array.from({ length: size[0] * size[1] * size[2] }, (_, at) => (cells.includes(at) ? 255 : 0)));

describe("розвідане", () => {
  it("пакується й читається без втрат, крайні клітинки включно", () => {
    const seen = pack([0, 7, 8, 59]);
    expect(listExploredCells(seen)).toEqual([0, 7, 8, 59]);
    expect(parseExplored(JSON.parse(JSON.stringify(seen)))).toEqual(seen);
  });

  it("лише додається: порядок і повтори злиттів нічого не міняють", () => {
    const [one, other] = [pack([1, 9]), pack([9, 40])];
    expect(listExploredCells(mergeExplored(one, other))).toEqual([1, 9, 40]);
    expect(mergeExplored(other, one)).toEqual(mergeExplored(one, other));
    expect(mergeExplored(mergeExplored(one, other), other)).toEqual(mergeExplored(one, other));
    expect(mergeExplored(null, one)).toEqual(one);
  });

  it("іншу решітку не змішує зі старою, навіть коли клітинок стільки ж", () => {
    expect(mergeExplored(pack([1]), pack([2], [3, 5, 4]))).toEqual(pack([2], [3, 5, 4]));
  });

  describe("край світу зрушився", () => {
    const WHOLE: ExploredBox = { from: [0, 0, 0], to: [10_000, 6000, 10_000] };
    const INNER: ExploredBox = { from: [2000, 1500, 0], to: [10_000, 6000, 8000] };
    const BESIDE: ExploredBox = { from: [8000, 0, 0], to: [14_000, 6000, 10_000] };
    const see = (box: ExploredBox, places: [number, number, number][]) => {
      const size = findExploredSize(box);
      const cells = new Uint8Array(size[0] * size[1] * size[2]);
      for (const [x, level, z] of places) cells[(z * size[1] + level) * size[0] + x] = 1;
      return packExplored(size, cells, box);
    };

    it("менша решітка більшої не затирає, а додає своє на ті самі місця", () => {
      const both = see(WHOLE, [[9, 3, 9], [1, 0, 1], [2, 1, 3]]);
      expect(mergeExplored(see(WHOLE, [[9, 3, 9], [1, 0, 1]]), see(INNER, [[0, 0, 3]]))).toEqual(both);
      expect(mergeExplored(see(INNER, [[0, 0, 3]]), see(WHOLE, [[9, 3, 9], [1, 0, 1]]))).toEqual(both);
    });

    it("решітки поруч дають спільну, і повтор нічого не міняє", () => {
      const joined = mergeExplored(see(WHOLE, [[0, 0, 0]]), see(BESIDE, [[5, 0, 2]]));
      expect(joined).toEqual(see({ from: [0, 0, 0], to: [14_000, 6000, 10_000] }, [[0, 0, 0], [13, 0, 2]]));
      expect(mergeExplored(joined, see(BESIDE, [[5, 0, 2]]))).toEqual(joined);
    });

    it("за краєм меншої решітки — нічого зайвого; у грубішій клітинці бачене не губиться й щілин не лишає", () => {
      expect(listExploredCells(fitExplored(see(WHOLE, [[0, 0, 9]]), see(INNER, []))!)).toEqual([]);
      const wide: ExploredBox = { from: [0, 0, 0], to: [200_000, 6000, 2000] };
      const row = Array.from({ length: 20 }, (_, x): [number, number, number] => [x, 0, 0]);
      const near = see({ from: [0, 0, 0], to: [20_000, 6000, 2000] }, row);
      expect(listExploredCells(fitExplored(near, see(wide, []))!)).toEqual(Array.from({ length: 13 }, (_, x) => x));
      expect(listExploredCells(fitExplored(fitExplored(near, see(wide, []))!, near)!)).toEqual(row.map(([x]) => x));
    });

    it("решітка без місця у світі лишається по-старому: чужу не змішує", () => {
      expect(fitExplored(pack([1]), see(WHOLE, []))).toBeNull();
      expect(mergeExplored(pack([1]), see(WHOLE, [[1, 0, 0]]))).toEqual(see(WHOLE, [[1, 0, 0]]));
    });

    it("рядок, збережений ще без місця, дістає його від першого запису й далі переживає зміну краю", () => {
      const { box: _box, ...old } = see(WHOLE, [[1, 0, 0]]);
      const placed = mergeExplored(old, see(WHOLE, []));
      expect(placed).toEqual(see(WHOLE, [[1, 0, 0]]));
      expect(mergeExplored(placed, old)).toEqual(placed);
      expect(listExploredCells(mergeExplored(placed, see(INNER, [])))).toHaveLength(1);
    });

    it.each([["не місця", { from: "0,0,0", to: [1, 1, 1] }], ["навиворіт", { from: [5, 0, 0], to: [0, 5, 5] }], ["дробові", { from: [0.5, 0, 0], to: [5, 5, 5] }], ["задалеко", { from: [0, 0, 0], to: [1e12, 5, 5] }], ["порожньо", null]])("місце решітки: %s — відхиляє", (_, box) =>
      expect(parseExplored({ ...pack([1]), box })).toBeNull());
  });

  it("найбільша решітка — 98 304 байти", () => {
    const size: Explored["size"] = [128, 48, 128];
    const whole = packExplored(size, new Uint8Array(128 * 48 * 128).fill(1));
    expect(whole.bits).toHaveLength(131_072);
    expect(parseExplored(whole)).toEqual(whole);
  });

  it.each([
    ["нічого", null],
    ["не решітка", { size: "5,3,4", bits: "AAAA" }],
    ["дві осі", { size: [5, 3], bits: "AAAA" }],
    ["завелика сторона", { size: [129, 3, 4], bits: "AAAA" }],
    ["забагато рівнів", { size: [5, 49, 4], bits: "AAAA" }],
    ["завелика глибина", { size: [5, 3, 1e9], bits: "AAAA" }],
    ["дробова сторона", { size: [5.5, 3, 4], bits: "AAAA" }],
    ["без бітів", { size: SIZE }],
    ["коротші біти", { size: SIZE, bits: "AAAA" }],
    ["довші біти", { size: SIZE, bits: "A".repeat(4000) }],
    ["не base64", { size: SIZE, bits: "AAAA<!AAAAA" + "=" }],
    ["та сама довжина, але байтів менше", { size: SIZE, bits: "AAAAAAAAAA==" }],
  ])("відхиляє: %s", (_, raw) => expect(parseExplored(raw)).toBeNull());

  it("запис несе ключ геометрії", () => {
    const save = { geometry: "abc_-1", seen: pack([3]) };
    expect(parseExplorationSave({ ...save, html: "<b>" })).toEqual(save);
    for (const broken of [null, { ...save, geometry: "" }, { ...save, geometry: "x".repeat(65) }, { ...save, geometry: 5 }, { ...save, seen: null }]) expect(parseExplorationSave(broken)).toBeNull();
  });
});
