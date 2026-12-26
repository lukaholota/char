import type { PropModel } from "@/rules/world3d/props";
import { drawBirch, drawBush, drawDeadTree, drawFern, drawOak, drawPine, drawReeds, pick, vary, type Season } from "./draw-trees";
import type { Dice, MeshWriter, Tint } from "./mesh-writer";

type Draw = (writer: MeshWriter, dice: Dice, tint: Tint | null, season: Season) => void;

/// [x, y, z, ширина, висота, глибина, нахил]: розколота брила, скеля з плечем і лежача плита.
const BOULDERS: readonly (readonly (readonly [number, number, number, number, number, number, number])[])[] = [
  [[-0.34, 0.27, 0, 1.5, 2.2, 1.8, 0.12], [0.58, 0.13, 0.12, 1.05, 1.8, 1.55, -0.2]],
  [[0, 0.32, -0.05, 1.85, 2.26, 1.65, 0.2], [0.55, 0.06, 0.5, 1.1, 1.15, 1, -0.35]],
  [[0, 0.06, 0, 2.1, 1.25, 1.7, 0.1], [-0.2, 0.46, -0.12, 1.25, 0.85, 1.1, 0.22]],
];

export const NATURE_DRAWS: Partial<Record<PropModel, Draw>> = {
  oak: (writer, dice, _tint, season) => drawOak(writer, dice, season),
  birch: (writer, dice, _tint, season) => drawBirch(writer, dice, season),
  pine: drawPine,
  deadTree: drawDeadTree,
  bush: (writer, dice, _tint, season) => drawBush(writer, dice, season),
  fern: (writer, dice, _tint, season) => drawFern(writer, dice, season),
  reeds: drawReeds,
  stump(writer) {
    /// Пʼять пелюсток на дванадцяти гранях легкого профілю читаються як зламаний багатокутник.
    const petal = writer.isLight ? 0.025 : 0.09;
    const wobble = (angle: number) => 1 + Math.sin(angle * 5) * petal + Math.sin(angle * 3 + 1) * 0.06;
    writer.use({ layer: "bark", tint: [0.7, 0.6, 0.5], moss: 0.75 });
    writer.lathe([[0.52, -0.2], [0.4, 0.08], [0.35, 0.3], [0.34, 0.5]], 20, { wobble });
    writer.use({ layer: "timber", tint: [1.3, 1.15, 0.95] });
    writer.lathe([[0.345, 0.49], [0, 0.503]], 20, { wobble });
  },
  log(writer) {
    writer.use({ layer: "bark", tint: [0.62, 0.52, 0.42], moss: 0.62 });
    writer.tube([[0, 0.24, -1.4], [0.04, 0.27, 0], [-0.03, 0.22, 1.4]], [0.27, 0.25, 0.22], 11, { capStart: false, capEnd: false });
    writer.use({ layer: "timber", tint: [1.3, 1.15, 0.95] });
    writer.tube([[0, 0.24, -1.4], [0, 0.24, -1.37]], [0.262, 0.262], 11);
    writer.tube([[-0.03, 0.22, 1.37], [-0.03, 0.22, 1.4]], [0.212, 0.212], 11);
  },
  boulder(writer, dice) {
    const tone = vary([1.12, 1.1, 1.06], dice, 0.14);
    writer.use({ layer: "rock", tint: tone, moss: 0.05 });
    for (const [x, y, z, wide, high, deep, lean] of BOULDERS[Math.floor(dice.roll() * BOULDERS.length)]) writer.at(x, y, z, () => writer.boulder([0, 0, 0], [wide, high, deep], dice, wide > 1.3 ? 3 : 2, true), dice.between(-0.4, 0.4), 0, lean);
    for (let shard = 0; shard < 5; shard += 1) {
      const [angle, size] = [dice.between(0, 6.283), dice.between(0.14, 0.42)];
      writer.use({ layer: "rock", tint: vary(tone, dice, 0.12), moss: 0.05 });
      writer.at(Math.sin(angle) * dice.between(0.8, 1.1), size * 0.1, Math.cos(angle) * dice.between(0.75, 1), () => writer.boulder([0, 0, 0], [size * 1.4, size * 0.8, size], dice, 1, true), dice.between(0, 6));
    }
  },
  stones(writer, dice) {
    for (let stone = 0; stone < 8; stone += 1) {
      const size = dice.between(0.18, 0.55);
      writer.use({ layer: "rock", tint: vary([1, 1, 1], dice, 0.2), moss: 0.25 });
      writer.at(dice.between(-0.55, 0.55), size * 0.18, dice.between(-0.45, 0.45), () => writer.boulder([0, 0, 0], [size * 1.3, size * 0.75, size], dice), dice.between(0, 6));
    }
  },
  mushrooms(writer, dice) {
    for (let cap = 0; cap < 7; cap += 1) {
      const high = dice.between(0.1, 0.36);
      writer.at(dice.between(-0.28, 0.28), 0, dice.between(-0.24, 0.24), () => {
        writer.use({ layer: "plaster", tint: [1.35, 1.32, 1.22] });
        writer.tube([[0, -0.03, 0], [0.01, high, 0]], [high * 0.14, high * 0.1], 7, { capStart: false, capEnd: false });
        writer.use({ layer: "wax", tint: pick([[0.24, 0.13, 0.065], [0.42, 0.27, 0.12]] as Tint[], dice) });
        writer.lathe([[0, high * 0.92], [high * 0.42, high * 0.88], [high * 0.36, high * 1.08], [high * 0.18, high * 1.24], [0, high * 1.28]], 15);
      }, 0, dice.between(-0.15, 0.15), dice.between(-0.15, 0.15));
    }
  },
};
