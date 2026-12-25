import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Vector3 } from "three";
import { vi } from "vitest";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { ActName } from "@/components/games/world3d/motion/hero-motion";
import type { HeroRig } from "@/components/games/world3d/motion/hero-rig";
import { addActClips, loadMotionClips } from "@/components/games/world3d/motion/motion-clips";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import type { WorldMoveMode } from "@/rules/world3d/path";
import { readSpecies } from "@/rules/world3d/heroes/species";

const STEP = 1 / 60;
/// як ActorCrew розвертає фігуру
const TURN_RATE = 9;
const TOUCH = 0.004;
const BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", ...["l", "r"].flatMap((side) => ["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"].map((bone) => `${bone}_${side}`))];
type Ground = (x: number, y: number, z: number) => number;
type Leg = { seconds: number; speed?: number; yaw?: number; way?: WorldMoveMode; rise?: number; act?: ActName; pose?: HeroRecipe["pose"]; prone?: boolean; isInstant?: boolean };
/// slip — на скільки метрів за один крок зʼїхала опорна стопа (та з торкнутих до землі, що рухалася найменше); jump — найбільший поворот кістки за кадр; low й high — найнижчий і найвищий суглоби в останню мить.
export type Walked = { slip: number; jump: number; jumped: string; low: number; high: number; spot: Vector3 };

export const flat: Ground = () => 0;
export const stairs: Ground = (_x, _y, z) => Math.min(6, Math.max(0, Math.floor((z - 1) / 0.3) + 1)) * 0.17;
export const readFigure = async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)));

export async function raiseHero(slots: HeroRecipe["slots"] = DEFAULT_APPEARANCE.slots, species: HeroRecipe["body"]["species"] = "halfElf", ground = flat, hasActs = true) {
  vi.stubGlobal("fetch", readFigure);
  const { build, heightCm } = readSpecies(species);
  const recipe: HeroRecipe = { ...DEFAULT_APPEARANCE, slots, body: { ...DEFAULT_APPEARANCE.body, species, heightCm: heightCm.usual, build: { ...DEFAULT_APPEARANCE.body.build, ...build } } };
  const look = buildLookFromRecipe(recipe);
  const kit = new HeroKit("/world3d/figures", [3], true);
  const assets = await kit.load(listParts(look));
  if (hasActs) await kit.loadActs();
  const hero = new TailoredHero({} as SharedUniforms, assets, look, ground);
  hero.setDetail(3);
  return new Walker(hero, ground);
}

/// Усі рухи разом: і потрібні одразу, і дії.
export async function loadAllClips() {
  const clips = await loadMotionClips("/world3d/figures");
  await addActClips(clips, "/world3d/figures");
  return clips;
}

type Doll = Pick<TailoredHero, "rig" | "root" | "motion" | "hold" | "play" | "update">;

/// Водить справжнього героя кадр за кадром і міряє те, що видно оку.
export class Walker {
  readonly spot = new Vector3();
  private yaw = 0;
  private goal = 0;

  constructor(readonly hero: Doll, private readonly ground: Ground) {
    this.go([{ seconds: 1 }]);
  }

  go(legs: readonly Leg[]): Walked {
    const { hero, spot } = this;
    const walked: Walked = { slip: 0, jump: 0, jumped: "", low: 0, high: 0, spot };
    let before = this.look();
    let support = { foot: -1, slip: 0 };
    for (const leg of legs) {
      if (leg.pose) hero.hold(leg.pose);
      if (leg.act) hero.play(leg.act);
      if (leg.prone !== undefined) hero.motion.setProne(leg.prone, Boolean(leg.isInstant));
      if (leg.yaw !== undefined) this.goal = leg.yaw;
      for (let time = 0; time < leg.seconds; time += STEP) {
        this.move(leg);
        const now = this.look();
        now.turns.forEach((turn, at) => {
          const angle = (turn.angleTo(before.turns[at]) * 180) / Math.PI;
          if (angle > walked.jump) [walked.jump, walked.jumped] = [angle, `${BONES[at]} ${time.toFixed(2)}`];
        });
        const [stillest] = now.balls.flatMap((ball, foot) => {
          const isPlanted = [ball, before.balls[foot]].every(({ x, y, z }) => Math.abs(y - this.ground(x, y, z) - this.soleHeight) < TOUCH);
          return isPlanted ? [{ foot, slip: Math.hypot(ball.x - before.balls[foot].x, ball.z - before.balls[foot].z) }] : [];
        }).sort((one, other) => one.slip - other.slip);
        if (stillest) support = { foot: stillest.foot, slip: stillest.slip + (stillest.foot === support.foot ? support.slip : 0) };
        walked.slip = Math.max(walked.slip, support.slip);
        before = now;
      }
    }
    const heights = BONES.map((name) => this.find(name).y - spot.y);
    return { ...walked, low: Math.min(...heights), high: Math.max(...heights) };
  }

  find(bone: string): Vector3 {
    return this.rig.findSpot(bone).clone().applyMatrix4(this.hero.root.matrixWorld);
  }

  private get rig(): HeroRig { return this.hero.rig; }
  private get soleHeight() { return this.rig.findRest("ball_l").y; }

  private move({ speed = 0, way, rise = 0 }: Leg) {
    const { hero, spot } = this;
    this.yaw += Math.atan2(Math.sin(this.goal - this.yaw), Math.cos(this.goal - this.yaw)) * (1 - Math.exp(-STEP * TURN_RATE));
    spot.add(new Vector3(Math.sin(this.goal) * speed, rise, Math.cos(this.goal) * speed).multiplyScalar(STEP));
    if (!way || way === "walk") spot.y = this.ground(spot.x, spot.y, spot.z);
    hero.update({ spot: spot.clone(), yaw: this.yaw, speed: Math.max(speed, Math.abs(rise)), lookAt: null, way }, new Vector3(), STEP);
    hero.root.updateMatrixWorld(true);
  }

  private look() {
    const turns = BONES.map((name) => this.hero.root.quaternion.clone().multiply(this.rig.findTurn(name)));
    return { turns, balls: ["ball_l", "ball_r"].map((name) => this.find(name)) };
  }
}
