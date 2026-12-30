import type { PropModel } from "@/rules/world3d/props";
import type { Dice, MeshWriter, Tint } from "./mesh-writer";
import { boards, drawSheet, hoop, iron, pickStoneTint, ring, wood, type Draw, type Spot } from "./prop-parts";

const brass = (writer: MeshWriter) => writer.use({ layer: "gold", tint: [0.48, 0.4, 0.29] });
const steel = (writer: MeshWriter, by = 1) => writer.use({ layer: "steel", tint: [0.5 * by, 0.52 * by, 0.55 * by] });

/// Опукле віко: півколо спереду (-Z) назад, вісь уздовж X.
function drawDome(writer: MeshWriter, [from, to]: readonly [number, number], deep: number, rise: number, base = 0) {
  const findArc = (x: number, share: number): Spot => [x, base + Math.sin(share * Math.PI) * rise, (-Math.cos(share * Math.PI) * deep) / 2];
  drawSheet(writer, 1, 10, (column, row) => findArc(column ? to : from, row / 10), ([x, y, z]) => [x, y + z]);
  for (let step = 0; step < 10; step += 1) {
    writer.triangle([to, base, 0], findArc(to, step / 10), findArc(to, (step + 1) / 10));
    writer.triangle([from, base, 0], findArc(from, (step + 1) / 10), findArc(from, step / 10));
  }
}

function drawRivets(writer: MeshWriter, spots: readonly Spot[], size = 0.022) {
  for (const spot of spots) writer.box(spot, [size, size, size], size * 0.3);
}

function drawPadlock(writer: MeshWriter, [x, y, z]: Spot) {
  brass(writer);
  writer.box([x, y, z], [0.075, 0.07, 0.03], 0.012);
  iron(writer);
  hoop(writer, ring(x, y + 0.045, z, 0.028, "z"), 0.008);
  writer.box([x, y, z - 0.017], [0.012, 0.028, 0.004], 0);
}

function drawCoin(writer: MeshWriter, dice: Dice, [x, y, z]: Spot) {
  writer.use({ layer: "gold", tint: [dice.between(0.9, 1.25), dice.between(0.8, 1), 0.55], glow: 0.12 });
  writer.at(x, y, z, () => writer.lathe([[0.03, 0], [0.03, 0.007], [0, 0.009]], 9), 0, dice.between(-0.5, 0.5), dice.between(-0.5, 0.5));
}

const GEMS: readonly Tint[] = [[1.6, 0.12, 0.14], [0.14, 1.3, 0.5], [0.2, 0.5, 1.8]];

function drawTreasure(writer: MeshWriter, dice: Dice) {
  writer.use({ layer: "gold", tint: [1.05, 0.88, 0.5] });
  writer.at(0, 0.3, 0, () => writer.lathe([[0.42, 0], [0.34, 0.09], [0.18, 0.16], [0, 0.18]], 20, { squash: 0.56 }));
  for (let coin = 0; coin < 130; coin += 1) {
    const [angle, share] = [dice.between(0, 6.283), Math.sqrt(dice.roll())];
    drawCoin(writer, dice, [Math.sin(angle) * share * 0.42, 0.475 - share * share * 0.13 + dice.between(-0.01, 0.015), Math.cos(angle) * share * 0.23]);
  }
  GEMS.concat(GEMS).forEach((tint, index) => {
    writer.use({ layer: "crystal", tint, glow: 0.3 });
    writer.boulder([-0.3 + index * 0.12 + dice.between(-0.03, 0.03), 0.47 - Math.abs(index - 2.5) * 0.022, dice.between(-0.15, 0.12)], [0.05, 0.055, 0.05], dice, 1, true);
  });
  brass(writer);
  writer.at(0.22, 0.42, 0.02, () => writer.lathe([[0.05, 0], [0.015, 0.015], [0.012, 0.09], [0.06, 0.12], [0.072, 0.19], [0.062, 0.19], [0, 0.135]], 14), 0, 0.2, -0.35);
  for (let spilled = 0; spilled < 14; spilled += 1) drawCoin(writer, dice, [dice.between(-0.45, 0.45), dice.between(0.004, 0.012), dice.between(-0.42, -0.34)]);
}

export const CHEST_DRAWS: Partial<Record<PropModel, Draw>> = {
  ironChest(writer, dice) {
    for (const x of [-0.42, 0.42]) for (const z of [-0.23, 0.23]) { iron(writer); writer.box([x, 0.03, z], [0.11, 0.06, 0.11]); }
    wood(writer, dice, "darkwood", 1.35);
    writer.box([0, 0.24, 0], [0.96, 0.38, 0.58], 0.02);
    wood(writer, dice, "darkwood", 1.6);
    drawDome(writer, [-0.48, 0.48], 0.58, 0.2, 0.44);
    steel(writer, 1.1);
    for (const y of [0.075, 0.43]) writer.box([0, y, 0], [0.99, 0.07, 0.61], 0.008);
    for (const x of [-0.45, -0.24, 0.24, 0.45]) {
      writer.box([x, 0.25, 0], [0.09, 0.4, 0.615], 0.008);
      drawDome(writer, [x - 0.045, x + 0.045], 0.615, 0.215, 0.445);
    }
    writer.box([0, 0.37, -0.31], [0.19, 0.22, 0.03], 0.015);
    for (const x of [-0.45, 0.45]) for (const y of [0.11, 0.39]) writer.box([x, y, -0.309], [0.16, 0.14, 0.012], 0.004);
    steel(writer, 1.9);
    for (const x of [-0.45, -0.24, 0.24, 0.45]) drawRivets(writer, [0.075, 0.2, 0.32, 0.43].map((y): Spot => [x, y, -0.317]), 0.03);
    drawPadlock(writer, [0, 0.3, -0.345]);
    iron(writer);
    for (const x of [-0.5, 0.5]) hoop(writer, ring(x, 0.27, 0, 0.08, "x"), 0.014);
  },
  stoneChest(writer, dice) {
    const stone = (by = 1) => { const tone = pickStoneTint(dice); writer.use({ layer: "hewn", tint: [tone[0] * by, tone[1] * by, tone[2] * by], glow: -0.18 }); };
    stone(0.7);
    writer.box([0, 0.07, 0], [1.3, 0.14, 0.8], 0.02);
    stone(0.82);
    writer.box([0, 0.38, 0], [1.14, 0.5, 0.64], 0.012);
    stone(1.1);
    for (const x of [-0.56, 0.56]) for (const z of [-0.31, 0.31]) writer.box([x, 0.38, z], [0.13, 0.5, 0.13], 0.025);
    for (const z of [-0.33, 0.33]) {
      for (const y of [0.2, 0.56]) writer.box([0, y, z], [0.98, 0.06, 0.05], 0.012);
      for (const x of [-0.46, -0.16, 0.16, 0.46]) writer.box([x, 0.38, z], [0.06, 0.32, 0.05], 0.012);
    }
    writer.at(0, 0.38, -0.33, () => {
      writer.lathe([[0.13, 0], [0.12, 0.035], [0.09, 0.02], [0.06, 0.055], [0, 0.065]], 20);
    }, 0, -Math.PI / 2);
    stone(0.95);
    writer.box([0, 0.68, 0], [1.28, 0.11, 0.78], 0.025);
    stone(1.05);
    const [eave, ridge, half, deep] = [0.73, 0.9, 0.6, 0.36];
    for (const side of [-1, 1]) {
      writer.quad([-side * half, eave, side * deep], [side * half, eave, side * deep], [side * half, ridge, 0], [-side * half, ridge, 0]);
      writer.triangle([side * half, eave, side * deep], [side * half, eave, -side * deep], [side * half, ridge, 0]);
    }
    stone(0.75);
    writer.tube([[-half - 0.02, ridge, 0], [half + 0.02, ridge, 0]], [0.035], 8);
  },
  strongbox(writer) {
    brass(writer);
    for (const x of [-0.18, 0.18]) for (const z of [-0.11, 0.11]) writer.box([x, 0.02, z], [0.055, 0.04, 0.055], 0.018);
    iron(writer);
    writer.box([0, 0.135, 0], [0.42, 0.19, 0.28], 0.01);
    steel(writer);
    writer.box([0, 0.258, 0], [0.445, 0.05, 0.305], 0.012);
    for (const x of [-0.195, 0.195]) for (const z of [-0.128, 0.128]) writer.box([x, 0.14, z], [0.045, 0.205, 0.045], 0.008);
    drawRivets(writer, [-0.195, -0.1, 0.1, 0.195].flatMap((x): Spot[] => [[x, 0.06, -0.153], [x, 0.21, -0.153]]), 0.016);
    brass(writer);
    hoop(writer, [[-0.09, 0.28, 0], [-0.07, 0.32, 0], [0.07, 0.32, 0], [0.09, 0.28, 0]], 0.011);
    writer.box([0, 0.225, -0.155], [0.07, 0.08, 0.012], 0.006);
    drawPadlock(writer, [0, 0.14, -0.172]);
  },
  treasureChest(writer, dice) {
    boards(writer, dice, [0, 0.05, 0], [0.96, 0.05, 0.56], 4, "darkwood", 0.8);
    wood(writer, dice, "darkwood", 1.05);
    for (const z of [-0.27, 0.27]) writer.box([0, 0.22, z], [0.96, 0.38, 0.05], 0.012);
    for (const x of [-0.455, 0.455]) writer.box([x, 0.22, 0], [0.05, 0.38, 0.5], 0.012);
    iron(writer);
    for (const y of [0.075, 0.39]) {
      for (const z of [-0.3, 0.3]) writer.box([0, y, z], [0.99, 0.05, 0.02], 0.006);
      for (const x of [-0.485, 0.485]) writer.box([x, y, 0], [0.02, 0.05, 0.6], 0.006);
    }
    for (const x of [-0.46, -0.24, 0.24, 0.46]) for (const z of [-0.305, 0.305]) writer.box([x, 0.23, z], [0.06, 0.36, 0.016], 0.005);
    writer.box([0, 0.34, -0.31], [0.14, 0.14, 0.02], 0.012);
    drawTreasure(writer, dice);
    writer.at(0, 0.42, 0.29, () => {
      writer.at(0, 0, -0.29, () => {
        wood(writer, dice, "darkwood", 1);
        drawDome(writer, [-0.48, 0.48], 0.58, 0.17);
        writer.box([0, -0.005, 0], [0.96, 0.02, 0.58], 0.004);
        iron(writer);
        for (const x of [-0.46, -0.24, 0.24, 0.46]) drawDome(writer, [x - 0.03, x + 0.03], 0.61, 0.185);
        writer.box([0, 0.015, 0], [0.99, 0.035, 0.6], 0.006);
      });
    }, 0, 1.85);
  },
};
