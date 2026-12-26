import { LinearMipmapLinearFilter, ShaderChunk, Texture, Vector3, Vector4, type MeshStandardMaterial, type WebGLRenderer } from "three";
import type { WorldSettings } from "@/rules/world3d/nodes";

type Sheet = NonNullable<WorldSettings["underlay"]>;

/// Смуга, де картинка перетікає в землю, у метрах; на малій мапі вужча.
const FADE = 2.5;
const FADE_SHARE = 0.08;
/// Далі від рівня картинки лежить уже інша земля: пагорб, яма, дно води.
const LEVEL_SLACK = [0.12, 0.35] as const;
const ANISOTROPY = 8;
/// Ширини, які віддає оптимізатор сайту.
const SITE_WIDTHS = { 1024: 1080, 2048: 2048 } as const;
export type PictureSide = keyof typeof SITE_WIDTHS;

/// Картинка 2D-мапи на підлозі. Її малює сама земля замість власних шарів, тож другої поверхні немає й блимати нічому.
export class Underlay {
  readonly uniforms = { uPicture: { value: new Texture() }, uPictureFrame: { value: new Vector4(0, 0, 1, 1) }, uPictureSpot: { value: new Vector3(0, 0, 1) } };
  private sheet: Sheet | null = null;
  private url: string | null | undefined;
  /// Файл, який уже їде чи лежить на відеокарті.
  private asked: string | null = null;
  private isBroken = false;
  /// Перший з матеріалів землі головний: проходи глибини беруть його defines собі.
  private ground: MeshStandardMaterial | null = null;

  constructor(private readonly renderer: Pick<WebGLRenderer, "initTexture">, private readonly side: PictureSide) {}

  /// null — на землі нічого не лежить: так вирішив майстер, мапи немає або файл не приїхав.
  get cover(): Sheet | null { return this.url === null || this.isBroken ? null : this.sheet; }

  show({ underlay }: WorldSettings) {
    this.sheet = underlay && underlay.shownTo !== "none" ? underlay : null;
    this.aim();
  }

  /// Чи лежить картинка в цій точці, у метрах. Зовнішня половина переходу лишається траві.
  isCovering = (x: number, y: number, z: number): boolean => {
    const { cover } = this;
    if (!cover) return false;
    const rim = Math.min(cover.size[0] / 2 - Math.abs(x * 1000 - cover.center[0]), cover.size[1] / 2 - Math.abs(z * 1000 - cover.center[1])) / 1000;
    return rim > findFade(cover) / 2 && Math.abs(y - cover.y / 1000) < LEVEL_SLACK[1];
  };

  /// Без адреси — та, яку вже дали. Повертає, чи інша тепер земля під травою.
  async load(url = this.url): Promise<boolean> {
    const before = this.cover;
    if (url !== this.url) {
      this.url = url;
      this.asked = null;
      this.isBroken = false;
      this.dropPicture();
    }
    if (url && this.sheet && this.asked !== url) {
      this.asked = url;
      const image = await loadPicture(url, this.side).catch(() => null);
      if (this.asked !== url) {
        image?.close();
        return false;
      }
      if (image) this.putPicture(image);
      else this.isBroken = true;
    }
    this.aim();
    return before !== this.cover;
  }

  print(material: MeshStandardMaterial) {
    this.ground ??= material;
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      // three бере готову програму з кешу, а набір uniform лишає від останньої компіляції, тож картинка має бути в кожній.
      Object.assign(shader.uniforms, this.uniforms);
      if (!material.defines?.HAS_PICTURE) return;
      shader.fragmentShader = layPicture(shader.fragmentShader);
    };
  }

  dispose() {
    this.asked = null;
    this.uniforms.uPicture.value.dispose();
  }

  private aim() {
    const { cover, uniforms: { uPicture, uPictureFrame, uPictureSpot } } = this;
    if (cover) {
      uPictureFrame.value.set(...cover.center, ...cover.size).divideScalar(1000);
      uPictureSpot.value.set(cover.y / 1000, uPicture.value.image ? 1 : 0, findFade(cover));
    }
    const defines = this.ground!.defines!;
    if (Boolean(cover) === Boolean(defines.HAS_PICTURE)) return;
    if (cover) defines.HAS_PICTURE = "true";
    else delete defines.HAS_PICTURE;
    this.ground!.needsUpdate = true;
  }

  private putPicture(image: ImageBitmap) {
    const picture = new Texture(image);
    picture.minFilter = LinearMipmapLinearFilter;
    picture.anisotropy = ANISOTROPY;
    picture.flipY = false;
    picture.needsUpdate = true;
    this.renderer.initTexture(picture);
    image.close();
    this.uniforms.uPicture.value = picture;
  }

  private dropPicture() {
    this.uniforms.uPicture.value.dispose();
    this.uniforms.uPicture.value = new Texture();
  }
}

const findFade = ({ size }: Sheet) => Math.min(FADE, (Math.min(...size) / 1000) * FADE_SHARE);

async function loadPicture(url: string, side: PictureSide): Promise<ImageBitmap> {
  const answer = await fetch(/^(data|blob):/.test(url) ? url : `/_next/image?url=${encodeURIComponent(url)}&w=${SITE_WIDTHS[side]}&q=75`);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const image = await createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const share = side / Math.max(image.width, image.height);
  if (share >= 1) return image;
  const small = await createImageBitmap(image, { resizeWidth: Math.round(image.width * share), resizeHeight: Math.round(image.height * share), resizeQuality: "high" });
  image.close();
  return small;
}

/// Що земля лишає решті шейдера, і чим воно є під картинкою.
const LEFT_BY_GROUND = [
  ["vec4", "paint", "vec4(ink,.6)"], ["vec4", "detail", "vec4(.5,.5,.9,1.)"], ["float", "lush", "0."], ["float", "cliff", "0."], ["float", "pool", "0."], ["float", "damp", "0."],
  ["float", "hollow", ".5"], ["float", "metal", "0."], ["float", "sunk", "0."], ["float", "soaked", "0."],
] as const;
const GROUND_FROM = "vec3 stepX=dFdx(vWorld)";
const GROUND_TO = "vec3 lampReach=1.-walled.gba;";

const PICTURE_PARS = /* glsl */ `uniform sampler2D uPicture; uniform vec4 uPictureFrame; uniform vec3 uPictureSpot;`;
/// Край рваний за тим самим шумом, що й сама земля. Під картинкою шарів землі не рахуємо зовсім: це найдорожче, що є в кадрі.
const FIND_PICTURE = /* glsl */ `
  vec3 stepX=dFdx(vWorld), stepY=dFdy(vWorld); vec2 p=vWorld.xz, own_at=p/3.; bool isBarren=IS_BARREN, isLeaf=false;
  vec2 onPicture=(p-uPictureFrame.xy)/uPictureFrame.zw+.5, inset=(.5-abs(onPicture-.5))*uPictureFrame.zw; float rim=min(inset.x,inset.y)/uPictureSpot.z;
  float printed=rim<=0.||vSurface.y>.5?0.:uPictureSpot.y*smoothstep(${LEVEL_SLACK[1]},${LEVEL_SLACK[0]},abs(vWorld.y-uPictureSpot.x))*smoothstep(.8,.94,abs(vWorldNormal.y));
  if(rim>0.&&rim<1.) printed*=smoothstep(0.,1.,rim*1.6-.6*readClouds(p/3.1).x);`;
const PUT_PICTURE = /* glsl */ `
  if(printed>0.){ vec3 ink=pow(textureGrad(uPicture,onPicture,stepX.xz/uPictureFrame.zw,stepY.xz/uPictureFrame.zw).rgb,vec3(1.1)); ${LEFT_BY_GROUND.map(([, name, flat]) => `${name}=mix(${name},${flat},printed);`).join(" ")} }`;

/// Земля вже читає всі шістнадцять текстур, скільки вміє відеокарта. Місце для картинки дає таблиця відблиску: для матової землі вистачає її наближення (Karis, Black Ops II).
const SHEEN = /* glsl */ `vec4 findSheen(vec2 at){ vec4 r=at.x*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); return vec4(vec2(-1.04,1.04)*(min(r.x*r.x,exp2(-9.28*at.y))*r.x+r.y)+r.zw,0.,0.); }`;
const countSheen = (fragment: string) => fragment.replace("#include <lights_physical_pars_fragment>", ShaderChunk.lights_physical_pars_fragment).replace("uniform sampler2D dfgLUT;", SHEEN).replace(/textureLod\( dfgLUT, (.+), 0\.0 \)/g, "findSheen($1)");

/// Без знайомих країв шейдер лишається як був: світ без картинки кращий за чорний.
export function layPicture(fragment: string): string {
  const [from, to] = [fragment.indexOf(GROUND_FROM), fragment.indexOf(GROUND_TO)];
  if (from < 0 || to < from) return fragment;
  const hoist = LEFT_BY_GROUND.map(([type, name]) => `${type} own_${name}=${type}(0.);`).join(" ");
  const keep = LEFT_BY_GROUND.map(([, name]) => `own_${name}=${name};`).join(" ");
  const read = LEFT_BY_GROUND.map(([type, name]) => `${type} ${name}=own_${name};`).join(" ");
  return countSheen(`${fragment.slice(0, from)}${FIND_PICTURE} ${hoist}
  if(printed<1.){ ${fragment.slice(from, to)} own_at=at; ${keep} } vec2 at=own_at; ${read}${PUT_PICTURE}
  ${fragment.slice(to)}`
    .replace("#include <common>", `#include <common>\n${PICTURE_PARS}`));
}
