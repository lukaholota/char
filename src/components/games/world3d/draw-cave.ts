import { mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import type { Draw, Spot } from "./prop-parts";

const DRIPSTONE: Tint = [1.15, 1.08, 1];
const SALT: Tint = [1.5, 1.42, 1.36];
const TURQUOISE: Tint = [0.34, 0.72, 0.8];

export const CAVE_DRAWS = {
  stalagmite(writer, dice, tint) {
    writer.use({ layer: "rock", tint: tint ?? DRIPSTONE });
    drawSpike(writer, 2.2, 1);
    for (let spike = 0; spike < 4; spike += 1) { const [angle, high] = [spike * 2.1 + dice.roll(), dice.between(0.3, 0.95)]; writer.at(Math.sin(angle) * 0.42, 0, Math.cos(angle) * 0.42, () => drawSpike(writer, high, 0.3 + high * 0.25)); }
  },
  stalactite(writer, dice, tint) {
    writer.use({ layer: "rock", tint: tint ?? DRIPSTONE });
    writer.at(0, 2.2, 0, () => { drawSpike(writer, 2.2, 0.9); for (let spike = 0; spike < 4; spike += 1) { const angle = spike * 1.9 + dice.roll(); writer.at(Math.sin(angle) * 0.4, 0, Math.cos(angle) * 0.4, () => drawSpike(writer, dice.between(0.35, 1.2), 0.42)); } }, 0, Math.PI);
  },
  caveColumn(writer, _dice, tint) {
    writer.use({ layer: "rock", tint: tint ?? DRIPSTONE });
    const profile = Array.from({ length: 23 }, (_, step) => { const share = step / 22; return [0.38 + 0.42 * Math.abs(share * 2 - 1.1) ** 3 + Math.sin(share * 34) * 0.018, share * 3.4 - 0.1] as const; });
    writer.lathe(profile, 30, { wobble: findFluting });
  },
  dripstoneCurtain(writer, dice, tint) {
    writer.use({ layer: "rock", tint: tint ?? DRIPSTONE });
    for (let fold = 0; fold < 15; fold += 1) {
      const [along, high] = [fold / 14, 0.5 + Math.sin(fold * 0.9) * 0.25 + dice.between(0, 0.75)];
      writer.at((along - 0.5) * 2.3, 2.2, Math.sin(along * 7) * 0.16, () => drawSpike(writer, high, dice.between(0.32, 0.5)), 0, Math.PI);
    }
  },
  saltGrowth(writer, dice, tint) {
    const tone = tint ?? SALT;
    writer.use({ layer: "salt", tint: mixTint(tone, 0.72) });
    writer.boulder([0, 0.06, 0], [1.5, 0.4, 1.1], dice, 3);
    for (let cube = 0; cube < 46; cube += 1) {
      const [angle, out] = [cube * 2.4, Math.sqrt(cube / 46)];
      const size = dice.between(0.08, 0.3) * (1.15 - out * 0.7);
      writer.use({ layer: "salt", tint: mixTint(tone, dice.between(0.8, 1.15)) });
      writer.at(Math.sin(angle) * out * 0.72, 0.2 * (1 - out * out) + size * 0.25, Math.cos(angle) * out * 0.5, () => writer.box([0, 0, 0], [size, size * dice.between(0.8, 1.5), size], size * 0.06), dice.between(0, 6), dice.between(-0.4, 0.4), dice.between(-0.4, 0.4));
    }
  },
  crystalCluster(writer, dice, tint) {
    writer.use({ layer: "rock" });
    writer.boulder([0, 0.08, 0], [1.3, 0.5, 1.2], dice, 3);
    for (let shard = 0; shard < 15; shard += 1) {
      const isMain = shard === 0;
      const [angle, lean, high] = [shard * 2.4, isMain ? 0.06 : dice.between(0.15, 0.85), isMain ? 1.6 : dice.between(0.3, 1.25)];
      const tone = mixTint(tint ?? TURQUOISE, dice.between(0.8, 1.15));
      writer.at(Math.sin(angle) * lean * 0.45, 0.1, Math.cos(angle) * lean * 0.45, () => drawPrism(writer, dice, tone, high * dice.between(0.08, 0.14), high), angle, lean);
    }
  },
} satisfies Record<string, Draw>;

/// Знизу кристал темний і густий, до вістря світлішає; грані різної ширини.
function drawPrism(writer: MeshWriter, dice: Dice, tone: Tint, radius: number, high: number) {
  const corners = Array.from({ length: 6 }, (_, side) => ((side + dice.between(-0.22, 0.22)) / 6) * 6.283);
  const ring = (share: number, reach: number) => corners.map((angle): Spot => [Math.sin(angle) * reach, share * high, Math.cos(angle) * reach]);
  const [foot, middle, shoulder, tip]: [Spot[], Spot[], Spot[], Spot] = [ring(0, radius * 0.75), ring(0.42, radius * 0.9), ring(0.79, radius), [radius * dice.between(-0.4, 0.4), high, 0]];
  const [dark, plain, light] = [0.3, 0.8, 1.5].map((by) => mixTint(tone, by));
  for (let side = 0; side < 6; side += 1) {
    const next = (side + 1) % 6;
    writer.use({ layer: "crystal", tint: light, glow: 0.2 });
    writer.quad(foot[side], foot[next], middle[next], middle[side], { tints: [dark, dark, plain, plain] });
    writer.quad(middle[side], middle[next], shoulder[next], shoulder[side], { tints: [plain, plain, light, light] });
    writer.triangle(shoulder[side], shoulder[next], tip);
  }
}

const findFluting = (angle: number, y: number) => 1 + Math.sin(angle * 5 + y * 0.9) * 0.07 + Math.sin(angle * 11 - y * 1.7) * 0.045 + Math.sin(y * 13) * 0.03;

function drawSpike(writer: MeshWriter, high: number, wide: number) {
  const profile = Array.from({ length: 14 }, (_, index) => { const share = index / 13; return [wide * (0.42 * (1 - share) ** 1.7 + 0.1 * (1 - share) + Math.sin(share * 26) * 0.012 * (1 - share)) + 0.01, share * high - (index ? 0 : 0.1)] as const; });
  writer.lathe(profile, 16, { wobble: findFluting });
}
