import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { markOpenWorldScene } from "@/lib/components/game/open-room-roll";
import { awaitsDamage, findBeat, isAddedStrike, isAfterAttack, isFollowUp, mergeStrike, type Beat, type BeatTarget } from "@/rules/world3d/combat/beats";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import { isWorldHeld, watchWorldHold } from "../../world-hold";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import { findAttacker } from "../../cast-effects/find-attacker";
import { FloatText } from "./float-text";
import { buildCue, keepWeaponSounds, StageShow, type Aimed, type Plan } from "./stage-show";

type Waiting = { beat: Beat; event: GameRollEventView; arrivedAt: number };

/// Після обриву звʼязку чи згорнутої вкладки події приходять гуртом: їх видно в журналі, а не в показі.
const QUEUE_LIMIT = 6;
const STALE_MS = 12_000;
const FOLLOW_UP_MS = 90_000;
const WALK_WAIT_MS = 3000;
/// shortcut: шкода, кинута вручну чи пізніше, не зливається з ударом; точніше — коли атака сама скаже, що шкода ще котиться.
const DAMAGE_WAIT_MS = 6000;
/// Довше за це показ не чекає: удар і число важливіші за спалах.
const EFFECTS_WAIT_MS = 3000;
const PAUSE_SECONDS = 0.45;
/// Слід і хвіст звуку живуть до семи секунд після числа; скасувати вже згаслий показ безпечно.
const PAST_LIMIT = 20;

export const openStaging = (context: WorldContext): WorldExtension => new Staging(context);

/// Черга боєвих подій журналу. Хітів вона не рахує — лише обирає мить, коли світ покаже вже відомий стан.
class Staging implements WorldExtension {
  private readonly floats: FloatText;
  private readonly offEvents: () => void;
  private readonly offHold = watchWorldHold((isHeld) => void (isHeld && this.dropAll()));
  private lastSeq: number;
  private queue: Waiting[] = [];
  private show: StageShow | null = null;
  private past: StageShow[] = [];
  private pause = 0;
  private effectsAwaitedAt = 0;
  private hasWaitedEnough = false;
  private previous: { beat: Beat; at: number } | null = null;

  constructor(private readonly context: WorldContext) {
    this.floats = new FloatText(context);
    markOpenWorldScene(context.world.sceneId);
    const { events, liveFromSeq } = useGameSessionLiveStore.getState();
    this.lastSeq = Math.max(events.at(-1)?.seq ?? 0, liveFromSeq ?? 0);
    this.offEvents = useGameSessionLiveStore.subscribe((state, before) => {
      if (state.events !== before.events) this.take(state.events, state.liveFromSeq !== null);
    });
  }

  update(seconds: number): boolean {
    const isTextShown = this.floats.update(seconds);
    if (this.show && !this.show.update(seconds)) {
      this.past = [this.show, ...this.past].slice(0, PAST_LIMIT);
      this.show = null;
      this.pause = PAUSE_SECONDS;
    } else if (!this.show && this.pause > 0) this.pause -= seconds;
    if (!this.show && this.pause <= 0) this.startNext();
    return isTextShown || this.show !== null || this.queue.length > 0;
  }

  dispose() {
    markOpenWorldScene(null);
    this.offEvents();
    this.offHold();
    this.show?.letGo();
    this.dropQueue();
    this.floats.clear();
  }

  /// Старіші сторінки журналу додаються в той самий список, тож нове — лише те, чий номер більший.
  /// До готовності потоку надходить історія: її лише пропускаємо.
  private take(events: readonly GameRollEventView[], isLive: boolean) {
    const fresh = events.filter((event) => event.seq > this.lastSeq);
    if (!fresh.length) return;
    this.lastSeq = fresh.at(-1)!.seq;
    if (!isLive) return;
    fresh.forEach((event) => event.cancelsSeq && this.drop(event.cancelsSeq));
    for (const event of fresh) {
      const beat = findBeat(event);
      if (!beat || (beat.cue && beat.cue.sceneId !== this.context.world.sceneId)) continue;
      if (isWorldHeld()) {
        if (fresh.length <= QUEUE_LIMIT) this.playUnseen(beat, event);
        continue;
      }
      this.queue.push({ beat, event, arrivedAt: performance.now() });
      this.aim(beat.targets).forEach(({ actor }) => this.context.crew.hold(actor.key));
    }
    if (this.queue.length > QUEUE_LIMIT) this.dropQueue();
    this.context.wake();
  }

  private drop(seq: number) {
    this.queue = this.queue.filter((waiting) => {
      if (waiting.beat.seq === seq) this.letGo(waiting);
      return waiting.beat.seq !== seq;
    });
    this.past.find(({ plan }) => plan.beat.seq === seq)?.cancel();
    this.past = this.past.filter(({ plan }) => plan.beat.seq !== seq);
    if (this.show?.plan.beat.seq !== seq) return;
    this.show.cancel();
    this.show = null;
  }

  /// Показу ніхто не побачить, а бій чути; стан фігур міняється без чекання на удар.
  private playUnseen(beat: Beat, event: GameRollEventView) {
    const plan = this.buildPlan(beat, event);
    if (!plan || plan.isFollowUp) return;
    const cue = buildCue(plan);
    keepWeaponSounds(plan, cue, this.context.effects.prepare(cue).sounds).forEach((sound) => this.context.sound.play(sound));
  }

  /// Світ закрили вікном: перервані й чекані покази по його закритті вже минулі.
  private dropAll() {
    [...this.past, ...(this.show ? [this.show] : [])].forEach((show) => show.cancel());
    [this.show, this.past, this.pause] = [null, [], 0];
    this.dropQueue();
    this.floats.clear();
  }

  private dropQueue() {
    this.queue.forEach((waiting) => this.letGo(waiting));
    this.queue = [];
  }

  private startNext() {
    const [next] = this.queue;
    if (!next || this.isStillWalking(next) || this.awaitEffects(next) || this.awaitDamage(next)) return;
    this.queue.shift();
    const isStale = performance.now() - Math.max(next.arrivedAt, this.effectsAwaitedAt) > STALE_MS;
    const plan = isStale ? null : this.buildPlan(next.beat, next.event);
    if (!plan) return this.letGo(next);
    this.show = new StageShow(this.context, this.floats, plan);
  }

  /// null — показувати нема на кому.
  private buildPlan(beat: Beat, event: GameRollEventView): Plan | null {
    const aimed = this.aim(beat.targets);
    const attacker = this.findAttacker(event);
    const isCast = beat.kind === "cast";
    /// Лише себе в цілях — те саме, що чари без цілі: летіти нікуди.
    const isOwnCast = isCast && aimed.every(({ actor }) => actor === attacker?.actor);
    if (isOwnCast) aimed.forEach(({ actor }) => this.context.crew.release(actor.key));
    if (isCast ? !attacker && !aimed.length : !aimed.length && !beat.cue?.volume) return null;
    const previous = this.previous && performance.now() - this.previous.at < FOLLOW_UP_MS ? this.previous.beat : null;
    /// Ні «Щит», ні кара між ударом і його шкодою не роблять шкоду другим замахом: памʼятаємо саму атаку.
    if (!isCast && !isAfterAttack(previous, beat)) this.previous = { beat, at: performance.now() };
    const isFinish = isFollowUp(previous, beat);
    const hasFlinched = beat.isConfirmation || (isFinish && previous?.targets[0]?.reaction === "hurt");
    return { beat, aimed: isOwnCast ? [] : aimed, attacker: attacker?.actor ?? null, isFollowUp: isFinish, hasFlinched, isAddedStrike: isAddedStrike(previous, beat), ruleset: beat.cue?.ruleset ?? attacker?.ruleset ?? "RULES_2014" };
  }

  /// Герой спершу доходить, потім бʼє.
  private isStillWalking({ event, arrivedAt }: Waiting): boolean {
    return !!this.findAttacker(event)?.actor.walk && performance.now() - arrivedAt < WALK_WAIT_MS;
  }

  /// Чекаємо раз на вхід, і це чекання не робить подій застарілими.
  private awaitEffects({ beat, arrivedAt }: Waiting): boolean {
    if (!beat.cue || this.hasWaitedEnough || this.context.effects.isReady()) return false;
    this.hasWaitedEnough = performance.now() - arrivedAt >= EFFECTS_WAIT_MS;
    if (!this.hasWaitedEnough) this.effectsAwaitedAt = performance.now();
    return !this.hasWaitedEnough;
  }

  /// Влучання чекає свою шкоду, щоб замах, удар і число стали однією миттю.
  private awaitDamage(next: Waiting): boolean {
    if (!awaitsDamage(next.beat)) return false;
    const damage = this.queue.find(({ beat }) => isAfterAttack(next.beat, beat) && isFollowUp(next.beat, beat));
    if (!damage) return performance.now() - next.arrivedAt < DAMAGE_WAIT_MS;
    this.queue = this.queue.filter((waiting) => waiting !== damage);
    next.beat = mergeStrike(next.beat, damage.beat);
    return false;
  }

  private findAttacker(event: GameRollEventView) {
    const { crew, readView } = this.context;
    const attacker = findAttacker(event, readView(), (key) => crew.find(key) !== null);
    const actor = crew.find(attacker?.key ?? null);
    return attacker && actor ? { actor, ruleset: attacker.ruleset } : null;
  }

  private aim(targets: readonly BeatTarget[]): Aimed[] {
    const actors = this.context.crew.list();
    return targets.flatMap((target) => {
      const { key } = target;
      const actor = actors.find(({ person }) => ("persId" in key ? person.persId === key.persId : person.creatureId === key.creatureId));
      return actor ? [{ target, actor }] : [];
    });
  }

  private letGo({ beat }: Waiting) {
    this.aim(beat.targets).forEach(({ actor }) => this.context.crew.release(actor.key));
  }
}
