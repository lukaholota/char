import { describe, expect, it } from "vitest";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { describeReminder, listZoneReminders, type ZoneMomentScene } from "@/rules/world3d/zone-reminders";
import type { ZoneView } from "@/rules/world3d/zones";

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
type Actor = ZoneMomentScene["actors"][number];
const hero = (at: Vec3Mm, more: Partial<Actor> = {}): Actor => ({ key: "hero:1", at, size: "MEDIUM", mode: "walk", revision: 1, canMove: true, move: null, ...more });
const walk = (from: Vec3Mm, to: Vec3Mm, more: Partial<Actor> = {}) => hero(to, { revision: 2, move: { points: [from, to], durationMs: 1000, ageMs: 0, mode: "walk" }, ...more });
const zone = (spell: string, volume: SpellVolume): ZoneView => ({ id: 7, spell, name: "Зона", ruleset: "RULES_2014", volume, anchorKey: null, ownerKey: null, ageMs: 0, remains: null, isConcentration: true, isHidden: false, canRemove: false });
const cloud = zone("cloudkill", { shape: "sphere", origin: feet(0, 0, 0), sizeFeet: 20 });
const spikes = zone("spike-growth", { shape: "cylinder", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 5 });
const fire = zone("wall-of-fire", { shape: "wall", origin: feet(-20, 0, 0), points: [feet(-20, 0, 0), feet(20, 0, 0)], sizeFeet: 60, heightFeet: 20, widthFeet: 1 });
const findLowestFloor = () => 0;
const OPEN = { isRayClear: () => true, findLowestFloor, slits: [] };
const [INSIDE, OUTSIDE, BEYOND] = [feet(5, 0, 0), feet(40, 0, 0), feet(-40, 0, 0)];

const remind = (zones: ZoneView[], before: Actor, after: Actor, turns: [string | null, string | null] = [null, null], earlier = zones) =>
  listZoneReminders({ zones: earlier, actors: [before], turnKey: turns[0] }, { zones, actors: [after], turnKey: turns[1] }, OPEN).map(({ moment }) => moment);

describe("нагадування про зону", () => {
  it("почав хід усередині — раз, коли хід перейшов до нього", () => {
    expect(remind([cloud], hero(INSIDE), hero(INSIDE), ["hero:2", "hero:1"])).toEqual(["start"]);
    expect(remind([cloud], hero(INSIDE), hero(INSIDE), ["hero:1", "hero:1"])).toEqual([]);
    expect(remind([cloud], hero(OUTSIDE), hero(OUTSIDE), ["hero:2", "hero:1"])).toEqual([]);
  });

  it("увійшов — навіть коли пройшов зону наскрізь", () => {
    expect(remind([cloud], hero(OUTSIDE), walk(OUTSIDE, INSIDE))).toEqual(["enter"]);
    expect(remind([cloud], hero(OUTSIDE), walk(OUTSIDE, BEYOND))).toEqual(["enter"]);
    expect(remind([cloud], hero(INSIDE), walk(INSIDE, feet(8, 0, 0)))).toEqual([]);
    expect(remind([cloud], hero(OUTSIDE), hero(INSIDE, { revision: 2 }))).toEqual(["enter"]);
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("поштовх — теж вхід і теж рух крізь зону, а хід у ній закінчує кожен за своїм правилом: %s", (ruleset) => {
    const [mist, thorns, flames] = [cloud, spikes, fire].map((view) => ({ ...view, ruleset }));
    const push = (from: Vec3Mm, to: Vec3Mm) => walk(from, to, { move: { points: [from, to], durationMs: 400, ageMs: 0, mode: "fly" } });
    const victims = ["hero:2", "hero:2"] as [string, string];
    expect(remind([mist], hero(OUTSIDE), push(OUTSIDE, INSIDE), victims)).toEqual(["enter"]);
    expect(remind([mist], hero(INSIDE), push(INSIDE, OUTSIDE), victims)).toEqual([]);
    expect(remind([thorns], hero(INSIDE), push(INSIDE, feet(15, 0, 0)), victims)).toEqual(["move"]);
    expect(remind([flames], hero(feet(0, 0, 8)), push(feet(0, 0, 8), feet(0, 0, -8)), victims)).toEqual(["enter"]);
    expect(remind([mist], hero(INSIDE), hero(INSIDE), ["hero:1", "hero:2"])).toEqual(ruleset === "RULES_2024" ? ["end"] : []);
  });

  it("щойно поставлена зона входом не є", () => {
    expect(remind([cloud], hero(OUTSIDE), walk(OUTSIDE, INSIDE), [null, null], [])).toEqual([]);
  });

  it("стіна вогню діє й за 10 футів, коли хід закінчено, шипи — на кожному кроці", () => {
    expect(remind([fire], hero(feet(0, 0, 8)), hero(feet(0, 0, 8)), ["hero:1", "hero:2"])).toEqual(["end"]);
    expect(remind([fire], hero(feet(0, 0, 15)), hero(feet(0, 0, 15)), ["hero:1", "hero:2"])).toEqual([]);
    expect(remind([spikes], hero(INSIDE), walk(INSIDE, OUTSIDE))).toEqual(["move"]);
    expect(remind([spikes], hero(OUTSIDE), walk(OUTSIDE, INSIDE, { mode: "fly" }))).toEqual([]);
  });

  it("стіна вогню палить лише з обраного боку", () => {
    const hot = { ...fire, volume: { ...fire.volume, side: 1 as const } };
    const end = (z: number) => remind([hot], hero(feet(0, 0, z)), hero(feet(0, 0, z)), ["hero:1", "hero:2"]);
    expect([end(-8), end(8), end(1)]).toEqual([["end"], [], ["end"]]);
  });

  it("хмара дістає за ріг, а місячний промінь — ні", () => {
    const pillar = { isRayClear: ([x0]: Vec3Mm, [x1]: Vec3Mm) => Math.min(x0, x1) >= toMm(4) || Math.max(x0, x1) <= toMm(2) };
    const start = (spell: string, isCovered: boolean) => {
      const zones = [zone(spell, { shape: "sphere", origin: feet(0, 3, 0), sizeFeet: 20 })];
      const space = isCovered ? { isRayClear: (from: Vec3Mm, to: Vec3Mm) => pillar.isRayClear(from, to) || Math.min(Math.abs(from[2]), Math.abs(to[2])) > toMm(4), findLowestFloor, slits: [] } : OPEN;
      return listZoneReminders({ zones, actors: [hero(feet(8, 0, 0))], turnKey: "hero:2" }, { zones, actors: [hero(feet(8, 0, 0))], turnKey: "hero:1" }, space).length;
    };
    expect([start("cloudkill", false), start("cloudkill", true), start("moonbeam", false), start("moonbeam", true)]).toEqual([1, 1, 1, 0]);
  });

  it("зону провели крізь нього — раз, і лише коли її справді рухали", () => {
    const at = (x: number, more: Partial<ZoneView> = {}): ZoneView => ({ ...cloud, ruleset: "RULES_2024", volume: { ...cloud.volume, origin: feet(x, 0, 0) }, ...more });
    const sweep = (from: number, to: number, more: Partial<ZoneView> = {}) => remind([at(to, more)], hero(INSIDE), hero(INSIDE), [null, null], [at(from, more)]);
    expect([sweep(40, 10), sweep(40, -40)]).toEqual([["swept"], ["swept"]]);
    expect([sweep(10, 0), sweep(40, 35), sweep(0, 0)]).toEqual([[], [], []]);
    expect(sweep(40, 10, { anchorKey: "hero:2" })).toEqual([]);
    expect(sweep(40, 10, { ruleset: "RULES_2014" })).toEqual([]);
  });

  it("чужим учасником і зоною без моментів не турбує", () => {
    expect(remind([cloud], hero(OUTSIDE), walk(OUTSIDE, INSIDE, { canMove: false }))).toEqual([]);
    expect(remind([zone("wall-of-force", fire.volume)], hero(feet(0, 0, 5)), walk(feet(0, 0, 5), feet(0, 0, -5)))).toEqual([]);
  });

  it("нагадує і заклиначеві: кидок шкоди в нього, а ворога веде майстер", () => {
    const held = { ...cloud, ownerKey: "hero:9" };
    const caster = hero(BEYOND, { key: "hero:9" });
    const remindCaster = (isMine: boolean) => {
      const walker = walk(OUTSIDE, INSIDE, { key: "creature:4", canMove: false });
      const before = { ...walker, at: OUTSIDE, revision: 1, move: null };
      return listZoneReminders({ zones: [held], actors: [before, caster], turnKey: null }, { zones: [held], actors: [walker, { ...caster, canMove: isMine }], turnKey: null }, OPEN);
    };
    expect(remindCaster(true)).toMatchObject([{ actorKey: "creature:4", moment: "enter" }]);
    expect(remindCaster(false)).toEqual([]);
  });

  it("каже, хто й що зробив", () => {
    expect(describeReminder({ name: "Стіна вогню", moment: "start" }, "Арвен")).toBe("Арвен починає хід у зоні «Стіна вогню»");
  });
});
