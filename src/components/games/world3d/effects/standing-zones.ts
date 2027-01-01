import { Vector3 } from "three";
import { chooseSteps } from "@/rules/world3d/spells/find-presentation";
import { chooseShownZones, isZoneOpaque, type StandingZone, type ZoneLook } from "@/rules/world3d/spells/zone-looks";
import { findDirection } from "@/rules/world3d/volumes";
import { createDice } from "../mesh-writer";
import { toMeters, type ReachMap } from "../spell-field";
import type { EffectCue, EffectRun } from "./effect-cue";
import { findVolumeCenter, readColors, type EffectShow, type EffectStage } from "./effect-stage";
import { stageStep } from "./stage-steps";

const LIMITS = { high: { zones: 8, clouds: 4, isLight: false }, light: { zones: 4, clouds: 2, isLight: true } };
const MEASURE_STEP = 0.35;
/// Молодша за це зона щойно зʼявилася; старшу гравець застає вже чинною.
const FRESH_MS = 6000;
/// Стільки нова зона чекає на показ свого накладання: рядок приходить раніше, ніж заклинач махне рукою.
const CAST_WAIT_SECONDS = 1.5;
/// Стільки після удару речі накладання ще цілі; пізніше зона постає своїми.
const ADOPT_SECONDS = 2.2;
const SAME_PLACE_METERS = 1.5;
/// Чинна при вході зона вже все розкрила.
const SETTLED_SECONDS = 10;
const RISE_SECONDS = 4;
/// Вал іде впоперек своєї стіни; звідки його кликали, пізній гість не знає.
const WALL_AWAY = 3;

type Zone = StandingZone & { look: ZoneLook };
type Cast = Pick<EffectCue, "spell" | "volume">;
/// lasting — господар тих кроків накладання, що лишаються стояти.
export type StagedCast = EffectRun & { lasting: number | null; reach: ReachMap | null };
type Shown = { zone: Zone; key: string; owner: number | null; waited: number; startAt: number; at: Vector3; measuredAt: Vector3; space: object; reach: ReachMap | null };

/// Зони, що стоять, доки їх тримає сервер: ті самі речі, що лишило накладання, лише без кінця.
export class StandingZones {
  private readonly limits: typeof LIMITS.high;
  private shown: Shown[] = [];
  private asked: readonly StandingZone[] | null = null;
  private lastCast: { cast: Cast; run: StagedCast; age: number } | null = null;

  constructor(private readonly stage: EffectStage) {
    this.limits = LIMITS[stage.base.quality === "light" ? "light" : "high"];
  }

  get isShown() {
    return this.shown.length > 0;
  }

  /// Чинне при вході вже стоїть, нове підіймається, пересунуте йде слідом, а чого в переліку немає — тане.
  stand(zones: readonly StandingZone[]) {
    if (zones === this.asked) return;
    const isFirst = this.asked === null;
    this.asked = zones;
    const wanted = new Map(chooseShownZones(zones, this.limits).map((zone) => [buildKey(zone), zone]));
    const known = new Set(this.shown.map(({ zone }) => zone.id));
    let isChanged = false;
    this.shown = this.shown.filter((shown) => {
      const zone = wanted.get(shown.key);
      wanted.delete(shown.key);
      if (zone) isChanged = this.moveTo(shown, zone) || isChanged;
      else if (shown.owner !== null) this.stage.leave(shown.owner);
      isChanged ||= !zone;
      return zone;
    });
    wanted.forEach((zone, key) => this.raise(key, zone, isFirst || zone.ageMs > FRESH_MS || known.has(zone.id)));
    if (isChanged || wanted.size) this.stage.base.wake();
  }

  /// Зона вже показує себе сама: друге накладання того самого не малює її вдруге.
  has = (cast: Cast) => this.shown.some((shown) => shown.owner !== null && isCastOf(shown, cast));

  /// Нова зона забирає речі свого накладання й лишається ними стояти.
  meetCast(cast: Cast, run: StagedCast) {
    if (!cast.volume) return;
    this.lastCast = { cast, run, age: 0 };
    this.shown.filter((shown) => shown.owner === null && isCastOf(shown, cast)).forEach((shown) => this.adopt(shown));
  }

  /// Накладання скасували до удару, а зона є: вона постає сама.
  forgetCast(run: StagedCast) {
    if (this.lastCast?.run !== run) return;
    const { age } = this.lastCast;
    this.lastCast = null;
    this.shown.filter(({ owner }) => owner !== null && owner === run.lasting && age < run.impact).forEach((shown) => {
      this.stage.cancel(run.lasting!);
      this.place(shown, false);
    });
  }

  /// true — зона ще чекає або світ довкола неї змінився.
  update(seconds: number): boolean {
    if (this.lastCast && (this.lastCast.age += seconds) > this.lastCast.run.impact + ADOPT_SECONDS) this.lastCast = null;
    return this.shown.map((shown) => (shown.owner === null ? this.wait(shown, seconds) : this.measure(shown, 0))).some(Boolean);
  }

  clear() {
    this.shown.forEach(({ owner }) => { if (owner !== null) this.stage.cancel(owner); });
    [this.shown, this.asked, this.lastCast] = [[], null, null];
  }

  private raise(key: string, zone: Zone, isSettled: boolean) {
    const at = toMeters(zone.volume.origin);
    const shown: Shown = { zone, key, owner: null, waited: 0, startAt: 0, at, measuredAt: at.clone(), space: this.stage.base.stage.space, reach: null };
    this.shown.push(shown);
    if (isSettled) this.place(shown, true);
    else if (this.lastCast && isCastOf(shown, this.lastCast.cast)) this.adopt(shown);
  }

  private wait(shown: Shown, seconds: number): boolean {
    shown.waited += seconds;
    if (shown.waited > CAST_WAIT_SECONDS) this.place(shown, false);
    return true;
  }

  private adopt(shown: Shown) {
    const { run, age } = this.lastCast!;
    const delay = Math.max(0, run.impact - age);
    /// Зайва понад міру показує саму межу, а друга така сама не має чого забирати.
    if (run.lasting === null || shown.zone.look.isReduced || this.stage.isHeld(run.lasting)) return this.place(shown, false, delay);
    [shown.owner, shown.reach, shown.startAt] = [run.lasting, run.reach, this.stage.clock.now.value + delay];
    this.stage.stageFor(run.lasting, () => this.putSteps(shown, shown.zone.look.added));
    this.hold(shown, false);
    this.stage.flush();
  }

  private place(shown: Shown, isSettled: boolean, delay = 0) {
    const { stage } = this;
    const now = stage.clock.now.value;
    shown.startAt = isSettled ? now - SETTLED_SECONDS : now + delay;
    this.putWhole(shown, isSettled);
    if (!isSettled) stage.clock.keepUntil(shown.startAt + RISE_SECONDS);
  }

  private putWhole(shown: Shown, isSettled: boolean) {
    const { zone: { volume, look }, at } = shown;
    shown.reach = this.stage.measureReach(volume, Infinity);
    shown.measuredAt.copy(at);
    shown.owner = this.stage.stageShow(() => this.putSteps(shown, [...look.steps, ...look.added]));
    this.hold(shown, isSettled);
    this.stage.flush();
  }

  private hold({ owner, reach, zone }: Shown, isSettled: boolean) {
    this.stage.hold(owner!, { isSettled, isSeeThrough: !isZoneOpaque(zone), reach });
  }

  private putSteps(shown: Shown, steps: ZoneLook["steps"]) {
    const { stage } = this;
    const { quality, isCalm } = stage.base;
    const show = buildShow(shown, isCalm);
    chooseSteps({ ...shown.zone.look, steps }, quality === "light", isCalm).forEach((step) => stageStep(stage, show, step));
  }

  /// Хмара й слід ідуть слідом, а те, що вросло в землю, постає на новому місці.
  private moveTo(shown: Shown, zone: Zone): boolean {
    const at = toMeters(zone.volume.origin);
    const way = at.clone().sub(shown.at);
    shown.zone = zone;
    if (way.lengthSq() < 1e-6) return false;
    if (shown.owner === null) shown.at.copy(at);
    else if (canSlide(zone)) {
      shown.at.copy(at);
      this.stage.shift(shown.owner, way);
      this.measure(shown, MEASURE_STEP);
    } else if (way.length() > MEASURE_STEP) {
      shown.at.copy(at);
      this.stage.cancel(shown.owner);
      this.putWhole(shown, true);
    }
    return true;
  }

  /// Стіни міряються знову на ходу й коли змінився сам світ: відчинені двері пускають туман далі.
  private measure(shown: Shown, slack: number): boolean {
    const { space } = this.stage.base.stage;
    if (shown.space === space && shown.measuredAt.distanceTo(shown.at) <= slack) return false;
    shown.reach?.measure(space, shown.zone.volume);
    shown.measuredAt.copy(shown.at);
    shown.space = space;
    return true;
  }
}

const isCastOf = ({ zone, at }: Shown, { spell, volume }: Cast) => volume !== null && zone.spell === spell && at.distanceTo(toMeters(volume.origin)) < SAME_PLACE_METERS;

const canSlide = ({ volume, look }: Zone) => volume.shape !== "wall" && [...look.steps, ...look.added].every((step) => step.kind === "wash" || (step.kind === "cloud" && step.look !== "funnel"));

/// Показ без заклинача: зона стоїть там, де стоїть, і щоразу складається однаково.
function buildShow({ zone, startAt, reach }: Shown, isCalm: boolean): EffectShow {
  const { volume, spell, ruleset, choice, look: { palette } } = zone;
  const center = findVolumeCenter(volume);
  const towards = findFacing(volume);
  const origin = volume.points ? center.clone().addScaledVector(towards, -WALL_AWAY) : center.clone();
  const seed = (zone.id * 7919) % 100_003 || 1;
  return {
    cue: { ruleset, spell, choice: choice ?? undefined, damageType: null, from: null, to: center, volume, targets: [], seed },
    schedule: { flightAt: 0, impacts: [0], impact: 0, end: RISE_SECONDS * 1000 }, startAt, from: center, findPalm: () => center, findNearby: () => [], origin, towards, center, volume, reach, marks: [],
    palette, colors: readColors(palette), roll: createDice(seed).roll, isCalm,
  };
}

function findFacing({ points, yaw }: Zone["volume"]): Vector3 {
  if (!points || points.length < 2) return new Vector3(...findDirection(yaw, 0));
  const way = toMeters(points[points.length - 1]).sub(toMeters(points[0]));
  return way.lengthSq() < 1e-6 ? new Vector3(0, 0, 1) : new Vector3(-way.z, 0, way.x).normalize();
}

/// Інша форма, вибір чи міра показу — уже інша зона; саме місце зони її не міняє.
function buildKey({ id, spell, choice, ruleset, volume, look }: Zone): string {
  const [x, y, z] = volume.origin;
  const points = volume.points?.map(([px, py, pz]) => [px - x, py - y, pz - z]);
  return JSON.stringify([id, spell, choice, ruleset, look.isReduced, { ...volume, points, origin: null }]);
}
