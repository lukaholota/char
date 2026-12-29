import { describe, expect, it } from "vitest";
import { groupBuildingZones } from "@/rules/world3d/building-zones";
import type { ZoneNode } from "@/rules/world3d/nodes";

const buildZone = (id: string, x: number, z: number, size: [number, number], extra: Partial<ZoneNode> = {}): ZoneNode =>
  ({ id, kind: "zone", use: "interior", at: [x, -300, z], yaw: 0, size: [size[0], 5400, size[1]], group: "Хата", ...extra });
const listBuildings = (zones: ZoneNode[]) => groupBuildingZones(zones).map((building) => building.map(({ id }) => id).sort()).sort();

const LONG = buildZone("long", 0, -2500, [12_000, 6000]);
const SHORT = buildZone("short", 3500, 3000, [5000, 5000]);

describe("зони однієї будівлі", () => {
  it("два крила, що торкаються стіною, — одна будівля в будь-якому порядку", () => {
    expect(listBuildings([LONG, SHORT])).toEqual([["long", "short"]]);
    expect(listBuildings([SHORT, LONG])).toEqual([["long", "short"]]);
  });

  it("третє крило зʼєднує два, що самі не торкаються", () => {
    const [left, right] = [buildZone("left", -8000, 0, [4000, 4000]), buildZone("right", 8000, 0, [4000, 4000])];
    expect(listBuildings([left, right])).toEqual([["left"], ["right"]]);
    expect(listBuildings([left, right, buildZone("middle", 0, 0, [12_000, 4000])])).toEqual([["left", "middle", "right"]]);
  });

  it("повернуті зони лічить за справжнім планом", () => {
    const turned = buildZone("turned", 0, 6000, [4000, 12_000], { yaw: 90 });
    expect(listBuildings([buildZone("own", 0, 0, [4000, 4000]), turned])).toEqual([["own"], ["turned"]]);
  });

  it.each<[string, Partial<ZoneNode>, Partial<ZoneNode>]>([
    ["інша група", {}, { group: "Комора" }],
    ["без групи", { group: undefined }, { group: undefined }],
    ["інший рівень", {}, { level: "upper" }],
    ["нижче під землею", {}, { at: [3500, -9000, 3000] }],
    ["згруповані, але окремі будинки", {}, { at: [30_000, -300, 3000] }],
    ["щілина в пів метра", {}, { at: [3500, -300, 3500] }],
  ])("%s — дві будівлі", (_, own, other) => {
    expect(groupBuildingZones([{ ...LONG, ...own }, { ...SHORT, ...other }])).toHaveLength(2);
  });

  it("крила одне над одним, без спільної висоти, — дві будівлі", () => {
    const [low, high] = [0, 4000].map((y) => buildZone(`floor-${y}`, 0, 0, [6000, 6000], { at: [0, y, 0], size: [6000, 4000, 6000] }));
    expect(listBuildings([low, high])).toEqual([["floor-0"], ["floor-4000"]]);
  });

  it("порожній світ і хата з однією зоною", () => {
    expect(groupBuildingZones([])).toEqual([]);
    expect(groupBuildingZones([LONG])).toEqual([[LONG]]);
  });
});
