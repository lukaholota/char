import { Mesh, Scene, type BufferGeometry, type MeshBasicMaterial } from "three";
import { expect, it } from "vitest";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { openPassageMarks } from "@/components/games/world3d/staging/passage-marks";
import { EMPTY_RUNTIME, type WorldDocument, type WorldNode, type WorldRuntime, type ZoneNode, type ZoneUse } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const buildZone = (use: ZoneUse, rest: Partial<ZoneNode> = {}): ZoneNode => ({ id: use, kind: "zone", at: [0, 0, 0], yaw: 0, size: [2000, 2500, 3000], use, ...rest });
const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [20000, 300, 20000], material: "planks", holes: [] };

function openMarks(myRole: "GM" | "PLAYER", isPointHidden: (at: Vec3Mm) => boolean = () => false) {
  const scene = new Scene();
  const stage = { scene, cutaway: { isPointHidden }, space: buildWorldSpace([floor]) };
  const marks = openPassageMarks({ stage, wake: () => {}, readView: () => ({ myRole }) } as unknown as WorldContext);
  const show = (nodes: readonly WorldNode[], runtime: WorldRuntime = EMPTY_RUNTIME) => {
    const whole = { settings: { levels: [] }, nodes: [floor, ...nodes] } as unknown as WorldDocument;
    const { document, runtime: known } = myRole === "GM" ? { document: whole, runtime } : projectWorldForPlayer(whole, runtime);
    stage.space = buildWorldSpace(document.nodes, known);
    marks.showWorld?.({ runtime: known } as unknown as WorldSnapshot, document);
    shown.document = document;
    return marks.update?.(0);
  };
  const shown: { document?: WorldDocument } = {};
  /// Хтось ступив крок: новий знімок, той самий світ.
  const step = () => {
    marks.showWorld?.({ runtime: EMPTY_RUNTIME } as unknown as WorldSnapshot, shown.document!);
    return marks.update?.(0);
  };
  const listDrawn = () => scene.children.filter((child): child is Mesh<BufferGeometry, MeshBasicMaterial> => child instanceof Mesh && child.visible);
  const countPieces = () => listDrawn().reduce((sum, { geometry }) => sum + geometry.getAttribute("position").count / 4, 0);
  return { scene, marks, show, step, listDrawn, countPieces };
}
const sprung: WorldRuntime = { ...EMPTY_RUNTIME, traps: { trap: { state: "sprung" } } };

it("гравець бачить портал, спуск, вихід і пастку, що спрацювала; решту зон — ні", () => {
  const { show, listDrawn } = openMarks("PLAYER");
  show([buildZone("portal"), buildZone("descent"), buildZone("exit"), buildZone("trap"), buildZone("difficult"), buildZone("note")], sprung);
  expect(listDrawn()).toHaveLength(4);
});

it("заряджена пастка й таємний портал гравцеві не малюються, доки їх не відкриють", () => {
  const { show, listDrawn } = openMarks("PLAYER");
  const nodes = [buildZone("trap"), buildZone("portal", { isSecret: true })];
  show(nodes);
  expect(listDrawn()).toHaveLength(0);
  for (const state of ["waiting", "missed"] as const) {
    show(nodes, { ...EMPTY_RUNTIME, traps: { trap: { state } } });
    expect(listDrawn()).toHaveLength(0);
  }
  show(nodes, { ...sprung, revealed: ["portal"] });
  expect(listDrawn()).toHaveLength(2);
});

it("майстер бачить заряджену пастку пунктиром, а показану — суцільною, як гравці", () => {
  const [gm, player] = [openMarks("GM"), openMarks("PLAYER")];
  gm.show([buildZone("trap")]);
  const dashed = gm.countPieces();
  gm.show([buildZone("trap")], sprung);
  player.show([buildZone("trap")], sprung);
  expect(dashed).toBeGreaterThan(0);
  expect(gm.countPieces()).toBeGreaterThan(dashed);
  expect(player.countPieces()).toBe(gm.countPieces());
});

it("обвід лежить на опорі всередині зони й повертається разом із нею", () => {
  const step: WorldNode = { ...floor, id: "step", at: [0, 400, 0], size: [20000, 400, 1000] } as WorldNode;
  const { show, listDrawn } = openMarks("PLAYER");
  show([buildZone("exit", { yaw: 90 }), step]);
  const { geometry } = listDrawn()[0];
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  expect([min.x, max.x, min.z, max.z].map((value) => Math.round(value * 100) / 100)).toEqual([-1.5, 1.5, -1, 1]);
  expect([min.y, max.y].map((value) => Math.round(value * 100) / 100)).toEqual([0.04, 0.44]);
});

it("усі зони одного виду — один виклик малювання, спокій нічого не перебудовує, а трикутники дивляться вгору", () => {
  const { show, step, marks, listDrawn } = openMarks("PLAYER");
  expect(show([buildZone("portal"), buildZone("portal", { id: "second", at: [5000, 0, 0] })])).toBe(true);
  expect(listDrawn()).toHaveLength(1);
  const [{ geometry }] = listDrawn();
  expect([marks.update?.(0), step()]).toEqual([false, false]);
  expect(listDrawn()[0].geometry).toBe(geometry);
  const [position, index] = [geometry.getAttribute("position"), geometry.index!];
  for (let corner = 0; corner < index.count; corner += 3) {
    const [a, b, c] = [0, 1, 2].map((shift) => index.getX(corner + shift));
    const cross = (position.getZ(b) - position.getZ(a)) * (position.getX(c) - position.getX(a)) - (position.getX(b) - position.getX(a)) * (position.getZ(c) - position.getZ(a));
    expect(cross).toBeGreaterThan(0);
  }
});

it("на зрізаному поверсі позначки немає, а після прибирання сцена порожня", () => {
  const hidden = { value: false };
  const { show, marks, listDrawn, scene } = openMarks("PLAYER", () => hidden.value);
  show([buildZone("portal")]);
  hidden.value = true;
  expect(marks.update?.(0)).toBe(true);
  expect(listDrawn()).toHaveLength(0);
  marks.dispose();
  expect(scene.children).toHaveLength(0);
});
