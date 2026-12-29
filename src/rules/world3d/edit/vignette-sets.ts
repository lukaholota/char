import type { TerrainPaint } from "../nodes";
import type { PropModel } from "../props";

/// at — зсув від середини сценки в міліметрах, above — висота над опорою: кухоль на столі. track — куди від середини тягнеться слід: колія від воза до воріт.
export type VignettePart = { model: PropModel; at: readonly [number, number]; yaw: number; scale?: number; above?: number };
export type VignetteVariant = { parts: readonly VignettePart[]; trace?: { paint: TerrainPaint; radius: number; track?: readonly [number, number] } };
export type VignettePlace = "yard" | "wild" | "indoor" | "cave";
export type Vignette = { name: string; place: VignettePlace; variants: readonly VignetteVariant[] };

const part = (model: PropModel, x: number, z: number, yaw = 0, scale = 1, above = 0): VignettePart => ({ model, at: [x, z], yaw, ...(scale !== 1 && { scale }), ...(above && { above }) });

/// Висоти, на яких стоять дрібні речі.
const [TABLE, ROUND, BARREL, CRATE, CHEST, STUMP] = [784, 764, 950, 816, 620, 550];

/// Перша річ — головна; решта тулиться до неї купками й лишає людині місце стати. Дрібне лежить на великому.
export const VIGNETTES = {
  firewood: {
    name: "Колода й дрова", place: "yard",
    variants: [
      { parts: [part("firewood", 0, -900, 4), part("firewood", 1500, -350, 62, 0.85), part("stump", -500, 700, 20), part("log", -2000, 100, 24), part("log", -2450, 600, 12, 0.8), part("basket", 480, 900, 40), part("bucket", 1000, 640, 15, 0.9), part("stump", 900, 1700, 100, 0.65), part("stones", 2300, 900, 80, 0.5)], trace: { paint: "earth", radius: 1900 } },
      { parts: [part("log", 400, -1000, 82), part("log", 1500, -1650, 70, 0.75), part("firewood", -1300, 200, 12), part("firewood", -1100, 1150, 28, 0.75), part("stump", 800, 500, 70, 0.9), part("tankards", 1500, 1300, 40, 1, Math.round(STUMP * 0.7)), part("stump", 1500, 1300, 200, 0.7), part("ropeCoil", 200, 1200, 0), part("pickaxes", -2000, -700, 250)], trace: { paint: "earth", radius: 1800 } },
      { parts: [part("firewood", -900, -600, 170), part("firewood", -900, 400, 184, 0.9), part("wheelbarrow", 1100, 100, 215), part("stump", 200, 1300, 0), part("log", -200, -1900, 100, 0.8), part("sack", 1300, 1300, 60, 0.8), part("basket", 750, 1700, 20, 0.85), part("stump", -1000, 1750, 40, 0.6)], trace: { paint: "earth", radius: 1800 } },
    ],
  },
  camp: {
    name: "Стоянка", place: "wild",
    variants: [
      { parts: [part("campfire", 0, 0), part("tent", -2500, -1600, 40), part("log", 300, 1700, 96), part("bedroll", 1700, -600, 64), part("firewood", 2100, 1200, 130, 0.7), part("sack", -800, -1900, 20), part("basket", -350, -2100, 70, 0.8), part("bucket", 900, 950, 0), part("tankards", -500, 1250, 30, 0.9), part("bones", -1100, 700, 100, 0.5)], trace: { paint: "earth", radius: 2100 } },
      { parts: [part("campfire", 0, 0, 30), part("log", -1700, 300, 8), part("log", 500, -1700, 80, 0.9), part("bedroll", 1700, 700, 300), part("bedroll", 1100, 1900, 340), part("cauldron", 1500, -600, 0, 0.8), part("jug", 1950, -1050, 20, 0.8), part("sackPile", -1500, 2100, 200, 0.8), part("ropeCoil", -600, 2300, 0), part("plates", 800, 900, 60)], trace: { paint: "earth", radius: 1900 } },
      { parts: [part("campfire", 0, 400), part("tent", 2400, -1300, 305), part("tent", -2500, -1200, 60, 0.95), part("stump", -900, 1700, 0, 0.8), part("stump", 1000, 1600, 90, 0.8), part("crate", 300, -1800, 15, 0.9), part("bottles", 300, -1800, 60, 1, Math.round(CRATE * 0.9)), part("ropeCoil", 1100, -1900, 0), part("sack", -350, -2100, 200, 0.9), part("firewood", -2300, 1300, 60, 0.7), part("bucket", 500, 1050, 0, 0.9)], trace: { paint: "earth", radius: 2100 } },
    ],
  },
  lostCart: {
    name: "Покинутий віз", place: "wild",
    variants: [
      { parts: [part("cart", 0, 0, 24), part("crate", 1800, 700, 33), part("crate", 1700, -400, 78, 0.8), part("basket", 1500, 1500, 10, 0.9), part("sack", -1500, 900, 10), part("sack", -1900, 1250, 130, 0.85), part("barrel", -1700, -700, 0, 0.9), part("ropeCoil", 700, 2150, 0), part("stones", 200, 2700, 0, 0.6)], trace: { paint: "earth", radius: 1500, track: [2650, 5950] } },
      { parts: [part("cart", 0, 0, 197), part("sackPile", 2000, 200, 60, 0.9), part("sack", 1700, 1200, 20, 0.9), part("basket", -1400, 1300, 0), part("jug", -1750, 900, 40), part("bush", -2100, -1100, 0, 0.7), part("ropeCoil", 1200, 1900, 0), part("bones", -700, 2200, 50, 0.7)], trace: { paint: "earth", radius: 1500, track: [-1900, -6200] } },
      { parts: [part("cart", 0, 0, 110), part("barrel", 600, 1700, 0), part("barrel", -400, 1950, 50, 0.85), part("clayJars", 1700, 1500, 20, 0.8), part("chest", -1300, -1500, 200), part("bookStack", -500, -1500, 30, 0.8), part("log", 2000, -1500, 40, 0.8), part("sack", 1100, -1200, 80)], trace: { paint: "earth", radius: 1500, track: [6100, -2200] } },
    ],
  },
  millYard: {
    name: "Двір млина", place: "yard",
    variants: [
      { parts: [part("cart", -1900, -300, 12), part("sackPile", 700, -1300, 8), part("sackPile", 600, 100, 96, 0.8), part("sack", 1500, -350, 40), part("sack", 1750, 150, 110, 0.9), part("wheelbarrow", 1500, 1400, 205), part("sack", 1450, 1350, 190, 0.8, 300), part("basket", -250, 1250, 20), part("bucket", 250, 1500, 0), part("millstone", 2800, -1300, 35, 0.75)], trace: { paint: "sand", radius: 2000 } },
      { parts: [part("cart", 1050, 1750, 274), part("grainScales", -350, -150, 180), part("sack", 400, -20, 30, 0.8, 400), part("sackPile", 1700, -800, 14), part("sackPile", 2200, 230, 174, 0.8), part("sack", 950, 520, 150, 0.9), part("sack", -900, 560, 70, 0.85), part("sack", -1720, 120, 20, 0.95), part("crate", -350, -1250, 8), part("jug", -200, -1180, 0, 0.7, CRATE), part("wheelbarrow", -1250, 1500, 205), part("basket", -1100, -1000, 20)], trace: { paint: "earth", radius: 1500, track: [-6200, 1500] } },
      { parts: [part("cart", 1700, 200, 172), part("sackPile", -600, -1100, 20, 0.9), part("sack", -1500, -500, 60), part("sack", -100, 0, 10, 0.9), part("sack", 200, 380, 130, 0.8), part("millstone", -2300, 900, 70, 0.8), part("log", -900, 2000, 84, 0.8), part("ropeCoil", 100, 1500, 0), part("basket", -1400, 1100, 60), part("trough", 300, -2500, 4)], trace: { paint: "sand", radius: 2000 } },
    ],
  },
  dugOut: {
    name: "Робота копачів", place: "cave",
    variants: [
      { parts: [part("mineCart", 0, -300, 24), part("stones", 1400, -800, 40, 0.8), part("stones", 1000, 700, 130, 0.6), part("pickaxes", -1300, 500, 160), part("bucket", -900, 1000, 0), part("sack", -1500, -700, 30), part("oilLamp", -1650, 0, 90, 1, Math.round(CRATE * 0.8)), part("crate", -1650, 0, 10, 0.8), part("ropeCoil", 200, 1500, 0)], trace: { paint: "gravel", radius: 1700 } },
      { parts: [part("wheelbarrow", 300, 0, 40), part("stones", -900, -700, 0), part("stones", 1300, 500, 70, 0.7), part("barrel", -1500, 700, 0, 0.9), part("oilLamp", -1500, 700, 220, 1, Math.round(BARREL * 0.9)), part("pickaxes", 1500, -900, 250), part("basket", -700, 1200, 40), part("tankards", -300, 1500, 100, 0.9)], trace: { paint: "gravel", radius: 1600 } },
      { parts: [part("mineCart", 900, 200, 100), part("crate", -900, -900, 12), part("crate", -1100, 100, 80, 0.8), part("candlestick", -900, -900, 0, 1, CRATE), part("saltSacks", -600, 1300, 200, 0.9), part("stones", 800, -1200, 20, 0.7), part("bucket", 300, 1700, 0), part("pickaxes", 0, -1700, 180), part("bones", 1900, 1300, 60, 0.6)], trace: { paint: "gravel", radius: 1700 } },
    ],
  },
  setTable: {
    name: "Накритий стіл", place: "indoor",
    variants: [
      { parts: [part("rug", 0, 0, 3), part("table", 0, 0, 0), part("bench", 0, 720, 2), part("bench", -60, -700, 183), part("feast", 0, 0, 2, 1, TABLE), part("jug", 1150, 420, 0), part("basket", -1200, 420, 30, 0.9)] },
      { parts: [part("hide", 100, 60, 96, 1.1), part("roundTable", 0, 0, 20), part("chair", -40, -910, 175), part("chair", 880, 140, 80), part("stool", -560, 820, 40), part("candlestick", 120, -80, 0, 1, ROUND), part("tankards", -260, 180, 100, 1, ROUND), part("plates", 200, 260, 60, 0.9, ROUND), part("bottles", -180, -260, 0, 0.8, ROUND), part("barrel", -1450, -500, 0, 0.9), part("jug", -1450, -500, 200, 0.8, Math.round(BARREL * 0.9))] },
      { parts: [part("table", 0, 0, 94), part("stool", -760, -300, 20), part("stool", -800, 480, 70), part("chair", 800, 60, 85), part("breadBoard", 40, 420, 95, 1, TABLE), part("oilLamp", -60, -60, 200, 1, TABLE), part("tankards", 120, -520, 120, 1, TABLE), part("plates", 160, 60, 80, 0.9, TABLE), part("sack", 700, 1150, 40, 0.8), part("basket", 180, 1300, 0, 0.8), part("bucket", -700, 1250, 0)] },
      { parts: [part("rug", 0, 40, 88, 0.8), part("roundTable", 0, 0, 50), part("armchair", -1050, 60, 272), part("chair", 260, -920, 164), part("stool", 560, 800, 320), part("openBook", -230, 60, 280, 1, ROUND), part("scrolls", 190, -240, 30, 0.8, ROUND), part("candlestick", 180, 220, 0, 1, ROUND), part("bookStack", -960, -760, 25), part("chest", 1050, 260, 96, 0.8)] },
      { parts: [part("table", 0, 0, 3), part("bench", 40, 730, 1), part("stool", -520, -740, 170), part("stool", 430, -780, 195), part("plates", -460, 190, 10, 0.9, TABLE), part("plates", 520, -180, 190, 0.9, TABLE), part("breadBoard", 60, 200, 5, 1, TABLE), part("bottles", 560, 210, 20, 0.8, TABLE), part("sack", -1280, -240, 60, 0.85), part("jug", 1160, -420, 10), part("ropeCoil", -1230, 420, 30, 0.8)] },
      { parts: [part("roundTable", 0, 0, 0), part("stool", -640, -640, 40), part("stool", 700, -560, 310), part("stool", 620, 680, 220), part("stool", -720, 590, 130), part("oilLamp", 60, -40, 150, 1, ROUND), part("tankards", -300, 120, 15, 0.9, ROUND), part("tankards", 280, 230, 200, 0.9, ROUND), part("bottles", 260, -300, 0, 0.8, ROUND), part("crate", 1330, -120, 12, 0.8), part("basket", 1330, -120, 40, 0.8, Math.round(CRATE * 0.8))] },
    ],
  },
  storeCorner: {
    name: "Куток комори", place: "indoor",
    variants: [
      { parts: [part("crate", -700, -500, 5), part("crate", 250, -560, -8), part("crate", -640, -520, 14, 0.8, CRATE), part("basket", 280, -560, 40, 0.9, CRATE), part("barrel", 1150, -450, 0), part("candlestick", 1100, -420, 0, 1, BARREL), part("sack", -950, 350, 20), part("sack", -450, 480, 130, 0.85), part("jug", 750, 200, 0), part("ropeCoil", 250, 350, 40)] },
      { parts: [part("sackPile", -600, -450, 4), part("clayJars", 750, -500, 182), part("barrel", 1650, -250, 30, 0.9), part("tankards", 1650, -250, 60, 1, Math.round(BARREL * 0.9)), part("sack", 250, 250, 60, 0.9), part("basket", -950, 450, 10), part("bucket", 1100, 450, 0), part("jug", -450, 500, 80, 0.8)] },
      { parts: [part("kegRack", -400, -450, 180), part("barrel", 950, -500, 60), part("jug", 900, -500, 20, 0.8, BARREL), part("chest", 1800, -350, 170), part("bookStack", 1800, -350, 200, 0.7, CHEST), part("crate", -1500, -200, 12, 0.9), part("bottles", -1500, -200, 40, 0.9, Math.round(CRATE * 0.9)), part("bucket", 200, 400, 0), part("sack", -900, 600, 100, 0.8)] },
    ],
  },
} as const satisfies Record<string, Vignette>;

export type VignetteId = keyof typeof VIGNETTES;
export const VIGNETTE_IDS = Object.keys(VIGNETTES) as VignetteId[];
