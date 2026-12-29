import { describe, expect, it, vi } from "vitest";
import { Data3DTexture, Vector3 } from "three";
import type { EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { openZones } from "@/components/games/world3d/effects/open-zones";
import { SceneDepth } from "@/components/games/world3d/effects/scene-depth";
import { StandingZones } from "@/components/games/world3d/effects/standing-zones";
import { findZoneBound } from "@/components/games/world3d/spell-field";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { SEE_THROUGH } from "@/components/games/world3d/effects/cloud-edge";
import { findZoneLook, type StandingZone } from "@/rules/world3d/spells/zone-looks";
import { listSpellChoices } from "@/rules/world3d/spells/spell-choices";
import { findZoneRule, listZoneSpells } from "@/rules/world3d/spells/zone-rules";

const OLD = 60_000;
const zone = (id: number, spell = "fog-cloud", { ageMs = OLD, x = id * 20_000 } = {}): StandingZone => ({ id, spell, ruleset: "RULES_2014", ageMs, volume: { shape: "sphere", origin: [x, 0, 0], sizeFeet: 20 } });
const castAt = ({ spell, volume }: StandingZone) => ({ spell, volume });

function openLayer(quality: "high" | "light" = "high") {
  const findRayHit = vi.fn(() => null);
  const space = { findRayHit, findWaterTop: () => null, listSurfaces: () => [{ y: 0 }] };
  const base = { quality, isCalm: false, wake: vi.fn(), crew: { list: () => [] }, stage: { shared: {}, space } };
  const zones = new StandingZones({ base, depth: new SceneDepth(), noise: new Data3DTexture(), findFloor: (point: Vector3) => point.clone().setY(0) } as unknown as EffectStage);
  const listClouds = () => zones.meshes.filter(({ visible, material }) => visible && material.uniforms.uMix);
  const readStrength = () => listClouds().map(({ material }) => material.uniforms.uMix.value.y as number);
  return { zones, base, findRayHit, listClouds, readStrength };
}

describe("зона, що стоїть на місці", () => {
  it("пізній гість бачить її одразу, а зникла з переліку — тане", () => {
    const { zones, readStrength } = openLayer();
    zones.stand([zone(1)]);
    const [full] = readStrength();
    expect(full).toBeGreaterThan(0);
    zones.stand([]);
    zones.update(0.6);
    expect(readStrength()[0]).toBeCloseTo(full / 2);
    zones.update(0.7);
    expect(zones.isShown).toBe(false);
    expect(zones.meshes.some(({ visible }) => visible)).toBe(false);
  });

  it("нова чекає на своє накладання й постає в мить удару", () => {
    const { zones, readStrength } = openLayer();
    zones.stand([]);
    const fresh = zone(1, "fog-cloud", { ageMs: 100 });
    zones.stand([fresh]);
    zones.update(1);
    expect(readStrength()).toEqual([0]);
    expect(zones.has(castAt(fresh))).toBe(true);
    expect(zones.has(castAt(zone(2)))).toBe(false);
    zones.meetCast(castAt(fresh), { impact: 1, end: 6 });
    zones.update(0.9);
    expect(readStrength()).toEqual([0]);
    zones.update(0.2);
    zones.update(1);
    expect(readStrength()[0]).toBeGreaterThan(0);
  });

  it("запізніла після накладання стає йому на зміну", () => {
    const { zones, readStrength } = openLayer();
    zones.stand([]);
    const fresh = zone(1, "fog-cloud", { ageMs: 100 });
    zones.meetCast(castAt(fresh), { impact: 1, end: 6 });
    zones.update(2);
    zones.stand([fresh]);
    zones.update(2.5);
    expect(readStrength()).toEqual([0]);
    zones.update(1);
    expect(readStrength()[0]).toBeGreaterThan(0);
  });

  it("пересунута йде слідом, та сама нічого не міряє", () => {
    const { zones, listClouds, findRayHit } = openLayer();
    zones.stand([zone(1)]);
    zones.update(0.1);
    const measured = findRayHit.mock.calls.length;
    zones.stand([zone(1)]);
    zones.update(0.1);
    expect(findRayHit.mock.calls.length).toBe(measured);
    zones.stand([zone(1, "fog-cloud", { x: 25_000 })]);
    expect(listClouds()).toHaveLength(1);
    expect(listClouds()[0].position.x).toBeCloseTo(25);
    expect(findRayHit.mock.calls.length).toBeGreaterThan(measured);
  });

  it("слабкий пристрій тримає дві хмари, решті лишає межу", () => {
    const { zones, listClouds } = openLayer("light");
    zones.stand([1, 2, 3, 4, 5].map((id) => zone(id)));
    expect(listClouds()).toHaveLength(2);
    expect(zones.meshes.filter(({ visible, material }) => visible && material.uniforms.uHold && !material.uniforms.uMix)).toHaveLength(2);
    expect(zones.update(1)).toBe(false);
  });

  it("дочекавшись місця, показує ту, що не вмістилася", () => {
    const { zones, listClouds } = openLayer("light");
    zones.stand([1, 2, 3, 4].map((id) => zone(id)));
    zones.stand([11, 12, 13, 14].map((id) => zone(id)));
    for (let tick = 0; tick < 20; tick += 1) zones.update(0.1);
    expect(listClouds().map(({ position }) => position.x).sort()).toEqual([220, 240]);
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("%s: крізь кожну зону, що не спиняє погляду, видно, а решта непрозора", (ruleset) => {
    const { zones, listClouds } = openLayer();
    const seen = { through: 0, opaque: 0 };
    for (const spell of listZoneSpells(ruleset)) for (const choice of [undefined, ...listSpellChoices(ruleset, spell).map(({ key }) => key)]) {
      if (!findZoneLook(ruleset, spell, choice).cloud) continue;
      const isOpaque = findZoneRule(ruleset, spell)!.blocks.includes("sight");
      zones.clear();
      zones.stand([{ ...zone(1, spell), ruleset, choice }]);
      expect(listClouds().map(({ material }) => material.uniforms.uMost.value), `${spell} ${choice ?? ""}`).toEqual([isOpaque ? 1 : SEE_THROUGH]);
      seen[isOpaque ? "opaque" : "through"] += 1;
    }
    expect(seen.through).toBeGreaterThan(10);
    expect(seen.opaque).toBeGreaterThan(8);
  });

  it("павутину знімає разом із зоною", () => {
    const { zones } = openLayer();
    zones.stand([zone(1, "web")]);
    const strips = zones.meshes.filter(({ visible, geometry }) => visible && "instanceCount" in geometry);
    expect(strips.length).toBeGreaterThan(0);
    zones.stand([]);
    zones.update(1.3);
    expect(zones.isShown).toBe(false);
  });
});

describe("привʼязана зона", () => {
  it("іде за постаттю, поки та ще в дорозі", () => {
    const standZones = vi.fn();
    const spot = new Vector3(3, 0, 0);
    const context = { effects: { standZones }, crew: { find: () => ({ spot }) } } as unknown as WorldContext;
    const watch = openZones(context);
    watch.update!(0.1);
    expect(standZones).not.toHaveBeenCalled();
    const held = { ...zone(1), anchorKey: "hero:1" };
    watch.showWorld!({ zones: [held, zone(2)], actors: [{ key: "hero:1", at: [5000, 0, 0] }] } as never, {} as never);
    const [[first]] = standZones.mock.calls;
    expect(first.map(({ volume }: StandingZone) => volume.origin[0])).toEqual([18_000, 40_000]);
    watch.update!(0.1);
    expect(standZones.mock.calls[1][0]).toBe(first);
    spot.set(5, 0, 0);
    watch.update!(0.1);
    expect(standZones.mock.calls[2][0][0].volume.origin[0]).toBe(20_000);
  });
});

describe("межі стіни", () => {
  it("ламана, кільце й купол уміщуються у свою кулю", () => {
    const straight = findZoneBound({ shape: "wall", origin: [0, 0, 0], sizeFeet: 60, heightFeet: 20, widthFeet: 1, points: [[0, 0, 0], [18_288, 0, 0]] });
    expect(straight.center.x).toBeCloseTo(9.144);
    expect(straight.radius).toBeGreaterThan(9.144);
    const ring = findZoneBound({ shape: "wall", bend: "ring", origin: [0, 0, 0], sizeFeet: 20, heightFeet: 20, widthFeet: 1 });
    expect(ring.center.y).toBeCloseTo(3.048);
    expect(findZoneBound({ shape: "wall", bend: "dome", origin: [0, 0, 0], sizeFeet: 20 }).radius).toBeCloseTo(3.2);
  });
});
