import { CubeCamera, DataTexture, DirectionalLight, HalfFloatType, Light, LinearFilter, LinearMipmapLinearFilter, PointLight, Vector3, WebGLCoordinateSystem, WebGLCubeRenderTarget, type Camera, type CubeTexture, type Object3D, type PixelFormat, type Scene, type Texture, type WebGLRenderer } from "three";
import type { WaterNode } from "@/rules/world3d/nodes";
import type { WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { NO_CUT } from "./part-states";

const SIDE = 128;
const EYE_ABOVE_MM = 1300;
const FARTHEST_MM = 24_000;
/// Дивимося трохи обабіч осі: одна заглибина в стіні не відсуне всю стіну відбиття.
const SPREAD = [-0.45, 0, 0.45];
/// Дна у відбитті не буває, тож грань униз не малюємо.
const FACES = [0, 1, 2, 4, 5];
/// Лампи поруч розгоряються за третину секунди; знімаємо вже рівне світло.
const LAMPS_SETTLE_SECONDS = 0.5;
const RISE_SECONDS = 0.4;
const NEAR_METERS = 12;

type Pool = { at: Vector3; min: Vector3; max: Vector3; reach: number };
export type MirrorScene = { renderer: WebGLRenderer; scene: Scene; shown: readonly Object3D[]; parts: { value: Texture | null }; focus: Vector3; seconds: number };

/// Печерне плесо відбиває свою залу: куб знято раз, по грані за кадр, і повторюється лише після змін світла чи проходів.
/// shortcut: куб один, для найближчого плеса; двом плесам в одному кадрі знадобиться по кубу.
export class WaterMirror {
  readonly uniforms = { uMirror: { value: null as CubeTexture | null }, uMirrorAt: { value: new Vector3() }, uMirrorMin: { value: new Vector3() }, uMirrorMax: { value: new Vector3() }, uMirrorShare: { value: 0 } };
  private target: WebGLCubeRenderTarget | null = null;
  private eye: CubeCamera | null = null;
  private pools: Pool[] = [];
  private pool: Pool | null = null;
  private face = 0;
  private waited = 0;
  private isTakenNear = false;

  show(nodes: readonly WaterNode[], space: WorldSpace, readSky: (x: number, y: number, z: number) => number) {
    this.pools = nodes.filter(({ style, at }) => style === "still" && readSky(at[0] / 1000, at[1] / 1000 + 1, at[2] / 1000) < 0.5).map((node) => measureHall(node, space));
    this.pool = null;
    if (!this.pools.length) this.uniforms.uMirrorShare.value = 0;
  }

  update(view: MirrorScene) {
    const nearest = this.pools.reduce<Pool | null>((best, pool) => (!best || pool.at.distanceTo(view.focus) < best.at.distanceTo(view.focus) ? pool : best), null);
    if (!nearest || !view.seconds) return;
    const isNear = nearest.at.distanceTo(view.focus) < nearest.reach + NEAR_METERS;
    if (nearest !== this.pool || (isNear && !this.isTakenNear)) this.aim(nearest, isNear);
    this.waited += view.seconds;
    if (this.waited < LAMPS_SETTLE_SECONDS) return;
    if (this.face < FACES.length) {
      if (!hasUndrawnShadow(view)) this.takeFace(view);
    } else this.uniforms.uMirrorShare.value = Math.min(1, this.uniforms.uMirrorShare.value + view.seconds / RISE_SECONDS);
  }

  dispose() {
    this.target?.dispose();
    this.target = this.eye = null;
    this.pools = [];
    this.uniforms.uMirror.value = null;
  }

  private aim(pool: Pool, isNear: boolean) {
    const { uMirrorAt, uMirrorMin, uMirrorMax, uMirrorShare } = this.uniforms;
    if (!uMirrorAt.value.equals(pool.at)) uMirrorShare.value = 0;
    uMirrorAt.value.copy(pool.at);
    uMirrorMin.value.copy(pool.min);
    uMirrorMax.value.copy(pool.max);
    Object.assign(this, { pool, isTakenNear: isNear, face: 0, waited: 0 });
  }

  private takeFace({ renderer, scene, shown, parts }: MirrorScene) {
    const { target, eye } = this.prepareEye();
    const face = FACES[this.face];
    this.face += 1;
    const hidden = scene.children.filter((object) => object.visible && !(object instanceof Light) && !shown.includes(object));
    const [before, seenParts, { autoUpdate }] = [renderer.getRenderTarget(), parts.value, renderer.shadowMap];
    const whole = seenParts && restoreParts(seenParts);
    hidden.forEach((object) => { object.visible = false; });
    parts.value = whole;
    renderer.shadowMap.autoUpdate = false;
    target.texture.generateMipmaps = this.face === FACES.length;
    renderer.setRenderTarget(target, face);
    renderer.render(scene, eye.children[face] as Camera);
    renderer.setRenderTarget(before);
    renderer.shadowMap.autoUpdate = autoUpdate;
    parts.value = seenParts;
    hidden.forEach((object) => { object.visible = true; });
    whole?.dispose();
  }

  private prepareEye() {
    this.target ??= new WebGLCubeRenderTarget(SIDE, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    if (!this.eye) {
      this.eye = new CubeCamera(0.1, 80, this.target);
      this.eye.coordinateSystem = WebGLCoordinateSystem;
      this.eye.updateCoordinateSystem();
    }
    this.eye.position.copy(this.uniforms.uMirrorAt.value);
    this.eye.updateMatrixWorld();
    this.uniforms.uMirror.value = this.target.texture;
    return { target: this.target, eye: this.eye };
  }
}

/// Лампи додають карту тіней перед самим кадром. Доки кадр її не намалював, вона ламає кожен виклик малювання, і грань вийшла б порожня.
function hasUndrawnShadow({ renderer, scene }: MirrorScene): boolean {
  let isFound = false;
  scene.traverseVisible((object) => {
    const depth = (object instanceof PointLight || object instanceof DirectionalLight) && object.castShadow && object.shadow.map?.depthTexture;
    if (depth && !renderer.properties.has(depth)) isFound = true;
  });
  return isFound;
}

/// Коли дивляться згори, стеля схована; у воді вона має лишитися.
function restoreParts(parts: Texture): DataTexture {
  const { data, width, height } = parts.image as { data: Float32Array; width: number; height: number };
  const whole = new DataTexture(Float32Array.from(data, (value, index) => [1, NO_CUT, 0, value][index % 4]), width, height, (parts as DataTexture).format as PixelFormat, parts.type);
  whole.needsUpdate = true;
  return whole;
}

function measureHall({ at, size }: WaterNode, space: WorldSpace): Pool {
  const from: Vec3Mm = [at[0], at[1] + EYE_ABOVE_MM, at[2]];
  const findFar = (wayX: number, wayY: number, wayZ: number) => (space.findRayHit(from, [from[0] + wayX * FARTHEST_MM, from[1] + wayY * FARTHEST_MM, from[2] + wayZ * FARTHEST_MM])?.share ?? 1) * FARTHEST_MM;
  const findWall = (wayX: number, wayZ: number) => SPREAD.reduce((sum, side) => sum + findFar(wayX - wayZ * side, 0, wayZ + wayX * side), 0) / SPREAD.length;
  const toPoint = (x: number, y: number, z: number) => new Vector3(x / 1000, y / 1000, z / 1000);
  return {
    at: toPoint(...from),
    min: toPoint(from[0] - findWall(-1, 0), at[1], from[2] - findWall(0, -1)),
    max: toPoint(from[0] + findWall(1, 0), from[1] + Math.min(findFar(0, 1, 0), 12_000), from[2] + findWall(0, 1)),
    reach: Math.max(size[0], size[2]) / 2000,
  };
}
