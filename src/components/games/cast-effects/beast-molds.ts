import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import type { BeastForm, LimbForm } from "@/rules/world3d/spells/effect-steps";
import { bendPath, carveMound, carveSpike, carveTube, mixAt, pressDark, SIDES, type At, type BodyPose, type BodyShape, type Ctx } from "./carving";
import { mix } from "./effect-brushes";
import { carveDryad, carveFey, carveFlame, carveGolem, carveHorse, carveShade, carveSkeleton, carveSword, carveTentacles, carveVision, carveWorm } from "./figure-molds";
import { carveDisc, grey } from "./molded";

/// Лапа з кігтями, що виступає з-під тулуба.
function carvePaw(ctx: Ctx, root: At, foot: At, wide: number, claws: number): void {
  carveTube(ctx, [root, [mix(root[0], foot[0], 0.4), mix(root[1], foot[1], 0.7)], foot], [wide * 1.25, wide], 0.5);
  carveMound(ctx, foot, [wide * 0.7, wide * 0.58], 0.62);
  for (const toe of [-1, 0, 1]) carveSpike(ctx, [foot[0] + wide * 0.5, foot[1] + toe * wide * 0.32], [foot[0] + wide * 0.5 + claws, foot[1] + toe * wide * 0.4], wide * 0.2, 1);
}

const carveBear = (ctx: Ctx, { stir }: BodyPose) => {
  for (const side of SIDES) {
    carvePaw(ctx, [0.3, side * 0.28], [0.5 + side * stir * 0.13, side * 0.5], 0.23, 0.1);
    carvePaw(ctx, [-0.5, side * 0.3], [-0.42 - side * stir * 0.11, side * 0.52], 0.24, 0.08);
  }
  carveMound(ctx, [-0.82, 0], [0.1, 0.08], 0.5);
  carveMound(ctx, [-0.38, 0], [0.5, 0.42], 0.84);
  carveMound(ctx, [0.12, 0], [0.42, 0.38], 0.96);
  const sway = stir * 0.07;
  carveMound(ctx, [0.58, sway], [0.25, 0.225], 0.92);
  for (const side of SIDES) carveMound(ctx, [0.45, sway + side * 0.22], [0.1, 0.11], 1);
  carveTube(ctx, [[0.66, sway], [0.78, sway * 1.2], [0.86, sway * 1.4]], [0.23, 0.15], 0.86);
  pressDark(ctx, () => { carveDisc(ctx, [0.92, sway * 1.45], [0.045, 0.06], 0.02); for (const side of SIDES) carveDisc(ctx, [0.47, sway + side * 0.225], [0.05, 0.055], 0.28); });
};

const carveWolf = (ctx: Ctx, { stir }: BodyPose) => {
  carveTube(ctx, [[-0.5, 0], [-0.72, stir * 0.1], [-0.93, stir * 0.26]], [0.13, 0.05], 0.6);
  carveTube(ctx, [[-0.6, stir * 0.04], [-0.76, stir * 0.12], [-0.86, stir * 0.2]], [0.19, 0.12], 0.66);
  for (const side of SIDES) {
    carvePaw(ctx, [0.18, side * 0.14], [0.4 + side * stir * 0.2, side * 0.29], 0.12, 0.06);
    carvePaw(ctx, [-0.42, side * 0.14], [-0.34 - side * stir * 0.2, side * 0.31], 0.13, 0.06);
  }
  carveMound(ctx, [-0.3, 0], [0.36, 0.2], 0.78);
  carveMound(ctx, [0.1, 0], [0.34, 0.245], 0.95);
  const sway = stir * 0.05;
  carveMound(ctx, [0.36, sway * 0.5], [0.22, 0.18], 0.84);
  carveMound(ctx, [0.55, sway], [0.17, 0.145], 0.9);
  for (const side of SIDES) carveSpike(ctx, [0.52, sway + side * 0.1], [0.36, sway + side * 0.28], 0.15, 1);
  carveTube(ctx, [[0.62, sway], [0.74, sway * 1.2], [0.87, sway * 1.4]], [0.14, 0.075], 0.86);
  pressDark(ctx, () => carveDisc(ctx, [0.91, sway * 1.45], [0.028, 0.036], 0.02));
};

const carveRat = (ctx: Ctx, { stir }: BodyPose) => {
  carveTube(ctx, [[-0.42, 0], [-0.62, 0.16 * stir], [-0.8, -0.12 * stir], [-0.95, 0.12 * stir]], [0.09, 0.02], 0.72);
  for (const side of SIDES) {
    carvePaw(ctx, [0.2, side * 0.12], [0.36 + side * stir * 0.08, side * 0.24], 0.08, 0.05);
    carvePaw(ctx, [-0.24, side * 0.2], [-0.12 - side * stir * 0.08, side * 0.36], 0.1, 0.05);
    for (const lean of [0.1, 0.3, 0.5]) carveTube(ctx, [[0.7, side * 0.03], [0.76, side * (0.1 + lean * 0.2)], [0.72 + lean * 0.12, side * (0.16 + lean * 0.3)]], [0.012, 0.008], 0.9);
  }
  carveMound(ctx, [-0.16, 0], [0.36, 0.28], 0.95);
  carveMound(ctx, [0.2, 0], [0.26, 0.19], 0.86);
  carveMound(ctx, [0.48, stir * 0.03], [0.22, 0.13], 0.88);
  carveTube(ctx, [[0.56, stir * 0.03], [0.68, stir * 0.04], [0.78, stir * 0.05]], [0.13, 0.05], 0.84);
  for (const side of SIDES) carveMound(ctx, [0.38, side * 0.15], [0.09, 0.105], 1, side * 0.5);
  pressDark(ctx, () => { for (const side of SIDES) carveDisc(ctx, [0.39, side * 0.155], [0.045, 0.058], 0.42, side * 0.5); });
};

const SPIDER_LEGS = [0.52, 1.12, 1.85, 2.5] as const;
const carveSpider = (ctx: Ctx, { stir }: BodyPose) => {
  SPIDER_LEGS.forEach((angle, index) => {
    for (const side of SIDES) {
      const swing = angle + stir * 0.12 * (index % 2 ? 1 : -1) * side, knee = 0.52 + (index % 3) * 0.03, foot = 0.95;
      carveTube(ctx, [[0.06, side * 0.08], [0.06 + Math.cos(swing) * knee * 0.55, Math.sin(swing) * side * knee * 0.62], [0.04 + Math.cos(swing) * knee, Math.sin(swing) * side * knee], [Math.cos(swing + (index < 2 ? -0.1 : 0.1)) * foot, Math.sin(swing + (index < 2 ? -0.1 : 0.1)) * side * foot]], [0.1, 0.022], 0.78);
      carveMound(ctx, [0.04 + Math.cos(swing) * knee, Math.sin(swing) * side * knee], [0.05, 0.05], 0.95);
    }
  });
  for (const side of SIDES) carveTube(ctx, [[0.26, side * 0.06], [0.42, side * 0.12], [0.47, side * 0.03]], [0.09, 0.03], 0.95);
  carveMound(ctx, [-0.4, 0], [0.35, 0.28], 0.92);
  carveMound(ctx, [0.1, 0], [0.22, 0.18], 0.84);
  pressDark(ctx, () => { for (const [x, wide] of [[-0.24, 0.07], [-0.38, 0.1], [-0.52, 0.08]] as const) for (const side of SIDES) carveSpike(ctx, [x + 0.05, side * 0.02], [x - 0.05, side * (wide + 0.06)], 0.07, 0.22); });
};

const carveSnake = (ctx: Ctx, { stir }: BodyPose) => {
  /// Тіло йде хвилею: згорнуті кільця згори читалися підковами.
  const spine: At[] = Array.from({ length: 19 }, (_, part) => { const share = part / 18; return [mix(-0.96, 0.46, share), Math.sin(share * 9.6 - 1.2 + stir * 0.9) * 0.36 * (1 - share * 0.6)]; });
  carveTube(ctx, spine, [0.04, 0.23], 0.78);
  pressDark(ctx, () => { for (const [index, [x, y]] of bendPath(spine).entries()) if (index % 11 === 5) carveDisc(ctx, [x, y], [0.06, 0.06], 0.3, 0); });
  const neck = spine[spine.length - 1], sway = stir * 0.16;
  carveTube(ctx, [neck, [0.56, neck[1] * 0.4 + sway * 0.4], [0.66, sway]], [0.22, 0.17], 0.94);
  carveMound(ctx, [0.72, sway], [0.2, 0.155], 1);
  carveTube(ctx, [[0.88, sway], [0.93, sway], [0.97, sway + 0.05]], [0.022, 0.012], 0.9);
  carveTube(ctx, [[0.88, sway], [0.93, sway], [0.97, sway - 0.05]], [0.022, 0.012], 0.9);
};

const carveOoze = (ctx: Ctx, { stir }: BodyPose) => {
  for (let arm = 0; arm < 9; arm++) {
    const angle = arm * 0.7 + (arm % 3) * 0.13, far = 0.62 + (arm * 0.618 % 1) * 0.28 + stir * 0.06 * (arm % 2 ? 1 : -1);
    carveTube(ctx, [[Math.cos(angle) * 0.3, Math.sin(angle) * 0.3], [Math.cos(angle + 0.12) * far * 0.7, Math.sin(angle + 0.12) * far * 0.7], [Math.cos(angle) * far, Math.sin(angle) * far]], [0.5, 0.16 + (arm % 3) * 0.05], 0.5);
  }
  carveMound(ctx, [-0.04 + stir * 0.03, 0.02], [0.62, 0.56], 0.8);
  carveMound(ctx, [0.16, -0.14 + stir * 0.04], [0.3, 0.26], 0.98);
  /// Крізь драглі видно проковтнуте.
  pressDark(ctx, () => { ctx.globalAlpha = 0.55; carveDisc(ctx, [-0.2, 0.16], [0.17, 0.12], 0.18, 0.6); });
  carveTube(ctx, [[-0.3, 0.1], [-0.2, 0.17], [-0.1, 0.24]], [0.05, 0.05], 0.95);
  for (const [x, y] of [[-0.31, 0.07], [-0.33, 0.12], [-0.08, 0.27], [-0.06, 0.22]] as const) carveMound(ctx, [x, y], [0.04, 0.04], 1);
  for (let bubble = 0; bubble < 11; bubble++) {
    const angle = bubble * 2.4, far = 0.16 + (bubble * 0.618 % 1) * 0.42, size = 0.025 + (bubble * 0.38 % 1) * 0.05;
    const place: At = [Math.cos(angle) * far, Math.sin(angle) * far + stir * 0.03 * (bubble % 2 ? 1 : -1)];
    pressDark(ctx, () => carveDisc(ctx, place, [size, size], 0.3));
    carveMound(ctx, [place[0] - size * 0.2, place[1] - size * 0.2], [size * 0.6, size * 0.6], 1);
  }
};

/// Кажаняче крило: перетинка між пальцями з вирізаним заднім краєм; spread — наскільки розгорнуте.
function carveBatWing(ctx: Ctx, side: number, root: At, reach: number, spread: number, flap: number): void {
  const wrist: At = [root[0] + reach * mix(-0.05, 0.3, spread) + flap * 0.05, side * (Math.abs(root[1]) + reach * mix(0.3, 0.48, spread))];
  const tips = [[0.12, 1], [-0.22, 0.9], [-0.5, 0.64], [-0.62, 0.34]].map(([along, aside]): At => [root[0] + reach * (along * mix(0.7, 1, spread) - mix(0.4, 0, spread)) - flap * 0.07 * aside, side * (Math.abs(root[1]) + reach * aside * mix(0.42, 1, spread))]);
  const back: At = [root[0] - reach * 0.52, root[1] * 0.6];
  const film = ctx.createRadialGradient(wrist[0], wrist[1], 0, wrist[0], wrist[1], reach);
  film.addColorStop(0, grey(0.62));
  film.addColorStop(1, grey(0.3));
  ctx.fillStyle = film;
  ctx.beginPath();
  ctx.moveTo(root[0], root[1]);
  ctx.lineTo(wrist[0], wrist[1]);
  [...tips, back].forEach((tip, index, all) => {
    const before = index ? all[index - 1] : wrist;
    if (!index) return ctx.lineTo(tip[0], tip[1]);
    ctx.quadraticCurveTo(mix((before[0] + tip[0]) / 2, wrist[0], 0.34), mix((before[1] + tip[1]) / 2, wrist[1], 0.34), tip[0], tip[1]);
  });
  ctx.fill();
  carveTube(ctx, [root, [mix(root[0], wrist[0], 0.45) - reach * 0.06, mix(root[1], wrist[1], 0.5)], wrist], [reach * 0.12, reach * 0.08], 0.92);
  for (const tip of tips) carveTube(ctx, [wrist, [mix(wrist[0], tip[0], 0.5) + reach * 0.03, mix(wrist[1], tip[1], 0.55)], tip], [reach * 0.06, reach * 0.016], 0.86);
  carveSpike(ctx, wrist, [wrist[0] + reach * 0.14, wrist[1] + side * reach * 0.03], reach * 0.06, 1);
}

const carveDrake = (ctx: Ctx, { stir, open }: BodyPose) => {
  carveTube(ctx, [[-0.3, 0], [-0.55, stir * 0.1], [-0.78, -stir * 0.08], [-0.95, stir * 0.12]], [0.19, 0.03], 0.74);
  carveSpike(ctx, [-0.9, stir * 0.1 - 0.07], [-0.99, stir * 0.12], 0.14, 0.9);
  for (const side of SIDES) {
    carvePaw(ctx, [-0.26, side * 0.08], [-0.36, side * 0.25], 0.09, 0.07);
    carvePaw(ctx, [0.16, side * 0.08], [0.28, side * 0.22], 0.08, 0.07);
  }
  for (const side of SIDES) carveBatWing(ctx, side, [0.12, side * 0.08], 0.86, open, stir);
  carveMound(ctx, [-0.08, 0], [0.34, 0.16], 0.95);
  const sway = stir * 0.1;
  carveTube(ctx, [[0.14, 0], [0.36, -sway * 0.5], [0.58, sway * 0.6], [0.7, sway]], [0.2, 0.11], 0.95);
  for (const side of SIDES) carveTube(ctx, [[0.7, sway + side * 0.05], [0.62, sway + side * 0.12], [0.52, sway + side * 0.13]], [0.055, 0.015], 1);
  carveMound(ctx, [0.75, sway], [0.13, 0.095], 0.96);
  carveTube(ctx, [[0.79, sway], [0.88, sway], [0.95, sway]], [0.12, 0.065], 0.9);
  for (let ridge = 0; ridge < 8; ridge++) carveSpike(ctx, [0.28 - ridge * 0.11, 0], [0.2 - ridge * 0.11, 0], 0.07, 1);
};

const carveImp = (ctx: Ctx, { stir, open }: BodyPose) => {
  carveTube(ctx, [[-0.2, 0], [-0.5, 0.2 * stir], [-0.72, -0.14 * stir], [-0.88, 0.1 * stir]], [0.08, 0.03], 0.8);
  carveSpike(ctx, [-0.82, 0.08 * stir], [-0.99, 0.12 * stir], 0.15, 0.95);
  for (const side of SIDES) {
    carveBatWing(ctx, side, [0, side * 0.1], 0.76, open, stir);
    carveTube(ctx, [[-0.14, side * 0.1], [-0.02, side * 0.28], [-0.2, side * 0.32]], [0.13, 0.07], 0.55);
    carveTube(ctx, [[0.1, side * 0.2], [0.3, side * 0.36], [0.5 + side * stir * 0.07, side * 0.24]], [0.12, 0.07], 0.76);
    for (const claw of [-0.05, 0.02, 0.09]) carveSpike(ctx, [0.5 + side * stir * 0.07, side * 0.24 + claw - 0.02], [0.62 + side * stir * 0.07, side * 0.2 + claw * 1.6], 0.035, 1);
  }
  carveMound(ctx, [0.02, 0], [0.2, 0.25], 0.84);
  carveMound(ctx, [0.18, 0], [0.19, 0.17], 1);
  for (const side of SIDES) {
    carveTube(ctx, [[0.16, side * 0.11], [0.2, side * 0.25], [0.36, side * 0.27]], [0.07, 0.018], 1);
    carveSpike(ctx, [0.1, side * 0.14], [-0.02, side * 0.32], 0.1, 0.8);
  }
};

const carveOgre = (ctx: Ctx, { stir }: BodyPose) => {
  for (const side of SIDES) carveMound(ctx, [0.16 + side * stir * 0.16, side * 0.2], [0.2, 0.11], 0.4);
  /// Кийок у правій руці йде поперек дороги.
  carveTube(ctx, [[0.42, 0.62], [0.66, 0.3 - stir * 0.1], [0.84, -0.04 - stir * 0.18]], [0.09, 0.26], 0.74);
  for (const spike of [0, 1, 2]) carveSpike(ctx, [0.72 + spike * 0.05, 0.18 - spike * 0.1 - stir * 0.13], [0.86 + spike * 0.06, 0.24 - spike * 0.1 - stir * 0.13], 0.07, 1);
  carveTube(ctx, [[-0.02, 0.5], [0.22, 0.74], [0.45, 0.6]], [0.3, 0.19], 0.76);
  carveMound(ctx, [0.47, 0.58], [0.12, 0.11], 0.86);
  carveTube(ctx, [[-0.02, -0.5], [0.22, -0.78], [0.46 + stir * 0.08, -0.6]], [0.3, 0.19], 0.76);
  carveMound(ctx, [0.5 + stir * 0.08, -0.57], [0.13, 0.12], 0.86);
  carveMound(ctx, [0.1, 0], [0.3, 0.36], 0.7);
  carveMound(ctx, [-0.08, 0], [0.32, 0.62], 0.88);
  for (const side of SIDES) carveMound(ctx, [-0.04, side * 0.42], [0.24, 0.22], 0.94);
  carveMound(ctx, [0.14, stir * 0.03], [0.21, 0.19], 1);
  for (const side of SIDES) {
    carveMound(ctx, [0.12, stir * 0.03 + side * 0.2], [0.05, 0.05], 0.85);
    carveSpike(ctx, [0.3, stir * 0.03 + side * 0.07], [0.4, stir * 0.03 + side * 0.08], 0.05, 1);
  }
  pressDark(ctx, () => carveDisc(ctx, [0.27, stir * 0.03], [0.025, 0.1], 0.35));
};

const carveMyconid = (ctx: Ctx, { stir }: BodyPose) => {
  for (const side of SIDES) {
    carveTube(ctx, [[0.1, side * 0.4], [0.4, side * 0.7], [0.68, side * (0.42 + stir * side * 0.1)]], [0.24, 0.13], 0.56);
    for (const finger of [-0.08, 0, 0.08]) carveTube(ctx, [[0.66, side * 0.43 + stir * 0.1], [0.74, side * 0.42 + stir * 0.1 + finger], [0.82, side * 0.4 + stir * 0.1 + finger * 1.4]], [0.07, 0.03], 0.7);
  }
  for (const [x, y, size] of [[-0.72, -0.42, 0.18], [-0.62, 0.62, 0.15], [-0.86, 0.12, 0.11]] as const) { carveMound(ctx, [x, y], [size, size], 0.8); carveDisc(ctx, [x - 0.03, y - 0.03], [size * 0.2, size * 0.2], 1); }
  const cap: At = [stir * 0.04, 0];
  pressDark(ctx, () => { carveDisc(ctx, cap, [0.66, 0.62], 0.2); for (let gill = 0; gill < 44; gill++) carveSpike(ctx, cap, [cap[0] + Math.cos(gill * 0.143) * 0.67, Math.sin(gill * 0.143) * 0.64], 0.02, 0.5); });
  pressDark(ctx, () => carveMound(ctx, cap, [0.6, 0.565], 0.82));
  pressDark(ctx, () => { for (const [x, y, size] of [[0.02, -0.04, 0.13], [0.3, 0.12, 0.085], [-0.28, 0.1, 0.1], [0.12, 0.33, 0.075], [-0.12, -0.34, 0.09], [0.3, -0.24, 0.07], [-0.4, -0.17, 0.06], [-0.18, 0.4, 0.06], [0.48, -0.04, 0.05]] as const) carveMound(ctx, [cap[0] + x, y], [size, size * 0.92], 1.25); });
};

const STALKS = 10;
const carveBeholder = (ctx: Ctx, { stir }: BodyPose) => {
  const listStalk = (index: number): At[] => {
    const angle = 0.95 + index / (STALKS - 1) * (Math.PI * 2 - 1.9), writhe = Math.sin(index * 2.1) * 0.12 + stir * 0.13 * (index % 2 ? 1 : -1), far = 0.86 + (index % 3) * 0.03;
    return [[Math.cos(angle) * 0.36, Math.sin(angle) * 0.36], [Math.cos(angle - writhe) * 0.64, Math.sin(angle - writhe) * 0.64], [Math.cos(angle + writhe) * far, Math.sin(angle + writhe) * far]];
  };
  const stalks = Array.from({ length: STALKS }, (_, index) => listStalk(index));
  for (const stalk of stalks) carveTube(ctx, stalk, [0.13, 0.07], 0.7);
  carveMound(ctx, [0, 0], [0.54, 0.54], 0.9);
  for (let plate = 0; plate < 13; plate++) carveMound(ctx, [Math.cos(plate * 2.4) * Math.sqrt(plate / 13) * 0.42 - 0.05, Math.sin(plate * 2.4) * Math.sqrt(plate / 13) * 0.42], [0.1, 0.08], 0.98, plate);
  /// Паща й центральне око — на передньому краї кулі.
  pressDark(ctx, () => { ctx.fillStyle = grey(0.03); ctx.beginPath(); ctx.arc(0, 0, 0.57, -0.72, 0.72); ctx.arc(0, 0, 0.43, 0.72, -0.72, true); ctx.fill(); });
  for (let tooth = -4; tooth <= 4; tooth++) carveSpike(ctx, [Math.cos(tooth * 0.15) * 0.55, Math.sin(tooth * 0.15) * 0.55], [Math.cos(tooth * 0.15) * 0.44, Math.sin(tooth * 0.15) * 0.44], 0.06, 1);
  for (const stalk of stalks) {
    const [x, y] = stalk[2], away = Math.atan2(y, x);
    carveMound(ctx, [x, y], [0.088, 0.088], 1.2);
    pressDark(ctx, () => carveDisc(ctx, [x + Math.cos(away) * 0.03, y + Math.sin(away) * 0.03], [0.034, 0.04], 0.02));
  }
  pressDark(ctx, () => { carveMound(ctx, [0.24, 0], [0.18, 0.2], 1.25); carveDisc(ctx, [0.28, stir * 0.05], [0.1, 0.11], 0.42); carveDisc(ctx, [0.29, stir * 0.05], [0.03, 0.085], 0.01); });
};

/// Чотири пальці: корінь убік, довжина, розхил у розкритій долоні.
const FINGERS = [[-0.27, 0.5, -0.2], [-0.095, 0.6, -0.05], [0.085, 0.55, 0.09], [0.255, 0.42, 0.26]] as const;

/// Тильний бік кисті: пальці вздовж +x; open 0 — кулак, 1 — розкрита долоня.
const carveOpenHand = (ctx: Ctx, { stir, open }: BodyPose) => {
  const sleeve = ctx.createLinearGradient(-0.98, 0, -0.4, 0);
  sleeve.addColorStop(0, grey(0.6, 0));
  sleeve.addColorStop(1, grey(0.6));
  ctx.fillStyle = sleeve;
  ctx.fillRect(-0.98, -0.17, 0.66, 0.34);
  for (const [index, [root, long, fan]] of FINGERS.entries()) {
    const lean = fan * open + stir * 0.03, far = long * mix(0.24, 1, open), from: At = [0.2 - Math.abs(root) * 0.16, root];
    const at = (share: number): At => [from[0] + Math.cos(lean) * far * share, from[1] + Math.sin(lean) * far * share];
    carveTube(ctx, [from, at(0.5), at(1)], [0.195, mix(0.18, 0.135, open)], mix(0.84, 0.76, open) - (index === 3 ? 0.06 : 0));
    for (const joint of [0.45, 0.75]) carveMound(ctx, at(joint), [0.075, 0.085], 0.9);
    pressDark(ctx, () => { if (open > 0.6) carveMound(ctx, at(0.95), [0.055, 0.045], 1.2, lean); });
  }
  carveMound(ctx, [-0.12, -0.01], [0.4, 0.36], 0.82);
  for (const [root] of FINGERS) { carveMound(ctx, [0.19 - Math.abs(root) * 0.16, root], [0.12, 0.095], 1); carveTube(ctx, [[-0.3, root * 0.4], [-0.05, root * 0.75], [0.12, root]], [0.05, 0.035], 0.94); }
  /// Великий палець у кулаці лягає поперек пальців.
  const thumb: At[] = [[-0.26, -0.27], mixAt([0.16, -0.42], [0.02, -0.56], open), mixAt([0.36, -0.16], [0.26, -0.66], open)];
  carveTube(ctx, thumb, [0.27, 0.15], 0.86);
};

/// Рука хапає збоку: долоня позаду, пальці й великий палець обіймають середину й лишають її вільною.
const carveGrasp = (ctx: Ctx, { open }: BodyPose) => {
  const closed = 1 - open, sweep = (side: number, reach: number, start: number, end: number): At[] => Array.from({ length: 5 }, (_, part) => { const angle = mix(start, end, part / 4); return [Math.cos(angle) * reach, Math.sin(angle) * reach * side]; });
  const sleeve = ctx.createLinearGradient(-0.99, 0, -0.7, 0);
  sleeve.addColorStop(0, grey(0.6, 0));
  sleeve.addColorStop(1, grey(0.6));
  ctx.fillStyle = sleeve;
  ctx.fillRect(-0.99, -0.2, 0.4, 0.4);
  for (let finger = 3; finger >= 0; finger--) {
    const reach = mix(0.9, 0.58, closed) + finger * 0.075, end = mix(1.55, 0.12, closed) + finger * 0.17;
    carveTube(ctx, sweep(-1, Math.min(0.92, reach), 2.75, end), [0.2, 0.1], 0.96 - finger * 0.13);
  }
  carveTube(ctx, sweep(1, mix(0.86, 0.6, closed), 2.7, mix(1.5, 0.5, closed)), [0.27, 0.14], 0.92);
  carveMound(ctx, [-0.62, 0], [0.24, 0.42], 0.9);
};

const PHALANGES = 4;
/// Всохла кистяна рука: пʼястя вузьке, пальці тонкі між вузлуватими суглобами й сходяться пазурами довкола середини.
const carveClaw = (ctx: Ctx, { open, stir }: BodyPose) => {
  const closed = 1 - open;
  for (const side of SIDES) carveTube(ctx, [[-1, side * 0.1], [-0.84, side * 0.045], [-0.7, side * 0.1]], [0.03, 0.11], 0.62 + side * 0.08);
  for (let finger = 4; finger >= 0; finger--) {
    const isThumb = finger === 4, side = isThumb ? 1 : -1, reach = isThumb ? mix(0.84, 0.66, closed) : mix(0.94, 0.62, closed) + finger * 0.085 - 0.04, end = isThumb ? mix(1.7, 0.75, closed) : mix(1.75, 0.25, closed) + finger * 0.22 + stir * 0.05;
    const path = Array.from({ length: PHALANGES + 1 }, (_, joint): At => { const angle = mix(2.86, end, joint / PHALANGES), far = Math.min(0.94, reach) * (joint === 0 ? 0.86 : 1 - (joint === PHALANGES ? 0.1 : 0)); return [Math.cos(angle) * far, Math.sin(angle) * side * far]; }), tone = 0.98 - finger * 0.09;
    for (let bone = 0; bone < PHALANGES; bone++) {
      const thick = 0.085 - bone * 0.016, [from, to] = [path[bone], path[bone + 1]], isNail = bone === PHALANGES - 1;
      carveTube(ctx, [from, [mix(from[0], to[0], 0.5) * 1.02, mix(from[1], to[1], 0.5) * 1.02], to], isNail ? [thick, 0.008] : [thick, thick * 0.72], tone * (isNail ? 0.6 : 0.86));
      carveMound(ctx, from, [thick * 0.82, thick * 0.7], tone);
    }
  }
  carveMound(ctx, [-0.7, 0], [0.13, 0.25], 0.74);
};

const FEATHERS = 13;
/// Пара пташиних крил: пера віялом від кістки назад; open — розмах.
const carveWings = (ctx: Ctx, { stir, open }: BodyPose) => {
  for (const side of SIDES) {
    const wrist: At = [mix(-0.02, 0.24, open) + stir * 0.05, side * mix(0.2, 0.52, open)], tip: At = [mix(-0.2, 0.14, open) - stir * 0.04, side * mix(0.26, 0.74, open)], bone = bendPath([[0.02, side * 0.05], [mix(0.06, 0.2, open), side * mix(0.12, 0.26, open)], wrist, tip]);
    for (let row = 0; row < 2; row++) for (let feather = 0; feather < FEATHERS; feather++) {
      const share = feather / (FEATHERS - 1), root = bone[Math.round(share * (bone.length - 1))], lean = Math.PI - side * (mix(0.1, 0.2, open) + share ** 1.6 * mix(0.25, 1.75, open)), long = (row ? 0.24 : 0.46 + share * 0.12 - share ** 4 * 0.2) * mix(0.8, 1, open);
      const end: At = [root[0] + Math.cos(lean) * long, root[1] + Math.sin(lean) * long];
      carveTube(ctx, [root, [mix(root[0], end[0], 0.55), mix(root[1], end[1], 0.55)], end], [0.085, 0.045], (row ? 0.78 : 0.5) + (feather % 2) * 0.14);
    }
    carveTube(ctx, [[0.02, side * 0.05], [mix(0.06, 0.2, open), side * mix(0.12, 0.26, open)], wrist, tip], [0.13, 0.05], 0.98);
  }
};

const carveBird = (ctx: Ctx, pose: BodyPose) => {
  carveWings(ctx, pose);
  for (const side of [-1, 0, 1]) carveTube(ctx, [[-0.2, 0], [-0.34, side * 0.05], [-0.48, side * 0.13]], [0.08, 0.05], 0.6);
  carveTube(ctx, [[0.2, 0], [0, 0], [-0.26, 0]], [0.22, 0.08], 0.82);
  carveMound(ctx, [0.27, 0], [0.11, 0.1], 0.95);
  carveTube(ctx, [[0.34, 0], [0.41, 0], [0.48, 0]], [0.06, 0.01], 1);
};

const carveEnvoy = (ctx: Ctx, pose: BodyPose) => {
  carveWings(ctx, pose);
  carveTube(ctx, [[0.1, 0], [-0.3, 0], [-0.72, 0]], [0.32, 0.16], 0.72);
  carveMound(ctx, [0.08, 0], [0.17, 0.28], 0.9);
  carveMound(ctx, [0.28, 0], [0.14, 0.13], 1);
};

const TEETH = 8;
/// Дві щелепи, розтулені в боки: зуби дивляться одне на одного й заходять у проміжки.
const carveJaws = (ctx: Ctx, { open }: BodyPose) => {
  for (const side of SIDES) {
    const gum = bendPath([[-0.82, side * 0.12], [-0.5, side * mix(0.3, 0.52, open)], [0, side * mix(0.34, 0.74, open)], [0.5, side * mix(0.24, 0.62, open)], [0.86, side * mix(0.1, 0.38, open)]]);
    for (let tooth = 0; tooth < TEETH; tooth++) {
      const [x, y] = gum[Math.min(gum.length - 1, Math.round(((tooth + (side > 0 ? 0.8 : 0.35)) / TEETH * 0.84 + 0.14) * (gum.length - 1)))], long = tooth === TEETH - 1 || tooth === TEETH - 3 ? 0.32 : 0.21;
      carveSpike(ctx, [x - 0.02, y], [x + 0.03, y - side * long], 0.13, 1);
    }
    carveTube(ctx, gum.filter((_, index) => index % 4 === 0), [0.34, 0.2], 0.66);
    carveTube(ctx, gum.filter((_, index) => index % 4 === 0).map(([x, y]): At => [x, y + side * 0.05]), [0.16, 0.08], 0.86);
  }
  carveMound(ctx, [-0.74, 0], [0.22, 0.3], 0.78);
};

/// Мʼясиста очна западина; саме око малює постать, бо воно водить зіницею.
const carveLids = (ctx: Ctx, { stir, open }: BodyPose) => {
  for (let root = 0; root < 11; root++) {
    const angle = root * 0.571 + 0.2, far = 0.88 + (root % 3) * 0.045, writhe = stir * 0.12 * (root % 2 ? 1 : -1);
    carveTube(ctx, [[Math.cos(angle) * 0.6, Math.sin(angle) * 0.42], [Math.cos(angle + 0.12) * 0.78, Math.sin(angle + 0.12) * 0.62], [Math.cos(angle + writhe) * far, Math.sin(angle + writhe) * far * 0.84]], [0.16, 0.02], 0.58);
  }
  carveMound(ctx, [0, 0], [0.8, 0.58], 0.76);
  for (const side of SIDES) carveTube(ctx, [[-0.66, 0], [0, side * mix(0.09, 0.44, open)], [0.66, 0]], [0.12, 0.12], 0.98);
};

export const BODY_SHAPES: Record<BeastForm | LimbForm, BodyShape> = {
  bear: { span: 1.5, eyes: [[0.72, -0.1], [0.72, 0.1]], isFurry: true, carve: carveBear }, wolf: { span: 1.9, eyes: [[0.63, -0.075], [0.63, 0.075]], isFurry: true, carve: carveWolf },
  rat: { span: 2.2, eyes: [[0.56, -0.075], [0.56, 0.075]], isFurry: true, carve: carveRat }, spider: { span: 2.3, eyes: [[0.27, -0.05], [0.27, 0.05], [0.24, -0.1], [0.24, 0.1]], carve: carveSpider },
  snake: { span: 1.3, eyes: [[0.79, -0.08], [0.79, 0.08]], carve: carveSnake }, ooze: { span: 1.9, eyes: [], carve: carveOoze }, drake: { span: 2.6, eyes: [[0.79, -0.06], [0.79, 0.06]], carve: carveDrake },
  imp: { span: 1.9, eyes: [[0.3, -0.06], [0.3, 0.06]], carve: carveImp }, ogre: { span: 1.05, eyes: [[0.3, -0.05], [0.3, 0.05]], carve: carveOgre }, myconid: { span: 1.2, eyes: [], carve: carveMyconid }, beholder: { span: 1.5, eyes: [], carve: carveBeholder },
  palm: { span: 1.15, eyes: [], carve: carveOpenHand }, fist: { span: 1.25, eyes: [], carve: carveOpenHand }, grasp: { span: 1.5, eyes: [], carve: carveGrasp }, wings: { span: 1.15, eyes: [], carve: carveWings }, jaw: { span: 1.3, eyes: [], carve: carveJaws }, eye: { span: 1.5, eyes: [], carve: carveLids },
  claw: { span: 1.5, eyes: [], carve: carveClaw }, tentacles: { span: 1.6, eyes: [], carve: carveTentacles }, sword: { span: 1.35, eyes: [], carve: carveSword }, worm: { span: 1.55, eyes: [], carve: carveWorm }, dryad: { span: 1.9, eyes: [], carve: carveDryad }, fey: { span: 1.45, eyes: [[0.35, -0.05], [0.35, 0.05]], carve: carveFey },
  horse: { span: 1.7, eyes: [[0.63, -0.02], [0.66, 0.12]], carve: carveHorse }, skeleton: { span: 1.15, eyes: [[0.5, -0.07], [0.5, 0.07]], carve: carveSkeleton },
  golem: { span: 1.25, eyes: [[0.41, -0.05], [0.41, 0.05]], carve: carveGolem }, flame: { span: 1.35, eyes: [[0.34, -0.06], [0.34, 0.06]], carve: carveFlame }, shade: { span: 1.35, eyes: [[0.36, -0.05], [0.36, 0.05]], carve: carveShade },
  ghoul: { span: 1.15, eyes: [[0.5, -0.07], [0.5, 0.07]], carve: carveSkeleton }, corpse: { span: 1.15, eyes: [], carve: carveSkeleton }, homunculus: { span: 1.9, eyes: [[0.3, -0.06], [0.3, 0.06]], carve: carveImp },
  envoy: { span: 1.25, eyes: [[0.33, -0.045], [0.33, 0.045]], carve: carveEnvoy }, vision: { span: 1, eyes: [], carve: carveVision }, bird: { span: 1.5, eyes: [[0.3, -0.04], [0.3, 0.04]], carve: carveBird },
};

const HAIRS = 420;
/// Шерсть лягає від морди до хвоста, камінь укритий сколами: гладке тіло читалося іграшкою.
export function roughen(ctx: Ctx, isStone: boolean): void {
  const random = createRandom(977);
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  for (let hair = 0; hair < HAIRS; hair++) {
    const spot: Spot = { x: random() * 2 - 1, y: random() * 2 - 1 }, long = isStone ? 0.12 + random() * 0.14 : 0.05 + random() * 0.08, lean = isStone ? random() * 6 : Math.PI + (random() - 0.5) * 0.7 + spot.y * 0.5, tone = random() < 0.5 ? 0.12 : 1;
    if (isStone && hair > HAIRS / 3) break;
    ctx.strokeStyle = grey(tone, isStone ? 0.3 : 0.2);
    ctx.lineWidth = isStone ? 0.02 + random() * 0.05 : 0.012 + random() * 0.014;
    ctx.beginPath();
    ctx.moveTo(spot.x, spot.y);
    ctx.lineTo(spot.x + Math.cos(lean) * long, spot.y + Math.sin(lean) * long);
    ctx.stroke();
  }
  ctx.restore();
}
