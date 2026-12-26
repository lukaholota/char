import { Group, type Vector3 } from "three";
import type { HeroAppearance } from "@/rules/world3d/appearance";
import { HeroKit, type Detail, type HeroAssets } from "../hero/hero-kit";
import { buildLookFromRecipe } from "../hero/look-from-recipe";
import { listParts, TailoredHero } from "../hero/tailored-hero";
import type { FindGround } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import type { SharedUniforms } from "../world-material";
import type { ActorFigure, FigureBearing } from "./actor-figure";

const FIGURES_ROOT = "/world3d/figures";
/// Крок деталізації за відстанню до камери; запас не дає моделі миготіти на межі.
const SWITCH = { high: [{ upTo: 7, detail: 1 }, { upTo: 17, detail: 2 }], light: [{ upTo: 9, detail: 2 }] } as const;
const SWITCH_MARGIN = 1.12;
/// Повні карти приходять із рівнем 1, а строк їх звільнення рахується лише звідси: гойдання камери біля 7 м не вантажить їх по колу.
const CLOSE_UNTIL = 8;
/// Підошва чобіт нижча за кісточку скелета.
const SOLE_LIFT = 0.022;

/// Рівень збирається уривками: шестеро героїв перебудовуються по черзі, з перепочинком, довшим за саму роботу.
const [SLICE_MS, NOTICED_MS, REST_SHARE] = [4, 2, 2];
let restUntil = 0;
/// Далекий герой рухається рідше: зайвих кадрів із такої відстані не видно.
const FAR = [{ beyond: 34, seconds: 1 / 15 }, { beyond: 17, seconds: 1 / 30 }] as const;

let kept: { quality: "high" | "light"; kit: HeroKit } | null = null;

/// Одна комора на всіх героїв: спільні складники завантажуються один раз.
export async function loadHeroAssets(quality: "high" | "light"): Promise<HeroKit> {
  if (kept?.quality !== quality) {
    forgetHeroAssets();
    kept = { quality, kit: new HeroKit(FIGURES_ROOT, quality === "high" ? [1, 2, 3] : [2, 3], quality === "light") };
  }
  return kept!.kit;
}

export function forgetHeroAssets() {
  kept?.kit.dispose();
  kept = null;
}

const RETRY_MS = 15_000;
const resting = new WeakSet<() => void>();

/// Чи вже можна поставити цього героя моделлю; інакше кличе onReady, коли його складники прийдуть або час спробувати знову.
export function prepareHero(kit: HeroKit, look: HeroAppearance, onReady: () => void): boolean {
  const parts = listParts(buildLookFromRecipe(look));
  if (kit.peek(parts)) return true;
  kit.load(parts).then(onReady, (error: unknown) => {
    console.error("Модель героя не завантажилась", error);
    retryLater(onReady);
  });
  return false;
}

/// Скільки б героїв не дійшло, сцена перепитує всіх одним разом.
function retryLater(onReady: () => void) {
  if (resting.has(onReady)) return;
  resting.add(onReady);
  setTimeout(() => {
    resting.delete(onReady);
    onReady();
  }, RETRY_MS);
}

export class HeroFigure implements ActorFigure {
  readonly root = new Group();
  readonly height: number;
  private hero: TailoredHero | null = null;
  private readonly steps;
  private detail: Detail = 3;
  private isDown = false;
  private isProne = false;
  private isAlert = false;
  private isDisposed = false;
  private wasSeen = false;
  private waited = 0;
  private isWading = false;

  constructor(shared: SharedUniforms, kit: HeroKit, private readonly recipe: HeroAppearance, findGround: FindGround, seed: number, quality: "high" | "light") {
    this.steps = SWITCH[quality];
    this.height = recipe.body.heightCm / 100;
    const look = buildLookFromRecipe(recipe);
    const parts = listParts(look);
    const build = (assets: HeroAssets) => {
      if (this.isDisposed) return;
      this.hero = new TailoredHero(shared, assets, look, (x, y, z, hasSteep) => findGround(x, y - SOLE_LIFT, z, hasSteep) + SOLE_LIFT, seed);
      this.hero.setDetail(this.detail);
      this.root.add(this.hero.root);
      this.showPose();
      this.hero.motion.setProne(this.isProne, true);
      if (this.isDown) this.lieDown(this.hero);
    };
    const ready = kit.peek(parts);
    if (ready) build(ready);
    else kit.load(parts).then(build).catch((error: unknown) => console.error("Модель героя не завантажилась", error));
  }

  update({ spot, yaw, speed, way, lookAt, camera }: FigureBearing, wind: Vector3, seconds: number) {
    const { hero } = this;
    if (!hero) return;
    this.setWading(way === "climb" || way === "swim");
    if (!this.root.visible) {
      this.wasSeen = false;
      return;
    }
    if (!this.wasSeen) this.appear(hero);
    const distance = camera.distanceTo(spot);
    this.tuneDetail(hero, distance);
    this.waited += seconds;
    if (this.waited < (FAR.find(({ beyond }) => distance > beyond)?.seconds ?? 0) - 0.002) return;
    hero.update({ spot: spot.clone().setY(spot.y + SOLE_LIFT), yaw, speed, way, lookAt: this.isDown ? null : lookAt }, wind, this.waited);
    this.waited = 0;
  }

  play(act: ActName) {
    return this.isDown || !this.hero ? 0 : this.hero.play(act);
  }

  findForwardHand = () => this.hero?.motion.findForwardHand() ?? null;

  setDown(isDown: boolean, isInstant: boolean) {
    if (isDown === this.isDown) return;
    this.isDown = isDown;
    this.hero?.play(isDown ? "fall" : "rise");
    if (isInstant) this.hero?.motion.finish();
  }

  setProne(isProne: boolean, isInstant: boolean) {
    this.isProne = isProne;
    this.hero?.motion.setProne(isProne, isInstant);
  }

  setAlert(isAlert: boolean) {
    if (isAlert === this.isAlert) return;
    this.isAlert = isAlert;
    this.showPose();
  }

  jumpTo() {
    this.hero?.motion.jumpTo();
  }

  dispose() {
    this.isDisposed = true;
    this.hero?.dispose();
    this.root.removeFromParent();
  }

  private showPose() {
    this.hero?.hold(this.isWading ? "rest" : this.isAlert ? "armed" : this.recipe.pose);
  }

  /// Руками, що гребуть чи тримаються за стіну, зброю не тримають.
  private setWading(isWading: boolean) {
    if (isWading === this.isWading) return;
    this.isWading = isWading;
    this.showPose();
  }

  /// Поки героя не було видно, його поза стояла: показуємо її одразу на новому місці.
  private appear(hero: TailoredHero) {
    this.wasSeen = true;
    this.waited = 0;
    hero.motion.jumpTo();
    if (this.isDown) hero.motion.finish();
  }

  private lieDown(hero: TailoredHero) {
    hero.play("fall");
    hero.motion.finish();
  }

  private tuneDetail(hero: TailoredHero, distance: number) {
    const began = performance.now();
    if (began < restUntil) return;
    hero.setDetail(this.pickDetail(distance), SLICE_MS, distance < CLOSE_UNTIL);
    const spent = performance.now() - began;
    if (spent > NOTICED_MS) restUntil = began + spent * (1 + REST_SHARE);
  }

  private pickDetail(distance: number): Detail {
    const pick = (margin: number): Detail => this.steps.find(({ upTo }) => distance < upTo * margin)?.detail ?? 3;
    const [near, far] = [pick(SWITCH_MARGIN), pick(1 / SWITCH_MARGIN)];
    this.detail = near === far ? near : this.detail === near || this.detail === far ? this.detail : near;
    return this.detail;
  }
}
