import { Vector3, Vector4, type MeshStandardMaterial } from "three";
import { TERRAIN_THICKNESS, type PropNode, type WallNode, type WorldNode, type ZoneNode } from "@/rules/world3d/nodes";
import { findPropSize } from "@/rules/world3d/prop-size";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";
import { LID_MARK } from "./draw-vault";
import { NO_CUT, ROCK_CUT } from "./part-states";
import { findLayerIndex } from "./surface-layers";
import { PLACE_CAP, READ_PART, TILING_PARS } from "./world-material";

/// Стільки породи лишається від ближнього схилу: зріз видно, а підлогу за ним не закрито.
const LIP = 0.7;
/// Бічні стіни сходять до зрізу похило, а дальня половина зали лишається цілою.
const BAND = 2.5;
const RISE = 3.4;
const WHOLE = 14;
/// Підлога лишається цілою, схил зрізається, а поміж ними перехід плавний: від різкої межі на сітці виходили б сходинки.
/// Вища зала поруч стоїть на своєму підмурку, що сходить від її краю положистіше за погляд камери.
const MAX_FLOORS = 8;
const FLOOR_EDGE = 0.2;
const FLOOR_MARGIN = 3;
const FLOOR_SLOPE = 0.6;
/// Підмурок сходить у зріз сусідньої зали плавно: від різкого стику через усю породу йшла пряма складка.
const FLOOR_BLEND = 1;
/// На стільки пласт може виступати над зрізом: більше — і за ним порожньо.
const LINING_SLACK = 0.3;
/// Стіна замурована, коли за обома її краями порода стоїть вище за двері.
const [WALL_END_MM, WALLED_IN_MM] = [600, 2000];
const NO_FLOOR = -1e6;
/// Позначка в полі dry: цей камінь — частина стіни й ховається разом із нею.
export const LINING_MARK = -1;
const PLACED = 2;
const STEP = 0.25;
/// Мілкіше зрізане ще намальоване підлогою, тож і дотик лишається підлогою: насип під стіною зрізано на кілька сантиметрів.
const PAINTED = 0.3;
const ABOVE_FLOOR_MM = 20;

const blendTop = (one: number, other: number) => Math.max(one, other) + Math.max(0, FLOOR_BLEND - Math.abs(one - other)) ** 2 / (4 * FLOOR_BLEND);
const ease = (from: number, to: number, value: number) => { const share = Math.min(1, Math.max(0, (value - from) / (to - from))); return share * share * (3 - 2 * share); };

/// Під землею камера згори стоїть за скелею. Ближній схил осідає до низького зрізу; простір гри при цьому не міняється.
export class RockCut {
  readonly uniforms = {
    uRockAt: { value: new Vector3() },
    uRockWay: { value: new Vector3() },
    uRockFloor: { value: Array.from({ length: MAX_FLOORS }, () => new Vector4(0, 0, 1, 1)) },
    uRockFloorTop: { value: new Array<number>(MAX_FLOORS).fill(NO_FLOOR) },
  };
  private halls: readonly ZoneNode[] = [];
  private isUnderground = false;
  /// Герой у печері під горою: її верх зрізається так само, як під землею.
  isInside = false;
  /// Висота верху гори, прибраного з кадру над цією точкою (у метрах), або null, де гору намальовано.
  findHiddenLid: ((x: number, z: number) => number | null) | null = null;
  private eyeHeight = 0;
  private hasRock = false;
  private readonly lined: MeshStandardMaterial[] = [];

  show(nodes: readonly WorldNode[], isUnderground: boolean) {
    this.isUnderground = isUnderground;
    if (isUnderground && !this.hasRock) this.addCutToWalls();
    this.halls = nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "interior");
  }

  update(hero: Vec3Mm, camera: Vector3, ground: Ground, isWhole: boolean) {
    const { uRockAt: { value: at }, uRockWay: { value: way } } = this.uniforms;
    this.eyeHeight = camera.y;
    if (this.isInside && !this.hasRock) this.addCutToWalls();
    const near = this.listNearHalls(hero);
    this.aim(at, hero, ground, near[0]);
    this.raiseFloors(near, ground);
    const [x, z] = [camera.x - hero[0] / 1000, camera.z - hero[2] / 1000];
    const far = Math.max(0.01, Math.hypot(x, z));
    const isOutside = Math.max(ease(5, 8, camera.y - at.y), ease(0.5, 2.5, (ground.findHeight(camera.x, camera.z) ?? at.y) - at.y));
    way.set(x / far, (this.isUnderground || this.isInside) && !isWhole ? isOutside : 0, z / far);
  }

  /// Дотик проходить крізь зрізане: промінь починається там, де виходить зі скелі в залу. Сам зріз непрозорий: за ним нема чого шукати, і повертається кінець променя `to`.
  skip(from: Vec3Mm, to: Vec3Mm, ground: Ground): Vec3Mm {
    if (!this.uniforms.uRockWay.value.y && !this.findHiddenLid) return from;
    const way = to.map((value, axis) => value - from[axis]);
    const length = Math.hypot(...way) / 1000;
    let start = from;
    let isInRock = false;
    for (let gone = STEP; gone < length; gone += STEP) {
      const spot = from.map((value, axis) => value + (way[axis] * gone) / length) as unknown as Vec3Mm;
      const [x, y, z] = spot.map((value) => value / 1000);
      const height = ground.findHeight(x, z);
      if (height === null) continue;
      /// Прибраний верх — повітря: під ним промінь починається вже в печері, а не впирається в невидимий схил.
      const lid = this.findHiddenLid?.(x, z) ?? null;
      if (lid !== null && y < lid - TERRAIN_THICKNESS / 1000) return spot;
      if (y > height) {
        if (isInRock) start = spot;
        isInRock = false;
        continue;
      }
      const top = this.findTop(x, z, height);
      if (y <= top && top < height - PAINTED) return to;
      if (y <= top) return isInRock ? [spot[0], height * 1000 + ABOVE_FLOOR_MM, spot[2]] : start;
      isInRock = true;
    }
    return start;
  }

  /// Висота породи в кадрі після зрізу. Те саме, що TRIM_ROCK у шейдері. Ріжемо лише за положенням точки: зважений нахил розводив
  /// спільні кути схилу й стіни печери, і крізь щілину світило небо.
  findTop(x: number, z: number, height: number): number {
    return this.uniforms.uRockWay.value.y ? Math.min(height, this.findCutTop(x, z)) : height;
  }

  /// Площина зрізу. Те саме, що findCutTop у шейдері.
  findCutTop(x: number, z: number): number {
    const { uRockAt: { value: at }, uRockWay: { value: way } } = this.uniforms;
    const along = (x - at.x) * way.x + (z - at.z) * way.z;
    return this.findFloorTop(at.y + LIP + Math.max(0, BAND - along) * RISE, x, z) + (1 - way.y) * WHOLE;
  }

  /// Пласт прикриває схил спереду. Де схил зрізано, пласт висів би порожньою шкаралупою, а з камери над верхом високого пласта видно щілини за його плитами.
  isCutBehind(node: PropNode, ground: Ground): boolean {
    const { model, at, yaw } = node;
    const [width, tall, deep] = findPropSize(node).map((side) => side / 1000);
    if (model === "rockStrata" && this.uniforms.uRockWay.value.y && this.eyeHeight > at[1] / 1000 + tall) return true;
    return [-0.5, 0, 0.5].some((across) => [-0.5, 0].some((back) => {
      const side = rotateFlat(across * width, back * deep, yaw);
      const [x, z] = [at[0] / 1000 + side.x, at[2] / 1000 + side.z];
      const height = ground.findHeight(x, z);
      return height !== null && this.findTop(x, z, height) < Math.min(height, at[1] / 1000 + tall) - LINING_SLACK;
    }));
  }

  /// Верх породи обабіч замурованої стіни: без скелі довкола вона стояла б плитою й показувала б, де прохід.
  findRockAround({ at, yaw, size }: WallNode, ground: Ground): RockAround | null {
    if (!this.uniforms.uRockWay.value.y) return null;
    const ends = [-1, 1].map((side) => {
      const end = rotateFlat(side * (size[0] / 2 + WALL_END_MM), 0, yaw);
      const [x, z] = [(at[0] + end.x) / 1000, (at[2] + end.z) / 1000];
      const height = ground.findHeight(x, z);
      return height === null || height * 1000 < at[1] + WALLED_IN_MM ? null : { height, top: this.findTop(x, z, height) };
    });
    const [left, right] = ends;
    if (!left || !right) return null;
    return { topMm: Math.min(left.top, right.top) * 1000, middleMm: this.findCutTop(at[0] / 1000, at[2] / 1000) * 1000, isCut: [left, right].some(({ height, top }) => top < height - LINING_SLACK) };
  }

  trim(material: MeshStandardMaterial) {
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${ROCK_PARS}`).replace("#include <project_vertex>", `${TRIM_ROCK}\n#include <project_vertex>`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${ROCK_PARS}`).replace("#include <opaque_fragment>", `${PAINT_ROCK_CUT}\n#include <opaque_fragment>`);
    };
  }

  /// Глуха стіна в скелі зрізається разом із нею, тією самою похилою площиною: рівний зріз лишав би на схилі плиту або щілину.
  /// Завал під ближнім схилом стоїть уже за зрізом: без скелі довкола він стирчав би з неї чорними уламками.
  hideLining(material: MeshStandardMaterial) {
    this.lined.push(material);
    if (this.hasRock) material.defines!.HAS_ROCK_CUT = "";
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${onlyInRock(CUT_PARS)}`).replace("#include <project_vertex>", `${onlyInRock(HIDE_LINING)}\n#include <project_vertex>`).replace(PLACE_CAP, `${onlyInRock(LAY_CAP_ON_ROCK)}${PLACE_CAP}`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${onlyInRock(CUT_PARS)}`).replace("void main() {", `${onlyInRock(TILING_PARS)}void main() {`).replace(READ_PART, `${READ_PART}${onlyInRock(CUT_WITH_ROCK)}`).replace("#include <opaque_fragment>", `${onlyInRock(PAINT_LID)}\n#include <opaque_fragment>`);
    };
  }

  /// Просто неба цей код нічого не малює, а час кадру забирає. dispose, а не needsUpdate: інакше three тримав би обидва набори програм.
  /// Перемикач «під землею» гасить сонце, тож програми того кадру однаково збираються наново.
  private addCutToWalls() {
    this.hasRock = true;
    for (const material of this.lined) {
      material.defines!.HAS_ROCK_CUT = "";
      material.dispose();
    }
  }

  private listNearHalls(hero: Vec3Mm) {
    return this.halls.map((hall) => ({ hall, gap: findGap(hall, hero) })).sort((left, right) => left.gap - right.gap);
  }

  /// У залі межа зрізу стоїть посередині, хоч де герой: інакше вигнута ближня стіна закривала б боки. У ході без зали її веде герой.
  private aim(at: Vector3, hero: Vec3Mm, ground: Ground, near?: NearHall) {
    at.fromArray(hero).divideScalar(1000);
    if (!near || near.gap >= PLACED) return;
    const [x, z] = [near.hall.at[0] / 1000, near.hall.at[2] / 1000];
    at.lerp(new Vector3(x, ground.findHeight(x, z) ?? at.y, z), 1 - ease(0, PLACED, near.gap));
  }

  /// shortcut: до 8 найближчих зал, поворот зони не враховано; масив більший і кут у ньому — коли з'являться повернуті печерні зали.
  private raiseFloors(near: readonly NearHall[], ground: Ground) {
    const { uRockFloor: { value: floors }, uRockFloorTop: { value: tops } } = this.uniforms;
    floors.forEach((floor, index) => {
      const hall = near[index]?.hall;
      const [x, z] = hall ? [hall.at[0] / 1000, hall.at[2] / 1000] : [0, 0];
      const height = hall && ground.findHeight(x, z);
      tops[index] = height == null ? NO_FLOOR : height + FLOOR_EDGE;
      if (hall) floor.set(x, z, hall.size[0] / 2000, hall.size[2] / 2000);
    });
  }

  private findFloorTop(slope: number, x: number, z: number): number {
    const { uRockFloor: { value: floors }, uRockFloorTop: { value: tops } } = this.uniforms;
    return floors.reduce((top, floor, index) => {
      const away = (Math.hypot((x - floor.x) / floor.z, (z - floor.y) / floor.w) - 1) * Math.min(floor.z, floor.w);
      return blendTop(top, tops[index] - Math.max(0, away - FLOOR_MARGIN) * FLOOR_SLOPE);
    }, slope);
  }
}

/// topMm — верх породи обабіч після зрізу, middleMm — площина зрізу посередині самої стіни.
export type RockAround = { topMm: number; middleMm: number; isCut: boolean };
type NearHall = { hall: ZoneNode; gap: number };

/// Висота теж рахується: нижня зала під краєм верхньої інакше зрізалась би за підлогою верхньої.
function findGap({ at, yaw, size }: ZoneNode, [x, y, z]: Vec3Mm): number {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  return Math.hypot(Math.max(0, Math.abs(local.x) - size[0] / 2), Math.max(0, Math.abs(local.z) - size[2] / 2), Math.max(0, at[1] - y, y - at[1] - size[1])) / 1000;
}

const onlyInRock = (lines: string) => `\n#ifdef HAS_ROCK_CUT\n${lines}\n#endif\n`;
const CUT_PARS = /* glsl */ `uniform vec3 uRockAt; uniform vec3 uRockWay; uniform vec4 uRockFloor[${MAX_FLOORS}]; uniform float uRockFloorTop[${MAX_FLOORS}];
  float findCutTop(vec3 at){ float top=uRockAt.y+${LIP.toFixed(2)}+max(0.,${BAND.toFixed(2)}-dot(at.xz-uRockAt.xz,uRockWay.xz))*${RISE.toFixed(2)};
    for(int i=0;i<${MAX_FLOORS};i++){ vec4 hall=uRockFloor[i]; float away=(length((at.xz-hall.xy)/hall.zw)-1.)*min(hall.z,hall.w); float base=uRockFloorTop[i]-max(0.,away-${FLOOR_MARGIN.toFixed(2)})*${FLOOR_SLOPE.toFixed(2)}; float near=max(0.,${FLOOR_BLEND.toFixed(2)}-abs(top-base)); top=max(top,base)+near*near/${(4 * FLOOR_BLEND).toFixed(2)}; }
    return top+(1.-uRockWay.y)*${WHOLE.toFixed(1)}; }`;
const ROCK_PARS = `${CUT_PARS} varying float vRock;`;
/// Під низьким зрізом камінь завалу лишився б без стіни, а проти світла зали з камери видно лише його чорну спину.
/// Трава росте окремо від землі (sprig.w > 0): разом зі зрізаним верхом гори її не стало б, і вона висіла б над залою.
const HIDE_LINING = /* glsl */ `
#ifdef USE_INSTANCING
  if(uRockWay.y>0.&&(sprig.w<-2.5||sprig.w>0.)){ vec3 foot=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz; if(findCutTop(foot)<foot.y+(sprig.w>0.?-.3:4.5)) transformed=vec3(0.); }
#endif`;
const FROM_ROCK = ((NO_CUT + ROCK_CUT) / 2).toFixed(1);
/// Кришка тримається на чотирьох кутах, тож посередині може стояти трохи вище за вигнутий зріз.
const CUT_WITH_ROCK = `if(part.y>${FROM_ROCK}) part.y=findCutTop(vWorld)+(vSway<0.?.5:0.);`;
const LAY_CAP_ON_ROCK = `if(cut>${FROM_ROCK}) cut=clamp(findCutTop((modelMatrix*vec4(position,1.)).xyz)-modelMatrix[3].y,position.y+.001,position.y-meta.z-.001);`;
/// Зрізане трохи вище там, де скеля була вища: інакше схил і його шкіра лягли б в одну площину й блимали.
const TRIM_ROCK = /* glsl */ `
  vRock=0.;
  if(uRockWay.y>0.){ vec3 at=(modelMatrix*vec4(transformed,1.)).xyz; float top=findCutTop(at);
    vRock=max(0.,at.y-top); transformed.y-=vRock-min(.12,vRock*.02); }`;
/// Світло зали в товщу скелі не сягає, тож зріз має власний тон: край світлий, далі й вище темніший. До чорного не доходить: чорна пляма серед світлої породи читалася дірою.
/// Тон починається з третини метра: від нуля його межа йшла б по ребрах сітки сходинками. Крутий злам читає камінь збоку: згори той самий малюнок розтягся б у сірі смуги.
const PAINT_ROCK_CUT = /* glsl */ `
  if(vRock>.3){ vec3 broken=abs(cross(stepX,stepY)); bool isSide=broken.y<.7*length(broken), isAcross=broken.x>broken.z; vec2 lies=isSide?(isAcross?vWorld.zy:vWorld.xy):p;
    Tiling face=planTiling(lies/2.7,p); face.dx=(isSide?(isAcross?stepX.zy:stepX.xy):stepX.xz)/2.7; face.dy=(isSide?(isAcross?stepY.zy:stepY.xy):stepY.xz)/2.7;
    vec3 stone=readTiled(uSurfaceColor,face,ROCK).rgb; vec4 relief=readTiled(uSurfaceDetail,face,ROCK); stone*=stone*max(.35,.8+(relief.x-.5)*1.1+(relief.y-.5)*.8);
    vec3 glow=readLight(vWorld+vec3(0.,.8,0.)-vec3(uRockWay.x,0.,uRockWay.z)*(1.+vRock*.35)).rgb; float edge=1.-smoothstep(.7,1.6,vRock);
    vec3 section=stone*(.34+edge*.42+glow*.6)*mix(1.,.72,smoothstep(1.5,8.,vRock))*mix(1.,.6,smoothstep(1.5,6.,vWorld.y-uRockAt.y)); outgoingLight=mix(outgoingLight,section,smoothstep(.3,1.,vRock)); }`.replaceAll("ROCK", `${findLayerIndex("rock")}.`);
/// Верх сусіднього склепіння — та сама товща скелі, тож над зрізом він має її тон і малюнок, ніби його зрізано врівень. Світла тут немає: під кришкою чужа зала, і її вогонь видавав би сховану кімнату.
const PAINT_LID = /* glsl */ `
  if(vGlow>0.&&vGlow<${(LID_MARK * 2).toFixed(4)}&&uRockWay.y>0.){ float vRock=(vWorld.y-findCutTop(vWorld))*uRockWay.y; vec3 way=vWorld-cameraPosition, spot=vWorld;
    if(way.y<0.) spot=cameraPosition+way*((findCutTop(vWorld)-cameraPosition.y)/way.y); vec2 p=spot.xz; vec3 stepX=dFdx(spot), stepY=dFdy(spot); ${PAINT_ROCK_CUT.replaceAll("vWorld", "spot").replace("+glow*.6", "")} }`;
