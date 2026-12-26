import { GLSL3, NearestFilter, NoBlending, RawShaderMaterial, Texture, type WebGLRenderer } from "three";
import { CARD_LAYERS, CLOUD_LAYER, type SurfaceLayer } from "./surface-layers";
import { listSheetUrls, WORLD_SHEETS, type SheetSet } from "../world-client";

const GROUND_COLUMNS = 4;
const FRAME_MS = 16;

/// Порядок клітинок атласу — як у scripts/world3d/environment/build_atlases.py.
/// tone — чим вкрито поверхню, коли фото не завантажилися.
type GroundPhoto = { relief: number; rough: number; tone: number };
const GROUND_PHOTOS: readonly (readonly [SurfaceLayer, GroundPhoto])[] = [
  ["grass", { relief: 3.2, rough: 0.94, tone: 0x606a3a }], ["meadow", { relief: 3.2, rough: 0.94, tone: 0x7c784a }], ["earth", { relief: 3.6, rough: 0.95, tone: 0x6c5b48 }], ["mud", { relief: 3, rough: 0.72, tone: 0x483c31 }],
  ["gravel", { relief: 4.6, rough: 0.86, tone: 0x7c756c }], ["sand", { relief: 2.4, rough: 0.93, tone: 0xaa9674 }], ["rock", { relief: 5, rough: 0.88, tone: 0x7a766f }], ["moss", { relief: 3.4, rough: 0.95, tone: 0x4a5828 }],
  ["autumn", { relief: 3.6, rough: 0.9, tone: 0x705232 }], ["cobble", { relief: 3, rough: 0.78, tone: 0x7a7670 }], ["bark", { relief: 5.5, rough: 0.95, tone: 0x6a5e52 }], ["fieldstone", { relief: 4.6, rough: 0.9, tone: 0x767168 }],
  ["ashlar", { relief: 3.6, rough: 0.86, tone: 0x80796e }], ["brick", { relief: 3.6, rough: 0.88, tone: 0x785b4c }], ["plaster", { relief: 1.6, rough: 0.94, tone: 0xb2a38a }], ["slate", { relief: 3.2, rough: 0.74, tone: 0x625f5b }],
  ["planks", { relief: 3, rough: 0.8, tone: 0x7a624a }], ["shingle", { relief: 4, rough: 0.88, tone: 0x6c5e4e }], ["thatch", { relief: 4.5, rough: 0.96, tone: 0x8a724c }], ["salt", { relief: 4, rough: 0.42, tone: 0xc4bab2 }],
  ["timber", { relief: 2, rough: 0.8, tone: 0x86684a }], ["darkwood", { relief: 2, rough: 0.76, tone: 0x544233 }], ["hewn", { relief: 2.6, rough: 0.88, tone: 0x847e74 }],
];

export const findPhotoTone = (layer: SurfaceLayer) => GROUND_PHOTOS.find(([name]) => name === layer)?.[1].tone;
export const PHOTO_LAYERS: readonly SurfaceLayer[] = [...GROUND_PHOTOS.map(([layer]) => layer), ...CARD_LAYERS];

export const isPhoto = (layer: SurfaceLayer, pass: number) => PHOTO_LAYERS.includes(layer) && !(layer === CLOUD_LAYER && pass === 1);

export type SurfacePhotos = Record<(typeof WORLD_SHEETS)[number], Texture>;

/// null — мережа не віддала атласи: світ відкриється на простих тонах.
/// Атлас іде на відеокарту окремим кадром і одразу звільняє памʼять: три разом зупиняли б відкриття й лежали двома копіями.
export async function loadSurfacePhotos(sheets: SheetSet, renderer: Pick<WebGLRenderer, "initTexture">): Promise<SurfacePhotos | null> {
  let turn = Promise.resolve();
  const upload = async (url: string) => {
    const texture = await loadSheet(url);
    const uploaded = turn.then(() => { renderer.initTexture(texture); (texture.image as ImageBitmap).close(); });
    turn = uploaded.then(() => new Promise((next) => setTimeout(next, FRAME_MS)));
    await uploaded;
    return texture;
  };
  const answers = await Promise.allSettled(listSheetUrls(sheets).map(upload));
  const loaded = answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
  const photos = Object.fromEntries(WORLD_SHEETS.map((name, index) => [name, loaded[index]])) as SurfacePhotos;
  if (loaded.length === answers.length) return photos;
  loaded.forEach((texture) => texture.dispose());
  return null;
}

async function loadSheet(url: string): Promise<Texture> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const texture = new Texture(await createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export const releasePhotos = (photos: SurfacePhotos) => Object.values(photos).forEach((texture) => texture.dispose());

const COPY_PHOTO = /* glsl */ `
precision highp float; precision highp int;
uniform sampler2D uSheet; uniform sampler2D uHeights; uniform ivec2 uCell; uniform int uSide; uniform int uPass; uniform float uRelief; uniform float uRough; out vec4 outColor;
/// Аркуш висот буває дрібнішим за кольоровий: плавно добираємо між його точками.
float height(ivec2 at){
  int grain=textureSize(uHeights,0).x/4; vec2 spot=(vec2(at)+.5)*float(grain)/float(uSide)-.5; ivec2 low=ivec2(floor(spot)); vec2 part=spot-vec2(low); vec4 near;
  for(int i=0;i<4;i++){ ivec2 cell=(low+ivec2(i&1,i>>1)+grain)%grain; near[i]=texelFetch(uHeights,uCell*grain+ivec2(cell.x,grain-1-cell.y),0).r; }
  return mix(mix(near.x,near.y,part.x),mix(near.z,near.w,part.x),part.y);
}
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy); bool isCard=uRelief<=0.;
  if(uPass==0){ vec4 seen=texelFetch(uSheet,uCell*uSide+ivec2(at.x,uSide-1-at.y),0); outColor=vec4(pow(seen.rgb,vec3(1.1)),isCard?seen.a:height(at)); return; }
  if(isCard){ outColor=vec4(.5,.5,uRough,1.); return; }
  float here=height(at); vec2 slope=vec2(height(at-ivec2(1,0))-height(at+ivec2(1,0)),height(at-ivec2(0,1))-height(at+ivec2(0,1)));
  vec3 n=normalize(vec3(slope*uRelief*float(uSide)/512.,1.));
  outColor=vec4(n.xy*.5+.5,clamp(uRough+(.5-here)*.12,.04,1.),clamp(.4+here*.9,0.,1.));
}`;

export const createPhotoMaterial = (vertexShader: string) =>
  new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader, fragmentShader: COPY_PHOTO, blending: NoBlending, depthTest: false, depthWrite: false,
    uniforms: { uSheet: { value: null }, uHeights: { value: null }, uCell: { value: [0, 0] }, uSide: { value: 1 }, uPass: { value: 0 }, uRelief: { value: 0 }, uRough: { value: 1 } },
  });

export function aimPhoto(material: RawShaderMaterial, photos: SurfacePhotos, layer: SurfaceLayer, side: number) {
  const index = GROUND_PHOTOS.findIndex(([name]) => name === layer);
  const { uniforms } = material;
  uniforms.uSide.value = side;
  uniforms.uSheet.value = index < 0 ? photos.plants : photos.ground;
  uniforms.uHeights.value = photos.height;
  uniforms.uCell.value = index < 0 ? [CARD_LAYERS.findIndex((name) => name === layer), 0] : [index % GROUND_COLUMNS, Math.floor(index / GROUND_COLUMNS)];
  uniforms.uRelief.value = index < 0 ? 0 : GROUND_PHOTOS[index][1].relief;
  uniforms.uRough.value = index < 0 ? 0.78 : GROUND_PHOTOS[index][1].rough;
}
