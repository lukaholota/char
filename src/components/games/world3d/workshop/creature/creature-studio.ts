import { Vector3 } from "three";
import { buildModelKey, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import type { CreatureFigure } from "../../creatures/creature-figure";
import type { CreatureFacts } from "../../creatures/creature-pack";
import { CreatureYard } from "../../creatures/creature-yard";
import { Herd } from "../../creatures/herd";
import { StudioStage } from "../../hero/studio-stage";
import { isSameCreature } from "@/rules/world3d/workshop/creature-look";
import type { ActName, Studio, StudioLight, StudioShot, ViewerQuality } from "../look-viewer";

/// Метри при розмірі 1; довжина — від носа до кінця хвоста.
export type CreatureMeasure = { height: number; length: number };
type Pose = { recipe: CreatureRecipe; figure: CreatureFigure; middle: Vector3; head: Vector3; tall: number };

const PREVIEW_HEIGHT = 1.8;
/// Довге тіло збоку займає кадр завширшки, а не заввишки.
const LENGTH_SHARE = 0.75;
const WHOLE_BODY = 5.4;
const HEAD_ONLY = 1.6;
const FAREST = 34;
const SETTLE_SECONDS = 1.2;
const STILL_AIR = new Vector3();

/// Майстерня істоти: на екрані змій і дракон однакові завбільшки, а справжній розмір каже onMeasure.
export class CreatureStudio implements Studio<CreatureRecipe> {
  private readonly stage: StudioStage;
  private readonly yard: CreatureYard;
  private surfaces: Promise<void> | null = null;
  private pose: Pose | null = null;
  private asked = 0;
  private aspect = 1;

  constructor(canvas: HTMLCanvasElement, private readonly quality: ViewerQuality, private readonly onMeasure: (measure: CreatureMeasure) => void) {
    this.stage = new StudioStage(canvas);
    this.yard = new CreatureYard(this.stage.scene, this.stage.shared, quality);
  }

  resize(width: number, height: number, ratio: number) {
    this.aspect = width / Math.max(1, height);
    this.stage.resize(width, height, ratio);
  }

  async show(recipe: CreatureRecipe) {
    const asked = ++this.asked;
    this.surfaces ??= this.stage.paintSurfaces(this.quality === "high" ? 1024 : 512).catch((error) => {
      this.surfaces = null;
      throw error;
    });
    await Promise.all([this.yard.load(recipe), this.surfaces]);
    if (asked !== this.asked) return;
    const facts = this.findFacts(recipe);
    if (!facts) throw new Error("Моделі істоти немає в студії");
    /// Розмір на превʼю не змінюється, тож повзунок не має збирати фігуру наново.
    if (this.pose && isSameCreature({ ...recipe, scale: 1 }, { ...this.pose.recipe, scale: 1 })) return;
    const old = this.pose?.figure;
    this.pose = this.place(recipe, facts);
    old?.dispose();
    for (let passed = 0; passed < SETTLE_SECONDS; passed += 1 / 30) this.move(1 / 30);
  }

  setLight(light: StudioLight) {
    this.stage.setLight(light);
  }

  play(act: ActName) {
    this.pose?.figure.play(act);
  }

  /// Що ближче камера, то більше погляд іде від середини тіла до голови.
  render({ height, yaw, pitch, distance }: StudioShot, seconds: number) {
    if (!this.pose) return;
    const { middle, head, tall } = this.pose;
    const closeness = Math.min(1, Math.max(0, (WHOLE_BODY - distance) / (WHOLE_BODY - HEAD_ONLY)));
    const target = middle.clone().lerp(head, closeness);
    target.y += (height - 0.5) * tall;
    this.move(seconds);
    this.stage.look(target, yaw, pitch, Math.min(FAREST, distance * Math.max(1, 1.05 / this.aspect)));
    this.stage.render(seconds);
  }

  dispose() {
    this.asked += 1;
    this.pose?.figure.dispose();
    this.pose = null;
    this.yard.dispose();
    this.stage.dispose();
  }

  private findFacts(recipe: CreatureRecipe): CreatureFacts | null {
    const model = buildModelKey(recipe);
    const herd = this.stage.scene.children.find((child): child is Herd => child instanceof Herd && child.mold.facts.name === model);
    return herd?.mold.facts ?? null;
  }

  private place(recipe: CreatureRecipe, facts: CreatureFacts): Pose | null {
    const [low, high] = [new Vector3(Infinity, 0, Infinity), new Vector3(-Infinity, facts.height, -Infinity)];
    const spots = facts.bones.map(({ at }) => new Vector3(...at));
    spots.forEach(({ x, z }) => (low.set(Math.min(low.x, x), 0, Math.min(low.z, z)), high.set(Math.max(high.x, x), facts.height, Math.max(high.z, z))));
    const size = high.clone().sub(low);
    this.onMeasure({ height: facts.height, length: size.z });
    const scale = PREVIEW_HEIGHT / Math.max(size.y, size.x * LENGTH_SHARE, size.z * LENGTH_SHARE);
    const figure = this.yard.build({ ...recipe, scale }, () => 0, 0.42);
    if (!figure) return null;
    const middle = low.add(high).multiplyScalar(scale / 2);
    const head = spots[facts.bones.findIndex(({ name }) => name === facts.neck.at(-1))]?.multiplyScalar(scale) ?? middle;
    return { recipe, figure, middle, head, tall: size.y * scale };
  }

  private move(seconds: number) {
    this.pose?.figure.update({ spot: new Vector3(), yaw: 0, speed: 0, lookAt: null, camera: this.stage.camera.position, cameraPitch: 0 }, STILL_AIR, seconds);
  }
}
