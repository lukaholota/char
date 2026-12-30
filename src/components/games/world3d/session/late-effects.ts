import { offerReopeningOnce } from "@/lib/offline/offer-reopening";
import type { StandingZone } from "@/rules/world3d/spells/zone-looks";
import type { EffectCue, EffectPlayer, EffectRun, SustainedAura } from "../effects/effect-cue";
import { insist } from "../insist";
import type { WorldBase } from "./world-extension";

const NO_RUN: EffectRun = { impact: 0, end: 0, targetImpacts: {}, cancel: () => undefined };
/// Довше вхід на ефекти не чекає: світ відкривається без них, а зони зʼявляться, коли ефекти доїдуть.
const STANDING_WAIT_MS = 6_000;

/// Ефекти їдуть окремо від світу. Поки їх немає, показ іде без них: замах, влучання й числа від них не залежать.
export class LateEffects implements EffectPlayer {
  private player: EffectPlayer | null = null;
  private isLost = false;
  private isAhead = false;
  private loading: Promise<void> | null = null;
  private hasStanding = false;
  private readonly leaving = new AbortController();

  constructor(private readonly base: WorldBase) {}

  load = () => (this.loading ??= this.bring());

  /// Зона чи аура вже стоїть при вході: її програми збираємо разом зі світом, поки його не видно. Без неї перший вхід коду ефектів не чекає.
  async loadStanding() {
    if (!this.hasStanding) return;
    this.isAhead = await Promise.race([this.load().then(() => true), new Promise<false>((resolve) => setTimeout(resolve, STANDING_WAIT_MS, false))]);
  }

  private async bring() {
    const { signal } = this.leaving;
    try {
      const openEffects = await insist(async () => (await import("../effects/open-effects")).openEffects, signal, { onCodeLost: () => offerReopeningOnce("Закляття спрацьовують, але без видимих ефектів і звуку.") });
      if (signal.aborted) return;
      const { scene, settlePart } = this.base.stage;
      const world = new Set(scene.children);
      const player = openEffects(this.base);
      signal.addEventListener("abort", () => player.dispose());
      await settlePart(scene.children.filter((object) => !world.has(object))).catch(() => undefined);
      if (!signal.aborted) this.player = player;
    } catch (error) {
      if (signal.aborted) return;
      this.isLost = true;
      console.error("Ефекти не завантажилися", error);
    }
    this.base.wake();
  }

  isReady = () => this.isLost || (this.player?.isReady() ?? false);
  prepare = (cue: EffectCue) => this.player?.prepare(cue) ?? { windup: 0, impact: 0, sounds: [] };
  play = (cue: EffectCue) => this.player?.play(cue) ?? NO_RUN;
  /// Аури й зони доповнення нагадують щокадру. До кінця прогріву вони зібрали б усі свої програми в одному кадрі.
  sustain = this.holdUntilReady<SustainedAura>((auras) => this.player?.sustain(auras), (aura) => [aura.key, aura.ruleset, aura.spell, aura.choice].join("|"));
  standZones = this.holdUntilReady<StandingZone>((zones) => this.player?.standZones(zones), ({ id }) => id);
  update = (seconds: number) => this.player?.update(seconds) ?? false;
  clear = () => this.player?.clear();
  dispose = () => this.leaving.abort();

  /// Перший перелік програвач лічить давно чинним, тож спершу віддаємо лише те, що стояло при вході: накладене згодом має піднятися після замаху.
  private holdUntilReady<Lasting>(give: (lasting: readonly Lasting[]) => void, findId: (one: Lasting) => string | number) {
    let atEntry: Set<string | number> | null = null;
    let isGiven = false;
    return (lasting: readonly Lasting[]) => {
      const entered = (atEntry ??= new Set(lasting.map(findId)));
      this.hasStanding ||= lasting.length > 0;
      if (!this.isReady() && !(this.isAhead && this.player)) return;
      if (!isGiven) give(lasting.filter((one) => entered.has(findId(one))));
      isGiven = true;
      give(lasting);
    };
  }
}
