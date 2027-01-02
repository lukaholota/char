import { Vector3 } from "three";
import type { Ruleset } from "@/rules/types";
import { NO_TOKEN_CONDITIONS } from "@/rules/token-conditions";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { OUTFITS } from "@/rules/world3d/heroes/wardrobe";
import { findCreatureFolk } from "@/rules/world3d/creatures/creature-folk";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import type { WorldActorView } from "@/rules/world3d/protocol";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { MM_PER_FOOT, type Vec3Mm } from "@/rules/world3d/units";
import { ActorCrew } from "../../actors/actor-crew";
import { forgetHeroAssets, loadHeroAssets } from "../../actors/hero-figure";
import type { WorldPerson } from "../../actors/people";
import { ALL_IMPACT_LAYERS, applyImpact, findImpact, type ImpactLayers } from "../../staging/apply-impact";
import { findGraphics } from "../../graphics-presets";
import { openSound } from "../../sound/open-sound";
import type { SoundPlayer } from "../../sound/sound-cue";
import { WorldStage, type Quality } from "../../world-stage";
import { listCueSounds } from "../cue-sounds";
import type { EffectPlayer } from "../effect-cue";
import { openCreatureAuras } from "../open-creature-auras";
import { findCuePresentation, openEffects } from "../open-effects";
import { buildGalleryCue, type GalleryEntry, type GalleryOutcome } from "./gallery-cues";

export type GalleryShow = { entry: GalleryEntry; ruleset: Ruleset; outcome: GalleryOutcome; isHidden: boolean; distanceFeet: number; targetIndex: number; hasLich?: boolean; layers?: ImpactLayers };
type Props = { canvas: HTMLCanvasElement; overlay: HTMLElement; quality: Quality; isCalm: boolean; hour: number; onTime(seconds: number): void; onStats?(stats: GalleryStats): void };
export type GalleryStats = { frameMs: number; draws: number; programs: number };

const CASTER_AT: Vec3Mm = [-12500, 0, 4200];
const WIND = new Vector3(1.6, 0, 0.7);
const FRAME_SECONDS = 1 / 60;
const SETTLE_STEPS = 60;
const STATS_FRAMES = 30;

/// Стенд для перегляду ефектів у справжньому дворі млина: без кімнати, бази й сервера.
export class GalleryStage {
  private readonly stage: WorldStage;
  private readonly crew: ActorCrew;
  private effects: EffectPlayer | null = null;
  private sound: SoundPlayer | null = null;
  private readonly auras: ReturnType<typeof openCreatureAuras>;
  private readonly document = buildWorldFromTemplate("mill");
  private show: GalleryShow | null = null;
  private seconds = 0;
  private castAt = 0;
  private hasFlown = false;
  private blows: { key: string; at: number }[] = [];
  private views: WorldActorView[] = [];
  private fallen: string[] = [];
  private frameTimes: number[] = [];
  private frame = 0;
  private last = 0;
  private seed = 1;
  private isDisposed = false;
  speed = 1;
  isPaused = false;

  constructor(private readonly props: Props) {
    this.stage = new WorldStage(props.canvas, findGraphics(props.quality));
    this.crew = new ActorCrew({ stage: this.stage, overlay: props.overlay, isCalm: props.isCalm, wake: () => undefined });
    this.auras = openCreatureAuras({ stage: this.stage, crew: this.crew, quality: props.quality, isCalm: props.isCalm, wake: () => undefined });
    this.document.settings.hour = props.hour;
  }

  async open() {
    const { stage, crew, props } = this;
    if (!(await stage.prepare(() => !this.isDisposed))) return;
    stage.show(this.document, EMPTY_RUNTIME);
    const kit = await loadHeroAssets(props.quality);
    crew.giveHeroAssets(kit);
    kit.loadActs().catch((error: unknown) => console.error("Рухи дій не завантажились", error));
    if (this.isDisposed) return;
    this.effects = openEffects({ stage, crew, quality: props.quality, isCalm: props.isCalm, wake: () => {} });
    this.sound = openSound({ stage, crew, hud: { getState: () => ({ phase: "ready" }) }, sync: { snapshot: { runtime: EMPTY_RUNTIME, zones: [] }, document: this.document }, readView: () => ({ ambience: [] }) });
    stage.rig.look({ yaw: -0.5, pitch: 0.65, distance: 11 }, true);
    this.last = performance.now();
    this.tick(this.last);
  }

  play(show: GalleryShow) {
    const hasMoved = show.distanceFeet !== this.show?.distanceFeet || show.hasLich !== this.show?.hasLich || changesMetal(show) !== changesMetal(this.show);
    this.show = show;
    if (hasMoved) this.placeCrew(show.distanceFeet);
    this.replay();
  }

  /// Нова подія зупиняє попередню посеред руху — так само швидко, як гравець міняє ціль.
  replay() {
    if (!this.show || !this.effects) return;
    this.effects.clear();
    if (this.fallen.length) this.placeCrew(this.show.distanceFeet);
    [this.seconds, this.hasFlown, this.blows] = [0, false, []];
    this.seed += 1;
    const goal = this.crew.find(`target:${this.show.targetIndex}`);
    const contact = this.show.isHidden ? 0 : this.crew.act("caster", this.show.entry.spell ? "cast" : this.show.entry.isShot ? "shoot" : "slash", goal?.spot ?? null);
    this.castAt = Math.max(0, contact - findCuePresentation(this.buildCue()).windupMs / 1000);
  }

  /// Один кадр на паузі.
  stepFrame() {
    this.isPaused = true;
    this.advance(FRAME_SECONDS);
  }

  look(turn: { x: number; y: number }, zoom: number) {
    this.stage.rig.turn(turn.x, turn.y);
    this.stage.rig.zoom(zoom);
  }

  pan(x: number, y: number, viewHeight: number) {
    this.stage.rig.pan(x, y, viewHeight);
  }

  resize(width: number, height: number) {
    this.stage.resize(width, height, devicePixelRatio);
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.frame);
    this.sound?.dispose();
    this.auras.dispose();
    this.effects?.dispose();
    this.crew.dispose();
    this.stage.dispose();
    forgetHeroAssets();
  }

  private readonly tick = (now: number) => {
    if (this.isDisposed) return;
    this.frame = requestAnimationFrame(this.tick);
    const seconds = Math.min(0.1, (now - this.last) / 1000);
    this.measure(now - this.last);
    this.last = now;
    this.stage.rig.update(seconds);
    if (!this.isPaused) this.advance(seconds * this.speed);
    const { target, yaw } = this.stage.rig.now;
    this.sound?.setListener(target, yaw);
    this.stage.render(this.isPaused ? 0 : seconds * this.speed);
  };

  private advance(seconds: number) {
    this.seconds += seconds;
    const { rig } = this.stage;
    const { clientWidth: width, clientHeight: height } = this.props.canvas;
    this.crew.update(seconds, rig.camera, rig.now.pitch, { width, height }, WIND);
    if (this.show && !this.hasFlown && this.seconds >= this.castAt) this.release();
    this.effects?.update(seconds);
    this.auras.update?.(seconds);
    this.blows.filter(({ at }) => this.seconds >= at).forEach(({ key }) => this.land(key));
    this.blows = this.blows.filter(({ at }) => this.seconds < at);
    this.props.onTime(Math.max(0, this.seconds - this.castAt));
  }

  private release() {
    this.hasFlown = true;
    const cue = this.buildCue();
    const layers = this.show!.layers ?? ALL_IMPACT_LAYERS;
    const run = this.effects?.play({ ...cue, withoutSparks: !layers.particles });
    this.blows = cue.targets.flatMap(({ key, outcome }) => (run && outcome ? [{ key, at: this.seconds + (run.targetImpacts[key] ?? run.impact) }] : []));
    if (this.speed === 1 && !this.isPaused) listCueSounds(cue).forEach((sound) => this.sound?.play(sound));
  }

  /// Мить дотику: те саме відчуття удару, що й у грі.
  private land(key: string) {
    const actor = this.crew.find(key);
    const caster = this.crew.find("caster");
    if (!actor || !caster || !this.sound) return;
    const { entry, outcome, layers = ALL_IMPACT_LAYERS } = this.show!;
    const cue = this.buildCue();
    const isHurt = outcome !== "miss" && outcome !== "healed" && (!entry.spell || cue.damageType !== null);
    const impact = findImpact({
      targetKey: key, attackerKey: caster.key, outcome: cue.targets.find((target) => target.key === key)?.outcome ?? null, isHurt, defense: null,
      damageType: cue.damageType, isCritical: outcome === "crit", isFollowUp: false, isDowning: outcome === "down", isMelee: !entry.spell && !entry.isShot, isOwn: true, attackerRank: null, targetRank: 0,
    });
    if (!impact) return;
    applyImpact(impact, layers, { crew: this.crew, rig: this.stage.rig, sound: this.sound, isCalm: this.props.isCalm }, actor, cue.volume ? cue.to : cue.from);
    if (!isHurt || !layers.reaction) return;
    if (outcome === "down") this.knockDown(key);
    else this.crew.act(key, "hurt", caster.spot);
  }

  private knockDown(key: string) {
    this.fallen.push(key);
    this.showCrew(this.fallen);
  }

  private showCrew(downed: readonly string[] = []) {
    this.crew.show(this.views, new Map(this.views.map(({ key }) => [key, { ...buildPerson(key), isDown: downed.includes(key) }])), null);
  }

  private measure(milliseconds: number) {
    this.frameTimes.push(milliseconds);
    if (this.frameTimes.length < STATS_FRAMES) return;
    const { render, programs } = this.stage.renderer.info;
    const frameMs = this.frameTimes.reduce((sum, time) => sum + time, 0) / this.frameTimes.length;
    this.props.onStats?.({ frameMs, draws: render.calls, programs: programs?.length ?? 0 });
    this.frameTimes = [];
  }

  private buildCue() {
    const { entry, ruleset, outcome, isHidden, targetIndex } = this.show!;
    const targets = [targetIndex, 1 - targetIndex].map((index) => this.crew.find(`target:${index}`)!);
    return buildGalleryCue(entry, { ruleset, outcome, isHidden, targets, caster: this.crew.find("caster")!, seed: this.seed });
  }

  private placeCrew(distanceFeet: number) {
    const x = CASTER_AT[0] + distanceFeet * MM_PER_FOOT;
    const spots: [string, number, number, number][] = [["caster", CASTER_AT[0], CASTER_AT[2], 90], ["target:0", x, 4700, -90], ["target:1", x + 1100, 3100, -90]];
    this.views = spots.map(([key, atX, atZ, facing]) => this.buildView(key, atX, atZ, facing));
    this.fallen = [];
    this.crew.show([], new Map(), null);
    this.showCrew();
    this.stage.rig.look({ target: new Vector3((this.show?.hasLich ? x : (CASTER_AT[0] + x) / 2) / 1000, 0.8, 4) }, true);
    for (let step = 0; step < SETTLE_STEPS; step += 1) this.crew.update(FRAME_SECONDS, this.stage.rig.camera, 0.6, { width: 1, height: 1 }, WIND);
  }

  private buildView(key: string, x: number, z: number, facing: number): WorldActorView {
    const at: Vec3Mm = [Math.round(x), this.stage.space.findSurfaceNear([x, 200, z], 3000)?.y ?? 0, z];
    const { dyes } = DEFAULT_APPEARANCE;
    const look = { ...DEFAULT_APPEARANCE, model: "bard" as const, dyes: key === "caster" ? dyes : { ...dyes, jacket: "#6b2f26", cloak: "#2c3a24" } };
    const armor = key === "target:0" && changesMetal(this.show) ? { look: { ...look, parts: { ...look.parts, ...OUTFITS.knight.parts, helm: null } } } : {};
    return { key, at, supportId: null, facing, mode: "walk", revision: 1, size: "MEDIUM", canMove: false, isFoe: key !== "caster", look, move: null, ...armor, ...(key === "target:0" && this.show?.hasLich ? LICH : {}) };
  }
}

/// Зміну на металі видно лише на тому, хто в латах.
const changesMetal = (show: GalleryShow | null) => Boolean(show?.entry.spell && findSpellPresentation(show.ruleset, show.entry.spell)?.steps.some((step) => step.kind === "skin" && step.on === "metal"));
const LICH = { look: findCreatureFolk("lich", 156, "MEDIUM"), aura: "death" as const };

const buildPerson = (key: string): WorldPerson => ({
  key, name: key === "caster" ? "Заклинач" : `Ціль ${Number(key.at(-1)) + 1}`, imageUrl: null, form: null, tone: key === "caster" ? "own" : "foe", isMine: key === "caster", target: null, persId: null, creatureId: null,
  isDown: false, isTurn: false, isFighting: false, health: null, lasting: null, ...NO_TOKEN_CONDITIONS,
});
