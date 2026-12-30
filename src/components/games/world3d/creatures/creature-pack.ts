import { BufferAttribute, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, Texture } from "three";
import { loadHeroPack, type HeroPack } from "../hero/hero-pack";

export type CreatureLeg = { joints: [string, string, string, string]; girdle?: string };
/// Градуси, на які кожна кістка крила повертається в його площині, коли крило складене.
export type CreatureWing = { roll: number; yaw: number; splay?: number; drape?: number; bones: { name: string; fold: number; lift?: number }[] };
export type CreatureFamily = "quadruped" | "multileg" | "serpent" | "ooze" | "biped" | "floater";
export type CreatureFacts = {
  name: string; step: number; unit: number; height: number; side: number; family: CreatureFamily; bones: { name: string; parent: number; at: [number, number, number] }[];
  legs: CreatureLeg[]; spine: string[]; neck: string[]; tail: string[]; ears: string[]; wings?: CreatureWing[]; arms?: string[][]; stalks?: string[][]; fangs?: string[]; lobes?: string[]; flies?: boolean;
  jawOpen: number; sockets: Partial<Record<"head" | "tail" | "wings", { at: [number, number, number]; girth: number }>>; triangles: Partial<Record<Layer, number[]>>[];
};
/// b — тіло з зубами, кігтями й очима; c — пасма шерсті чи пір'я.
export type Layer = "b" | "c";
export type Detail = 0 | 1 | 2;
export type Shapes = Partial<Record<Layer, BufferGeometry>>;
export type CreatureMold = { facts: CreatureFacts; shapes: Partial<Record<Detail, Shapes>>; loadNear: (() => Promise<Shapes>) | null };

const ROOT = "/world3d/creatures";

/// Найдокладніша сітка важить удвічі більше за решту разом, тож вантажиться окремо й лише там, де на неї дивляться зблизька.
export async function loadCreatureMold(name: string, quality: "high" | "light", signal?: AbortSignal): Promise<CreatureMold> {
  const pack = await loadHeroPack<CreatureFacts>(`${ROOT}/${name}.bin`, signal);
  const read = (from: HeroPack<object>, detail: Detail): Shapes => ({ b: readShape(from, `b${detail}`, false), ...(pack.triangles[detail].c ? { c: readShape(from, `c${detail}`, true) } : {}) });
  const loadNear = async () => read(await loadHeroPack<object>(`${ROOT}/${name}-near.bin`, signal), 0);
  return { facts: pack, shapes: { 1: read(pack, 1), 2: read(pack, 2) }, loadNear: quality === "high" ? loadNear : null };
}

function readShape(pack: HeroPack<object>, key: string, isCards: boolean): BufferGeometry {
  const geometry = new BufferGeometry();
  const put = (name: string, values: ArrayLike<number> & ArrayBufferView, width: number, isNormalized = false) => geometry.setAttribute(name, new BufferAttribute(values as never, width, isNormalized));
  put("position", Int16Array.from(pack.read(`${key}.spot`)), 3);
  put("normal", pack.read(`${key}.normal`), 4, true);
  put("dye", pack.read(`${key}.dye`), 4, true);
  put("facts", pack.read(`${key}.facts`), 4);
  put("bones", pack.read(`${key}.bones`), 4);
  put("weights", pack.read(`${key}.weights`), 4, true);
  if (isCards) put("look", pack.read(`${key}.look`), 4);
  const index = pack.read(`${key}.index`);
  geometry.setIndex(new BufferAttribute(geometry.attributes.position.count > 65535 ? Uint32Array.from(index) : Uint16Array.from(index), 1));
  return geometry;
}

export async function loadStrandAtlas(signal?: AbortSignal): Promise<Texture> {
  const response = await fetch(`${ROOT}/strands.webp`, { signal });
  if (!response.ok) throw new Error(`Не вдалося завантажити пасма: ${response.status}`);
  const texture = new Texture(await createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }));
  texture.flipY = false;
  texture.generateMipmaps = true;
  [texture.minFilter, texture.magFilter, texture.anisotropy] = [LinearMipmapLinearFilter, LinearFilter, 8];
  texture.needsUpdate = true;
  return texture;
}
