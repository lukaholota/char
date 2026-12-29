import { BufferAttribute, type BufferGeometry, Vector3 } from "three";
import type { PackedModel } from "./assets/model-pack";
import { createDice, MeshWriter, mixTint, PART_MIDDLE, type Dice, type Tint } from "./mesh-writer";

export const CAVE_LIFE = ["mushrooms", "roots"] as const;
export type CaveLife = (typeof CAVE_LIFE)[number];
const CAPS: readonly Tint[] = [[0.62, 0.5, 0.36], [0.46, 0.3, 0.17], [0.7, 0.64, 0.52]];
const ROOT: Tint = [0.5, 0.4, 0.3];
/// Де виходить, як далеко повзе, з якої висоти й товщина: один товстий корінь і тонші навколо, рівний крок читався б огорожею.
const ROOTS = [[-0.52, 0.7, 0.45, 0.026], [-0.1, 2.3, 1.2, 0.075], [0.06, 1.2, 0.8, 0.032], [0.58, 1.6, 0.6, 0.048]] as const;

const DRAWS: Record<CaveLife, (writer: MeshWriter, dice: Dice) => void> = {
  mushrooms(writer, dice) {
    for (let cap = 0; cap < 11; cap += 1) {
      const [angle, out, high] = [cap * 2.4, Math.sqrt(cap / 11) * 0.42, dice.between(0.08, 0.24) * (1 - cap * 0.045)];
      writer.at(Math.sin(angle) * out, 0, Math.cos(angle) * out * 0.7, () => {
        writer.use({ layer: "plaster", tint: [1.1, 1.02, 0.86] });
        writer.tube([[0, -0.05, 0], [0.01, high, 0]], [high * 0.13, high * 0.09], 6, { capStart: false, capEnd: false });
        writer.use({ layer: "wax", tint: mixTint(CAPS[cap % CAPS.length], dice.between(0.75, 1.1)) });
        writer.lathe([[0, high * 0.9], [high * 0.5, high * 0.84], [high * 0.46, high * 1.02], [high * 0.24, high * 1.18], [0, high * 1.24]], 12);
      }, 0, dice.between(-0.25, 0.25), dice.between(-0.25, 0.25));
    }
  },
  /// Корінь виходить зі стіни позаду (−Z), сходить по ній і розповзається підлогою вперед.
  roots(writer, dice) {
    writer.use({ layer: "bark", tint: ROOT });
    for (const [side, long, high, thick] of ROOTS) {
      const [spread, turn] = [side * dice.between(0.2, 1.1) + dice.between(-0.2, 0.2), dice.between(0, 6.28)];
      const path = Array.from({ length: 9 }, (_, index): [number, number, number] => {
        const share = index / 8;
        const wander = Math.sin(share * (5 + long * 2) + turn) * 0.16 * share;
        return [side + spread * share * 2 + wander, high * (1 - Math.min(1, share * 2.6)) ** 2 + (share > 0.85 ? -0.05 : thick * 0.6), -0.55 + long * share];
      });
      writer.tube(path, path.map((_, index) => thick * (1.15 - index * 0.11)), 6, { capStart: false, capEnd: false });
    }
  },
};

let grown: Record<CaveLife, PackedModel> | null = null;
/// Гриби й корені малює сам клієнт: файлів вони не додають, а форма одна на всі печери.
export const findCaveLife = (name: CaveLife) => (grown ??= { mushrooms: buildModel("mushrooms"), roots: buildModel("roots") })[name];

function buildModel(name: CaveLife): PackedModel {
  const build = (isLight: boolean) => {
    const writer = new MeshWriter(isLight);
    writer.part = PART_MIDDLE;
    DRAWS[name](writer, createDice(29));
    return addIndex(writer.build());
  };
  const [middle, far] = [build(false), build(true)];
  const box = middle.boundingBox!;
  return { size: box.getSize(new Vector3()), middle: box.getCenter(new Vector3()), dye: null, levels: [null, middle, far], pieces: {} };
}

function addIndex(geometry: BufferGeometry) {
  geometry.setIndex(new BufferAttribute(Uint16Array.from({ length: geometry.getAttribute("position").count }, (_, at) => at), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
