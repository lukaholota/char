import { Group, Mesh, type Material } from "three";
import type { HeroGear } from "@/rules/world3d/heroes/items";
import { createCostumeMaterial } from "../hero/costume-material";
import type { HeroKit } from "../hero/hero-kit";
import { listGearModels } from "../hero/tailored-carry";
import { buildProp, type PropPack } from "../hero/tailored-parts";
import { BowDraw } from "../motion/bow-draw";
import type { ImportedBody } from "../motion/imported-body";
import type { SharedUniforms } from "../world-material";
import { loadHeroAssets } from "./hero-figure";

/// Речі, які тримає модель із файлу: сітки ті самі, що й у героїв, а місце кожній дає тіло.
export class HeldGear {
  readonly root = new Group();
  private bow: BowDraw | null = null;

  constructor(packs: ReadonlyMap<string, PropPack>, private readonly material: Material) {
    for (const [name, pack] of packs) this.root.add(Object.assign(new Mesh(buildProp(pack), material), { name, matrixAutoUpdate: false, castShadow: true, receiveShadow: true }));
  }

  follow(body: ImportedBody) {
    const { places, string, findFingers } = body.placeGear();
    places.forEach((place, name) => this.root.getObjectByName(name)?.matrix.copy(place));
    const place = places.get("bow");
    if (place && string !== null) this.bow ??= this.stringBow();
    if (place) this.bow?.pull(place, string === null ? null : findFingers(place), string ?? 0);
    this.root.updateMatrixWorld(true);
  }

  dispose() {
    this.root.removeFromParent();
    this.bow?.dispose();
    this.root.traverse((part) => part instanceof Mesh && part.geometry.dispose());
  }

  private stringBow(): BowDraw {
    const bow = new BowDraw(this.root.getObjectByName("bow") as Mesh, this.material);
    this.root.add(bow.group);
    return bow;
  }
}

/// Комора зброї для моделей із файлів: матеріал один на всіх, тканина спільна з героями.
/// shortcut: одна деталізація на всі відстані; додати рівні, коли зі зброєю стоятимуть десятки таких моделей.
export class GearRack {
  private constructor(private readonly kit: HeroKit, private readonly material: Material) {}

  static async open(shared: SharedUniforms, quality: "high" | "light"): Promise<GearRack> {
    const kit = await loadHeroAssets(quality);
    return new GearRack(kit, createCostumeMaterial(shared, await kit.openCloth()));
  }

  raise = async (gear: HeroGear) => new HeldGear(await this.kit.loadProps(listGearModels(gear), this.kit.details[0]), this.material);

  dispose() {
    this.material.dispose();
  }
}
