import type { PropModel } from "@/rules/world3d/props";
import type { Dice, MeshWriter } from "./mesh-writer";
import { drawLogs, drawSheet, hoop, iron, ring, type Draw, type Spot } from "./prop-parts";

/// Вартовий у плащі, що сперся на меч.
function drawGuardian(writer: MeshWriter, dice: Dice) {
  const folds = (angle: number, y: number) => 1 + (Math.sin(angle * 7 + y * 1.3) * 0.075 + Math.sin(angle * 13 + y * 2) * 0.03) * Math.max(0, 1 - y / 1.25);
  writer.lathe([[0.35, 0], [0.33, 0.08], [0.28, 0.45], [0.225, 0.85], [0.2, 1], [0.225, 1.12], [0.265, 1.32], [0.25, 1.46], [0.13, 1.56], [0.09, 1.6]], 36, { squash: 0.74, wobble: folds });
  writer.lathe([[0.215, 0.97], [0.225, 1], [0.215, 1.03]], 24, { squash: 0.76 });
  for (const side of [-1, 1]) {
    writer.at(side * 0.25, 1.36, 0, () => { for (const [y, size] of [[0.02, 0.125], [-0.05, 0.115], [-0.12, 0.1]]) writer.lathe([[size, y - 0.03], [size * 0.96, y + 0.03], [size * 0.6, y + 0.085], [0, y + 0.1]], 14); }, 0, 0, side * -0.3);
    writer.tube([[side * 0.27, 1.4, 0], [side * 0.325, 1.2, -0.05], [side * 0.29, 1.08, -0.13], [side * 0.14, 1.09, -0.24], [side * 0.04, 1.12, -0.28]], [0.072, 0.066, 0.06, 0.05, 0.042], 12);
    writer.boulder([side * 0.035, 1.13 + side * 0.035, -0.285], [0.1, 0.085, 0.09], dice, 2);
  }
  writer.lathe([[0.06, 1.62], [0.085, 1.67], [0.093, 1.74], [0.08, 1.81], [0, 1.85]], 16, { wobble: (angle) => 1 - 0.1 * Math.abs(Math.sin(angle * 2)) });
  writer.box([0, 1.735, -0.095], [0.022, 0.05, 0.03], 0.006);
  writer.lathe([[0.17, 1.5], [0.15, 1.62], [0.138, 1.74], [0.125, 1.84], [0.07, 1.91], [0, 1.93]], 22, { squash: 1.08, wobble: (angle, y) => (Math.cos(angle) < -0.6 && y < 1.83 ? 0.5 : 1) });
  writer.box([0, 0.56, -0.29], [0.075, 1, 0.022], 0.009);
  writer.box([0, 1.075, -0.29], [0.34, 0.045, 0.045], 0.012);
  writer.tube([[0, 1.08, -0.29], [0, 1.25, -0.29]], [0.02], 8);
  writer.boulder([0, 1.27, -0.29], [0.065, 0.065, 0.065], dice, 2);
}

function drawSkull(writer: MeshWriter, dice: Dice) {
  writer.use({ layer: "wax", tint: [0.62, 0.55, 0.42] });
  writer.lathe([[0.045, -0.035], [0.066, -0.005], [0.08, 0.035], [0.074, 0.075], [0.045, 0.102], [0, 0.11]], 16, { squash: 1.22 });
  writer.box([0, -0.03, -0.065], [0.075, 0.05, 0.05], 0.014);
  writer.box([0, -0.062, -0.058], [0.07, 0.018, 0.06], 0.008);
  writer.use({ layer: "ash", tint: [0.25, 0.2, 0.18] });
  for (const side of [-1, 1]) writer.boulder([side * 0.03, 0.018, -0.078], [0.036, 0.034, 0.03], dice, 1);
  writer.boulder([0, -0.012, -0.09], [0.016, 0.024, 0.012], dice, 1);
}

export const MONUMENT_DRAWS: Partial<Record<PropModel, Draw>> = {
  statue(writer, dice) {
    writer.use({ layer: "ashlar", glow: -0.3 });
    writer.box([0, 0.14, 0], [0.98, 0.28, 0.98], 0.03);
    writer.box([0, 0.42, 0], [0.78, 0.3, 0.78], 0.03);
    writer.use({ layer: "rock", tint: [1.5, 1.44, 1.3], glow: -0.02 });
    writer.at(0, 0.56, 0, () => drawGuardian(writer, dice));
  },
  column(writer, dice) {
    writer.use({ layer: "hewn", tint: [0.9, 0.87, 0.8] });
    writer.box([0, 0.09, 0], [0.8, 0.18, 0.8], 0.02);
    writer.lathe([[0.37, 0.18], [0.385, 0.215], [0.37, 0.25], [0.325, 0.265], [0.32, 0.3], [0.345, 0.32], [0.345, 0.35], [0.3, 0.38]], 32);
    const [sides, rows, lean] = [writer.isLight ? 28 : 84, 5, dice.between(0, 6)];
    /// Злам навскоси зі сколами: стрижень обривається по ньому, а не під кришкою.
    const findBreak = (angle: number, share: number) => 1.62 + (Math.sin(angle + lean) * 0.17 + Math.sin(angle * 3 + lean * 2) * 0.045 + Math.sin(angle * 7) * 0.022) * share + Math.sin(angle * 2 + share * 5) * 0.03 * (1 - share);
    const findSpot = (side: number, out: number, up: number, share: number): Spot => { const angle = (side / sides) * 6.2831; return [Math.sin(angle) * out, 0.38 + (findBreak(angle, share) - 0.38) * up, -Math.cos(angle) * out]; };
    const flute = (side: number) => 1 - Math.abs(Math.sin((side / sides) * Math.PI * 14)) * 0.07;
    drawSheet(writer, sides, rows, (side, row) => findSpot(side, (0.3 - (row / rows) * 0.02) * flute(side), row / rows, 1), ([x, y, z]) => [Math.atan2(x, z) * 0.3, y]);
    writer.use({ layer: "rock", tint: [1.15, 1.1, 1] });
    drawSheet(writer, sides, 4, (side, row) => findSpot(side, 0.28 * flute(side) * (1 - row / 4), 1, 1 - row / 4), ([x, , z]) => [x, z]);
  },
  brazier(writer, dice) {
    iron(writer);
    for (let leg = 0; leg < 3; leg += 1) writer.tube([[Math.sin(leg * 2.094) * 0.3, 0, Math.cos(leg * 2.094) * 0.3], [Math.sin(leg * 2.094) * 0.09, 0.45, Math.cos(leg * 2.094) * 0.09], [Math.sin(leg * 2.094) * 0.26, 0.78, Math.cos(leg * 2.094) * 0.26]], [0.024], 6);
    writer.lathe([[0.06, 0.62], [0.22, 0.68], [0.33, 0.84], [0.35, 0.86], [0.32, 0.86], [0.2, 0.72], [0, 0.7]], 20);
    writer.at(0, 0.76, 0, () => drawLogs(writer, dice, 0.2, 0.035));
  },
  bones(writer, dice) {
    writer.use({ layer: "bone", tint: [1.05, 0.98, 0.84] });
    const long = (half: number, thick: number) => writer.tube([[-half, 0, 0.01], [-half * 0.86, 0, 0], [-half * 0.6, 0.004, 0], [half * 0.6, 0.004, 0], [half * 0.86, 0, 0], [half, 0, 0.01]], [thick * 1.7, thick * 1.9, thick, thick, thick * 1.8, thick * 1.5], 8);
    for (let bone = 0; bone < 7; bone += 1) writer.at(dice.between(-0.42, 0.4), 0.025, dice.between(-0.34, 0.3), () => long(dice.between(0.1, 0.22), dice.between(0.011, 0.016)), dice.between(0, 6), 0, dice.between(-0.08, 0.08));
    writer.at(-0.12, 0.05, 0.04, () => {
      writer.tube([[0, 0, -0.24], [0, 0.015, 0], [0, 0, 0.24]], [0.02, 0.024, 0.018], 7);
      for (let rib = 0; rib < 6; rib += 1) for (const side of [-1, 1]) { const reach = 0.13 + Math.sin((rib / 5) * 3.14) * 0.05; writer.tube([[0, 0, -0.2 + rib * 0.075], [side * reach * 0.7, 0.1, -0.2 + rib * 0.075], [side * reach, 0.1 - rib * 0.012, -0.18 + rib * 0.075], [side * reach * 0.8, 0.005, -0.15 + rib * 0.075]], [0.009, 0.009, 0.008, 0.005], 5); }
    }, 0.4);
    writer.at(0.3, 0.075, 0.12, () => drawSkull(writer, dice), 0.7, 0, 0.12);
  },
  chains(writer) {
    iron(writer);
    for (const x of [-0.1, 0.1]) for (let link = 0; link < 24; link += 1) writer.at(x, 2.16 - link * 0.075, 0, () => hoop(writer, Array.from({ length: 11 }, (_, index): Spot => [Math.sin((index / 10) * 6.283) * 0.024, Math.cos((index / 10) * 6.283) * 0.048, 0]), 0.009, 5), link % 2 ? Math.PI / 2 : 0);
    hoop(writer, ring(-0.1, 0.33, 0, 0.07, "z"), 0.016);
    hoop(writer, ring(0.1, 0.33, 0, 0.07, "z"), 0.016);
  },
};
