import { bendPath, carveMound, carveSpike, carveTube, mixAt, pressDark, SIDES, type At, type BodyPose, type Ctx } from "./carving";
import { mix } from "./effect-brushes";
import { carveDisc, grey } from "./molded";

/// Корінь по колу, довжина, загин і товщина: жодні два щупальця не однакові.
const ARMS = [[0.1, 0.98, 1.5, 0.3], [1.15, 0.6, -2.1, 0.2], [2.05, 0.9, -1.2, 0.33], [3.2, 0.66, 2.3, 0.2], [4.1, 0.99, -1.6, 0.28], [5.25, 0.74, 1.9, 0.24]] as const;
/// Щупальця бʼють із однієї ями: товсті біля кореня, кінчики закручені; open — наскільки вилізли.
export const carveTentacles = (ctx: Ctx, { stir, open }: BodyPose) => {
  carveMound(ctx, [0, 0], [0.3, 0.27], 0.42);
  for (const [index, [angle, long, curl, thick]] of ARMS.entries()) {
    const writhe = stir * (index % 2 ? -0.42 : 0.34), far = long * mix(0.25, 1, open);
    const at = (share: number): At => { const turn = angle + curl * share ** 4 * 0.8 + writhe * Math.sin(share * 4.2), reach = mix(0.12, far, share ** 0.85 * (1 - Math.max(0, share - 0.8) * 0.5)); return [Math.cos(turn) * reach, Math.sin(turn) * reach]; };
    const path = [0, 0.2, 0.4, 0.6, 0.8, 1].map(at), line = bendPath(path), side = Math.sign(curl) * 0.26;
    carveTube(ctx, path, [thick, 0.02], 0.62 + index % 3 * 0.17);
    /// Присоски сидять на внутрішньому боці загину.
    for (let sucker = 4; sucker < line.length - 4; sucker += 4) {
      const [x, y] = line[sucker], [nextX, nextY] = line[sucker + 1], slim = mix(thick, 0.02, sucker / line.length), run = Math.hypot(nextX - x, nextY - y) || 1, spot: At = [x - (nextY - y) / run * slim * side, y + (nextX - x) / run * slim * side];
      pressDark(ctx, () => carveDisc(ctx, spot, [slim * 0.2, slim * 0.2], 0.22));
      carveDisc(ctx, spot, [slim * 0.11, slim * 0.11], 1);
    }
  }
  pressDark(ctx, () => carveMound(ctx, [0, 0], [0.24, 0.21], 0.02));
};

/// Кінь у скоку: згори це круп, боки, шия з гривою на один бік і довга голова; з ніг видно самі копита.
export const carveHorse = (ctx: Ctx, { stir }: BodyPose) => {
  /// Шия йде вбік дугою, а морда дивиться вперед: пряма товста шия зливалася з тулубом у собаку на боці.
  const nod = stir * 0.05, neck: readonly At[] = [[0.06, 0.02], [0.27, 0.12 + nod], [0.48, 0.1 + nod]], poll: At = [0.5, 0.09 + nod], nose: At = [0.88, -0.02 + nod * 2];
  for (const side of SIDES) {
    const kick = side * stir * 0.12;
    carveTube(ctx, [[-0.46, side * 0.13], [-0.62 - kick, side * 0.2], [-0.76 - kick, side * 0.18]], [0.15, 0.07], 0.26);
    carveTube(ctx, [[0, side * 0.12], [0.13 + kick, side * 0.19], [0.25 + kick, side * 0.17]], [0.13, 0.08], 0.26);
  }
  for (const [index, sway] of [-0.08, 0.02, 0.12].entries()) carveTube(ctx, [[-0.6, 0], [-0.78, sway * 0.6 + stir * 0.08], [-0.99 + index * 0.05, sway + stir * 0.2]], [0.13, 0.03], 0.1 + index * 0.05);
  carveMound(ctx, [-0.22, 0], [0.42, 0.205], 0.68);
  for (const side of SIDES) carveMound(ctx, [-0.43, side * 0.07], [0.22, 0.17], 0.76, side * 0.2);
  carveMound(ctx, [-0.02, 0], [0.2, 0.225], 0.74);
  pressDark(ctx, () => {
    carveTube(ctx, [[-0.6, 0], [-0.4, 0.01], [-0.24, 0]], [0.02, 0.02], 0.5);
    carveTube(ctx, [[0.1, -0.16], [0.17, 0.02], [0.12, 0.19]], [0.05, 0.05], 0.16);
    carveTube(ctx, neck, [0.31, 0.19], 0.84);
    carveTube(ctx, [[0.41, 0], [0.43, 0.1 + nod], [0.4, 0.2]], [0.03, 0.03], 0.2);
    carveTube(ctx, [poll, mixAt(poll, nose, 0.25), mixAt(poll, nose, 0.7), nose], [0.25, 0.14], 0.96);
    carveMound(ctx, mixAt(poll, nose, 0.2), [0.16, 0.115], 0.98, -0.28);
    carveMound(ctx, mixAt(poll, nose, 0.98), [0.055, 0.07], 0.62);
    for (const side of SIDES) carveSpike(ctx, [poll[0] + 0.03, poll[1] + side * 0.07], [poll[0] - 0.08, poll[1] + side * 0.16], 0.08, 0.9);
    for (const side of SIDES) carveMound(ctx, [nose[0] - 0.01, nose[1] + side * 0.028], [0.02, 0.013], 0.1);
    /// Грива темна й суцільна вздовж хребта шиї, рваний лише її край: ясні пасма читалися смугами.
    for (const [share, long, height] of [[0, 0.07, 0.14], [0.13, 0.12, 0.25], [0.27, 0.08, 0.16], [0.4, 0.14, 0.27], [0.53, 0.09, 0.15], [0.66, 0.13, 0.25], [0.79, 0.07, 0.14], [0.92, 0.1, 0.22]] as const) {
      const root: At = [mix(0.02, 0.52, share), mix(0.03, 0.12, Math.sin(share * Math.PI * 0.7)) + nod];
      carveTube(ctx, [root, [root[0] - 0.04, root[1] + long * 0.6], [root[0] - 0.12, root[1] + long + stir * 0.03]], [0.13, 0.05], height);
    }
    carveTube(ctx, [mixAt(poll, nose, 0.3), poll, [0.42, 0.11 + nod]], [0.03, 0.08], 0.12);
  });
};

/// Клинок вістрям уздовж +x: дві грані, діл, гарда й руківʼя.
const carveShaft = (ctx: Ctx) => {
  carveTube(ctx, [[-0.86, 0], [-0.1, 0.01], [0.62, 0]], [0.09, 0.075], 0.5);
  pressDark(ctx, () => { for (let wrap = 0; wrap < 6; wrap++) carveTube(ctx, [[-0.5 - wrap * 0.06, -0.045], [-0.525 - wrap * 0.06, 0.045]], [0.016, 0.016], 0.2); });
  carveMound(ctx, [-0.87, 0], [0.08, 0.08], 0.95);
};

/// Молот: важка голова впоперек держака, з темними пасками окуття.
export const carveHammer = (ctx: Ctx) => {
  carveShaft(ctx);
  carveTube(ctx, [[0.66, -0.4], [0.66, 0], [0.66, 0.4]], [0.36, 0.36], 0.8);
  for (const side of SIDES) carveTube(ctx, [[0.48, side * 0.42], [0.84, side * 0.42]], [0.12, 0.12], 1);
  pressDark(ctx, () => { for (const side of SIDES) carveTube(ctx, [[0.5, side * 0.26], [0.82, side * 0.26]], [0.03, 0.03], 0.25); });
  carveMound(ctx, [0.66, 0], [0.12, 0.12], 1);
};

export const carveScythe = (ctx: Ctx) => {
  carveShaft(ctx);
  carveTube(ctx, [[0.6, 0.06], [0.74, -0.2], [0.66, -0.55], [0.36, -0.86]], [0.22, 0.012], 0.95);
  pressDark(ctx, () => carveTube(ctx, [[0.62, -0.04], [0.68, -0.26], [0.58, -0.54]], [0.03, 0.01], 0.4));
  carveMound(ctx, [0.6, 0.02], [0.11, 0.11], 0.85);
};

/// Одне мокре кільце: з них на мапі щокадру складається живе тіло.
export const carveWorm = (ctx: Ctx) => {
  carveMound(ctx, [0, 0], [0.93, 0.93], 0.86);
  carveMound(ctx, [-0.12, -0.12], [0.6, 0.6], 1);
};

export const carveSword = (ctx: Ctx) => {
  const blade: readonly At[] = [[-0.3, 0.085], [0.62, 0.07], [0.96, 0]];
  for (const [side, height] of [[-1, 0.98], [1, 0.56]] as const) {
    ctx.fillStyle = grey(height);
    ctx.beginPath();
    ctx.moveTo(-0.3, 0);
    blade.forEach(([x, wide]) => ctx.lineTo(x, wide * side));
    ctx.fill();
  }
  pressDark(ctx, () => carveTube(ctx, [[-0.26, 0], [0.1, 0], [0.42, 0]], [0.034, 0.012], 0.24));
  carveTube(ctx, [[-0.29, -0.33], [-0.34, -0.12], [-0.34, 0.12], [-0.29, 0.33]], [0.085, 0.085], 0.86);
  for (const side of SIDES) carveMound(ctx, [-0.28, side * 0.34], [0.06, 0.06], 1);
  carveTube(ctx, [[-0.36, 0], [-0.52, 0], [-0.68, 0]], [0.085, 0.07], 0.5);
  pressDark(ctx, () => { for (let wrap = 0; wrap < 5; wrap++) carveTube(ctx, [[-0.42 - wrap * 0.055, -0.04], [-0.445 - wrap * 0.055, 0.04]], [0.014, 0.014], 0.2); });
  carveMound(ctx, [-0.74, 0], [0.085, 0.085], 1);
};

function carveBone(ctx: Ctx, from: At, to: At, thick: number, height = 0.86): void {
  carveTube(ctx, [from, mixAt(from, to, 0.5), to], [thick, thick], height);
  for (const end of [from, to]) carveMound(ctx, end, [thick * 0.95, thick * 0.85], height + 0.08);
}

/// Кістки встають із купи: кожна летить зі свого місця в ній на своє місце в тілі.
export const carveSkeleton = (ctx: Ctx, { stir, open }: BodyPose) => {
  let bone = 0;
  const place = (at: At): At => { const angle = ++bone * 2.4, far = 0.12 + bone * 0.618 % 1 * 0.38; return mixAt([Math.cos(angle) * far, Math.sin(angle) * far], at, open); };
  const lay = (from: At, to: At, thick: number, height?: number) => carveBone(ctx, place(from), place(to), thick, height);
  for (const side of SIDES) {
    const step = side * stir * 0.12;
    lay([-0.4, side * 0.12], [-0.42 + step, side * 0.34], 0.085, 0.5);
    lay([-0.42 + step, side * 0.35], [-0.68 + step, side * 0.38], 0.07, 0.42);
    carveMound(ctx, place([-0.4, side * 0.11]), [0.12, 0.11], 0.66);
  }
  for (let rib = 0; rib < 6; rib++) for (const side of SIDES) {
    const x = 0.2 - rib * 0.085, wide = 0.31 - Math.abs(rib - 1.6) * 0.035;
    carveTube(ctx, [place([x, side * 0.02]), mixAt([x, side * wide * 0.4], [x + 0.03, side * wide * 0.8], open), place([x + 0.08, side * wide])], [0.045, 0.034], 0.72 - rib * 0.03);
  }
  for (let spine = 0; spine < 9; spine++) carveMound(ctx, place([0.24 - spine * 0.078, stir * 0.02 * Math.sin(spine)]), [0.035, 0.05], 0.95);
  for (const side of SIDES) {
    const reach = side * stir * 0.1;
    lay([0.24, side * 0.05], [0.2, side * 0.38], 0.05);
    lay([0.2, side * 0.4], [0.36 + reach, side * 0.58], 0.075);
    lay([0.38 + reach, side * 0.58], [0.64 + reach, side * 0.42], 0.06);
    for (const finger of [-0.09, -0.03, 0.03, 0.09]) carveTube(ctx, [place([0.67 + reach, side * 0.41 + finger * 0.5]), place([0.76 + reach, side * 0.39 + finger]), place([0.84 + reach, side * 0.35 + finger * 1.2])], [0.032, 0.018], 0.92);
  }
  const [x, y] = mixAt([0.12, -0.05], [0.4, stir * 0.03], open);
  carveMound(ctx, [x, y], [0.18, 0.155], 1);
  carveMound(ctx, [x + 0.15, y], [0.08, 0.1], 0.86);
  pressDark(ctx, () => { for (const side of SIDES) carveDisc(ctx, [x + 0.1, y + side * 0.07], [0.042, 0.038], 0.03); carveDisc(ctx, [x + 0.165, y], [0.022, 0.018], 0.05); for (const tooth of [-0.05, -0.025, 0, 0.025, 0.05]) carveDisc(ctx, [x + 0.215, y + tooth], [0.02, 0.004], 0.1); });
};

/// Плита з відколотими кутами: верх рівний і світлий, скіс довкола темніший.
function carveSlab(ctx: Ctx, [x, y]: At, [long, wide]: At, height: number, turn: number): void {
  const corners = Array.from({ length: 7 }, (_, corner) => { const angle = corner / 7 * Math.PI * 2 + Math.sin(corner * 5.1 + x * 9) * 0.22, reach = 0.86 + 0.16 * Math.sin(corner * 3.7 + y * 11); return [Math.cos(angle) * reach, Math.sin(angle) * reach] as const; });
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  for (const [scale, share] of [[1, 0.5], [0.86, 0.78], [0.72, 1]] as const) {
    ctx.fillStyle = grey(height * share);
    ctx.beginPath();
    corners.forEach(([across, aside]) => ctx.lineTo(across * long * scale, aside * wide * scale));
    ctx.fill();
  }
  ctx.restore();
}

/// Місце плити, її розмір, висота й поворот; права рука важча за ліву.
const SLABS: readonly (readonly [at: At, size: At, height: number, turn: number])[] = [
  [[-0.34, 0.2], [0.24, 0.17], 0.34, 0.2], [[-0.32, -0.2], [0.22, 0.17], 0.34, -0.2], [[0.34, 0.5], [0.3, 0.17], 0.4, -0.15], [[0.32, -0.48], [0.28, 0.15], 0.4, 0.15],
  [[-0.02, 0.02], [0.33, 0.5], 0.66, 0.06], [[0.03, 0.5], [0.34, 0.28], 0.86, 0.35], [[0.03, -0.49], [0.31, 0.26], 0.82, -0.3],
  [[0.6, 0.5], [0.28, 0.25], 0.8, -0.2], [[0.56, -0.47], [0.24, 0.22], 0.76, 0.25], [[0.28, 0], [0.2, 0.18], 1, 0.08],
];
/// Ґолем складається з кількох великих плит: між ними лишаються щілини, крізь які світить жар.
export const carveGolem = (ctx: Ctx, { stir, open }: BodyPose) => SLABS.forEach(([[x, y], size, height, turn], index) => {
  const angle = index * 2.4, step = x > 0.3 && y ? Math.sign(y) * stir * 0.07 : 0, [atX, atY] = mixAt([Math.cos(angle) * 0.7, Math.sin(angle) * 0.7], [x + step, y], open);
  carveSlab(ctx, [atX, atY], size, height, turn + (1 - open) * angle);
});

/// Вогняний велетень: роги, плечі й кулаки обвуглені, решту домальовує живе полумʼя.
export const carveFlame = (ctx: Ctx, { stir }: BodyPose) => {
  for (const lick of [-0.34, -0.12, 0.14, 0.32]) carveTube(ctx, [[-0.2, lick], [-0.5, lick * 1.2 + stir * 0.06], [-0.78 + Math.abs(lick) * 0.4, lick * 1.5 - stir * 0.1]], [0.26, 0.03], 0.36);
  for (const side of SIDES) {
    const swing = side * stir * 0.09;
    carveTube(ctx, [[0, side * 0.42], [0.24, side * 0.68], [0.5 + swing, side * 0.5]], [0.27, 0.17], 0.6);
    carveMound(ctx, [0.55 + swing, side * 0.47], [0.14, 0.12], 0.72);
    for (const claw of [-0.07, 0, 0.07]) carveSpike(ctx, [0.62 + swing, side * 0.45 + claw], [0.78 + swing, side * 0.4 + claw * 1.3], 0.06, 1);
  }
  carveMound(ctx, [-0.08, 0], [0.32, 0.5], 0.66);
  for (const side of SIDES) { carveMound(ctx, [0, side * 0.4], [0.22, 0.2], 0.84); carveTube(ctx, [[0.18, side * 0.1], [0.14, side * 0.28], [0.36, side * 0.34]], [0.1, 0.02], 1); }
  carveMound(ctx, [0.24, stir * 0.03], [0.18, 0.155], 0.94);
  pressDark(ctx, () => { for (const [from, to] of [[[-0.3, -0.2], [0, -0.05]], [[0, -0.05], [-0.06, 0.24]], [[0.02, 0.32], [0.12, 0.5]], [[-0.1, -0.44], [0.12, -0.34]]] as const) carveTube(ctx, [from, mixAt(from, to, 0.4), to], [0.03, 0.012], 0.06); });
};

/// Тінь без ніг: клобук, довгі руки з довгими пальцями, а нижче — подертий шлейф.
export const carveShade = (ctx: Ctx, { stir }: BodyPose) => {
  for (const [index, rag] of [-0.3, -0.16, 0, 0.13, 0.27].entries()) carveTube(ctx, [[-0.08, rag * 0.7], [-0.45, rag * 0.9 + stir * 0.08 * (index % 2 ? 1 : -1)], [-0.94 + Math.abs(rag) * 0.9 + index % 2 * 0.08, rag * 0.6 + stir * 0.16]], [0.3, 0.02], 0.26 + index % 2 * 0.16);
  for (const side of SIDES) {
    const reach = side * stir * 0.12, palm: At = [0.66 + reach, side * 0.4];
    carveTube(ctx, [[0.06, side * 0.24], [0.2, side * 0.62], [0.46 + reach, side * 0.6], palm], [0.32, 0.05], 0.4);
    for (const finger of [-0.15, -0.05, 0.05, 0.13]) carveTube(ctx, [palm, [palm[0] + 0.12, palm[1] + finger * 0.8], [palm[0] + 0.28 - Math.abs(finger) * 0.4, palm[1] + finger - side * 0.05]], [0.04, 0.008], 0.6);
  }
  carveMound(ctx, [-0.12, 0], [0.34, 0.36], 0.4);
  carveMound(ctx, [0.02, 0], [0.24, 0.34], 0.52);
  carveMound(ctx, [0.24, stir * 0.03], [0.24, 0.19], 0.74);
  pressDark(ctx, () => carveMound(ctx, [0.36, stir * 0.03], [0.1, 0.11], 0.08));
};

/// Пагорб із вежею, а над дахом зоря: видіння, якого нема з чого зліпити серед істот.
export const carveVision = (ctx: Ctx, { stir }: BodyPose) => {
  for (const [x, reach] of [[-0.3, 0.86], [0.02, 0.99], [0.32, 0.8]] as const) carveSpike(ctx, [x, 0.5], [x * 0.7, reach], 0.4, 0.34);
  carveMound(ctx, [0, 0.46], [0.74, 0.22], 0.56);
  carveTube(ctx, [[0, 0.4], [0, 0.05], [0, -0.28]], [0.42, 0.34], 0.82);
  for (const side of [-0.18, 0, 0.18]) carveMound(ctx, [side, -0.3], [0.075, 0.1], 0.96);
  carveSpike(ctx, [0, -0.34], [0, -0.62], 0.3, 0.9);
  pressDark(ctx, () => {
    carveTube(ctx, [[-0.5, 0.42], [0, 0.36], [0.5, 0.42]], [0.05, 0.05], 0.12);
    carveTube(ctx, [[-0.2, -0.24], [0, -0.23], [0.2, -0.24]], [0.035, 0.035], 0.12);
    carveTube(ctx, [[0, 0.4], [0, 0.3], [0, 0.2]], [0.13, 0.11], 0.04);
    carveMound(ctx, [0, -0.06], [0.05, 0.08], 0.04);
  });
  for (let ray = 0; ray < 8; ray++) carveSpike(ctx, [0, -0.82], [Math.cos(ray * Math.PI / 4 + stir * 0.1) * (ray % 2 ? 0.1 : 0.22), -0.82 + Math.sin(ray * Math.PI / 4 + stir * 0.1) * (ray % 2 ? 0.1 : 0.22)], 0.07, 1);
};

function carveLeaf(ctx: Ctx, root: At, angle: number, long: number, height: number): void {
  const tip: At = [root[0] + Math.cos(angle) * long, root[1] + Math.sin(angle) * long], middle = mixAt(root, tip, 0.5);
  carveMound(ctx, middle, [long * 0.52, long * 0.2], height, angle);
  pressDark(ctx, () => carveTube(ctx, [mixAt(root, tip, 0.12), middle, mixAt(root, tip, 0.88)], [0.014, 0.006], height * 0.45));
}

/// Дріада: поділ із кількох довгих листків, коси-ліани, руки-гілки й вінець із сучків.
const CROWN = [
  [3.1, 0.66, 0.2], [2.2, 0.56, 0.26], [-2.4, 0.6, 0.22], [1.35, 0.52, 0.2], [-1.5, 0.46, 0.26], [0.85, 0.36, 0.24], [-0.95, 0.4, 0.2],
  [2.7, 0.44, 0.42], [-2.95, 0.48, 0.38], [1.8, 0.4, 0.4], [-1.95, 0.36, 0.44], [1, 0.28, 0.4], [-1.1, 0.26, 0.38],
  [2.4, 0.26, 0.58], [-2.5, 0.3, 0.54], [-0.5, 0.2, 0.5], [0.4, 0.2, 0.56],
] as const;
const WREATH = [[3.05, 0.62, 0.34], [1.5, 0.27, 0.3], [-1.6, 0.25, 0.34], [2.1, 0.32, 0.4], [-2.25, 0.34, 0.36], [3, 0.36, 0.44], [0.95, 0.17, 0.5], [-0.9, 0.18, 0.46], [2.6, 0.2, 0.62], [-2.7, 0.22, 0.56], [0.2, 0.1, 0.6]] as const;
/// Гіллясті роги розходяться від скронь назад і вбік.
function carveAntlers(ctx: Ctx, [x, y]: At, stir: number): void {
  for (const side of SIDES) {
    const beam: At[] = [[x - 0.02, y + side * 0.1], [x + 0.08, y + side * 0.34], [x - 0.1, y + side * (0.6 + stir * 0.02)], [x - 0.42, y + side * 0.74]];
    carveTube(ctx, beam, [0.075, 0.03], 1);
    for (const [root, tip] of [[[x + 0.07, 0.3], [x + 0.36, 0.36]], [[x + 0.01, 0.46], [x + 0.24, 0.66]], [[x - 0.12, 0.61], [x + 0.02, 0.86]], [[x - 0.26, 0.68], [x - 0.24, 0.92]]] as const) carveTube(ctx, [[root[0], y + side * root[1]], mixAt([root[0], y + side * root[1]], [tip[0], y + side * tip[1]], 0.5), [tip[0], y + side * tip[1]]], [0.05, 0.014], 0.94);
  }
}

const carveWoodFolk = (ctx: Ctx, { stir }: BodyPose, isFey: boolean) => {
  const face: At = [0.26, stir * 0.03];
  for (const [index, [angle, long]] of ([[-1.2, 0.36], [1.1, 0.44], [-0.75, 0.52], [0.66, 0.5], [-0.27, 0.68], [0.24, 0.6]] as const).entries()) carveLeaf(ctx, [-0.16, angle * 0.1], Math.PI + angle + stir * 0.07, long, 0.3 + index % 3 * 0.06);
  /// Одна рука кличе вперед, друга відведена вбік: дзеркальні руки читалися жабʼячими.
  for (const [elbow, wrist] of [[[0.2, 0.42], [0.62 + stir * 0.05, 0.34]], [[0, -0.46], [0.2 - stir * 0.06, -0.76]]] as const) {
    carveTube(ctx, [[0.02, Math.sign(elbow[1]) * 0.18], elbow, wrist], [0.18, 0.07], 0.78);
    const ahead = Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]);
    for (const spread of [-0.5, 0, 0.45]) carveTube(ctx, [wrist, mixAt(wrist, [wrist[0] + Math.cos(ahead + spread) * 0.2, wrist[1] + Math.sin(ahead + spread) * 0.2], 0.5), [wrist[0] + Math.cos(ahead + spread * 1.2) * 0.2, wrist[1] + Math.sin(ahead + spread * 1.2) * 0.2]], [0.04, 0.012], 0.86);
  }
  carveMound(ctx, [-0.02, 0], [0.24, 0.31], 0.9);
  carveMound(ctx, face, [0.15, 0.13], 1);
  /// Крона росте з плечей і маківки: ярус темніший, ярус ясніший, край рваний, обличчя визирає спереду.
  if (isFey) carveAntlers(ctx, face, stir);
  pressDark(ctx, () => {
    if (!isFey) for (const [index, [angle, long, height]] of CROWN.entries()) {
      const heading = angle + stir * (index % 2 ? 0.06 : -0.04), root: At = [-0.13 + Math.cos(heading) * long * 0.18, Math.sin(heading) * long * 0.2];
      carveLeaf(ctx, root, heading, long, height);
    }
    for (const [angle, long, height] of WREATH) carveLeaf(ctx, [face[0] - 0.05, face[1]], angle + stir * 0.05, long, height);
  });
};
export const carveDryad = (ctx: Ctx, pose: BodyPose) => carveWoodFolk(ctx, pose, false);
/// Фея — та сама лісова постать, вища, без крони, з гіллястими рогами.
export const carveFey = (ctx: Ctx, pose: BodyPose) => carveWoodFolk(ctx, pose, true);
