import { expect, it } from "vitest";
import { stepRouteChanges, type RouteChange, type RouteHero } from "@/rules/world3d/edit/route-changes";
import { finishSteps } from "@/rules/world3d/movement/steps";
import type { LadderNode, WallNode, WorldNode, ZoneNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildDocument, buildTestSlab, buildTestWall } from "./helpers";

const buildZone = (id: string, use: ZoneNode["use"], at: Vec3Mm, target?: ZoneNode["target"]): ZoneNode => ({ id, kind: "zone", use, at, yaw: 0, size: [2400, 2600, 2400], ...(target ? { target } : {}) });
const DOOR: WallNode["openings"][number] = { id: "door", kind: "door", at: 0, width: 1400, height: 2200, sill: 0 };
const GROUND = buildTestSlab("ground", { size: [8000, 240, 20_000] });
const WALL = buildTestWall("wall", { size: [8000, 3000, 400], openings: [DOOR] });
const SOLID = buildTestWall("wall", { size: [8000, 3000, 400] });
const YARD: WorldNode[] = [GROUND, buildZone("in", "entrance", [0, 0, -6000]), buildZone("out", "exit", [0, 0, 6000])];
const LADDER: LadderNode = { id: "ladder", kind: "ladder", at: [0, 0, 5250], yaw: 0, size: [600, 3000, 200], material: "timber" };
const LOFT = buildTestSlab("loft", { at: [0, 3000, 7800], size: [6000, 240, 4000], level: "upper" });

function findChanges(before: WorldNode[], after: WorldNode[], heroes: RouteHero[] = []): RouteChange[] {
  const found: RouteChange[] = [];
  finishSteps(stepRouteChanges(buildDocument(before), buildDocument(after), heroes, (change) => void found.push(change)));
  return found;
}
const describeChanges = (changes: RouteChange[]) => changes.map((change) => (change.kind === "stranded" ? `stranded ${change.heroId}` : `${change.kind} ${change.target} ${change.key}`)).sort();

const stay = (id: string, at: Vec3Mm): RouteHero => ({ id, size: "MEDIUM", atBefore: at, atAfter: at });

it("той самий світ шляхів не міняє", () => expect(findChanges([...YARD, WALL], [...YARD, WALL])).toEqual([]));

it("замурували двері: зникає прохід і шлях до виходу, а герой по той бік лишається без проходу", () => {
  const changes = findChanges([...YARD, WALL], [...YARD, SOLID], [stay("inside", [0, 0, 5000]), stay("outside", [0, 0, -5000]), { ...stay("homeless", [0, 0, 5000]), atAfter: null }]);
  expect(describeChanges(changes)).toEqual(["lost passage wall:door", "lost place out", "stranded inside"]);
  expect(changes.find(({ kind }) => kind === "stranded")?.at).toEqual([0, 0, 5000]);
});

it("прорубали двері: зʼявляється прохід і шлях до виходу", () => {
  const changes = findChanges([...YARD, SOLID], [...YARD, WALL], [stay("inside", [0, 0, 5000])]);
  expect(describeChanges(changes)).toEqual(["gained passage wall:door", "gained place out"]);
  expect(changes.find((change) => change.kind === "gained" && change.target === "passage")).toMatchObject({ opening: "door", at: [0, 0, 0] });
});

it("двері на місці, але за ними поставили брилу — прохід теж зникає", () => {
  const block: WorldNode = { id: "block", kind: "block", at: [0, 0, 1200], yaw: 0, size: [8000, 2800, 1200], material: "ashlar", shape: "box" };
  expect(describeChanges(findChanges([...YARD, WALL], [...YARD, WALL, block]))).toEqual(["lost passage wall:door", "lost place out"]);
});

it("двері в короткій стіні, повз яку ходять поруч, — не втрата", () => {
  const short = (openings: WallNode["openings"]) => buildTestWall("wall", { size: [2400, 3000, 400], openings });
  expect(findChanges([...YARD, short([DOOR])], [...YARD, short([])])).toEqual([]);
});

it("далі за замурованими дверима — ще двері: до них теж уже не дійти", () => {
  const second = buildTestWall("second", { at: [0, 0, 3000], size: [8000, 3000, 400], openings: [DOOR, { ...DOOR, id: "window", kind: "window", at: 2500, sill: 1000, height: 1000 }] });
  expect(describeChanges(findChanges([...YARD, WALL, second], [...YARD, SOLID, second]))).toEqual(["lost passage second:door", "lost passage wall:door", "lost place out"]);
});

it("до хати з двох крил не дійти — про це один рядок, а не два", () => {
  const wings = [3000, 5400].map((z, at): ZoneNode => ({ ...buildZone(`wing-${at}`, "interior", [0, 0, z]), group: "Хата" }));
  expect(describeChanges(findChanges([...YARD, ...wings, WALL], [...YARD, ...wings, SOLID]))).toEqual(["lost passage wall:door", "lost place out", "lost place wing-0"]);
});

it("драбина веде на поверх: без неї поверх недосяжний, а прибрану драбину показує перелік прибраного", () => {
  expect(describeChanges(findChanges([...YARD, LOFT, LADDER], [...YARD, LOFT]))).toEqual(["lost place loft"]);
  expect(describeChanges(findChanges([...YARD, LOFT], [...YARD, LOFT, LADDER]))).toEqual(["gained passage ladder", "gained place loft"]);
});

it("за порталом своя місцевість: без його цілі зникає й вихід, що стоїть там", () => {
  const far = buildTestSlab("far", { at: [40_000, 0, 0], size: [8000, 240, 20_000] });
  const there = [far, buildZone("there", "note", [40_000, 0, -6000]), buildZone("far-out", "exit", [40_000, 0, 6000])];
  const portal = (target?: ZoneNode["target"]) => buildZone("portal", "portal", [0, 0, 0], target);
  expect(describeChanges(findChanges([...YARD, ...there, portal({ zone: "there" })], [...YARD, ...there, portal()]))).toEqual(["lost place far-out"]);
});

it("без входу порівнювати нема від чого: про це вже каже перевірка світу", () => {
  const rest = YARD.filter(({ id }) => id !== "in");
  expect(findChanges([...YARD, WALL], [...rest, SOLID])).toEqual([]);
});

it("рахує шматками, між якими редактор устигає намалювати кадр", () => {
  const steps = stepRouteChanges(buildDocument([...YARD, WALL]), buildDocument([...YARD, SOLID]), [], () => undefined);
  let count = 0;
  while (!steps.next().done) count += 1;
  expect(count).toBeGreaterThan(5);
});
