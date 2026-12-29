import { Box3, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, RepeatWrapping, Vector3, Vector4 } from "three";
import { BLOCKS_EFFECT } from "@/rules/world3d/solids";
import type { WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { findDirection, VOLUME_SHAPES, type SpellVolume } from "@/rules/world3d/volumes";
import { listWallSegments, WALL_POINTS_LIMIT } from "@/rules/world3d/wall-volume";
import { EDGE_SPILL } from "./effects/cloud-edge";

const DEFAULT_LINE_WIDTH_FEET = 5;
const FOOT = 0.3048;
const OPEN_SHARE = 1.2;
const CONE_EDGE = 0.86;
const DEFAULT_WALL_WIDTH_FEET = 1;
const BENDS = { straight: 0, ring: 1, dome: 2 };

/// Як далеко зона дістає в кожному напрямку: стіна чи перекриття обрізають її так само, як у правилах.
/// Друге число — для хмар: дим лежить на воді, а сліди й розмітка видні й на дні броду.
export class ReachMap {
  readonly texture: DataTexture;
  private readonly values: Uint16Array<ArrayBuffer>;
  private measured: { space: WorldSpace; key: string } | null = null;

  constructor(private readonly columns = 96, private readonly rows = 48) {
    this.values = new Uint16Array(columns * rows * 2);
    this.texture = new DataTexture(this.values, columns, rows, RGFormat, HalfFloatType);
    this.texture.wrapS = RepeatWrapping;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
  }

  /// Промінь не довший, ніж сама зона в цьому напрямку: для конуса й лінії більшість напрямків порожні.
  measure(space: WorldSpace, volume: SpellVolume, origin: Vec3Mm = volume.origin) {
    const key = JSON.stringify([volume, origin]);
    if (this.measured?.space === space && this.measured.key === key) return;
    this.measured = { space, key };
    const open = findFieldReach(volume) * OPEN_SHARE;
    const forward = findDirection(volume.yaw, volume.pitch);
    for (let row = 0; row < this.rows; row += 1) {
      const slope = ((row + 0.5) / this.rows) * Math.PI;
      for (let column = 0; column < this.columns; column += 1) {
        const turn = ((column + 0.5) / this.columns - 0.5) * Math.PI * 2;
        const [x, y, z] = [Math.cos(turn) * Math.sin(slope), Math.cos(slope), Math.sin(turn) * Math.sin(slope)];
        const meters = findRayLength(volume, x * forward[0] + y * forward[1] + z * forward[2]);
        const reach = meters * 1000;
        const end: Vec3Mm = [origin[0] + x * reach, origin[1] + y * reach, origin[2] + z * reach];
        const hit = reach > 0 ? space.findRayHit(origin, end, undefined, BLOCKS_EFFECT) : null;
        const solid = hit ? hit.share * meters : open;
        const cell = (row * this.columns + column) * 2;
        this.values[cell] = DataUtils.toHalfFloat(solid);
        this.values[cell + 1] = DataUtils.toHalfFloat(findWaterReach(space, origin, hit?.point ?? end, y) ?? solid);
      }
    }
    this.texture.needsUpdate = true;
  }

  /// Метри до перешкоди в цьому напрямку — для уламків, які рахує процесор.
  read([x, y, z]: readonly [number, number, number]) {
    const column = Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 0.5) * this.columns) % this.columns;
    const row = Math.min(this.rows - 1, Math.floor((Math.acos(Math.min(1, Math.max(-1, y / Math.hypot(x, y, z)))) / Math.PI) * this.rows));
    return DataUtils.fromHalfFloat(this.values[(row * this.columns + column) * 2]);
  }

  dispose() {
    this.texture.dispose();
  }
}

/// Метри до поверхні води, під яку заходить промінь; з-під води зона росте як завжди.
function findWaterReach(space: WorldSpace, origin: Vec3Mm, end: Vec3Mm, rise: number) {
  const top = space.findWaterTop(end);
  return top !== null && origin[1] > top ? (top - origin[1]) / rise / 1000 : null;
}

/// Нулі явні: `new Vector4()` дає w = 1, і матеріал малює ввімкнену кулю в точці (0, 0, 0).
export function createFieldUniforms() {
  return {
    uFieldAt: { value: new Vector4(0, 0, 0, 0) }, uFieldWay: { value: new Vector4(0, 0, 0, 0) }, uFieldSide: { value: new Vector4(0, 0, 0, 0) }, uFieldColor: { value: new Color("#ff9a4a") }, uFieldReach: { value: null as DataTexture | null },
    uZoneWall: createWallUniform(),
    uFlashAt: { value: new Vector4(0, 0, 0, 0) }, uFlashColor: { value: new Color(0, 0, 0) }, uFlashReach: { value: null as DataTexture | null },
  };
}
export type FieldUniforms = ReturnType<typeof createFieldUniforms>;

export function writeField(uniforms: FieldUniforms, volume: SpellVolume) {
  const [x, y, z] = volume.origin;
  uniforms.uFieldAt.value.set(x / 1000, y / 1000, z / 1000, volume.sizeFeet * FOOT);
  writeZone(uniforms.uFieldWay.value, uniforms.uFieldSide.value, volume, uniforms.uZoneWall.value);
}

/// Точки основи стіни від її початку. Кожен матеріал читає одну зону, тож має власний перелік.
export const createWallUniform = () => ({ value: Array.from({ length: WALL_POINTS_LIMIT }, () => new Vector3()) });

/// way — вісь зони й номер форми, side — вісь убік і половина ширини (для циліндра — висота, для стіни — висота, вигин, кількість точок і половина товщини).
export function writeZone(way: Vector4, side: Vector4, volume: SpellVolume, wall: Vector3[]) {
  if (volume.shape === "wall") {
    const points = volume.points ?? [];
    points.forEach((point, index) => wall[index]?.copy(toMeters(point)).sub(toMeters(volume.origin)));
    way.set(0, 1, 0, VOLUME_SHAPES.indexOf("wall") + 1);
    side.set(findWallHeight(volume), BENDS[volume.bend ?? "straight"], Math.min(points.length, WALL_POINTS_LIMIT), findSideSize(volume));
    return;
  }
  way.set(...findDirection(volume.yaw, volume.pitch), VOLUME_SHAPES.indexOf(volume.shape) + 1);
  side.set(...findDirection((volume.yaw ?? 0) + 90), findSideSize(volume));
}

/// Куля, в яку вміщується вся зона.
export function findZoneBound(volume: SpellVolume): { center: Vector3; radius: number } {
  const size = volume.sizeFeet * FOOT;
  const origin = toMeters(volume.origin);
  if (volume.shape === "sphere") return { center: origin, radius: size };
  if (volume.shape === "wall") return findWallBound(volume);
  const half = findSideSize(volume) / (volume.shape === "cylinder" ? 2 : 1);
  if (volume.shape === "cylinder") return { center: origin.setY(origin.y + half), radius: Math.hypot(size, half) };
  const middle = volume.shape === "cone" ? 0.625 : 0.5;
  return { center: origin.addScaledVector(new Vector3(...findDirection(volume.yaw, volume.pitch)), size * middle), radius: volume.shape === "cone" ? size * middle : Math.hypot(size / 2, half * (volume.shape === "cube" ? Math.SQRT2 : 1)) };
}

function findWallBound(volume: SpellVolume): { center: Vector3; radius: number } {
  const half = findSideSize(volume);
  if (volume.bend === "dome") return { center: toMeters(volume.origin), radius: (volume.sizeFeet * FOOT) / 2 + half };
  const box = new Box3().setFromPoints(listWallSegments(volume).flat().map(toMeters));
  box.max.y += findWallHeight(volume);
  return { center: box.getCenter(new Vector3()), radius: box.getSize(new Vector3()).length() / 2 + half };
}

/// Скільки метрів угору здіймається стіна; купол — на свій радіус.
export const findWallHeight = ({ bend, sizeFeet, heightFeet }: SpellVolume) => (bend === "dome" ? sizeFeet / 2 : (heightFeet ?? sizeFeet)) * FOOT;

const findSideSize = ({ shape, sizeFeet, heightFeet, widthFeet }: SpellVolume) =>
  (shape === "cylinder" ? (heightFeet ?? sizeFeet) : shape === "line" ? (widthFeet ?? DEFAULT_LINE_WIDTH_FEET) / 2 : shape === "wall" ? (widthFeet ?? DEFAULT_WALL_WIDTH_FEET) / 2 : sizeFeet / 2) * FOOT;

/// Найдальша точка зони від її початку: на стільки міряється карта досяжності.
export const findFieldReach = ({ shape, sizeFeet, heightFeet, widthFeet }: SpellVolume) =>
  FOOT * (shape === "wall" ? Math.hypot(sizeFeet, heightFeet ?? sizeFeet) : shape === "sphere" ? sizeFeet : shape === "cylinder" ? Math.hypot(sizeFeet, heightFeet ?? sizeFeet) : shape === "cube" ? sizeFeet * 1.23 : shape === "cone" ? sizeFeet * 1.12 : Math.hypot(sizeFeet, (widthFeet ?? DEFAULT_LINE_WIDTH_FEET) / 2));

/// Довжина зони в напрямку, що відхиляється від осі на кут із косинусом ahead; 0 — туди вона не сягає.
function findRayLength(volume: SpellVolume, ahead: number): number {
  /// Стіна росте з усієї основи, а не з одної точки: перешкода між ними її не обрізає.
  if (volume.shape === "wall") return 0;
  const whole = findFieldReach(volume) * EDGE_SPILL;
  if (volume.shape === "cone") return ahead > CONE_EDGE ? whole : 0;
  if (volume.shape !== "line") return whole;
  return ahead > 0 ? Math.min(whole, (findSideSize(volume) + 0.3) / Math.max(0.001, Math.sqrt(1 - Math.min(1, ahead) ** 2))) : 0;
}

/// Наскільки вище за саму точку проходить другий промінь до поверхні: осередок за кілька сантиметрів від підлоги бачить її лише впритул.
export const FLOOR_LIFT = "max(.35,.06*far)";

export const READ_REACH = /* glsl */ `
vec2 readReaches(sampler2D map, vec3 way){ return texture(map,vec2(atan(way.z,way.x)/6.2831853+.5,acos(clamp(way.y,-1.,1.))/3.14159265)).rg; }
float readReach(sampler2D map, vec3 way){ return readReaches(map,way).r; }
float readSurfaceReach(sampler2D map, vec3 o, float far){ return max(readReach(map,o/max(far,.001)),readReach(map,normalize(o+vec3(0.,${FLOOR_LIFT},0.)))); }`;

/// Метри до межі зони зсередини; відʼємне — поза нею. Та сама форма, що й у `volumes.ts`.
export const READ_ZONE = /* glsl */ `
uniform vec3 uZoneWall[${WALL_POINTS_LIMIT}]; float zoneRise;
/// Заодно лишає в zoneRise висоту над основою стіни.
float findWallDepth(vec3 o, vec4 side, float size){
  zoneRise=o.y; if(side.y>1.5) return min(side.w-abs(length(o)-size*.5),o.y+.3); float gap=abs(length(o.xz)-size*.5);
  if(side.y<.5){ gap=1e4; int last=int(side.z)-1; for(int i=0;i<last;i++){ vec3 a=uZoneWall[i], way=uZoneWall[i+1]-a; float t=clamp(dot(o.xz-a.xz,way.xz)/max(dot(way.xz,way.xz),1e-5),0.,1.); float off=length(o.xz-a.xz-way.xz*t); if(off<gap){ gap=off; zoneRise=o.y-a.y-way.y*t; } } }
  return min(side.w-gap,min(zoneRise+.3,side.x-zoneRise));
}
float findZoneDepth(vec3 o, vec4 aim, vec4 side, float size){
  int shape=int(aim.w+.5); if(shape==1) return size-length(o); if(shape==6) return findWallDepth(o,side,size);
  if(shape==2) return min(o.y+.3,min(size-length(o.xz),side.w-o.y));
  float along=dot(o,aim.xyz); if(along<(aim.y>.9?-.3:-.06)) return min(along,-.5); float across=sqrt(max(dot(o,o)-along*along,0.));
  if(shape==3) return min((along*.5-across)*.894,size-along);
  if(shape==5) return min(side.w-across,size-along);
  vec3 up=cross(aim.xyz,side.xyz); return min(min(side.w-abs(dot(o,side.xyz)),side.w-abs(dot(o,up))),size-along);
}`;

/// Межу малює сама поверхня: зріз лягає на підлогу, сходи, стіни й нерівний ґрунт без окремої геометрії.
export const FIELD_PARS = /* glsl */ `
uniform vec4 uFieldAt; uniform vec4 uFieldWay; uniform vec4 uFieldSide; uniform vec3 uFieldColor; uniform highp sampler2D uFieldReach; uniform vec4 uFlashAt; uniform vec3 uFlashColor; uniform highp sampler2D uFlashReach;
${READ_REACH}${READ_ZONE}`;

export const PUT_FLASH = /* glsl */ `
  if(uFlashAt.w>.001){ vec3 away=uFlashAt.xyz-vWorld; float far=length(away); vec3 way=away/max(far,.001);
    float seen=mix(.22,1.,smoothstep(-1.1,.15,readReach(uFlashReach,-way)-far)); float fall=pow(max(1.-far/uFlashAt.w,0.),1.6);
    reflectedLight.directDiffuse+=diffuseColor.rgb*uFlashColor*(.25+.75*abs(dot(vWorldNormal,way)))*fall*seen; }`;

export const PUT_FIELD = /* glsl */ `
  if(uFieldWay.w>.5){ float depth=findZoneDepth(vWorld-uFieldAt.xyz,uFieldWay,uFieldSide,uFieldAt.w); if(depth>0.){ vec3 o=vWorld-uFieldAt.xyz; float far=length(o);
    float seen=smoothstep(-.3,-.12,readSurfaceReach(uFieldReach,o,far)-far); float line=1.-smoothstep(.05,.05+fwidth(depth)*1.5,depth); float fringe=exp(-depth*2.4)*.34;
    gl_FragColor.rgb=mix(gl_FragColor.rgb,uFieldColor,seen*clamp(line*.92+fringe+.13,0.,.95)); } }`;

export const toMeters = ([x, y, z]: Vec3Mm) => new Vector3(x / 1000, y / 1000, z / 1000);
