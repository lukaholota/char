import { describe, expect, it } from "vitest";
import type { WorldNode, ZoneNode, ZoneSound } from "@/rules/world3d/nodes";
import { findHeardZones, hasEcho, MOST_SOUND_ZONES } from "@/rules/world3d/sound-zones";
import type { Vec3Mm } from "@/rules/world3d/units";

const buildZone = (id: string, x: number, sound: Partial<ZoneSound> | null = {}, patch: Partial<ZoneNode> = {}): ZoneNode => ({
  id, kind: "zone", use: "sound", at: [x, 0, 0], yaw: 0, size: [8000, 3000, 4000], ...(sound ? { sound: { key: "tavern", volume: 70, reachMm: 4000, ...sound } } : {}), ...patch,
});
const listen = (zone: WorldNode, ...feet: Vec3Mm) => findHeardZones([zone], feet)[0];
const zone = buildZone("tavern", 0);

describe("зона звуку", () => {
  it("наростає без стрибків від межі чутності до середини", () => {
    const shares = [8100, 7000, 5000, 4000, 3000, 2000, 0].map((x) => listen(zone, x, 0, 0)?.share ?? 0);
    expect(shares[0]).toBe(0);
    expect(shares.at(-1)).toBe(1);
    expect(shares).toEqual([...shares].sort((one, other) => one - other));
    let last = 0;
    for (let x = 8000; x >= 0; x -= 100) {
      const share = listen(zone, x, 0, 0)?.share ?? 0;
      expect(share - last).toBeLessThan(0.03);
      last = share;
    }
  });

  it("без запасу за краєм звук починається рівно на межі", () => {
    const tight = buildZone("tight", 0, { reachMm: 0 });
    expect(listen(tight, 4001, 0, 0)).toBeUndefined();
    expect(listen(tight, 4000, 0, 0)).toBeUndefined();
    expect(listen(tight, 3000, 0, 0).share).toBeCloseTo(0.5);
    expect(listen(tight, 0, 0, 0).share).toBe(1);
  });

  it("усередині звук довкола, зовні — з найближчого боку", () => {
    expect(listen(zone, 1000, 0, 0).at).toBeNull();
    expect(listen(zone, 6000, 0, 500).at).toEqual([3000, 1500, 500]);
    const narrow = buildZone("narrow", 0, {}, { size: [600, 3000, 600] });
    expect(listen(narrow, 2000, 0, 0).at).toEqual([0, 1500, 0]);
  });

  it("повернута зона чує вздовж своїх стін", () => {
    const turned = buildZone("turned", 0, { reachMm: 0 }, { yaw: 90 });
    expect(listen(turned, 0, 0, 3000)).toBeDefined();
    expect(listen(turned, 3000, 0, 0)).toBeUndefined();
  });

  it("поверх вище не чує нижнього, а низька зона чує того, хто в ній стоїть", () => {
    const low = buildZone("low", 0, { reachMm: 0 }, { size: [8000, 400, 4000] });
    expect(listen(low, 0, 0, 0).share).toBe(1);
    expect(listen(low, 0, 3000, 0)).toBeUndefined();
    expect(listen(zone, 0, 9000, 0)).toBeUndefined();
    expect(listen(zone, 0, 5000, 0).share).toBeLessThan(0.5);
    expect(listen(buildZone("above", 0, { reachMm: 0 }, { at: [0, 3000, 0] }), 0, 0, 0)).toBeUndefined();
  });

  it("мовчать: без запису, з гучністю 0 і зона з іншим призначенням", () => {
    const silent: WorldNode[] = [buildZone("empty", 0, null), buildZone("zero", 0, { volume: 0 }), { ...zone, use: "note" }, { id: "lamp", kind: "light", at: [0, 0, 0], yaw: 0, style: "torch", color: 1, power: 1, reach: 1000 }];
    expect(findHeardZones(silent, [0, 0, 0])).toEqual([]);
  });

  it("разом грають чотири найближчі, порядок не залежить від списку", () => {
    const zones = [0, 1, 2, 3, 4, 5].map((index) => buildZone(`zone-${index}`, index * 1000, { reachMm: 20_000 }));
    const listIds = (nodes: WorldNode[]) => findHeardZones(nodes, [0, 0, 0]).map((heard) => heard.zone.id);
    expect(listIds(zones)).toEqual(["zone-0", "zone-1", "zone-2", "zone-3"]);
    expect(listIds([...zones].reverse())).toEqual(listIds(zones));
    expect(listIds(zones)).toHaveLength(MOST_SOUND_ZONES);
  });
});

it("відлунює лише всередині зони «Відлуння»", () => {
  const cave = buildZone("cave", 0, null, { use: "echo" });
  expect(hasEcho([zone, cave], [0, 0, 0])).toBe(true);
  expect(hasEcho([zone, cave], [4100, 0, 0])).toBe(false);
  expect(hasEcho([zone], [0, 0, 0])).toBe(false);
});
