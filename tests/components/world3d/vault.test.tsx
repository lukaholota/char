import { DoubleSide, FrontSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { drawRoof, findRoofSite } from "@/components/games/world3d/build-roofs";
import { drawVault, findVaultColumns, isSeatedOnWalls } from "@/components/games/world3d/draw-vault";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { listNeighbours } from "@/components/games/world3d/wall-site";
import { buildRoom } from "@/rules/world3d/edit/building";
import { buildRoofOver } from "@/rules/world3d/edit/roofs";
import type { PropNode, RoofNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import { rotateFlat, toRadians } from "@/rules/world3d/units";
import { createIds } from "../../rules/world3d/edit/helpers";

const buildVault = (size: RoofNode["size"]) => {
  const writer = new MeshWriter();
  drawVault(writer, { id: "vault", kind: "roof", at: [3000, 2700, -1000], yaw: 0, size, shape: "vault", material: "slate" });
  return new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
};

const SLOPES = [[0, -1, 0], [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1]].map(([x, y, z]) => new Vector3(x, y, z).normalize());

const SIDE = 14;
/// Промені з неба на всю площу з напуском: яка частка найперше бачить виворіт каменю.
function findHoleShare(vault: Mesh, [width, , depth]: RoofNode["size"]) {
  const step = (width / 1000 / 12) * (20 / SIDE);
  const hits = SLOPES.flatMap((slope) => Array.from({ length: SIDE * SIDE }, (_, index) => {
    const at = new Vector3(((index % SIDE) - (SIDE - 1) / 2) * step, 2.3, (Math.floor(index / SIDE) - (SIDE - 1) / 2) * step * (depth / width));
    const [hit] = new Raycaster(at.addScaledVector(slope, -20), slope).intersectObject(vault);
    return hit ? hit.face!.normal.dot(slope) > 0 : null;
  })).filter((isBack) => isBack !== null);
  expect(hits.length).toBeGreaterThan(250);
  return hits.filter(Boolean).length / hits.length;
}

describe("дах крила", () => {
  it("вітрові дошки стоять лише на справжніх торцях", () => {
    const outline: [number, number][] = [[0, 0], [12_000, 0], [12_000, 11_000], [7000, 11_000], [7000, 6000], [0, 6000]];
    const walls = buildRoom(buildWorldFromTemplate("empty"), { outline, y: 0, walls: { height: 3000, thickness: 300, material: "plaster" }, floor: null, name: "Дім", group: "Дім" }, createIds()).put!;
    const roofs = buildRoofOver(walls, "Дім", { shape: "gable", material: "shingle", rise: 2700, overhang: 600 }, createIds())!.put!.filter((node): node is RoofNode => node.kind === "roof");
    expect(roofs.map((roof) => findRoofSite(roof, listNeighbours([...walls, ...roofs])).seams.length)).toEqual([0, 1, 2]);
  });
});

describe("кут звису крила", () => {
  type Outline = [number, number][];
  const L_SHAPE: Outline = [[0, 0], [12_000, 0], [12_000, 11_000], [7000, 11_000], [7000, 6000], [0, 6000]];
  /// Стіна крила за 400 мм від торця головної частини: звис торця ще сягає за неї.
  const STEPPED: Outline = L_SHAPE.map(([x, z]) => [x === 12_000 && z > 0 ? 11_600 : x, z]);
  STEPPED.splice(2, 1, [12_000, 6000], [11_600, 6000], [11_600, 11_000]);
  const flip = (outline: Outline): Outline => outline.map(([x, z]): [number, number] => [-x, z]).reverse();
  const turn = (outline: Outline): Outline => outline.map(([x, z]): [number, number] => [z, -x]);
  const OVERHANG = 0.6;

  const draw = (roof: RoofNode, roofs: readonly RoofNode[]) => {
    const writer = new MeshWriter();
    writer.at(roof.at[0] / 1000, roof.at[1] / 1000, roof.at[2] / 1000, () => drawRoof(writer, roof, findRoofSite(roof, { covers: roofs, walls: [] })), toRadians(roof.yaw));
    return new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
  };
  /// Кінець крила 1 — той, що під головним дахом; надвірний лишається цілим.
  const listCuts = (roofs: readonly RoofNode[]) => roofs.map((roof) => findRoofSite(roof, { covers: roofs, walls: [] }).corners.map(({ end, reach }) => [end, reach]));
  const countAbove = (roof: Mesh, x: number, z: number) => new Raycaster(new Vector3(x, 0, z), new Vector3(0, 1, 0)).intersectObject(roof).length;

  /// Квадрат за рогом дому: далі від торця, ніж від довгої стіни, — крило там нижче за головний дах, і його бути не має. По другий бік діагоналі крило накриває.
  it.each([["як є", L_SHAPE], ["дзеркально", flip(L_SHAPE)], ["повернуто", turn(L_SHAPE)], ["повернуто дзеркально", turn(flip(L_SHAPE))]].flatMap(([name, outline]) => (["shingle", "thatch"] as const).map((material) => [name as string, material, outline as Outline] as const)))("%s, %s: не звисає з-під головного даху", (_, material, outline) => {
    const walls = buildRoom(buildWorldFromTemplate("empty"), { outline, y: 0, walls: { height: 3000, thickness: 300, material: "plaster" }, floor: null, name: "Дім", group: "Дім" }, createIds()).put!;
    const roofs = buildRoofOver(walls, "Дім", { shape: "gable", material, rise: 2700, overhang: OVERHANG * 1000 }, createIds())!.put!.filter((node): node is RoofNode => node.kind === "roof");
    const [main, wing] = roofs;
    const away = rotateFlat(wing.at[0] - main.at[0], wing.at[2] - main.at[2], -main.yaw);
    const drawn = draw(wing, roofs);
    const probe = (out: number, down: number) => {
      const spot = rotateFlat(Math.sign(away.x) * (main.size[0] / 2000 - OVERHANG + out), Math.sign(away.z) * (main.size[2] / 2000 - OVERHANG + down), main.yaw);
      return countAbove(drawn, main.at[0] / 1000 + spot.x, main.at[2] / 1000 + spot.z);
    };
    const cells = Array.from({ length: 100 }, (_, index) => [((index % 10) + 0.5) * 0.06, (Math.floor(index / 10) + 0.5) * 0.06]);
    expect(cells.filter(([out, down]) => out > down + 0.15 && probe(out, down) > 0)).toEqual([]);
    expect(cells.filter(([out, down]) => down > out + 0.1 && probe(out, down) === 0)).toEqual([]);
  });

  it("крило з уступом 400 мм теж зрізане", () => {
    const walls = buildRoom(buildWorldFromTemplate("empty"), { outline: STEPPED, y: 0, walls: { height: 3000, thickness: 300, material: "plaster" }, floor: null, name: "Дім", group: "Дім" }, createIds()).put!;
    const edits = buildRoofOver(walls, "Дім", { shape: "gable", material: "shingle", rise: 2700, overhang: 600 }, createIds());
    const roofs = edits?.put?.filter((node): node is RoofNode => node.kind === "roof") ?? [];
    expect(listCuts(roofs)).toEqual([[], [[1, 600], [1, 600]], [[1, 3350], [1, 3350]]]);
  });

  it.each([[-1, -1], [-1, 1], [1, -1], [1, 1]])("зрізає лише названий кут: торець %i, схил %i", (end, side) => {
    const roof: RoofNode = { id: "wing", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [6000, 2700, 6000], shape: "gable", material: "shingle" };
    const writer = new MeshWriter();
    drawRoof(writer, roof, { isOnWalls: false, seams: [], corners: [{ end, side, reach: 600 }], valleys: [], joints: [] });
    const drawn = new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
    const bare = [[-1, -1], [-1, 1], [1, -1], [1, 1]].filter(([x, z]) => new Raycaster(new Vector3(x * 2.9, -9, z * 2.8), new Vector3(0, 1, 0)).intersectObject(drawn).length === 0);
    expect(bare).toEqual([[end, side]]);
  });

  it("крило посеред довгої стіни зрізане лише там, де заходить під головний дах", () => {
    const outline: Outline = [[0, 0], [14_000, 0], [14_000, 6000], [9500, 6000], [9500, 10_000], [4500, 10_000], [4500, 6000], [0, 6000]];
    const walls = buildRoom(buildWorldFromTemplate("empty"), { outline, y: 0, walls: { height: 3000, thickness: 300, material: "plaster" }, floor: null, name: "Дім", group: "Дім" }, createIds()).put!;
    const roofs = buildRoofOver(walls, "Дім", { shape: "gable", material: "shingle", rise: 2700, overhang: 600 }, createIds())!.put!.filter((node): node is RoofNode => node.kind === "roof");
    expect(roofs).toHaveLength(2);
    expect(listCuts(roofs)).toEqual([[], [[1, 3750], [1, 3750]]]);
  });
});

describe("дах на стінах", () => {
  const [TOP, OVERHANG] = [3, 600];
  /// Спід дощок просто над лицем стіни: між ним і стіною не має світитися небо, але й тонути в стіні дах не мусить.
  it.each<[RoofNode["shape"], number]>([["gable", 900], ["gable", 2700], ["gable", 4500], ["hip", 2700], ["shed", 1800]])("%s, підйом %i мм: сідає на стіну без щілини", (shape, rise) => {
    const outline: [number, number][] = [[0, 0], [8000, 0], [8000, 6000], [0, 6000]];
    const walls = buildRoom(buildWorldFromTemplate("empty"), { outline, y: 0, walls: { height: TOP * 1000, thickness: 300, material: "fieldstone" }, floor: null, name: "Дім", group: "Дім" }, createIds()).put!;
    const nodes = buildRoofOver(walls, "Дім", { shape, material: "shingle", rise, overhang: OVERHANG }, createIds())!.put!;
    const roof = nodes.find((node): node is RoofNode => node.kind === "roof")!;
    const writer = new MeshWriter();
    drawRoof(writer, roof);
    const drawn = new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
    const findUnderside = (x: number, z: number) => roof.at[1] / 1000 + new Raycaster(new Vector3(x, -1.5, z), new Vector3(0, 1, 0)).intersectObject(drawn)[0].point.y;
    const [halfRidge, face] = [roof.size[0] / 2000 - OVERHANG / 1000, roof.size[2] / 2000 - OVERHANG / 1000];
    const alongEaves = Array.from({ length: 40 }, (_, index) => findUnderside(((index + 0.5) / 20 - 1) * (halfRidge - 0.1), -face));
    expect(Math.max(...alongEaves)).toBeLessThanOrEqual(TOP);
    expect(Math.max(...alongEaves)).toBeGreaterThan(TOP - 0.06);
    const gable = Math.max(0, ...nodes.map((node) => (node.kind === "wall" ? node.gable ?? 0 : 0))) / 1000;
    if (shape === "gable") expect(Math.max(...[-0.7, -0.4, 0.4, 0.7].map((share) => findUnderside(halfRidge, share * face) - gable * (1 - Math.abs(share))))).toBeLessThanOrEqual(TOP);
  });
});

describe("склепіння", () => {
  /// Кілька променів губляться у складках рогу; щілина по краю дає третину.
  it.each([[[9000, 2700, 6000]], [[3000, 2000, 3000]]] as [RoofNode["size"]][])("згори без щілини по краю: %j", (size) => {
    expect(findHoleShare(buildVault(size), size)).toBeLessThan(0.02);
  });

  const isVault = (node: WorldNode): node is RoofNode => node.kind === "roof" && node.shape === "vault";
  const isWall = (node: WorldNode): node is WallNode => node.kind === "wall";

  /// Око посеред зали дивиться просто над верхом стіни: камінь має бути раніше за небо.
  it.each([[6000, 5000, 0], [9000, 4000, 35], [3048, 3048, 0]])("кімната %i×%i, поворот %i°: над стіною нема неба на всьому контурі", (width, depth, yaw) => {
    const turn = (x: number, z: number): [number, number] => [Math.round(x * Math.cos(toRadians(yaw)) + z * Math.sin(toRadians(yaw))), Math.round(z * Math.cos(toRadians(yaw)) - x * Math.sin(toRadians(yaw)))];
    const outline = [turn(-width / 2, -depth / 2), turn(width / 2, -depth / 2), turn(width / 2, depth / 2), turn(-width / 2, depth / 2)];
    const walls = buildRoom(buildWorldFromTemplate("empty"), { outline, y: 0, walls: { height: 3000, thickness: 300, material: "rock" }, floor: "rock", name: "Зала", group: "Зала" }, createIds()).put!;
    const vault = buildRoofOver(walls, "Зала", { shape: "vault", material: "rock", rise: 2400, overhang: 600 }, createIds())!.put!.find(isVault)!;
    const writer = new MeshWriter();
    drawRoof(writer, vault, findRoofSite(vault, listNeighbours(walls)));
    const drawn = new Mesh(writer.build(), new MeshBasicMaterial({ side: FrontSide }));
    const [halfX, halfZ] = [vault.size[0] / 2000, vault.size[2] / 2000];
    const eye = new Vector3(0, -1.4, 0);
    const open = Array.from({ length: 240 }, (_, index) => {
      const [side, along] = [Math.floor(index / 60), ((index % 60) + 0.5) / 30 - 1];
      return side < 2 ? [along * halfX, (side ? 1 : -1) * halfZ] : [(side === 2 ? 1 : -1) * halfX, along * halfZ];
    }).flatMap(([x, z]) => [0.01, 0.08, 0.16, 0.24].flatMap((up) => {
      const way = new Vector3(x, up, z).sub(eye);
      const [hit] = new Raycaster(eye, way.clone().normalize(), 0, way.length() + 0.8).intersectObject(drawn);
      return hit ? [] : [[x, z, up]];
    }));
    expect(open).toEqual([]);
  });

  it("печери з рельєфу лишаються без поділу: їхній край тоне в скелі", () => {
    const { nodes } = buildSaltWorld();
    expect(nodes.filter(isVault).length).toBeGreaterThan(3);
    expect(nodes.filter(isVault).filter((vault) => isSeatedOnWalls(vault, nodes.filter(isWall)))).toEqual([]);
  });
});

describe("колона під склепінням", () => {
  const vault: RoofNode = { id: "vault", kind: "roof", at: [3000, 5000, -1000], yaw: 40, size: [20_000, 3000, 16_000], shape: "vault", material: "rock" };
  const column = (at: PropNode["at"], scale = 1): PropNode => ({ id: "column", kind: "prop", model: "caveColumn", at, yaw: 0, scale });
  const draw = (columns: ReturnType<typeof findVaultColumns>) => {
    const writer = new MeshWriter();
    drawVault(writer, vault, false, columns);
    return new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
  };

  it.each([[[4000, 0, 1000], 1], [[7000, 0, -4000], 1.4]] as [PropNode["at"], number][])("зростається зі стелею без просвіту: %j", (at, scale) => {
    const [found] = findVaultColumns(vault, [column(at, scale)]);
    const mesh = draw([found]);
    const bare = draw([]);
    expect([...mesh.geometry.getAttribute("position").array].every(Number.isFinite)).toBe(true);
    const ceiling = new Raycaster(new Vector3(found.x, found.top, found.z), new Vector3(0, 1, 0)).intersectObject(bare)[0].point.y;
    const open = Array.from({ length: 12 }, (_, step) => found.top - 0.02 + (step / 11) * (ceiling - found.top - 0.1)).flatMap((y) => Array.from({ length: 8 }, (_, turn) => {
      const way = new Vector3(Math.sin(turn * Math.PI / 4), 0, Math.cos(turn * Math.PI / 4));
      const from = new Vector3(found.x, y, found.z).addScaledVector(way, -4);
      return new Raycaster(from, way, 0, 4).intersectObject(mesh).length ? [] : [[y, turn]];
    }).flat());
    expect(open).toEqual([]);
  });

  it("поза склепінням, над ним і під чужим дахом натіку нема", () => {
    expect(findVaultColumns(vault, [column([3000, 0, 12_000]), column([3000, 9000, -1000])])).toEqual([]);
    expect(findVaultColumns({ ...vault, shape: "gable" }, [column([4000, 0, 1000])])).toEqual([]);
  });
});
