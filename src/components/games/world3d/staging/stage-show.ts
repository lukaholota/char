import { Vector3 } from "three";
import { toEntitySlug } from "@/lib/slug-utils";
import { findStrikeAct, type Beat, type BeatTarget } from "@/rules/world3d/combat/beats";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { Ruleset } from "@/rules/types";
import type { CrewActor } from "../actors/actor-crew";
import type { EffectCue, EffectPlayer } from "../effects/effect-cue";
import { findAimSpot, findChest } from "../effects/find-chest";
import type { WorldContext } from "../session/world-extension";
import type { FloatText } from "./float-text";

export type Aimed = { target: BeatTarget; actor: CrewActor };
export type Plan = { beat: Beat; attacker: CrewActor | null; aimed: Aimed[]; ruleset: Ruleset; isFollowUp: boolean };

const HEAD_GAP = 0.45;
/// Ближче — удар зброєю в руці, далі — кидок чи постріл.
const CLOSE_GAP_METERS = 3.2;
const LONGEST_SECONDS = 6;

/// Один показ від замаху до наслідку. Стан цілей тримається до миті дотику.
export class StageShow {
  private seconds = 0;
  private readonly cue: EffectCue;
  private readonly effectAt: number;
  private readonly sounds: ReturnType<EffectPlayer["prepare"]>["sounds"];
  private strikeAt = LONGEST_SECONDS;
  private hasFlown = false;
  private cancels: readonly (() => void)[] = [];
  hasStruck = false;

  constructor(private readonly context: WorldContext, private readonly floats: FloatText, readonly plan: Plan) {
    this.cue = this.buildCue();
    const contact = this.swing();
    const { windup, sounds } = context.effects.prepare(this.cue);
    this.effectAt = Math.max(0, contact - windup);
    this.sounds = sounds;
  }

  /// false — наслідок уже показано, черга може йти далі.
  update(seconds: number): boolean {
    this.seconds += seconds;
    if (!this.hasFlown && this.seconds >= this.effectAt) this.release();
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
    const { attacker, isFollowUp, beat, aimed } = this.plan;
    if (!attacker || isFollowUp) return 0;
    const isClose = aimed.length === 1 && findGap(attacker, aimed[0].actor) <= CLOSE_GAP_METERS;
    const act = findStrikeAct({ isSpell: this.cue.spell !== null || beat.kind === "heal" || this.cue.volume !== null, isShot: !!this.cue.isShot, isClose, damageType: beat.damageType, seq: beat.seq });
    return this.context.crew.act(attacker.key, act, findAimSpot(this.cue));
  }

  /// Шкода після вже показаного удару — лише здригання й число: другий клинок ударив би нізвідки.
  private release() {
    this.hasFlown = true;
    /// Відлік від кадру, де ефект справді почався: на довгому кадрі число інакше випередить удар.
    this.strikeAt = this.seconds;
    if (this.plan.isFollowUp) return;
    const run = this.context.effects.play(this.cue);
    this.strikeAt += run.impact;
    this.cancels = [run.cancel, ...this.sounds.map((sound) => this.context.sound.play(sound))];
  }

  private strike() {
    this.letGo();
    const { attacker, aimed, beat, isFollowUp } = this.plan;
    for (const { target, actor } of aimed) {
      const isMelee = !!attacker && !this.cue.spell && !beat.cue?.isShot && findGap(attacker, actor) <= CLOSE_GAP_METERS;
      const act = target.reaction === "dodge" && isMelee ? "block" : target.reaction;
      const isSecondFlinch = isFollowUp && beat.kind === "damage" && actor.person.isDown;
      if (act && !isSecondFlinch) this.context.crew.act(actor.key, act, attacker && attacker !== actor ? attacker.spot : null);
      this.floats.show(actor.spot.clone().setY(actor.spot.y + actor.figure.height + HEAD_GAP), target.notes, target.tone);
    }
  }

  private buildCue(): EffectCue {
    const { beat, attacker, aimed, ruleset } = this.plan;
    const volume = beat.cue?.volume ?? null;
    const reached = beat.kind === "cast" && attacker ? [{ actor: attacker, outcome: null }] : aimed.map(({ target, actor }) => ({ actor, outcome: target.outcome }));
    const [first] = reached;
    return {
      ruleset, volume, spell: beat.cue?.spell ? toEntitySlug(beat.cue.spell) : null, choice: beat.cue?.choice, damageType: beat.damageType, seed: beat.seq, dice: beat.dice, isShot: beat.cue?.isShot,
      from: attacker ? findChest(attacker) : null,
      to: volume ? toVector(volume.origin) : first ? findChest(first.actor) : new Vector3(),
      targets: reached.map(({ actor, outcome }) => ({ key: actor.key, feet: actor.spot.clone(), height: actor.figure.height, outcome })),
    };
  }
}

const toVector = ([x, y, z]: Vec3Mm) => new Vector3(x, y, z).divideScalar(1000);
const findGap = (left: CrewActor, right: CrewActor) => left.spot.distanceTo(right.spot) - left.radius - right.radius;
