import { Box3, BufferAttribute, Matrix4, Vector3, type BufferGeometry, type Material } from "three";
import type { LootShape } from "@/rules/world3d/loot-shapes";
import type { PropModel } from "@/rules/world3d/props";
import { loadHeroAssets } from "../actors/hero-figure";
import { findPropDraw } from "../draw-props";
import { createCostumeMaterial } from "../hero/costume-material";
import { loadHeroPack } from "../hero/hero-pack";
import { buildProp, type PropPack, type WearPack } from "../hero/tailored-parts";
import { createDice, hashText, MeshWriter } from "../mesh-writer";
import { needModels } from "../prop-models";
import { hoop, ring } from "../prop-parts";
import type { WorldStage } from "../world-stage";

/// pair — на скільки метрів зсунути до середини ліву й праву річ, скроєні на розведені руки.
type Pose = { scale?: number; isUpright?: boolean; pair?: number };
type Source = Pose & ({ prop: string } | { worn: string } | { model: PropModel } | { draw: (writer: MeshWriter) => void });
export type LootModel = { geometry: BufferGeometry; material: Material };

/// Дрібне й тонке трохи більше за справжнє: інакше воно губиться в траві.
const SOURCES: Record<LootShape, Source> = {
  sword: { prop: "sword" }, greatsword: { prop: "greatsword" }, rapier: { prop: "rapier" }, dagger: { prop: "dagger", scale: 1.5 }, axe: { prop: "axe", scale: 1.35 }, greataxe: { prop: "axe", scale: 1.8 },
  hammer: { prop: "hammer", scale: 1.3 }, maul: { prop: "hammer", scale: 1.7 }, mace: { prop: "mace", scale: 1.3 }, greatclub: { prop: "mace", scale: 1.6 }, spear: { prop: "spear" }, staff: { prop: "staff" },
  bow: { prop: "bow" }, crossbow: { prop: "crossbow" }, quiver: { prop: "quiver" }, shield: { prop: "shield" }, lute: { prop: "lute" },
  plate: { worn: "knight-cuirass" }, leather: { worn: "ranger-jerkin" }, hide: { worn: "barbarian-fur" }, cloth: { worn: "wizard-robe" }, cloak: { worn: "ranger-cloak" },
  boots: { worn: "bard-boots", isUpright: true, pair: 0.08 }, gloves: { worn: "knight-gauntlets", pair: 0.36 },
  helm: { worn: "knight-helm", isUpright: true, scale: 1.25 }, hat: { worn: "wizard-hat", isUpright: true, scale: 1.25 }, goggles: { worn: "workshop-goggles", isUpright: true, scale: 1.25 },
  bag: { model: "sack", isUpright: true, scale: 0.6 }, book: { model: "openBook", isUpright: true }, scroll: { model: "scrolls", isUpright: true, scale: 0.8 }, rope: { model: "ropeCoil", isUpright: true, scale: 0.75 },
  lantern: { model: "oilLamp", isUpright: true, scale: 1.2 }, candle: { model: "candlestick", isUpright: true, scale: 0.8 }, jug: { model: "jug", isUpright: true, scale: 0.7 }, bowl: { model: "cauldron", isUpright: true, scale: 0.4 },
  carpet: { model: "rug", isUpright: true, scale: 0.45 }, box: { model: "chest", isUpright: true, scale: 0.5 }, barrel: { model: "barrel", isUpright: true, scale: 0.6 },
  potion: { draw: drawPotion, isUpright: true, scale: 1.4 }, ring: { draw: drawRing, isUpright: true }, amulet: { draw: drawAmulet, isUpright: true }, crown: { draw: drawCrown, isUpright: true },
  gem: { draw: drawGem, isUpright: true }, orb: { draw: drawOrb, isUpright: true }, wand: { draw: drawWand, isUpright: true },
};
const FIGURES_ROOT = "/world3d/figures";
const DETAILS = { high: 1, light: 2 } as const;

/// Комора викладеного луту: файли їдуть, лише коли така річ уперше лягла на землю, а доти на її місці торбина.
export class LootModels {
  private readonly ready = new Map<LootShape, LootModel>();
  private readonly asked = new Set<LootShape>();
  private cloth: Promise<Material> | null = null;
  private isGone = false;

  constructor(private readonly stage: Pick<WorldStage, "quality" | "shared" | "materials">, private readonly onArrival: () => void) {}

  find(shape: LootShape): LootModel {
    if (!this.asked.has(shape)) void this.load(shape);
    return this.ready.get(shape) ?? this.ready.get("bag") ?? this.keep("bag", this.drawInWorld(SOURCES.bag));
  }

  dispose() {
    this.isGone = true;
    this.ready.forEach(({ geometry }) => geometry.dispose());
    void this.cloth?.then((material) => material.dispose(), () => undefined);
  }

  private async load(shape: LootShape) {
    this.asked.add(shape);
    try {
      const model = await this.build(SOURCES[shape]);
      if (this.isGone) return model.geometry.dispose();
      this.keep(shape, model);
      this.onArrival();
    } catch (error) {
      /// shortcut: після збою річ лишається торбиною, доки не зміниться викладене; додати повтор за часом, коли це помітять за столом.
      this.asked.delete(shape);
      if (!this.isGone) console.warn("Модель луту лишилась торбиною", shape, error);
    }
  }

  private async build(source: Source): Promise<LootModel> {
    if ("draw" in source) return this.drawInWorld(source);
    if ("model" in source) {
      await needModels([source.model]);
      return this.drawInWorld(source);
    }
    const [pack, material] = await Promise.all([this.loadGear(source), this.openCloth()]);
    return { geometry: layDown(buildProp(pack), source), material };
  }

  private keep(shape: LootShape, model: LootModel): LootModel {
    this.ready.get(shape)?.geometry.dispose();
    this.ready.set(shape, model);
    return model;
  }

  private drawInWorld(source: Source): LootModel {
    const writer = new MeshWriter(this.stage.quality === "light");
    writer.isSheltered = true;
    if ("draw" in source) source.draw(writer);
    if ("model" in source) findPropDraw(source.model)(writer, createDice(hashText(source.model)), null, "green");
    writer.bake();
    return { geometry: layDown(writer.build(), source), material: this.stage.materials.solid };
  }

  private async loadGear(source: { prop: string } | { worn: string }): Promise<PropPack> {
    const detail = DETAILS[this.stage.quality];
    if ("prop" in source) return (await (await loadHeroAssets(this.stage.quality)).loadProps([source.prop], detail)).get(source.prop)!;
    const { read, offsetStep, uvLow, uvSpan } = await loadHeroPack<WearPack>(`${FIGURES_ROOT}/wear/${source.worn}-${detail}.bin`);
    return { uvLow, uvSpan, spotStep: offsetStep, read: (name) => read(name === "spots" ? "rests" : name) };
  }

  private openCloth = () => (this.cloth ??= loadHeroAssets(this.stage.quality).then((kit) => kit.openCloth()).then((cloth) => createCostumeMaterial(this.stage.shared, cloth)));
}

/// Кладе річ плазом: найтонший бік угору, найдовший — уздовж X, низ — на нулі.
function layDown(geometry: BufferGeometry, { scale = 1, isUpright = false, pair = 0 }: Pose): BufferGeometry {
  if (pair) drawTogether(geometry.getAttribute("position") as BufferAttribute, pair);
  if (!isUpright) geometry.applyMatrix4(findFlatTurn(measure(geometry).getSize(new Vector3())));
  geometry.scale(scale, scale, scale);
  const box = measure(geometry);
  const middle = box.getCenter(new Vector3());
  geometry.translate(-middle.x, -box.min.y, -middle.z);
  geometry.computeBoundingSphere();
  return geometry;
}

const measure = (geometry: BufferGeometry) => new Box3().setFromBufferAttribute(geometry.getAttribute("position") as BufferAttribute);

function findFlatTurn(size: Vector3): Matrix4 {
  const [up, , along] = [0, 1, 2].sort((one, other) => size.getComponent(one) - size.getComponent(other)).map((axis) => new Vector3().setComponent(axis, 1));
  return new Matrix4().makeBasis(along, up, along.clone().cross(up)).transpose();
}

function drawTogether(spots: BufferAttribute, shift: number) {
  for (let index = 0; index < spots.count; index += 1) spots.setX(index, spots.getX(index) - Math.sign(spots.getX(index)) * shift);
}

function drawPotion(writer: MeshWriter) {
  writer.use({ layer: "crystal", tint: [0.62, 0.05, 0.08], glow: 0.25 });
  writer.lathe([[0, 0], [0.062, 0.004], [0.08, 0.04], [0.072, 0.085], [0.03, 0.13], [0.024, 0.17], [0.034, 0.178], [0.034, 0.19], [0, 0.19]], 14);
  writer.use({ layer: "timber", tint: [0.6, 0.45, 0.3] });
  writer.lathe([[0.022, 0.188], [0.025, 0.215], [0, 0.217]], 10);
}

function drawRing(writer: MeshWriter) {
  writer.use({ layer: "gold" });
  hoop(writer, ring(0, 0.012, 0, 0.05, "y", 24), 0.012, 8);
  writer.at(0, 0.02, 0.058, () => drawFacets(writer, 0.026), 0, 0.5);
}

function drawAmulet(writer: MeshWriter) {
  writer.use({ layer: "gold" });
  hoop(writer, ring(0, 0.009, -0.07, 0.12, "y", 28), 0.007);
  writer.at(0, 0, 0.1, () => writer.lathe([[0.056, 0], [0.056, 0.014], [0.04, 0.02], [0, 0.02]], 18));
  writer.at(0, 0.024, 0.1, () => drawFacets(writer, 0.034));
}

function drawCrown(writer: MeshWriter) {
  writer.use({ layer: "gold" });
  const [radius, points] = [0.11, 8];
  hoop(writer, ring(0, 0.012, 0, radius, "y", 32), 0.012);
  hoop(writer, ring(0, 0.055, 0, radius, "y", 32), 0.008);
  for (let index = 0; index < points; index += 1) {
    writer.at(0, 0, 0, () => {
      writer.beam([0, 0.01, radius], [0, 0.125, radius * 1.08], 0.03, 0.012);
      writer.at(0, 0.035, radius + 0.012, () => drawFacets(writer, 0.014));
      writer.use({ layer: "gold" });
    }, (index / points) * Math.PI * 2);
  }
}

function drawGem(writer: MeshWriter) {
  drawFacets(writer, 0.085);
}

function drawOrb(writer: MeshWriter) {
  writer.use({ layer: "gold" });
  writer.lathe([[0.07, 0], [0.075, 0.014], [0.045, 0.03], [0.055, 0.045]], 18);
  writer.use({ layer: "crystal", tint: [0.28, 0.42, 0.62], glow: 0.15 });
  const steps = 12;
  writer.lathe(Array.from({ length: steps + 1 }, (_, step) => [Math.sin((step / steps) * Math.PI) * 0.1, 0.13 - Math.cos((step / steps) * Math.PI) * 0.1] as const), 20);
}

function drawWand(writer: MeshWriter) {
  writer.use({ layer: "darkwood" });
  writer.tube([[-0.22, 0.02, 0], [-0.08, 0.017, 0.006], [0.07, 0.014, -0.004], [0.2, 0.012, 0]], [0.018, 0.014, 0.011, 0.008], 8);
  writer.use({ layer: "gold" });
  writer.tube([[-0.09, 0.018, 0.005], [-0.06, 0.017, 0.005]], [0.021], 10);
  writer.at(-0.235, 0.008, 0, () => drawFacets(writer, 0.024));
}

/// Гранований камінь: шестикутна корона з площадкою.
function drawFacets(writer: MeshWriter, radius: number) {
  writer.use({ layer: "crystal", tint: [0.12, 0.36, 0.5], glow: 0.2 });
  const [sides, tiers] = [6, [[0.25, 0], [1, 0.55], [0.6, 1], [0, 1]]];
  const place = ([reach, high]: readonly number[], side: number): [number, number, number] => [Math.sin((side / sides) * Math.PI * 2) * reach * radius, high * radius, Math.cos((side / sides) * Math.PI * 2) * reach * radius];
  for (let tier = 1; tier < tiers.length; tier += 1) for (let side = 0; side < sides; side += 1) writer.quad(place(tiers[tier - 1], side), place(tiers[tier - 1], side + 1), place(tiers[tier], side + 1), place(tiers[tier], side));
}
