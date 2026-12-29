import { Vector3 } from "three";
import { buildOpeningKey, EMPTY_RUNTIME, isOpeningPassable, type BlockNode, type BridgeNode, type PropNode, type RoofNode, type SlabNode, type WallNode, type WorldNode, type WorldRuntime, type ZoneNode } from "@/rules/world3d/nodes";
import { findPropSize } from "@/rules/world3d/prop-size";
import { findPropSpec, type PropCategory, type PropModel } from "@/rules/world3d/props";
import { groupBuildingZones } from "@/rules/world3d/building-zones";
import { buildNodeSolids, findBridgeHeight, findNodeSize } from "@/rules/world3d/solids";
import { isInsideVolume, type WorldSpace } from "@/rules/world3d/space";
import { isSpiral } from "@/rules/world3d/spiral";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { findVaultHeight } from "@/rules/world3d/vault-shape";
import { STONE_RAIL_MM } from "./build-bridges";
import { TREE_CROWNS, type TreeCrown } from "./draw-trees";
import { GONE, NO_CUT, ROCK_CUT, type PartStates } from "./part-states";
import type { RockAround } from "./rock-cut";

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
const LOW_PROP_MM = 900;
/// Шинквас і барильця сягають грудей: героя за ними видно й так.
const COVERING_THING_MM = 1200;
const COVERING_BOULDER_MM = 1800;
const INSIDE_VIEW_METERS = 34;
/// Далі крона вже мала: ліс під вільною камерою не має рідшати на очах.
const CROWN_VIEW_METERS = 40;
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
/// Дах і карниз ширші за кімнату, тож курсор на них теж означає цей будинок.
const EAVES_MM = 900;
const LEANING_GAP_MM = 100;
/// Колону зрізаємо: без неї стеля ховалася б, а верхівка лишалася.
const CEILING_MODELS: ReadonlySet<string> = new Set<PropModel>(["column", "caveColumn", "stalactite", "dripstoneCurtain", "chains"]);
const BUILDING_PARTS: ReadonlySet<string> = new Set<PropCategory>(["build", "mill"]);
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

/// followsRock — зрізає не рівна площина cutMm, а похила скеля довкола.
type Wish = { visible: number; cutMm: number | null; followsRock?: boolean };
/// wish діє зараз, next чекає, доки протримається досить довго; visible і cut наздоганяють wish.
type Part = { index: number; key: string };
type Piece = { node: WorldNode; parts: Part[]; building: string | null; holder: Piece | null; walls: Piece[]; isBlind: boolean; bottom: number; top: number; wish: Wish; next: Wish; waited: number; visible: number; cut: number };
/// Г-подібна хата має дві зони, по одній на крило; id будівлі — id першої.
type Building = { id: string; zones: readonly ZoneNode[] };
type View = { hall: Building | null; inside: Building | null; isUnderVault: boolean; blockers: ReadonlySet<string>; blocked: ReadonlySet<string> };
type Sight = { focus: CutawayFocus; view: View };
const OPEN: Wish = { visible: 1, cutMm: null };
const HIDDEN: Wish = { visible: 0, cutMm: null };
/// Зникла лише тому, що затуляла героя: хто на ній стоїть, той лишається видимим.
const CLEARED: Wish = { ...HIDDEN };
const NOTHING: ReadonlySet<string> = new Set();
const UNCOVERED: View = { hall: null, inside: null, isUnderVault: false, blockers: NOTHING, blocked: NOTHING };
const NO_ROCK: { view: string; faceless: ReadonlySet<string>; around: ReadonlyMap<string, RockAround> } = { view: "", faceless: NOTHING, around: new Map() };

/// isVacant — вільна камера дивиться туди, де нікого немає: затуляти нікого, тож відступає лише те, що закриває підлогу: дахи, перекриття, стіни й сходи, а надворі — крони.
/// isOccupied — розріз веде не герой і не обраний поверх: будівля відкривається, лише коли всередині є видима фігура або майстер зазирає зблизька.
/// leaders — обраний герой і той, чий хід, доки вони в кадрі: будівля першого, хто в ній стоїть, відкрита, хоч би куди зсунули камеру.
export type CutawayFocus = { at: Vec3Mm; camera: Vector3; distance: number; leaders?: readonly Vec3Mm[]; isVacant?: boolean; isOccupied?: (building: ZoneNode) => boolean };

/// Дах, верхні поверхи, ближні стіни й усе, що стало між поглядом і героєм, відступають. Це лише показ: перешкоди й видимість гри рахує простір.
export class Cutaway {
  /// Від першої особи будівля ціла: ховати дах над власною головою нема від кого.
  isWhole = false;
  /// Людина обрала «Не прибирати дахи й стіни».
  isKept = false;
  isMoving = false;
  /// Де щойно зникла чи повернулася річ разом із тінню: намальовані тіні ламп там застаріли.
  readonly shadeNews: Vector3[] = [];
  /// Кого не бачать очі героя, того не видно й тоді, коли дах над ним відступив.
  veil: ((at: Vec3Mm) => boolean) | null = null;
  /// Скеля, зрізана лише в кадрі, погляду не спиняє: дає точку, де промінь від камери з неї виходить.
  skipRock: (from: Vec3Mm, to: Vec3Mm) => Vec3Mm = (from) => from;
  /// Скелю за пластом зрізано в кадрі: без неї він порожня шкаралупа.
  isFaceless: (node: PropNode) => boolean = () => false;
  findRockAround: (wall: WallNode) => RockAround | null = () => null;
  private pieces: Piece[] = [];
  private rockFaces: PropNode[] = [];
  private walls: WallNode[] = [];
  private rock = NO_ROCK;
  private buildings: Building[] = [];
  private byId = new Map<string, Piece>();
  private byPart = new Map<string, Piece>();
  private ceiling: { zone: ZoneNode; y: number }[] = [];
  private highlights = new Map<string, number>();
  private insideId: string | null = null;
  private last: { focus: CutawayFocus; space: WorldSpace } | null = null;
  private sight: Sight | null = null;
  private lead: (Sight & { building: Building }) | null = null;

  constructor(private readonly states: PartStates) {}

  private get isIntact() {
    return this.isWhole || this.isKept;
  }

  show(nodes: readonly WorldNode[], findPart: (key: string) => number, runtime: WorldRuntime = EMPTY_RUNTIME) {
    const before = this.byId;
    this.buildings = groupBuildingZones(nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "interior")).map((zones) => ({ id: zones[0].id, zones }));
    this.pieces = nodes.flatMap((node): Piece[] => {
      if (node.kind === "terrain" || node.kind === "zone" || node.kind === "water" || node.kind === "cut") return [];
      const known = before.get(node.id);
      const { bottom, top } = known?.node === node ? known : findSpan(node);
      const state = known ? { wish: known.wish, next: known.next, waited: known.waited, visible: known.visible, cut: Math.min(top, known.cut) } : { wish: OPEN, next: OPEN, waited: 0, visible: 1, cut: top };
      return [{ node, parts: listParts(node, findPart), building: this.findBuilding(node, bottom, top), holder: null, walls: [], isBlind: node.kind === "wall" && !node.openings.some((opening) => isOpeningPassable(node, opening, runtime)), bottom, top, ...state }];
    });
    this.byId = new Map(this.pieces.map((piece) => [piece.node.id, piece]));
    this.byPart = new Map(this.pieces.flatMap((piece) => piece.parts.map(({ key }) => [key, piece] as const)));
    this.rockFaces = this.pieces.flatMap(({ node, building }) => (building && isRockFace(node) ? [node] : []));
    this.rock = NO_ROCK;
    this.walls = this.pieces.flatMap(({ node }) => (node.kind === "wall" && !isRail(node) ? [node] : []));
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
    const view = this.isIntact ? UNCOVERED : this.findView(focus, this.followHall(focus.at), space);
    this.sight = { focus, view };
    this.lead = this.isIntact ? null : this.findLead(focus, view, space);
    this.ceiling = this.buildings.flatMap((building) => {
      const lead = this.lead?.building.id === building.id ? this.lead : null;
      const height = lead || building === view.inside ? HEADROOM_MM : view.blocked.has(building.id) ? CHEST_MM : null;
      return height === null ? [] : building.zones.map((zone) => ({ zone, y: (lead?.focus ?? focus).at[1] + height }));
    });
    if (!this.isIntact) this.readRock(focus);
    this.isMoving = false;
    this.shadeNews.length = 0;
    for (const piece of this.pieces) if (this.settle(piece, this.findWish(piece), this.isIntact || this.rock.around.has(piece.node.id) ? AT_ONCE_SECONDS : seconds)) this.isMoving = true;
  }

  /// Верхня межа, до якої частина (вузол чи полотно в стіні) зараз видима: зрізане не ловить дотик.
  findTopLimit = (key: string): number => {
    const piece = this.byPart.get(key);
    if (!piece) return Infinity;
    return piece.visible < 0.5 ? -Infinity : piece.cut < piece.top ? piece.cut : Infinity;
  };

  /// Фігура ховається разом із поверхом, над яким вона є, і під перекриттям, крізь яке на неї дивляться. Літун над відкритою залою лишається.
  isPointHidden(at: Vec3Mm): boolean {
    if (this.veil?.(at)) return true;
    if (!this.last || this.isIntact) return false;
    const { focus, space } = this.last;
    const storey = this.ceiling.find(({ zone, y }) => at[1] > y && isInsideVolume(zone, at));
    if (storey && space.findRayHit([at[0], at[1] + 200, at[2]], [at[0], Math.min(storey.y, at[1] - 500), at[2]])) return true;
    const support = at[1] > focus.at[1] + BELOW_MM ? space.findRayHit([at[0], at[1] + 200, at[2]], [at[0], at[1] - 500, at[2]]) : null;
    const floor = support && this.byId.get(support.supportId);
    if (floor && floor.visible < 0.5 && floor.wish !== CLEARED) return true;
    return at[1] < focus.at[1] - BELOW_MM && BODY_MM.every((height) => this.isUnderFloor([at[0], at[1] + height, at[2]], focus, space));
  }

  private isUnderFloor(from: Vec3Mm, { camera }: CutawayFocus, space: WorldSpace): boolean {
    const hit = space.findRayHit(from, this.skipRock(toMm(camera), from), this.findTopLimit);
    return hit !== null && ["slab", "roof", "hatch", "bridge", undefined].includes(this.byId.get(hit.supportId)?.node.kind);
  }

  private readRock({ at, camera }: CutawayFocus) {
    const view = [...at.map((side) => Math.round(side / HERO_STEP_MM)), ...camera.toArray().map((side) => Math.round(side / EYE_STEP_METERS))].join();
    if (view === this.rock.view) return;
    const around = this.walls.flatMap((wall) => { const rock = this.findRockAround(wall); return rock ? [[wall.id, rock] as const] : []; });
    this.rock = { view, faceless: new Set(this.rockFaces.filter(this.isFaceless).map(({ id }) => id)), around: new Map(around) };
  }

  private findBuilding(node: WorldNode, bottom: number, top: number): string | null {
    const middle: Vec3Mm = [node.at[0], node.kind === "roof" ? bottom : (bottom + top) / 2, node.at[2]];
    /// Вежичка чи контрфорс стоять впритул надворі: важить їхній край, а не вісь. Скеля біля стіни лишається собою.
    const reach = 450 + (node.kind === "block" && node.shape !== "rock" ? Math.min(node.size[0], node.size[2]) / 2 : 0);
    return this.buildings.find((building) => isInBuilding(building, middle, reach))?.id ?? null;
  }

  private findLead(focus: CutawayFocus, view: View, space: WorldSpace): typeof this.lead {
    if (!focus.isOccupied || focus.distance >= INSIDE_VIEW_METERS) return null;
    for (const at of focus.leaders ?? []) {
      const building = this.findInside(at, this.lead?.building.id ?? null);
      if (!building) continue;
      if (building === view.inside) return null;
      const own: CutawayFocus = { ...focus, at, isVacant: false, isOccupied: undefined };
      return { focus: own, view: this.findView(own, building, space), building };
    }
    return null;
  }

  private findView(focus: CutawayFocus, hall: Building | null, space: WorldSpace): View {
    const isOpen = (building: string | null | undefined) => !!building && (!focus.isOccupied || this.buildings.some(({ id, zones }) => id === building && zones.some(focus.isOccupied!)));
    const inside = focus.distance < INSIDE_VIEW_METERS && isOpen(hall?.id) ? hall : null;
    const blockers = new Set<string>();
    const blocked = new Set<string>();
    const [x, y, z] = focus.at;
    for (const height of BODY_MM) for (const id of this.listLayers([x, y + height, z], focus, space)) {
      const { node, building } = this.byId.get(id)!;
      if (building && !isOpen(building)) continue;
      const isInFreeWay = isTree(node) ? focus.distance < CROWN_VIEW_METERS : isCover(node) && (building || !focus.isOccupied);
      if (!focus.isVacant || isInFreeWay) blockers.add(id);
      if (building && building !== inside?.id) blocked.add(building);
    }
    for (const building of this.listCoveringBuildings(focus, space, inside)) if (isOpen(building)) blocked.add(building);
    return { hall, inside, isUnderVault: this.pieces.some(({ node }) => isUnderVault(node, focus.camera)), blockers, blocked };
  }

  /// Хто став у дверях і хитається туди-сюди, лишається «всередині», доки справді не відійде.
  /// Будинок під точкою: його середина на тому самому поверсі, а коли поверху в нього нема — на його підлозі.
  findHallAt([x, , z]: Vec3Mm, levelMm: number): { id: string; at: Vec3Mm } | null {
    for (const { id, zones } of this.buildings) {
      const under = zones.filter((zone) => isInsideVolume(widen(zone, EAVES_MM), [x, zone.at[1], z]));
      if (!under.length) continue;
      const { at, size } = under.reduce((best, next) => Math.abs(next.at[1] - levelMm) < Math.abs(best.at[1] - levelMm) ? next : best);
      return { id, at: [at[0], levelMm >= at[1] && levelMm < at[1] + size[1] ? levelMm : at[1], at[2]] };
    }
    return null;
  }

  private followHall(at: Vec3Mm): Building | null {
    const hall = this.findInside(at, this.insideId);
    this.insideId = hall?.id ?? null;
    return hall;
  }

  private findInside(at: Vec3Mm, stayId: string | null): Building | null {
    const stays = this.buildings.find((building) => building.id === stayId && isInBuilding(building, at, DOORWAY_MM));
    return this.buildings.find((building) => isInBuilding(building, at)) ?? stays ?? null;
  }

  private listCoveringBuildings(focus: CutawayFocus, space: WorldSpace, inside: Building | null): string[] {
    const counts = new Map<string, number>();
    const [x, y, z] = focus.at;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const from: Vec3Mm = [x + dx * AROUND_MM, y + CHEST_MM, z + dz * AROUND_MM];
      if (inside && !isInBuilding(inside, from)) continue;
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
      if (!building && isTree(node) && isCrownInWay(node.at, node.scale, TREE_CROWNS[node.model], from, to)) found.add(node.id);
      if (node.kind === "bridge" && node.style === "stone" && isStoneRailInWay(node, from, to)) found.add(node.id);
    }
    return found;
  }

  /// Контрфорс, вищий за розрізану стіну, стояв би перед входом стовпом воріт.
  private findWish(piece: Piece): Wish {
    const { focus, view } = this.lead && piece.building === this.lead.building.id ? this.lead : this.sight!;
    return piece.walls.reduce((wish, wall) => lowerTo(wish, this.findWish(wall)), this.findWallWish(piece, focus, view));
  }

  /// Глуха стіна в скелі виглядає скелею: цілою там, де ціла порода, і зрізаною разом із нею. Поступається лише героєві, якого затулила.
  /// З-під склепіння стіна сягає стелі. А пройма, вища за породу, лишилася б без верху, тож іде за скелею лише там, де її зрізано.
  private findWallWish(piece: Piece, focus: CutawayFocus, view: View): Wish {
    const rock = this.isIntact ? undefined : this.rock.around.get(piece.node.id);
    const isHiding = !focus.isVacant && view.blockers.has(piece.node.id);
    if (rock && piece.isBlind && !isHiding) return view.isUnderVault ? OPEN : { visible: 1, cutMm: rock.middleMm, followsRock: true };
    const wish = this.findOwnWish(piece, focus, view);
    return rock?.isCut ? lowerTo(wish, { visible: 1, cutMm: rock.topMm }) : wish;
  }

  private findOwnWish(piece: Piece, focus: CutawayFocus, view: View): Wish {
    const { hall, inside, blockers, blocked } = view;
    if (!this.isIntact && piece.building && isRockFace(piece.node) && (this.rock.faceless.has(piece.node.id) || isSeenFromBehind(piece.node, focus))) return HIDDEN;
    /// Камера сама під склепінням: зрізана стеля лишила б над стінами сіре небо, а зрізана колона — плаский пеньок.
    const isInWay = blockers.has(piece.node.id);
    if (view.isUnderVault && !isInWay) return OPEN;
    if ((!hall || piece.building !== hall.id) && isVaultInWay(piece.node, hall, focus)) return HIDDEN;
    const holder = piece.holder && this.findWish(piece.holder);
    if (holder && isRail(piece.node) && holder.visible < 1) return holder;
    if (holder && !isRail(piece.node) && isLeftInAir(piece, holder)) return isPost(piece.node) && !isBeam(piece.node) ? { visible: 1, cutMm: piece.bottom + POST_BASE_MM } : HIDDEN;
    /// Верхні витки над головою того, хто йде гвинтом, розступаються, а сходинки під ногами й наступні лишаються.
    if (isInWay && piece.node.kind === "stairs" && isSpiral(piece.node) && !isOverhead(piece, focus)) return { visible: 1, cutMm: Math.max(piece.bottom, focus.at[1]) + COVERING_WALL_MM };
    /// Валун усередині порожній, тож зріз був би чорною плямою: низький лишається цілим, а вищий за героя зникає.
    if (isInWay && piece.node.kind === "prop" && piece.node.model === "boulder" && !(inside && isOverhead(piece, focus))) return piece.top > focus.at[1] + COVERING_BOULDER_MM ? CLEARED : OPEN;
    if (inside && piece.building === inside.id) return findInsideWish(piece, focus, isInWay);
    if (inside && !piece.building && isOverhead(piece, focus) && inside.zones.some((zone) => isInsideVolume(widen(zone, OUTSKIRTS_MM), [piece.node.at[0], zone.at[1] + 1, piece.node.at[2]]))) return HIDDEN;
    return findOutsideWish(piece, focus, isInWay, !!piece.building && blocked.has(piece.building));
  }

  private settle(piece: Piece, wish: Wish, seconds: number): boolean {
    piece.waited = isSameWish(wish, piece.next) ? piece.waited + seconds : 0;
    piece.next = wish;
    const isWaiting = !isSameWish(piece.next, piece.wish) && piece.waited < (isTighter(piece.next, piece.wish) ? WAIT.hide : WAIT.show);
    const followedRock = piece.wish.followsRock;
    if (!isWaiting) piece.wish = piece.next;
    const cutGoal = piece.wish.cutMm === null ? piece.top : Math.min(piece.top, piece.wish.cutMm);
    if (piece.visible === piece.wish.visible && piece.cut === cutGoal && piece.wish.followsRock === followedRock) return isWaiting;
    const wasGone = isGone(piece);
    piece.visible = approach(piece.visible, piece.wish.visible, seconds * (piece.wish.visible < piece.visible ? RATE.hide : RATE.show));
    piece.cut = approach(piece.cut, cutGoal, seconds * Math.max(2000, piece.top - piece.bottom) * (cutGoal < piece.cut ? RATE.hide : RATE.show));
    if (isGone(piece) !== wasGone) this.shadeNews.push(new Vector3(...piece.node.at).divideScalar(1000));
    this.write(piece);
    return true;
  }

  private write(piece: Piece) {
    const { node, parts, wish, cut, top } = piece;
    const visible = isGone(piece) ? GONE : piece.visible;
    for (const { index, key } of parts) this.states.set(index, visible, wish.followsRock && key === node.id ? ROCK_CUT : cut < top ? cut / 1000 : NO_CUT, this.highlights.get(key) ?? 0, Number(node.kind === "prop"));
  }
}

const isSameWish = (left: Wish, right: Wish) => left.visible === right.visible && (left.cutMm === null) === (right.cutMm === null) && left.followsRock === right.followsRock;
const isTighter = (left: Wish, right: Wish) => left.visible < right.visible || (left.visible === right.visible && left.cutMm !== null);
const lowerTo = (own: Wish, wall: Wish): Wish => (own.visible && wall.visible && wall.cutMm !== null ? { ...own, cutMm: Math.min(own.cutMm ?? Infinity, wall.cutMm) } : own);
const approach = (from: number, to: number, step: number) => (to > from ? Math.min(to, from + step) : Math.max(to, from - step));
const toMm = ({ x, y, z }: Vector3): Vec3Mm => [x * 1000, y * 1000, z * 1000];
const isInBuilding = ({ zones }: Building, at: Vec3Mm, byMm = 0) => zones.some((zone) => isInsideVolume(widen(zone, byMm), at));
const widen = (zone: ZoneNode, byMm: number): ZoneNode => ({ ...zone, size: [zone.size[0] + byMm * 2, zone.size[1], zone.size[2] + byMm * 2] });

function listParts(node: WorldNode, findPart: (key: string) => number): Part[] {
  const keys = [node.id, ...(node.kind === "wall" ? node.openings.map(({ id }) => buildOpeningKey(node.id, id)) : [])];
  return keys.map((key) => ({ index: findPart(key), key }));
}

function findSpan(node: WorldNode): { bottom: number; top: number } {
  const solids = buildNodeSolids(node, EMPTY_RUNTIME);
  const reach = node.kind === "prop" && HANGING_MODELS.has(node.model) ? findPropSpec(node.model)!.size[1] * node.scale : findNodeSize(node)?.[1] ?? 600;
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
  if (isPost(node) && !isPictured(node) && (top > eye + HEADROOM_MM || (isInWay && top > foot + LOW_PROP_MM))) return { visible: 1, cutMm: foot + POST_BASE_MM };
  if (isInWay) return node.kind === "block" && !isPictured(node) && top <= foot + LOW_PROP_MM ? OPEN : findCoverWish(piece, focus);
  return top > eye + FAR_WALL_MM && !isFreestanding(node) && !isRockFace(node) && node.kind !== "stairs" ? { visible: 1, cutMm: eye + FAR_WALL_MM } : OPEN;
}

/// Напівпрозора в спокої частина читається на екрані сіткою, тож перед героєм вона або ціла, або її немає. Річ і марш не ріжуться: від криниці лишалися б пеньки стовпів і цебро в повітрі, а від сходів — порожня рамка. Річ-важіль стоїть: її шукають дотиком.
function findCoverWish({ node, bottom, top }: Piece, { at: [, eye] }: CutawayFocus): Wish {
  const cutMm = Math.max(bottom, eye) + COVERING_WALL_MM;
  /// Тонке перекриття над ступнями зріз не вкоротить, а героя під ним не видно.
  if (!isThing(node) && bottom > eye + COVERING_WALL_MM && top <= cutMm) return CLEARED;
  if (top <= eye + COVERING_THING_MM || (node.kind === "prop" && node.pulls)) return OPEN;
  return isThing(node) || node.kind === "stairs" || bottom > eye + CHEST_MM ? CLEARED : { visible: 1, cutMm };
}

function findOutsideWish(piece: Piece, focus: CutawayFocus, isInWay: boolean, isBuildingInWay: boolean): Wish {
  const { node, bottom, top } = piece;
  if (isBuildingInWay) {
    const chest = focus.at[1] + CHEST_MM;
    if (bottom > chest) return HIDDEN;
    if (isInWay && (isThing(node) || node.kind === "stairs")) return findCoverWish(piece, focus);
    if (isFreestanding(node) || node.kind === "stairs") return OPEN;
    const cutMm = node.kind === "prop" ? focus.at[1] + FAR_WALL_MM : chest;
    return top > cutMm ? { visible: 1, cutMm } : OPEN;
  }
  if (!isInWay) return OPEN;
  /// Від дерева лишається пеньок, а вище по схилу й він не сягає колін героя: крона зблизька закривала б його сіткою.
  if (isTree(node)) return { visible: 1, cutMm: Math.min(node.at[1] + TREE_CROWNS[node.model].from * node.scale * 0.55, focus.isVacant ? Infinity : focus.at[1] + COVERING_WALL_MM) };
  return findCoverWish(piece, focus);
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

const isLeaning = (node: WorldNode): node is PropNode | BlockNode => (node.kind === "block" && node.shape !== "rock" && !isPost(node) && !isPictured(node)) || (node.kind === "prop" && node.model === "fortress-buttress");

function findSupportingWalls({ node, bottom, top }: Piece, pieces: readonly Piece[]): Piece[] {
  if (!isLeaning(node)) return [];
  const [width, , depth] = node.kind === "block" ? node.size : findPropSize(node);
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
  const halfDeep = findPropSize(node)[2] / 2;
  return (camera.x * 1000 - node.at[0]) * back.x + (camera.z * 1000 - node.at[2]) * back.z > -halfDeep;
}

/// Згори камера висить над сусідньою залою: її склепіння відступає, щойно стає між оком і підлогою цієї. На дні провалля зали нема, тож важить сам герой.
function isVaultInWay(node: WorldNode, hall: Building | null, { at, camera }: CutawayFocus): boolean {
  if (node.kind !== "roof" || node.shape !== "vault") return false;
  const eye = toMm(camera);
  const floors = hall ? hall.zones.flatMap((zone) => FLOOR_SHARES.flatMap((across) => FLOOR_SHARES.map((along): Vec3Mm => {
    const { x, z } = rotateFlat(across * zone.size[0], along * zone.size[2], zone.yaw);
    return [zone.at[0] + x, at[1], zone.at[2] + z];
  }))) : [at];
  return floors.some((floor) => [node.at[1], node.at[1] + node.size[1] + VAULT_TOP_MM].some((height) => {
    const share = (height - floor[1]) / (eye[1] - floor[1]);
    return share > 0 && share < 1 && findFlatGap(node, [floor[0] + (eye[0] - floor[0]) * share, height, floor[2] + (eye[2] - floor[2]) * share]) < VAULT_REACH_MM;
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
/// Статуя, кристал чи шафа без верхівки читалися б як вада моделі, тож річ, що нікого не затуляє, лишається цілою.
const isFreestanding = (node: WorldNode) =>
  isPictured(node) || (node.kind === "prop" && !CEILING_MODELS.has(node.model) && !HANGING_MODELS.has(node.model) && !(node.model in TREE_CROWNS) && !ROCK_FACES.has(node.model) && !BUILDING_PARTS.has(findPropSpec(node.model)?.category ?? ""));
/// Тінь прибраної криниці посеред двору читалася б як вада. Будівля й дерево тінь лишають: під схованим дахом далі темно.
const isGone = ({ node, visible }: Piece) => visible === 0 && isFreestanding(node);
const COVERS: ReadonlySet<WorldNode["kind"]> = new Set(["slab", "roof", "hatch", "wall", "stairs"]);
const isCover = ({ kind }: WorldNode) => COVERS.has(kind);
const isTree = (node: WorldNode): node is PropNode => node.kind === "prop" && node.model in TREE_CROWNS;
/// Предмет, перенесений із 2D-мапи картинкою, у зрізі поводиться як меблі.
const isPictured = (node: WorldNode) => node.kind === "block" && node.picture !== undefined;
const isThing = (node: WorldNode) => node.kind === "prop" || node.kind === "asset" || isPictured(node);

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
