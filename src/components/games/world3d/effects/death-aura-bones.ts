import { BufferAttribute, BufferGeometry, CircleGeometry, Euler, LatheGeometry, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createDice } from "../mesh-writer";

const BONE = 0, EMBER = 2;

export type BoneCounts = { skulls: number; bones: number; ribs: number; bits: number; claws: number };

/// Уся купа — одна сітка: кожна кістка несе в вершинах свою смугу течії, мить виринання й вдачу, а рухає їх уже шейдер.
export function buildBoneHeap({ skulls, bones, ribs, bits, claws }: BoneCounts) {
  const dice = createDice(1313);
  const kinds = [
    { total: skulls, shape: buildSkull, smallest: 0.85, spread: 0.7 }, { total: bones, shape: buildLongBone, smallest: 0.65, spread: 0.65 },
    { total: ribs, shape: buildRibs, smallest: 0.55, spread: 0.35 }, { total: bits, shape: buildBit, smallest: 0.75, spread: 0.9 },
    { total: claws, shape: buildClaw, smallest: 0.95, spread: 0.6 },
  ];
  const shapes = kinds.flatMap(({ total, shape, smallest, spread }) => Array.from({ length: total }, (_, index) => {
    const size = smallest + dice.roll() * spread;
    const geometry = shape(index).scale(size, size, size);
    mark(geometry, "aHome", [dice.roll() * 2 - 1, (index + dice.roll()) / total, shape === buildSkull ? 1 : shape === buildClaw ? 2 : 0]);
    mark(geometry, "aDice", [dice.roll(), dice.roll(), dice.roll(), dice.roll()]);
    return geometry;
  }));
  const heap = mergeGeometries(shapes)!;
  shapes.forEach((shape) => shape.dispose());
  return heap;
}

/// Справжній череп розміром із голову: мозкова коробка, рельєфне обличчя з надбрів'ям, вилицями й глибокими очницями, нижня щелепа.
function buildSkull() {
  const cranium = paint(flattenFront(new SphereGeometry(1, 11, 8).scale(0.069, 0.066, 0.088).translate(0, 0.022, -0.012)), BONE);
  const jaw = paint(new TorusGeometry(0.034, 0.008, 4, 9, Math.PI).rotateX(Math.PI / 2).scale(1, 1.5, 1.15).translate(0, -0.098, 0.026), BONE);
  const embers = [-0.029, 0.029].map((side) => paint(new CircleGeometry(0.0036, 5).translate(side, -0.003, 0.026), EMBER));
  return join([cranium, buildFace(), jaw, ...embers]);
}

const FACE_WIDTHS = [[-0.09, 0.025], [-0.068, 0.033], [-0.047, 0.038], [-0.024, 0.065], [0.02, 0.066], [0.057, 0.048]];

function buildFace() {
  const face = new PlaneGeometry(2, 1, 13, 18);
  const spots = face.getAttribute("position") as BufferAttribute;
  const darkness = new Float32Array(spots.count);
  for (let index = 0; index < spots.count; index += 1) {
    const u = spots.getX(index), y = -0.09 + (spots.getY(index) + 0.5) * 0.147;
    const x = u * findFaceWidth(y), side = Math.abs(x);
    const socket = Math.hypot((side - 0.029) / 0.024, (y + 0.001 - (side - 0.029) * 0.2) / 0.02);
    const isNose = y > -0.046 && y < -0.016 && side < (0.012 * (-0.014 - y)) / 0.03;
    const isMouth = y > -0.084 && y < -0.064 && side < 0.027;
    const brow = 0.018 * findBump(y - 0.022, 0.009) * (1 - 0.4 * findBump(x, 0.012));
    const cheek = 0.015 * findBump(side - 0.049, 0.012) * findBump(y + 0.029, 0.011) - 0.016 * findBump(side - 0.036, 0.013) * findBump(y + 0.053, 0.012);
    const hollow = 0.043 * (1 - smooth(0.6, 1.15, socket)) + (isNose ? 0.022 : 0);
    spots.setXYZ(index, x, y, 0.074 - 0.048 * u * u - 0.045 * smooth(0.026, 0.057, y) + brow + cheek - hollow);
    darkness[index] = Math.max(1 - smooth(0.85, 1.15, socket), isNose ? 1 : 0, isMouth ? findToothGap(x, y) : 0);
  }
  face.computeVertexNormals();
  face.setAttribute("aPaint", new BufferAttribute(darkness, 1));
  face.deleteAttribute("uv");
  return face;
}

/// Під обличчям коробка пласка: інакше вона випирає крізь очниці й череп стає плямистою кулькою.
function flattenFront(cranium: SphereGeometry) {
  const spots = cranium.getAttribute("position") as BufferAttribute;
  for (let index = 0; index < spots.count; index += 1) spots.setZ(index, Math.min(spots.getZ(index), 0.008 + 0.078 * smooth(0.028, 0.06, spots.getY(index))));
  cranium.computeVertexNormals();
  return cranium;
}

function findFaceWidth(y: number) {
  const next = Math.max(1, FACE_WIDTHS.findIndex(([at]) => at >= y));
  const [[from, narrow], [to, wide]] = [FACE_WIDTHS[next - 1], FACE_WIDTHS[next]];
  return narrow + (wide - narrow) * ((y - from) / (to - from));
}

const findBump = (away: number, width: number) => Math.exp(-((away / width) ** 2));
const findToothGap = (x: number, y: number) => (Math.abs(y + 0.074) < 0.004 ? 1 : Math.cos(x * 640) > 0.5 ? 0.75 : 0);
const smooth = (from: number, to: number, at: number) => {
  const share = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/// Стегнова кістка: тонке ледь вигнуте тіло, головка на шийці з одного краю й два виростки з другого.
function buildLongBone() {
  const outline = [[0, -0.17], [0.022, -0.158], [0.013, -0.128], [0.0078, -0.04], [0.008, 0.07], [0.015, 0.14], [0.018, 0.156], [0, 0.17]];
  const shaft = new LatheGeometry(outline.map(([out, up]) => new Vector2(out, up)), 5);
  const spots = shaft.getAttribute("position") as BufferAttribute;
  for (let index = 0; index < spots.count; index += 1) {
    const along = spots.getY(index);
    spots.setX(index, spots.getX(index) + 0.016 * (along / 0.17) ** 2 + (along > 0.13 ? (along - 0.13) * 0.55 : 0));
  }
  shaft.computeVertexNormals();
  return join([paint(shaft.rotateZ(Math.PI / 2), BONE)]);
}

function buildRibs() {
  const arches = [-0.075, -0.025, 0.025, 0.075].map((along, index) => paint(new TorusGeometry(0.12 - Math.abs(index - 1.5) * 0.014, 0.008, 3, 7, Math.PI * 0.85).rotateZ(0.24).translate(0, 0, along), BONE));
  const spine = paint(new LatheGeometry([new Vector2(0, -0.11), new Vector2(0.016, -0.1), new Vector2(0.013, 0.1), new Vector2(0, 0.11)], 5).rotateX(Math.PI / 2).translate(0, 0.12, 0), BONE);
  return join([...arches, spine]);
}

/// Дрібнота, з якої й складається течія: уламки ребер, хребці, гострі скалки.
const BIT_SHAPES = [
  () => [new TorusGeometry(0.07, 0.0065, 4, 7, Math.PI * 0.55).translate(0, -0.055, 0).rotateX(Math.PI / 2)],
  () => [new LatheGeometry([new Vector2(0, -0.018), new Vector2(0.017, -0.014), new Vector2(0.009, 0), new Vector2(0.018, 0.013), new Vector2(0, 0.017)], 5), new LatheGeometry([new Vector2(0.006, 0.01), new Vector2(0, 0.05)], 3).rotateX(Math.PI / 2)],
  () => [new LatheGeometry([new Vector2(0, -0.06), new Vector2(0.012, -0.035), new Vector2(0.008, 0.01), new Vector2(0, 0.075)], 4).rotateZ(Math.PI / 2)],
];

function buildBit(index: number) {
  return join(BIT_SHAPES[index % BIT_SHAPES.length]().map((part) => paint(part, BONE)));
}

/// Рука, що тягнеться з хвилі: передпліччя з двох кісток і зігнуті пальці з фаланг.
function buildClaw() {
  const forearm = [-0.012, 0.012].map((side) => paint(buildSegment(0.012, 0.17).translate(side, 0, 0), BONE));
  const fingers = [-1.6, -0.6, 0.4, 1.3].flatMap((spread) => buildFinger(new Vector3(spread * 0.012, 0.17, 0), -spread * 0.24, [0.055, 0.048, 0.04]));
  return join([...forearm, ...fingers, ...buildFinger(new Vector3(0.026, 0.13, 0.008), -1.05, [0.045, 0.036])]);
}

function buildFinger(from: Vector3, tilt: number, lengths: number[]) {
  return lengths.map((length, joint) => {
    const turn = new Euler(0.1 + joint * 0.6, 0, tilt, "ZYX");
    const segment = paint(buildSegment(0.0085 - joint * 0.0022, length).applyQuaternion(new Quaternion().setFromEuler(turn)).translate(from.x, from.y, from.z), BONE);
    from.add(new Vector3(0, length, 0).applyEuler(turn));
    return segment;
  });
}

const buildSegment = (thick: number, length: number) =>
  new LatheGeometry([[0, 0], [thick, 0.006], [thick * 0.5, length]].map(([out, up]) => new Vector2(out, up)), 4);

function paint(shape: BufferGeometry, color: number) {
  shape.deleteAttribute("uv");
  mark(shape, "aPaint", [color]);
  return shape;
}

const join = (parts: BufferGeometry[]) => mergeGeometries(parts)!;

function mark(shape: BufferGeometry, name: string, values: number[]) {
  const data = new Float32Array(shape.getAttribute("position").count * values.length);
  for (let index = 0; index < data.length; index += 1) data[index] = values[index % values.length];
  shape.setAttribute(name, new BufferAttribute(data, values.length));
}
