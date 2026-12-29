import { LinearMipmapLinearFilter, ShaderChunk, Texture, Vector3, Vector4, type MeshStandardMaterial, type WebGLRenderer } from "three";
import { buildSiteImageUrl } from "@/lib/media-url";
import { finishStepsWithRests } from "@/rules/world3d/movement/steps";
import type { WorldSettings } from "@/rules/world3d/nodes";
import type { Ground } from "./build-terrain";
import { feelPictureSteps, FEEL_SIDE, LEAD, matchGrass, type PictureFeel } from "./feel-picture";
import { findLayerIndex, findTileMeters, type SurfaceLayer } from "./surface-layers";
import { findPhotoTone } from "./surface-photos";

type Sheet = NonNullable<WorldSettings["underlay"]>;

/// Смуга довкола картинки, де вона перетікає в землю, у метрах; на малій мапі вужча. Сама картинка ціла до краю: там підписи й крайні клітинки.
const FADE = 2.5;
const FADE_SHARE = 0.08;
/// Далі від рівня картинки лежить уже інша земля: пагорб, яма, дно води.
const LEVEL_SLACK = [0.12, 0.35] as const;
/// Частка власної яскравості картинки, коли майстер дивиться згори: у темній кімнаті він має читати мапу.
const MASTER_GLOW = 0.25;
/// Мапу вже намальовано освітленою: ясне сонце поверх вицвічує її. Під дахом, у негоду (день до .76) й уночі картинка своя.
const SUN_SHARE = 0.25;
const ANISOTROPY = 8;
/// Про матеріал питаємо пляму, а не точку: вона не блимає, коли камера рухається.
const STUFF_METERS = 0.5;
/// Ширини, які віддає оптимізатор сайту.
const SITE_WIDTHS = { 1024: 1080, 2048: 2048 } as const;
export type PictureSide = keyof typeof SITE_WIDTHS;
/// Складене зі шматків, які бачили герої: решта прозора, і там лежить звичайна земля.
export type SeenPicture = { image: ImageBitmap; isInked(u: number, v: number): boolean };
export type PictureSource = string | SeenPicture | null;

/// Картинка 2D-мапи на підлозі. Її малює сама земля замість власних шарів, тож другої поверхні немає й блимати нічому.
export class Underlay {
  readonly uniforms = { uPicture: { value: new Texture() }, uPictureFrame: { value: new Vector4(0, 0, 1, 1) }, uPictureSpot: { value: new Vector4(0, 0, 1, 0) }, uPictureFeel: { value: new Vector4() }, uPictureLawn: { value: new Vector3(1, 1, 1) } };
  private feel: PictureFeel | null = null;
  private sheet: Sheet | null = null;
  private source: PictureSource | undefined;
  /// Картинка, яка вже їде чи лежить на відеокарті.
  private asked: PictureSource = null;
  /// Новий обʼєкт на кожен побачений шматок: за ним трава знає, що її час пересіяти.
  private seen: { sheet: Sheet; isInked: SeenPicture["isInked"] } | null = null;
  private isBroken = false;
  /// Перший з матеріалів землі головний: проходи глибини беруть його defines собі.
  private ground: MeshStandardMaterial | null = null;

  constructor(private readonly renderer: Pick<WebGLRenderer, "initTexture">, private readonly side: PictureSide, private readonly hasGrain = true) {}

  /// null — на землі нічого не лежить: так вирішив майстер, мапи немає або файл не приїхав.
  get cover(): Sheet | null { return this.source === null || this.isBroken ? null : (this.sheet && this.seen?.sheet) ?? this.sheet; }

  /// Де на гладкій мапі намальовано луку: там росте справжня трава.
  get lawn() { return (this.cover && this.feel?.findLawn) ?? null; }

  show({ underlay }: WorldSettings) {
    const sheet = underlay && underlay.shownTo !== "none" ? underlay : null;
    if (sheet && this.seen && sheet !== this.sheet) this.seen = { ...this.seen, sheet: { ...sheet } };
    this.sheet = sheet;
    this.aim();
  }

  /// Гравцеві й з очей картинка світла не додає: темрява там справжня. Без картинки й предметам світитися нема поруч із чим.
  glow({ isMaster, isInEyes }: { isMaster: boolean; isInEyes: boolean }): number {
    return this.uniforms.uPictureSpot.value.w = this.cover && isMaster && !isInEyes ? MASTER_GLOW : 0;
  }

  /// Чи лежить картинка в цій точці, у метрах. Зовнішня половина переходу лишається траві.
  isCovering = (x: number, y: number, z: number): boolean => {
    const { cover } = this;
    if (!cover) return false;
    const rim = Math.min(cover.size[0] / 2 - Math.abs(x * 1000 - cover.center[0]), cover.size[1] / 2 - Math.abs(z * 1000 - cover.center[1])) / 1000;
    return rim > -findFade(cover) / 2 && Math.abs(y - cover.y / 1000) < LEVEL_SLACK[1] && this.isInked(x, z) && !this.findLawn(x, z);
  };

  /// Та сама земля, лише на намальованій луці росте те, що й на справжній.
  sow(ground: Ground): Ground {
    if (!this.lawn) return ground;
    const findPaint: Ground["findPaint"] = (x, z) => {
      const paint = ground.findPaint(x, z);
      return paint && this.findLawn(x, z) ? "grass" : paint;
    };
    return { ...ground, findPaint, findMown: this.findLawn };
  }

  private findLawn = (x: number, z: number): number => this.lawn?.(...this.findShare(x, z)) ?? 0;
  private isInked = (x: number, z: number): boolean => this.seen?.isInked(...this.findShare(x, z)) ?? true;

  private findShare(x: number, z: number): [number, number] {
    const { x: middleX, y: middleZ, z: width, w: depth } = this.uniforms.uPictureFrame.value;
    return [(x - middleX) / width + 0.5, (z - middleZ) / depth + 0.5];
  }

  /// Без картинки — та, яку вже дали. Повертає, чи інша тепер земля під травою.
  async load(source = this.source): Promise<boolean> {
    const [before, lawn] = [this.cover, this.lawn];
    if (source !== this.source) {
      /// До побаченого додався шматок: старе лежить, доки нове не готове.
      const isGrowing = this.seen !== null && source !== null && typeof source === "object";
      this.source = source;
      this.asked = null;
      this.isBroken = false;
      if (!isGrowing) this.dropPicture();
    }
    if (source && this.sheet && this.asked !== source) {
      this.asked = source;
      const loaded = await (typeof source === "string" ? loadPicture(source, this.side, this.hasGrain) : readSeen(source, this.hasGrain)).catch(() => null);
      if (this.asked !== source) {
        loaded?.image.close();
        return false;
      }
      if (loaded) {
        this.putPicture(loaded);
        this.seen = typeof source === "string" || !this.sheet ? null : { sheet: { ...this.sheet }, isInked: source.isInked };
      }
      else this.isBroken = true;
    }
    this.aim();
    return before !== this.cover || lawn !== this.lawn;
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
      uPictureSpot.value.set(cover.y / 1000, uPicture.value.image ? 1 : 0, findFade(cover), uPictureSpot.value.w);
      this.aimGrain(cover);
    }
    const defines = this.ground!.defines!;
    if (Boolean(cover) === Boolean(defines.HAS_PICTURE)) return;
    if (cover) defines.HAS_PICTURE = "true";
    else delete defines.HAS_PICTURE;
    this.ground!.needsUpdate = true;
  }

  private aimGrain({ size }: Sheet) {
    const { feel, uniforms: { uPicture, uPictureFeel } } = this;
    const image = uPicture.value.image as ImageBitmap | undefined;
    if (!feel || !image) uPictureFeel.value.setX(0);
    else uPictureFeel.value.set(feel.smooth, Math.max(0, Math.log2((STUFF_METERS * image.width * 1000) / size[0])), feel.planked, feel.isAcross ? 1 : 0);
  }

  private putPicture({ image, feel }: Loaded) {
    const picture = new Texture(image);
    picture.minFilter = LinearMipmapLinearFilter;
    picture.anisotropy = ANISOTROPY;
    picture.flipY = false;
    picture.needsUpdate = true;
    this.renderer.initTexture(picture);
    image.close();
    this.uniforms.uPicture.value.dispose();
    this.uniforms.uPicture.value = picture;
    this.feel = feel;
    this.uniforms.uPictureLawn.value.set(...(feel?.lawnTone ? matchGrass(feel.lawnTone, readTone("grass")) : PLAIN));
  }

  private dropPicture() {
    this.uniforms.uPicture.value.dispose();
    this.uniforms.uPicture.value = new Texture();
    this.feel = this.seen = null;
  }
}

const findFade = ({ size }: Sheet) => Math.min(FADE, (Math.min(...size) / 1000) * FADE_SHARE);

type Loaded = { image: ImageBitmap; feel: PictureFeel | null };

async function loadPicture(url: string, side: PictureSide, hasGrain: boolean): Promise<Loaded> {
  const answer = await fetch(buildSiteImageUrl(url, SITE_WIDTHS[side]));
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const image = await createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const share = side / Math.max(image.width, image.height);
  if (share >= 1) return { image, feel: hasGrain ? await readFeel(image) : null };
  const small = await shrink(image, share);
  image.close();
  return { image: small, feel: hasGrain ? await readFeel(small) : null };
}

const readSeen = async ({ image }: SeenPicture, hasGrain: boolean): Promise<Loaded> => ({ image, feel: hasGrain ? await readFeel(image) : null });

const shrink = (image: ImageBitmap, share: number) => createImageBitmap(image, { resizeWidth: Math.round(image.width * share), resizeHeight: Math.round(image.height * share), resizeQuality: "high" });

/// Світ уже видно, коли картинка приїжджає: судимо про неї між кадрами.
const FEEL_SLICE_MS = 4;
const rest = () => new Promise((resolve) => setTimeout(resolve));

async function readFeel(image: ImageBitmap): Promise<PictureFeel> {
  const small = await shrink(image, Math.min(1, FEEL_SIDE / Math.max(image.width, image.height)));
  const { width, height } = small;
  const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(small, 0, 0);
  small.close();
  return finishStepsWithRests(feelPictureSteps(context.getImageData(0, 0, width, height).data, width, height), rest, FEEL_SLICE_MS);
}

/// Що земля лишає решті шейдера, і чим воно є під картинкою.
const LEFT_BY_GROUND = [
  ["vec4", "paint", "vec4(ink,.6)"], ["vec4", "detail", "relief"], ["float", "lush", "0."], ["float", "cliff", "0."], ["float", "pool", "0."], ["float", "damp", "0."],
  ["float", "hollow", ".5"], ["float", "metal", "0."], ["float", "sunk", "0."], ["float", "soaked", "0."], ["float", "under", "0."], ["float", "film", "0."],
] as const;
export const GROUND_FROM = "vec3 stepX=dFdx(vWorld)";
export const GROUND_TO = "vec3 lampReach=1.-walled.gba;";
/// Мапу майстер кладе, щоб її читали: сніг лише припорошує картинку.
const SNOWED = "float snowed=uSnow*";
const SNOW_OFF_PICTURE = 0.75;

const PICTURE_PARS = /* glsl */ `uniform sampler2D uPicture; uniform vec4 uPictureFrame; uniform vec4 uPictureSpot; uniform vec4 uPictureFeel; uniform vec3 uPictureLawn;`;
/// Край рваний за тим самим шумом, що й сама земля. Під картинкою шарів землі не рахуємо зовсім: це найдорожче, що є в кадрі. За краєм тягнеться його ж барва, чим далі, тим розмитіша.
const FIND_PICTURE = /* glsl */ `
  vec3 stepX=dFdx(vWorld), stepY=dFdy(vWorld); vec2 p=vWorld.xz, own_at=p/3.; bool isBarren=IS_BARREN, isLeaf=false;
  vec2 onPicture=(p-uPictureFrame.xy)/uPictureFrame.zw+.5, outside=max(abs(p-uPictureFrame.xy)-uPictureFrame.zw*.5,0.); float past=length(outside), away=past/uPictureSpot.z;
  float printed=away>=1.||vSurface.y>.5?0.:uPictureSpot.y*smoothstep(${LEVEL_SLACK[1]},${LEVEL_SLACK[0]},abs(vWorld.y-uPictureSpot.x))*smoothstep(.8,.94,abs(vWorldNormal.y));
  if(away>0.&&away<1.){ vec4 waves=readClouds(p/3.1); float torn=(1.-away)*1.6-.6*waves.x; printed*=uPictureFeel.x>0.?smoothstep(.3,.7,torn+(readClouds(p.yx/1.7+waves.zy*.35).y-.5)*min(away*4.,.7)):smoothstep(0.,1.,torn); }
  vec4 drawn=vec4(0.); if(printed>0.){ drawn=textureGrad(uPicture,onPicture,(stepX.xz+vec2(past,0.))/uPictureFrame.zw,(stepY.xz+vec2(0.,past))/uPictureFrame.zw); printed*=drawn.a; }`;
/// Небачене в картинці прозоре й чорне: без ділення край побаченого темнів би.
const readInk = (sample: string) => `${sample}.rgb/max(${sample}.a,.01)`;
const PLAIN = [1, 1, 1] as const;
const readTone = (layer: SurfaceLayer) => { const tone = findPhotoTone(layer)!; return [((tone >> 16) & 255) / 255, ((tone >> 8) & 255) / 255, (tone & 255) / 255] as const; };
const setStuff = (layer: SurfaceLayer) => `layer=${findLayerIndex(layer)}.; tile=${findTileMeters(layer).toFixed(2)}; tone=vec3(${readTone(layer).map((channel) => channel.toFixed(3)).join()});`;
const rise = ([from, to]: readonly [number, number], value: string) => (from < to ? `smoothstep(${from.toFixed(2)},${to.toFixed(2)},${value})` : `(1.-smoothstep(${to.toFixed(2)},${from.toFixed(2)},${value}))`);
const findGreen = (color: string) => `${rise(LEAD.colored, `(${color}.g-${color}.b)/most`)}*${rise(LEAD.greener, `(${color}.g-${color}.r)/most`)}`;
/// Гладка картинка бере з набору дрібні нерівності тієї речовини, яку на ній намальовано; барви лишаються її. Те саме судження, що й findStuff.
const FEEL_PICTURE = /* glsl */ `
    if(uPictureFeel.x>0.){ vec4 wide=textureLod(uPicture,onPicture,uPictureFeel.y); vec3 spot=${readInk("wide")}; float most=max(max(spot.r,spot.g),spot.b)+.02;
      float green=${findGreen("spot")}, brown=${rise(LEAD.colored, "(spot.r-spot.b)/most")}*${rise(LEAD.redder, "(spot.r-spot.g)/most")}*${rise(LEAD.yellower, "(spot.g-spot.b)/most")}, grey=${rise(LEAD.grey, "(most-.02-min(min(spot.r,spot.g),spot.b))/most")};
      float layer, tile, sure=grey*.7, own=0.; vec3 tone; ${setStuff("hewn")} tile*=1.9;
      if(green>0.){ ${setStuff("grass")} sure=green; own=.5; } else if(brown>0.&&uPictureFeel.z>.5){ ${setStuff("planks")} sure=${rise(LEAD.wooden, "(spot.r-spot.g)/most")}*${rise(LEAD.yellower, "(spot.g-spot.b)/most")}*(uPictureFeel.z*2.-1.); } else if(brown>0.){ ${setStuff("earth")} sure=brown*(1.-2.*uPictureFeel.z); }
      sure*=uPictureFeel.x; if(sure>0.){ bool isTurned=layer==${findLayerIndex("planks")}.&&uPictureFeel.w>.5; vec4 way=vec4(stepX.xz,stepY.xz)/tile; vec2 grain=p/tile; if(isTurned){ way=vec4(way.y,-way.x,way.w,-way.z); grain=vec2(grain.y,-grain.x); }
        vec3 fiber=textureGrad(uSurfaceColor,vec3(grain,layer),way.xy,way.zw).rgb; vec4 bumps=textureGrad(uSurfaceDetail,vec3(grain,layer),way.xy,way.zw); if(isTurned) bumps.xy=vec2(1.-bumps.y,bumps.x);
        ink=mix(ink,mix(ink*fiber/tone,fiber*min(1.,dot(spot,vec3(1.))/dot(tone,vec3(1.))),own),sure); relief=mix(relief,bumps,sure); } }`;
const PUT_PICTURE = /* glsl */ `
  if(printed>0.){ vec4 relief=vec4(.5,.5,.9,1.); vec3 ink=pow(${readInk("drawn")},vec3(1.1)); if(uPictureFeel.x>0.){ float most=max(max(ink.r,ink.g),ink.b)+.02; ink*=mix(vec3(1.),uPictureLawn,${findGreen("ink")}); } ${FEEL_PICTURE}
    ink*=(1.-${SUN_SHARE}*smoothstep(.76,.95,uDaylight)*smoothstep(.62,.95,open)); ${LEFT_BY_GROUND.map(([, name, flat]) => `${name}=mix(${name},${flat},printed);`).join(" ")} totalEmissiveRadiance+=ink*(printed*uPictureSpot.w); }`;

/// Земля вже читає всі шістнадцять текстур, скільки вміє відеокарта. Місце для картинки дає таблиця відблиску: для матової землі вистачає її наближення (Karis, Black Ops II).
const SHEEN = /* glsl */ `vec4 findSheen(vec2 at){ vec4 r=at.x*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); return vec4(vec2(-1.04,1.04)*(min(r.x*r.x,exp2(-9.28*at.y))*r.x+r.y)+r.zw,0.,0.); }`;
export const countSheen = (fragment: string) => fragment.replace("#include <lights_physical_pars_fragment>", ShaderChunk.lights_physical_pars_fragment).replace("uniform sampler2D dfgLUT;", SHEEN).replace(/textureLod\( dfgLUT, (.+), 0\.0 \)/g, "findSheen($1)");

/// Без знайомих країв шейдер лишається як був: світ без картинки кращий за чорний.
export function layPicture(fragment: string): string {
  const [from, to] = [fragment.indexOf(GROUND_FROM), fragment.indexOf(GROUND_TO)];
  if (from < 0 || to < from) return fragment;
  const hoist = LEFT_BY_GROUND.map(([type, name]) => `${type} own_${name}=${type}(0.);`).join(" ");
  const keep = LEFT_BY_GROUND.map(([, name]) => `own_${name}=${name};`).join(" ");
  const read = LEFT_BY_GROUND.map(([type, name]) => `${type} ${name}=own_${name};`).join(" ");
  return countSheen(`${fragment.slice(0, from)}${FIND_PICTURE} ${hoist}
  if(printed<1.){ ${fragment.slice(from, to)} own_at=at; ${keep} } vec2 at=own_at; ${read}${PUT_PICTURE}
  ${fragment.slice(to).replace(SNOWED, `${SNOWED}(1.-${SNOW_OFF_PICTURE}*printed)*`)}`
    .replace("#include <common>", `#include <common>\n${PICTURE_PARS}`));
}
