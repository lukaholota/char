import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, LatheGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ELDER_HEAD, MAIDEN_HEAD, POINTS_PER_METER, type BakedHead } from "./spirit-heads";

type Point = readonly [number, number, number];
/// Номер частини читає шейдер.
export const PARTS = { cloth: 0, skin: 1, wing: 2, metal: 3, hood: 4, blade: 5, eye: 6, hair: 7, horn: 8, void: 9, membrane: 10 };
export type Part = keyof typeof PARTS;

const ROBE = [[0.01, -0.42], [0.07, -0.2], [0.12, 0.05], [0.155, 0.35], [0.15, 0.65], [0.128, 0.92], [0.135, 1.05], [0.165, 1.18], [0.172, 1.27], [0.13, 1.35], [0.06, 1.4], [0.045, 1.46]] as const;
const FOLDS = 11;
const WING_SHARE = 0.78;
const FEATHER_BONE: readonly Point[] = [[0.05, 1.2, -0.12], [0.3, 1.52, -0.26], [0.62, 1.86, -0.34], [0.98, 1.92, -0.46], [1.28, 1.72, -0.6]];

/// Три постаті в одному тілі; кожен дух показує лише свою, тож усі йдуть одним малюнком.
export function shapeSpirits(): BufferGeometry {
  return mergeGeometries([shapePilgrim(), shapeWinged(), shapeKnight()].flatMap((parts, kind) => parts.map(([part, shape]) => mark(shape, kind, PARTS[part]))))!;
}

export const FELL_FROM = 3;
/// Прочанин, крилатий і лицар; темному богові служать рогатий біс і жнець.
export const findSpiritKind = (index: number, isFell = false) => (isFell ? FELL_FROM + (index % 2) : index % FELL_FROM);

function shapePilgrim(): [Part, BufferGeometry][] {
  const arms = [1, -1].flatMap((side): [Part, BufferGeometry][] => [
    ["cloth", shapeSleeve([[0.16, 1.25, 0], [0.33, 1.08, 0.05], [0.47, 1.12, 0.2], [0.53, 1.27, 0.29]], side, 0.42)],
    ["skin", shapeHand(side).rotateX(0.5).rotateZ(side * -0.3).translate(side * 0.54, 1.3, 0.3)],
  ]);
  return [["cloth", shapeRobe(1.12)], ["hood", shapeCape()], ["hair", shapeBelt(1.12)], ...shapeHead(ELDER_HEAD), ["hair", shapeBeard()], ["hood", shapeHood(0.95, [0.142, 0.18, 0.17], 0.07)], ...arms];
}

function shapeWinged(): [Part, BufferGeometry][] {
  const hands = [1, -1].map((side): [Part, BufferGeometry] => ["cloth", shapeSleeve([[0.16, 1.25, 0], [0.24, 1.04, 0.06], [0.16, 1.02, 0.2], [0.05, 1.1, 0.24]], side, 0.2)]);
  return [["cloth", shapeRobe(1)], ["hair", shapeBelt(1)], ...shapeHead(MAIDEN_HEAD), ["hair", shapeHair()], ...[1, -1].map((side): [Part, BufferGeometry] => ["skin", shapeHand(side).rotateY(side * 1.35).rotateX(0.45).translate(side * 0.019, 1.13, 0.27)]), ...hands, ["wing", shapeWing(1)], ["wing", shapeWing(-1)]];
}

function shapeKnight(): [Part, BufferGeometry][] {
  const pauldrons = [1, -1].flatMap((side) => [0, 1, 2].map((layer): [Part, BufferGeometry] => ["metal", shapeLame(side, layer)]));
  const blade = new CylinderGeometry(0.026, 0.042, 0.92, 4).scale(1, 1, 0.5).translate(0, 0.62, 0);
  const sword = mergeGeometries([blade, new ConeGeometry(0.026, 0.12, 4).scale(1, 1, 0.5).translate(0, 1.13, 0), new BoxGeometry(0.27, 0.03, 0.035).translate(0, 0.15, 0), new CylinderGeometry(0.015, 0.015, 0.2, 8).translate(0, 0.04, 0), new SphereGeometry(0.03, 10, 8).translate(0, -0.07, 0)])!;
  sword.rotateX(0.35).rotateZ(-0.3).translate(0.36, 1.3, 0.3);
  const gauntlet = mergeGeometries([new SphereGeometry(1, 12, 10).scale(0.042, 0.05, 0.046), new CylinderGeometry(0.062, 0.044, 0.1, 14).rotateX(-0.9).translate(0.01, -0.05, -0.06), ...[-1, 0, 1].map((place) => new SphereGeometry(0.0155, 8, 6).translate(place * 0.022, 0.012, 0.04))])!.translate(0.36, 1.31, 0.3);
  return [["cloth", shapeRobe(1.05)], ["cloth", shapeCloak()], ["metal", shapeBreastplate()], ["hair", shapeBelt(1.12)], ...shapeHead(MAIDEN_HEAD), ["metal", shapeHelmet()], ["hair", shapePlume()], ["metal", gauntlet], ...pauldrons, ["blade", sword], ["metal", shapeShield()],
    ["cloth", shapeSleeve([[0.19, 1.24, 0], [0.33, 1.13, 0.02], [0.38, 1.18, 0.16], [0.36, 1.31, 0.3]], 1, 0)], ["cloth", shapeSleeve([[0.19, 1.24, 0], [0.31, 1.08, 0.02], [0.32, 1.0, 0.13], [0.3, 1.02, 0.23]], -1, 0)]];
}

/// Мигдалеподібний щит: окута крайка, хрест на всю висоту й умбон.
function shapeShield(): BufferGeometry {
  const shield = mergeGeometries([
    new SphereGeometry(1, 24, 16), new TorusGeometry(0.97, 0.05, 6, 44).scale(1, 1, 16),
    new BoxGeometry(0.17, 1.9, 1.4, 1, 14).translate(0, 0, 0.9), new BoxGeometry(1.84, 0.11, 1.4, 14, 1).translate(0, 0.28, 0.9),
    new SphereGeometry(1, 14, 8).scale(0.24, 0.145, 2).translate(0, 0.28, 1.2),
  ])!;
  bendPoints(shield, (point) => {
    const taper = 1 - Math.max(0, -point.y) ** 1.6 * 0.55;
    point.set(-0.33 + point.x * 0.2 * taper, 1.0 + point.y * 0.33, 0.27 + point.z * 0.025 - point.x * point.x * 0.07);
  });
  return shield;
}

/// Наплічник із трьох пластин, що заходять одна під одну; край кожної потовщений.
function shapeLame(side: number, layer: number): BufferGeometry {
  const [wide, high, deep] = [0.088 - layer * 0.008, 0.052 - layer * 0.004, 0.104 - layer * 0.006];
  const rim = new TorusGeometry(1, 0.06, 6, 28).rotateX(Math.PI / 2).scale(wide, high * 1.6, deep);
  return mergeGeometries([new SphereGeometry(1, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(wide, high, deep), rim])!
    .rotateZ(side * (-0.3 - layer * 0.32)).translate(side * (0.195 + layer * 0.03), 1.265 - layer * 0.05, 0);
}

/// Відкритий шолом із загостреним верхом і відведеним назад нашийником; край отвору потовщений, поділ спадає кольчугою на плечі.
function shapeHelmet(): BufferGeometry {
  const OPENING = 0.82;
  const bendShell = (point: Vector3) => {
    const drape = smooth(-0.45, -1, point.y);
    const brow = smooth(0.3, 0.95, point.z) * Math.max(0, point.y);
    const peak = smooth(0.45, 1, point.y);
    const nape = Math.max(0, -point.z) * smooth(0.25, -0.7, point.y);
    const ridge = Math.exp(-((point.x / 0.14) ** 2)) * smooth(-0.2, 0.6, point.y) * 0.014;
    point.set(point.x * (0.114 + drape * 0.1 - peak * 0.045), 1.555 + point.y * (0.142 + drape * 0.07) - brow * 0.075 + peak * 0.05 + ridge, 0.004 + point.z * (0.128 + drape * 0.02) - peak * 0.045 - nape * 0.055);
  };
  const shell = new SphereGeometry(1, 40, 24, 0, Math.PI * 2, OPENING, Math.PI - OPENING).rotateX(Math.PI / 2);
  bendPoints(shell, bendShell);
  const edge = Array.from({ length: 28 }, (_, index) => {
    const turn = (index / 28) * Math.PI * 2;
    const point = new Vector3(Math.cos(turn) * Math.sin(OPENING), Math.sin(turn) * Math.sin(OPENING), Math.cos(OPENING));
    bendShell(point);
    return point;
  });
  return mergeGeometries([shell, new TubeGeometry(new CatmullRomCurve3(edge, true), 56, 0.0095, 8, true)])!;
}

/// Кіраса з ребром посередині й вирізом під пояс.
function shapeBreastplate(): BufferGeometry {
  const plate = new SphereGeometry(1, 32, 20);
  bendPoints(plate, (point) => {
    const keel = Math.exp(-((point.x / 0.16) ** 2)) * Math.max(0, point.z) * 0.022;
    const waist = 1 - Math.max(0, -point.y) * 0.24;
    point.set(point.x * 0.196 * waist, 1.14 + point.y * 0.2, point.z * 0.152 * waist + keel);
  });
  return plate;
}

/// Плащ лише за спиною, від плечей до колін.
function shapeCloak(): BufferGeometry {
  const cloak = new LatheGeometry(([[0.36, 0.12], [0.33, 0.5], [0.29, 0.85], [0.25, 1.12], [0.2, 1.28], [0.12, 1.36]] as const).map(([x, y]) => new Vector2(x, y)), 40, Math.PI * 0.55, Math.PI * 0.9);
  bendPoints(cloak, (point) => {
    const loose = 1 - smooth(0.9, 1.32, point.y);
    const fold = 1 + loose * 0.08 * Math.sin(Math.atan2(point.x, point.z) * 13);
    point.set(point.x * fold * 1.05, point.y, point.z * fold * 0.85);
  });
  return cloak;
}

/// Султан із кінського волосу: здіймається над маківкою й спадає на спину.
function shapePlume(): BufferGeometry {
  return mergeGeometries(Array.from({ length: 11 }, (_, index) => {
    const aside = (index / 10) * 2 - 1;
    const drop = 1 - aside * aside * 0.35;
    return shapeLock([[aside * 0.01, 1.735, -0.045], [aside * 0.026, 1.8, -0.09], [aside * 0.045, 1.74, -0.18], [aside * 0.06, 1.74 - drop * 0.24, -0.235], [aside * 0.07, 1.74 - drop * 0.4, -0.25 - drop * 0.05]], 0.017);
  }))!;
}

/// Пелерина з нерівним краєм лежить поверх плечей і ховає шов рукава.
export function shapeCape(): BufferGeometry {
  const cape = new LatheGeometry(([[0.295, 0.98], [0.285, 1.06], [0.255, 1.19], [0.2, 1.3], [0.12, 1.385], [0.075, 1.42]] as const).map(([x, y]) => new Vector2(x, y)), 64);
  bendPoints(cape, (point) => {
    const turn = Math.atan2(point.x, point.z);
    const loose = 1 - smooth(1.1, 1.38, point.y);
    const fold = 1 + loose * 0.09 * Math.sin(turn * 9 + Math.sin(turn * 2) * 1.4);
    point.set(point.x * fold * 1.08, point.y - loose * 0.045 * Math.abs(Math.sin(turn * 4.5)), point.z * fold * 0.78);
  });
  return cape;
}

/// Мотузяний пояс із двома кінцями збирає мантію на стані.
export function shapeBelt(wide: number): BufferGeometry {
  const rope = new CatmullRomCurve3(Array.from({ length: 24 }, (_, index) => {
    const turn = (index / 24) * Math.PI * 2;
    return new Vector3(Math.sin(turn) * 0.148 * wide, 0.93 - Math.cos(turn) * 0.018, Math.cos(turn) * 0.143 * wide);
  }), true);
  const ends = [0.03, 0.055].map((side, index) => new TubeGeometry(new CatmullRomCurve3([new Vector3(side - 0.02, 0.92, 0.15 * wide), new Vector3(side, 0.8, 0.175 * wide), new Vector3(side + 0.012, 0.6 + index * 0.08, 0.19 * wide)]), 10, 0.0085, 6));
  return mergeGeometries([new TubeGeometry(rope, 60, 0.012, 7, true), ...ends])!;
}

/// Складки справжні, тому світло лягає на них без намальованих смуг.
export function shapeRobe(wide: number): BufferGeometry {
  const robe = new LatheGeometry(ROBE.map(([x, y]) => new Vector2(x, y)), 72);
  bendPoints(robe, (point) => {
    const turn = Math.atan2(point.x, point.z);
    const loose = 1 - smooth(0.75, 1.2, point.y);
    const fold = 1 + loose * (0.16 * Math.abs(Math.sin(turn * FOLDS * 0.5 + Math.sin(turn * 3) * 0.6 + point.y)) - 0.05);
    const shoulders = Math.exp(-(((point.y - 1.25) / 0.12) ** 2));
    point.set(point.x * fold * wide * (1.05 + shoulders * 0.38), point.y, point.z * fold * wide * (1 - shoulders * 0.22));
  });
  return robe;
}

function shapeHead({ points, index, eyes }: BakedHead): [Part, BufferGeometry][] {
  const head = new BufferGeometry();
  const spots = Float32Array.from(new Int16Array(readBytes(points)), (value) => value / POINTS_PER_METER);
  head.setAttribute("position", new BufferAttribute(spots, 3));
  head.setAttribute("uv", new BufferAttribute(new Float32Array((spots.length / 3) * 2), 2));
  head.setIndex([...new Uint16Array(readBytes(index))]);
  return [["skin", head], ...eyes.map(([x, y, z]): [Part, BufferGeometry] => ["eye", new SphereGeometry(0.0125, 10, 8).translate(x, y, z)])];
}

const readBytes = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer;

/// Пасма від проділу: два передні спадають на груди, решта — за плечі.
function shapeHair(): BufferGeometry {
  const LOCKS = 9;
  const locks = [1, -1].flatMap((side) => Array.from({ length: LOCKS }, (_, index) => {
    const back = index / (LOCKS - 1);
    const turn = 1.12 + back * 1.95;
    const [x, z] = [Math.sin(turn) * side, Math.cos(turn)];
    const wave = (index % 3) * 0.012;
    const isFront = index < 2;
    const fall: Point[] = isFront
      ? [[side * 0.112, 1.36, 0.075 - index * 0.03], [side * (0.1 + wave), 1.24, 0.15], [side * (0.085 + index * 0.03), 1.09, 0.165]]
      : [[x * 0.13, 1.37, -0.075 - back * 0.03], [x * (0.15 + wave), 1.2, -0.17 - wave], [x * 0.12, 0.98 - wave * 3, -0.2 - wave * 2]];
    return shapeLock([[side * 0.004, 1.664 - Math.abs(back - 0.35) * 0.03, 0.072 - back * 0.145], [x * 0.062, 1.648 - (1 - back) * 0.006, z * 0.075 + 0.005], [x * 0.094, 1.575, z * 0.096 + 0.006], [x * 0.1, 1.47, z * 0.09 - 0.012], ...fall], 0.024);
  }));
  return mergeGeometries([new SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, 1.75).scale(0.088, 0.09, 0.098).rotateX(-0.42).translate(0, 1.572, 0.004), ...locks])!;
}

function shapeBeard(): BufferGeometry {
  const locks = [-3, -2, -1, 0, 1, 2, 3].map((place) => {
    const wide = Math.abs(place) / 3;
    return shapeLock([[place * 0.0195, 1.482 + wide * 0.035, 0.098 - wide * 0.055], [place * 0.02, 1.447 + wide * 0.02, 0.118 - wide * 0.045], [place * 0.0165, 1.38, 0.138 - wide * 0.02], [place * 0.008 + 0.006, 1.24 + wide * 0.05, 0.16]], 0.018);
  });
  const lips = [1, -1].map((side) => shapeLock([[side * 0.003, 1.497, 0.122], [side * 0.022, 1.486, 0.112], [side * 0.036, 1.455, 0.1], [side * 0.038, 1.41, 0.118]], 0.0085));
  return mergeGeometries([...locks, ...lips])!;
}

export function shapeLock(path: readonly Point[], width: number): BufferGeometry {
  const curve = new CatmullRomCurve3(path.map((point) => new Vector3(...point)));
  const lock = new TubeGeometry(curve, 18, 1, 6);
  const { position, uv } = lock.attributes;
  for (let index = 0; index < position.count; index += 1) {
    const along = uv.getX(index);
    const middle = curve.getPointAt(along);
    const thick = width * (0.55 + 0.45 * smooth(0, 0.25, along)) * (1 - smooth(0.55, 1, along) * 0.94);
    position.setXYZ(index, middle.x + (position.getX(index) - middle.x) * thick, middle.y + (position.getY(index) - middle.y) * thick, middle.z + (position.getZ(index) - middle.z) * thick);
  }
  return lock;
}

/// Каптур: оболонка з отвором спереду, що спадає на плечі; peak відтягує вершину назад.
export function shapeHood(opening: number, [wide, high, deep]: Point, peak: number): BufferGeometry {
  const hood = new SphereGeometry(1, 40, 24, 0, Math.PI * 2, opening, Math.PI - opening).rotateX(Math.PI / 2);
  bendPoints(hood, (point) => {
    const drape = smooth(-0.25, -0.95, point.y);
    const crown = smooth(0.35, 1, point.y);
    const back = Math.max(0, -point.z);
    const sag = peak * back * (Math.sin(point.y * 9 + Math.abs(point.x) * 5) * 0.16 - Math.abs(point.x) * 0.12);
    const seam = peak * Math.exp(-((point.x / 0.13) ** 2)) * (0.1 + back * 0.14);
    point.set(point.x * wide * (1 + drape * 0.55 - crown * peak * 2.2), 1.535 + point.y * high * (1 + drape * 0.45) + crown * peak * 0.42 + seam * 0.6, point.z * deep - crown * peak - drape * 0.02 - seam + sag);
  });
  return hood;
}

export function shapeSleeve(path: readonly Point[], side: number, hang: number): BufferGeometry {
  const curve = new CatmullRomCurve3(path.map(([x, y, z]) => new Vector3(x * side, y, z)));
  const sleeve = new TubeGeometry(curve, 16, 0.055, 14);
  const { position, uv } = sleeve.attributes;
  for (let index = 0; index < position.count; index += 1) {
    const along = uv.getX(index);
    const middle = curve.getPointAt(along);
    const flare = 0.95 + (hang > 0 ? along * along * 0.55 : -along * 0.35);
    const lower = Math.max(0, middle.y - position.getY(index)) / 0.055;
    position.setXYZ(index, middle.x + (position.getX(index) - middle.x) * flare, middle.y + (position.getY(index) - middle.y) * flare - lower * hang * along ** 1.5, middle.z + (position.getZ(index) - middle.z) * flare - lower * hang * along * 0.25);
  }
  return sleeve;
}

/// Розкрита долоня: пальці віялом угору, великий — до тіла.
export function shapeHand(side: number): BufferGeometry {
  const fingers = [-1.5, -0.5, 0.5, 1.5].map((place) => new SphereGeometry(1, 8, 8).scale(0.0095, 0.046 - Math.abs(place - 0.2) * 0.005, 0.0095).translate(0, 0.052, 0).rotateZ(-place * 0.13).translate(place * 0.0175, 0.036, 0));
  const thumb = new SphereGeometry(1, 8, 8).scale(0.011, 0.036, 0.011).translate(0, 0.03, 0).rotateZ(side * 0.85).translate(side * -0.024, -0.012, 0.006);
  return mergeGeometries([new SphereGeometry(1, 12, 10).scale(0.036, 0.046, 0.017), thumb, ...fingers])!;
}

/// Крило: u — уздовж кістки від плеча до кінчика, v — уздовж пера; самі пера вирізає шейдер.
export function shapeWing(side: number, bones: readonly Point[] = FEATHER_BONE, depth?: number): BufferGeometry {
  const bone = new CatmullRomCurve3(bones.map(([x, y, z]) => new Vector3(x, y, z)));
  const [spans, chords] = [40, 10];
  const points: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let s = 0; s <= spans; s += 1) for (let c = 0; c <= chords; c += 1) {
    const [along, down] = [s / spans, c / chords];
    const lead = bone.getPointAt(along);
    const fan = -1.75 + along ** 1.4 * 1.15;
    const length = depth ?? 0.42 + Math.sin(Math.min(1, along * 1.15) * Math.PI * 0.62) * 0.62;
    const [x, y, z] = [lead.x + Math.cos(fan) * length * down, lead.y + Math.sin(fan) * length * down, lead.z - down * down * 0.12 + Math.sin(down * Math.PI) * 0.045];
    points.push((0.05 + (x - 0.05) * WING_SHARE) * side, 1.2 + (y - 1.2) * WING_SHARE, z);
    uvs.push(along, down);
    if (s < spans && c < chords) { const at = s * (chords + 1) + c; index.push(at, at + 1, at + chords + 1, at + 1, at + chords + 2, at + chords + 1); }
  }
  const wing = new BufferGeometry();
  wing.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  wing.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  wing.setIndex(index);
  return wing;
}

export function bendPoints(shape: BufferGeometry, bend: (point: Vector3) => void) {
  const { position } = shape.attributes;
  const point = new Vector3();
  for (let index = 0; index < position.count; index += 1) {
    bend(point.fromBufferAttribute(position, index));
    position.setXYZ(index, point.x, point.y, point.z);
  }
}

export function mark(shape: BufferGeometry, kind: number, part: number): BufferGeometry {
  shape.computeVertexNormals();
  shape.setAttribute("aBody", new BufferAttribute(new Float32Array(shape.attributes.position.count * 2).map((_, index) => (index % 2 ? part : kind)), 2));
  return shape;
}

function smooth(from: number, to: number, value: number) {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}
