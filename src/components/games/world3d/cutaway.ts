import type { Vector3 } from "three";
import { buildOpeningKey, EMPTY_RUNTIME, isOpeningPassable, type BlockNode, type BridgeNode, type PropNode, type RoofNode, type SlabNode, type WallNode, type WorldNode, type WorldRuntime, type ZoneNode } from "@/rules/world3d/nodes";
import { findPropSpec, type PropModel } from "@/rules/world3d/props";
import { buildNodeSolids, findBridgeHeight } from "@/rules/world3d/solids";
import { isInsideVolume, type WorldSpace } from "@/rules/world3d/space";
import { isSpiral } from "@/rules/world3d/spiral";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { findVaultHeight } from "@/rules/world3d/vault-shape";
import { STONE_RAIL_MM } from "./build-bridges";
import { TREE_CROWNS, type TreeCrown } from "./draw-trees";
import { NO_CUT, type PartStates } from "./part-states";

const HEADROOM_MM = 2100;
/// Перекриття, що вже сховане, повертається трохи вище: на сходах воно не блимає.
const HEADROOM_SLACK_MM = 250;
const FAR_WALL_MM = 2900;
const NEAR_WALL_MM = 1000;
/// Стіна чи шафа просто перед героєм опускається нижче: до пояса вона закривала б половину фігурки.
const COVERING_WALL_MM = 350;
/// Від стовпа до схованого поверху лишається пляма на підлозі: пройти крізь нього не можна, а пеньок посеред зали читався б як вада.
const POST_BASE_MM = 60;
/// Тонша за це опора — стовп, товща — вежа чи мур.
const POST_MM = 900;
/// Від першої особи напівпрозорий дах видно зсередини, тож він закривається за один кадр.
const AT_ONCE_SECONDS = 10;
/// Стеля наступного поверху впирається в стіну рівно тут, тож плита над головою зникає повністю.
const CHEST_MM = 1100;
const BODY_MM = [300, CHEST_MM, 1700];
/// Навколо героя теж має бути видно: дах сусідів, що закриває кімнату, відступає разом із тим, що закриває самого героя.
const AROUND_MM = 2600;
const MIN_AROUND = 2;
const FADED = 0.24;
/// Зачинені двері у зблідлій стіні лишаються помітними: порожній отвір обіцяв би прохід, якого немає.
const SHUT = 0.6;
const LOW_PROP_MM = 900;
const COVERING_BOULDER_MM = 1800;
const INSIDE_VIEW_METERS = 34;
const DOORWAY_MM = 700;
const OUTSKIRTS_MM = 9000;
const BELOW_MM = 1000;
const MAX_LAYERS = 14;
const WAIT = { hide: 0.09, show: 0.24 };
const RATE = { hide: 9, show: 4.5 };
/// Листя й перила, що зачіпають лише край фігурки, теж заважають.
const FIGURE_EDGE_MM = 500;
/// Вивіска на кронштейні тримається стіни краєм, а її вісь — за півметра від неї.
const HANGING_MM = 600;
const LEANING_GAP_MM = 100;
const CAVE_STONES: ReadonlySet<string> = new Set<PropModel>(["crystalCluster", "stalagmite", "ruin-stalagmites", "rockStrata", "rockLedge", "rockHeap"]);
const HANGING_MODELS: ReadonlySet<string> = new Set<PropModel>(["hangingSign", "tankardSign", "toolRack", "fishingNet", "dryHerbs", "pans", "wallShelf", "wallShield", "wallTrophy", "lanternHook", "chandelier"]);
/// Дах лягає на стовп через балку.
const ROOF_REST_MM = 500;
const RAIL_REST_MM = 100;
/// Ланцюг люстри чи ліхтаря: що нижче від стелі, те стоїть на своєму.
const CHAIN_MM = 1500;
/// Пласти печерної стіни позаду порожні: це лице схилу, а не брила.
const ROCK_FACES: ReadonlySet<string> = new Set<PropModel>(["rockStrata", "rockLedge", "rockHeap"]);
/// Відповідь про зріз скелі коштує десятків запитів висоти, тож живе, доки герой чи камера справді не зрушили.
const [HERO_STEP_MM, EYE_STEP_METERS] = [250, 0.5];
/// Напуск склепіння назовні й товща скелі над ним — лише в моделі (draw-vault).
const [VAULT_REACH_MM, VAULT_TOP_MM] = [1400, 2300];
const FLOOR_SHARES = [-0.4, -0.2, 0, 0.2, 0.4];

type Wish = { visible: number; cutMm: number | null };
/// wish діє зараз, next чекає, доки протримається досить довго; visible і cut наздоганяють wish.
type Part = { index: number; key: string; isShut: boolean };
type Piece = { node: WorldNode; parts: Part[]; building: string | null; holder: Piece | null; walls: Piece[]; bottom: number; top: number; wish: Wish; next: Wish; waited: number; visible: number; cut: number };
type View = { hall: ZoneNode | null; inside: ZoneNode | null; isUnderVault: boolean; blockers: ReadonlySet<string>; blocked: ReadonlySet<string> };
const OPEN: Wish = { visible: 1, cutMm: null };
const HIDDEN: Wish = { visible: 0, cutMm: null };
const NOTHING: ReadonlySet<string> = new Set();

export type CutawayFocus = { at: Vec3Mm; camera: Vector3; distance: number };

/// Дах, верхні поверхи, ближні стіни й усе, що стало між поглядом і героєм, відступають. Це лише показ: перешкоди й видимість гри рахує простір.
export class Cutaway {
  /// Від першої особи будівля ціла: ховати дах над власною головою нема від кого.
  isWhole = false;
  isMoving = false;
  /// Кого не бачать очі героя, того не видно й тоді, коли дах над ним відступив.
  veil: ((at: Vec3Mm) => boolean) | null = null;
  /// Скеля, зрізана лише в кадрі, погляду не спиняє: дає точку, де промінь від камери з неї виходить.
  skipRock: (from: Vec3Mm, to: Vec3Mm) => Vec3Mm = (from) => from;
  /// Скелю за пластом зрізано в кадрі: без неї він порожня шкаралупа.
  isFaceless: (node: PropNode) => boolean = () => false;
  private pieces: Piece[] = [];
  private rockFaces: PropNode[] = [];
  private faceless = { view: "", ids: NOTHING };
  private buildings: ZoneNode[] = [];
  private byId = new Map<string, Piece>();
  private byPart = new Map<string, { piece: Piece; isShut: boolean }>();
  private ceiling: { zone: ZoneNode; y: number }[] = [];
  private highlights = new Map<string, number>();
  private insideId: string | null = null;
  private last: { focus: CutawayFocus; space: WorldSpace } | null = null;

  constructor(private readonly states: PartStates) {}

  show(nodes: readonly WorldNode[], findPart: (key: string) => number, runtime: WorldRuntime = EMPTY_RUNTIME) {
    const before = this.byId;
    this.buildings = nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "interior");
    this.pieces = nodes.flatMap((node): Piece[] => {
      if (node.kind === "terrain" || node.kind === "zone" || node.kind === "water" || node.kind === "cut") return [];
      const known = before.get(node.id);
      const { bottom, top } = known?.node === node ? known : findSpan(node);
      const state = known ? { wish: known.wish, next: known.next, waited: known.waited, visible: known.visible, cut: Math.min(top, known.cut) } : { wish: OPEN, next: OPEN, waited: 0, visible: 1, cut: top };
      return [{ node, parts: listParts(node, findPart, runtime), building: this.findBuilding(node, bottom, top), holder: null, walls: [], bottom, top, ...state }];
    });
    this.byId = new Map(this.pieces.map((piece) => [piece.node.id, piece]));
    this.byPart = new Map(this.pieces.flatMap((piece) => piece.parts.map(({ key, isShut }) => [key, { piece, isShut }] as const)));
    this.rockFaces = this.pieces.flatMap(({ node, building }) => (building && isRockFace(node) ? [node] : []));
    this.faceless = { view: "", ids: NOTHING };
    for (const piece of this.pieces) if (isHanging(piece.node)) piece.holder = findHoldingUpright(piece, this.pieces) ?? findHoldingCeiling(piece, this.pieces);
    for (const piece of this.pieces) if (!piece.building && isPost(piece.node)) piece.holder = findRoofOver(piece, this.pieces);
    for (const piece of this.pieces) if (isRail(piece.node)) piece.holder = findFloorUnder(piece, this.pieces);
    for (const piece of this.pieces) if (isLeaning(piece.node)) piece.walls = findSupportingWalls(piece, this.pieces);
    this.pieces.forEach((piece) => this.write(piece));
  }

  highlight(key: string | null, strength = 1) {
    this.highlights.clear();
    if (key) this.highlights.set(key, strength);
    this.pieces.forEach((piece) => this.write(piece));
  }

  update(focus: CutawayFocus, space: WorldSpace, seconds: number) {
    this.last = { focus: { ...focus, camera: focus.camera.clone() }, space };
    const view = this.isWhole ? { hall: null, inside: null, isUnderVault: false, blockers: NOTHING, blocked: NOTHING } : this.findView(focus, space);
    this.ceiling = this.buildings.flatMap((zone) => (zone === view.inside ? [{ zone, y: focus.at[1] + HEADROOM_MM }] : view.blocked.has(zone.id) ? [{ zone, y: focus.at[1] + CHEST_MM }] : []));
    if (!this.isWhole) this.findFaceless(focus);
    this.isMoving = false;
    for (const piece of this.pieces) if (this.settle(piece, this.findWish(piece, focus, view), this.isWhole ? AT_ONCE_SECONDS : seconds)) this.isMoving = true;
  }

  /// Верхня межа, до якої частина (вузол чи полотно в стіні) зараз видима: зрізане не ловить дотик.
  findTopLimit = (key: string): number => {
    const part = this.byPart.get(key);
    if (!part) return Infinity;
    const { piece, isShut } = part;
    return (isShut ? keepShut(piece.visible) : piece.visible) < 0.5 ? -Infinity : piece.cut < piece.top ? piece.cut : Infinity;
  };

  /// Фігура ховається разом із поверхом, над яким вона є, і під перекриттям, крізь яке на неї дивляться. Літун над відкритою залою лишається.
  isPointHidden(at: Vec3Mm): boolean {
    if (this.veil?.(at)) return true;
    if (!this.last || this.isWhole) return false;
    const { focus, space } = this.last;
    const storey = this.ceiling.find(({ zone, y }) => at[1] > y && isInsideVolume(zone, at));
    if (storey && space.findRayHit([at[0], at[1] + 200, at[2]], [at[0], Math.min(storey.y, at[1] - 500), at[2]])) return true;
    const support = at[1] > focus.at[1] + BELOW_MM ? space.findRayHit([at[0], at[1] + 200, at[2]], [at[0], at[1] - 500, at[2]]) : null;
    if (support && (this.byId.get(support.supportId)?.visible ?? 1) < FADED / 2) return true;
    return at[1] < focus.at[1] - BELOW_MM && BODY_MM.every((height) => this.isUnderFloor([at[0], at[1] + height, at[2]], focus, space));
  }

  private isUnderFloor(from: Vec3Mm, { camera }: CutawayFocus, space: WorldSpace): boolean {
    const hit = space.findRayHit(from, this.skipRock(toMm(camera), from), this.findTopLimit);
    return hit !== null && ["slab", "roof", "hatch", "bridge", undefined].includes(this.byId.get(hit.supportId)?.node.kind);
  }

  private findFaceless({ at, camera }: CutawayFocus) {
    const view = [...at.map((side) => Math.round(side / HERO_STEP_MM)), ...camera.toArray().map((side) => Math.round(side / EYE_STEP_METERS))].join();
    if (view !== this.faceless.view) this.faceless = { view, ids: new Set(this.rockFaces.filter(this.isFaceless).map(({ id }) => id)) };
  }

  private findBuilding(node: WorldNode, bottom: number, top: number): string | null {
    const middle: Vec3Mm = [node.at[0], node.kind === "roof" ? bottom : (bottom + top) / 2, node.at[2]];
    /// Вежичка чи контрфорс стоять впритул надворі: важить їхній край, а не вісь. Скеля біля стіни лишається собою.
    const reach = 450 + (node.kind === "block" && node.shape !== "rock" ? Math.min(node.size[0], node.size[2]) / 2 : 0);
    return this.buildings.find((zone) => isInsideVolume(widen(zone, reach), middle))?.id ?? null;
  }

  private findView(focus: CutawayFocus, space: WorldSpace): View {
    const hall = this.findInside(focus.at);
    const inside = focus.distance < INSIDE_VIEW_METERS ? hall : null;
    this.insideId = hall?.id ?? null;
    const blockers = new Set<string>();
    const blocked = new Set<string>();
    const [x, y, z] = focus.at;
    for (const height of BODY_MM) for (const id of this.listLayers([x, y + height, z], focus, space)) {
      blockers.add(id);
      const building = this.byId.get(id)?.building;
      if (building && building !== inside?.id) blocked.add(building);
    }
    for (const building of this.listCoveringBuildings(focus, space, inside)) blocked.add(building);
    return { hall, inside, isUnderVault: this.pieces.some(({ node }) => isUnderVault(node, focus.camera)), blockers, blocked };
  }

  /// Хто став у дверях і хитається туди-сюди, лишається «всередині», доки справді не відійде.
  private findInside(at: Vec3Mm): ZoneNode | null {
    const stays = this.buildings.find((zone) => zone.id === this.insideId && isInsideVolume(widen(zone, DOORWAY_MM), at));
    return this.buildings.find((zone) => isInsideVolume(zone, at)) ?? stays ?? null;
  }

  private listCoveringBuildings(focus: CutawayFocus, space: WorldSpace, inside: ZoneNode | null): string[] {
    const counts = new Map<string, number>();
    const [x, y, z] = focus.at;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const from: Vec3Mm = [x + dx * AROUND_MM, y + CHEST_MM, z + dz * AROUND_MM];
      if (inside && !isInsideVolume(inside, from)) continue;
      const covering = new Set([...this.listLayers(from, focus, space)].map((id) => this.byId.get(id)?.building).filter((id): id is string => !!id && id !== inside?.id));
      covering.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
    }
    return [...counts].filter(([, count]) => count >= MIN_AROUND).map(([id]) => id);
  }

  /// Усе, крізь що проходить погляд від точки до камери; земля зупиняє його остаточно.
  private listLayers(from: Vec3Mm, { camera }: CutawayFocus, space: WorldSpace): Set<string> {
    const to = toMm(camera);
    const found = new Set<string>();
    while (found.size < MAX_LAYERS) {
      const hit = space.findRayHit(from, to, (id) => (found.has(id) ? -Infinity : Infinity));
      if (!hit || !this.byId.has(hit.supportId)) break;
      found.add(hit.supportId);
    }
    for (const { node, building } of this.pieces) {
      if (!building && node.kind === "prop" && node.model in TREE_CROWNS && isCrownInWay(node.at, node.scale, TREE_CROWNS[node.model], from, to)) found.add(node.id);
      if (node.kind === "bridge" && node.style === "stone" && isStoneRailInWay(node, from, to)) found.add(node.id);
    }
    return found;
  }

  /// Контрфорс, вищий за розрізану стіну, стояв би перед входом стовпом воріт.
  private findWish(piece: Piece, focus: CutawayFocus, view: View): Wish {
    return piece.walls.reduce((wish, wall) => lowerTo(wish, this.findWish(wall, focus, view)), this.findOwnWish(piece, focus, view));
  }

  private findOwnWish(piece: Piece, focus: CutawayFocus, view: View): Wish {
    const { hall, inside, blockers, blocked } = view;
    if (!this.isWhole && piece.building && isRockFace(piece.node) && (this.faceless.ids.has(piece.node.id) || isSeenFromBehind(piece.node, focus))) return HIDDEN;
    /// Камера сама під склепінням: зрізана стеля лишила б над стінами сіре небо, а зрізана колона — плаский пеньок.
    if (view.isUnderVault && !blockers.has(piece.node.id)) return OPEN;
    if (hall && piece.building !== hall.id && isVaultInWay(piece.node, hall, focus)) return HIDDEN;
    const holder = piece.holder && this.findWish(piece.holder, focus, view);
    if (holder && isRail(piece.node) && holder.visible < 1) return holder;
    if (holder && !isRail(piece.node) && isLeftInAir(piece, holder)) return isPost(piece.node) && !isBeam(piece.node) ? { visible: 1, cutMm: piece.bottom + POST_BASE_MM } : HIDDEN;
    const isInWay = blockers.has(piece.node.id);
    /// Верхні витки над головою того, хто йде гвинтом, розступаються, а сходинки під ногами й наступні лишаються.
    if (isInWay && piece.node.kind === "stairs" && isSpiral(piece.node) && !isOverhead(piece, focus)) return { visible: 1, cutMm: Math.max(piece.bottom, focus.at[1]) + COVERING_WALL_MM };
    if (inside && piece.building === inside.id) return findInsideWish(piece, focus, isInWay);
    if (inside && !piece.building && isOverhead(piece, focus) && isInsideVolume(widen(inside, OUTSKIRTS_MM), [piece.node.at[0], inside.at[1] + 1, piece.node.at[2]])) return HIDDEN;
    return findOutsideWish(piece, focus, isInWay, !!piece.building && blocked.has(piece.building));
  }

  private settle(piece: Piece, wish: Wish, seconds: number): boolean {
    piece.waited = isSameWish(wish, piece.next) ? piece.waited + seconds : 0;
    piece.next = wish;
    const isWaiting = !isSameWish(piece.next, piece.wish) && piece.waited < (isTighter(piece.next, piece.wish) ? WAIT.hide : WAIT.show);
    if (!isWaiting) piece.wish = piece.next;
    const cutGoal = piece.wish.cutMm === null ? piece.top : Math.min(piece.top, piece.wish.cutMm);
    if (piece.visible === piece.wish.visible && piece.cut === cutGoal) return isWaiting;
    piece.visible = approach(piece.visible, piece.wish.visible, seconds * (piece.wish.visible < piece.visible ? RATE.hide : RATE.show));
    piece.cut = approach(piece.cut, cutGoal, seconds * Math.max(2000, piece.top - piece.bottom) * (cutGoal < piece.cut ? RATE.hide : RATE.show));
    this.write(piece);
    return true;
  }

  private write({ parts, visible, cut, top }: Piece) {
    for (const { index, key, isShut } of parts) this.states.set(index, isShut ? keepShut(visible) : visible, cut < top ? cut / 1000 : NO_CUT, this.highlights.get(key) ?? 0);
  }
}

const isSameWish = (left: Wish, right: Wish) => left.visible === right.visible && (left.cutMm === null) === (right.cutMm === null);
const isTighter = (left: Wish, right: Wish) => left.visible < right.visible || (left.visible === right.visible && left.cutMm !== null);
const lowerTo = (own: Wish, wall: Wish): Wish => (own.visible && wall.visible && wall.cutMm !== null ? { ...own, cutMm: Math.min(own.cutMm ?? Infinity, wall.cutMm) } : own);
const approach = (from: number, to: number, step: number) => (to > from ? Math.min(to, from + step) : Math.max(to, from - step));
const toMm = ({ x, y, z }: Vector3): Vec3Mm => [x * 1000, y * 1000, z * 1000];
/// Від цілої стіни до зблідлої полотно йде слідом, а зі схованою зникає й воно.
const keepShut = (visible: number) => Math.max(visible, Math.min(SHUT, (visible * SHUT) / FADED));
const widen = (zone: ZoneNode, byMm: number): ZoneNode => ({ ...zone, size: [zone.size[0] + byMm * 2, zone.size[1], zone.size[2] + byMm * 2] });

function listParts(node: WorldNode, findPart: (key: string) => number, runtime: WorldRuntime): Part[] {
  const own = { index: findPart(node.id), key: node.id, isShut: false };
  if (node.kind !== "wall") return [own];
  return [own, ...node.openings.map((opening) => {
    const key = buildOpeningKey(node.id, opening.id);
    return { index: findPart(key), key, isShut: !opening.isSecret && !isOpeningPassable(node, opening, runtime) };
  })];
}

function findSpan(node: WorldNode): { bottom: number; top: number } {
  const solids = buildNodeSolids(node, EMPTY_RUNTIME);
  const reach = node.kind === "prop" && HANGING_MODELS.has(node.model) ? findPropSpec(node.model)!.size[1] * node.scale : "size" in node && Array.isArray(node.size) ? node.size[1] : 600;
  if (!solids.length) return { bottom: node.at[1], top: node.at[1] + reach };
  return { bottom: Math.min(...solids.flatMap((solid) => [solid.bottomBack, solid.bottomFront])), top: Math.max(...solids.flatMap((solid) => [solid.topBack, solid.topFront])) };
}

function isOverhead({ node, bottom, top, wish }: Piece, { at }: CutawayFocus): boolean {
  const ceiling = at[1] + HEADROOM_MM - (wish.visible === 0 ? HEADROOM_SLACK_MM : 0);
  return bottom > ceiling || (node.kind === "roof" && top > ceiling);
}

function findInsideWish(piece: Piece, focus: CutawayFocus, isInWay: boolean): Wish {
  const { node, bottom, top } = piece;
  const eye = focus.at[1];
  if (isOverhead(piece, focus)) return HIDDEN;
  if (isRail(node) && !isInWay) return OPEN;
  if (node.kind === "wall") return { visible: 1, cutMm: eye + (isInWay ? COVERING_WALL_MM : isWallInFront(node, focus) ? NEAR_WALL_MM : FAR_WALL_MM) };
  const foot = Math.max(bottom, eye);
  if (isPost(node) && (top > eye + HEADROOM_MM || (isInWay && top > foot + LOW_PROP_MM))) return { visible: 1, cutMm: foot + POST_BASE_MM };
  if (isInWay) return isStanding(node) ? (top > foot + LOW_PROP_MM ? { visible: 1, cutMm: foot + COVERING_WALL_MM } : OPEN) : { visible: FADED, cutMm: null };
  return top > eye + FAR_WALL_MM && !isKeptWhole(node) ? { visible: 1, cutMm: eye + FAR_WALL_MM } : OPEN;
}

function findOutsideWish({ node, bottom, top }: Piece, focus: CutawayFocus, isInWay: boolean, isBuildingInWay: boolean): Wish {
  if (isBuildingInWay) {
    const chest = focus.at[1] + CHEST_MM;
    /// Меблі й камінь, що нікого не закривають, лишаються цілими: зрізана верхівка читалася б як вада.
    const cutMm = node.kind === "prop" && !isInWay ? focus.at[1] + FAR_WALL_MM : chest;
    return bottom > chest ? HIDDEN : top > cutMm ? { visible: 1, cutMm } : OPEN;
  }
  if (!isInWay) return OPEN;
  if (node.kind !== "prop") return { visible: FADED, cutMm: null };
  /// Від дерева лишається пеньок, а вище по схилу й він не сягає колін героя: напівпрозора крона зблизька закривала б його сіткою.
  if (node.model in TREE_CROWNS) return { visible: 1, cutMm: Math.min(node.at[1] + TREE_CROWNS[node.model].from * node.scale * 0.55, focus.at[1] + COVERING_WALL_MM) };
  /// Валун у зріст людини героя майже не закриває, а плаский зріз на камені читався б як вада.
  if (node.model === "boulder" && top <= bottom + COVERING_BOULDER_MM) return OPEN;
  /// Річ на землі не зникає, бо її тінь і відсвіт на ґрунті лишилися б плямою без причини.
  return top > bottom + LOW_PROP_MM ? { visible: 1, cutMm: bottom + LOW_PROP_MM } : OPEN;
}

/// Світло схованого ліхтаря лишається: його веде Lamps, а тут зникає лише сітка.
const isHanging = (node: WorldNode) => (node.kind === "prop" && HANGING_MODELS.has(node.model)) || (node.kind === "light" && (node.style === "lantern" || node.style === "torch"));
const isLeftInAir = ({ bottom, top }: Piece, holder: Wish) => holder.visible === 0 || (holder.cutMm !== null && holder.cutMm < (bottom + top) / 2);

const isUpright = (node: WorldNode): node is WallNode | BlockNode => node.kind === "wall" || (node.kind === "block" && isPost(node) && !isBeam(node));

function findHoldingUpright({ node, bottom, top }: Piece, pieces: readonly Piece[]): Piece | null {
  const middle = (bottom + top) / 2;
  const near = pieces.flatMap((piece) => (isUpright(piece.node) && piece.bottom <= middle && piece.top >= middle ? [{ piece, gap: findFlatGap(piece.node, node.at) }] : []));
  return near.filter(({ gap }) => gap <= HANGING_MM).sort((left, right) => left.gap - right.gap)[0]?.piece ?? null;
}

const isLeaning = (node: WorldNode): node is PropNode | BlockNode => (node.kind === "block" && node.shape !== "rock" && !isPost(node)) || (node.kind === "prop" && node.model === "fortress-buttress");

function findSupportingWalls({ node, bottom, top }: Piece, pieces: readonly Piece[]): Piece[] {
  if (!isLeaning(node)) return [];
  const [width, , depth] = node.kind === "block" ? node.size : findPropSpec(node.model)!.size.map((side) => side * node.scale);
  return pieces.filter((piece) => piece.node.kind === "wall" && piece.bottom < top && piece.top > bottom && findFlatGap(piece.node, node.at) <= Math.min(width, depth) / 2 + LEANING_GAP_MM);
}

function findHoldingCeiling({ node, bottom }: Piece, pieces: readonly Piece[]): Piece | null {
  if (node.kind === "prop" ? node.model !== "chandelier" : node.kind !== "light" || node.style !== "lantern") return null;
  const above = pieces.filter((piece) => (piece.node.kind === "slab" || piece.node.kind === "roof") && piece.bottom > bottom && piece.bottom <= bottom + CHAIN_MM && findFlatGap(piece.node, node.at) === 0);
  return above.sort((left, right) => left.bottom - right.bottom)[0] ?? null;
}

function findFlatGap({ at, yaw, size }: WallNode | SlabNode | RoofNode | BlockNode, [x, , z]: Vec3Mm): number {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  return Math.hypot(Math.max(0, Math.abs(local.x) - size[0] / 2), Math.max(0, Math.abs(local.z) - size[2] / 2));
}

/// Стовпи ґанку без його дашка стирчали б посеред двору.
const findRoofOver = ({ node, top }: Piece, pieces: readonly Piece[]) => pieces.find((piece) => piece.node.kind === "roof" && Math.abs(piece.bottom - top) < ROOF_REST_MM && findFlatGap(piece.node, node.at) === 0) ?? null;

const isRail = (node: WorldNode) => node.kind === "wall" && node.top === "rail";
/// Поруччя без перекриття, що розступилося, висіло б у повітрі.
const findFloorUnder = ({ node, bottom }: Piece, pieces: readonly Piece[]) => pieces.find((piece) => piece.node.kind === "slab" && Math.abs(piece.top - bottom) < RAIL_REST_MM && findFlatGap(piece.node, node.at) === 0) ?? null;

const isRockFace = (node: WorldNode): node is PropNode => node.kind === "prop" && ROCK_FACES.has(node.model);

function isSeenFromBehind(node: PropNode, { camera }: CutawayFocus): boolean {
  const back = rotateFlat(0, 1, node.yaw);
  const halfDeep = (findPropSpec(node.model)!.size[2] * node.scale) / 2;
  return (camera.x * 1000 - node.at[0]) * back.x + (camera.z * 1000 - node.at[2]) * back.z > -halfDeep;
}

/// Згори камера висить над сусідньою залою: її склепіння відступає, щойно стає між оком і підлогою цієї.
function isVaultInWay(node: WorldNode, hall: ZoneNode, { at, camera }: CutawayFocus): boolean {
  if (node.kind !== "roof" || node.shape !== "vault") return false;
  const eye = toMm(camera);
  return FLOOR_SHARES.some((across) => FLOOR_SHARES.some((along) => {
    const { x, z } = rotateFlat(across * hall.size[0], along * hall.size[2], hall.yaw);
    const floor: Vec3Mm = [hall.at[0] + x, at[1], hall.at[2] + z];
    return [node.at[1], node.at[1] + node.size[1] + VAULT_TOP_MM].some((height) => {
      const share = (height - floor[1]) / (eye[1] - floor[1]);
      return share > 0 && share < 1 && findFlatGap(node, [floor[0] + (eye[0] - floor[0]) * share, height, floor[2] + (eye[2] - floor[2]) * share]) < VAULT_REACH_MM;
    });
  }));
}

function isUnderVault(node: WorldNode, camera: Vector3): boolean {
  if (node.kind !== "roof" || node.shape !== "vault") return false;
  const [x, y, z] = toMm(camera);
  if (findFlatGap(node, [x, y, z]) > 0) return false;
  const local = rotateFlat(x - node.at[0], z - node.at[2], -node.yaw);
  return y < node.at[1] + findVaultHeight(node, local.x, local.z);
}

const isBeam = (node: WorldNode) => node.kind === "block" && node.size[1] < Math.max(node.size[0], node.size[2]);
const isPost = (node: WorldNode) => (node.kind === "block" && Math.min(node.size[0], node.size[2]) < POST_MM) || (node.kind === "prop" && node.model === "column");
/// Рівний зріз читався б на них вадою. Колону зрізаємо: без неї стеля ховалася б, а верхівка лишалася.
const isKeptWhole = (node: WorldNode) => node.kind === "prop" && CAVE_STONES.has(node.model);
const isStanding = ({ kind }: WorldNode) => kind === "prop" || kind === "block" || kind === "asset";

function isWallInFront(wall: WallNode, { at, camera }: CutawayFocus): boolean {
  const normal = rotateFlat(0, 1, wall.yaw);
  const eye = (camera.x * 1000 - at[0]) * normal.x + (camera.z * 1000 - at[2]) * normal.z;
  const gap = (wall.at[0] - at[0]) * normal.x + (wall.at[2] - at[2]) * normal.z;
  return eye * gap > 0 && Math.abs(eye) > 0.18 * Math.hypot(camera.x * 1000 - at[0], camera.z * 1000 - at[2]);
}

/// Крону міряємо стоячим циліндром: погляд згори може зачепити її збоку, а не лише там, де він найближчий до стовбура.
function isCrownInWay(at: Vec3Mm, scale: number, crown: TreeCrown, from: Vec3Mm, to: Vec3Mm): boolean {
  const [x, z, dx, dz] = [from[0] - at[0], from[2] - at[2], to[0] - from[0], to[2] - from[2]];
  const length = Math.max(1, dx * dx + dz * dz);
  const along = x * dx + z * dz;
  const depth = along * along - length * (x * x + z * z - (crown.reach * scale + FIGURE_EDGE_MM) ** 2);
  if (depth < 0) return false;
  const [enter, leave] = [Math.max(0, (-along - Math.sqrt(depth)) / length), Math.min(1, (-along + Math.sqrt(depth)) / length)];
  if (enter > leave) return false;
  const [first, last] = [enter, leave].map((share) => from[1] + (to[1] - from[1]) * share - at[1]);
  return Math.min(first, last) < crown.to * scale + FIGURE_EDGE_MM && Math.max(first, last) > crown.from * scale - FIGURE_EDGE_MM;
}

/// Кам’яні перила й боки арки є лише в моделі: для правил міст — сама дорога.
function isStoneRailInWay(node: BridgeNode, from: Vec3Mm, to: Vec3Mm): boolean {
  const [start, end] = [from, to].map(([x, , z]) => rotateFlat(x - node.at[0], z - node.at[2], -node.yaw));
  const [halfX, halfZ] = [node.size[0] / 2, node.size[2] / 2];
  if (Math.abs(start.x) < halfX && Math.abs(start.z) < halfZ) return false;
  return [-halfX, halfX].some((side) => {
    const share = (side - start.x) / (end.x - start.x);
    const z = start.z + (end.z - start.z) * share;
    const height = from[1] + (to[1] - from[1]) * share - node.at[1];
    return share > 0 && share < 1 && Math.abs(z) < halfZ + FIGURE_EDGE_MM && height < findBridgeHeight(node, z) + STONE_RAIL_MM;
  });
}
