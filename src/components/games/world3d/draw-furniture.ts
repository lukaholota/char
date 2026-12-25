import type { PropModel } from "@/rules/world3d/props";
import { mixTint, type Tint } from "./mesh-writer";
import { boards, drawLogs, drawShelves, iron, pickStoneTint, wood, type Draw, type Spot } from "./prop-parts";

export const FURNITURE_DRAWS: Partial<Record<PropModel, Draw>> = {
  shelf: (writer, dice) => drawShelves(writer, dice, 1.4, 1.9, 0.4, 4),
  cupboard(writer, dice) {
    wood(writer, dice, "darkwood", 1.2);
    writer.box([0, 0.48, 0], [1.2, 0.88, 0.52]);
    boards(writer, dice, [0, 0.94, -0.02], [1.24, 0.045, 0.56], 2);
    writer.at(0, 0.96, 0.08, () => drawShelves(writer, dice, 1.12, 0.94, 0.34, 2));
    for (const x of [-0.3, 0.3]) { wood(writer, dice, "timber"); writer.box([x, 0.5, -0.265], [0.52, 0.7, 0.03]); iron(writer); writer.box([x * 0.25, 0.52, -0.29], [0.03, 0.08, 0.02]); }
  },
  hearth(writer, dice) {
    /// Легкий профіль фасок не має: шви між каменями там тримає темне осердя.
    if (writer.isLight) { writer.use({ layer: "hewn", tint: [0.2, 0.19, 0.18] }); for (const side of [-1, 1]) writer.box([side * 0.74, 0.63, 0], [0.38, 1.24, 0.84]); }
    for (const side of [-1, 1]) for (let row = 0; row < 5; row += 1) { writer.use({ layer: "fieldstone", tint: mixTint(pickStoneTint(dice), 0.8) }); writer.box([side * dice.between(0.72, 0.76), 0.13 + row * 0.25, 0], [0.42, writer.isLight ? 0.23 : 0.245, 0.88], 0.035); }
    writer.use({ layer: "fieldstone" });
    writer.box([0, 0.7, 0.38], [1.3, 1.4, 0.14], 0);
    writer.use({ layer: "ashlar", tint: [0.8, 0.78, 0.76] });
    writer.box([0, 0.06, -0.08], [1.9, 0.12, 1.05], 0.03);
    wood(writer, dice, "darkwood");
    writer.box([0, 1.36, -0.08], [1.98, 0.2, 0.98], 0.03);
    writer.use({ layer: "plaster", tint: [0.85, 0.82, 0.78] });
    writer.at(0, 1.45, 0.08, () => { const [low, high]: Spot[][] = [[[-0.85, 0, -0.5], [0.85, 0, -0.5], [0.85, 0, 0.36], [-0.85, 0, 0.36]], [[-0.42, 0.95, -0.1], [0.42, 0.95, -0.1], [0.42, 0.95, 0.36], [-0.42, 0.95, 0.36]]]; for (let side = 0; side < 4; side += 1) writer.quad(low[(side + 1) % 4], low[side], high[side], high[(side + 1) % 4]); });
    writer.at(0, 0.13, 0, () => drawLogs(writer, dice, 0.34, 0.06));
    iron(writer);
    for (const x of [-0.35, 0.35]) writer.beam([x, 0.2, -0.36], [x, 0.44, -0.36], 0.03, 0.03);
  },
  rug(writer, _dice, tint) {
    const base = tint ?? ([0.2, 0.045, 0.045] as Tint);
    writer.use({ layer: "wool", tint: base });
    writer.box([0, 0.009, 0], [2.6, 0.018, 1.7], 0.006);
    writer.use({ layer: "wool", tint: [0.5, 0.33, 0.13] });
    for (const z of [-0.72, 0.72]) writer.box([0, 0.0135, z], [2.36, 0.012, 0.05], 0);
    for (const x of [-1.16, 1.16]) writer.box([x, 0.0135, 0], [0.05, 0.012, 1.44], 0);
    for (const [wide, high, dye] of [[0.52, 0.0135, [0.5, 0.33, 0.13]], [0.45, 0.0145, [0.05, 0.065, 0.12]], [0.17, 0.0155, [0.5, 0.33, 0.13]]] as const) {
      writer.use({ layer: "wool", tint: dye });
      for (const x of [-0.72, 0, 0.72]) writer.at(x, high, 0, () => writer.box([0, 0, 0], [wide, 0.012, wide], 0), 0.785);
    }
    writer.use({ layer: "wool", tint: [0.62, 0.52, 0.36] });
    for (const end of [-1, 1]) for (let z = -0.82; z < 0.83; z += 0.055) writer.box([end * 1.34, 0.006, z], [0.09, 0.01, 0.018], 0);
  },
};
