import { Box3, MathUtils, Mesh, Vector3 } from "three";
import { HEIGHT_RANGE_CM, type HeroRecipe } from "@/rules/world3d/appearance";
import type { HeroPose } from "@/rules/world3d/heroes/items";
import type { ActName } from "../motion/hero-motion";
import { HeroKit, type Detail, type HeroAssets, type HeroParts } from "./hero-kit";
import { buildLookFromRecipe } from "./look-from-recipe";
import { findFit, measureAct } from "./studio-reach";
import { StudioStage, type StudioLight } from "./studio-stage";
import { HeroCarry, listGearModels } from "./tailored-carry";
import { listParts, TailoredHero, type HeroLook } from "./tailored-hero";

export type { StudioLight } from "./studio-stage";

/// Кадр: висота погляду в частках зросту, поворот і нахил у радіанах, відстань у метрах для героя 1,8 м.
export type StudioShot = { height: number; yaw: number; pitch: number; distance: number };
export const STUDIO_SHOTS = {
  body: { height: 0.49, yaw: 0.45, pitch: 0.05, distance: 4.5 },
  torso: { height: 0.72, yaw: 0.4, pitch: 0.03, distance: 2.9 },
  portrait: { height: 0.915, yaw: 0.4, pitch: 0, distance: 1.4 },
} as const satisfies Record<string, StudioShot>;

const AUTHOR_HEIGHT = 1.8;
const SETTLE_SECONDS = 1.2;
const STILL_AIR = new Vector3();
/// Поки камера спереду, герой дивиться в неї; збоку погляд вільний, інакше профілю не побачити.
const MEETS_CAMERA = 0.7;
/// Скільки мілісекунд кадру йде на перезбирання рівня.
const SLICE_MS = 4;
/// Те саме, коли повзунок чекає нового героя: решту кадру лишаємо камері й самому повзунку.
const BUILD_SLICE_MS = 12;
/// Ціль, до якої герой ступає найдалі: ближча камера лише вкорочує випад.
const FAR_FACE = new Vector3(0, 1.6, 9);
/// Герой уже відступив на своє місце.
const HOME = 0.05;

/// Майстерня героя без інтерфейсу: показати рецепт, змінити параметр, зняти портрет. Комора пам'ятає файли, тож зміна повзунка не вантажить нічого.
export class HeroStudio {
  private readonly stage: StudioStage;
  private readonly kit: HeroKit;
  private hero: TailoredHero | null = null;
  /// Останній намальований герой живе до першого кадру нового: інакше three викидає шейдери разом із його матеріалами й на кожну зміну компілює їх заново.
  private retired: TailoredHero | null = null;
  private shown = "";
  private recipe: HeroRecipe | null = null;
  private worn: { look: HeroLook; assets: HeroAssets; pose: HeroPose } | null = null;
  private acting: ActName | null = null;
  /// Де бувають тіло й зброя в кожній уже показаній дії цього героя.
  private readonly reaches = new Map<string, readonly Vector3[]>();
  private head: HeroParts["head"] | null = null;
  private readonly detail: Detail;
  private asked = 0;
  /// Наскільки поза зсунула голову від рівної постави: кадр обличчя йде за нею.
  private readonly headShift = new Vector3();

  constructor(canvas: HTMLCanvasElement, root: string, quality: "high" | "light") {
    this.stage = new StudioStage(canvas, quality);
    this.detail = quality === "high" ? 0 : 1;
    this.kit = new HeroKit(root, [this.detail], quality === "light");
  }

  resize(width: number, height: number, ratio: number) {
    this.stage.resize(width, height, ratio);
  }

  /// false — поки складники вантажились, попросили вже інший рецепт.
  async show(recipe: HeroRecipe): Promise<boolean> {
    const asked = ++this.asked, wanted = JSON.stringify(recipe);
    if (wanted === this.shown) return true;
    const look = buildLookFromRecipe(recipe);
    this.kit.keepSharp(this.head ? [this.head, look.head] : [look.head]);
    const assets = await this.kit.load(listParts(look));
    if (asked !== this.asked) return false;
    const hero = this.buildHero(look, assets);
    /// Старий герой лишається на екрані, доки новий збирається уривками.
    while (hero.setDetail(this.detail, this.hero ? BUILD_SLICE_MS : Infinity)) {
      await new Promise(requestAnimationFrame);
      if (asked !== this.asked) {
        hero.dispose();
        return false;
      }
    }
    hero.hold(recipe.pose);
    this.retire(this.hero);
    [this.shown, this.hero, this.recipe, this.head, this.worn, this.acting] = [wanted, hero, recipe, look.head, { look, assets, pose: recipe.pose }, null];
    this.reaches.clear();
    this.kit.keepSharp([look.head]);
    this.stage.scene.add(hero.root);
    for (let passed = 0; passed < SETTLE_SECONDS; passed += 1 / 30) this.move(1 / 30);
    this.headShift.copy(findHeadShift(hero));
    this.kit.loadActs().catch((error: unknown) => console.error("Рухи дій не завантажились", error));
    return true;
  }

  /// Діє з наступного render(): сцена й герой лишаються ті самі.
  setLight(light: StudioLight): Promise<void> {
    return this.stage.setLight(light);
  }

  hold(pose: HeroPose) {
    this.hero?.hold(pose);
    if (this.worn) this.worn.pose = pose;
    this.reaches.clear();
  }

  play(act: ActName) {
    this.hero?.play(act);
    this.acting = act;
  }

  /// Поки триває дія, той самий вид із відстані, з якої рух зі зброєю весь у кадрі.
  widen(shot: StudioShot): StudioShot {
    const points = this.isActing() ? this.findReach(shot.yaw) : null;
    if (!points || !this.recipe) return shot;
    const frame = this.findFrame(shot.distance), size = frame / AUTHOR_HEIGHT;
    const { whole, distance, rise } = findFit(points, this.findTarget(shot.height, frame), shot, this.stage.camera);
    if (whole <= shot.distance * size) return shot;
    return { ...shot, height: shot.height + rise / frame, distance: Math.max(shot.distance, distance / size) };
  }

  render({ height, yaw, pitch, distance }: StudioShot, seconds: number) {
    if (!this.recipe) return;
    const frame = this.findFrame(distance);
    this.move(seconds);
    this.stage.look(this.findTarget(height, frame), yaw, pitch, (distance * frame) / AUTHOR_HEIGHT);
    this.stage.render(seconds);
    this.retired?.dispose();
    this.retired = null;
  }

  /// Полотно не зберігає намальованого, тому кадр знімається одразу після малювання.
  takePortrait(shot: StudioShot = STUDIO_SHOTS.portrait): Promise<Blob | null> {
    const { light } = this.stage;
    void this.stage.setLight("studio");
    this.render(shot, 0);
    const portrait = new Promise<Blob | null>((done) => this.stage.renderer.domElement.toBlob(done, "image/webp", 0.9));
    void this.stage.setLight(light);
    return portrait;
  }

  dispose() {
    this.asked += 1;
    this.retired?.dispose();
    this.hero?.dispose();
    this.hero = null;
    this.kit.dispose();
    this.stage.dispose();
  }

  private retire(hero: TailoredHero | null) {
    if (this.retired) return hero?.dispose();
    hero?.root.removeFromParent();
    this.retired = hero;
  }

  private buildHero(look: HeroLook, assets: HeroAssets) {
    return new TailoredHero(this.stage.shared, assets, look, () => 0, 0, matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  /// Метри, під які ставиться камера. Увесь зріст знімається під найвищого героя, щоб повзунок зросту було видно; що ближче, то більше кадр міряється самим героєм.
  private findFrame(distance: number) {
    const tall = (this.recipe?.body.heightCm ?? 180) / 100;
    const { body, torso } = STUDIO_SHOTS;
    const whole = MathUtils.clamp((distance - torso.distance) / (body.distance - torso.distance), 0, 1);
    return tall + (HEIGHT_RANGE_CM.high / 100 - tall) * whole;
  }

  private findTarget(height: number, frame: number) {
    return new Vector3(0, frame * height, 0).addScaledVector(this.headShift, Math.min(1, Math.max(0, (height - 0.5) / 0.4)));
  }

  private isActing() {
    if (this.acting && this.hero && (this.hero.motion.isActing || this.hero.root.position.z > HOME)) return true;
    this.acting = null;
    return false;
  }

  private findReach(yaw: number): readonly Vector3[] | null {
    const { hero, worn, acting } = this;
    if (!hero || !worn || !acting) return null;
    const isFacing = hero.root.position.z > HOME || Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw))) < MEETS_CAMERA;
    const key = `${acting} ${isFacing}`, known = this.reaches.get(key);
    if (known) return known;
    const { look, assets, pose } = worn, ghost = this.buildHero(look, assets);
    const hasCloak = [...assets.grades.values()][0].wear.some(({ slot, extras }) => slot === "cloak" && !!extras?.length);
    const carry = new HeroCarry(ghost.rig, look.gear, look.height / AUTHOR_HEIGHT, hasCloak);
    const points = measureAct({ ghost, carry, boxes: this.measureGear(look), pose, act: acting, lookAt: isFacing ? FAR_FACE : null });
    ghost.dispose();
    if (points) this.reaches.set(key, points);
    return points;
  }

  private measureGear({ gear }: HeroLook): Map<string, Box3> {
    return new Map(listGearModels(gear).flatMap((name) => {
      const model = this.hero?.root.getObjectByName(name);
      if (!(model instanceof Mesh)) return [];
      model.geometry.computeBoundingBox();
      return [[name, model.geometry.boundingBox as Box3] as const];
    }));
  }

  private move(seconds: number) {
    if (!this.hero) return;
    /// Після першого кадру доїздить міміка: рівень перезбирається уривками.
    this.hero.setDetail(this.detail, SLICE_MS);
    const { position } = this.stage.camera;
    const lookAt = Math.abs(Math.atan2(position.x, position.z)) < MEETS_CAMERA ? position.clone() : null;
    this.hero.update({ spot: new Vector3(0, 0, 0), yaw: 0, speed: 0, lookAt }, STILL_AIR, seconds);
    this.headShift.lerp(findHeadShift(this.hero), 1 - Math.exp(-seconds * 3));
  }
}

const findHeadShift = ({ rig }: TailoredHero) => rig.findSpot("head").clone().sub(rig.findRest("head"));
