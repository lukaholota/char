import { loadHeroPack, type HeroPack } from "./hero-pack";

type MorphFacts = { step: number; morphs: Record<string, [at: number, count: number]> };
export type MorphPack = HeroPack<MorphFacts>;
type AuthorFacts = { step: number; height: number };
export type CoreFacts = { spotStep: number; body: number; ground: number[]; bones: { name: string; parent: number; head: number[]; tail: number[] }[] };
export type BoundFacts = { scales: Record<string, [from: number, to: number, meters: number]>; offsetStep: number };
export type OpenMorphs = { step: number; morphs: MorphPack["morphs"]; ids: ArrayLike<number>; moves: ArrayLike<number> };
export type BoundPart = BoundFacts & { sources: ArrayLike<number>; shares: ArrayLike<number>; offsets: ArrayLike<number>; boneIds?: ArrayLike<number>; boneShares?: ArrayLike<number> };
export type HeroCore = CoreFacts & { spots: Float32Array; corners: Int32Array; uvs: Uint16Array; index: Int32Array; boneIds: Uint8Array; boneShares: Uint8Array };
export type Figure = "male" | "female";
/// author — манекен, на якому скроєно весь гардероб; bodies — тіла лише тих статей, що є в героя.
export type HeroLibrary = { core: HeroCore; author: { spots: Float32Array; height: number }; bodies: Partial<Record<Figure, OpenMorphs>>; traits: OpenMorphs };

/// Спільне для всіх героїв: завантажується один раз на вхід у 3D. Тіла за статтю додає комора, коли їх просить герой.
export async function loadHeroLibrary(root: string, signal?: AbortSignal): Promise<HeroLibrary> {
  const [core, author, traits] = await Promise.all([
    loadHeroCore(root, signal),
    loadHeroPack<AuthorFacts>(`${root}/author.bin`, signal), loadHeroPack<MorphFacts>(`${root}/traits.bin`, signal).then(readMorphs),
  ]);
  return { core, author: { spots: moveSpots(core.spots, author), height: author.height }, bodies: {}, traits };
}

export const loadHeroCore = async (root: string, signal?: AbortSignal) => openCore(await loadHeroPack<CoreFacts>(`${root}/core.bin`, signal));

export const loadBody = async (root: string, figure: Figure, signal?: AbortSignal) => readMorphs(await loadHeroPack<MorphFacts>(`${root}/body-${figure}.bin`, signal));

export const readMorphs = (pack: MorphPack): OpenMorphs => ({ step: pack.step, morphs: pack.morphs, ids: pack.read("ids"), moves: pack.read("moves") });

function moveSpots(from: Float32Array, pack: HeroPack<AuthorFacts>) {
  const spots = from.slice();
  pack.read("moves").forEach((move, at) => { spots[at] += move * pack.step; });
  return spots;
}

function openCore(pack: HeroPack<CoreFacts>): HeroCore {
  const spots = Float32Array.from(pack.read("spots"), (value) => value * pack.spotStep);
  return { ...pack, spots, corners: pack.read("corners") as Int32Array, uvs: pack.read("uvs") as Uint16Array, index: pack.read("index") as Int32Array, boneIds: pack.read("boneIds") as Uint8Array, boneShares: pack.read("boneShares") as Uint8Array };
}
