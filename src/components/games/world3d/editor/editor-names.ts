import type { AmbientSoundKey } from "@/rules/game-atmosphere";
import type { BlockNode, BridgeNode, LightStyle, RoofNode, StairsNode, TerrainPaint, WallNode, WaterStyle, WorldMaterial, WorldNode, WorldWeather, ZoneUse } from "@/rules/world3d/nodes";
import { WORLD_PROPS } from "@/rules/world3d/props";
import type { GrowthChoice, GrowthMask } from "@/rules/world3d/edit/growth";
import { KIND_NAMES } from "@/rules/world3d/edit/presets";
import { fitRoofShape } from "@/rules/world3d/edit/roofs";
import type { SculptMode } from "@/rules/world3d/edit/terrain-brush";

export { KIND_NAMES };
export const MATERIAL_NAMES: Record<WorldMaterial, string> = {
  fieldstone: "Дикий камінь", ashlar: "Тесаний камінь", cobble: "Бруківка", slate: "Сланець", brick: "Цегла", plaster: "Тиньк", timber: "Брус", planks: "Дошки", darkwood: "Темне дерево", shingle: "Ґонт", thatch: "Солома",
  iron: "Залізо", copper: "Мідь", grass: "Трава", meadow: "Лука", earth: "Земля", mud: "Багно", gravel: "Гравій", sand: "Пісок", rock: "Скеля", snow: "Сніг", ice: "Лід", moss: "Мох", autumn: "Осіннє листя", salt: "Сіль",
  crystal: "Кристал", glass: "Скло", cloth: "Тканина", bone: "Кістка", ash: "Попіл",
};
export const PAINT_NAMES = MATERIAL_NAMES as Record<TerrainPaint, string>;
export const WATER_NAMES: Record<WaterStyle, string> = { river: "Річка", still: "Ставок", marsh: "Болото", lava: "Лава", fall: "Водоспад" };
export const LIGHT_NAMES: Record<LightStyle, string> = { lantern: "Ліхтар", torch: "Смолоскип", candle: "Свічка", hearth: "Вогнище", crystal: "Кристал", bare: "Лише сяйво" };
export const ZONE_NAMES: Record<ZoneUse, string> = { entrance: "Вхід", interior: "Усередині", difficult: "Важка місцевість", echo: "Відлуння", danger: "Небезпека", note: "Нотатка", portal: "Портал", descent: "Спуск", exit: "Вихід у сцену", trap: "Пастка", sound: "Звук" };
export const ZONE_NOTES: Record<ZoneUse, string> = {
  entrance: "Тут стають герої, коли входять у світ. Без входу сцену не опублікувати.",
  interior: "Коли герой усередині, дах і верхні поверхи розсуваються.",
  difficult: "Кожен фут руху коштує вдвічі більше.",
  echo: "Звуки тут відлунюють, як у печері.",
  danger: "Нагадування для вас: гравці цієї зони не бачать.",
  note: "Підпис лише для вас: гравці його не бачать.",
  portal: "Герой стає сюди, підтверджує й опиняється в цільовій зоні. Щоб вертатися, поставте портал і там: своєї цілі йому не треба.",
  descent: "Веде лише в один бік: звідти сюди не повернутися.",
  exit: "Гравець просить перейти в іншу сцену, а переводите ви.",
  trap: "Гравці її не бачать. Хто ступить, спиниться на межі, а ви вирішите, що сталося.",
  sound: "Звук наростає від краю до середини зони. Який саме, оберіть у вже поставленій зоні.",
};
export const AMBIENT_NAMES: Record<AmbientSoundKey, string> = { rain: "Дощ", fire: "Вогнище", tavern: "Таверна", cave: "Печера", sea: "Море", battle: "Битва" };
export const BLOCK_NAMES: Record<BlockNode["shape"], string> = { box: "Куб", round: "Колона", rock: "Скеля", wedge: "Пандус", cone: "Конус" };
export const ROOF_NAMES: Record<RoofNode["shape"], string> = { gable: "Двосхилий", hip: "Чотирисхилий", shed: "Односхилий", vault: "Склепіння" };
export const listRoofShapes = (material: WorldMaterial) => (Object.keys(ROOF_NAMES) as RoofNode["shape"][]).filter((shape) => fitRoofShape(shape, material) === shape).map((value) => ({ value, label: ROOF_NAMES[value] }));
export const BRIDGE_NAMES: Record<BridgeNode["style"], string> = { planks: "Дощаний", stone: "Камʼяний", rope: "Мотузяний" };
export const TURN_NAMES: Record<StairsNode["turn"], string> = { none: "Прямо", left: "Ліворуч", right: "Праворуч", spiralLeft: "Гвинтом ліворуч", spiralRight: "Гвинтом праворуч" };
export const TRIM_NAMES: Record<NonNullable<WallNode["trim"]>, string> = { none: "Без оздоби", timber: "Фахверк", stone: "Кутовий камінь" };
export const TOP_NAMES: Record<NonNullable<WallNode["top"]>, string> = { flat: "Рівний верх", crenels: "Зубці", rail: "Поруччя", broken: "Зруйнований" };
export const WEATHER_NAMES: Record<WorldWeather, string> = { clear: "Ясно", rain: "Дощ", snow: "Сніг", fog: "Туман", ash: "Попіл" };
export const SCULPT_NAMES: Record<SculptMode | "slope", string> = { raise: "Підняти", lower: "Опустити", smooth: "Згладити", flatten: "Вирівняти", terrace: "Тераси", slope: "Схил" };

export const GROWTH_NAMES: Record<GrowthChoice, string> = {
  relief: "За рельєфом", paint: "За покриттям", keep: "Не міняти, лише густоту",
  meadow: "Лука", forest: "Ліс", shore: "Берег", marsh: "Болото", autumn: "Осінь", rocky: "Камʼянистий схил",
};
export const MASK_NAMES: Record<GrowthMask, string> = { all: "Усюди", flat: "Лише на рівному", steep: "Лише на схилах", ...PAINT_NAMES };

export function nameNode(node: WorldNode): string {
  if (node.name) return node.name;
  if (node.kind === "prop") return WORLD_PROPS[node.model as keyof typeof WORLD_PROPS]?.name ?? KIND_NAMES.prop;
  if (node.kind === "light") return LIGHT_NAMES[node.style];
  if (node.kind === "zone") return ZONE_NAMES[node.use];
  if (node.kind === "water") return WATER_NAMES[node.style];
  return KIND_NAMES[node.kind];
}

/// 1 правка, 2 правки, 5 правок.
export function countWords(count: number, one: string, few: string, many: string): string {
  const [last, lastTwo] = [count % 10, count % 100];
  const word = last === 1 && lastTwo !== 11 ? one : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
  return `${count} ${word}`;
}
export const nameNodes = (nodes: readonly WorldNode[]) => (nodes.length === 1 ? `«${nameNode(nodes[0])}»` : countThings(nodes.length));
export const countThings = (count: number) => countWords(count, "обʼєкт", "обʼєкти", "обʼєктів");
export const formatExactFeet = (mm: number) => `${(Math.round((mm / 304.8) * 10) / 10).toLocaleString("uk-UA")} фт`;
