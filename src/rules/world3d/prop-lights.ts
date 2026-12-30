import { isLightOn, type LightNode, type PropNode, type WorldNode, type WorldRuntime } from "./nodes";
import { findPropScale, scaleSides } from "./prop-size";
import type { PropModel } from "./props";
import { tiltPoint } from "./tilt";
import { placeLocal, type Vec3Mm } from "./units";

/// at — основа язика полумʼя в осях предмета, high — його висота.
export type PropFlame = { at: Vec3Mm; high: number };
/// near — як далеко від своєї точки світло ще запалює предмет: у вогнищах його відсувають від каменю.
/// isCaveOnly — слабке світіння, яке просто неба лише дивувало б: гриби в лісі темні.
type PropLight = Pick<LightNode, "power" | "reach"> & { style: keyof typeof COLORS; color?: number; at: Vec3Mm; near: number; flames: readonly PropFlame[]; isCaveOnly?: boolean };

const CANDLE = 62;
const COLORS = { candle: 0xffa04e, lantern: 0xffb765, hearth: 0xff8a3c, bare: 0x7fd8e6 };
const BRIGHT = 230;

const ring = (count: number, radius: number, shift: number, y: number, highs: readonly number[]): PropFlame[] =>
  highs.slice(0, count).map((high, index) => {
    const turn = ((index + shift) / count) * Math.PI * 2;
    return { at: [Math.round(Math.sin(turn) * radius), y + high, Math.round(Math.cos(turn) * radius)], high: CANDLE };
  });

const PROP_LIGHTS: Partial<Record<PropModel, PropLight>> = {
  streetLamp: { style: "lantern", power: 80, reach: 12_000, at: [0, 2780, 0], near: 300, flames: [{ at: [0, 2720, 0], high: 110 }] },
  candlestick: { style: "candle", power: 22, reach: 6000, at: [0, 320, 0], near: 120, flames: [{ at: [1, 285, 0], high: CANDLE }] },
  oilLamp: { style: "candle", power: 20, reach: 5500, at: [0, 130, -143], near: 120, flames: [{ at: [0, 94, -143], high: CANDLE }] },
  candelabra: { style: "candle", power: 46, reach: 8000, at: [0, 1720, 0], near: 300, flames: [{ at: [1, 1662, 0], high: CANDLE }, ...ring(4, 250, 0.5, 1367, [130, 155, 110, 145])] },
  chandelier: { style: "candle", power: 80, reach: 10_000, at: [0, 380, 0], near: 400, flames: ring(8, 452, 0.5, 184, [118, 92, 134, 81, 110, 139, 98, 126]) },
  altar: { style: "candle", power: 40, reach: 7000, at: [0, 1560, 60], near: 200, flames: [{ at: [-620, 1226, 100], high: CANDLE }, { at: [-730, 1156, -60], high: CANDLE }, { at: [620, 1196, 100], high: CANDLE }, { at: [740, 1246, -60], high: CANDLE }] },
  brazier: { style: "hearth", power: 80, reach: 11_000, at: [0, 1200, 0], near: 900, flames: [{ at: [0, 760, 0], high: 460 }] },
  campfire: { style: "hearth", power: 100, reach: 12_000, at: [0, 500, 0], near: 900, flames: [{ at: [0, 60, 0], high: 550 }] },
  forge: { style: "hearth", power: 120, reach: 11_000, at: [0, 1150, -420], near: 900, flames: [{ at: [15, 900, -112], high: 260 }] },
  hearth: { style: "hearth", power: 110, reach: 11_000, at: [0, 700, -550], near: 900, flames: [{ at: [0, 180, 0], high: 620 }] },
  crystalCluster: { style: "bare", power: 40, reach: 9000, at: [0, 1900, 0], near: 1000, flames: [], isCaveOnly: true },
  mushrooms: { style: "bare", color: 0xa9dc8c, power: 26, reach: 5500, at: [0, 550, 0], near: 400, flames: [], isCaveOnly: true },
};

const findPropLight = (model: string) => PROP_LIGHTS[model as PropModel] ?? null;
/// Світильники, які майстер ставить разом зі світлом: без тих, що світять лише в печері.
export const LAMP_PROPS: readonly PropModel[] = (Object.keys(PROP_LIGHTS) as PropModel[]).filter((model) => !PROP_LIGHTS[model]!.isCaveOnly);
export const listPropFlames = (model: string): readonly PropFlame[] => findPropLight(model)?.flames ?? [];
const findLightSpot = (prop: PropNode, spot: Vec3Mm) => placeLocal(prop.at, prop.yaw, tiltPoint(prop.tilt, scaleSides(spot, findPropScale(prop)))).map(Math.round) as unknown as Vec3Mm;

/// Свічник без вузла світла — лише віск: світло ставлять разом із предметом.
export function buildPropLight(prop: PropNode, id: string, isUnderground = false): LightNode | null {
  const light = findPropLight(prop.model);
  if (!light || (light.isCaveOnly && !isUnderground)) return null;
  const { style, power, reach, at } = light;
  return { id, kind: "light", at: findLightSpot(prop, at), yaw: 0, style, color: prop.tint && style === "bare" ? brighten(prop.tint) : (light.color ?? COLORS[style]), power, reach, ...(prop.group && { group: prop.group }), ...(prop.level && { level: prop.level }) };
}

/// Темний кристал світить своїм тоном, але не темніше за решту.
function brighten(tint: number): number {
  const tones = [tint >> 16, (tint >> 8) & 255, tint & 255];
  return tones.reduce((color, tone) => color * 256 + Math.round((tone * BRIGHT) / Math.max(...tones)), 0);
}

/// Світло належить предмету, доки стоїть біля його полумʼя: окремого звʼязку немає, тож копії й заготовки працюють самі.
export function findOwnLights(prop: PropNode, nodes: readonly WorldNode[]): LightNode[] {
  const light = findPropLight(prop.model);
  if (!light) return [];
  const spot = findLightSpot(prop, light.at);
  return nodes.filter((node): node is LightNode => node.kind === "light" && Math.hypot(...node.at.map((value, axis) => value - spot[axis])) <= light.near * prop.scale);
}

/// Предмети, на яких зараз горить вогонь, і світла, чиє полумʼя малює предмет, а не власний ліхтар.
export function findBurning(nodes: readonly WorldNode[], runtime: WorldRuntime): { props: Set<string>; carried: Set<string> } {
  const burning = { props: new Set<string>(), carried: new Set<string>() };
  for (const prop of nodes) {
    if (prop.kind !== "prop") continue;
    const own = findOwnLights(prop, nodes);
    if (own.some((light) => isLightOn(light, runtime))) burning.props.add(prop.id);
    for (const { id, style } of own) if (style === findPropLight(prop.model)?.style) burning.carried.add(id);
  }
  return burning;
}
