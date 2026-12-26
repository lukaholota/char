import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { listWallSteps } from "@/rules/world3d/broken-top";
import { checkPlace, findFall, findPushEnd } from "@/rules/world3d/movement/place";
import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath, type WorldMoveMode } from "@/rules/world3d/path";
import { BLOCKS_EFFECT, BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace, SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { isBodyInSight, isBodyInVolume } from "@/rules/world3d/volumes";
import { buildTestSlab, buildTestWall } from "./edit/helpers";

const [SMALL, MEDIUM, LARGE] = ["SMALL", "MEDIUM", "LARGE"].map(findActorBody);
const FLOOR = buildTestSlab("floor", { size: [16_000, 240, 16_000] });
const GATE = { id: "gate", kind: "arch" as const, at: 700, width: 1600, height: 2500, sill: 0 };
const IDS = Array.from({ length: 40 }, (_, index) => `ruin-${index}`);
const buildWall = (id: string, patch: Partial<WallNode> = {}) => buildTestWall(id, { size: [16_000, 3200, 400], top: "broken", ...patch });

describe("рвана стіна", () => {
  it("під рваним верхом стають і проходять так само, як під рівним", () => {
    const listAnswers = (wall: WallNode) => {
      const space = buildWorldSpace([FLOOR, wall]);
      const cross = (body: typeof MEDIUM) => findWorldPath(space, { from: [700, 0, -3000], goal: [700, 0, 3000], body, mode: "walk" });
      return [cross(MEDIUM), cross(LARGE), ...[-8, 0, 8].map((shift) => checkPlace(space, [700 + shift, 0, 0], MEDIUM)), checkPlace(space, [-3000, 0, 650], MEDIUM), checkPlace(space, [-3000, 0, 500], MEDIUM)];
    };
    const flat = listAnswers(buildWall("ruin", { top: "flat", openings: [GATE] }));
    expect(flat.map(({ ok }) => ok)).toEqual([true, false, true, true, true, true, false]);
    for (const id of IDS) expect(listAnswers(buildWall(id, { openings: [GATE] })).map((answer) => JSON.stringify(answer).replaceAll(id, "ruin")), id).toEqual(flat.map((answer) => JSON.stringify(answer)));
  });

  it.each([0, 30, 45])("на стиках щаблів промінь не прослизає, поворот %d", (yaw) => {
    const [sin, cos] = [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)];
    const turn = ([x, y, z]: Vec3Mm): Vec3Mm => [x * cos + z * sin, y, z * cos - x * sin];
    for (const id of IDS) {
      const wall = buildWall(id, { yaw });
      const space = buildWorldSpace([wall]);
      const steps = listWallSteps(wall);
      steps.slice(1).forEach(({ from, top }, index) => {
        const y = Math.min(top, steps[index].top) - 20;
        for (const shift of [-4, -3, -2, -1, 0, 1, 2, 3, 4])
          for (const blocks of [BLOCKS_SIGHT, BLOCKS_EFFECT]) expect(space.isRayClear(turn([from + shift, y, -2000]), turn([from + shift, y, 2000]), blocks), `${id} ${from + shift}`).toBe(false);
      });
    }
  });

  it("над нижчим щаблем влучають у того, хто вищий за нього, а за повним верхом сховано всіх", () => {
    for (const id of IDS) {
      const wall = buildWall(id);
      const space = buildWorldSpace([FLOOR, wall]);
      const steps = listWallSteps(wall).filter(({ from, to }) => to - from >= 900);
      const answer = (x: number, body: typeof MEDIUM) => {
        const target = { at: [x, 0, 700] as Vec3Mm, body };
        const origin: Vec3Mm = [x, 1790, -1500];
        return [isBodyInSight(space, origin, target, BLOCKS_SIGHT), isBodyInVolume({ shape: "sphere", origin, sizeFeet: 20 }, target, space)];
      };
      for (const { from, to, top } of steps.filter((step) => step.top < 1600 || step.top === 3200)) {
        const isLow = top < 1600;
        expect(answer((from + to) / 2, LARGE), `${id} ${top}`).toEqual([isLow, isLow]);
        expect(answer((from + to) / 2, SMALL), `${id} ${top}`).toEqual([false, false]);
      }
    }
  });
});

/// Уступ 6 м: верхнє плесо доходить до порога, нижнє починається під ним, а між ними висить струмінь.
const [UPPER, LOWER, DEEP] = [5400, -600, 3400];
const buildFalls = (isTurned: boolean) => {
  const place = (across: number, y: number, along: number): Vec3Mm => (isTurned ? [along, y, across] : [across, y, along]);
  const lay = (id: string, at: Vec3Mm, size: Vec3Mm, style: "river" | "fall"): WorldNode => ({ id, kind: "water", at, yaw: isTurned ? 90 : 0, size, style });
  const land = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: 16, cell: 1000, findHeight: (x, z) => ((isTurned ? x : z) < 0 ? UPPER : LOWER) - DEEP, findPaint: () => "rock" });
  const nodes = [...land, lay("upper", place(0, UPPER, -6500), [6000, DEEP, 11_000], "river"), lay("lower", place(0, LOWER, 6000), [6000, DEEP, 12_000], "river"), lay("jet", place(0, LOWER, 0), [6000, UPPER - LOWER, 1200], "fall")];
  const space = buildWorldSpace(nodes);
  const go = (from: Vec3Mm, goal: Vec3Mm, mode: WorldMoveMode = "swim") => findWorldPath(space, { from, goal, body: MEDIUM, mode });
  return { space, place, go };
};

describe.each([false, true])("водоспад, річку повернуто: %s", (isTurned) => {
  const { space, place, go } = buildFalls(isTurned);
  const [above, below] = [UPPER - SWIM_DEPTH_MM, LOWER - SWIM_DEPTH_MM];

  it("рівень води свій над порогом і під ним, а струмінь водою для плавання не є", () => {
    expect(space.findWaterTop(place(0, above, -5000))).toBe(UPPER);
    expect(space.findWaterTop(place(0, below, 1000))).toBe(LOWER);
    for (const along of [100, 500, 3000]) expect(space.findWaterTop(place(0, 2500, along))).toBeNull();
    expect(space.findSurfaceNear(place(0, above, -5000))).toMatchObject({ supportId: "upper", isDeep: true });
    expect(space.findSurfaceNear(place(0, below, 1000))).toMatchObject({ supportId: "lower", isDeep: true });
  });

  it("обома плесами пливуть, під струмінь пірнають, а вгору водоспадом не випливти", () => {
    expect(go(place(0, above, -10_000), place(0, above, -3000))).toMatchObject({ ok: true, path: { lengthMm: 7000, supportId: "upper" } });
    expect(go(place(0, below, 9000), place(0, below, 1000))).toMatchObject({ ok: true, path: { lengthMm: 8000, supportId: "lower" } });
    expect(go(place(0, below, 6000), place(0, LOWER - 2600, 1000))).toMatchObject({ ok: true });
    expect(go(place(0, below, 3000), place(0, above, -3000))).toMatchObject({ ok: false });
    expect(go(place(0, above, -3000), place(0, above, 1500))).toMatchObject({ ok: false });
  });

  it("зірвавшись із порога, падають у нижнє плесо", () => {
    const fall = { supportId: "lower", fallMm: UPPER - LOWER, dice: 2 };
    expect(findFall(space, place(0, UPPER, 1500))).toMatchObject(fall);
    const [from, way] = [place(0, above, -1500), isTurned ? [1, 0] : [0, 1]] as const;
    expect(findPushEnd(space, from, way, toMm(10), MEDIUM)).toMatchObject(fall);
  });
});
