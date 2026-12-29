// @vitest-environment jsdom
import { Color, Group, Mesh, Scene, Vector3, type BufferAttribute } from "three";
import { expect, it } from "vitest";
import { ActorRing, type RingMark } from "@/components/games/world3d/actors/actor-ring";
import { EDGE, RingField } from "@/components/games/world3d/actors/ring-field";

const HOOP = EDGE * 2, SPOTS = HOOP * 2;
const CALM: RingMark = { isSelected: false, isTurn: false, isTarget: false };

function openField() {
  const scene = new Scene(), field = new RingField();
  scene.add(field);
  const stand = (x: number) => {
    const place = new Group();
    place.position.set(x, 0, 0);
    scene.add(place);
    const ring = new ActorRing(place, 1, "foe", field);
    ring.mark(CALM);
    return { place, ring };
  };
  const [floor, water] = field.children as Mesh[];
  const read = (sheet: Mesh, row: number, hoop: 0 | 1) => {
    scene.updateMatrixWorld();
    const spots = sheet.geometry.getAttribute("position") as BufferAttribute, colors = sheet.geometry.getAttribute("color") as BufferAttribute, first = row * SPOTS + hoop * HOOP;
    const at = Array.from({ length: HOOP }, (_, spoke) => new Vector3().fromBufferAttribute(spots, first + spoke));
    const middle = at.reduce((sum, spot) => sum.add(spot), new Vector3()).divideScalar(HOOP);
    return { at, x: Math.round(middle.x), reach: Math.max(...at.map((spot) => spot.x)) - Math.min(...at.map((spot) => spot.x)), color: `#${new Color(colors.getX(first), colors.getY(first), colors.getZ(first)).getHexString()}`, opacity: colors.getW(first) };
  };
  const countRows = (sheet: Mesh) => (sheet.visible ? sheet.geometry.drawRange.count / ((EDGE - 1) * 12) : 0);
  return { scene, field, floor, water, stand, read, countRows };
}

it("сто кілець на підлозі — один виклик", () => {
  const { field, floor, water, stand, countRows, read } = openField();
  for (let x = 0; x < 100; x += 1) stand(x * 3);
  expect(field.children.filter((sheet) => sheet.visible)).toEqual([floor]);
  expect([countRows(floor), countRows(water)]).toEqual([100, 0]);
  expect([0, 42, 99].map((row) => read(floor, row, 0).x)).toEqual([0, 126, 297]);
});

it("хід, ціль і вибір видно лише на своєму кільці", () => {
  const { floor, stand, read } = openField();
  const [first, second] = [stand(0), stand(9)];
  expect(read(floor, 0, 0)).toMatchObject({ color: "#e0604c", opacity: expect.closeTo(0.42) });
  expect(read(floor, 0, 1).reach).toBe(0);
  first.ring.mark({ ...CALM, isTurn: true });
  expect(read(floor, 0, 1)).toMatchObject({ color: "#fff0c4", reach: expect.closeTo(2.64) });
  expect(read(floor, 1, 1).reach).toBe(0);
  second.ring.mark({ ...CALM, isTarget: true });
  expect(read(floor, 1, 1)).toMatchObject({ color: "#ff8a66" });
  expect(read(floor, 1, 0).opacity).toBeCloseTo(0.95);
  first.ring.mark({ ...CALM, isSelected: true });
  expect(read(floor, 0, 0)).toMatchObject({ opacity: expect.closeTo(0.95), reach: expect.closeTo(2.26 * 1.06) });
  expect(read(floor, 0, 1).reach).toBe(0);
});

it("приховане кільце зникає й повертається разом зі своїм місцем", () => {
  const { floor, stand, read } = openField();
  const { place } = stand(4);
  expect(read(floor, 0, 0).reach).toBeCloseTo(2.26);
  place.visible = false;
  expect(read(floor, 0, 0).reach).toBe(0);
  place.visible = true;
  place.position.x = 6;
  expect(read(floor, 0, 0)).toMatchObject({ x: 6, reach: expect.closeTo(2.26) });
});

it("лягає на землю, а край над порожнечею висить між сусідніми", () => {
  const { floor, stand, read } = openField();
  const { ring } = stand(0);
  ring.drape(new Vector3(), (x) => (x > 1 ? null : x < 0 ? 0.5 : 0));
  const { at } = read(floor, 0, 0);
  const near = (x: number, z: number) => at.reduce((best, spot) => (Math.hypot(spot.x - x, spot.z - z) < Math.hypot(best.x - x, best.z - z) ? spot : best));
  expect(near(-1, 0.1).y).toBeCloseTo(0.535);
  expect(near(1.05, 0).y).toBeCloseTo(0.035);
  ring.drape(null, () => 9);
  expect(new Set(read(floor, 0, 0).at.map(({ y }) => y.toFixed(3)))).toEqual(new Set(["0.035"]));
});

it("на воді кільце переходить у шар поверх неї й назад", () => {
  const { floor, water, stand, read, countRows } = openField();
  const [first] = [stand(0), stand(8)];
  first.ring.float(true);
  expect([countRows(floor), countRows(water)]).toEqual([1, 1]);
  expect(water.renderOrder).toBeGreaterThan(floor.renderOrder);
  expect([read(floor, 0, 0).x, read(water, 0, 0).x]).toEqual([8, 0]);
  first.ring.float(false);
  expect([countRows(floor), countRows(water)]).toEqual([2, 0]);
});

it("прибране кільце звільняє рядок, решта лишається на місцях; після останнього нічого не малюється", () => {
  const { floor, stand, read, countRows } = openField();
  const [first, second, third] = [stand(0), stand(5), stand(10)];
  read(floor, 0, 0);
  first.ring.dispose();
  expect(countRows(floor)).toBe(2);
  expect([0, 1].map((row) => read(floor, row, 0).x).sort((a, b) => a - b)).toEqual([5, 10]);
  second.ring.dispose();
  third.ring.dispose();
  expect(floor.visible).toBe(false);
});

it("нерухомі кільця відеокарті не перезаписуємо", () => {
  const { scene, floor, stand } = openField();
  const { place } = stand(0);
  stand(5);
  scene.updateMatrixWorld();
  const spots = floor.geometry.getAttribute("position") as BufferAttribute, { version } = spots;
  scene.updateMatrixWorld();
  expect(spots.version).toBe(version);
  spots.clearUpdateRanges();
  place.position.x = 1;
  scene.updateMatrixWorld();
  expect(spots.updateRanges).toEqual([{ start: 0, count: SPOTS * 3 }]);
});
