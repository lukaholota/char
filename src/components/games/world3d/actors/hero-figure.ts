import { Group, type Vector3 } from "three";
import type { HeroAppearance } from "@/rules/world3d/appearance";
import { finishStepsWithRests, type Steps } from "@/rules/world3d/movement/steps";
import { Cage, linkHead } from "../hero/cage";
import { HeroKit, type Detail, type HeroAssets } from "../hero/hero-kit";
import { buildLookFromRecipe } from "../hero/look-from-recipe";
import { findStrandDetail } from "../hero/strand-detail";
import { listParts, TailoredHero } from "../hero/tailored-hero";
import { openStrands, shapeHead } from "../hero/tailored-parts";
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
/// Скількох точок речі вистачає на один крок примірки.
const FIT_SPOTS = 32;
/// Між появою двох героїв сцена встигає намалювати кадр і відповісти на дотик.
const NEXT_HERO_MS = 40;
const [failed, queued] = [new WeakSet<() => void>(), new WeakSet<() => void>()];
const fittings = new WeakMap<HeroAssets, { isDone: boolean; done: Promise<void> }>();
let fittingLine: Promise<unknown> = Promise.resolve();
let nextHeroAt = 0;

/// Чи вже можна поставити цього героя моделлю; інакше кличе onReady, коли його складники прийдуть, одяг буде приміряно або час спробувати знову.
export function prepareHero(kit: HeroKit, look: HeroAppearance, onReady: () => void): boolean {
  const parts = listParts(buildLookFromRecipe(look));
  const assets = kit.peek(parts);
  if (!assets) {
    kit.load(parts).then(onReady, (error: unknown) => {
      console.error("Модель героя не завантажилась", error);
      askLater(failed, onReady, RETRY_MS);
    });
    return false;
  }
  const fitting = fittings.get(assets) ?? startFitting(assets, () => kit.peek(parts) !== null);
  if (!fitting.isDone) {
    void fitting.done.then(() => fitting.isDone && onReady());
    return false;
  }
  const rest = nextHeroAt - performance.now();
  if (rest > 0) askLater(queued, onReady, rest);
  return rest <= 0;
}

/// Скільки б героїв не дійшло, сцена перепитує всіх одним разом.
function askLater(waiting: WeakSet<() => void>, onReady: () => void, delay: number) {
  if (waiting.has(onReady)) return;
  waiting.add(onReady);
  setTimeout(() => {
    waiting.delete(onReady);
    onReady();
  }, delay);
}

/// Героїв приміряємо по одному: разом їхні порції забрали б цілий кадр.
function startFitting(assets: HeroAssets, isNeeded: () => boolean) {
  const rest = () => new Promise((resolve) => setTimeout(resolve));
  const done = fittingLine.then(() => finishStepsWithRests(fitWear(assets, isNeeded), rest, SLICE_MS)).catch((error: unknown) => {
    console.error("Одяг героя не приміряно наперед", error);
    return isNeeded();
  }).then((isDone) => { fitting.isDone = isDone; });
  const fitting = { isDone: false, done };
  fittings.set(assets, fitting);
  fittingLine = done;
  return fitting;
}

/// Зв'язки простору з тілом і головою однакові для всіх героїв, але перший рахує їх пів секунди. Наповнюємо їх порціями ще до появи моделі.
function* fitWear(assets: HeroAssets, isNeeded: () => boolean): Steps<boolean> {
  for (const [cage, spots, width] of listFitted(assets)) for (let at = 0; at < spots.length; at += FIT_SPOTS * width) {
    if (!isNeeded()) return false;
    cage.push(spots.subarray(at, at + FIT_SPOTS * width), width);
    yield;
  }
  return true;
}

/// Точки одягу й пасом, які герой зсуне за своєю статурою. До появи героя є лише найдальший рівень: брів і вій, що мають власну клітку, на ньому нема.
function* listFitted({ links, grades }: HeroAssets): Generator<[Cage, Float32Array, number]> {
  const body = new Cage(links, links.rests);
  for (const [detail, { head: pack, morphs, wear, strands }] of grades) {
    const { plain } = shapeHead(pack, morphs, {});
    const head = new Cage(linkHead(pack, plain).wide, plain);
    for (const { read, space, eyes, offsetStep, extras } of wear) {
      /// Кістки плаща й хвоста.
      if (extras) yield [body, Float32Array.from(extras.flatMap(({ head: from, tail: to }) => [...from, ...to])), 3];
      /// Чужа голова сідає як є, без зсуву.
      if (space === "head" && eyes) continue;
      yield [space === "head" ? head : body, Float32Array.from(read("rests"), (value) => value * offsetStep), 3];
    }
    for (const [name, locks] of strands) {
      const { spots, count, points } = openStrands(locks, findStrandDetail(name, detail)?.share ?? 0, null, {});
      yield [head, (spots.image.data as Float32Array).subarray(0, count * points * 4), 4];
    }
  }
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
      nextHeroAt = performance.now() + NEXT_HERO_MS;
    };
    const ready = kit.peek(parts);
    if (ready) build(ready);
    else kit.load(parts).then(build).catch((error: unknown) => console.error("Модель героя не завантажилась", error));
  }

  update({ spot, yaw, speed, way, stride, lookAt, camera }: FigureBearing, wind: Vector3, seconds: number) {
    const { hero } = this;
    if (!hero) return;
    this.setWading(way === "climb" || way === "swim");
    if (!this.root.visible) {
      this.wasSeen = false;
      return;
    }
    const hasAppeared = !this.wasSeen;
    if (hasAppeared) this.appear(hero);
    const distance = camera.distanceTo(spot);
    this.tuneDetail(hero, distance);
    this.waited += seconds;
    if (!hasAppeared && this.waited < (FAR.find(({ beyond }) => distance > beyond)?.seconds ?? 0) - 0.002) return;
    hero.update({ spot: spot.clone().setY(spot.y + SOLE_LIFT), yaw, speed, way, stride, lookAt: this.isDown ? null : lookAt }, wind, this.waited);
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
