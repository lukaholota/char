import { findObjectWidthShare } from "@/rules/game-objects";
import { isOnMap } from "@/rules/game-map";
import type { FlatPoint } from "../edit/outline";
import type { BlockNode, PropNode, WallNode } from "../nodes";
import { WORLD_PROPS, type PropModel } from "../props";
import { STEP_UP_MM } from "../space";
import { isInside, isOverlapping, placeOnPlan, type Footprint } from "./footprint";
import { placePoint, type MapSize } from "./map-size";
import { findTurnFromWall } from "./object-front";
import type { MakeRowId } from "./flat-source";
import { findFlame, type ObjectFire } from "./object-fires";
import { isOpenwork } from "./object-heights";
import { chooseLook, type ObjectLook } from "./object-looks";
import { findObjectTint } from "./object-tint";
import { splitWords } from "./object-words";
import { splitCornerDesk, type ObjectPiece } from "./object-pieces";
import type { FlatObject, FlatResult } from "./scene";

const FLAT_MM = 20;
const LEAST_SIDE_MM = 20;
/// Дві картинки на одній висоті мерехтять одна крізь одну.
const LAYER_MM = 8;
const WALL_LAMP_Y = 1700;
const TALLEST_SUPPORT_MM = 2200;
const FIRE_ABOVE_MM = 150;
const LEAST_FIRE_REACH_MM = 900;
const BEFORE_DOOR_MM = 300;
const DOOR_TOP_MM = 2000;
const WHOLE_PICTURE = [0, 0, 1000, 1000] as const;
/// На що згори можна покласти річ: висота сидіння, матраца чи настилу воза, а не бильця.
const SEATS: Partial<Record<PropModel, number>> = { bed: 550, chair: 460, armchair: 460, openBarrel: 860, emptyCart: 745, rowboat: 330 };
const NO_TOP: ReadonlySet<PropModel> = new Set(["oak", "pine", "deadTree", "bush", "campfire", "brazier", "candlestick", "cage", "stocks", "weaponRack", "lectern", "stalagmite", "crystalCluster", "mushrooms", "boulder", "ruin-pile", "openSack", "grainSack", "coalSack"]);

const NAMES: Record<string, string> = {
  storage: "Припаси", tables: "Стіл", seating: "Сидіння", beds: "Постіль", cupboards: "Шафа", light: "Світильник", altars: "Вівтар", treasure: "Скарб", gear: "Спорядження", combat: "Зброя",
  torture: "Катівня", burial: "Поховання", bones: "Рештки", webs: "Павутина", workshop: "Майстерня", statues: "Статуя", rugs: "Килим", carts: "Віз чи човен", trees: "Дерево", rocks: "Камінь", underdark: "Гриби й кристали",
};
/// У розділі світла бібліотека тримає й те, що не світильник.
const NAMES_BY_WORD: Record<string, string> = { debris: "Уламки", firewood: "Дрова", campfire: "Вогнище", firepit: "Вогнище", pyre: "Багаття" };

/// y — низ, top — верх, на який лягають менші речі; null — згори на річ не поставити.
type Thing = Footprint & { object: ObjectPiece; look: ObjectLook; y: number; top: number | null; height: number };
export type ObjectPlan = {
  nodes: (PropNode | BlockNode)[]; spots: FlatPoint[]; fires: ObjectFire[]; tally: FlatResult["things"];
  /// Чому річ лишилась на мапі.
  left: { floorPlans: number; otherFloors: number; offMap: number };
  /// findTopAt — верх видимої речі в точці, isTakenAt — чи стоїть там будь-яка, навіть схована.
  inDoors: string[]; findTopAt: (point: FlatPoint) => number; isTakenAt: (point: FlatPoint) => boolean;
};

const isFloorPlan = ({ imageKey }: FlatObject) => imageKey.startsWith("games/");

/// objects — у порядку малювання: пізніша річ лежить поверх ранішої. highest — під стелею вища картинка не вміститься.
export function buildObjects(objects: readonly FlatObject[], { size, columns, highest, walls }: { size: MapSize; columns: number | null; highest: number; walls: readonly WallNode[] }, makeId: MakeRowId): ObjectPlan {
  const plans = objects.filter(isFloorPlan);
  const elsewhere = objects.filter((object) => !isFloorPlan(object) && object.floor !== null);
  const here = objects.filter((object) => !isFloorPlan(object) && object.floor === null);
  const onMap = here.filter(({ at }) => isOnMap(at));
  const isModel = (object: FlatObject) => putThing(object, size, columns, highest, []).look.model !== null;
  const takeApart = (object: FlatObject): ObjectPiece[] => {
    const desks = splitCornerDesk(object);
    return desks?.every(isModel) ? desks : [object];
  };
  const things = onMap.flatMap(takeApart).reduce<Thing[]>((placed, object) => [...placed, putThing(object, size, columns, highest, placed)], []);
  const built = things.map((thing) => ({ thing, nodes: buildNodes(thing, walls, makeId) }));
  const counted = things.filter(({ object }) => !object.isExtra);
  const pictures = counted.filter(({ look }) => !look.model);
  const flats = pictures.filter(({ look }) => !look.height).length;
  return {
    nodes: built.flatMap(({ nodes }) => nodes), spots: things.map(({ at }) => at), fires: built.flatMap(({ thing, nodes }) => findFire(thing, nodes[0])),
    tally: { models: counted.length - pictures.length, volumes: pictures.length - flats, flats },
    left: { floorPlans: plans.length, otherFloors: elsewhere.length, offMap: here.length - onMap.length },
    inDoors: listInDoors(things, walls),
    findTopAt: (point) => findTopAt(things.filter(({ object }) => !object.isHidden), point),
    isTakenAt: (point) => findTopAt(things, point) > STEP_UP_MM,
  };
}

const findTopAt = (things: readonly Thing[], point: FlatPoint) => things.reduce((top, thing) => (isInside(findBody(thing), point) ? Math.max(top, thing.y + thing.height) : top), 0);

/// Видима річ на схованому столі висіла б у гравця в повітрі й видала б схованку.
function putThing(object: FlatObject, size: MapSize, columns: number | null, highest: number, placed: readonly Thing[]): Thing {
  const footprint = findFootprint(object, size, columns);
  const look = chooseLook(object, footprint, size.width * findObjectWidthShare(1, columns), highest);
  const height = Math.max(look.height, FLAT_MM);
  if (isWallLamp(object)) return { ...footprint, object, look, height, y: WALL_LAMP_Y, top: null };
  const isFlat = !look.model && !look.height;
  const under = placed.filter((other) => (object.isHidden || !other.object.isHidden) && (!isFlat || other.height > FLAT_MM) && other.top !== null && other.top <= TALLEST_SUPPORT_MM && other.w * other.d > footprint.w * footprint.d && isInside(other, footprint.at));
  const base = Math.max(0, ...under.map(({ top }) => top ?? 0));
  if (look.model) return { ...footprint, object, look, height, y: base, top: findModelTop(look.model, look.height, base) };
  const top = findFreeTop(base + height, placed.filter((other) => !other.look.model && isOverlapping(other, footprint)).map((other) => other.y + other.height));
  return isFlat ? { ...footprint, object, look, height, y: top - height, top } : { ...footprint, object, look, height: top - base, y: base, top };
}

function findBody({ look, at, yaw, w, d }: Thing): Footprint {
  const share = look.model ? look.bodyShare : 1;
  return { at, yaw, w: w * share, d: d * share };
}

const isWallLamp = ({ art }: FlatObject) => art?.category === "light" && splitWords(art.slug).has("wall");

function findModelTop(model: PropModel, height: number, base: number): number | null {
  if (NO_TOP.has(model)) return null;
  return base + Math.round(((SEATS[model] ?? WORLD_PROPS[model].size[1]) / WORLD_PROPS[model].size[1]) * height);
}

/// Верх, що не збігається з жодним сусіднім.
const findFreeTop = (top: number, taken: readonly number[]) => [...taken].sort((a, b) => a - b).reduce((free, other) => (Math.abs(free - other) < LAYER_MM ? other + LAYER_MM : free), top);

/// Місце й розмір видимої частини картинки: прозорі поля предмета не займають.
function findFootprint({ at, widthCells, aspect, heightScale, rotation, art }: FlatObject, size: MapSize, columns: number | null): Footprint {
  const [left, top, width, height] = art?.frame ?? WHOLE_PICTURE;
  const w = size.width * findObjectWidthShare(widthCells, columns);
  const d = (w / aspect) * heightScale;
  const yaw = normalizeTurn(-rotation);
  const middle = placeOnPlan({ at: placePoint(at, size), yaw }, ((left + width / 2) / 1000 - 0.5) * w, ((top + height / 2) / 1000 - 0.5) * d);
  return { at: middle, yaw, w: toSide((w * width) / 1000), d: toSide((d * height) / 1000) };
}

const toSide = (mm: number) => Math.max(LEAST_SIDE_MM, Math.round(mm));
const normalizeTurn = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360;
const nameThing = ({ object: { name, art } }: Thing) => name?.trim() || (art ? nameArt(art) : "Картинка");
const nameArt = ({ slug, category }: NonNullable<FlatObject["art"]>) => Object.entries(NAMES_BY_WORD).find(([word]) => splitWords(slug).has(word))?.[1] ?? NAMES[category];
const buildMark = ({ object: { isHidden } }: Thing) => (isHidden ? { isSecret: true as const } : {});

const buildNodes = (thing: Thing, walls: readonly WallNode[], makeId: MakeRowId): (PropNode | BlockNode)[] => (thing.look.model ? buildModels(thing, thing.look, walls, makeId) : [buildPicture(thing, makeId)]);

function buildPicture(thing: Thing, makeId: MakeRowId): BlockNode {
  const { object: { id, imageKey, art }, look, at, y, w, d, yaw, height } = thing;
  return {
    id: makeId("block", `o${id}`), kind: "block", at: [at[0], y, at[1]], yaw, size: [w, height, d], material: look.height ? "planks" : "cloth", shape: "box", picture: imageKey,
    ...(art && { pictureFrame: [...art.frame] }), ...(art && look.height > 0 && isOpenwork(art.category, art.slug) && { isSeeThrough: true as const }), name: nameThing(thing), ...buildMark(thing),
  };
}

/// На картинках бібліотеки перед предмета внизу, а модель при нульовому повороті дивиться вгору.
function buildModels(thing: Thing, { model, scale, stretch, count, isTurned }: Extract<ObjectLook, { count: number }>, walls: readonly WallNode[], makeId: MakeRowId): PropNode[] {
  const { object, at, y, w, d } = thing;
  const yaw = normalizeTurn(thing.yaw + (isTurned ? 270 : 180) + (object.art ? findTurnFromWall(object.art.slug, thing, walls) : 0));
  const step = (isTurned ? d : w) / count;
  const tint = object.art ? findObjectTint(model, object.art.color, object.appearance) : undefined;
  return Array.from({ length: count }, (_, index) => {
    const [x, z] = placeOnPlan({ at, yaw }, (index - (count - 1) / 2) * step, 0);
    return { id: makeId("prop", `o${object.id}`), kind: "prop", model, at: [x, y, z], yaw, scale, ...(stretch && { stretch }), ...(tint !== undefined && { tint }), ...(object.name?.trim() && { name: object.name.trim() }), ...buildMark(thing) };
  });
}

function findFire({ object: { id, art, isHidden }, at, y, w, d, height }: Thing, node: PropNode | BlockNode): ObjectFire[] {
  const flame = art && findFlame(art.category, art.slug);
  return flame ? [{ id, at: [at[0], y + height + FIRE_ABOVE_MM, at[1]], prop: node.kind === "prop" ? node : null, reach: Math.max(LEAST_FIRE_REACH_MM, w / 2, d / 2), isLit: flame.isLit, isSecret: isHidden }] : [];
}

/// Речі, які перегородили двері чи арку: крізь вікно однаково не ходять.
function listInDoors(things: readonly Thing[], walls: readonly WallNode[]): string[] {
  const doors = walls.flatMap(({ at, yaw, size, openings }) => openings.filter(({ kind }) => kind !== "window")
    .map(({ at: along, width }): Footprint => ({ at: placeOnPlan({ at: [at[0], at[2]], yaw }, along, 0), yaw, w: width, d: size[2] + BEFORE_DOOR_MM * 2 })));
  return things.filter((thing) => isBlocking(thing) && doors.some((door) => isOverlapping(findBody(thing), door))).map((thing) => (thing.look.model ? thing.object.name?.trim() || WORLD_PROPS[thing.look.model].name : nameThing(thing)));
}

const isBlocking = ({ look, y, height }: Thing) => y < DOOR_TOP_MM && (look.model ? WORLD_PROPS[look.model].body === "solid" : y + height > STEP_UP_MM);
