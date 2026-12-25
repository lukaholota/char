import { AdditiveBlending, BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, OctahedronGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import type { WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { findDirection, type SpellVolume } from "@/rules/world3d/volumes";
import { listWallSegments } from "@/rules/world3d/wall-volume";
import { findWallHeight, ReachMap, toMeters, writeField, type FieldUniforms } from "./spell-field";
import type { SharedUniforms } from "./world-material";

const UP = new Vector3(0, 1, 0);
const MEASURE_GAP_SECONDS = 0.09;
const GOOD_COLOR = "#ff9a4a";
const TROUBLE_COLOR = "#ff3b3b";
const THREAD_RADIUS = 0.022;
const PLUMB_FROM = 0.15;

/// from — груди того, хто чаклує; groundY — опора під центром; isTroubled — задалеко або між ними перешкода.
export type AimGuide = { from: Vec3Mm | null; groundY: number | null; isTroubled: boolean };

/// Прозора межа зони: оболонка в повітрі та яскравий зріз на кожній опорі, куди закляття справді дістає.
export class AimVolume {
  readonly root = new Group();
  readonly guides = new Group();
  private readonly reach = new ReachMap();
  private readonly field: FieldUniforms;
  private readonly material: ShaderMaterial;
  private readonly threadMaterial: ShaderMaterial;
  private readonly center: Mesh;
  private readonly thread: Mesh;
  private readonly plumb: Mesh;
  private shell: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private shellKey = "";
  private waiting: { volume: SpellVolume; space: WorldSpace } | null = null;
  private pause = 0;

  constructor(shared: SharedUniforms) {
    this.field = shared;
    this.field.uFieldReach.value = this.reach.texture;
    this.material = createShellMaterial(shared);
    this.threadMaterial = createThreadMaterial(shared);
    const stick = new CylinderGeometry(THREAD_RADIUS, THREAD_RADIUS, 1, 6, 1, true).translate(0, 0.5, 0);
    this.center = new Mesh(new OctahedronGeometry(0.13), this.threadMaterial);
    this.thread = new Mesh(stick, this.threadMaterial);
    this.plumb = new Mesh(stick, this.threadMaterial);
    this.guides.add(this.center, this.thread, this.plumb);
    this.guides.children.forEach((guide) => { guide.renderOrder = 37; });
    this.hide();
  }

  show(volume: SpellVolume, space: WorldSpace, guide: AimGuide) {
    const key = [volume.shape, volume.sizeFeet, volume.heightFeet, volume.widthFeet, volume.bend, volume.points?.map((point) => point.map((value, axis) => value - volume.origin[axis]))].join(":");
    if (key !== this.shellKey) this.buildShell(volume, key);
    writeField(this.field, volume);
    const { uFieldAt: at, uFieldWay: way } = this.field;
    this.root.position.set(at.value.x, at.value.y, at.value.z);
    const direction = new Vector3(way.value.x, way.value.y, way.value.z);
    if (volume.shape === "cube") this.root.quaternion.setFromRotationMatrix(turnCube(volume.yaw, direction));
    else if (volume.shape === "cone" || volume.shape === "line") this.root.quaternion.copy(new Quaternion().setFromUnitVectors(UP, direction));
    else this.root.quaternion.identity();
    this.root.visible = true;
    this.showGuides(toMeters(volume.origin), guide);
    this.waiting = { volume, space };
  }

  hide() {
    this.root.visible = this.guides.visible = false;
    this.waiting = null;
    this.field.uFieldWay.value.w = 0;
  }

  /// Досяжність міряється не частіше, ніж око помічає: рух курсора лишається плавним.
  update(seconds: number) {
    this.pause -= seconds;
    if (!this.waiting || this.pause > 0) return;
    this.reach.measure(this.waiting.space, this.waiting.volume);
    this.waiting = null;
    this.pause = MEASURE_GAP_SECONDS;
  }

  dispose() {
    this.hide();
    this.shell?.geometry.dispose();
    this.material.dispose();
    this.threadMaterial.dispose();
    this.center.geometry.dispose();
    this.thread.geometry.dispose();
    this.guides.removeFromParent();
    this.reach.dispose();
    this.field.uFieldReach.value = null;
    this.root.removeFromParent();
  }

  /// Нитка від грудей до центра й висок до опори: без них куля в повітрі не читається ні вдалину, ні вгору.
  private showGuides(at: Vector3, { from, groundY, isTroubled }: AimGuide) {
    this.field.uFieldColor.value.set(isTroubled ? TROUBLE_COLOR : GOOD_COLOR);
    this.guides.visible = true;
    this.center.position.copy(at);
    this.thread.visible = from !== null;
    if (from) stretch(this.thread, toMeters(from), at);
    this.plumb.visible = groundY !== null && at.y - groundY > PLUMB_FROM;
    if (groundY !== null) stretch(this.plumb, at.clone().setY(groundY), at);
  }

  private buildShell(volume: SpellVolume, key: string) {
    this.shell?.geometry.dispose();
    this.shell?.removeFromParent();
    this.shell = new Mesh(buildGeometry(volume), this.material);
    this.shell.renderOrder = 6;
    this.root.add(this.shell);
    this.shellKey = key;
  }
}

function turnCube(yaw: number | undefined, forward: Vector3) {
  const right = new Vector3(...findDirection((yaw ?? 0) + 90));
  return new Matrix4().makeBasis(right, forward, right.clone().cross(forward));
}

function stretch(stick: Mesh, from: Vector3, to: Vector3) {
  const way = to.clone().sub(from);
  const length = Math.max(0.001, way.length());
  stick.position.copy(from);
  stick.scale.set(1, length, 1);
  stick.quaternion.setFromUnitVectors(UP, way.divideScalar(length));
}

/// Полотно стіни здіймається з її основи; товщину показує зріз на підлозі.
function buildWall(volume: SpellVolume): BufferGeometry {
  if (volume.bend === "dome") return new SphereGeometry(findWallHeight(volume), 64, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  const start = toMeters(volume.origin);
  const rise = new Vector3(0, findWallHeight(volume), 0);
  const corners = listWallSegments(volume).flatMap(([from, to]) => {
    const [a, b] = [toMeters(from).sub(start), toMeters(to).sub(start)];
    const [c, d] = [a.clone().add(rise), b.clone().add(rise)];
    return [a, b, d, a, d, c];
  });
  const wall = new BufferGeometry().setFromPoints(corners);
  wall.computeVertexNormals();
  return wall;
}

function buildGeometry(volume: SpellVolume): BufferGeometry {
  const { shape, sizeFeet, heightFeet, widthFeet } = volume;
  if (shape === "wall") return buildWall(volume);
  const size = sizeFeet * 0.3048;
  const lift = (geometry: BufferGeometry, height: number) => geometry.translate(0, height / 2, 0);
  if (shape === "sphere") return new SphereGeometry(size, 64, 40);
  if (shape === "cylinder") return lift(new CylinderGeometry(size, size, (heightFeet ?? sizeFeet) * 0.3048, 64, 1, true), (heightFeet ?? sizeFeet) * 0.3048);
  if (shape === "cone") return lift(new ConeGeometry(size / 2, size, 56, 1, true).rotateX(Math.PI), size);
  if (shape === "line") return lift(new CylinderGeometry((widthFeet ?? 5) * 0.1524, (widthFeet ?? 5) * 0.1524, size, 24, 1, true), size);
  return lift(new BoxGeometry(size, size, size), size);
}

function createShellMaterial(shared: SharedUniforms) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    uniforms: { uFieldColor: shared.uFieldColor },
    vertexShader: "varying vec3 vWay; varying vec3 vFacing; void main(){ vec4 at=modelViewMatrix*vec4(position,1.); vWay=-at.xyz; vFacing=normalMatrix*normal; gl_Position=projectionMatrix*at; }",
    fragmentShader: "varying vec3 vWay; varying vec3 vFacing; uniform vec3 uFieldColor; void main(){ float rim=pow(max(1.-abs(dot(normalize(vWay),normalize(vFacing))),0.),3.); gl_FragColor=vec4(uFieldColor,(gl_FrontFacing?1.:.45)*(.025+rim*.42)); }",
  });
}

/// Крізь стіни видно блідо, тож центр у сусідній кімнаті не губиться.
function createThreadMaterial(shared: SharedUniforms) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uFieldColor: shared.uFieldColor },
    vertexShader: "varying float vAlong; void main(){ vAlong=position.y*length(modelMatrix[1].xyz); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "varying float vAlong; uniform vec3 uFieldColor; void main(){ float dash=smoothstep(.0,.06,abs(fract(vAlong*2.)-.5)-.12); gl_FragColor=vec4(mix(uFieldColor,vec3(1.),.35)*1.3,mix(.16,.85,dash)); }",
  });
}
