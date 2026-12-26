import { cancelAreaCast, castOnArea, keepAreaCast, type AreaCast } from "@/lib/components/game/area-cast";
import { holdZone, orderZone, rememberZoneRoll, type ZoneEntry } from "@/lib/components/game/zone-orders";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";
import { describeTargetSave, findPressedTargetSave } from "@/lib/components/dice/roll-contexts";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findCubeFace } from "@/rules/world3d/combat/caster-cube";
import type { WorldCue } from "@/rules/world3d/cue";
import { isSpreading } from "@/rules/world3d/spread";
import { BLOCKS_EFFECT } from "@/rules/world3d/solids";
import type { Ruleset } from "@/rules/types";
import { findDistanceMm, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findCastShape } from "@/rules/world3d/spells/spatial-profile";
import { findWall } from "@/rules/world3d/spells/wall-forms";
import { findZoneRule, isZoneRooted } from "@/rules/world3d/spells/zone-rules";
import { isBodyInVolume, type SpellVolume } from "@/rules/world3d/volumes";
import { findMoveObstacle, findZoneGoal, findZoneMove, moveZoneTo } from "@/rules/world3d/zone-move";
import { findPlaceTrouble } from "@/rules/world3d/zone-place";
import { blockRays } from "@/rules/world3d/zone-space";
import { moveVolume, type ZoneView } from "@/rules/world3d/zones";
import { findGameRollKind } from "@/rules/game-roll-target";
import { toEntitySlug } from "@/lib/slug-utils";
import type { CrewActor } from "../actors/actor-crew";
import { AimVolume, type AimGuide } from "../aim-volume";
import { HotSide } from "../hot-side";
import type { WorldStage } from "../world-stage";
import { CHEST_SHARE } from "../effects/find-chest";
import { WallDraft, type ActiveSide } from "./wall-draft";
import type { AimCard } from "./world-hud-store";
import { findSpotMm } from "./world-navigator";
import { findSheetPersId } from "./find-caster";

/// Зона вже стоїть і йде на нове місце тією ж рукою, якою її ставили.
type Moving = { zone: ZoneView; others: readonly ZoneView[]; onMove(goal: Vec3Mm): void };
/// turnKey — чий зараз хід; null поза боєм і коли ходить той, кого глядач не бачить.
type AimScene = { zones: readonly ZoneView[]; turnKey: string | null; isGm: boolean };
type Trouble = { text: string; canIgnore: boolean };
type Props = { stage: WorldStage; sceneId: number; listActors(): CrewActor[]; readScene(): AimScene; onCard(card: AimCard | null): void };

const LIFT_MM = toMm(5);
const LIFT_LIMIT_MM = toMm(120);
const TURN_STEP = 15;
const FLOOR_REACH_MM = 2600;
const POINT_SLACK_MM = 60;

/// Зона закляття у просторі: одна стає у вибрану точку, інша — конус, лінія, «Хвиля грому» — йде від того, хто чаклує.
export class WorldAim {
  cast: AreaCast | null = null;
  wall: WallDraft | null = null;
  private moving: Moving | null = null;
  private caster: CrewActor | null = null;
  private point: Vec3Mm | null = null;
  private liftMm = 0;
  private yaw = 0;
  private isPlaced = false;
  private volume: SpellVolume | null = null;
  private trouble: Trouble | null = null;
  private isFromCaster = false;
  private targets: CrewActor[] = [];
  private readonly skipped = new Set<string>();
  private readonly drawn: AimVolume;
  private readonly hotSide = new HotSide();

  constructor(private readonly props: Props) {
    this.drawn = new AimVolume(props.stage.shared);
    props.stage.scene.add(this.drawn.root, this.drawn.guides, this.hotSide.root);
  }

  start(cast: AreaCast, caster: CrewActor | null, first: Vec3Mm, moving: Moving | null = null) {
    this.moving = moving;
    [this.cast, this.caster, this.point, this.liftMm, this.yaw, this.isPlaced] = [cast, caster, first, 0, 0, false];
    if (this.isLed()) this.point = this.land(first);
    this.skipped.clear();
    const { ruleset, slug } = readSpell(cast);
    const wall = slug ? findWall(ruleset, slug) : null;
    this.wall = slug && wall ? new WallDraft(ruleset, slug, wall.forms, this.land(first), wall.isOneSided, caster?.view.at) : null;
    this.refresh();
  }

  startMove(moving: Moving, caster: CrewActor | null) {
    const { name, spell, ruleset, volume } = moving.zone;
    const cast: AreaCast = { sessionId: 0, roll: { title: name, actions: [], spell: { engName: spell, level: 0, ruleset } }, area: { name, shape: "circle", sizeFeet: volume.sizeFeet }, isPlaced: true };
    this.start(cast, caster, findFirstStep(moving.zone, caster), moving);
    if (findZoneMove(moving.zone)?.path === "away") this.lift(0);
  }

  /// Поки точку не вибрано, зона йде за курсором; після вибору її зрушує лише новий дотик.
  hover(point: Vec3Mm) {
    if (this.wall) this.changeWall((wall) => wall.hover(this.dropToGround(point)));
    else if (this.cast && !this.isPlaced) this.moveTo(point);
  }

  place(point: Vec3Mm) {
    if (this.wall) return this.changeWall((wall) => wall.pin(this.dropToGround(point)));
    this.isPlaced = true;
    this.moveTo(point);
  }

  shift(deltaX: number, deltaZ: number) {
    if (this.wall) return this.changeWall((wall) => wall.shift(deltaX, deltaZ, this.land));
    if (!this.point) return;
    const next: Vec3Mm = [this.point[0] + deltaX, this.point[1], this.point[2] + deltaZ];
    this.place(this.isLed() ? this.land(next) : next);
  }

  /// 0 — лише закріпити зону там, де вона зараз.
  lift(direction: 1 | -1 | 0) {
    this.liftMm = Math.max(-LIFT_LIMIT_MM, Math.min(LIFT_LIMIT_MM, this.liftMm + direction * LIFT_MM));
    this.isPlaced = true;
    if (direction === 0) this.wall?.pin();
    this.refresh();
  }

  pinPoint = () => this.changeWall((wall) => wall.pin());
  unpinPoint = () => this.changeWall((wall) => wall.unpin());
  pickForm = (key: string) => this.changeWall((wall) => wall.pickForm(key));
  pickSide = (side: ActiveSide) => this.changeWall((wall) => { wall.activeSide = side; });

  spin(direction: 1 | -1) {
    this.yaw = (this.yaw + direction * TURN_STEP) % 360;
    this.refresh();
  }

  toggle(key: string) {
    if (!this.skipped.delete(key)) this.skipped.add(key);
    this.refresh();
  }

  /// Конус і лінія від того, хто чаклує: місце вибирають лише для напрямку.
  private isLed(): boolean {
    if (!this.cast || !this.caster || this.moving) return false;
    const { ruleset, slug } = readSpell(this.cast);
    const { isFromCaster, shape } = findCastShape(ruleset, slug, this.cast.area);
    return isFromCaster && (shape === "cone" || shape === "line");
  }

  canLeadTo = (key: string) => this.isLed() && key !== this.caster?.key;
  has = (key: string) => this.targets.some((actor) => actor.key === key);
  listChosen = () => this.targets.filter((actor) => !this.skipped.has(actor.key));

  confirm() {
    const { cast, volume, moving } = this;
    if (!cast || !volume) return;
    this.trouble = this.findTrouble(cast, volume);
    if (this.trouble && !this.trouble.canIgnore) return;
    if (moving) {
      this.close();
      return moving.onMove(volume.origin);
    }
    const chosen = this.listChosen();
    const { slug } = readSpell(cast);
    const choice = (cast.roll.targetSave?.spell ?? cast.roll.spell)?.choice;
    const zone = this.caster && slug && isZone(cast) ? { sceneId: this.props.sceneId, actorKey: this.caster.key, spell: slug, volume, rollKey: null, ...(choice ? { choice } : {}) } : null;
    if (zone && !hasRoll(cast, chosen.length)) {
      this.close();
      keepAreaCast();
      return orderZone({ ...zone, entry: this.findEntry(cast) });
    }
    if (zone) {
      holdZone(zone);
      rememberZoneRoll(zone.spell, cast.roll);
    }
    const worldCue: WorldCue = { sceneId: this.props.sceneId, from: this.caster?.key ?? null, spell: (cast.roll.targetSave?.spell ?? cast.roll.spell)?.engName ?? null, volume };
    this.close();
    castOnArea({ ...cast, roll: { ...cast.roll, worldCue } }, {
      creatureIds: chosen.flatMap(({ person }) => (person.creatureId === null ? [] : [person.creatureId])),
      persIds: chosen.flatMap(({ person }) => (person.persId === null ? [] : [person.persId])),
    });
  }

  /// Журнал пише лише лист того, хто чаклує: майстер міг відкрити один, а у світі вибрати іншого.
  private findEntry({ area, roll }: AreaCast): ZoneEntry | undefined {
    const persId = this.caster?.person.persId ?? null;
    const spell = roll.targetSave?.spell ?? roll.spell;
    return spell && persId !== null && persId === useSheetPersStore.getState().pers?.persId ? { engName: spell.engName, name: area.name, ruleset: spell.ruleset, ...(spell.choice ? { choice: spell.choice } : {}) } : undefined;
  }

  cancel() {
    if (!this.cast) return;
    const isCasting = !this.moving;
    this.close();
    if (isCasting) cancelAreaCast();
  }

  /// Люди рухаються, двері зачиняються — склад цілей рахується наново.
  refresh() {
    if (!this.cast || !this.point) return;
    const volume = (this.volume = this.wall ? this.raiseWall(this.wall) : this.buildVolume(this.cast, this.point));
    // Кулі навколо заклинача нема куди вказувати: вона вже стоїть, щойно відкрився приціл.
    this.isPlaced ||= this.isFromCaster && this.caster !== null && (volume.shape === "sphere" || volume.shape === "cylinder");
    const { ruleset, slug } = readSpell(this.cast);
    // shortcut: обхід кутів коштує до 50 мс на ціль, тож за курсором його не рахуємо — тих, хто за рогом, додає лише вибрана точка.
    const isAround = this.isPlaced && slug !== null && isSpreading(ruleset, slug);
    const openSpace = blockRays(this.props.stage.space, this.props.readScene().zones);
    this.targets = this.props.listActors().filter((actor) => isBodyInVolume(volume, { at: actor.view.at, body: findActorBody(actor.view.size) }, openSpace, isAround));
    if (this.isFromCaster && (volume.shape !== "sphere" || this.cast.roll.targetSave)) this.targets = this.targets.filter((actor) => actor.key !== this.caster?.key);
    this.trouble = this.findTrouble(this.cast, volume);
    this.drawn.show(volume, this.props.stage.space, this.findGuide(volume, this.cast));
    this.hotSide.show(volume, this.props.stage.space, (slug && findZoneRule(ruleset, slug)?.on.end) || 0);
    this.props.onCard(this.describe(this.cast, volume));
  }

  update(seconds: number) {
    this.drawn.update(seconds);
  }

  dispose() {
    this.cancel();
    this.drawn.dispose();
    this.hotSide.dispose();
  }

  private close() {
    this.cast = null;
    this.moving = null;
    this.wall = null;
    this.volume = null;
    this.trouble = null;
    this.targets = [];
    this.drawn.hide();
    this.hotSide.hide();
    this.props.onCard(null);
  }

  private moveTo(point: Vec3Mm) {
    this.point = point;
    this.refresh();
  }

  private changeWall(change: (wall: WallDraft) => void) {
    if (!this.wall) return;
    change(this.wall);
    this.refresh();
  }

  private raiseWall(wall: WallDraft): SpellVolume {
    const volume = wall.build();
    this.isFromCaster = false;
    this.point = volume.origin;
    return moveVolume(volume, [0, this.liftMm, 0]);
  }

  private land = ([x, y, z]: Vec3Mm): Vec3Mm => [Math.round(x), Math.round(this.props.stage.space.findSurfaceNear([x, y, z], FLOOR_REACH_MM)?.y ?? y), Math.round(z)];

  /// Дотик до фасаду — це місце біля нього: стіна стоїть на опорі, а вгору її піднімає лише «Висота».
  private dropToGround = ([x, y, z]: Vec3Mm): Vec3Mm => {
    const below = this.props.stage.space.listSurfaces(x, z).filter((surface) => surface.y <= y + POINT_SLACK_MM).map((surface) => surface.y);
    return [x, below.length ? Math.round(Math.max(...below)) : y, z];
  };

  /// Чого сервер не дозволить, про те кажемо ще до кидка. Майстрові перешкода на лінії — лише застереження.
  private findTrouble(cast: AreaCast, volume: SpellVolume): Trouble | null {
    const { caster, moving } = this;
    const { zones, turnKey, isGm } = this.props.readScene();
    const { space } = this.props.stage;
    if (!moving && !isZone(cast)) return null;
    if (caster && turnKey !== null && !isGm && turnKey !== caster.key) return stopFor("Зону ставлять і рухають у свій хід");
    if (moving) return stopFor(findMoveObstacle(moving.zone, volume.origin, { space, casterAt: caster?.view.at ?? null, zones: moving.others }));
    if (!caster) return hasRoll(cast, this.listChosen().length) ? null : stopFor(findSheetPersId(cast.roll) === null ? "Спершу торкніться у світі того, хто чаклує" : "Героя з цього листа немає у світі");
    const { ruleset, slug } = readSpell(cast);
    const trouble = slug ? findPlaceTrouble({ ruleset, spell: slug, volume, caster: caster.view }, space, zones) : null;
    return trouble && { text: trouble.text, canIgnore: isGm && trouble.kind === "line" };
  }

  private buildVolume(cast: AreaCast, point: Vec3Mm): SpellVolume {
    const at: Vec3Mm = [Math.round(point[0]), Math.round(point[1] + this.liftMm), Math.round(point[2])];
    if (this.moving) {
      this.isFromCaster = false;
      const { zone } = this.moving;
      return moveZoneTo(zone.volume, findZoneMove(zone)?.path === "ground" ? findZoneGoal(zone, this.dropToGround(at), this.props.stage.space) : at);
    }
    const { ruleset, slug } = readSpell(cast);
    const { isFromCaster, ...form } = findCastShape(ruleset, slug, cast.area);
    this.isFromCaster = isFromCaster;
    const origin = (isFromCaster && this.findChest()) || (slug && isZoneRooted(ruleset, slug) ? this.land(this.dropToGround(at)) : at);
    if (form.shape === "sphere" || form.shape === "cylinder") return { ...form, origin };
    if (!isFromCaster) return { ...form, origin, yaw: this.yaw, pitch: 90 };
    const end = form.shape === "cube" ? at : this.findAxisEnd(at);
    const [dx, dy, dz] = [end[0] - origin[0], end[1] - origin[1], end[2] - origin[2]];
    const flat = Math.hypot(dx, dz);
    const yaw = toDegrees(Math.atan2(dx, dz));
    if (form.shape === "cube") return { ...form, origin: this.caster ? findCubeFace(origin, findActorBody(this.caster.view.size), yaw) : origin, yaw, pitch: 0 };
    return { ...form, origin, yaw, pitch: flat < 1 ? 0 : toDegrees(Math.atan2(dy, flat)) };
  }

  /// Вісь веде в груди тому, хто стоїть у вибраній точці, а над порожньою підлогою — на висоту грудей заклинача: спрямована в підлогу, вона минала б другого в ряду. Власна «Висота» і точка в повітрі лишаються як є.
  private findAxisEnd(at: Vec3Mm): Vec3Mm {
    if (this.liftMm || !this.caster) return at;
    const target = this.findStanding(at);
    if (target) return raiseToChest(target.view.at, target);
    const isOnFloor = this.props.stage.space.listSurfaces(at[0], at[2]).some(({ y }) => Math.abs(y - at[1]) <= POINT_SLACK_MM);
    return isOnFloor ? raiseToChest(at, this.caster) : at;
  }

  private findStanding([x, y, z]: Vec3Mm): CrewActor | null {
    const near = this.props.listActors().flatMap((actor) => {
      const [body, [footX, footY, footZ]] = [findActorBody(actor.view.size), actor.view.at];
      const gap = Math.hypot(x - footX, z - footZ);
      return actor.key !== this.caster?.key && gap <= body.radius && y >= footY - POINT_SLACK_MM && y <= footY + body.height ? [{ actor, gap }] : [];
    });
    return near.sort((left, right) => left.gap - right.gap)[0]?.actor ?? null;
  }

  private findChest = (): Vec3Mm | null => this.caster && raiseToChest(findSpotMm(this.caster), this.caster);

  private findStart = () => (this.moving ? raise(this.moving.zone.volume.origin) : this.findChest());

  /// Зона, що виходить із рук, сама вказує на себе; провідна нитка потрібна лише зоні на відстані.
  private findGuide(volume: SpellVolume, cast: AreaCast): AimGuide {
    const { origin } = volume;
    const from = this.isFromCaster ? null : this.findStart();
    const space = blockRays(this.props.stage.space, this.props.readScene().zones);
    const farFeet = cast.roll.range?.normalFeet;
    const isTooFar = this.trouble !== null || (from !== null && !!farFeet && findDistanceMm(from, origin) > toMm(farFeet));
    return { from, groundY: from && this.point ? this.point[1] / 1000 : null, isTroubled: from !== null && (isTooFar || !space.isRayClear(from, raise(origin), BLOCKS_EFFECT)) };
  }

  private describe(cast: AreaCast, volume: SpellVolume): AimCard {
    const { area, roll } = cast;
    const { wall } = this;
    const save = findPressedTargetSave(roll);
    const start = this.findStart();
    return {
      name: area.name,
      targets: this.targets.map(({ key, person }) => ({ key, name: person.name, tone: person.tone, isSkipped: this.skipped.has(key) })),
      save: save ? describeTargetSave(save) : null,
      canTurn: volume.shape === "cube" && !this.isFromCaster && !this.moving,
      heightMm: this.liftMm,
      distanceMm: start && !this.isFromCaster ? findDistanceMm(start, volume.origin) : null,
      moveFeet: (this.moving && findZoneMove(this.moving.zone)?.feet) ?? null,
      isPlaced: wall ? wall.isReady() : this.isPlaced,
      obstacle: this.trouble && !this.trouble.canIgnore ? this.trouble.text : null,
      warning: this.trouble?.canIgnore ? this.trouble.text : null,
      wall: wall && { forms: wall.forms.map(({ key, name }) => ({ key, name })), formKey: wall.form.key, isRound: Boolean(wall.form.bend), points: wall.points.length, leftMm: wall.findLeftMm(), sides: wall.listSides(), sideKey: wall.activeSide },
    };
  }
}

/// Хмару, яку жене геть від заклинача, одразу показуємо на крок далі: це єдиний її шлях.
function findFirstStep(zone: ZoneView, caster: CrewActor | null): Vec3Mm {
  const { origin } = zone.volume;
  const move = findZoneMove(zone);
  if (move?.path !== "away" || !caster) return origin;
  const [dx, dz] = [origin[0] - caster.view.at[0], origin[2] - caster.view.at[2]];
  const flat = Math.hypot(dx, dz);
  return flat ? [Math.round(origin[0] + (dx / flat) * toMm(move.feet)), origin[1], Math.round(origin[2] + (dz / flat) * toMm(move.feet))] : origin;
}

const raiseToChest = ([x, y, z]: Vec3Mm, { view }: CrewActor): Vec3Mm => [x, Math.round(y + findActorBody(view.size).height * CHEST_SHARE), z];

const stopFor = (text: string | null): Trouble | null => (text === null ? null : { text, canIgnore: false });

function readSpell({ roll }: AreaCast): { ruleset: Ruleset; slug: string | null } {
  const spell = roll.targetSave?.spell ?? roll.spell;
  return { ruleset: spell?.ruleset ?? "RULES_2014", slug: spell ? toEntitySlug(spell.engName) : null };
}

function isZone(cast: AreaCast): boolean {
  const { ruleset, slug } = readSpell(cast);
  return slug !== null && findZoneRule(ruleset, slug) !== null;
}

/// Ряткидок без жодної цілі кинути нікому, але зона однаково стає.
const hasRoll = ({ roll }: AreaCast, targets: number) => roll.actions.some((action) => findGameRollKind(action) === "damage") || (targets > 0 && (roll.targetSave !== undefined || roll.actions.length > 0));

/// Точка на підлозі сама лежить у суцільному, тож промінь міряється трохи над нею.
const raise = ([x, y, z]: Vec3Mm): Vec3Mm => [x, y + 60, z];
const toDegrees = (radians: number) => Math.round((radians * 1800) / Math.PI) / 10;
