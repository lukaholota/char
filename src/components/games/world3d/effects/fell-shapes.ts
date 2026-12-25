import { BoxGeometry, type BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bendPoints, FELL_FROM, mark, PARTS, shapeBelt, shapeCape, shapeHand, shapeHood, shapeLock, shapeRobe, shapeSleeve, shapeSpirits, shapeWing, type Part } from "./spirit-shapes";

const BAT_BONE = [[0.05, 1.22, -0.12], [0.34, 1.72, -0.24], [0.62, 2.2, -0.3], [1.02, 2.08, -0.42], [1.36, 1.6, -0.56]] as const;
const HOOD_SIZE = [0.142, 0.18, 0.17] as const;

/// Усі постаті духів одним тілом: до світлих додано рогатого біса й женця для темного бога.
export const shapeAllSpirits = () => mergeGeometries([shapeSpirits(), ...[shapeFiend(), shapeReaper()].flatMap((parts, kind) => parts.map(([part, shape]) => mark(shape, FELL_FROM + kind, PARTS[part])))])!;

function shapeFiend(): [Part, BufferGeometry][] {
  const sides = [1, -1].flatMap((side): [Part, BufferGeometry][] => [
    ["cloth", shapeSleeve([[0.16, 1.25, 0], [0.32, 1.1, 0.08], [0.38, 1.12, 0.26], [0.34, 1.22, 0.42]], side, 0.36)],
    ["horn", placeHand(shapeHand(side), side)], ["horn", placeHand(shapeClaws(), side)],
    ["horn", shapeLock([[side * 0.06, 1.65, 0.06], [side * 0.15, 1.72, 0.05], [side * 0.215, 1.83, -0.02], [side * 0.19, 1.95, -0.09], [side * 0.11, 2.02, -0.05]], 0.036)],
    ["membrane", shapeWing(side, BAT_BONE)], ["membrane", shapeWingArm(side)],
  ]);
  return [["cloth", shapeRobe(1.1)], ["hair", shapeBelt(1.1)], ["hood", shapeCape()], ["hood", shapeHood(0.8, HOOD_SIZE, 0.03)], ...shapeDarkFace(0.036, 0.014), ...sides];
}

function shapeReaper(): [Part, BufferGeometry][] {
  const shaft = new TubeGeometry(new CatmullRomCurve3([new Vector3(0.27, 0.34, 0.36), new Vector3(0.31, 1.0, 0.345), new Vector3(0.34, 1.55, 0.31), new Vector3(0.38, 2.12, 0.27)]), 24, 0.0155, 8);
  const grips = [[0.325, 1.3, 0.327], [0.308, 0.98, 0.345]].map(([x, y, z]): [Part, BufferGeometry] => ["horn", shapeGrip().translate(x, y, z)]);
  return [["cloth", shapeRobe(1.16)], ["hood", shapeCape()], ["hood", shapeHood(0.72, HOOD_SIZE, 0.075)], ...shapeDarkFace(0.028, 0.0095), ["horn", shaft], ["horn", shapeScythe()], ...grips,
    ["cloth", shapeSleeve([[0.16, 1.25, 0], [0.31, 1.12, 0.06], [0.34, 1.18, 0.2], [0.325, 1.29, 0.3]], 1, 0.34)],
    ["cloth", shapeSleeve([[-0.16, 1.25, 0], [-0.2, 1.02, 0.14], [0.03, 0.93, 0.29], [0.27, 0.97, 0.335]], 1, 0.34)]];
}

/// Замість обличчя під каптуром порожнеча й два вогники.
const shapeDarkFace = (apart: number, size: number): [Part, BufferGeometry][] => [
  ["void", new SphereGeometry(1, 20, 14).scale(0.112, 0.145, 0.105).translate(0, 1.545, 0.015)],
  ...[1, -1].map((side): [Part, BufferGeometry] => ["eye", new SphereGeometry(size, 10, 8).scale(1.35, 0.72, 1).rotateZ(side * 0.32).translate(side * apart, 1.56, 0.119)]),
];

const placeHand = (hand: BufferGeometry, side: number) => hand.scale(1.25, 1.3, 1.25).rotateX(0.95).rotateZ(side * -0.2).translate(side * 0.335, 1.24, 0.44);

const shapeClaws = () => mergeGeometries([-1.5, -0.5, 0.5, 1.5].map((place) => new ConeGeometry(0.0095, 0.062, 6).rotateX(0.25).translate(0, 0.122, 0.006).rotateZ(-place * 0.13).translate(place * 0.0175, 0.036, 0)))!;

/// Кістка вздовж переднього краю перетинки: нульове v лишає її суцільною, а помах несе разом із крилом.
function shapeWingArm(side: number): BufferGeometry {
  const arm = shapeWing(side, BAT_BONE, 0.03);
  const claw = new ConeGeometry(0.022, 0.15, 7).rotateZ(side * -0.3).translate(side * 0.5, 2.06, -0.3).deleteAttribute("normal");
  const shape = mergeGeometries([arm, claw])!;
  const { uv } = shape.attributes;
  for (let index = 0; index < uv.count; index += 1) uv.setY(index, 0);
  return shape;
}

const shapeGrip = () => mergeGeometries([new CylinderGeometry(0.028, 0.026, 0.075, 10), ...[-1.5, -0.5, 0.5, 1.5].map((place) => new TorusGeometry(0.029, 0.0095, 6, 14).rotateX(Math.PI / 2 + 0.12).translate(0, place * 0.021, 0))])!;

/// Лезо коси: широке при держаку, загнуте донизу, з тонким внутрішнім краєм.
function shapeScythe(): BufferGeometry {
  const blade = new BoxGeometry(1, 1, 1, 28, 4, 1);
  const spine = new CatmullRomCurve3([new Vector3(0.42, 2.08, 0.27), new Vector3(0.12, 2.24, 0.29), new Vector3(-0.24, 2.16, 0.32), new Vector3(-0.52, 1.86, 0.35)]);
  bendPoints(blade, (point) => {
    const along = point.x + 0.5;
    const down = 0.5 - point.y;
    const middle = spine.getPointAt(along);
    const wide = 0.15 * (1 - along) ** 0.65;
    point.set(middle.x - down * wide * 0.25, middle.y - down * wide, middle.z + point.z * 0.02 * (1 - down * 0.85));
  });
  return blade;
}
