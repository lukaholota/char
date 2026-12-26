import { Vector3 } from "three";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import type { HeroPose } from "@/rules/world3d/heroes/items";
import type { ActName } from "../motion/hero-motion";
import { HeroKit, type HeroParts } from "./hero-kit";
import { buildLookFromRecipe } from "./look-from-recipe";
import { StudioStage, type StudioLight } from "./studio-stage";
import { listParts, TailoredHero } from "./tailored-hero";

export type { StudioLight } from "./studio-stage";

/// Кадр: висота погляду в частках зросту, поворот і нахил у радіанах, відстань у метрах для героя 1,8 м.
export type StudioShot = { height: number; yaw: number; pitch: number; distance: number };
export const STUDIO_SHOTS = {
  body: { height: 0.5, yaw: 0.45, pitch: 0.05, distance: 5.4 },
  torso: { height: 0.72, yaw: 0.4, pitch: 0.03, distance: 2.9 },
  portrait: { height: 0.915, yaw: 0.4, pitch: 0, distance: 1.4 },
} as const satisfies Record<string, StudioShot>;

const AUTHOR_HEIGHT = 1.8;
const SETTLE_SECONDS = 1.2;
const STILL_AIR = new Vector3();

/// Майстерня героя без інтерфейсу: показати рецепт, змінити параметр, зняти портрет. Комора пам'ятає файли, тож зміна повзунка не вантажить нічого.
export class HeroStudio {
  private readonly stage: StudioStage;
  private readonly kit: HeroKit;
  private hero: TailoredHero | null = null;
  private recipe: HeroRecipe | null = null;
  private head: HeroParts["head"] | null = null;
  private asked = 0;
  /// Наскільки поза зсунула голову від рівної постави: кадр обличчя йде за нею.
  private readonly headShift = new Vector3();

  constructor(canvas: HTMLCanvasElement, root: string, private readonly quality: "high" | "light") {
    this.stage = new StudioStage(canvas);
    this.kit = new HeroKit(root, [quality === "high" ? 0 : 1], quality === "light");
  }

  resize(width: number, height: number, ratio: number) {
    this.stage.resize(width, height, ratio);
  }

  /// false — поки складники вантажились, попросили вже інший рецепт.
  async show(recipe: HeroRecipe): Promise<boolean> {
    const asked = ++this.asked;
    const look = buildLookFromRecipe(recipe);
    this.kit.keepSharp(this.head ? [this.head, look.head] : [look.head]);
    const assets = await this.kit.load(listParts(look));
    if (asked !== this.asked) return false;
    const hero = new TailoredHero(this.stage.shared, assets, look, () => 0);
    hero.setDetail(this.quality === "high" ? 0 : 1);
    hero.hold(recipe.pose);
    this.hero?.dispose();
    [this.hero, this.recipe, this.head] = [hero, recipe, look.head];
    this.kit.keepSharp([look.head]);
    this.stage.scene.add(hero.root);
    for (let passed = 0; passed < SETTLE_SECONDS; passed += 1 / 30) this.move(1 / 30);
    this.headShift.copy(findHeadShift(hero));
    this.kit.loadActs().catch((error: unknown) => console.error("Рухи дій не завантажились", error));
    return true;
  }

  /// Діє з наступного render(): сцена й герой лишаються ті самі.
  setLight(light: StudioLight) {
    this.stage.setLight(light);
  }

  hold(pose: HeroPose) {
    this.hero?.hold(pose);
  }

  play(act: ActName) {
    this.hero?.play(act);
  }

  render({ height, yaw, pitch, distance }: StudioShot, seconds: number) {
    if (!this.recipe) return;
    const tall = this.recipe.body.heightCm / 100;
    this.move(seconds);
    const target = new Vector3(0, tall * height, 0).addScaledVector(this.headShift, Math.min(1, Math.max(0, (height - 0.5) / 0.4)));
    this.stage.look(target, yaw, pitch, (distance * tall) / AUTHOR_HEIGHT);
    this.stage.render(seconds);
  }

  /// Полотно не зберігає намальованого, тому кадр знімається одразу після малювання.
  takePortrait(shot: StudioShot = STUDIO_SHOTS.portrait): Promise<Blob | null> {
    this.render(shot, 0);
    return new Promise((done) => this.stage.renderer.domElement.toBlob(done, "image/webp", 0.9));
  }

  dispose() {
    this.asked += 1;
    this.hero?.dispose();
    this.hero = null;
    this.kit.dispose();
    this.stage.dispose();
  }

  private move(seconds: number) {
    if (!this.hero) return;
    this.hero.update({ spot: new Vector3(0, 0, 0), yaw: 0, speed: 0 }, STILL_AIR, seconds);
    this.headShift.lerp(findHeadShift(this.hero), 1 - Math.exp(-seconds * 3));
  }
}

const findHeadShift = ({ rig }: TailoredHero) => rig.findSpot("head").clone().sub(rig.findRest("head"));
