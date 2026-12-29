import { findNoise } from "@/rules/world3d/templates/terrain";
import { findCross, subtract, type Triple } from "./draw-vault";
import { mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";

const COLUMNS = { light: 3, high: 9 } as const;
/// Стерто щонайбільше на долоню: для правил сходи лишаються рівним схилом.
const [SAG, RAGGED, CHIP, BLUNT] = [0.035, 0.04, 0.07, 0.03];
/// Бруд лежить у кутах, а ребро, по якому ходять, світле.
const TONES = [0.5, 0.86, 1.16, 1.02, 0.55] as const;
/// Посередині, де ставлять ногу, камінь витертий до світлого; під стінами лишається темним.
const [TRODDEN, UNTRODDEN] = [1.22, 0.74] as const;

const findSag = (across: number) => SAG * Math.max(0, 1 - (across * 2 - 1) ** 2);
/// Наскільки сходинку стерто: across — упоперек маршу, depth — від ребра вглиб, обидва від 0 до 1.
export const findStepWear = (across: number, depth: number) => findSag(across) * (depth < 0.5 ? 1 - depth * 0.4 : 1.4 - depth * 1.2);

type Step = { width: number; base: number; below: number; top: number; front: number; back: number; isLast: boolean };

/// Сходинка, витесана в породі: посередині стерта, ребро вищерблене, боки не під лінійку.
export function drawWornStep(writer: MeshWriter, { width, base, below, top, front, back, isLast }: Step, tint: Tint, dice: Dice) {
  const columns = COLUMNS[writer.isLight ? "light" : "high"];
  writer.use({ layer: "hewn", tint });
  const seed = dice.between(0, 90_000);
  const [left, right] = [dice.between(0, RAGGED), dice.between(0, RAGGED)];
  const grid = Array.from({ length: columns + 1 }, (_, column) => {
    const across = column / columns;
    const x = -width / 2 + left + across * (width - left - right);
    const sag = findSag(across);
    const bitten = Math.max(0, findNoise(x * 1000 + seed, 0, 420)) * RAGGED + (dice.roll() < 0.16 ? dice.between(0.4, 1) * CHIP : 0);
    const uneven = findNoise(x * 1000, seed, 600) * 0.012;
    const edge = front + bitten;
    return [[x, below, front], [x, Math.max(below, top - BLUNT - bitten * 0.6 - sag), edge], [x, top - sag - bitten * 0.25, edge + BLUNT], [x, top - sag * 0.8 + uneven, (front + back) / 2], [x, top - sag * 0.2, back]] satisfies Triple[];
  });
  const runs = grid.map((profile) => profile.reduce<number[]>((sums, spot, row) => [...sums, row ? sums[row - 1] + Math.hypot(...subtract(spot, profile[row - 1])) : 0], []));
  const tones = TONES.map((tone) => mixTint(tint, tone));
  const findTone = (column: number, row: number) => mixTint(tones[row], UNTRODDEN + (TRODDEN - UNTRODDEN) * Math.sin((Math.PI * column) / columns));
  const findFacing = (column: number, row: number) => findCross(subtract(grid[column][Math.min(4, row + 1)], grid[column][Math.max(0, row - 1)]), subtract(grid[Math.min(columns, column + 1)][row], grid[Math.max(0, column - 1)][row]));
  for (let column = 0; column < columns; column += 1) for (let row = 0; row < 4; row += 1) {
    const corners = [[column + 1, row], [column, row], [column, row + 1], [column + 1, row + 1]] as const;
    const read = <T>(find: (column: number, row: number) => T) => corners.map(([at, line]) => find(at, line)) as [T, T, T, T];
    writer.quad(...read((at, line) => grid[at][line]), { normals: read(findFacing), uvs: read((at, line): [number, number] => [grid[at][line][0], front * 1.7 + runs[at][line]]), tints: read(findTone) });
  }
  for (const [profile, side] of [[grid[0], -1], [grid[columns], 1]] as const) for (let row = 0; row < 4; row += 1) {
    const [near, far] = side > 0 ? [profile[row + 1], profile[row]] : [profile[row], profile[row + 1]];
    writer.quad([near[0], base, near[2]], [far[0], base, far[2]], far, near, { tints: [tones[0], tones[0], tones[1], tones[1]] });
  }
  if (isLast) for (let column = 0; column < columns; column += 1) {
    const [near, far] = [grid[column][4], grid[column + 1][4]];
    writer.quad([near[0], base, back], [far[0], base, back], far, near);
  }
  writer.lid(0, (front + back) / 2, width - left - right, back - front, base, top);
}
