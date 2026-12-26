import { Vector3 } from "three";
import type { Ruleset } from "@/rules/types";
import { NO_TOKEN_CONDITIONS } from "@/rules/token-conditions";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import type { WorldActorView } from "@/rules/world3d/protocol";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { MM_PER_FOOT, type Vec3Mm } from "@/rules/world3d/units";
import { ActorCrew } from "../../actors/actor-crew";
import { forgetHeroAssets, loadHeroAssets } from "../../actors/hero-figure";
import type { WorldPerson } from "../../actors/people";
import { findGraphics } from "../../graphics-presets";
import { openSound } from "../../sound/open-sound";
import type { SoundPlayer } from "../../sound/sound-cue";
import { WorldStage, type Quality } from "../../world-stage";
import { listCueSounds } from "../cue-sounds";
import type { EffectPlayer } from "../effect-cue";
import { findCuePresentation, openEffects } from "../open-effects";
import { buildGalleryCue, type GalleryEntry, type GalleryOutcome } from "./gallery-cues";

export type GalleryShow = { entry: GalleryEntry; ruleset: Ruleset; outcome: GalleryOutcome; isHidden: boolean; distanceFeet: number; targetIndex: number };
type Props = { canvas: HTMLCanvasElement; overlay: HTMLElement; quality: Quality; isCalm: boolean; hour: number; onTime(seconds: number): void };

const CASTER_AT: Vec3Mm = [-12500, 0, 4200];
const WIND = new Vector3(1.6, 0, 0.7);
const FRAME_SECONDS = 1 / 60;
const SETTLE_STEPS = 60;

/// Стенд для перегляду ефектів у справжньому дворі млина: без кімнати, бази й сервера.
export class GalleryStage {
  private readonly stage: WorldStage;
  private readonly crew: ActorCrew;
  private effects: EffectPlayer | null = null;
  private sound: SoundPlayer | null = null;
  private readonly document = buildWorldFromTemplate("mill");
  private show: GalleryShow | null = null;
  private seconds = 0;
  private castAt = 0;
  private hasFlown = false;
  private frame = 0;
  private last = 0;
  private seed = 1;
  private isDisposed = false;
  speed = 1;
  isPaused = false;

  constructor(private readonly props: Props) {
    this.stage = new WorldStage(props.canvas, findGraphics(props.quality));
    this.crew = new ActorCrew({ stage: this.stage, overlay: props.overlay, isCalm: props.isCalm, wake: () => undefined });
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
    this.sound = openSound({ stage, crew, hud: { getState: () => ({ phase: "ready" }) }, sync: { snapshot: { runtime: EMPTY_RUNTIME }, document: this.document }, readView: () => ({ ambience: [] }) });
    stage.rig.look({ yaw: -0.5, pitch: 0.65, distance: 11 }, true);
    this.last = performance.now();
    this.tick(this.last);
  }

  play(show: GalleryShow) {
    const hasMoved = show.distanceFeet !== this.show?.distanceFeet;
    this.show = show;
    if (hasMoved) this.placeCrew(show.distanceFeet);
    this.replay();
  }

  /// Нова подія зупиняє попередню посеред руху — так само швидко, як гравець міняє ціль.
  replay() {
    if (!this.show || !this.effects) return;
    this.effects.clear();
    [this.seconds, this.hasFlown] = [0, false];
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

  resize(width: number, height: number) {
    this.stage.resize(width, height, devicePixelRatio);
  }

  dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.frame);
    this.sound?.dispose();
    this.effects?.dispose();
    this.crew.dispose();
    this.stage.dispose();
    forgetHeroAssets();
  }

  private readonly tick = (now: number) => {
    if (this.isDisposed) return;
    this.frame = requestAnimationFrame(this.tick);
    const seconds = Math.min(0.1, (now - this.last) / 1000);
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
    this.props.onTime(Math.max(0, this.seconds - this.castAt));
  }

  private release() {
    this.hasFlown = true;
    const cue = this.buildCue();
    this.effects?.play(cue);
    if (this.speed === 1 && !this.isPaused) listCueSounds(cue).forEach((sound) => this.sound?.play(sound));
  }

  private buildCue() {
    const { entry, ruleset, outcome, isHidden, targetIndex } = this.show!;
    const targets = [targetIndex, 1 - targetIndex].map((index) => this.crew.find(`target:${index}`)!);
    return buildGalleryCue(entry, { ruleset, outcome, isHidden, targets, caster: this.crew.find("caster")!, seed: this.seed });
  }

  private placeCrew(distanceFeet: number) {
    const x = CASTER_AT[0] + distanceFeet * MM_PER_FOOT;
    const spots: [string, number, number, number][] = [["caster", CASTER_AT[0], CASTER_AT[2], 90], ["target:0", x, 4700, -90], ["target:1", x + 1100, 3100, -90]];
    const views = spots.map(([key, atX, atZ, facing]) => this.buildView(key, atX, atZ, facing));
    this.crew.show([], new Map(), null);
    this.crew.show(views, new Map(views.map(({ key }) => [key, buildPerson(key)])), null);
    this.stage.rig.look({ target: new Vector3((CASTER_AT[0] + x) / 2000, 0.8, 4) }, true);
    for (let step = 0; step < SETTLE_STEPS; step += 1) this.crew.update(FRAME_SECONDS, this.stage.rig.camera, 0.6, { width: 1, height: 1 }, WIND);
  }

  private buildView(key: string, x: number, z: number, facing: number): WorldActorView {
    const at: Vec3Mm = [Math.round(x), this.stage.space.findSurfaceNear([x, 200, z], 3000)?.y ?? 0, z];
    const { dyes } = DEFAULT_APPEARANCE;
    const look = { ...DEFAULT_APPEARANCE, model: "bard" as const, dyes: key === "caster" ? dyes : { ...dyes, jacket: "#6b2f26", cloak: "#2c3a24" } };
    return { key, at, supportId: null, facing, mode: "walk", revision: 1, size: "MEDIUM", canMove: false, isFoe: key !== "caster", look, move: null };
  }
}

const buildPerson = (key: string): WorldPerson => ({
  key, name: key === "caster" ? "Заклинач" : `Ціль ${Number(key.at(-1)) + 1}`, imageUrl: null, tone: key === "caster" ? "own" : "foe", isMine: key === "caster", target: null, persId: null, creatureId: null,
  isDown: false, isTurn: false, isFighting: false, health: null, lasting: null, ...NO_TOKEN_CONDITIONS,
});
