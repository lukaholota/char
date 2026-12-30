import type { PropModel } from "@/rules/world3d/props";
import { CHEST_DRAWS } from "./draw-chests";
import { FURNITURE_DRAWS } from "./draw-furniture";
import { MONUMENT_DRAWS } from "./draw-monuments";
import { NATURE_DRAWS } from "./draw-nature";
import { findStandInDraw } from "./draw-stand-in";
import { mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import { findPackedModel } from "./prop-models";
import { CLAY, boards, drawBarrel, drawCushion, drawLogs, drawPool, drawSheet, drawStraws, drawTuft, drawWheel, hoop, iron, legs, pickStoneTint, ring, wood, type Draw, type Spot } from "./prop-parts";

/// Висоти рядів криниці й верх плит її вінця: нижче 0,9 м, бо все вище розріз перед камерою ховає.
const [WELL_ROWS, WELL_RIM] = [[0, 0.21, 0.39, 0.59, 0.76], 0.86];

/// Кожен камінь — подушка, що сходиться із сусідніми в темному шві: грубий профіль бачить ту саму кладку, без щілин у нутро.
function drawWellRing(writer: MeshWriter, dice: Dice) {
  const top = WELL_ROWS.length - 1;
  writer.use({ layer: "hewn", tint: [0.3, 0.28, 0.25] });
  writer.lathe([[0.775, 0], [0.775, WELL_ROWS[top]], [0.61, WELL_ROWS[top]], [0.61, 0.3]], 20);
  const knots = writer.isLight ? [0, 0.12, 0.88, 1] : [0, 0.08, 0.5, 0.92, 1];
  const isEdge = (index: number) => index === 0 || index === knots.length - 1;
  /// turnwise — куди обходимо кільце, щоб лице каменя дивилося назовні чи всередину.
  const lay = (count: number, by: number, turnwise: 1 | -1, findSpot: (along: number, out: number) => readonly [radius: number, y: number]) => {
    const turn = dice.between(0, 6.283);
    const joints = Array.from({ length: count }, (_, index) => turn + ((index + dice.between(-0.2, 0.2)) / count) * 6.283);
    joints.forEach((from, index) => {
      const to = index + 1 < count ? joints[index + 1] : joints[0] + 6.283;
      const [shift, proud, tint] = [dice.between(0, 3), dice.between(0.045, 0.08), mixTint(pickStoneTint(dice), by * dice.between(0.85, 1.12))];
      const bulges = knots.map(() => knots.map(() => proud + dice.between(-0.008, 0.008)));
      const isJoint = (column: number, row: number) => isEdge(column) || isEdge(row);
      const findAngle = (column: number) => turnwise * (from + (to - from) * knots[column]);
      writer.use({ layer: "hewn", tint });
      drawSheet(writer, knots.length - 1, knots.length - 1, (column, row): Spot => {
        const [radius, y] = findSpot(knots[row], isJoint(column, row) ? 0 : bulges[row][column]);
        return [Math.sin(findAngle(column)) * radius, y, Math.cos(findAngle(column)) * radius];
      }, ([x, y, z], column) => [findAngle(column) * 0.84 + shift, y - Math.hypot(x, z) + shift], (column, row) => ({ tint: isJoint(column, row) ? mixTint(tint, 0.42) : tint }));
    });
  };
  for (let row = 0; row < top; row += 1) {
    const [low, high] = [WELL_ROWS[row], WELL_ROWS[row + 1]];
    lay(dice.roll() < 0.5 ? 12 : 13, row ? 1 : 0.78, 1, (down, out) => [0.785 + out, high - (high - low) * down]);
    if (row) lay(9, 0.7, -1, (down, out) => [0.605 - out * 0.6, high - (high - low) * down]);
  }
  /// Вінець стерли відрами: плити світліші й округлі, одним полотном зсередини через верх назовні.
  lay(9, 1.1, 1, (along, out) => { const reach = along * 2 - 1; return [0.7 + reach * (0.13 + out * 0.5), WELL_ROWS[top] + (Math.abs(reach) === 1 ? 0 : WELL_RIM - WELL_ROWS[top] - 0.08 + out)]; });
}

function drawCart(writer: MeshWriter, dice: Dice) {
  boards(writer, dice, [0, 0.72, 0.2], [1.1, 0.05, 2.1], 8, "timber", 1.45);
  for (const side of [-1, 1]) {
    for (const y of [0.86, 1.06]) { wood(writer, dice, "timber", 1.45); writer.box([side * 0.56, y, 0.2], [0.04, 0.13, 2.1]); }
    wood(writer, dice, "darkwood");
    for (const z of [-0.7, 0.2, 1.1]) writer.beam([side * 0.55, 0.62, z], [side * 0.63, 1.16, z], 0.06, 0.06);
    writer.beam([side * 0.36, 0.64, 1.1], [side * 0.3, 0.42, -1.5], 0.08, 0.08);
    writer.at(side * 0.76, 0.56, 0.35, () => drawWheel(writer, dice, 0.56, 10, 0.08));
  }
  writer.tube([[-0.8, 0.56, 0.35], [0.8, 0.56, 0.35]], [0.05], 8);
}

const YARD: Partial<Record<PropModel, Draw>> = {
  streetLamp(writer, dice) {
    writer.use({ layer: "hewn", tint: pickStoneTint(dice) });
    writer.lathe([[0.23, 0], [0.22, 0.1], [0.16, 0.13], [0.13, 0.34], [0.09, 0.37]], 8);
    iron(writer);
    writer.lathe([[0.085, 0.36], [0.075, 0.42], [0.05, 0.5], [0.04, 2.36], [0.06, 2.4], [0.035, 2.44], [0.035, 2.52]], 10);
    for (const y of [0.9, 2.05]) writer.lathe([[0.043, y], [0.062, y + 0.025], [0.043, y + 0.05]], 10);
    for (const side of [-1, 1]) writer.tube([[0, 2.16, 0], [side * 0.14, 2.24, 0], [side * 0.19, 2.38, 0], [side * 0.14, 2.52, 0]], [0.016], 6);
    writer.box([0, 2.55, 0], [0.3, 0.05, 0.3], 0.012);
    for (const x of [-1, 1]) for (const z of [-1, 1]) writer.beam([x * 0.12, 2.57, z * 0.12], [x * 0.17, 2.92, z * 0.17], 0.022, 0.022);
    for (const side of [-1, 1]) {
      writer.box([0, 2.92, side * 0.17], [0.36, 0.03, 0.024], 0.006);
      writer.box([side * 0.17, 2.92, 0], [0.024, 0.03, 0.36], 0.006);
    }
    writer.at(0, 2.93, 0, () => writer.lathe([[0.29, 0], [0.27, 0.02], [0.09, 0.15], [0.03, 0.17], [0.03, 0.2], [0, 0.22]], 4), Math.PI / 4);
    writer.use({ layer: "wax", tint: [1.5, 1.35, 1] });
    writer.lathe([[0.05, 2.57], [0.035, 2.6], [0.033, 2.72], [0, 2.73]], 10);
  },
  firewood(writer, dice) {
    const sides = 12;
    for (let row = 0; row < 6; row += 1) for (let index = 0; index < 11 - (row % 2); index += 1) {
      const [x, y, radius, shift] = [-0.8 + (index + (row % 2) / 2) * 0.16, 0.08 + row * 0.148, dice.between(0.068, 0.082), dice.between(-0.03, 0.03)];
      writer.use({ layer: "bark", tint: [0.7, 0.6, 0.5] });
      writer.tube([[x, y, -0.27 + shift], [x, y, 0.27 + shift]], [radius], 10, { capStart: false, capEnd: false });
      writer.use({ layer: "timber", tint: [1.5, 1.3, 1.05] });
      for (const end of [-0.27, 0.27]) for (let side = 1; side < sides - 1; side += 1) {
        const [first, from, to] = [0, side, side + 1].map((step) => (step / sides) * Math.PI * 2 * Math.sign(end)).map((angle): Spot => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, end + shift]);
        writer.triangle(first, from, to);
      }
    }
    wood(writer, dice, "darkwood");
    for (const x of [-0.9, 0.9]) for (const z of [-0.2, 0.2]) writer.box([x, 0.5, z], [0.06, 1.02, 0.06]);
  },
  emptyCart: drawCart,
  cart(writer, dice) {
    drawCart(writer, dice);
    writer.use({ layer: "thatch", tint: [1.1, 1, 0.82] });
    writer.at(0, 0.74, 0.35, () => { writer.lathe([[0.5, 0], [0.55, 0.14], [0.5, 0.34], [0.32, 0.52], [0.1, 0.6], [0, 0.61]], 22, { squash: 1.45, wobble: (angle, y) => 1 + Math.sin(angle * 5 + y * 8) * 0.05 }); drawStraws(writer, dice, 90, (angle, share) => [Math.sin(angle) * 0.56 * Math.sqrt(share), 0.62 - 0.45 * share, Math.cos(angle) * 0.8 * Math.sqrt(share)]); });
  },
  wheelbarrow(writer, dice) {
    boards(writer, dice, [0, 0.36, 0.05], [0.5, 0.035, 0.75], 4);
    for (const side of [-1, 1]) { wood(writer, dice); writer.at(side * 0.28, 0.48, 0.05, () => writer.box([0, 0, 0], [0.03, 0.26, 0.76]), 0, 0, -side * 0.25); wood(writer, dice, "darkwood"); writer.beam([side * 0.2, 0.3, -0.62], [side * 0.29, 0.5, 0.75], 0.045, 0.045); writer.box([side * 0.24, 0.16, 0.36], [0.045, 0.34, 0.045]); }
    writer.at(0, 0.24, -0.52, () => drawWheel(writer, dice, 0.24, 6, 0.05));
  },
  well(writer, dice) {
    drawWellRing(writer, dice);
    drawPool(writer, 0.34, (angle) => [Math.sin(angle) * 0.62, Math.cos(angle) * 0.62]);
    wood(writer, dice, "darkwood");
    for (const side of [-1, 1]) writer.box([side * 0.7, 1.15, 0], [0.12, 2.3, 0.12]);
    writer.tube([[-0.82, 1.45, 0], [1, 1.45, 0]], [0.07], 9);
    writer.beam([1, 1.45, 0], [1, 1.2, 0.16], 0.04, 0.04);
    writer.use({ layer: "wool", tint: [0.65, 0.5, 0.32] });
    for (let turn = 0; turn < 6; turn += 1) hoop(writer, ring(-0.12 + turn * 0.05, 1.45, 0, 0.085, "x"), 0.02, 5);
    writer.tube([[0, 1.4, 0.08], [0, 1.02, 0.08]], [0.012], 5);
    writer.at(0, 0.8, 0.08, () => drawBarrel(writer, dice, 0.24, 0.13));
    for (const side of [-1, 1]) writer.at(0, 2.42, 0, () => { for (let row = 0; row < 4; row += 1) { wood(writer, dice, "shingle"); writer.box([0, -0.02 * row, 0.12 + row * 0.2], [1.95, 0.035, 0.26]); } }, side > 0 ? 0 : Math.PI, 0.62);
  },
  fence(writer, dice) {
    wood(writer, dice, "darkwood", 1.2);
    for (const x of [-0.94, 0, 0.94]) writer.tube([[x, -0.2, 0], [x + dice.between(-0.03, 0.03), 1, 0]], [0.045, 0.035], 7);
    for (let row = 0; row < 11; row += 1) {
      writer.use({ layer: "bark", tint: [dice.between(0.85, 1.25), 0.9, 0.72] });
      writer.tube(Array.from({ length: 13 }, (_, index): Spot => { const x = -1 + index / 6; return [x, 0.1 + row * 0.075 + dice.between(-0.008, 0.008), Math.cos(x * 3.34) * 0.05 * (row % 2 ? 1 : -1)]; }), [0.019], 5);
    }
    writer.use({ layer: "wax", tint: CLAY });
    if (dice.roll() < 0.3) writer.at(0.94, 0.98, 0, () => writer.lathe([[0.02, 0.2], [0.09, 0.16], [0.11, 0.08], [0.07, 0.01], [0.085, -0.03]].reverse() as [number, number][], 12));
  },
  gatePost(writer, dice) {
    for (let row = 0; row < 7; row += 1) { writer.use({ layer: "ashlar", tint: pickStoneTint(dice) }); writer.box([0, 0.14 + row * 0.27, 0], [0.4 + (row % 2) * 0.03, 0.262, 0.4 + ((row + 1) % 2) * 0.03], 0.03); }
    writer.box([0, 1.97, 0], [0.54, 0.13, 0.54], 0.035);
    writer.use({ layer: "hewn", tint: [0.95, 0.93, 0.88] });
    /// Шапку стесано вручну: чотири схили різної крутості до збитого верху.
    const [eaves, crown] = ([[0.255, 2.03], [0.1, 2.27]] as const).map(([reach, y]) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, z]): Spot => [x * reach + dice.between(-0.02, 0.02), y + dice.between(-0.025, 0.025), z * reach + dice.between(-0.02, 0.02)]));
    eaves.forEach((corner, side) => writer.quad(corner, eaves[(side + 1) % 4], crown[(side + 1) % 4], crown[side]));
    writer.quad(crown[0], crown[1], crown[2], crown[3]);
  },
  signpost(writer, dice) {
    wood(writer, dice, "darkwood");
    writer.tube([[0, -0.2, 0], [0.03, 2.4, 0.02]], [0.075, 0.055], 8);
    for (const [y, turn, length] of [[2.1, 0.3, 0.95], [1.8, 2.5, 0.8], [1.5, -0.9, 0.7]]) writer.at(0, y, 0, () => { wood(writer, dice, "planks"); writer.box([length / 2, 0, 0.07], [length, 0.19, 0.035]); writer.at(length, 0, 0.07, () => writer.box([0, 0, 0], [0.135, 0.135, 0.033]), 0, 0, 0.785); }, turn);
  },
  hayStack(writer, dice) {
    /// Стіг осів набік: низ розповзся по землі, пасма злежалися нерівно, верх прим'ятий.
    const [columns, rows] = writer.isLight ? [18, 6] : [36, 11];
    const swell = Array.from({ length: columns }, () => dice.between(-0.07, 0.07));
    const findSpot = (column: number, row: number): Spot => {
      const [angle, share] = [(-column / columns) * 6.2832, row / rows];
      const lumps = 1 + swell[(Math.round(column) + columns) % columns] * (1 - share * 0.5) + Math.sin(angle * 2 + share * 4) * 0.06 + Math.sin(angle * 5 - share * 9) * 0.04;
      const reach = (1.16 * Math.max(0, 1 - share ** 1.7) ** 0.62 + 0.16 * (1 - share) ** 6) * lumps;
      return [Math.sin(angle) * reach + share * 0.12, share * 2 - Math.max(0, share - 0.8) * (0.9 + Math.sin(angle * 3) * 0.5), Math.cos(angle) * reach - share * 0.07];
    };
    const findShade = (row: number) => 0.62 + 0.48 * Math.min(1, row / rows / 0.35);
    writer.use({ layer: "thatch" });
    drawSheet(writer, columns, rows, findSpot, ([x, y, z], column) => [(-column / columns) * 6.9115, y - Math.hypot(x, z) * 0.8], (column, row) => ({ tint: mixTint([1.1, 1, 0.82], findShade(row) * (1 + swell[column % columns] * Math.sin(row * 2.3) * 1.5)) }));
    /// Крок золотого перерізу розкладає пасма рівно: випадкові лишали голі латки гладкого сіна.
    for (let tuft = 0; tuft < 170; tuft += 1) { const [column, share] = [((tuft * 0.618) % 1) * columns, dice.between(0.18, 0.96)]; drawTuft(writer, dice, findSpot(column, share * rows), findSpot(column + dice.between(-0.035, 0.035) * columns, Math.max(0, share - dice.between(0.08, 0.26)) * rows)); }
    drawStraws(writer, dice, writer.isLight ? 80 : 110, (angle, share) => findSpot(Math.round((angle / 6.2832) * columns), share * (rows - 1)));
    wood(writer, dice, "darkwood");
    writer.tube([[0.1, 1.55, -0.05], [0.16, 2.2, -0.08]], [0.035, 0.02], 6);
  },
  trough(writer, dice) {
    wood(writer, dice, "timber", 0.85);
    for (const z of [-0.28, 0.28]) writer.box([0, 0.33, z], [1.8, 0.42, 0.06]);
    for (const x of [-0.86, 0.86]) writer.box([x, 0.33, 0], [0.07, 0.42, 0.56]);
    writer.box([0, 0.15, 0], [1.72, 0.05, 0.54]);
    for (const x of [-0.6, 0.6]) writer.box([x, 0.06, 0], [0.12, 0.13, 0.62]);
    drawPool(writer, 0.47, (angle) => { const [x, z] = [Math.sin(angle), Math.cos(angle)], reach = Math.max(Math.abs(x), Math.abs(z)); return [(x / reach) * 0.825, (z / reach) * 0.25]; });
  },
};

const MOSSY_WOOD: Tint = [0.4, 0.47, 0.27];
const MILL: Partial<Record<PropModel, Draw>> = {
  /// Вісь уздовж X: лопаті стоять у площині YZ, обертання додає рушій.
  millWheel(writer, dice) {
    const [radius, spokes] = [2.5, 12];
    writer.at(0, 2.6, 0, () => {
      for (const x of [-0.48, 0.48]) {
        for (const reach of [radius, radius - 0.42]) for (let part = 0; part < 24; part += 1) { const [from, to] = [(part / 24) * 6.2832, ((part + 1) / 24) * 6.2832]; wood(writer, dice, "darkwood", 1.1); writer.beam([x, Math.sin(from) * reach, Math.cos(from) * reach], [x, Math.sin(to) * reach, Math.cos(to) * reach], 0.09, 0.17); }
        for (let spoke = 0; spoke < spokes / 2; spoke += 1) { const angle = (spoke / (spokes / 2)) * Math.PI + 0.13; wood(writer, dice, "darkwood"); writer.beam([x, -Math.sin(angle) * radius, -Math.cos(angle) * radius], [x, Math.sin(angle) * radius, Math.cos(angle) * radius], 0.1, 0.15); }
      }
      for (let paddle = 0; paddle < 24; paddle += 1) { const angle = (paddle / 24) * 6.2832; if (dice.roll() < 0.35) writer.use({ layer: "planks", tint: MOSSY_WOOD }); else wood(writer, dice, "planks", 0.75); writer.beam([0, Math.sin(angle) * (radius - 0.46), Math.cos(angle) * (radius - 0.46)], [0, Math.sin(angle + 0.1) * (radius + 0.14), Math.cos(angle + 0.1) * (radius + 0.14)], 1.06, 0.045); }
      wood(writer, dice, "darkwood");
      writer.tube([[-1.5, 0, 0], [1, 0, 0]], [0.2], 12);
      iron(writer);
      for (const x of [-0.75, -0.3, 0.3, 0.75]) hoop(writer, ring(x, 0, 0, 0.205, "x"), 0.028);
    });
  },
  millstone(writer, dice) {
    writer.use({ layer: "hewn", tint: [0.85, 0.84, 0.82] });
    writer.lathe([[0.83, 0], [0.85, 0.04], [0.85, 0.4], [0.8, 0.44], [0, 0.44]], 32);
    writer.use({ layer: "rock", tint: [1.35, 1.3, 1.22] });
    writer.lathe([[0.66, 0.46], [0.7, 0.49], [0.7, 0.74], [0.66, 0.78], [0.12, 0.78], [0.1, 0.72]], 32);
    iron(writer);
    writer.lathe([[0.705, 0.58], [0.715, 0.59], [0.715, 0.65], [0.705, 0.66]], 32);
    wood(writer, dice, "darkwood");
    writer.tube([[0, 0.5, 0], [0, 1.15, 0]], [0.055], 8);
    writer.beam([-0.45, 0.8, 0], [0.45, 0.8, 0], 0.09, 0.07);
    writer.use({ layer: "plaster", tint: [0.8, 0.75, 0.64] });
    writer.lathe([[0.77, 0.441], [0.73, 0.449], [0.69, 0.468], [0.66, 0.47]], 40, { wobble: (angle) => 1 + Math.sin(angle * 5) * 0.018 + Math.sin(angle * 11 + 2) * 0.01 });
  },
  gearShaft(writer, dice) {
    wood(writer, dice, "darkwood");
    writer.lathe([[0.13, 0], [0.13, 3]], 8);
    iron(writer);
    for (const y of [0.35, 1.1, 2.7]) hoop(writer, ring(0, y, 0, 0.135), 0.02);
    for (const [y, reach] of [[0.7, 0.42], [2.1, 0.44]]) {
      wood(writer, dice, "timber", 0.8);
      writer.lathe([[reach - 0.14, y - 0.05], [reach, y - 0.05], [reach, y + 0.05], [reach - 0.14, y + 0.05], [reach - 0.14, y - 0.05]], 24);
      writer.box([0, y, 0], [reach * 1.8, 0.07, 0.1]);
      writer.box([0, y, 0], [0.1, 0.07, reach * 1.8]);
      for (let cog = 0; cog < 18; cog += 1) { const angle = (cog / 18) * 6.283; writer.box([Math.sin(angle) * (reach - 0.06), y + 0.1, Math.cos(angle) * (reach - 0.06)], [0.045, 0.12, 0.045]); }
    }
  },
  hopper(writer, dice) {
    wood(writer, dice, "darkwood", 1.2);
    legs(writer, 0.55, 0.55, 1.35, 0.1);
    for (let side = 0; side < 4; side += 1) writer.at(0, 0, 0, () => { for (let row = 0; row < 5; row += 1) { const [low, high] = [row / 5, (row + 1) / 5]; const [wideLow, wideHigh] = [0.16 + low * 0.5, 0.16 + high * 0.5]; wood(writer, dice, "timber"); const [yLow, yHigh] = [0.75 + low * 0.93, 0.75 + high * 0.93]; writer.quad([-wideLow, yLow, wideLow], [wideLow, yLow, wideLow], [wideHigh, yHigh, wideHigh], [-wideHigh, yHigh, wideHigh]); writer.quad([wideLow * 0.93, yLow, wideLow * 0.93], [-wideLow * 0.93, yLow, wideLow * 0.93], [-wideHigh * 0.95, yHigh, wideHigh * 0.95], [wideHigh * 0.95, yHigh, wideHigh * 0.95]); } wood(writer, dice, "darkwood"); writer.box([0, 1.69, 0.66], [side % 2 ? 1.24 : 1.4, 0.08, 0.08]); }, (side * Math.PI) / 2);
    writer.use({ layer: "sand", tint: [1.3, 1.05, 0.6] });
    writer.lathe([[0.56, 1.46], [0.3, 1.55], [0, 1.6]], 16);
  },
};

const PORRIDGE: readonly Tint[] = [[0.2, 0.12, 0.04], [0.36, 0.24, 0.09], [0.42, 0.29, 0.12]];
const CAMP: Partial<Record<PropModel, Draw>> = {
  tent(writer, dice, tint) {
    const base = tint ?? ([0.36, 0.29, 0.19] as Tint);
    const [steps, folds] = writer.isLight ? [6, 14] : [12, 42];
    /// Полотно провисає між кілками, а від них угору біжать складки.
    const sag = (share: number, along: number) => Math.sin(share * Math.PI) * 0.13 * (0.6 + 0.4 * Math.cos(along * 6.283 * 2)) + Math.sin(along * 6.283 * 7 + share * 1.4) * 0.028 * (1 - share) ** 0.6 * Math.min(1, share * 9 + 0.35);
    writer.use({ layer: "cloth", tint: base });
    for (const side of [-1, 1]) drawSheet(writer, steps, folds, (column, row) => {
      const [share, along] = [column / steps, side < 0 ? row / folds : 1 - row / folds];
      return [side * (1.28 * (1 - share) - sag(share, along)), 1.85 * share - sag(share, along) * 0.5 - Math.sin(along * Math.PI) * 0.09 * share, -1.45 + 2.9 * along];
    }, ([x, y, z]) => [z, Math.hypot(1.28 - Math.abs(x), y)]);
    writer.triangle([-1.2, 0, 1.4], [1.2, 0, 1.4], [0, 1.74, 1.4]);
    wood(writer, dice, "darkwood");
    for (const z of [-1.45, 1.45]) for (const side of [-1, 1]) writer.tube([[side * 1.3, 0, z], [side * -0.1, 2, z]], [0.035], 7);
    writer.tube([[0, 1.86, -1.55], [0, 1.86, 1.55]], [0.035], 7);
  },
  campfire(writer, dice) {
    for (let stone = 0; stone < 11; stone += 1) { const angle = (stone / 11) * 6.283; writer.use({ layer: "rock" }); writer.boulder([Math.sin(angle) * 0.44, 0.06, Math.cos(angle) * 0.44], [0.24, 0.2, 0.2], dice, 1); }
    drawLogs(writer, dice, 0.3, 0.05);
  },
  banner(writer, dice, tint) {
    wood(writer, dice, "darkwood");
    writer.tube([[0, 0, 0], [0, 3.2, 0]], [0.04, 0.03], 8);
    writer.tube([[-0.42, 2.95, -0.045], [0.42, 2.95, -0.045]], [0.022], 6);
    writer.use({ layer: "gold" });
    writer.at(0, 3.18, 0, () => writer.lathe([[0.02, 0], [0.05, 0.05], [0.02, 0.1], [0, 0.17]], 8));
    writer.use({ layer: "cloth", tint: mixTint(tint ?? [0.62, 0.1, 0.11], 0.45) });
    const [columns, rows] = [4, 10];
    drawSheet(writer, columns, rows, (column, row) => {
      const [side, share] = [1 - (column / columns) * 2, row / rows];
      const notch = row === rows ? 0.2 * (1 - Math.abs(side)) : 0;
      return [side * 0.38, 2.94 - share * 1.7 + notch, -0.072 - (1 + Math.sin(share * 5 + side * 1.6)) * 0.025 * share];
    }, ([x, y]) => [x, y], (_, row) => ({ sway: (row / rows) * 0.6 }));
  },
  bedroll(writer, dice, tint) {
    writer.use({ layer: "fur", tint: [0.25, 0.17, 0.11] });
    drawCushion(writer, dice, [0, 0, 0], [0.86, 0.07, 1.94], 0.1);
    /// Ковдра лежить просто неба: з кольором хатньої вона на сонці світилася б.
    writer.use({ layer: "wool", tint: mixTint(tint ?? [0.2, 0.22, 0.14], 0.4) });
    writer.at(0.02, 0.035, -0.28, () => drawCushion(writer, dice, [0, 0, 0], [0.8, 0.13, 1.26], 0.3), 0.04);
    writer.use({ layer: "weave", tint: [0.42, 0.33, 0.22] });
    writer.tube([[-0.31, 0.12, 0.76], [-0.28, 0.13, 0.76], [0, 0.125, 0.77], [0.28, 0.13, 0.76], [0.31, 0.12, 0.76]], [0.045, 0.085, 0.09, 0.085, 0.045], 14);
    writer.use({ layer: "leather", tint: [0.4, 0.24, 0.14] });
    for (const x of [-0.17, 0.17]) hoop(writer, ring(x, 0.126, 0.765, 0.092, "x"), 0.009);
  },
  cauldron(writer, dice) {
    iron(writer);
    writer.at(0, 0.3, 0, () => writer.lathe([[0.02, 0], [0.22, 0.05], [0.34, 0.22], [0.31, 0.42], [0.36, 0.48], [0.31, 0.48], [0.28, 0.4], [0.3, 0.36]], 20));
    drawPool(writer, 0.672, (angle) => [Math.sin(angle) * 0.3, Math.cos(angle) * 0.3], PORRIDGE);
    iron(writer);
    for (let leg = 0; leg < 3; leg += 1) writer.tube([[Math.sin(leg * 2.094) * 0.2, 0.38, Math.cos(leg * 2.094) * 0.2], [Math.sin(leg * 2.094) * 0.3, 0, Math.cos(leg * 2.094) * 0.3]], [0.035, 0.025], 6);
    drawLogs(writer, dice, 0.2, 0.04);
  },
};

export const PROP_DRAWS: Partial<Record<PropModel, Draw>> = { ...FURNITURE_DRAWS, ...YARD, ...MILL, ...MONUMENT_DRAWS, ...CHEST_DRAWS, ...CAMP, ...NATURE_DRAWS };

/// Їхню тінь дає сама скеля. Власна лишалася б плямою на стіні, коли пласт сховано від камери згори. Осип стоїть на підлозі, тож тінь має. Кристал світиться сам: від лампи над ним лягала б чорна зірка.
const SUNK_IN_ROCK: ReadonlySet<PropModel> = new Set<PropModel>(["rockStrata", "rockLedge", "crystalCluster"]);

export function findPropDraw(model: PropModel): Draw {
  const packed = findPackedModel(model);
  return packed ? (writer, _dice, tint) => writer.place(packed, tint, SUNK_IN_ROCK.has(model)) : PROP_DRAWS[model] ?? findStandInDraw(model);
}
