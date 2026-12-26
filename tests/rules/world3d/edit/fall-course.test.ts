import { describe, expect, it } from "vitest";
import { planFall, type FallDraft } from "@/rules/world3d/edit/fall-course";
import { digCourse } from "@/rules/world3d/edit/river-course";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import type { TerrainNode, WaterNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const TALL = 6000;
const LIP = -1000;
const TURNS = [0, 90, 180, 270] as const;
type Spot = [number, number];

/// Плато на «північ» від краю урвища; поворот крутить і землю, і воду, і мазок разом.
const turn = ([x, z]: Spot, yaw: number): Spot => (yaw === 90 ? [z, -x] : yaw === 180 ? [-x, -z] : yaw === 270 ? [-z, x] : [x, z]);
const turnBack = (spot: Spot, yaw: number) => turn(spot, (360 - yaw) % 360);
const turnSize = ([width, depth]: Spot, yaw: number): Spot => (yaw % 180 ? [depth, width] : [width, depth]);
const buildLand = (findHeight: (x: number, z: number) => number, yaw = 0) =>
  buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight: (x, z) => findHeight(...turnBack([x, z], yaw)), findPaint: () => "grass" });
const lay = (id: string, center: Spot, size: Spot, surface: number, yaw = 0): WaterNode => {
  const [[x, z], [width, depth]] = [turn(center, yaw), turnSize(size, yaw)];
  return { id, kind: "water", at: [x, surface, z], yaw: 0, size: [width, 1500, depth], style: "still" };
};
const draft = (center: Spot, size: Spot, yaw = 0): FallDraft => ({ center: turn(center, yaw), size: turnSize(size, yaw), deep: 1500, above: 600 });
const read = (tiles: readonly TerrainNode[], spot: Spot, yaw = 0) => findGroundHeight(tiles, ...turn(spot, yaw)) ?? NaN;

/// Русло на плато кінчається за 5 м до краю урвища: між водою й низиною лишається суха земля.
const plateau = (end: number) => (x: number, z: number) => (z >= LIP ? 0 : Math.abs(x) <= 2000 && z < end ? TALL - 2100 : TALL);
const stream = (end: number, yaw = 0) => lay("stream", [0, (end - 30000) / 2], [6000, end + 30000], TALL - 600, yaw);

describe("водоспад між водою й урвищем", () => {
  it.each(TURNS)("сам прокопує русло від річки до краю, за якого б боку вона текла: %i°", (yaw) => {
    const land = buildLand(plateau(-6000), yaw);
    const course = planFall(land, [stream(-6000, yaw)], draft([0, LIP], [6000, 2000], yaw));
    if (!course) throw new Error("водоспаду немає");
    const [fall] = course.falls;
    expect(course.falls).toHaveLength(1);
    expect([course.yaw, fall.bottom + fall.height]).toEqual([yaw, TALL - 600]);
    expect(fall.width).toBeGreaterThan(2000);
    expect(fall.width).toBeLessThanOrEqual(6000);
    expect(fall.height).toBeGreaterThan(TALL - 600);
    const dug = digCourse(land, course);
    const after = land.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile);
    for (let z = -6000; z < LIP - 1000; z += 500) expect(Math.min(...[-2000, -1000, 0, 1000, 2000].map((x) => read(after, [x, z], yaw)))).toBeLessThan(TALL - 600 - 300);
    for (const spot of [[12000, -6000], [-12000, -6000], [0, 12000], [0, -20000]] satisfies Spot[]) expect(read(after, spot, yaw)).toBe(read(land, spot, yaw));
  });

  it.each(TURNS)("від води, що вже на краю, спадає лише завіса до води внизу, і земля лишається ціла: %i°", (yaw) => {
    const pond = (x: number, z: number) => (z >= LIP && z < 9000 && Math.abs(x) < 8000 ? -2000 : plateau(LIP)(x, z));
    const waters = [stream(LIP, yaw), lay("pond", [0, 4000], [16000, 10000], -600, yaw)];
    const course = planFall(buildLand(pond, yaw), waters, draft([0, LIP], [5000, 2000], yaw));
    expect(course).toMatchObject({ reaches: [], yaw, isCut: false, falls: [{ width: 5000, bottom: -600, height: TALL }] });
    const [x, z] = turnBack(course?.falls[0].center as Spot, yaw);
    expect(Math.abs(x)).toBeLessThan(1);
    expect(Math.abs(z - LIP)).toBeLessThan(1000);
  });

  it("присілий берег біля річки не опускає води в новому руслі", () => {
    const land = buildLand((x, z) => plateau(-6000)(x, z) - (z > -7000 && z < LIP ? 300 : 0));
    const [fall] = planFall(land, [stream(-6000)], draft([0, LIP], [6000, 2000]))?.falls ?? [];
    expect(fall.bottom + fall.height).toBe(TALL - 600);
  });

  it("не вигадує води: до річки чи до урвища далі ніж 6 м — водоспаду немає", () => {
    const land = buildLand(plateau(-6000));
    const waters = [stream(-6000)];
    expect(planFall(land, waters, draft([0, LIP], [6000, 2000]))).not.toBeNull();
    expect(planFall(land, [], draft([0, LIP], [6000, 2000]))).toBeNull();
    expect(planFall(buildLand(plateau(-12000)), [stream(-12000)], draft([0, LIP], [6000, 2000]))).toBeNull();
    expect(planFall(land, waters, draft([0, -14000], [6000, 2000]))).toBeNull();
  });

  it("завіса кінчається на воді уступу, хоч за ним земля падає ще нижче", () => {
    const terrace = (x: number, z: number) => (z < LIP ? plateau(LIP)(x, z) : z < 1000 ? 1000 : -3000);
    const pool = lay("pool", [0, 0], [16000, 2000], 2000);
    expect(planFall(buildLand(terrace), [stream(LIP), pool], draft([0, LIP], [5000, 2000]))?.falls).toMatchObject([{ bottom: 2000, height: TALL - 600 - 2000 }]);
  });

  it("сухий яр між річкою й урвищем не дає водоспаду, що починається з нічого", () => {
    const withGully = (depth: number) => buildLand((x, z) => plateau(-7000)(x, z) - (z === -6000 ? depth : 0));
    expect(planFall(withGully(0), [stream(-7000)], draft([0, LIP], [6000, 2000]))).not.toBeNull();
    expect(planFall(withGully(3000), [stream(-7000)], draft([0, LIP], [6000, 2000]))).toBeNull();
  });

  it("вода нижче за сухий берег свого ложа не рахується: русло мусить починатися просто з неї", () => {
    const land = buildLand((x, z) => (z < LIP && Math.abs(x) <= 2000 && z < -4000 ? TALL - 2100 : z < LIP ? TALL : 0));
    expect(planFall(land, [stream(-6000)], draft([0, LIP], [6000, 2000]))).toBeNull();
  });

  it("низенький поріг і вода під урвищем водоспаду не дають", () => {
    const step = (height: number) => buildLand((x, z) => (z < LIP ? (Math.abs(x) <= 3000 ? height - 2100 : height) : height - 1400));
    expect(planFall(step(3000), [lay("stream", [0, -15000], [6000, 28000], 2400)], draft([0, LIP], [6000, 2000]))).toBeNull();
    const below = lay("pond", [0, 6000], [16000, 10000], 60);
    expect(planFall(buildLand((_, z) => (z < LIP ? TALL : 0)), [below], draft([0, LIP], [6000, 2000]))).toBeNull();
  });
});
