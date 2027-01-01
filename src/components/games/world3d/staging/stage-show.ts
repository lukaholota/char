import { Vector3 } from "three";
import { toEntitySlug } from "@/lib/slug-utils";
import { diceService } from "@/lib/components/dice/diceService";
import { findStrikeAct, type Beat, type BeatTarget } from "@/rules/world3d/combat/beats";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { Ruleset } from "@/rules/types";
import { findActorBody, findSizeRank } from "@/rules/world3d/actor-body";
import type { CrewActor } from "../actors/actor-crew";
import type { ActName } from "../motion/hero-acts";
import type { EffectCue, EffectPlayer } from "../effects/effect-cue";
import { findAimSpot, findChest } from "../effects/find-chest";
import type { WorldContext } from "../session/world-extension";
import { readCameraShake } from "../../world-client";
import { ALL_IMPACT_LAYERS, applyImpact, findImpact, type ImpactFacts } from "./apply-impact";
import type { FloatText } from "./float-text";

export type Aimed = { target: BeatTarget; actor: CrewActor };
export type Plan = { beat: Beat; attacker: CrewActor | null; aimed: Aimed[]; ruleset: Ruleset; isFollowUp: boolean; isAddedStrike: boolean; hasFlinched: boolean };

const HEAD_GAP = 0.45;
/// Один повільний кадр: захист, якому бракує лише його, рушає разом із замахом.
const GUARD_LEAD_SECONDS = 0.034;
/// Ближче — удар зброєю в руці, далі — кидок чи постріл.
const CLOSE_GAP_METERS = 3.2;
/// Кулак чи власний щит зустрічає щит цілі раніше за тулуб, інакше проходить крізь нього: у бойовій стійці це 0,52 м, у захисті, коли щит виставлено вперед, 0,64. У радіусах, бо крок рахується від них.
const SHIELD_RADIUS = { stance: 1.3, block: 1.6 };
const LONGEST_SECONDS = 6;

/// Один показ від замаху до наслідку. Стан цілей тримається до миті дотику.
export class StageShow {
  private seconds = 0;
  private readonly cue: EffectCue;
  private readonly effectAt: number;
  private readonly impact: number;
  private readonly sounds: ReturnType<EffectPlayer["prepare"]>["sounds"];
  private strikeAt = LONGEST_SECONDS;
  private hasFlown = false;
  private readonly defended = new Set<Aimed>();
  private cancels: readonly (() => void)[] = [];
  private waiting: readonly Aimed[];
  private lags = new Map<string, number>();
  hasStruck = false;

  constructor(private readonly context: WorldContext, private readonly floats: FloatText, readonly plan: Plan) {
    this.cue = buildCue(plan);
    this.waiting = plan.aimed;
    const contact = this.swing();
    const { windup, impact, sounds } = context.effects.prepare(this.cue);
    this.effectAt = Math.max(0, contact - windup);
    this.impact = impact;
    this.sounds = keepWeaponSounds(plan, this.cue, sounds);
    this.defend();
  }

  /// false — наслідок уже показано, черга може йти далі.
  update(seconds: number): boolean {
    this.seconds += seconds;
    if (!this.hasFlown && this.seconds >= this.effectAt) this.release();
    if (!this.hasStruck) this.defend();
    if (!this.hasStruck && this.seconds >= this.strikeAt) this.strike();
    return !this.hasStruck;
  }

  /// Скасований кидок: слід і звук саме цього показу зникають, хіти показуємо такими, які вони тепер у кімнаті.
  cancel() {
    this.cancels.forEach((cancel) => cancel());
    if (!this.hasStruck) this.letGo();
  }

  letGo() {
    this.hasStruck = true;
    this.plan.aimed.forEach(({ actor }) => this.context.crew.release(actor.key));
  }

  private swing(): number {
    const { attacker, isFollowUp, isAddedStrike, beat, aimed } = this.plan;
    if (!attacker || isFollowUp || isAddedStrike) return 0;
    const isClose = aimed.length === 1 && findGap(attacker, aimed[0].actor) <= CLOSE_GAP_METERS;
    const act = findStrikeAct({ isSpell: this.cue.spell !== null || beat.kind === "heal" || this.cue.volume !== null, isShot: !!this.cue.isShot, isClose, damageType: beat.damageType, seq: beat.seq });
    return this.context.crew.act(attacker.key, act, findAimSpot(this.cue), aimed.length === 1 ? findStepRadius(attacker, aimed[0]) : undefined);
  }

  /// Шкода після вже показаного удару — лише здригання й число: другий клинок ударив би нізвідки.
  private release() {
    this.hasFlown = true;
    /// Відлік від кадру, де ефект справді почався: на довгому кадрі число інакше випередить удар.
    this.strikeAt = this.seconds;
    diceService.stepAside();
    if (this.plan.isFollowUp) return;
    const run = this.context.effects.play(this.cue);
    this.strikeAt += run.impact;
    this.lags = new Map(Object.entries(run.targetImpacts).map(([key, seconds]) => [key, seconds - run.impact]));
    this.cancels = [run.cancel, ...this.sounds.map((sound) => this.context.sound.play(sound))];
  }

  /// Закритися чи відскочити треба встигнути: рух починається до дотику на власний час підготовки.
  private defend() {
    for (const aim of this.plan.aimed) {
      if (aim.target.reaction !== "dodge" || this.defended.has(aim)) continue;
      const act = this.isMelee(aim.actor) ? "block" : "dodge";
      if (this.seconds < this.findStrikeSeconds(aim) - this.context.crew.findContact(aim.actor.key, act) - GUARD_LEAD_SECONDS) continue;
      this.defended.add(aim);
      this.react(aim.actor, act);
    }
  }

  /// Хвиля чи другий дротик доходять до дальньої цілі пізніше: кожна реагує у свою мить.
  private findStrikeSeconds = ({ actor }: Aimed) => (this.hasFlown ? this.strikeAt : this.effectAt + this.impact) + (this.lags.get(actor.key) ?? 0);

  private isMelee(actor: CrewActor): boolean {
    const { attacker, beat } = this.plan;
    return !!attacker && !this.cue.spell && !beat.cue?.isShot && findGap(attacker, actor) <= CLOSE_GAP_METERS;
  }

  private react(actor: CrewActor, act: ActName) {
    const { attacker } = this.plan;
    this.context.crew.act(actor.key, act, attacker && attacker !== actor ? attacker.spot : null);
  }

  private strike() {
    const due = this.waiting.filter((aim) => this.seconds >= this.findStrikeSeconds(aim));
    this.waiting = this.waiting.filter((aim) => !due.includes(aim));
    const standing = new Set(due.flatMap(({ actor }) => (actor.person.isDown ? [] : [actor])));
    due.forEach(({ actor }) => this.context.crew.release(actor.key));
    this.hasStruck = !this.waiting.length;
    const { beat, isFollowUp, isAddedStrike, hasFlinched } = this.plan;
    for (const { target, actor } of due) {
      const isDowning = standing.has(actor) && actor.person.isDown;
      if (!hasFlinched || isDowning) this.land({ target, actor }, isDowning);
      const isSecondFlinch = hasFlinched || ((isFollowUp || isAddedStrike) && beat.kind === "damage" && actor.person.isDown);
      if (target.reaction === "hurt" && !isSecondFlinch) this.react(actor, "hurt");
      this.floats.show(actor.spot.clone().setY(actor.spot.y + actor.figure.height + HEAD_GAP), target.notes, target.tone);
    }
  }

  private land(aim: Aimed, isDowning: boolean) {
    const impact = findImpact(readImpactFacts(this.plan, aim, isDowning, this.isMelee(aim.actor)));
    if (!impact) return;
    const { crew, stage, sound, isCalm } = this.context;
    applyImpact(impact, { ...ALL_IMPACT_LAYERS, shake: readCameraShake() }, { crew, rig: stage.rig, sound, isCalm }, aim.actor, this.cue.volume ? this.cue.to : this.cue.from);
  }
}

function readImpactFacts({ beat, attacker, isFollowUp }: Plan, { target, actor }: Aimed, isDowning: boolean, isMelee: boolean): ImpactFacts {
  return {
    targetKey: actor.key, attackerKey: attacker?.key ?? null, outcome: target.outcome, isHurt: target.reaction === "hurt", defense: target.defense,
    damageType: beat.damageType, isCritical: beat.isCritical, isFollowUp, isDowning, isMelee, isOwn: !!(actor.person.isMine || attacker?.person.isMine),
    attackerRank: attacker ? findSizeRank(findActorBody(attacker.view.size)) : null, targetRank: findSizeRank(findActorBody(actor.view.size)),
  };
}

/// Пазурі й ікла не свистять клинком.
export function keepWeaponSounds({ attacker }: Plan, cue: EffectCue, sounds: ReturnType<EffectPlayer["prepare"]>["sounds"]) {
  if (cue.spell || !attacker || !hasNaturalWeapons(attacker.view)) return sounds;
  return sounds.filter(({ name }) => name !== "blade-swing");
}

const hasNaturalWeapons = ({ look, creature }: CrewActor["view"]) => (look ? look.slots.main === null : creature !== undefined);

export function buildCue({ beat, attacker, aimed, ruleset }: Plan): EffectCue {
  const volume = beat.cue?.volume ?? null;
  const reached = beat.kind === "cast" && !aimed.length && attacker ? [{ actor: attacker, outcome: null }] : aimed.map(({ target, actor }) => ({ actor, outcome: target.outcome }));
  const [first] = reached;
  return {
    ruleset, volume, spell: beat.cue?.spell ? toEntitySlug(beat.cue.spell) : null, choice: beat.cue?.choice, damageType: beat.damageType, isCritical: beat.isCritical, seed: beat.seq, dice: beat.dice, isShot: beat.cue?.isShot,
    from: attacker ? findChest(attacker) : null,
    to: volume ? toVector(volume.origin) : first ? findChest(first.actor) : new Vector3(),
    targets: reached.map(({ actor, outcome }) => ({ key: actor.key, feet: actor.spot.clone(), height: actor.figure.height, radius: actor.radius, outcome })),
  };
}

const toVector = ([x, y, z]: Vec3Mm) => new Vector3(x, y, z).divideScalar(1000);
const findStepRadius = (attacker: CrewActor, aim: Aimed) => aim.actor.radius + (attacker.view.look?.slots.main === null ? findShieldRadius(aim) : 0);
/// Захист почнеться вже після замаху, тож про нього питаємо план, а не позу цілі.
const findShieldRadius = ({ target, actor: { view, person } }: Aimed) =>
  view.look?.slots.off !== "shield" || person.isDown ? 0 : target.reaction === "dodge" ? SHIELD_RADIUS.block : person.isFighting ? SHIELD_RADIUS.stance : 0;
const findGap = (left: CrewActor, right: CrewActor) => left.spot.distanceTo(right.spot) - left.radius - right.radius;
