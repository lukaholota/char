import { CustomBlending, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, ZeroFactor, type IUniform, type Object3D } from "three";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import type { PropNode, WorldNode } from "@/rules/world3d/nodes";
import { findPropScale, findPropSize } from "@/rules/world3d/prop-size";
import { findPropSpec, type PropModel } from "@/rules/world3d/props";
import { findAssetSize } from "@/rules/world3d/solids";
import type { Surface, WorldSpace } from "@/rules/world3d/space";
import { toRadians } from "@/rules/world3d/units";
import { insist } from "./insist";
import { findPropPrint, hasPropFeet, loadPropFeet, packPrints, PROP_SPREAD_METERS, type PropPrint } from "./prop-prints";

/// Пляма — килимок SIDE × SIDE точок: кожна лежить на своїй висоті, тож сходи й схил він обгортає.
const SIDE = 4;
const FIGURES = 64;
const FLOATS = { spot: 4, shape: 4, heights: SIDE * SIDE, sole: 3 };
/// Вище цього фігура вже не торкається землі.
const FADE_METERS = 1.2;
const FIGURE_REACH_METERS = 0.6;
const PROP_REACH_METERS = 0.35;
const DARKNESS = { figure: 0.76, prop: 0.55 };
const LEAST_HEIGHT_MM = 300;
const LEAST_WIDTH_MM = 320;
const NO_FLOOR = -100;
const NO_PRINT = -1;
/// Завантажена модель трохи вужча за свою коробку: тінь починається під самим тілом.
const BOX_SHARE = 0.88;
const STILL_METERS = 0.01;
const LYING_DEGREES = 30;
const PRINTS_APPEAR_MS = 400;
/// Сходи в правилах — похила площина, а намальована приступка стоїть над нею на стільки метрів.
const STAIRS_STAND_OUT_METERS = 0.19;
/// Породу ніхто не ставив: вона росте з підлоги рядами, де плями сусідів складаються в чорну облямівку, або звисає зі стелі.
const ROCK_GROWTH: ReadonlySet<string> = new Set<PropModel>(["saltGrowth", "rockHeap", "rockLedge", "rockStrata", "stalagmite", "ruin-stalagmites", "crystalCluster", "stalactite", "caveColumn", "dripstoneCurtain", "saltPlate", "ruin-flowstone", "ruin-vault-edge"]);
/// На скільки метрів намальоване вище за поверхню правил; точка світу — у міліметрах.
type FindLift = (surface: Surface, x: number, z: number) => number;
const findNoLift: FindLift = () => 0;

export type ContactBody = { spot: { x: number; y: number; z: number }; radius: number };
type Stain = { x: number; y: number; z: number; yaw: number; halfX: number; halfZ: number; spread: number; darkness: number; part: number; heights: readonly number[]; print?: PropPrint; fade?: number };

/// Без тіней від ламп фігури й меблі ніби висять над підлогою: мʼяка пляма ставить їх на місце. Усі плями — один виклик.
export class ContactShadows {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private propCount = 0;
  private stairs: ReadonlySet<string> = new Set();
  private showAgain: () => void = () => undefined;
  private readonly leaving = new AbortController();
  private readonly known: (ContactBody["spot"] & { radius: number })[] = [];

  constructor(uParts: IUniform) {
    this.mesh = new Mesh(createRug(FIGURES), new ShaderMaterial({ uniforms: { uParts, uPrints: { value: packPrints([]) }, uPrinted: { value: 1 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthWrite: false, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }

  /// Після світу, але до фігур: чоботи зафарбовують пляму, а не темніють під нею. Порядок групи для three важить більше за порядок меша.
  placeAfter(world: Object3D) {
    world.traverse((part) => { if (part instanceof Group) part.renderOrder = -1; });
    world.parent?.add(this.mesh);
  }

  showProps(nodes: readonly WorldNode[], space: WorldSpace, findPart: (id: string) => number) {
    this.showAgain = () => this.showProps(nodes, space, findPart);
    this.stairs = new Set(nodes.flatMap(({ kind, id }) => (kind === "stairs" ? [id] : [])));
    const stains = nodes.flatMap((node) => findPropStain(node, space, findPart) ?? []);
    const prints = [...new Set(stains.flatMap(({ print }) => print ?? []))];
    const { uPrints } = this.mesh.material.uniforms;
    uPrints.value.dispose();
    uPrints.value = packPrints(prints);
    this.mesh.geometry.dispose();
    this.mesh.geometry = createRug(stains.length + FIGURES);
    this.propCount = stains.length;
    this.known.length = 0;
    stains.forEach((stain, index) => this.write(index, stain, stain.print ? prints.indexOf(stain.print) : NO_PRINT));
    this.mesh.geometry.instanceCount = stains.length;
  }

  /// Сліди речей приїжджають після першого кадру й проступають плавно. Без них плями лишаються такими, як були.
  async bringPrints() {
    if (hasPropFeet()) return;
    const { signal } = this.leaving;
    try {
      await insist(loadPropFeet, signal);
    } catch (error) {
      if (!signal.aborted) console.error("Сліди речей не завантажилися", error);
    }
    if (signal.aborted || !hasPropFeet()) return;
    this.showAgain();
    const { uPrinted } = this.mesh.material.uniforms, cameAt = performance.now();
    uPrinted.value = 0;
    this.mesh.onBeforeRender = () => { uPrinted.value = Math.min(1, (performance.now() - cameAt) / PRINTS_APPEAR_MS); };
  }

  /// Стійка фігура не коштує нічого: висоти під нею рахуються, лише коли вона зрушила.
  follow(bodies: readonly ContactBody[], space: WorldSpace, findRoofTop: (id: string, x: number, z: number) => number) {
    const findLift: FindLift = ({ supportId, slope }, x, z) => (slope && this.stairs.has(supportId) ? STAIRS_STAND_OUT_METERS : findRoofTop(supportId, x, z));
    const count = Math.min(FIGURES, bodies.length);
    this.mesh.geometry.instanceCount = this.propCount + count;
    for (let index = 0; index < count; index += 1) {
      const { spot: { x, y, z }, radius } = bodies[index];
      const known = this.known[index];
      if (known && known.radius === radius && Math.hypot(known.x - x, known.y - y, known.z - z) < STILL_METERS) continue;
      this.known[index] = { x, y, z, radius };
      this.write(this.propCount + index, findFigureStain(bodies[index], space, findLift));
    }
  }

  dispose() {
    this.leaving.abort();
    this.mesh.removeFromParent();
    this.mesh.material.uniforms.uPrints.value.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  private write(index: number, { x, y, z, yaw, halfX, halfZ, spread, darkness, part, heights, fade = 1 }: Stain, print = NO_PRINT) {
    const values = { spot: [x, y, z, yaw], shape: [halfX, halfZ, spread, darkness], heights, sole: [part, print, fade] };
    for (const name of Object.keys(FLOATS) as (keyof typeof FLOATS)[]) {
      const attribute = this.mesh.geometry.getAttribute(name) as InstancedBufferAttribute;
      attribute.set(values[name], index * FLOATS[name]);
      attribute.needsUpdate = true;
    }
  }
}

export function findFigureStain({ spot: { x, y, z }, radius }: ContactBody, space: WorldSpace, findLift = findNoLift): Stain {
  const floors = space.listSurfaces(x * 1000, z * 1000).filter((surface) => surface.y / 1000 < y + 0.3).map((surface) => surface.y / 1000);
  const floor = Math.max(...floors);
  const rise = Math.max(0, y - floor);
  const isDry = Number.isFinite(floor) && !isUnderWater(space, x, floor, z);
  const stain = { x, y: Number.isFinite(floor) ? floor : y, z, yaw: 0, halfX: radius * 0.35, halfZ: radius * 0.35, spread: radius * (0.9 + rise * 0.5), darkness: isDry ? DARKNESS.figure * Math.max(0, 1 - rise / FADE_METERS) : 0, part: 0 };
  return { ...stain, heights: stain.darkness ? listHeights(stain, space, FIGURE_REACH_METERS, undefined, findLift) : NOWHERE };
}

/// Стоїть лише те, під чиїм краєм є підлога: люстра й сталактит плями не мають, рослини й порода зливаються з землею самі.
export function findPropStain(node: WorldNode, space: WorldSpace, findPart: (id: string) => number): Stain | null {
  const size = node.kind === "asset" ? findAssetSize(node) : node.kind === "prop" && isStanding(node.model) ? findPropSize(node) : null;
  if (!size) return null;
  const lying = node.kind === "prop" && isLyingDown(node) ? findNodeBox(node) : null;
  const [width, height, depth] = lying?.size ?? size;
  const base = lying ? [lying.center[0], lying.center[1] - height / 2, lying.center[2]] : node.at;
  const buried = findBuriedHeight(base, height, space);
  if (height - buried < LEAST_HEIGHT_MM || Math.min(width, depth) < LEAST_WIDTH_MM) return null;
  const [x, y, z] = [base[0], base[1] + buried, base[2]].map((side) => side / 1000);
  if (isUnderWater(space, x, y, z)) return null;
  const [yaw, fade] = [toRadians(node.yaw), 1 - buried / height];
  const shape = node.kind === "prop" && !lying ? findPrintShape(node, yaw) : { halfX: width / 2000 * BOX_SHARE, halfZ: depth / 2000 * BOX_SHARE, spread: PROP_SPREAD_METERS };
  if (!shape) return null;
  const { dx = 0, dz = 0, spread, ...sole }: PrintShape = shape;
  const stain = { ...sole, x: x + dx, y, z: z + dz, yaw, spread: spread * fade, fade, darkness: DARKNESS.prop, part: findPart(node.id) };
  const heights = listHeights(stain, space, PROP_REACH_METERS, node.id);
  return heights.every((rise) => rise === NO_FLOOR) ? null : { ...stain, heights };
}

/// Ледь нахилене стоїть на тих самих ніжках, а перекинуте лежить уже іншим боком.
const isLyingDown = ({ tilt }: PropNode) => Math.max(Math.abs(tilt?.pitch ?? 0), Math.abs(tilt?.roll ?? 0)) > LYING_DEGREES;

type PrintShape = { dx?: number; dz?: number; halfX: number; halfZ: number; spread: number; print?: PropPrint };

/// Слід буває не під серединою речі: колеса воза стоять позаду голобель.
function findPrintShape(node: PropNode, yaw: number): PrintShape | null {
  const print = findPropPrint(node.model as PropModel);
  if (!print) return null;
  const [alongX, scale, alongZ] = findPropScale(node);
  const [x, z, cos, sin] = [print.x * alongX, print.z * alongZ, Math.cos(yaw), Math.sin(yaw)];
  return { dx: x * cos + z * sin, dz: z * cos - x * sin, halfX: print.halfX * alongX, halfZ: print.halfZ * alongZ, spread: PROP_SPREAD_METERS * scale, print };
}

/// Опора — поверхня, найближча до основи: стільниця над стільцем і перекриття над колоною нею не стають.
function findBuriedHeight([x, base, z]: readonly number[], height: number, space: WorldSpace): number {
  const rises = space.listSurfaces(x, z).map((surface) => surface.y - base);
  const nearest = rises.reduce((best, rise) => (Math.abs(rise) < Math.abs(best) ? rise : best), Infinity);
  return nearest > 0 && nearest < height ? nearest : 0;
}

const isStanding = (model: string) => {
  const spec = findPropSpec(model);
  return !!spec && (spec.category !== "nature" || spec.body === "solid") && !ROCK_GROWTH.has(model);
};

const isUnderWater = (space: WorldSpace, x: number, y: number, z: number) => space.findWaterTop([x * 1000, y * 1000, z * 1000]) !== null;

const NOWHERE = Array<number>(SIDE * SIDE).fill(NO_FLOOR);

/// Висоти точок килимка відносно його середини; де підлоги поруч немає — там і плями немає.
function listHeights({ x, y, z, yaw, halfX, halfZ, spread }: Omit<Stain, "heights">, space: WorldSpace, reach: number, owner?: string, findLift = findNoLift): number[] {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return NOWHERE.map((_, index) => {
    const [across, along] = [index % SIDE, Math.floor(index / SIDE)].map((step) => (step / (SIDE - 1)) * 2 - 1);
    const [dx, dz] = [across * (halfX + spread), along * (halfZ + spread)];
    let [nearest, lift] = [NO_FLOOR, 0];
    const [atX, atZ] = [(x + dx * cos + dz * sin) * 1000, (z - dx * sin + dz * cos) * 1000];
    for (const surface of space.listSurfaces(atX, atZ)) {
      const rise = surface.supportId === owner ? 0 : surface.y / 1000 - y;
      if (Math.abs(rise) >= Math.min(reach, Math.abs(nearest))) continue;
      [nearest, lift] = [rise, findLift(surface, atX, atZ)];
    }
    return nearest + lift;
  });
}

function createRug(room: number): InstancedBufferGeometry {
  const rug = new InstancedBufferGeometry();
  const cells = Array.from({ length: (SIDE - 1) ** 2 }, (_, cell) => Math.floor(cell / (SIDE - 1)) * SIDE + (cell % (SIDE - 1)));
  rug.setIndex(cells.flatMap((corner) => [corner, corner + SIDE, corner + 1, corner + 1, corner + SIDE, corner + SIDE + 1]));
  for (const [name, size] of Object.entries(FLOATS)) rug.setAttribute(name, new InstancedBufferAttribute(new Float32Array(room * size), size).setUsage(DynamicDrawUsage));
  rug.instanceCount = 0;
  return rug;
}

/// Килимок підсунуто до ока на CLOSER метрів уздовж променя: на екрані він там само, а шви бруківки й край сходинки його не рвуть.
const VERTEX = /* glsl */ `
uniform highp sampler2D uParts;
attribute vec4 spot; attribute vec4 shape; attribute mat4 heights; attribute vec3 sole;
varying vec2 vAt; varying float vDark; varying vec3 vPrint; flat varying vec4 vShape;
const float CLOSER=.14;
void main(){
  ivec2 cell=ivec2(gl_VertexID%${SIDE},gl_VertexID/${SIDE}); vec2 at=(vec2(cell)/${(SIDE - 1).toFixed(1)}*2.-1.)*(shape.xy+shape.z);
  float rise=heights[cell.y][cell.x], c=cos(spot.w), s=sin(spot.w); vec4 state=texelFetch(uParts,ivec2(int(sole.x)%64,int(sole.x)/64),0);
  vec3 world=vec3(spot.x+at.x*c+at.y*s,spot.y+(rise>${NO_FLOOR.toFixed(1)}?rise:0.),spot.z-at.x*s+at.y*c);
  vec4 seen=viewMatrix*vec4(world,1.); float far=length(seen.xyz); seen.xyz*=max(1.-CLOSER/far,.1);
  vAt=at; vShape=vec4(shape.xyz,sole.z); vPrint=vec3(at/(shape.xy+shape.z/sole.z)*.5+.5,sole.y); vDark=(rise>${NO_FLOOR.toFixed(1)}?1.:0.)*shape.w*max(state.x,0.)*step(spot.y,state.y)*smoothstep(46.,28.,far); gl_Position=projectionMatrix*seen;
}`;

/// Пляма речі йде за її слідом, а фігури — колом. Утоплена річ стирчить менше, тож і пляма її вужча.
const FRAGMENT = /* glsl */ `
uniform sampler2DArray uPrints; uniform float uPrinted;
varying vec2 vAt; varying float vDark; varying vec3 vPrint; flat varying vec4 vShape;
void main(){
  float print=1.-(1.-texture(uPrints,vec3(vPrint.xy,max(vPrint.z,0.))).r)/vShape.w, round=1.-length(max(abs(vAt)-vShape.xy,0.))/vShape.z;
  float gap=clamp(vPrint.z<0.?round:print,0.,1.); gl_FragColor=vec4(0.,0.,0.,vDark*(vPrint.z<0.?1.:uPrinted)*gap*gap*(3.-2.*gap));
}`;
