/// Рівень голови звіра для телефону: пасма й роги складено в own_level.py, спрощувач добирає лише шкіру. Ланцюжок L0 → L3 його не бачить.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder as encoder, MeshoptSimplifier as simplifier } from "meshoptimizer";

const LEVEL = 2;
const HELD = 1;
const BUILT = 2;
/// Нормаль, барва й відстань до осі. Розгортка шерсті дзеркальна: грань через вісь чола розтягувала волоски впоперек смугами.
const WEIGHTS = [0.012, 0.012, 0.012, 0.06, 1];
const WIDTH = WEIGHTS.length;

export function simplifyOwnLevel(folder: string, name: string, triangles: number): void {
  const read = <T>(key: string, Kind: new (buffer: ArrayBuffer) => T) => new Kind(Uint8Array.from(readFileSync(`${folder}/cut/${name}-${key}.bin`)).buffer);
  const [spots, normals, shades, own, whole] = [read("spots", Float32Array), read("normals", Float32Array), read("shades", Uint8Array), read("own", Uint8Array), read("index", Uint32Array)];
  const size = simplifier.getScale(spots, 3);
  const facts = Float32Array.from({ length: (spots.length / 3) * WIDTH }, (_, at) => {
    const [spot, fact] = [Math.floor(at / WIDTH), at % WIDTH];
    return fact < 3 ? normals[spot * 3 + fact] : fact === 3 ? shades[spot * 2 + 1] / 255 : Math.abs(spots[spot * 3]) / size;
  });
  const skin = whole.filter((_, at) => own[whole[at - (at % 3)]] !== BUILT);
  const [index] = simplifier.simplifyWithAttributes(skin, spots, 3, facts, WIDTH, WEIGHTS, own.map((mark) => Number(mark === HELD)), triangles * 3, 1);
  const used = Uint32Array.from([...index, ...read("built", Uint32Array)]);
  const [remap, count] = encoder.reorderMesh(used, true, true);
  const keep = new Uint32Array(count);
  remap.forEach((to: number, from: number) => { if (to !== 0xffffffff) keep[to] = from; });
  writeFileSync(`${folder}/cut/${name}-lod${LEVEL}-keep.bin`, keep);
  writeFileSync(`${folder}/cut/${name}-lod${LEVEL}-index.bin`, used);
  console.log(name, "власний рівень", LEVEL, "tris", used.length / 3, "шкіра", index.length / 3, "verts", count);
}
