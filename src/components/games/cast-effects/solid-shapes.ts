import { BRAMBLE_CANES, BRAMBLE_SPIKES, findClodBump, listCloudPuffs, LOAF, PLATE_SHAPES, traceLip, traceSlash, type PlateShape, type PropForm } from "@/rules/world3d/spells/prop-forms";

export type Point = readonly [x: number, y: number, z: number];
/// block — тесаний камінь мурування: рівні боки, щоб сусіди сходилися впритул; drum — барабан колони, cone — гострий дах.
export type SolidForm = PropForm | PlateShape | "block" | "drum" | "cone";
type Flat = readonly [number, number];
/// main — тіло, trim — оздоба, heart — жарина, grip — руківʼя, pane — скло й отвори.
export type SolidRole = "main" | "trim" | "heart" | "grip" | "pane";
export interface SolidFace { spots: readonly Point[]; middle: Point; normal: Point; role: SolidRole; isSheet: boolean }
type Part = readonly [role: SolidRole, faces: readonly (readonly Point[])[], isSheet?: boolean];

const TURN = Math.PI * 2;
const PLATES: readonly string[] = [...PLATE_SHAPES, "block", "drum", "cone"];
const known = new Map<string, readonly SolidFace[]>();

/// Яка частка рядів і граней лишається, поки ліпиться дрібна річ.
let fineness = 1;
const thin = (count: number, least: number) => Math.max(Math.min(count, least), Math.round(count * fineness));
const SMALL_FINENESS = 0.5;

/// Ті самі речі, що й у 3D-столі, лише з меншою сіткою: вістря вгору, лице вперед, найдовша сторона — 1. Накладка на тіло займає куб 1×1×1.
/// isSmall — на екрані річ така дрібна, що пів сотні граней не видно: кільця ланцюга коштували кілька мілісекунд на кадр.
export function findSolid(form: SolidForm, isSmall = false): readonly SolidFace[] {
  const key = isSmall ? `${form}~` : form, found = known.get(key);
  if (found) return found;
  fineness = isSmall ? SMALL_FINENESS : 1;
  const shaped = shapeSolid(form);
  fineness = 1;
  known.set(key, shaped);
  return shaped;
}

function shapeSolid(form: SolidForm): SolidFace[] {
  const parts = Object.hasOwn(SHAPES, form) ? SHAPES[form]() : [], spots = parts.flatMap(([, faces]) => faces.flat());
  const sides = [0, 1, 2].map((axis) => [Math.min(...spots.map((spot) => spot[axis])), Math.max(...spots.map((spot) => spot[axis]))]);
  const long = Math.max(...sides.map(([low, high]) => high - low)), isPlate = PLATES.includes(form);
  const fit = (spot: Point) => spot.map((value, axis) => (value - (sides[axis][0] + sides[axis][1]) / 2) / (isPlate ? sides[axis][1] - sides[axis][0] : long)) as unknown as Point;
  return parts.flatMap(([role, faces, isSheet = false]) => turnOutside(faces.map((face) => face.map(fit)), isSheet).map((face) => ({ spots: face, middle: findMiddle(face), normal: findNormal(face), role, isSheet })));
}

/// Обʼєм замкненої сітки додатний лише тоді, коли її грані дивляться назовні.
function turnOutside(faces: readonly Point[][], isSheet: boolean): Point[][] {
  if (isSheet) return [...faces];
  const volume = faces.reduce((sum, face) => sum + dot(findMiddle(face), cross(face)), 0);
  return volume < 0 ? faces.map((face) => face.toReversed()) : [...faces];
}

const findMiddle = (face: readonly Point[]): Point => [0, 1, 2].map((axis) => face.reduce((sum, spot) => sum + spot[axis], 0) / face.length) as unknown as Point;
export const dot = (left: Point, right: Point) => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
function cross(face: readonly Point[]): Point {
  let [x, y, z] = [0, 0, 0];
  face.forEach((from, index) => {
    const to = face[(index + 1) % face.length];
    x += from[1] * to[2] - from[2] * to[1];
    y += from[2] * to[0] - from[0] * to[2];
    z += from[0] * to[1] - from[1] * to[0];
  });
  return [x / 2, y / 2, z / 2];
}
function findNormal(face: readonly Point[]): Point {
  const [x, y, z] = cross(face), long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
}

const move = (part: Part, [x, y, z]: Point): Part => bend(part, ([left, up, ahead]) => [left + x, up + y, ahead + z]);
const bend = ([role, faces, isSheet]: Part, place: (spot: Point) => Point): Part => [role, faces.map((face) => face.map(place)), isSheet];
const lay = (part: Part): Part => bend(part, ([x, y, z]) => [x, -z, y]);
const lean = (part: Part, angle: number): Part => bend(part, ([x, y, z]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z]);
const twist = (part: Part, angle: number): Part => bend(part, ([x, y, z]) => [x * Math.cos(angle) + z * Math.sin(angle), y, z * Math.cos(angle) - x * Math.sin(angle)]);
const ringOf = (count: number, build: (turn: number, at: number) => Part): Part[] => Array.from({ length: count }, (_, at) => build(at / count * TURN, at));
function stackLogs(): Part[] {
  return [28, -32].flatMap((turn, layer) => {
    const settle = (part: Part) => move(twist(part, (turn * Math.PI) / 180), [0, layer * 0.11, 0]), lie = (part: Part) => lean(part, Math.PI / 2);
    return [settle(lie(rod("main", 1, 0.065, 0.085))), ...[-0.505, 0.505].map((end) => settle(move(lie(rod("trim", 0.012, 0.06)), [end, 0, 0])))];
  });
}
const shapeLip = (isUpper: boolean): Part => ["main", joinRings(Array.from({ length: 11 }, (_, row) => {
  const { at: [x, y, z], radius } = traceLip(isUpper, row / 10);
  return Array.from({ length: 8 }, (_, side): Point => [x, y + Math.sin(side / 8 * TURN) * radius, z + Math.cos(side / 8 * TURN) * radius]);
}))];
const hash = (seed: number) => { const found = Math.sin(seed * 127.1 + 11.7) * 43758.5453; return found - Math.floor(found); };

function joinRings(rings: readonly (readonly Point[])[], isLooped = false): Point[][] {
  const sides = rings[0].length, faces: Point[][] = [];
  for (let row = 0; row + 1 < rings.length + (isLooped ? 1 : 0); row++) {
    const low = rings[row], high = rings[(row + 1) % rings.length];
    for (let at = 0; at < sides; at++) faces.push([low[at], low[(at + 1) % sides], high[(at + 1) % sides], high[at]]);
  }
  return isLooped ? faces : [...faces, rings[0].toReversed(), [...rings[rings.length - 1]]];
}

/// Рівень леза — [висота, півширина, півтовщина].
const loft = (role: SolidRole, rings: readonly Point[], from: number): Part => [role, joinRings(rings.map(([y, wide, deep]) => [[wide, y + from, 0], [0, y + from, deep], [-wide, y + from, 0], [0, y + from, -deep]]))];
const circle = (radius: number, y: number, around: number): Point[] => Array.from({ length: around }, (_, at): Point => [Math.sin(at / around * TURN) * radius, y, Math.cos(at / around * TURN) * radius]);
const turnProfile = (role: SolidRole, points: readonly Flat[], around = 16): Part => [role, joinRings(points.map(([radius, y]) => circle(radius, y, thin(around, 5))))];
const rod = (role: SolidRole, long: number, top: number, bottom = top): Part => turnProfile(role, [[bottom, -long / 2], [top, long / 2]], 6);
const ball = (role: SolidRole, radius: number, [fineRows, around] = [4, 8]): Part => {
  const rows = thin(fineRows, 3);
  return turnProfile(role, Array.from({ length: rows + 1 }, (_, row): Flat => [Math.sin(row / rows * Math.PI) * radius, Math.cos(row / rows * Math.PI) * radius]), around);
};
const puffLetter = (letter: Parameters<typeof listCloudPuffs>[0]): Part[] => listCloudPuffs(letter).map(({ x, y, z, radius }) => move(ball("main", radius, [3, 6]), [x, y, z]));
/// Обідок лежить у площині лиця.
const hoop = (role: SolidRole, radius: number, thick: number): Part => {
  const around = thin(20, 10), sides = thin(4, 3);
  return [role, joinRings(Array.from({ length: around }, (_, at) => Array.from({ length: sides }, (_, side): Point => {
    const turn = at / around * TURN, away = radius + Math.cos(side / sides * TURN) * thick;
    return [Math.sin(turn) * away, Math.cos(turn) * away, Math.sin(side / sides * TURN) * thick];
  })), true)];
};
const cutPlate = (role: SolidRole, outline: readonly Flat[], deep: number): Part => {
  const [front, back] = [deep / 2, -deep / 2].map((z) => outline.map(([x, y]): Point => [x, y, z]));
  return [role, joinRings([back, front])];
};
const bar = (role: SolidRole, wide: number, tall: number, deep: number): Part => cutPlate(role, [[-wide / 2, -tall / 2], [wide / 2, -tall / 2], [wide / 2, tall / 2], [-wide / 2, tall / 2]], deep);
const splinter = (role: SolidRole, rings: readonly Flat[], sides: number): Part => [role, joinRings(rings.map(([y, radius], row) => Array.from({ length: sides }, (_, at): Point => {
  const turn = at / sides * TURN + row * 0.35, girth = radius * (0.7 + 0.6 * hash(at * 7 + row * 3));
  return [Math.sin(turn) * girth, y + (radius && row ? (hash(at + row * 11) - 0.5) * 0.16 : 0), Math.cos(turn) * girth * 0.8];
})))];
function burst(role: SolidRole, rays: number, long: number, short: number, deep: number): Part {
  const rim = Array.from({ length: rays * 2 }, (_, at): Point => { const reach = at % 2 ? short : long; return [Math.sin(at / rays * Math.PI) * reach, Math.cos(at / rays * Math.PI) * reach, 0]; });
  return [role, rim.flatMap((from, at) => { const to = rim[(at + 1) % rim.length]; return [[[0, 0, deep], from, to], [[0, 0, -deep], to, from]] as Point[][]; })];
}
function tube(role: SolidRole, points: readonly Point[], thick: number, isTapered = false, [rows, around] = [9, 6]): Part {
  const along = points.length > 2 ? thin(rows, 4) : 1, sides = thin(around, 4);
  return [role, joinRings(Array.from({ length: along + 1 }, (_, step) => {
    const share = step / along, middle = followCurve(points, share), radius = isTapered ? thick * (1 - share) ** 0.8 : thick, before = followCurve(points, Math.max(0, share - 0.02)), after = followCurve(points, Math.min(1, share + 0.02));
    const [dx, dy, dz] = [0, 1, 2].map((axis) => after[axis] - before[axis]), long = Math.hypot(dx, dy, dz) || 1, flat = Math.hypot(dx, dy) || 1;
    const aside: Point = [-dy / flat, dx / flat, 0], deep: Point = [dz * aside[1] / -long, dz * aside[0] / long, (dx * aside[1] - dy * aside[0]) / long];
    return Array.from({ length: sides }, (_, side): Point => [0, 1, 2].map((axis) => middle[axis] + (aside[axis] * Math.cos(side / sides * TURN) + deep[axis] * Math.sin(side / sides * TURN)) * radius) as unknown as Point);
  }))];
}
function followCurve(points: readonly Point[], share: number): Point {
  const place = share * (points.length - 1), from = Math.min(points.length - 2, Math.floor(place)), t = place - from, pick = (at: number) => points[Math.min(points.length - 1, Math.max(0, at))];
  const [a, b, c, d] = [pick(from - 1), pick(from), pick(from + 1), pick(from + 2)];
  return [0, 1, 2].map((axis) => 0.5 * (2 * b[axis] + (c[axis] - a[axis]) * t + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t ** 3)) as unknown as Point;
}
const sickle = (radius: number, [from, to]: Flat, thickest: number): Part => ["main", joinRings(Array.from({ length: 13 }, (_, at) => {
  const share = at / 12, turn = from + share * (to - from), wide = Math.sin(Math.PI * Math.min(1, share * 0.94 + 0.06)) ** 0.75 * thickest + 0.002, place = (away: number, z: number): Point => [Math.sin(turn) * away, Math.cos(turn) * away, z];
  return [place(radius - wide, 0), place(radius - wide * 0.3, thickest * 0.13), place(radius, 0), place(radius - wide * 0.3, -thickest * 0.13)];
}))];
/// Тонкий лист без товщини, видний з обох боків.
const sheet = (role: SolidRole, fineAcross: number, fineAlong: number, place: (u: number, v: number) => Point): Part => {
  const across = thin(fineAcross, 3), along = thin(fineAlong, 3);
  return [role, Array.from({ length: across * along }, (_, at) => {
    const [u, v] = [at % across, Math.floor(at / across)];
    return [[u, v], [u + 1, v], [u + 1, v + 1], [u, v + 1]].map(([x, y]) => place(x / across, y / along));
  }), true];
};

function placeHeater(u: number, v: number): Point {
  const down = 1 - v, wide = 0.4 * (down < 0.45 ? 1 : Math.sqrt(Math.max(0, 1 - ((down - 0.45) / 0.55) ** 2))), x = (u - 0.5) * 2 * wide;
  return [x, v - 0.5, 0.13 - x * x * 0.75 - (v - 0.5) ** 2 * 0.2];
}
function placeFace(u: number, v: number): Point {
  const [x, y] = [(u - 0.5) * 2, (v - 0.5) * 2], aside = Math.abs(x), wide = 0.36 * Math.sqrt(Math.max(0, 1 - Math.abs(y) ** 2.4)) * (y < 0 ? 1 - 0.28 * y * y : 1);
  const nose = y < 0.24 && y > -0.24 ? Math.exp(-((x / 0.13) ** 2)) * 0.13 * ((0.24 - y) / 0.48) ** 0.8 : 0, socket = Math.exp(-(((aside - 0.42) / 0.2) ** 2) - ((y - 0.15) / 0.1) ** 2) * 0.045;
  return [x * wide, y * 0.5, 0.3 * (1 - x * x) * Math.sqrt(1 - y * y * 0.62) + nose - socket];
}
function placeCrown(u: number, v: number): Point {
  const tooth = Math.abs((u * 10 + 0.5) % 1 - 0.5) * 2, y = v * (0.16 + (0.2 + 0.2 * hash(Math.floor(u * 10 + 0.5) % 10)) * (1 - tooth) ** 1.7), radius = 0.47 + y * y * 0.4;
  return [Math.sin(u * TURN) * radius, y, Math.cos(u * TURN) * radius];
}
const bendPage = (u: number, v: number) => Math.sin(u * 2.6 + 0.2) * 0.07 + (v - 0.5) ** 2 * 0.3 - (u - 0.5) * (v - 0.5) * 0.12;
function placeBreast(u: number, v: number): Point {
  const x = (u - 0.5) * 2;
  return [Math.sin(x * 1.35) / Math.sin(1.35) * (0.4 + 0.1 * Math.sin(v * 2.2)), v - 0.5, 0.5 * Math.cos(x * 1.35) * (0.72 + 0.28 * Math.sin(v * 2.6)) + 0.09 * Math.max(0, 1 - Math.abs(x) * 5) - 0.2];
}
const placeBark = (u: number, v: number): Point => {
  const x = (u - 0.5) * 2;
  return [x * 0.5 * (1 - 0.3 * hash(Math.floor(v * 8)) * Math.abs(x) - 0.7 * (v - 0.5) ** 2), v - 0.5, 0.42 * (1 - x * x) + Math.abs(Math.sin(u * 13 + Math.sin(v * 7) * 1.2)) ** 0.6 * 0.2 - 0.25];
};
const hewBlock = (wide: number, tall: number, deep: number): Part => {
  const outline: readonly Flat[] = [[-0.5, -0.3], [-0.28, -0.5], [0.3, -0.48], [0.5, -0.22], [0.47, 0.3], [0.2, 0.5], [-0.3, 0.46], [-0.52, 0.16]];
  return ["main", joinRings([[-0.5, 0.84], [-0.3, 1], [0.28, 0.98], [0.5, 0.78]].map(([up, reach], row) => outline.map(([x, z], at): Point => [x * reach * wide, (up + (hash(at + row * 9) - 0.5) * 0.14) * tall, z * reach * deep * (0.92 + hash(at * 3 + row) * 0.14)])))];
};

const BLOCK_BEVEL = 0.05;
const cutBlock = (): Part => ["main", joinRings(([[-0.5, 0], [0.4, 0], [0.5, BLOCK_BEVEL]] as const).map(([y, inset], row) => ([[-1, -0.86], [-0.94, -1], [0.94, -1], [1, -0.86], [1, 0.86], [0.94, 1], [-0.94, 1], [-1, 0.86]] as const).map(([x, z], at): Point => [x * (0.5 - inset), y + (row ? (hash(at + 5) - 0.5) * 0.08 : 0), z * (0.5 - inset)])))];

const SHAPES: Record<SolidForm, () => readonly Part[]> = {
  sword: () => [loft("main", [[0, 0.052, 0.013], [0.5, 0.045, 0.011], [0.66, 0.036, 0.009], [0.76, 0.001, 0.001]], 0.2), move(bar("trim", 0.26, 0.032, 0.04), [0, 0.185, 0]), move(rod("grip", 0.16, 0.017), [0, 0.09, 0]), ball("trim", 0.033)],
  dagger: () => [loft("main", [[0, 0.036, 0.013], [0.2, 0.043, 0.014], [0.46, 0.028, 0.01], [0.66, 0.001, 0.001]], 0.26), move(bar("trim", 0.2, 0.03, 0.045), [0, 0.245, 0]), move(rod("grip", 0.21, 0.024), [0, 0.125, 0]), ball("trim", 0.04, [3, 6])],
  arrow: () => [move(rod("grip", 0.8, 0.0085), [0, 0.42, 0]), loft("main", [[0, 0.012, 0.012], [0.015, 0.036, 0.007], [0.13, 0.001, 0.001]], 0.82), ...ringOf(3, (turn) => twist(cutPlate("trim", [[0, 0.03], [0.05, 0.06], [0.05, 0.2], [0, 0.25]], 0.004), turn))],
  spear: () => [move(rod("grip", 0.78, 0.013), [0, 0.39, 0]), move(rod("trim", 0.05, 0.02), [0, 0.79, 0]), loft("main", [[0, 0.012, 0.012], [0.05, 0.042, 0.011], [0.2, 0.001, 0.001]], 0.81)],
  hammer: () => [move(rod("grip", 0.78, 0.036, 0.042), [0, 0.39, 0]), ball("trim", 0.06), move(rod("trim", 0.05, 0.05), [0, 0.3, 0]), move(rod("trim", 0.05, 0.05), [0, 0.52, 0]), move(bar("main", 0.3, 0.16, 0.16), [0.02, 0.84, 0]), move(bar("trim", 0.045, 0.2, 0.2), [0.18, 0.84, 0]), move(lean(loft("main", [[0, 0.07, 0.06], [0.2, 0.001, 0.001]], 0), Math.PI / 2), [-0.12, 0.84, 0])],
  scythe: () => [tube("grip", [[0, 0, 0], [0.03, 0.35, 0], [-0.02, 0.7, 0], [0.02, 0.98, 0]], 0.014), move(rod("trim", 0.08, 0.024), [0.02, 0.96, 0]), move(sickle(0.55, [-0.03, 1.2], 0.1), [0.02, 0.41, 0])],
  shield: () => [sheet("main", 8, 8, placeHeater), tube("trim", [[-0.4, 0.5, 0], [-0.4, 0.05, 0], [-0.24, -0.3, 0.05], [0, -0.5, 0.08], [0.24, -0.3, 0.05], [0.4, 0.05, 0], [0.4, 0.5, 0]], 0.028), move(ball("trim", 0.09), [0, 0.06, 0.12])],
  log: stackLogs,
  clod: () => [bend(ball("main", 0.5, [4, 7]), ([x, y, z]) => { const bump = findClodBump(x, y, z); return [x * bump, y * bump * 0.75, z * bump]; })],
  parcel: () => [bar("main", 0.92, 0.6, 0.68), bar("trim", 0.06, 0.63, 0.71), bar("trim", 0.95, 0.06, 0.71), bar("trim", 0.95, 0.63, 0.06), ...[-1, 1].map((side) => move(lean(hoop("trim", 0.08, 0.022), side * 0.7), [side * 0.07, 0.36, 0.06]))],
  chain: () => [-0.33, -0.11, 0.11, 0.33].map((height, at) => move(twist(bend(hoop("main", 0.11, 0.036), ([x, y, z]) => [x, y * 1.5, z]), (at % 2) * (Math.PI / 2)), [0, height, 0])),
  padlock: () => [move(bar("main", 0.68, 0.5, 0.24), [0, -0.22, 0]), tube("trim", [[-0.21, 0.02, 0], [-0.22, 0.3, 0], [0, 0.46, 0], [0.22, 0.3, 0], [0.21, 0.02, 0]], 0.065), move(ball("trim", 0.07, [4, 8]), [0, -0.18, 0.12]), ...[-0.44, -0.01].map((height) => move(bar("trim", 0.72, 0.055, 0.28), [0, height, 0]))],
  "cloud-a": () => puffLetter("cloud-a"),
  "cloud-be": () => puffLetter("cloud-be"),
  "cloud-ve": () => puffLetter("cloud-ve"),
  cage: () => [
    ...ringOf(8, (turn) => twist(move(rod("main", 0.66, 0.016), [0, 0, 0.3]), turn)),
    ...ringOf(8, (turn) => twist(tube("main", [[0, 0.33, 0.3], [0, 0.46, 0.19], [0, 0.5, 0]], 0.016), turn)),
    turnProfile("trim", [[0.33, -0.38], [0.33, -0.33]], 16), move(lay(hoop("trim", 0.3, 0.024)), [0, 0.33, 0]), move(hoop("trim", 0.065, 0.018), [0, 0.56, 0]),
  ],
  sunder: () => [
    ...[move(bar("main", 0.11, 0.44, 0.11), [0, 0.22, 0]), move(lean(bar("main", 0.095, 0.34, 0.095), -0.85), [0.12, 0.27, 0])].map((half) => move(lean(half, 0.16), [-0.05, 0.035, 0])),
    ...[move(bar("main", 0.11, 0.44, 0.11), [0, -0.22, 0]), move(lean(bar("main", 0.095, 0.34, 0.095), 0.85), [0.12, -0.27, 0])].map((half) => move(lean(half, 0.16), [0.05, -0.035, 0])),
    ...[-0.13, 0.02, 0.15].map((across, at) => move(lean(splinter("trim", [[-0.06, 0.004], [0, 0.028], [0.06, 0.004]], 4), 1.2 + at * 0.4), [across, at % 2 ? 0.03 : -0.02, 0])),
  ],
  ray: () => [splinter("main", [[-0.5, 0.003], [0.18, 0.042], [0.5, 0.001]], 5)],
  shard: () => [splinter("main", [[-0.5, 0.02], [-0.22, 0.13], [0.16, 0.16], [0.5, 0.001]], 5)],
  star: () => [burst("main", 4, 0.5, 0.115, 0.1), twist(burst("main", 4, 0.34, 0.08, 0.07), Math.PI / 2)],
  thorn: () => [tube("main", [[0, 0, 0], [0.02, 0.35, 0.01], [0.09, 0.72, 0.02], [0.24, 1, 0.03]], 0.085, true, [4, 4]), splinter("trim", [[-0.05, 0.13], [0.02, 0.12], [0.09, 0.07]], 5)],
  orb: () => [ball("main", 0.5, [8, 16])],
  /// Зліплена руками: куля з кількома пласкішими грудками збоку.
  snowball: () => [ball("main", 0.44, [6, 11]), move(ball("main", 0.27, [5, 8]), [0.2, 0.16, 0.12]), move(ball("main", 0.24, [5, 8]), [-0.2, -0.08, 0.2]), move(ball("main", 0.25, [5, 8]), [-0.08, 0.2, -0.18])],
  coin: () => [lay(turnProfile("main", [[0, 0.035], [0.4, 0.035], [0.42, 0.055], [0.5, 0.04], [0.5, -0.04], [0.42, -0.055], [0.4, -0.035], [0, -0.035]], 20)), ...[0.036, -0.036].map((z) => move(burst("trim", 8, 0.27, 0.13, 0.03), [0, 0, z]))],
  lens: () => [bend(ball("pane", 0.43, [6, 16]), ([x, y, z]) => [x, y, z * 0.2]), hoop("trim", 0.45, 0.04)],
  mask: () => [sheet("main", 12, 14, placeFace), ...[-1, 1].map((side) => move(bend(ball("pane", 1, [3, 8]), ([x, y, z]) => [x * 0.07, y * 0.034 + x * side * 0.014, z * 0.02]), [side * 0.15, 0.078, 0.23])), move(bend(ball("pane", 1, [3, 8]), ([x, y, z]) => [x * 0.1, y * 0.014, z * 0.02]), [0, -0.25, 0.27])],
  jug: () => [turnProfile("main", [[0, 0], [0.16, 0], [0.27, 0.22], [0.29, 0.38], [0.22, 0.58], [0.12, 0.7], [0.11, 0.8], [0.16, 0.9], [0.14, 0.9], [0.09, 0.8], [0, 0.6]]), tube("trim", [[0.13, 0.84, 0], [0.33, 0.86, 0], [0.4, 0.62, 0], [0.27, 0.42, 0]], 0.028)],
  crown: () => [sheet("main", 40, 2, placeCrown), move(lay(hoop("trim", 0.478, 0.024)), [0, 0.02, 0]), ...ringOf(5, (turn) => twist(move(ball("heart", 0.04, [3, 6]), [0, 0.08, 0.49]), turn))],
  dial: () => [lay(turnProfile("main", [[0, 0.02], [0.44, 0.02], [0.45, 0.05], [0.49, 0.05], [0.5, 0], [0.49, -0.05], [0, -0.05]], 24)), ...ringOf(12, (turn, at) => lean(move(bar("trim", at % 3 ? 0.014 : 0.034, at % 3 ? 0.05 : 0.09, 0.02), [0, 0.38, 0.035]), turn))],
  pointer: () => [cutPlate("main", [[-0.02, 0.02], [-0.018, 0.55], [-0.06, 0.66], [-0.02, 0.76], [0, 1], [0.02, 0.76], [0.06, 0.66], [0.018, 0.55], [0.02, 0.02]], 0.02), lay(turnProfile("trim", [[0, 0.028], [0.05, 0.028], [0.06, 0], [0.05, -0.028], [0, -0.028]], 10))],
  crescent: () => [sickle(0.5, [0.25, 2.7], 0.17)],
  page: () => [sheet("main", 6, 8, (u, v) => [(u - 0.5) * 0.72, v - 0.5, bendPage(u, v)]), ...Array.from({ length: 7 }, (_, row) => sheet("trim", 3, 1, (u, v) => { const across = 0.13 + u * (row % 3 === 2 ? 0.48 : 0.74), up = 0.16 + row * 0.1 + v * 0.028; return [(across - 0.5) * 0.72, up - 0.5, bendPage(across, up) + 0.02]; }))],
  bell: () => [turnProfile("main", [[0, 0.84], [0.12, 0.83], [0.2, 0.78], [0.23, 0.68], [0.245, 0.45], [0.29, 0.26], [0.39, 0.09], [0.48, 0.02], [0.48, -0.02], [0.4, 0], [0.26, 0.2], [0.17, 0.6], [0, 0.72]], 28), ...([[0.48, 0.024, 0], [0.31, 0.016, 0.22], [0.235, 0.016, 0.66]] as const).map(([radius, thick, up]) => move(lay(hoop("trim", radius, thick)), [0, up, 0])), move(hoop("trim", 0.07, 0.026), [0, 0.86, 0]), move(ball("trim", 0.065), [0, 0.01, 0])],
  banner: () => [move(rod("grip", 1, 0.012), [0, 0.5, -0.03]), move(lean(rod("grip", 0.46, 0.009), Math.PI / 2), [0, 0.93, -0.012]), sheet("main", 8, 8, (u, v) => [(u - 0.5) * 0.42, 0.93 - v * (0.6 - 0.14 * (1 - Math.abs(u - 0.5) * 2)), Math.sin(u * 11) * 0.02 * (0.3 + v)]), move(burst("trim", 8, 0.12, 0.05, 0.02), [0, 0.68, 0.03])],
  quiver: () => [
    turnProfile("main", [[0, 0], [0.11, 0], [0.135, 0.06], [0.16, 0.98], [0.138, 0.98], [0.115, 0.12], [0, 0.12]], 10),
    ...([[0.13, 0.07], [0.147, 0.56], [0.162, 0.95]] as const).map(([reach, up]) => move(lay(hoop("trim", reach, 0.017)), [0, up, 0])),
    tube("trim", [[-0.13, 0.12, 0.02], [-0.24, 0.45, 0.03], [-0.22, 0.72, 0.02], [-0.16, 0.93, 0]], 0.014),
  ],
  candle: () => [turnProfile("main", [[0, 0], [0.14, 0], [0.14, 0.05], [0.12, 0.06], [0.12, 0.66], [0.1, 0.7], [0, 0.67]], 12), move(turnProfile("heart", [[0, 0], [0.045, 0.05], [0.05, 0.1], [0.025, 0.2], [0, 0.27]], 8), [0, 0.72, 0])],
  seal: () => [lay(turnProfile("main", [[0, 0.02], [0.34, 0.02], [0.37, 0.06], [0.45, 0.06], [0.5, 0], [0.45, -0.05], [0, -0.05]], 20)), move(burst("trim", 6, 0.27, 0.12, 0.05), [0, 0, 0.02])],
  ring: () => [["main", joinRings(([[0.44, -0.06], [0.5, -0.065], [0.5, 0.065], [0.44, 0.06]] as const).map(([radius, y]) => circle(radius, y, thin(24, 12))), true)], ...ringOf(fineness < 1 ? 0 : 6, (turn) => twist(move(ball("heart", 0.028, [3, 6]), [0, 0, 0.5]), turn))],
  scales: () => [move(rod("main", 0.86, 0.014, 0.02), [0, 0.43, 0]), turnProfile("main", [[0, 0.05], [0.17, 0.02], [0.18, 0], [0, 0]], 12), tube("main", [[-0.42, 0.76, 0], [-0.2, 0.84, 0], [0, 0.82, 0], [0.2, 0.84, 0], [0.42, 0.76, 0]], 0.015), ...[-0.42, 0.42].flatMap((side) => [move(turnProfile("trim", [[0, 0], [0.09, 0.012], [0.14, 0.05], [0.085, 0.03], [0, 0.02]], 12), [side, 0.34, 0]), ...ringOf(3, (turn) => tube("trim", [[side, 0.76, 0], [side + Math.sin(turn) * 0.133, 0.385, Math.cos(turn) * 0.133]], 0.005))])],
  rune: () => [bar("main", 0.09, 1, 0.09), ...[0.3, 0.02].map((up) => move(lean(bar("main", 0.085, 0.42, 0.085), -0.85), [0.16, up, 0]))],
  chevron: () => [cutPlate("main", [[-0.11, 0], [-0.11, 0.52], [-0.28, 0.52], [0, 1], [0.28, 0.52], [0.11, 0.52], [0.11, 0]], 0.07)],
  bone: () => [turnProfile("main", [[0, -0.4], [0.06, -0.38], [0.045, -0.25], [0.036, 0], [0.045, 0.25], [0.06, 0.38], [0, 0.4]], 8), ...[0.42, -0.42].flatMap((up) => [0.05, -0.05].map((side) => move(ball("main", 0.072), [side, up, 0])))],
  "upper-lip": () => [shapeLip(true)],
  "lower-lip": () => [shapeLip(false)],
  loaf: () => [bend(ball("main", 1, [6, 14]), ([x, y, z]) => [x * LOAF.half[0], Math.max(LOAF.floor, y * LOAF.half[1]), z * LOAF.half[2]]), ...LOAF.slashes.map((middle) => tube("trim", traceSlash(middle), 0.026))],
  scroll: () => [sheet("main", 6, 8, (u, v) => [(u - 0.5) * 0.68, (v - 0.5) * 0.92, Math.sin(u * 2.6 + 0.2) * 0.05]), ...[-0.47, 0.47].flatMap((up) => [move(lean(rod("grip", 0.86, 0.06), Math.PI / 2), [0, up, 0]), move(ball("trim", 0.075), [-0.45, up, 0]), move(ball("trim", 0.075), [0.45, up, 0])])],
  /// Шпичак — один клинець: трубками кущ коштував кілька мілісекунд на кадр.
  bramble: () => [...BRAMBLE_CANES.map((cane) => tube("main", cane, 0.07, true, [5, 4])), ["trim", BRAMBLE_SPIKES.map(([root, [x, y, z]]): Point[] => {
    const [across, up] = [x - root[0], y - root[1]];
    return [[root[0] - up * 0.28, root[1] + across * 0.28, root[2]], [root[0] + up * 0.28, root[1] - across * 0.28, root[2]], [x + across * 0.3, y + up * 0.3, z]];
  }), true]],
  plate: () => [sheet("main", 10, 8, placeBreast)],
  block: () => [cutBlock()],
  drum: () => [turnProfile("main", [[0.5, -0.5], [0.45, 0.5]], 14)],
  cone: () => [turnProfile("main", [[0.5, -0.5], [0.26, 0], [0.01, 0.5]], 14)],
  slab: () => [hewBlock(1, 0.8, 1), move(twist(hewBlock(0.62, 0.5, 0.7), 0.4), [-0.1, 0.42, 0.05])],
  bark: () => [sheet("main", 10, 8, placeBark)],
  band: () => [["main", 0.12, 0.482], ["trim", 0.03, 0.5]].map(([role, high, reach]) => sheet(role as SolidRole, 20, 1, (u, v) => { const turn = (u - 0.5) * Math.PI; return [Math.sin(turn) * (reach as number), (v - 0.5) * (high as number), Math.cos(turn) * (reach as number) * 0.86]; })),
  collar: () => [turnProfile("main", [[0.5, -0.38], [0.46, -0.2], [0.36, 0], [0.34, 0.3], [0.38, 0.48], [0.35, 0.5], [0.31, 0.3], [0.43, -0.22]], 20), move(lay(hoop("trim", 0.485, 0.028)), [0, -0.38, 0]), move(lay(hoop("trim", 0.365, 0.024)), [0, 0.49, 0])],
  clamp: () => [sheet("main", 20, 1, (u, v) => { const turn = 0.32 + u * (TURN - 0.64); return [Math.sin(turn) * 0.46, v - 0.5, Math.cos(turn) * 0.46]; }), ...[0.36, -0.36].map((turn) => twist(move(bar("trim", 0.13, 1.15, 0.2), [0, 0, 0.44]), turn)), move(ball("heart", 0.08, [3, 6]), [0, 0, 0.5])],
};
