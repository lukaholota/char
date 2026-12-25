import { WORLD_PROPS, type PropCategory, type PropModel, type PropSpec } from "@/rules/world3d/props";
import type { SurfaceLayer } from "./surface-layers";
import type { Tint } from "./mesh-writer";
import { drawSheet, type Draw } from "./prop-parts";

type Material = { layer: SurfaceLayer; tint: Tint };
/// Барви — середні з самих моделей, трохи темніші: підміна замінника моделлю не має спалахувати.
const WOOD: Material = { layer: "timber", tint: [0.44, 0.43, 0.41] };
const DARK_WOOD: Material = { layer: "darkwood", tint: [0.6, 0.59, 0.57] };
const STONE: Material = { layer: "hewn", tint: [0.62, 0.6, 0.55] };
const ROCK: Material = { layer: "rock", tint: [0.78, 0.72, 0.66] };
const CRYSTAL: Material = { layer: "crystal", tint: [0.13, 0.27, 0.3] };
const IRON: Material = { layer: "iron", tint: [0.19, 0.19, 0.18] };
const BRASS: Material = { layer: "gold", tint: [0.48, 0.4, 0.29] };
const WAX: Material = { layer: "wax", tint: [1, 0.9, 0.68] };

const CATEGORY_MATERIALS: Partial<Record<PropCategory, Material>> = { temple: STONE, dungeon: ROCK, build: STONE, nature: ROCK, books: DARK_WOOD, light: BRASS };
const OWN_MATERIALS: Partial<Record<PropModel, Material>> = {
  crystalCluster: CRYSTAL, sarcophagus: STONE, "ruin-column": STONE, coffin: WOOD, stocks: WOOD, mineCart: WOOD,
  pew: DARK_WOOD, wardrobe: DARK_WOOD, armchair: DARK_WOOD, bookcase: DARK_WOOD, candelabra: IRON,
  forge: { layer: "fieldstone", tint: [0.5, 0.49, 0.46] },
};
const SEATS = new Set<PropModel>(["chair", "armchair", "pew"]);
const SQUARE = new Set<PropModel>(["crate"]);
const TOP = 0.05;

/// Порожня клітка з тонкою жердиною читалася б як вільне місце, тож ґрати видно й до завантаження.
const drawCage: Draw = (writer) => {
  const [half, high, peak] = [0.44, 1.86, 2.13];
  writer.use(WOOD);
  writer.box([0, 0.06, 0], [0.93, 0.12, 0.93], 0);
  writer.use(IRON);
  for (let side = 0; side < 4; side += 1) {
    writer.at(0, 0, 0, () => {
      writer.box([half, high / 2, half], [0.042, high, 0.042], 0);
      for (const y of [0.96, high]) writer.quad([-half, y - 0.03, half], [half, y - 0.03, half], [half, y + 0.03, half], [-half, y + 0.03, half]);
      for (const x of [-half / 2, 0, half / 2]) writer.quad([x - 0.013, 0.12, half], [x + 0.013, 0.12, half], [x + 0.013, high, half], [x - 0.013, high, half]);
      writer.beam([half, high, half], [0, peak, 0], 0.025, 0.025, 0);
    }, (side * Math.PI) / 2);
  }
};
const OWN_STAND_INS: Partial<Record<PropModel, Draw>> = { cage: drawCage };

/// Моделі ще немає, а тіло вже тверде: замінник показує, куди не пройти, і ніколи не помітніший за сам предмет.
export function findStandInDraw(model: PropModel): Draw {
  const own = OWN_STAND_INS[model];
  if (own) return own;
  const { size, category, body, seeThrough }: PropSpec = WORLD_PROPS[model];
  const [width, height, depth] = size.map((side) => side / 1000);
  const material = OWN_MATERIALS[model] ?? CATEGORY_MATERIALS[category] ?? WOOD;
  const isSolid = body === "solid";
  const isCandle = category === "light" && height > 1.3 * width;
  const isSeat = SEATS.has(model);
  const isPointed = material === ROCK || material === CRYSTAL;
  const isOverhead = !isSolid && !isCandle && !isSeat && model !== "stalactite" && (height > 1.2 || (category === "light" && width > 0.6));
  const isOnWall = !isSolid && depth < 0.15 && height > 0.5;
  return (writer) => {
    if (isOverhead || isOnWall) return;
    writer.use(material);
    const drawTaper = (low: number, high: number, tall: number) => writer.lathe([[0, 0], [low, 0], [high, tall], [0, tall]], isPointed ? 7 : 12);
    /// Верх окремо від боків: інакше фаска нахиляє його нормалі, і дошки сходяться віялом.
    const drawRound = (radius: number, from: number, to: number, bevel: number) => {
      const sides = writer.isLight ? 12 : 20;
      writer.lathe([[0, from], [radius, from], [radius, to - bevel], [radius - bevel, to]], 20);
      drawSheet(writer, sides, 1, (side, row) => { const [angle, reach] = [(-side / sides) * 6.2832, (1 - row) * (radius - bevel)]; return [Math.sin(angle) * reach, to, Math.cos(angle) * reach]; }, ([x, , z]) => [x, z]);
    };
    const drawBlock = (from: number, to: number, by: number) => {
      const bevel = Math.min(0.04, (to - from) * 0.2);
      if (width === depth && !SQUARE.has(model)) drawRound((width / 2) * by, from, to, bevel);
      else writer.box([0, (from + to) / 2, 0], [width * by, to - from, depth * by], bevel);
    };
    if (isCandle) {
      drawTaper(width * 0.25, width * 0.06, height * 0.8);
      writer.use(WAX);
      writer.box([0, height * 0.86, 0], [width * 0.6, height * 0.12, width * 0.12], 0);
    } else if (isSeat) {
      writer.box([0, height * 0.25, 0], [width * 0.9, height * 0.5, depth * 0.9], 0.02);
      writer.box([0, height * 0.72, depth * 0.38], [width * 0.9, height * 0.46, 0.06], 0.02);
    } else if (isPointed) {
      const [wide, narrow] = [Math.min(width, depth) / 2, Math.min(width, depth) / 9];
      if (model === "stalactite") drawTaper(narrow, wide, height);
      else drawTaper(wide, narrow, height * (isSolid ? 1 : 0.6));
    } else if (seeThrough && (category === "furniture" || model === "lectern")) {
      drawBlock(height - TOP, height, 1);
      drawBlock(0, height - TOP, 0.5);
    } else drawBlock(0, height * (isSolid ? 1 : 0.6), isSolid ? 1 : 0.6);
  };
}
