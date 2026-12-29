import { Color, type Vector3 } from "three";
import { chooseShownZones, isZoneOpaque, type StandingZone, type ZoneLook } from "@/rules/world3d/spells/zone-looks";
import { ReachMap, toMeters } from "../spell-field";
import { SEE_THROUGH } from "./cloud-edge";
import { EffectClock } from "./effect-clock";
import { EffectClouds } from "./effect-clouds";
import type { EffectCue, EffectTiming } from "./effect-cue";
import { EffectRibbons } from "./effect-ribbons";
import type { EffectStage } from "./effect-stage";
import { EffectWashes } from "./effect-washes";
import { layStrands } from "./stage-circles";

const LIMITS = { high: { zones: 8, clouds: 4 }, light: { zones: 4, clouds: 2 } };
const STRANDS_EACH = 240;
const RISE_SECONDS = 0.7;
const LEAVE_SECONDS = 1.2;
const OPENS_SECONDS = 0.9;
const MEASURE_STEP = 0.35;
/// Молодша за це зона щойно зʼявилася; старшу гравець застає вже чинною.
const FRESH_MS = 6000;
/// Стільки нова зона чекає на показ свого накладання: рядок приходить раніше, ніж заклинач махне рукою.
const CAST_WAIT_SECONDS = 1.5;
const HANDOVER_SECONDS = 1;
const SAME_PLACE_METERS = 1.5;
/// Шов тане на останніх 45 % свого віку: так само мусить танути й той, що досі не мав кінця.
const STRAND_FADE_FROM = 0.55;
/// Довше за будь-яку сесію, а шейдер ще має чим лічити.
const ALWAYS = 1e6;

type Zone = StandingZone & { look: ZoneLook };
type Shown = { zone: Zone; key: string; slot: number; reach: ReachMap; at: Vector3; measuredAt: Vector3; space: object; strands: number[]; hold: number; startsAt: number; isLeaving: boolean };
type Cast = Pick<EffectCue, "spell" | "volume">;

/// Зони, що стоять, доки їх тримає сервер. Власні годинник і запаси: разовий показ їх не зрушить і не зітре.
export class StandingZones {
  private readonly clock = new EffectClock();
  private readonly clouds: EffectClouds;
  private readonly washes: EffectWashes;
  private readonly ribbons: EffectRibbons;
  private readonly limits: typeof LIMITS.high;
  private readonly isStill: boolean;
  private shown: Shown[] = [];
  private asked: readonly StandingZone[] | null = null;
  private isCrowded = false;
  private lastCast: { cast: Cast; endsAt: number } | null = null;

  constructor(private readonly stage: EffectStage) {
    const { base, depth, noise } = stage;
    const isLight = base.quality === "light";
    this.limits = LIMITS[isLight ? "light" : "high"];
    this.isStill = isLight || base.isCalm;
    /// Поки одна зона тане, інша вже стає на її місце.
    this.clouds = new EffectClouds(base.stage.shared, this.clock, depth, noise, { isLight, isCalm: base.isCalm }, this.limits.clouds + 1);
    this.washes = new EffectWashes(base.stage.shared, this.clock, depth, noise, base.isCalm, this.limits.zones + 1);
    this.ribbons = new EffectRibbons(base.stage.shared.uDaylight, this.clock, depth, base.isCalm, (this.limits.zones + 1) * STRANDS_EACH);
  }

  get meshes() {
    return [...this.clouds.meshes, ...this.washes.meshes, ...this.ribbons.meshes];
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
    let isChanged = false;
    this.isCrowded = false;
    for (const shown of this.shown) {
      const zone = wanted.get(shown.key);
      if (shown.isLeaving) continue;
      if (!zone) this.dismiss(shown);
      else if (this.moveTo(shown, zone)) wanted.delete(shown.key);
      else { wanted.delete(shown.key); continue; }
      isChanged = true;
    }
    for (const [key, zone] of wanted) isChanged = this.raise(key, zone, isFirst || zone.ageMs > FRESH_MS || this.shown.some((shown) => shown.zone.id === zone.id)) || isChanged;
    if (isChanged) this.stage.base.wake();
  }

  has = (cast: Cast) => this.findCastZones(cast).length > 0;

  /// Накладання дійшло до діла: нова зона постає в мить удару, а без неї самої — на зміну показові.
  meetCast(cast: Cast, { impact, end }: EffectTiming) {
    const now = this.clock.now.value;
    if (cast.volume) this.lastCast = { cast, endsAt: now + end };
    this.findCastZones(cast).filter(({ hold }) => hold === 0).forEach((shown) => this.open(shown, now + impact, true));
  }

  /// Скасований каст зони не поставить: чекати його кінця нічого.
  forgetCast(cast: Cast) {
    if (this.lastCast?.cast === cast) this.lastCast = null;
  }

  update(seconds: number): boolean {
    if (!this.shown.length && !this.lastCast) return false;
    this.clock.now.value += seconds;
    if (this.lastCast && this.lastCast.endsAt < this.clock.now.value) this.lastCast = null;
    const isChanging = this.shown.map((shown) => this.step(shown, seconds)).some(Boolean);
    [this.washes, this.clouds].forEach((layer) => layer.coat(this.stage.base.crew.list()));
    this.shown = this.shown.filter((shown) => !(shown.isLeaving && shown.hold <= 0) || this.drop(shown));
    if (this.isCrowded && this.asked && this.shown.length <= this.limits.zones) this.stand([...this.asked]);
    if (!this.shown.length && !this.lastCast) this.rest();
    return isChanging || (!this.isStill && this.shown.some(({ zone }) => zone.look.cloud));
  }

  clear() {
    this.shown.forEach((shown) => this.drop(shown));
    [this.shown, this.asked, this.lastCast] = [[], null, null];
    this.rest();
  }

  dispose() {
    this.clear();
    [this.clouds, this.washes, this.ribbons].forEach((layer) => layer.dispose());
  }

  private findCastZones({ spell, volume }: Cast): Shown[] {
    return volume ? this.shown.filter(({ zone, at, isLeaving }) => !isLeaving && zone.spell === spell && at.distanceTo(toMeters(volume.origin)) < SAME_PLACE_METERS) : [];
  }

  private raise(key: string, zone: Zone, isStanding: boolean): boolean {
    const slot = Array.from({ length: this.limits.zones + 1 }, (_, index) => index).find((index) => !this.shown.some((shown) => shown.slot === index));
    /// Місце звільниться, коли дотане попередня.
    if (slot === undefined) {
      this.isCrowded = true;
      return false;
    }
    const { space } = this.stage.base.stage;
    const at = toMeters(zone.volume.origin);
    const reach = new ReachMap(64, 32);
    reach.measure(space, zone.volume);
    const shown: Shown = { zone, key, slot, reach, at, measuredAt: at.clone(), space, strands: [], hold: isStanding ? 1 : 0, startsAt: 0, isLeaving: false };
    this.shown.push(shown);
    const now = this.clock.now.value;
    const cast = this.lastCast?.cast;
    const isAfterCast = cast?.volume && cast.spell === zone.spell && at.distanceTo(toMeters(cast.volume.origin)) < SAME_PLACE_METERS;
    if (isStanding) this.open(shown, now, false);
    else if (isAfterCast) this.open(shown, Math.max(now, this.lastCast!.endsAt - HANDOVER_SECONDS), false);
    else this.open(shown, now + CAST_WAIT_SECONDS, true);
    return true;
  }

  /// isGrowing — розходиться від середини; інакше вже розійшлася й лише проступає.
  private open(shown: Shown, startsAt: number, isGrowing: boolean) {
    const { zone, reach, at, slot } = shown;
    const { volume, look: { palette, cloud, wash, strands } } = zone;
    shown.startsAt = startsAt;
    this.washes.hide(reach.texture);
    this.clouds.hide(reach.texture);
    const bornAt = startsAt - (isGrowing ? 0 : 10);
    const common = { at, volume, meters: 0, hold: shown.hold, reach: reach.texture, palette, bornAt, lasts: ALWAYS, opens: OPENS_SECONDS, seed: slot + 0.37 };
    if (wash) this.washes.show({ ...common, look: wash });
    if (cloud) this.clouds.show({ ...common, look: cloud.look, strength: cloud.strength, hold: null, swirl: 0, drift: cloud.drift, most: isZoneOpaque(zone) ? 1 : SEE_THROUGH });
    this.clouds.hold(reach.texture, shown.hold);
    if (!strands) return;
    const colors = { core: new Color(palette.core), body: new Color(palette.body), edge: new Color(palette.edge), dark: new Color(palette.dark) };
    const { base } = this.stage;
    shown.strands = layStrands({ base, ribbons: this.ribbons, findFloor: (point) => this.stage.findFloor(point) }, { volume, reach, center: at, colors }, strands, { bornAt, lasts: ALWAYS, firstSlot: slot * STRANDS_EACH });
    this.ribbons.flush();
  }

  private dismiss(shown: Shown) {
    shown.isLeaving = true;
    const lasts = LEAVE_SECONDS / (1 - STRAND_FADE_FROM);
    shown.strands.forEach((index) => this.ribbons.move(index, "iTime", this.clock.now.value - lasts * STRAND_FADE_FROM, 0.1, lasts));
  }

  /// true — зона ще зʼявляється, тане або світ довкола неї змінився.
  private step(shown: Shown, seconds: number): boolean {
    const now = this.clock.now.value;
    const before = shown.hold;
    if (shown.isLeaving) shown.hold = Math.max(0, shown.hold - seconds / LEAVE_SECONDS);
    else if (now >= shown.startsAt) shown.hold = Math.min(1, shown.hold + seconds / RISE_SECONDS);
    this.washes.hold(shown.reach.texture, shown.hold);
    this.clouds.hold(shown.reach.texture, shown.hold);
    return this.measure(shown, 0) || shown.isLeaving || shown.hold !== before || now < shown.startsAt + OPENS_SECONDS;
  }

  private moveTo(shown: Shown, zone: Zone): boolean {
    const at = toMeters(zone.volume.origin);
    shown.zone = zone;
    if (at.distanceToSquared(shown.at) < 1e-6) return false;
    shown.at.copy(at);
    this.washes.move(shown.reach.texture, at, shown.reach.texture);
    this.clouds.move(shown.reach.texture, at);
    this.measure(shown, MEASURE_STEP);
    return true;
  }

  /// Стіни міряються знову на ходу й коли змінився сам світ: відчинені двері пускають туман далі.
  private measure(shown: Shown, slack: number): boolean {
    const { space } = this.stage.base.stage;
    if (shown.space === space && shown.measuredAt.distanceTo(shown.at) <= slack) return false;
    shown.reach.measure(space, shown.zone.volume);
    shown.measuredAt.copy(shown.at);
    shown.space = space;
    return true;
  }

  private drop(shown: Shown): false {
    this.washes.hide(shown.reach.texture);
    this.clouds.hide(shown.reach.texture);
    shown.strands.forEach((index) => this.ribbons.move(index, "iTime", 0, 0, 0));
    shown.reach.dispose();
    return false;
  }

  private rest() {
    [this.clouds, this.washes, this.ribbons].forEach((layer) => layer.clear());
    this.clock.reset();
  }
}

/// Нитки вросли в землю, тож пересунуті ростуть наново; решта йде слідом. Інша форма чи показ — уже інша зона.
function buildKey({ id, spell, choice, ruleset, volume, look }: Zone): string {
  const [x, y, z] = volume.origin;
  const points = volume.points?.map(([px, py, pz]) => [px - x, py - y, pz - z]);
  return JSON.stringify([id, spell, choice, ruleset, look.cloud !== null, { ...volume, points, origin: look.strands ? volume.origin : null }]);
}
