import { finish, loft, mix, type BoneSeed, type Corner, type Dye, type GrownBody, type Ring, type Spot } from "./grown-bodies";

export type Key = readonly [bone: string, at: Spot, wide: number, deep?: number];
export const SIDES = [["L", 1], ["R", -1]] as const;
const EYE: Dye = [0, 0, 0, 3];
export const flip = ([x, y, z]: Spot, side: number): Spot => [x * side, y, z];

/// Кільця між опорними точками; кістка плавно передає шкіру наступній.
export function stretch(find: (name: string) => number, keys: readonly Key[], steps: number): Ring[] {
  const between = keys.slice(1).flatMap(([nextBone, nextAt, nextWide, nextDeep = nextWide], row) => {
    const [bone, at, wide, deep = wide] = keys[row];
    return Array.from({ length: steps }, (_, step): Ring => {
      const share = step / steps;
      const soft = share * share * (3 - 2 * share);
      return { at: [0, 1, 2].map((axis) => mix(at[axis], nextAt[axis], share)) as unknown as Spot, wide: mix(wide, nextWide, soft), deep: mix(deep, nextDeep, soft), bone: find(bone), next: find(nextBone), share };
    });
  });
  const [bone, at, wide, deep = wide] = keys[keys.length - 1];
  return [...between, { at, wide, deep, bone: find(bone) }];
}

export const findIn = (seeds: readonly BoneSeed[]) => (name: string) => seeds.findIndex(([own]) => own === name);
export const growEyes = (bone: number, x: number, y: number, z: number, size: number): Corner[] => SIDES.flatMap(([, side]) =>
  loft([-1, -0.6, 0, 0.6, 1].map((up): Ring => ({ at: [side * x, y + up * size * 0.6, z], wide: size * Math.sqrt(1.01 - up * up), deep: size * 0.6 * Math.sqrt(1.01 - up * up), bone })), { dye: EYE, sides: 7 }));

const FLAME_TALL = 2.35;
/// Велетень без ніг: важкі руки й плечі на стовпі вогню, що розтікається по землі.
export function growFlame(): GrownBody {
  const seeds: BoneSeed[] = [
    ["root", null, [0, 0, 0]], ["waist", "root", [0, 0.75, 0]], ["chest", "waist", [0, 1.2, 0]], ["head", "chest", [0, 1.76, 0.04]],
    ...SIDES.flatMap(([name, side]): BoneSeed[] => [[`arm${name}`, "chest", [side * 0.4, 1.6, 0]], [`fore${name}`, `arm${name}`, [side * 0.7, 1.26, 0]], [`hand${name}`, `fore${name}`, [side * 0.8, 0.88, 0.1]]]),
  ];
  const find = findIn(seeds);
  const coal: Dye = [0, 0, 0, 0.6];
  const trunk = loft(stretch(find, [
    ["root", [0, -0.3, 0], 0.8], ["root", [0, 0, 0], 0.6], ["root", [0, 0.16, 0], 0.4], ["root", [0.03, 0.42, 0], 0.25], ["waist", [-0.02, 0.8, -0.02], 0.2, 0.17], ["waist", [0, 1.02, 0], 0.25, 0.2], ["chest", [0, 1.32, 0.02], 0.4, 0.27], ["chest", [0, 1.55, 0], 0.46, 0.28], ["chest", [0, 1.7, 0], 0.3, 0.2], ["chest", [0, 1.79, 0.02], 0.12],
    ["head", [0, 1.9, 0.06], 0.15, 0.16], ["head", [0, 2.02, 0.07], 0.165, 0.175], ["head", [0, 2.16, 0.04], 0.12, 0.13], ["head", [0, 2.34, -0.05], 0.01],
  ], 3), { dye: coal, sides: 18 });
  const arms = SIDES.flatMap(([name, side]) => [
    ...loft(stretch(find, [[`arm${name}`, flip([0.3, 1.66, 0], side), 0.13], [`arm${name}`, flip([0.45, 1.6, 0], side), 0.19], [`arm${name}`, flip([0.6, 1.4, 0], side), 0.13], [`fore${name}`, flip([0.7, 1.24, 0], side), 0.12], [`fore${name}`, flip([0.76, 1.04, 0.05], side), 0.17], [`hand${name}`, flip([0.8, 0.88, 0.1], side), 0.12], [`hand${name}`, flip([0.82, 0.74, 0.14], side), 0.16, 0.13], [`hand${name}`, flip([0.82, 0.64, 0.16], side), 0.05]], 3), { dye: coal, sides: 12 }),
    ...[-0.1, 0, 0.1].flatMap((lean) => loft(stretch(find, [[`hand${name}`, flip([0.82 + lean, 0.7, 0.18], side), 0.055], [`hand${name}`, flip([0.84 + lean * 1.5, 0.56, 0.24], side), 0.045], [`hand${name}`, flip([0.82 + lean * 1.7, 0.44, 0.33], side), 0.004]], 2), { dye: coal, sides: 6 })),
  ]);
  return finish(seeds, [...trunk, ...arms, ...growEyes(find("head"), 0.066, 2.03, 0.225, 0.034)], FLAME_TALL);
}

const SHADE_TALL = 2.5;
/// Худа висока тінь: витягнута голова, руки до колін і довгі кігті; ніг немає, поділ рветься на дим.
export function growShade(): GrownBody {
  const seeds: BoneSeed[] = [
    ["root", null, [0, 0, 0]], ["waist", "root", [0, 0.95, 0]], ["chest", "waist", [0, 1.32, 0]], ["head", "chest", [0, 1.9, 0.06]],
    ...SIDES.flatMap(([name, side]): BoneSeed[] => [[`arm${name}`, "chest", [side * 0.22, 1.76, 0]], [`fore${name}`, `arm${name}`, [side * 0.42, 1.28, -0.05]], [`hand${name}`, `fore${name}`, [side * 0.5, 0.8, 0.1]]]),
  ];
  const find = findIn(seeds);
  const gloom: Dye = [0, 0.2, 0, 0.7];
  const body = loft(stretch(find, [
    ["root", [0, 0, 0], 0.36, 0.3], ["root", [0.02, 0.35, 0], 0.25, 0.2], ["waist", [-0.01, 0.8, 0], 0.13, 0.1], ["waist", [0, 1.05, -0.01], 0.095, 0.075], ["chest", [0, 1.36, 0], 0.165, 0.11], ["chest", [0, 1.64, 0], 0.22, 0.12], ["chest", [0, 1.79, 0.01], 0.17, 0.09], ["chest", [0, 1.87, 0.04], 0.05],
    ["head", [0, 1.95, 0.09], 0.055, 0.075], ["head", [0, 2.08, 0.12], 0.085, 0.115], ["head", [0, 2.2, 0.08], 0.095, 0.125], ["head", [0, 2.29, 0.02], 0.075, 0.095], ["head", [0, 2.33, -0.05], 0.004],
  ], 3), { dye: gloom, sides: 14 });
  const arms = SIDES.flatMap(([name, side]) => [
    ...loft(stretch(find, [[`arm${name}`, flip([0.14, 1.78, 0], side), 0.06], [`arm${name}`, flip([0.24, 1.75, 0], side), 0.075], [`arm${name}`, flip([0.36, 1.46, -0.03], side), 0.042], [`fore${name}`, flip([0.42, 1.28, -0.05], side), 0.05], [`fore${name}`, flip([0.47, 1.0, 0.03], side), 0.036], [`hand${name}`, flip([0.5, 0.8, 0.1], side), 0.032], [`hand${name}`, flip([0.51, 0.7, 0.13], side), 0.03, 0.055], [`hand${name}`, flip([0.51, 0.65, 0.14], side), 0.01]], 3), { dye: gloom, sides: 8 }),
    ...[-1.5, -0.5, 0.5, 1.5].flatMap((finger) => loft(stretch(find, [[`hand${name}`, flip([0.51 + finger * 0.012, 0.7, 0.13 + finger * 0.03], side), 0.019], [`hand${name}`, flip([0.55 + finger * 0.03, 0.55, 0.16 + finger * 0.055], side), 0.017], [`hand${name}`, flip([0.51 + finger * 0.04, 0.34 + Math.abs(finger) * 0.05, 0.24 + finger * 0.07], side), 0.002]], 2), { dye: gloom, sides: 5 })),
  ]);
  /// Дрантя з плечей і рук тягнеться назад.
  const rags = SIDES.flatMap(([name, side]) => ([[0.18, 1.74, "chest", 0.8], [0.34, 1.5, `arm${name}`, 0.55], [0.08, 1.6, "chest", 1]] as const).flatMap(([x, y, bone, long]) =>
    loft(stretch(find, [[bone, flip([x, y, -0.08], side), 0.09, 0.02], [bone, flip([x * 1.25, y - 0.35 * long, -0.24], side), 0.075, 0.015], ["waist", flip([x * 1.5, y - 0.85 * long, -0.36], side), 0.004]], 3), { dye: gloom, sides: 6 })));
  return finish(seeds, [...body, ...arms, ...rags, ...growEyes(find("head"), 0.04, 2.13, 0.226, 0.015)], SHADE_TALL);
}

const [DRYAD_TALL, FEY_TALL] = [2.3, 2.75];
/// Лісова діва: стан зі скручених стовбурів, корені замість стоп, гілля на голові й листяна грива. Фея — вона ж без листяної спідниці, з оленячими рогами й пальцями-гілками.
export function growDryad(isFey = false): GrownBody {
  const seeds: BoneSeed[] = [
    ["root", null, [0, 0, 0]], ["waist", "root", [0, 0.9, 0]], ["chest", "waist", [0, 1.22, 0]], ["head", "chest", [0, 1.62, 0.02]],
    ...SIDES.flatMap(([name, side]): BoneSeed[] => [[`arm${name}`, "chest", [side * 0.2, 1.48, 0]], [`fore${name}`, `arm${name}`, [side * 0.36, 1.14, -0.02]], [`hand${name}`, `fore${name}`, [side * 0.42, 0.78, 0.1]]]),
  ];
  const find = findIn(seeds);
  const [bark, moss, leaf, heart]: Dye[] = [[0, 0.25, 0, 0.6], [0, 0.1, 0.7, 0.6], [0, 0, 1, 0.8], [0.45, 0, 0, 0.7]];
  const drop = isFey ? 0.24 : 0;
  const trunk = loft(stretch(find, [
    ["root", [0, 0.3, 0], 0.19, 0.17], ["root", [0.05, 0.62, 0], 0.14, 0.13], ["waist", [0.02, 0.92, 0], 0.18, 0.15], ["waist", [-0.02, 1.1, 0], 0.1, 0.085], ["chest", [0, 1.34, 0.02], 0.155, 0.11], ["chest", [0, 1.48, 0], 0.17, 0.09], ["chest", [0, 1.56, 0], 0.06, 0.055],
    ["head", [0, 1.64, 0.02], 0.05, 0.055], ["head", [0, 1.71, 0.05], 0.075, 0.085], ["head", [0, 1.83, 0.03], 0.09, 0.1], ["head", [0, 1.94, -0.01], 0.05, 0.06], ["head", [0, 1.98, -0.02], 0.01],
  ], 3), { dye: heart, sides: 14 });
  /// Два стовбури обвивають стан, як плющ.
  const vines = [0, Math.PI].flatMap((from) => loft(stretch(find, Array.from({ length: 9 }, (_, step): Key => {
    const [turn, up] = [from + step * 0.75, 0.05 + step * 0.17];
    const away = step < 2 ? 0.22 : 0.13 + 0.03 * Math.sin(step * 1.9);
    return [step < 5 ? "root" : step < 7 ? "waist" : "chest", [Math.cos(turn) * away, up, Math.sin(turn) * away * 0.85], 0.075 - step * 0.006];
  }), 3), { dye: bark, sides: 7 }));
  const roots = [0.3, 1.5, 2.6, 3.9, 5.1].flatMap((turn, at) => {
    const place = (away: number, up: number, lean = 0): Spot => [Math.cos(turn + lean) * away, up, Math.sin(turn + lean) * away];
    return loft(stretch(find, [["root", place(0.06, 0.48), 0.08], ["root", place(0.15, 0.2), 0.085], ["root", place(0.27, 0.05, 0.2), 0.055], ["root", place(0.42 + at % 2 * 0.1, -0.02, 0.5), 0.006]], 3), { dye: bark, sides: 7 });
  });
  const arms = SIDES.flatMap(([name, side]) => [
    ...loft(stretch(find, [[`arm${name}`, flip([0.12, 1.5, 0], side), 0.05], [`arm${name}`, flip([0.21, 1.46, 0], side), 0.058], [`fore${name}`, flip([0.36, 1.14, -0.02], side), 0.038], [`fore${name}`, flip([0.39, 0.98, 0.04], side), 0.046], [`hand${name}`, flip([0.42, 0.78, 0.1], side), 0.03], [`hand${name}`, flip([0.43, 0.7, 0.12], side), 0.012]], 3), { dye: bark, sides: 8 }),
    ...[-1, 0, 1].flatMap((finger) => loft(stretch(find, [[`hand${name}`, flip([0.42, 0.77, 0.1 + finger * 0.02], side), 0.018], [`hand${name}`, flip([0.45, 0.65 - drop * 0.4, 0.14 + finger * 0.05], side), 0.012], [`hand${name}`, flip([0.42 + finger * 0.03, 0.52 + Math.abs(finger) * 0.04 - drop, 0.2 + finger * 0.08], side), 0.002]], 2), { dye: bark, sides: 5 })),
    ...isFey ? growAntler(find, side, bark) : [
    ...loft(stretch(find, [["head", flip([0.05, 1.9, 0], side), 0.032], ["head", flip([0.17, 2.06, -0.03], side), 0.026], ["head", flip([0.19, 2.2, -0.06], side), 0.018], ["head", flip([0.29, 2.32, -0.04], side), 0.003]], 3), { dye: bark, sides: 6 }),
    ...loft(stretch(find, [["head", flip([0.17, 2.05, -0.03], side), 0.02], ["head", flip([0.29, 2.09, 0.03], side), 0.013], ["head", flip([0.36, 2.19, 0.05], side), 0.002]], 2), { dye: bark, sides: 5 })],
  ]);
  const growLeaf = (bone: string, at: Spot, way: Spot, wide: number) => {
    const place = (share: number, sag: number): Spot => [0, 1, 2].map((axis) => at[axis] + way[axis] * share - (axis === 1 ? sag : 0)) as unknown as Spot;
    return loft(stretch(find, [[bone, place(0, 0), 0.008], [bone, place(0.45, 0), wide, 0.01], [bone, place(1, 0.03), 0.002]], 2), { dye: leaf, sides: 6 });
  };
  const leaves = [
    ...Array.from({ length: 26 }, (_, at) => { const [turn, row] = [Math.PI * (0.98 + (at % 9) / 8 * 1.04), Math.floor(at / 9)]; return growLeaf("head", [Math.cos(turn) * 0.08, 1.93 - row * 0.09, Math.sin(turn) * 0.09], [Math.cos(turn) * 0.13, -0.16 - row * 0.05, Math.sin(turn) * 0.14], 0.045); }),
    ...SIDES.flatMap(([, side]) => (isFey ? [[0.2, 2.13], [0.35, 2.4]] : [[0.19, 2.19], [0.27, 2.3], [0.34, 2.17], [0.24, 2.08], [0.17, 2.1]]).map(([x, y], at) => growLeaf("head", [side * x, y, -0.03], [side * (at % 2 ? 0.1 : -0.05), 0.1 - at * 0.02, at % 2 ? 0.05 : -0.06], 0.032))),
    ...Array.from({ length: isFey ? 0 : 22 }, (_, at) => { const [turn, row] = [at / 11 * Math.PI * 2 + (at > 10 ? 0.28 : 0), at > 10 ? 1 : 0]; return growLeaf("waist", [Math.cos(turn) * 0.15, 1.0 - row * 0.12, Math.sin(turn) * 0.13], [Math.cos(turn) * 0.1, -0.24, Math.sin(turn) * 0.1], 0.06); }),
    ...SIDES.flatMap(([name, side]) => [0, 1, 2].map((at) => growLeaf(`arm${name}`, flip([0.18 + at * 0.03, 1.5 - at * 0.04, -0.03 + at * 0.03], side), flip([0.13, 0.03 - at * 0.05, -0.04 + at * 0.04], side), 0.042))),
  ].flat();
  const collar = loft(stretch(find, [["chest", [0, 1.36, 0.03], 0.162, 0.118], ["chest", [0, 1.49, 0], 0.178, 0.1], ["chest", [0, 1.52, 0], 0.14, 0.08]], 2), { dye: moss, sides: 12 });
  return finish(seeds, [...trunk, ...vines, ...roots, ...arms, ...leaves, ...collar, ...growEyes(find("head"), 0.036, 1.81, 0.112, 0.018)], isFey ? FEY_TALL : DRYAD_TALL);
}

const growAntler = (find: (name: string) => number, side: number, dye: Dye): Corner[] => ([
  [[0.05, 1.9, 0, 0.034], [0.2, 2.1, -0.08, 0.03], [0.37, 2.38, -0.1, 0.022], [0.33, 2.74, 0, 0.003]],
  [[0.1, 1.98, -0.03, 0.022], [0.14, 2.1, 0.12, 0.016], [0.12, 2.26, 0.2, 0.002]],
  [[0.24, 2.17, -0.08, 0.022], [0.39, 2.22, 0.04, 0.015], [0.48, 2.36, 0.1, 0.002]],
  [[0.36, 2.37, -0.1, 0.02], [0.49, 2.48, -0.06, 0.013], [0.54, 2.63, 0, 0.002]],
] as const).flatMap((branch) => loft(stretch(find, branch.map(([x, y, z, wide]: readonly [number, number, number, number]): Key => ["head", flip([x, y, z], side), wide]), 3), { dye, sides: 6 }));

const GOLEM_TALL = 2.2;
/// Велет з окремих тесаних плит каменю й металу на темному остові: у стиках лишаються щілини.
export function growGolem(): GrownBody {
  const seeds: BoneSeed[] = [
    ["root", null, [0, 0.95, 0]], ["spine", "root", [0, 1.1, 0]], ["chest", "spine", [0, 1.3, 0]], ["head", "chest", [0, 1.84, 0.05]],
    ...SIDES.flatMap(([name, side]): BoneSeed[] => [
      [`arm${name}`, "chest", [side * 0.5, 1.7, 0]], [`fore${name}`, `arm${name}`, [side * 0.64, 1.22, 0]], [`hand${name}`, `fore${name}`, [side * 0.7, 0.76, 0.06]],
      [`thigh${name}`, "root", [side * 0.22, 0.92, 0]], [`shin${name}`, `thigh${name}`, [side * 0.27, 0.52, 0.02]], [`foot${name}`, `shin${name}`, [side * 0.29, 0.13, 0]],
    ]),
  ];
  const find = findIn(seeds);
  const [stone, metal, frame]: Dye[] = [[0, 0, 0, 0.7], [1, 0, 0, 0.8], [0, 1, 0, 0.1]];
  let piece = 0;
  /// Плита від from до to зі збитими торцями; end — наскільки ширший чи вужчий її кінець.
  const plate = (bone: string, dye: Dye, from: Spot, to: Spot, wide: number, deep: number, end = 1): Corner[] => {
    const place = (share: number): Spot => [0, 1, 2].map((axis) => mix(from[axis], to[axis], share)) as unknown as Spot;
    const ring = (share: number, size: number): Ring => ({ at: place(share), wide: wide * size * mix(1, end, share), deep: deep * size * mix(1, end, share), bone: find(bone) });
    piece += 1;
    return loft([ring(0, 0.01), ring(0.001, 0.8), ring(0.12, 1), ring(0.88, 1), ring(0.999, 0.8), ring(1, 0.01)], { dye, sides: 8, isFlat: true, isBoxy: true, piece });
  };
  const rod = (bone: string, from: Spot, to: Spot, thick: number) => plate(bone, frame, from, to, thick, thick);
  const trunk = [
    ...rod("spine", [0, 0.86, 0], [0, 1.3, 0], 0.13), ...rod("chest", [0, 1.26, 0], [0, 1.8, 0], 0.24), ...rod("head", [0, 1.76, 0.03], [0, 2.1, 0.05], 0.09),
    ...plate("root", metal, [0, 0.82, 0], [0, 0.99, 0], 0.27, 0.2), ...plate("spine", stone, [0, 1.03, 0.01], [0, 1.22, 0.01], 0.2, 0.18, 1.12),
    ...plate("chest", stone, [0.19, 1.27, 0.08], [0.21, 1.75, 0.1], 0.165, 0.16, 1.18), ...plate("chest", stone, [-0.19, 1.27, 0.08], [-0.22, 1.72, 0.1], 0.165, 0.16, 1.2), ...plate("chest", metal, [0, 1.36, 0.27], [0, 1.6, 0.29], 0.075, 0.035, 0.7),
    ...plate("chest", stone, [0, 1.3, -0.17], [0, 1.82, -0.16], 0.36, 0.1, 1.1),
    ...plate("head", metal, [0, 1.87, 0.07], [0, 1.965, 0.08], 0.115, 0.12), ...plate("head", stone, [0, 2.005, 0.05], [0, 2.2, 0.03], 0.125, 0.135, 0.72),
  ];
  const limbs = SIDES.flatMap(([name, side]) => {
    const own = (bone: string, dye: Dye, from: Spot, to: Spot, wide: number, deep: number, end?: number) => plate(bone + name, dye, flip(from, side), flip(to, side), wide, deep, end);
    return [
      ...rod(`arm${name}`, flip([0.38, 1.66, 0], side), flip([0.63, 1.24, 0], side), 0.085), ...rod(`fore${name}`, flip([0.63, 1.28, 0], side), flip([0.7, 0.72, 0.06], side), 0.09), ...rod(`thigh${name}`, flip([0.18, 0.92, 0], side), flip([0.27, 0.5, 0.02], side), 0.09), ...rod(`shin${name}`, flip([0.27, 0.56, 0.02], side), flip([0.29, 0.08, 0], side), 0.085),
      ...own("arm", metal, [0.48, 1.58, 0], [0.56, 1.86, 0], 0.2, 0.21, 0.72), ...own("arm", stone, [0.62, 1.3, 0], [0.54, 1.53, 0], 0.125, 0.135, 1.08),
      ...own("fore", stone, [0.7, 0.88, 0.05], [0.645, 1.2, 0], 0.185, 0.18, 0.78), ...own("fore", metal, [0.708, 0.79, 0.06], [0.7, 0.86, 0.055], 0.15, 0.15),
      ...own("hand", stone, [0.72, 0.58, 0.09], [0.71, 0.76, 0.07], 0.13, 0.15),
      ...[-0.09, 0, 0.09].flatMap((far) => own("hand", stone, [0.7, 0.44, 0.13 + far * 1.25], [0.725, 0.56, 0.1 + far * 1.1], 0.05, 0.04)), ...own("hand", metal, [0.6, 0.5, 0.17], [0.63, 0.63, 0.13], 0.04, 0.045),
      ...own("thigh", stone, [0.265, 0.6, 0.01], [0.215, 0.84, 0], 0.15, 0.16, 1.08), ...own("shin", metal, [0.27, 0.485, 0.09], [0.268, 0.585, 0.09], 0.1, 0.09), ...own("shin", stone, [0.29, 0.17, 0], [0.275, 0.46, 0.01], 0.165, 0.17, 0.78),
      ...own("foot", stone, [0.3, 0, 0.05], [0.295, 0.14, 0.02], 0.17, 0.24, 0.8),
    ];
  });
  return finish(seeds, [...trunk, ...limbs, ...growEyes(find("head"), 0.05, 1.985, 0.175, 0.03)], GOLEM_TALL);
}
