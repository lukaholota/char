import { Color, Vector3, type Data3DTexture } from "three";
import { chooseShownAuras, findSustainedLook, type SustainedLook } from "@/rules/world3d/spells/sustained-looks";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { createDice } from "../mesh-writer";
import { ReachMap } from "../spell-field";
import type { CrewActor } from "../actors/actor-crew";
import { EffectClock } from "./effect-clock";
import type { SustainedAura } from "./effect-cue";
import { findChest } from "./find-chest";
import { EffectSpirits } from "./effect-spirits";
import type { EffectBase } from "./effect-stage";
import { EffectWashes } from "./effect-washes";
import type { SceneDepth } from "./scene-depth";
import { SpiritRiders } from "./spirit-riders";

const LIMITS = { high: 6, light: 2 };
const SPIRITS_EACH = 7;
const RISE_SECONDS = 0.7;
const LEAVE_SECONDS = 1.2;
const MEASURE_STEP = 0.35;
/// Довше за будь-яку сесію, а шейдер ще має чим лічити.
const ALWAYS = 1e6;

type Wanted = SustainedAura & { id: string; isStanding: boolean; delay: number };
type Shown = { id: string; key: string; spell: string; slot: number; look: SustainedLook; volume: SpellVolume; reach: ReachMap; riders: SpiritRiders | null; at: Vector3; measuredAt: Vector3; space: object; hold: number; bornAt: number; isLeaving: boolean };

/// Аури, що стоять, доки триває стан персонажа. Мають власні годинник і запаси: разовий показ їх не зрушить і не зітре.
export class SustainedAuras {
  private readonly clock = new EffectClock();
  private readonly washes: EffectWashes;
  private readonly spirits: EffectSpirits;
  private readonly limit: number;
  private readonly isStill: boolean;
  private wanted: Wanted[] = [];
  private shown: Shown[] = [];
  private asked: readonly SustainedAura[] | null = null;
  private isFirst = true;

  constructor(private readonly base: EffectBase, depth: SceneDepth, noise: Data3DTexture) {
    const isLight = base.quality === "light";
    this.limit = LIMITS[isLight ? "light" : "high"];
    this.isStill = isLight || base.isCalm;
    this.washes = new EffectWashes(base.stage.shared, this.clock, depth, noise, base.isCalm, this.limit);
    this.spirits = new EffectSpirits(base.stage.shared.uDaylight, this.clock, noise, this.isStill, this.limit * SPIRITS_EACH);
  }

  get meshes() {
    return [...this.washes.meshes, ...this.spirits.meshes];
  }

  get isShown() {
    return this.shown.length > 0;
  }

  /// Чинне при вході або разом із появою фігури вже стоїть; нове підіймається, а після власного показу — йому на зміну.
  sustain(auras: readonly SustainedAura[], findDelay: (aura: SustainedAura) => number) {
    if (auras === this.asked) return;
    this.asked = auras;
    const before = new Map(this.wanted.map((aura) => [aura.id, aura]));
    const next = chooseShownAuras(auras, this.limit).map((aura) => ({ ...aura, id: [aura.key, aura.ruleset, aura.spell, aura.choice].filter(Boolean).join("|") }));
    const isSame = next.length === before.size && next.every(({ id }) => before.has(id));
    this.wanted = next.map((aura) => {
      return before.get(aura.id) ?? { ...aura, isStanding: this.isFirst || !this.base.crew.find(aura.key), delay: findDelay(aura) };
    });
    this.isFirst = false;
    if (isSame) return;
    this.raiseMissing();
    this.base.wake();
  }

  has = (key: string, spell: string | null) => this.shown.some((aura) => aura.key === key && aura.spell === spell && !aura.isLeaving);

  update(seconds: number): boolean {
    if (!this.shown.length && !this.wanted.length) return false;
    this.clock.now.value += seconds;
    const isChanging = this.raiseMissing();
    this.shown.forEach((aura) => { aura.isLeaving = this.dismiss(aura); });
    const moving = this.shown.map((aura) => this.step(aura, seconds)).some(Boolean);
    this.shown = this.shown.filter((aura) => !(aura.isLeaving && aura.hold <= 0) || this.drop(aura));
    if (!this.shown.length) this.rest();
    return isChanging || moving || (!this.isStill && this.shown.some(({ riders }) => riders));
  }

  clear() {
    this.shown.forEach((aura) => this.drop(aura));
    [this.shown, this.wanted, this.asked, this.isFirst] = [[], [], null, true];
    this.rest();
  }

  dispose() {
    this.clear();
    this.washes.dispose();
    this.spirits.dispose();
  }

  private raiseMissing(): boolean {
    let hasRaised = false;
    for (const wanted of this.wanted) {
      if (this.shown.some(({ id }) => id === wanted.id)) continue;
      const actor = this.base.crew.find(wanted.key);
      const slot = Array.from({ length: this.limit }, (_, index) => index).find((index) => !this.shown.some((aura) => aura.slot === index));
      if (!actor) wanted.isStanding = true;
      if (!actor || slot === undefined) continue;
      this.shown.push(this.raise(wanted, actor, slot));
      hasRaised = true;
    }
    if (hasRaised) this.spirits.flush();
    return hasRaised;
  }

  private raise({ id, key, spell, choice, ruleset, isStanding, delay }: Wanted, actor: CrewActor, slot: number): Shown {
    const look = findSustainedLook(ruleset, spell, choice)!;
    const { space } = this.base.stage;
    const at = findChest(actor);
    const volume: SpellVolume = { ...look.form, origin: toMillimeters(at) };
    const reach = new ReachMap(64, 32);
    reach.measure(space, volume);
    const now = this.clock.now.value;
    const bornAt = isStanding ? now - 10 : now + delay;
    const dice = createDice(slot + 1);
    this.washes.show({ look: "light", at, volume, meters: 0, reach: reach.texture, palette: look.palette, bornAt: bornAt - 1, lasts: ALWAYS, seed: dice.roll(), opens: 0.45, hold: isStanding ? 1 : 0 });
    const riders = look.spirits ? new SpiritRiders(this.spirits, {
      feet: actor.spot, radius: look.form.sizeFeet * 0.3048, count: Math.min(SPIRITS_EACH, look.spirits), bornAt, staggers: 0, lasts: ALWAYS, roll: dice.roll,
      core: new Color(look.palette.core), edge: new Color(look.palette.edge), isStill: this.isStill, slot: slot * SPIRITS_EACH, isFell: look.isFell,
    }) : null;
    riders?.keepClear(reach, bornAt);
    return { id, key, spell, slot, look, volume, reach, riders, at, measuredAt: at.clone(), space, hold: isStanding ? 1 : 0, bornAt, isLeaving: false };
  }

  private dismiss(aura: Shown): boolean {
    const isWanted = this.wanted.some(({ id }) => id === aura.id);
    if (!isWanted && !aura.isLeaving) aura.riders?.leave(this.clock.now.value, LEAVE_SECONDS);
    return aura.isLeaving || !isWanted;
  }

  /// true — аура саме зʼявляється, спадає чи йде за героєм.
  private step(aura: Shown, seconds: number): boolean {
    const now = this.clock.now.value;
    const actor = this.base.crew.find(aura.key);
    if (!actor) [aura.isLeaving, aura.hold] = [true, 0];
    const before = aura.hold;
    if (aura.isLeaving) aura.hold = Math.max(0, aura.hold - seconds / LEAVE_SECONDS);
    else if (now >= aura.bornAt) aura.hold = Math.min(1, aura.hold + seconds / RISE_SECONDS);
    this.washes.hold(aura.reach.texture, aura.hold);
    const hasMoved = actor !== null && this.follow(aura, actor);
    if (aura.riders && !aura.isLeaving && (hasMoved || !this.isStill)) aura.riders.keepClear(aura.reach, now);
    return hasMoved || aura.isLeaving || aura.hold !== before || now < aura.bornAt;
  }

  /// Стіни міряються знову на ходу й коли змінився сам світ: відчинені двері пускають світло далі.
  private follow(aura: Shown, actor: CrewActor): boolean {
    const at = findChest(actor);
    const { space } = this.base.stage;
    const hasMoved = at.distanceToSquared(aura.at) > 1e-6;
    if (hasMoved) {
      aura.at.copy(at);
      aura.riders?.moveTo(actor.spot);
      this.washes.move(aura.reach.texture, at, aura.reach.texture);
    }
    const isOff = aura.measuredAt.distanceTo(at) > (hasMoved ? MEASURE_STEP : 0.01);
    if (!isOff && aura.space === space) return hasMoved;
    aura.reach.measure(space, aura.volume, toMillimeters(at));
    aura.measuredAt.copy(at);
    aura.space = space;
    return true;
  }

  private drop(aura: Shown): false {
    aura.riders?.leave(this.clock.now.value, 0);
    this.washes.hide(aura.reach.texture);
    aura.reach.dispose();
    return false;
  }

  private rest() {
    this.washes.clear();
    this.spirits.clear();
    this.clock.reset();
  }
}

const toMillimeters = ({ x, y, z }: Vector3): [number, number, number] => [x * 1000, y * 1000, z * 1000];
