import { LIGHT_PRESETS } from "@/rules/game-lighting";
import type { FlatPoint } from "../edit/outline";
import type { LightNode, PropNode, WallNode } from "../nodes";
import { buildPropLight } from "../prop-lights";
import { rotateFlat, toMm } from "../units";
import type { RoomGrid } from "./find-rooms";
import type { MakeRowId } from "./flat-source";
import { placePoint, type MapSize } from "./map-size";
import type { FlatScene } from "./scene";
import type { ObjectFire } from "./object-fires";
import { listDoorways, TORCH_COLOR, TORCH_Y, type WallSpot } from "./wall-spots";
import { measure } from "./wall-paths";

/// Понад тридцять ламп світ не малює рівно: решту майстер бачить у переліку.
export const LAMP_LIMIT = 30;
const LAMP_Y = 1700;
/// Дно ліхтаря — на підлозі.
const LANTERN_Y = 170;
const WARM = 0xffb765;
const LAMP_POWER = 60;
const REACH = { min: 500, max: 60_000 } as const;
/// Світло над високою річчю не ховається в ній.
const OVER_TOP_MM = 200;
const TALLEST_TABLE_MM = 1500;
const FIRE_REACH_MM = 9000;
const FULL_CIRCLE = 360;
const TO_WALL_MM = 1500;
const APART_MM = 600;
const STAND_HALF_MM = 300;
const KINDS: Record<string, "candle" | "torch" | "lantern"> = { candle: "candle", torch: "torch", "hooded-lantern": "lantern", "bullseye-lantern": "lantern" };

type FlatLight = FlatScene["lights"][number];
/// findTopAt — висота речі, що стоїть у цій точці; fires — предмети мапи з вогнем.
type Surroundings = { walls: readonly WallNode[]; spots: readonly WallSpot[]; rooms: RoomGrid; fires: readonly ObjectFire[]; findTopAt: (point: FlatPoint) => number };
type Lamp = { light: LightNode; stand?: PropNode };
/// stands — предмети, на яких стоять свічки; lit — де на мапі горить світло.
export type LampPlan = { lamps: LightNode[]; stands: PropNode[]; lit: FlatPoint[]; extra: number; suns: number; cones: number };

export function buildLamps(lights: readonly FlatLight[], size: MapSize, around: Surroundings, makeId: MakeRowId): LampPlan {
  const placed = lights.filter(({ sun }) => !sun);
  const kept = [...placed].sort((a, b) => Number(b.isOn) - Number(a.isOn)).slice(0, LAMP_LIMIT);
  const owned = matchFires(kept.map(({ at }) => placePoint(at, size)), around.fires);
  const built = kept.reduce<Lamp[]>((done, light, index) => [...done, buildLamp(light, placePoint(light.at, size), owned[index], around, done.map(({ light: { at } }) => [at[0], at[2]]), makeId)], []);
  const burning = around.fires.filter((fire) => fire.isLit && !owned.includes(fire));
  const kindled = burning.slice(0, LAMP_LIMIT - kept.length);
  return {
    lamps: [...built.map(({ light }) => light), ...kindled.map((fire) => lightFire(fire, makeId))], stands: built.flatMap(({ stand }) => stand ?? []),
    lit: [...kept.flatMap(({ at, isOn }) => (isOn ? [placePoint(at, size)] : [])), ...kindled.flatMap(({ at, isSecret }): FlatPoint[] => (isSecret ? [] : [[at[0], at[2]]]))],
    extra: placed.length - kept.length + burning.length - kindled.length, suns: lights.length - placed.length, cones: kept.filter(({ look }) => look.coneDegrees < FULL_CIRCLE).length,
  };
}

/// Майстер ставив світло на намальоване вогнище: це один вогонь, а не два. Сховане вогнище світла не забирає, бо гравці бачили його без нього.
function matchFires(lights: readonly FlatPoint[], fires: readonly ObjectFire[]): (ObjectFire | undefined)[] {
  return lights.reduce<(ObjectFire | undefined)[]>((owned, light) => {
    const near = fires.filter((fire) => !fire.isSecret && !owned.includes(fire)).map((fire) => ({ fire, far: measure([fire.at[0], fire.at[2]], light) })).filter(({ fire, far }) => far <= fire.reach);
    return [...owned, near.sort((a, b) => a.far - b.far)[0]?.fire];
  }, []);
}

/// Вогонь на картинці без моделі — саме сяйво над нею.
function lightFire({ id: row, at, prop, isSecret }: ObjectFire, makeId: MakeRowId): LightNode {
  const id = makeId("light", `o${row}`);
  const glow: LightNode = { id, kind: "light", at, yaw: 0, style: "bare", color: WARM, power: LAMP_POWER, reach: FIRE_REACH_MM };
  return { ...((prop && buildPropLight(prop, id)) ?? glow), ...(isSecret && { isSecret }) };
}

/// Світло на намальованому вогнищі стає його полумʼям. Смолоскип іде на найближчу стіну, свічка — на канделябр чи на стіл, ліхтар — на підлогу. Невідоме світло й те, якому немає місця, лишаються самим сяйвом.
function buildLamp(flat: FlatLight, spot: FlatPoint, fire: ObjectFire | undefined, around: Surroundings, taken: readonly FlatPoint[], makeId: MakeRowId): Lamp {
  const top = around.findTopAt(spot);
  const light: LightNode = {
    id: makeId("light", `l${flat.id}`), kind: "light", at: [spot[0], Math.max(LAMP_Y, top + OVER_TOP_MM), spot[1]], yaw: 0, style: "bare", color: flat.look.color ? parseInt(flat.look.color.slice(1), 16) : WARM, power: LAMP_POWER,
    reach: Math.max(REACH.min, Math.min(REACH.max, toMm(flat.brightFeet + flat.dimFeet))), ...(!flat.isOn && { isOff: true }),
  };
  if (fire) {
    const { at, style, color, power } = lightFire(fire, makeId);
    return { light: { ...light, at, style, power, color: flat.look.color ? light.color : color } };
  }
  const kind = findKind(flat);
  if (kind === "torch") {
    const place = findWallSpot(spot, around, taken);
    return { light: place ? { ...light, style: "torch", color: TORCH_COLOR, at: [place.at[0], TORCH_Y, place.at[1]], yaw: place.yaw } : light };
  }
  if (!kind || top > TALLEST_TABLE_MM || !isFloorFree(spot, around.walls, taken)) return { light };
  if (kind === "lantern") return { light: { ...light, style: "lantern", at: [spot[0], top + LANTERN_Y, spot[1]] } };
  const stand: PropNode = { id: makeId("prop", `l${flat.id}`), kind: "prop", model: top ? "candlestick" : "candelabra", at: [spot[0], top, spot[1]], yaw: 0, scale: 1 };
  return { light: { ...light, style: "candle", at: buildPropLight(stand, light.id)?.at ?? light.at }, stand };
}

/// 2D-світло не памʼятає свого виду, тож упізнаємо заготовку за її відстанями. Закляття «Світло» має ті самі, що й смолоскип.
function findKind({ look, brightFeet, dimFeet }: FlatLight) {
  if (look.color) return null;
  const preset = LIGHT_PRESETS.find((one) => one.brightFeet === brightFeet && one.dimFeet === dimFeet && (one.coneDegrees ?? FULL_CIRCLE) === look.coneDegrees);
  return KINDS[preset?.key ?? ""] ?? null;
}

const isApart = (at: FlatPoint, taken: readonly FlatPoint[]) => taken.every((other) => measure(at, other) >= APART_MM);

function findWallSpot(from: FlatPoint, { spots, rooms }: Surroundings, taken: readonly FlatPoint[]): WallSpot | undefined {
  const isSeen = (at: FlatPoint) => { const free = rooms.measureFree(from, at); return !free || free >= measure(from, at); };
  const near = spots.map((spot) => ({ spot, far: measure(from, spot.at) })).filter(({ far }) => far <= TO_WALL_MM).sort((a, b) => a.far - b.far);
  return near.find(({ spot: { at } }) => isApart(at, taken) && isSeen(at))?.spot;
}

const isFloorFree = (at: FlatPoint, walls: readonly WallNode[], taken: readonly FlatPoint[]) =>
  isApart(at, taken) && walls.every((wall) => measureToWall(at, wall) >= STAND_HALF_MM) && listDoorways(walls).every((door) => measure(at, door.at) >= door.width / 2 + STAND_HALF_MM);

function measureToWall(at: FlatPoint, { at: middle, yaw, size }: WallNode): number {
  const { x, z } = rotateFlat(at[0] - middle[0], at[1] - middle[2], -yaw);
  return Math.hypot(Math.max(0, Math.abs(x) - size[0] / 2), Math.max(0, Math.abs(z) - size[2] / 2));
}
