import type { Object3D, Texture } from "three";
import { buildModelKey, CREATURE_PARTS, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { DYES } from "@/rules/world3d/creatures/creature-dyes";
import type { FindGround } from "../motion/foot-planter";
import type { SharedUniforms } from "../world-material";
import { assembleMold } from "./creature-assembly";
import { CreatureFigure } from "./creature-figure";
import { loadCreatureMold, loadStrandAtlas } from "./creature-pack";
import { Herd } from "./herd";

/// Двір істот одного поля: вантажить моделі, коли вони вперше потрібні, і прибирає ті, яких на полі не лишилось.
export class CreatureYard {
  private readonly herds = new Map<string, Herd>();
  private readonly coming = new Map<string, Promise<void>>();
  private readonly leaving = new AbortController();
  private strands: Promise<Texture> | null = null;

  constructor(private readonly scene: Object3D, private readonly shared: SharedUniforms, private readonly quality: "high" | "light") {}

  has = (recipe: CreatureRecipe) => this.herds.has(buildModelKey(recipe));

  /// Повторний виклик чекає на те саме завантаження; після збою можна спробувати ще раз.
  load(recipe: CreatureRecipe): Promise<void> {
    const model = buildModelKey(recipe);
    if (this.herds.has(model)) return Promise.resolve();
    const known = this.coming.get(model);
    if (known) return known;
    const coming = this.bring(model, recipe).finally(() => this.coming.delete(model));
    this.coming.set(model, coming);
    return coming;
  }

  build(recipe: CreatureRecipe, findGround: FindGround, seed: number): CreatureFigure | null {
    const model = buildModelKey(recipe);
    const herd = this.herds.get(model);
    return herd ? new CreatureFigure(herd, { scale: recipe.scale, dyes: DYES[recipe.dyes] }, findGround, seed, this.quality, () => this.release(model)) : null;
  }

  dispose() {
    this.leaving.abort();
    this.herds.forEach((herd) => herd.dispose());
    this.herds.clear();
    void this.strands?.then((texture) => texture.dispose()).catch(() => undefined);
  }

  private async bring(model: string, recipe: CreatureRecipe) {
    const { signal } = this.leaving;
    this.strands ??= loadStrandAtlas(signal).catch((error) => {
      this.strands = null;
      throw error;
    });
    const read = (name: string) => loadCreatureMold(name, this.quality, signal);
    const takeParts = async () => Object.fromEntries(await Promise.all(CREATURE_PARTS.flatMap((part) => (recipe[part] ? [read(recipe[part]).then((mold) => [part, mold] as const)] : []))));
    const [host, parts, strands] = await Promise.all([read(recipe.body), takeParts(), this.strands]);
    if (signal.aborted) return;
    const herd = new Herd(assembleMold(host, parts), this.shared, strands);
    this.herds.set(model, herd);
    this.scene.add(herd);
  }

  private release(model: string) {
    const herd = this.herds.get(model);
    if (herd?.size) return;
    herd?.dispose();
    this.herds.delete(model);
  }
}
