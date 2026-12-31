import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Mesh, Scene, Vector3, type ShaderMaterial } from "three";
import type { EffectCue } from "@/components/games/world3d/effects/effect-cue";
import { EffectStage, type EffectBase } from "@/components/games/world3d/effects/effect-stage";
import { openEffects } from "@/components/games/world3d/effects/open-effects";
import { openZones } from "@/components/games/world3d/effects/open-zones";
import { StandingZones } from "@/components/games/world3d/effects/standing-zones";
import { findZoneBound } from "@/components/games/world3d/spell-field";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { SEE_THROUGH } from "@/components/games/world3d/effects/cloud-edge";
import { findZoneLook, isZoneOpaque, type StandingZone } from "@/rules/world3d/spells/zone-looks";
import { listSpellChoices } from "@/rules/world3d/spells/spell-choices";
import { listZoneSpells } from "@/rules/world3d/spells/zone-rules";

const OLD = 60_000;
const FRAME = 0.1;
const zone = (id: number, spell = "fog-cloud", { ageMs = OLD, x = id * 20_000 } = {}): StandingZone => ({ id, spell, choice: null, ruleset: "RULES_2014", ageMs, volume: { shape: "sphere", origin: [x, 0, 0], sizeFeet: 20 } });
const castAt = ({ spell, volume }: StandingZone) => ({ ruleset: "RULES_2014", spell, damageType: null, from: null, to: findZoneBound(volume).center, volume, targets: [], seed: 3 }) as unknown as EffectCue;
/// Обʼємні хмари й так лишають крізь себе видно: межі непрозорості в них немає.
const VOLUMES: readonly string[] = ["funnel", "gas", "shaft"];
const TANGLED = ["web", "evards-black-tentacles", "wall-of-water", "storm-sphere"];

beforeEach(() => {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
});
afterEach(() => vi.unstubAllGlobals());

function openBase({ quality = "high", isCalm = false }: { quality?: "high" | "light"; isCalm?: boolean }) {
  const findRayHit = vi.fn(() => null);
  const space = { findRayHit, findWaterTop: () => null, listSurfaces: () => [{ y: 0 }] };
  const scene = new Scene();
  const base = { quality, isCalm, wake: vi.fn(), crew: { list: () => [], find: () => null }, stage: { shared: createSharedUniforms(), scene, space, rig: { now: { yaw: 0 }, camera: { position: new Vector3(0, 8, 8) } } } } as unknown as EffectBase;
  return { base, scene, findRayHit };
}

function openLayer(options: Parameters<typeof openBase>[0] = {}) {
  const opened = openBase(options);
  const stage = new EffectStage(opened.base);
  const zones = new StandingZones(stage);
  stage.isWarm = true;
  const run = (seconds: number) => { for (let passed = 0; passed < seconds - 1e-6; passed += FRAME) { stage.update(FRAME); zones.update(FRAME); } };
  const listClouds = () => stage.clouds.meshes.filter(({ visible }) => visible);
  const readLives = () => listClouds().map(({ material }) => (stage.clock.now.value - material.uniforms.uTimes.value.x) / material.uniforms.uTimes.value.y);
  const countWashes = () => stage.washes.meshes.filter(({ visible }) => visible).length;
  return { ...opened, stage, zones, run, listClouds, readLives, countWashes };
}

function openCasting() {
  const opened = openBase({});
  const effects = openEffects(opened.base);
  const listClouds = () => opened.scene.children.filter((part): part is Mesh<never, ShaderMaterial> => part instanceof Mesh && part.visible && "uMost" in ((part.material as ShaderMaterial).uniforms ?? {}) && "uDrift" in (part.material as ShaderMaterial).uniforms && part.scale.x > 0);
  const run = (seconds: number) => { for (let passed = 0; passed < seconds - 1e-6; passed += FRAME) effects.update(FRAME); };
  return { effects, listClouds, run };
}

describe("зона, що стоїть на місці", () => {
  it("пізній гість бачить її вже розкритою, вона не старіє, а зникла з переліку — тане", () => {
    const { zones, run, listClouds, readLives, stage } = openLayer();
    zones.stand([zone(1)]);
    expect(readLives()[0]).toBeCloseTo(0.4);
    run(30);
    expect(readLives()[0]).toBeCloseTo(0.4);
    zones.stand([]);
    expect(zones.isShown).toBe(false);
    run(1);
    expect(readLives()[0]).toBeGreaterThan(0.5);
    run(1.5);
    expect([listClouds().length, stage.clock.isBusy]).toEqual([0, false]);
  });

  it("нова чекає на своє накладання й лишається його ж хмарою", () => {
    const { effects, run, listClouds } = openCasting();
    effects.standZones([]);
    const fresh = zone(1, "fog-cloud", { ageMs: 100 });
    effects.standZones([fresh]);
    run(0.5);
    expect(listClouds()).toHaveLength(0);
    effects.play(castAt(fresh));
    const cast = listClouds();
    expect(cast.length).toBeGreaterThan(0);
    run(20);
    expect(listClouds()).toEqual(cast);
    effects.standZones([]);
    run(3);
    expect(listClouds()).toHaveLength(0);
  });

  it("запізніла забирає те, що накладання вже поставило", () => {
    const { effects, run, listClouds } = openCasting();
    effects.standZones([]);
    const fresh = zone(1, "fog-cloud", { ageMs: 100 });
    effects.play(castAt(fresh));
    run(1);
    const cast = listClouds();
    effects.standZones([fresh]);
    run(20);
    expect(listClouds()).toEqual(cast);
  });

  it("друге накладання тієї самої не малює хмари вдруге, а скасоване до удару лишає зону", () => {
    const { effects, run, listClouds } = openCasting();
    effects.standZones([zone(1)]);
    run(0.5);
    effects.play(castAt(zone(1)));
    run(1);
    expect(listClouds()).toHaveLength(1);
    const other = openCasting();
    const fresh = zone(2, "fog-cloud", { ageMs: 100 });
    other.effects.standZones([]);
    other.effects.standZones([fresh]);
    other.effects.play(castAt(fresh)).cancel();
    other.run(3);
    expect(other.listClouds()).toHaveLength(1);
  });

  it("без накладання постає сама", () => {
    const { zones, run, listClouds, readLives } = openLayer();
    zones.stand([]);
    zones.stand([zone(1, "fog-cloud", { ageMs: 100 })]);
    run(1);
    expect(listClouds()).toHaveLength(0);
    run(1);
    expect(readLives()[0]).toBeLessThan(0.3);
    run(20);
    expect(readLives()[0]).toBeCloseTo(0.4);
  });

  it("пересунута йде слідом тією самою хмарою, та сама нічого не міряє", () => {
    const { zones, run, listClouds, findRayHit } = openLayer();
    zones.stand([zone(1)]);
    const [cloud] = listClouds();
    const measured = findRayHit.mock.calls.length;
    zones.stand([zone(1)]);
    run(0.2);
    expect(findRayHit.mock.calls.length).toBe(measured);
    zones.stand([zone(1, "fog-cloud", { x: 25_000 })]);
    expect(listClouds()).toEqual([cloud]);
    expect([cloud.position.x, cloud.material.uniforms.uPlace.value.x]).toEqual([expect.closeTo(25), expect.closeTo(25)]);
    expect(findRayHit.mock.calls.length).toBeGreaterThan(measured);
  });

  it("слабкий пристрій тримає дві хмари, решті лишає межу й не просить кадрів", () => {
    const { zones, stage, listClouds, countWashes } = openLayer({ quality: "light" });
    zones.stand([1, 2, 3, 4, 5].map((id) => zone(id)));
    expect([listClouds().length, countWashes()]).toEqual([2, 2]);
    expect([stage.update(1), zones.update(1)]).toEqual([false, false]);
    zones.stand([11, 12, 13, 14].map((id) => zone(id)));
    for (let tick = 0; tick < 30; tick += 1) stage.update(FRAME);
    expect(listClouds().map(({ position }) => position.x).sort()).toEqual([220, 240]);
  });

  it("без руху зона не просить кадрів, а інакше рухається", () => {
    const [still, moving] = [openLayer({ isCalm: true }), openLayer()];
    [still, moving].forEach(({ zones }) => zones.stand([zone(1)]));
    expect([still.stage.update(FRAME), moving.stage.update(FRAME)]).toEqual([false, true]);
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("%s: крізь кожну зону, що не спиняє погляду, видно, а решта непрозора", (ruleset) => {
    const { zones, stage, listClouds } = openLayer();
    const seen = { through: 0, opaque: 0 };
    for (const spell of listZoneSpells(ruleset)) for (const choice of [null, ...listSpellChoices(ruleset, spell).map(({ key }) => key)]) {
      const { steps, added } = findZoneLook(ruleset, spell, choice);
      if (![...steps, ...added].some((step) => step.kind === "cloud" && !VOLUMES.includes(step.look))) continue;
      const isOpaque = isZoneOpaque({ ruleset, spell });
      stage.clear();
      zones.clear();
      zones.stand([{ ...zone(1, spell), ruleset, choice }]);
      expect(new Set(listClouds().map(({ material }) => material.uniforms.uMost.value)), `${spell} ${choice ?? ""}`).toEqual(new Set([isOpaque ? 1 : SEE_THROUGH]));
      seen[isOpaque ? "opaque" : "through"] += 1;
    }
    expect(seen.through).toBeGreaterThan(10);
    expect(seen.opaque).toBeGreaterThan(6);
  });

  it.each(TANGLED)("%s стоїть, доки її тримають, і знімається разом із зоною", (spell) => {
    const { zones, scene, run } = openLayer();
    const countShown = () => scene.children.filter((part) => part.visible && !("isGroup" in part)).length;
    const empty = countShown();
    zones.stand([zone(1, spell)]);
    run(1);
    const standing = countShown();
    expect(standing).toBeGreaterThan(empty);
    run(20);
    expect(countShown()).toBe(standing);
    zones.stand([]);
    run(3);
    expect(countShown()).toBeLessThanOrEqual(empty);
  });
});

describe("стіна", () => {
  const FEET = 0.3048;
  const line: StandingZone["volume"] = { shape: "wall", origin: [10_000, 0, 0], points: [[10_000, 0, 0], [28_000, 0, 0]], sizeFeet: 60, heightFeet: 10, widthFeet: 1 };
  const standWall = (spell: string, volume = line) => {
    const { zones, stage } = openLayer();
    const [blocks, sheets, props] = [vi.spyOn(stage.blocks, "raise"), vi.spyOn(stage.surfaces, "lay"), vi.spyOn(stage.props, "place")];
    zones.stand([{ ...zone(1, spell), volume }]);
    return { blocks: blocks.mock.calls.map(([block]) => block), sheets: sheets.mock.calls.map(([sheet]) => sheet), props: props.mock.calls.map(([prop]) => prop) };
  };

  it.each(["wall-of-stone", "wall-of-ice"])("%s складена з брил від краю до краю", (spell) => {
    const along = standWall(spell).blocks.map(({ at }) => at.x);
    expect(Math.min(...along)).toBeLessThan(11);
    expect(Math.max(...along)).toBeGreaterThan(27);
    expect(along.every((x) => x > 9.9 && x < 28.1)).toBe(true);
  });

  it("полотно вкриває кожен бік ламаної на всю довжину й висоту", () => {
    const corner = { ...line, points: [[10_000, 0, 0], [16_000, 0, 0], [16_000, 0, 8_000]] as [number, number, number][] };
    const { sheets } = standWall("wall-of-force", corner);
    expect(sheets.map(({ at, width, height }) => [at.x, at.z, width, height].map((value) => Number(value.toFixed(1))))).toEqual([[13, 0, 6, 3], [16, 4, 8, 3]]);
  });

  it("леза шикуються вздовж усієї стіни, купол стоїть над своєю серединою", () => {
    const blades = standWall("blade-barrier").props.map(({ at }) => at.x);
    expect([Math.min(...blades) < 14, Math.max(...blades) > 24]).toEqual([true, true]);
    const { points: _points, ...bent } = line;
    const { sheets } = standWall("wall-of-force", { ...bent, bend: "dome", sizeFeet: 20 });
    expect(sheets.map(({ form, at, width }) => [form, at.x, width])).toEqual([["dome", 10, expect.closeTo(20 * FEET)]]);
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
