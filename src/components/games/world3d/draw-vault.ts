import type { RoofNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { findPropSpec } from "@/rules/world3d/props";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";
import { findVaultHeight } from "@/rules/world3d/vault-shape";
import { readLedge, rollBed } from "./rock-beds";
import { createDice, hashText, mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";

const DRIPSTONE: Tint = [1.15, 1.08, 1];
const findFluting = (angle: number, y: number) => 1 + Math.sin(angle * 5 + y * 0.9) * 0.07 + Math.sin(angle * 11 - y * 1.7) * 0.045 + Math.sin(y * 13) * 0.03;

const M = 0.001;
const [CELL, TOP_CELL] = [0.36, 1.1];
/// Пласти лежать уступами: рівна поличка, далі крутий злам.
const RISER = 0.4;
/// Поличка нижча за справжню стелю щонайбільше на стільки: піднята, вона не чіпляє голови.
const LEDGE_LIFT = 0.48;
const ROCKS: readonly Tint[] = [[0.56, 0.5, 0.45], [0.72, 0.64, 0.57], [0.63, 0.55, 0.48], [0.8, 0.72, 0.65]];
const [DOME, GULLY] = [1.15, 0.6];
/// Край хвилястий: рівне ребро серед скелі видає стик двох склепінь.
const [EDGE_REACH, EDGE_WAVE] = [2.4, 0.5];
/// Напуск над краєм: [назовні, угору]. Закриває щілину, коли сусідня стеля вища.
const BROW = [[0, 0], [0.1, 0.22], [0.16, 0.5], [0.4, 0.78], [0.5, 1.1], [0.85, 1.45], [1, 1.85], [1.4, 2.3]] as const;
/// Далі напуск загинається всередину й тоне під верхом: згори між ними не лишається щілини.
const [LID_REACH, LID_SINK] = [0.7, 0.4];
const TOP_THICK = 2.3;
/// Верхи стін під одним склепінням різняться менш ніж на 100 мм: поділ ховається в товщі кожної.
const SEAT_DEPTH = 0.12;
const [SEAT_LEVEL_MM, SEAT_REACH_MM] = [150, 400];
/// Згори край сусіднього склепіння лежить просто на породі: рваний, він читався чорним вирізом із зубцями.
const [BULGE_FADE, OUTLINE_WAVE] = [1.1, 0.4];
/// Світіння, якого око не бачить: за ним RockCut упізнає верх склепіння й дає йому тон зрізаної породи.
export const LID_MARK = 0.001;
const BROW_RISES = [...BROW.map(([, up]) => up), TOP_THICK + 2];
const DRIPS_PER_M2 = 0.11;
const [DRIP_SIDES, DRIP_RINGS] = [7, [0, 0.05, 0.13, 0.27, 0.5, 0.78, 1]] as const;

export type Triple = [number, number, number];
type Surface = (x: number, z: number) => number;
type Shape = { width: number; depth: number; findBare: Surface; findRelief: Surface; findCeiling: Surface; findRock: Surface; findBulge: (x: number, y: number, z: number) => number };

/// Рельєф лише вищий за низ із правил: голова героя не зайде в намальований камінь.
export function drawVault(writer: MeshWriter, node: RoofNode, isOnWalls = false, columns: readonly VaultColumn[] = []) {
  const shape = readShape(node);
  const dice = createDice(hashText(node.id));
  writer.use({ layer: "rock" });
  const spots = drawUnderside(writer, shape);
  writer.use({ layer: "rock", glow: LID_MARK });
  drawBrow(writer, shape, spots);
  writer.use({ layer: "rock" });
  hangDrips(writer, dice, shape);
  for (const column of columns) drawCrown(writer, shape, column);
  drawTop(writer, shape);
  if (isOnWalls) seatOnWalls(writer, shape, spots);
}

/// Серед скелі край тоне в сусідньому камені, а над муром хвиля лишає щілину в небо.
export const isSeatedOnWalls = ({ at, yaw, size }: RoofNode, walls: readonly WallNode[]) => walls.some((wall) => {
  if (Math.abs(wall.at[1] + wall.size[1] - at[1]) > SEAT_LEVEL_MM) return false;
  const { x, z } = rotateFlat(wall.at[0] - at[0], wall.at[2] - at[2], -yaw);
  const [awayX, awayZ] = [Math.abs(x) - size[0] / 2, Math.abs(z) - size[2] / 2];
  return Math.abs(Math.max(awayX, awayZ)) < SEAT_REACH_MM;
});

/// Поділ від хвилястого краю до осі стіни, видимий з обох боків.
function seatOnWalls(writer: MeshWriter, { width, depth, findRock }: Shape, spots: Triple[][]) {
  const [columns, rows] = [spots[0].length - 1, spots.length - 1];
  const rim = listRim(spots);
  const seat = listRim(listGrid(columns, rows, (column, row): Triple => [(column / columns - 0.5) * width, -SEAT_DEPTH, (row / rows - 0.5) * depth]));
  writer.use({ layer: "rock" });
  rim.forEach(({ spot }, index) => {
    const after = (index + 1) % rim.length;
    const [low, nextLow] = [seat[index].spot, seat[after].spot];
    const [tint, nextTint] = [low, nextLow].map(([x, , z]) => pickTint(findRock(x, z)));
    writer.quad(low, nextLow, rim[after].spot, spot, { tints: [tint, nextTint, nextTint, tint] });
    writer.quad(spot, rim[after].spot, nextLow, low, { tints: [tint, nextTint, nextTint, tint] });
  });
}

export function readShape(node: RoofNode): Shape {
  const [width, , depth] = node.size.map((size) => size * M);
  const find = (x: number, z: number, scale: number) => findNoise(node.at[0] + x / M, node.at[2] + z / M, scale);
  const findBare: Surface = (x, z) => findVaultHeight(node, x / M, z / M) * M;
  const findRelief: Surface = (x, z) => (Math.max(0, find(x, z, 2100) + 0.1) * DOME + (1 - Math.abs(find(z, x, 2500))) ** 7 * GULLY) * Math.min(1, findBare(x, z) / 0.9);
  /// Пласти нахилені: їхні краї перетинають залу навскоси, а не йдуть рівними кільцями.
  const findDip: Surface = (x, z) => find(x, z, 4300) * 0.7;
  const findLevel: Surface = (x, z) => findBare(x, z) + findRelief(x, z) + findDip(x, z);
  return { width, depth, findBare, findRelief, findCeiling: (x, z) => layLedges(findLevel(x, z)) + LEDGE_LIFT - findDip(x, z), findRock: findLevel, findBulge: (x, y, z) => find(x + y * 1.3, z - y * 0.8, 420) * 0.4 };
}

function layLedges(level: number): number {
  const { above, thick } = readLedge(level);
  const share = Math.max(0, (above / thick - 1 + RISER) / RISER);
  return level - above + thick * share * share * (3 - 2 * share);
}

export const pickTint = (level: number): Tint => ROCKS[Math.floor(rollBed(readLedge(level + 0.1).bed) * ROCKS.length)];

/// Повертає вузли сітки рядками: напуск росте з тих самих крайніх точок.
function drawUnderside(writer: MeshWriter, { width, depth, findCeiling, findRock }: Shape): Triple[][] {
  const [columns, rows] = [width, depth].map((size) => Math.ceil(size / CELL));
  const places = listGrid(columns, rows, (column, row): [number, number] => [(column / columns - 0.5) * width, (row / rows - 0.5) * depth]);
  const spots = places.map((line) => line.map(([x, z]): Triple => {
    const wave = Math.max(0, 1 - Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z)) / EDGE_REACH) * EDGE_WAVE;
    return [x + Math.sin(z * 1.7 + Math.sin(z * 0.6) * 2) * wave, findCeiling(x, z), z + Math.sin(x * 1.5 + Math.sin(x * 0.7) * 2) * wave];
  }));
  const normals = listGrid(columns, rows, (column, row) => findDownNormal(spots, column, row));
  const tints = places.map((line) => line.map(([x, z]) => pickTint(findRock(x, z))));
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const read = <T>(grid: T[][]): [T, T, T, T] => [grid[row][column], grid[row][column + 1], grid[row + 1][column + 1], grid[row + 1][column]];
    writer.quad(...read(spots), { normals: read(normals), uvs: read(places), tints: read(tints) });
  }
  return spots;
}

const listGrid = <T>(columns: number, rows: number, read: (column: number, row: number) => T): T[][] =>
  Array.from({ length: rows + 1 }, (_, row) => Array.from({ length: columns + 1 }, (__, column) => read(column, row)));

function findDownNormal(spots: Triple[][], column: number, row: number): Triple {
  const line = spots[row];
  const [left, right] = [line[Math.max(0, column - 1)], line[Math.min(line.length - 1, column + 1)]];
  const [back, front] = [spots[Math.max(0, row - 1)][column], spots[Math.min(spots.length - 1, row + 1)][column]];
  const [slopeX, slopeZ] = [(right[1] - left[1]) / (right[0] - left[0]), (front[1] - back[1]) / (front[2] - back[2])];
  return straighten([slopeX, -1, slopeZ]);
}

/// Суцільне кільце по краю: на розі воно йде навскоси, інакше там лишається діра.
function drawBrow(writer: MeshWriter, { width, depth, findBare, findBulge, findRock }: Shape, spots: Triple[][]) {
  const ring = listRim(spots);
  const [columns, rows] = [spots[0].length - 1, spots.length - 1];
  const straight = listRim(listGrid(columns, rows, (column, row): Triple => [(column / columns - 0.5) * width, 0, (row / rows - 0.5) * depth]));
  const size = ring.length;
  const lines = ring.map(({ spot: [x, y, z], out: [outX, outZ] }, index) => {
    const [calmX, , calmZ] = straight[index].spot;
    const [lidX, lidZ] = [x - outX * LID_REACH, z - outZ * LID_REACH];
    const face = BROW.map(([out, up]): Triple => {
      const calm = Math.min(1, up / BULGE_FADE), wave = 1 - (1 - OUTLINE_WAVE) * calm;
      const reach = out + findBulge(x, up, z) * Math.min(1, up * 2) * (1 - calm);
      return [calmX + (x - calmX) * wave + outX * reach, y + up, calmZ + (z - calmZ) * wave + outZ * reach];
    });
    return [...face, [lidX, findBare(lidX, lidZ) + TOP_THICK - LID_SINK, lidZ] satisfies Triple];
  });
  const normals = lines.map((line, index) => line.map((_, step) => {
    const along = subtract(lines[(index + 1) % size][step], lines[(index + size - 1) % size][step]);
    return findCross(along, subtract(line[Math.min(line.length - 1, step + 1)], line[Math.max(0, step - 1)]));
  }));
  const tints = ring.map(({ spot: [x, , z] }) => BROW_RISES.map((up) => pickTint(findRock(x, z) + up)));
  for (let index = 0; index < size; index += 1) for (let step = 0; step + 1 < BROW_RISES.length; step += 1) {
    const after = (index + 1) % size;
    const read = <T>(grid: T[][]): [T, T, T, T] => [grid[index][step], grid[after][step], grid[after][step + 1], grid[index][step + 1]];
    const uvs = [[index, step], [index + 1, step], [index + 1, step + 1], [index, step + 1]].map(([across, at]): [number, number] => [across * CELL, BROW_RISES[at]]);
    writer.quad(...read(lines), { normals: read(normals), uvs, tints: read(tints) });
  }
}

function listRim(spots: Triple[][]): { spot: Triple; out: [number, number] }[] {
  const [right, bottom] = [spots[0].length - 1, spots.length - 1];
  const places: [number, number][] = [
    ...Array.from({ length: right }, (_, step): [number, number] => [bottom, step]),
    ...Array.from({ length: bottom }, (_, step): [number, number] => [bottom - step, right]),
    ...Array.from({ length: right }, (_, step): [number, number] => [0, right - step]),
    ...Array.from({ length: bottom }, (_, step): [number, number] => [step, 0]),
  ];
  return places.map(([row, column]) => ({ spot: spots[row][column], out: [Number(column === right) - Number(column === 0), Number(row === bottom) - Number(row === 0)] }));
}

export const subtract = (to: Triple, from: Triple): Triple => [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
const straighten = ([x, y, z]: Triple): Triple => { const length = Math.hypot(x, y, z) || 1; return [x / length, y / length, z / length]; };
export const findCross = ([ax, ay, az]: Triple, [bx, by, bz]: Triple): Triple => straighten([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]);

function drawTop(writer: MeshWriter, { width, depth, findBare }: Shape) {
  const [columns, rows] = [width, depth].map((size) => Math.max(4, Math.ceil(size / TOP_CELL)));
  const spots = listGrid(columns, rows, (column, row): Triple => {
    const [x, z] = [(column / columns - 0.5) * width, (row / rows - 0.5) * depth];
    return [x, findBare(x, z) + TOP_THICK, z];
  });
  writer.use({ layer: "rock", tint: ROCKS[0], glow: LID_MARK });
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1)
    writer.quad(spots[row + 1][column], spots[row + 1][column + 1], spots[row][column + 1], spots[row][column]);
}

/// Бурульки ростуть купками з найнижчих місць рельєфу: туди стікає вода, і там їхня тінь не лягає смугою на сусідню стелю.
function hangDrips(writer: MeshWriter, dice: Dice, shape: Shape) {
  const { width, depth, findBare } = shape;
  const rise = findBare(0, 0);
  for (let cluster = 0; cluster < Math.round((width * depth * DRIPS_PER_M2) / 3.5); cluster += 1) {
    const center = findLowSpot(shape, dice.between(-0.4, 0.4) * width, dice.between(-0.4, 0.4) * depth);
    const count = 2 + Math.floor(dice.roll() * 5);
    const reach = dice.between(0.7, 1.35);
    for (let index = 0; index < count; index += 1) {
      const [away, turn] = [index ? dice.between(0.35, 1.1) : 0, dice.between(0, Math.PI * 2)];
      const [x, z] = [center[0] + Math.sin(turn) * away, center[1] + Math.cos(turn) * away];
      const long = dice.between(0.4, index ? 0.95 : 2.1) * reach * Math.min(1, rise / 2.4);
      if (findBare(x, z) > rise * 0.4) drawDrip(writer, dice, shape, x, z, long);
    }
  }
}

function findLowSpot({ findRelief }: Shape, x: number, z: number): [number, number] {
  let spot: [number, number] = [x, z];
  for (let step = 0; step < 8; step += 1) {
    const around = [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].map(([dx, dz]): [number, number] => [spot[0] + dx, spot[1] + dz]);
    spot = around.reduce((best, next) => (findRelief(...next) < findRelief(...best) ? next : best));
  }
  return spot;
}

/// Верхівка печерної колони в метрах відносно склепіння.
export type VaultColumn = { x: number; z: number; top: number; scale: number };
/// Колона вгорі ширшає: натік виходить з її боку, огортає вінець вузлом і лише далі звужується.
const [CROWN_FOOT, KNUCKLE] = [0.42, 0.46];
const CROWN_SIDES = 26;

export const findVaultColumns = (vault: RoofNode, nodes: readonly WorldNode[]): VaultColumn[] => vault.shape !== "vault" ? [] : nodes.flatMap((node) => {
  if (node.kind !== "prop" || node.model !== "caveColumn") return [];
  const { x, z } = rotateFlat(node.at[0] - vault.at[0], node.at[2] - vault.at[2], -vault.yaw);
  const top = node.at[1] + findPropSpec(node.model)!.size[1] * node.scale - vault.at[1];
  const isBelow = Math.abs(x) < vault.size[0] / 2 && Math.abs(z) < vault.size[2] / 2 && node.at[1] < vault.at[1];
  return isBelow && top < findVaultHeight(vault, x, z) ? [{ x: x * M, z: z * M, top: top * M, scale: node.scale }] : [];
});

/// Натік зі стелі зростається з колоною: вузька шийка над її верхівкою й широка пʼята на самому камені.
function drawCrown(writer: MeshWriter, { findCeiling, findRock }: Shape, { x, z, top, scale }: VaultColumn) {
  const from = top - CROWN_FOOT * scale;
  const ceiling = findCeiling(x, z);
  const high = ceiling - from;
  const rows = Math.max(6, Math.ceil(high / (writer.isLight ? 0.6 : 0.3)));
  const stone = pickTint(findRock(x, z));
  const rings = Array.from({ length: rows + 1 }, (_, row) => {
    const share = row / rows;
    const above = (high * share) / scale;
    const reach = scale * (0.52 + 0.24 * Math.exp(-(((above - KNUCKLE) / 0.34) ** 2)) - 0.3 * Math.max(0, 1 - above / 0.2)) + (share ** 5) * Math.min(1.5, high * 0.45);
    const clinging = Math.max(0, share - 0.72) / 0.28;
    return Array.from({ length: CROWN_SIDES }, (__, side): Triple => {
      const turn = (side / CROWN_SIDES) * Math.PI * 2;
      const wide = reach * (1 + (findFluting(turn, from + high * share) - 1) * 1.6);
      const [atX, atZ] = [x + Math.sin(turn) * wide, z + Math.cos(turn) * wide];
      return [atX, (from + high * share) * (1 - clinging) + (findCeiling(atX, atZ) + 0.05) * clinging, atZ];
    });
  });
  const tint = (row: number): Tint => { const share = (row / rows) ** 3; return [0, 1, 2].map((at) => DRIPSTONE[at] * (1 - share) + stone[at] * share) as unknown as Tint; };
  const normals = rings.map((ring, row) => ring.map((_, side) => findCross(
    subtract(ring[(side + 1) % CROWN_SIDES], ring[(side + CROWN_SIDES - 1) % CROWN_SIDES]),
    subtract(rings[Math.min(rows, row + 1)][side], rings[Math.max(0, row - 1)][side]),
  )));
  writer.use({ layer: "rock" });
  for (let row = 0; row < rows; row += 1) for (let side = 0; side < CROWN_SIDES; side += 1) {
    const after = (side + 1) % CROWN_SIDES;
    const read = <T>(grid: T[][]): [T, T, T, T] => [grid[row][side], grid[row][after], grid[row + 1][after], grid[row + 1][side]];
    const uvs = [[side, row], [side + 1, row], [side + 1, row + 1], [side, row + 1]].map(([across, up]): [number, number] => [(across / CROWN_SIDES) * scale * 3, (up / rows) * high]);
    writer.quad(...read(rings), { normals: read(normals), uvs, tints: [tint(row), tint(row), tint(row + 1), tint(row + 1)] });
  }
}

/// Широка пʼята лежить на самій стелі; нормалі хиляться донизу, як у стелі, інакше проти лампи бурулька — чорний силует.
function drawDrip(writer: MeshWriter, dice: Dice, { findCeiling, findRock }: Shape, x: number, z: number, long: number) {
  const top = findCeiling(x, z);
  const wide = long * dice.between(0.2, 0.3) + 0.06;
  const lobes = Array.from({ length: DRIP_SIDES }, () => dice.between(0.8, 1.2));
  const spin = dice.between(0, 1);
  const tint = pickTint(findRock(x, z));
  const findWidth = (share: number) => wide * (0.5 * (1 - share) ** 0.8 + 1.5 * Math.exp(-share * 16));
  const rings = DRIP_RINGS.map((share) => {
    const [reach, slope] = [findWidth(share), (findWidth(Math.min(1, share + 0.02)) - findWidth(share)) / 0.02];
    return lobes.map((lobe, side) => {
      const turn = ((side + spin) / DRIP_SIDES) * Math.PI * 2;
      const [outX, outZ] = [Math.sin(turn), Math.cos(turn)];
      const [atX, atZ] = [x + outX * reach * lobe, z + outZ * reach * lobe];
      const hang = Math.min(1, share * 6);
      const spot: Triple = [atX, (findCeiling(atX, atZ) + 0.03) * (1 - hang) + (top - share * long) * hang, atZ];
      return { spot, normal: straighten([outX * long, slope - long * 0.9, outZ * long]), tint: mixTint(tint, 1 + share * 0.9) };
    });
  });
  for (let ring = 0; ring + 1 < rings.length; ring += 1) for (let side = 0; side < DRIP_SIDES; side += 1) {
    const after = (side + 1) % DRIP_SIDES;
    const [a, b, c, d] = [rings[ring + 1][side], rings[ring + 1][after], rings[ring][after], rings[ring][side]];
    const girth = (wide * Math.PI) / DRIP_SIDES;
    const uvs = [[side, a], [side + 1, b], [side + 1, c], [side, d]].map(([across, corner]): [number, number] => [(across as number) * girth, (corner as typeof a).spot[1]]);
    writer.quad(a.spot, b.spot, c.spot, d.spot, { normals: [a.normal, b.normal, c.normal, d.normal], uvs, tints: [a.tint, b.tint, c.tint, d.tint] });
  }
}
