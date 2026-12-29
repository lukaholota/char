import { BackSide, CircleGeometry, Group, LinearFilter, Mesh, PMREMGenerator, RepeatWrapping, Scene, ShaderMaterial, ShadowMaterial, SphereGeometry, Texture, Vector3, type Color, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { DEFAULT_WORLD_SETTINGS } from "@/rules/world3d/nodes";
import { findSky } from "../atmosphere";
import { findExposure, findGrade, findHeroFill } from "../exposure";
import type { LightSetup } from "./studio-stage";

export type MeadowLight = "day" | "night";
type Triple = [number, number, number];

/// Ті самі числа, з якими scripts/world3d/studio знімає панораму.
export const MEADOW = { eye: 1.2, wall: 11, hours: { day: 10, night: 19.3 } } as const;
const GROUND_REACH = 44;
const KEY_AWAY = 4.8;
const NEAR_GROUND = 2.4;
/// Середній колір панорам: з ним герой стоїть, поки файл у дорозі.
export const MEADOW_AVERAGE: Record<MeadowLight, Triple> = { day: [0.288, 0.358, 0.372], night: [0.092, 0.074, 0.08] };

const VIEW_VERTEX = "varying vec3 vAt; void main(){ vAt=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }";
/// Панорама лежить на землі до стіни дерев; далі земля віддзеркалюється, щоб здалеку під ногами не розтягувались стовбури.
/// Перед камерою повторюється клаптик трави з-під ніг: біля стіни знімок уже надто дрібний, щоб дивитись на нього зблизька.
const VIEW_FRAGMENT = /* glsl */ `varying vec3 vAt; uniform sampler2D uView; uniform vec3 uTint;
vec3 lookAt(vec2 at){ vec3 way=normalize(vec3(at.x,vAt.y-${MEADOW.eye.toFixed(1)},at.y));
  vec3 kept=texture2D(uView,vec2(atan(way.z,way.x)*.15915494+.5,acos(clamp(way.y,-1.,1.))*.31830989)).rgb; kept*=kept; return kept/(1.-min(kept,vec3(.96))); }
void main(){ float away=max(length(vAt.xz),1e-4), facing=dot(vAt.xz/away,cameraPosition.xz/max(length(cameraPosition.xz),1e-4));
  float wall=${MEADOW.wall.toFixed(1)}, tile=${NEAR_GROUND.toFixed(1)}, near=wall-abs(mod(away,wall*2.)-wall);
  vec2 grass=abs(mod(vAt.xz-tile,tile*4.)-tile*2.)-tile;
  gl_FragColor=vec4(mix(lookAt(vAt.xz*near/away),lookAt(grass),smoothstep(.2,.8,facing)*step(vAt.y,.001))*uTint,1.); }`;

/// Світло того самого місця й години в грі: сонце, небо, витримка й підсвітка героя.
export function findMeadowSetup(light: MeadowLight): LightSetup {
  const sky = findSky({ ...DEFAULT_WORLD_SETTINGS, hour: MEADOW.hours[light] });
  const daylight = Math.min(1, Math.max(0, (sky.at - 13) / 14)) * (1 - sky.veil * 0.4);
  const exposure = findExposure({ sky, isUnderground: false, isInEyes: false, isSunken: false, open: 1, glow: 0 });
  const from = sky.way.clone().multiplyScalar(KEY_AWAY).toArray() as Triple;
  const sun = { color: [...sky.sun] as Triple, power: sky.power, from };
  const dark = { color: [0, 0, 0] as Triple, power: 0, from };
  const fire = { color: [1, 0.55, 0.26] as Triple, power: 2.6, from: [2.9, 1.5, 3.4] as Triple };
  const farFire = { color: [1, 0.5, 0.2] as Triple, power: 1.4, from: [-0.6, 1, -4.6] as Triple };
  return {
    key: light === "day" ? sun : fire, rims: light === "day" ? [dark, dark, dark] : [sun, farFire, dark],
    low: MEADOW_AVERAGE[light], high: MEADOW_AVERAGE[light], around: sky.ambient, exposure,
    grade: findGrade(sky, { isUnderground: false, daylight, open: 1 }), heroFill: findHeroFill(exposure, false),
  };
}

export async function loadMeadow(light: MeadowLight, quality: "high" | "light"): Promise<ImageBitmap> {
  const url = `/world3d/studio/${light}${quality === "light" ? "-light" : ""}.webp`;
  const response = await fetch(url, { priority: "low" });
  if (!response.ok) throw new Error(`Не вдалося завантажити ${url}: ${response.status}`);
  return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

/// Галявина з гри навколо героя: знята панорама, спроєктована на землю й дерева, його тінь на траві й світло з неї ж.
export class StudioMeadow {
  readonly group = new Group();
  readonly environment: WebGLRenderTarget;
  private readonly view = new Texture();
  private readonly paint: ShaderMaterial;
  private readonly wallPaint: ShaderMaterial;
  private readonly shade: ShadowMaterial;
  private readonly floor = new CircleGeometry(GROUND_REACH, 48).rotateX(-Math.PI / 2);
  private readonly wall = new SphereGeometry(MEADOW.wall, 64, 16, 0, Math.PI * 2, 0, Math.PI / 2);

  constructor(renderer: WebGLRenderer, image: ImageBitmap, shade: { color: Color; share: number }, tint: Triple = [1, 1, 1]) {
    const look = { vertexShader: VIEW_VERTEX, fragmentShader: VIEW_FRAGMENT, uniforms: { uView: { value: this.view }, uTint: { value: new Vector3(...tint) } } };
    this.paint = new ShaderMaterial(look);
    this.wallPaint = new ShaderMaterial({ ...look, side: BackSide, depthWrite: false });
    Object.assign(this.view, { image, flipY: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, needsUpdate: true });
    this.shade = new ShadowMaterial({ color: shade.color, opacity: shade.share, depthWrite: false });
    const [floor, wall] = [new Mesh(this.floor, this.paint), new Mesh(this.wall, this.wallPaint)];
    [floor.renderOrder, wall.renderOrder] = [5, 6];
    const room = new Scene();
    room.add(floor, wall);
    const generator = new PMREMGenerator(renderer);
    this.environment = generator.fromScene(room, 0, 0.1, 100, { position: new Vector3(0, MEADOW.eye, 0) });
    generator.dispose();
    image.close();
    const shadow = new Mesh(this.floor, this.shade);
    shadow.position.y = 0.003;
    shadow.receiveShadow = true;
    this.group.add(floor, wall, shadow);
  }

  dispose() {
    [this.environment, this.view, this.paint, this.wallPaint, this.shade, this.floor, this.wall].forEach((part) => part.dispose());
  }
}
