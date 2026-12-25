import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, GreaterDepth, Group, InstancedMesh, LessEqualDepth, Matrix4, Mesh, RingGeometry, ShaderMaterial, MeshBasicMaterial, Vector3 } from "three";
import type { PathPlan } from "@/rules/world3d/path-plan";
import { WAYPOINTS_LIMIT } from "@/rules/world3d/protocol";
import type { WorldPath } from "@/rules/world3d/path";
import type { WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const STEP = 0.2;
const HALF_WIDTH = 0.075;
const LIFT = 0.06;
/// Над плівкою туману (36): власний шлях крізь невідоме не темнішає.
const ORDER = 37;
const FEET_5 = 1.524;
const COLORS = { free: "#ffe2a0", difficult: "#e79a4c", beyond: "#d6604f" };

/// Майбутній шлях по поверхнях. За стінами його видно блідо, тож поворот на сходи не губиться.
export class PathRibbon {
  readonly root = new Group();
  private readonly geometry = new BufferGeometry();
  private readonly passes: ShaderMaterial[] = [];
  private readonly goal = buildMarker(0.3, 0.38, COLORS.free);
  private readonly stop = buildMarker(0.24, 0.42, COLORS.beyond);

  /// Закріплені точки — суцільні кружки, щоб не сплутати з метою.
  private readonly pins = new InstancedMesh(new RingGeometry(0, 0.17, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: COLORS.free, transparent: true, depthWrite: false }), WAYPOINTS_LIMIT);

  /// Стрімка нитка від повітряної цілі до опори: без неї не видно, над чим зависне літун.
  private readonly plumb = new Mesh(new CylinderGeometry(0.025, 0.025, 1, 6).translate(0, -0.5, 0), new MeshBasicMaterial({ color: COLORS.free, transparent: true, opacity: 0.6, depthWrite: false }));

  constructor() {
    this.plumb.renderOrder = ORDER;
    this.pins.frustumCulled = false;
    this.pins.renderOrder = ORDER;
    for (const [depthFunc, opacity] of [[LessEqualDepth, 0.95], [GreaterDepth, 0.2]] as const) {
      const material = createRibbonMaterial(depthFunc, opacity);
      const mesh = new Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = ORDER;
      this.passes.push(material);
      this.root.add(mesh);
    }
    this.root.add(this.goal, this.stop, this.pins, this.plumb);
    this.root.visible = false;
  }

  show(space: WorldSpace, path: WorldPath, plan: PathPlan, pins: readonly Vec3Mm[] = [], heightMm = 0) {
    const samples = samplePath(space, path.points, plan);
    this.fill(samples);
    placeMarker(this.goal, path.points.at(-1)!);
    placeMarker(this.plumb, path.points.at(-1)!);
    this.plumb.visible = heightMm > 0;
    this.plumb.scale.y = Math.max(heightMm, 1) / 1000;
    this.stop.visible = plan.stop !== null;
    if (plan.stop) placeMarker(this.stop, plan.stop.at);
    this.pins.count = pins.length;
    pins.forEach(([x, y, z], index) => this.pins.setMatrixAt(index, new Matrix4().makeTranslation(x / 1000, y / 1000 + LIFT, z / 1000)));
    this.pins.instanceMatrix.needsUpdate = true;
    this.root.visible = true;
  }

  hide() {
    this.root.visible = false;
  }

  dispose() {
    this.geometry.dispose();
    this.passes.forEach((pass) => pass.dispose());
    this.pins.dispose();
    for (const marker of [this.goal, this.stop, this.pins, this.plumb]) {
      marker.geometry.dispose();
      marker.material.dispose();
    }
    this.root.removeFromParent();
  }

  private fill(samples: Sample[]) {
    const [positions, facts, indices] = [new Float32Array(samples.length * 6), new Float32Array(samples.length * 6), new Uint32Array(Math.max(0, samples.length - 1) * 6)];
    const side = new Vector3();
    samples.forEach(({ spot, reach, state }, index) => {
      const [before, after] = [samples[Math.max(0, index - 1)].spot, samples[Math.min(samples.length - 1, index + 1)].spot];
      side.set(after.z - before.z, 0, before.x - after.x).normalize().multiplyScalar(HALF_WIDTH);
      for (const edge of [0, 1]) {
        const at = (index * 2 + edge) * 3;
        const way = edge ? 1 : -1;
        positions.set([spot.x + side.x * way, spot.y, spot.z + side.z * way], at);
        facts.set([reach, way, state], at);
      }
      if (index) indices.set([0, 1, 2, 2, 1, 3].map((corner) => (index - 1) * 2 + corner), (index - 1) * 6);
    });
    this.geometry.setAttribute("position", new BufferAttribute(positions, 3));
    this.geometry.setAttribute("fact", new BufferAttribute(facts, 3));
    this.geometry.setIndex(new BufferAttribute(indices, 1));
  }
}

type Sample = { spot: Vector3; reach: number; state: number };

function samplePath(space: WorldSpace, points: readonly Vec3Mm[], plan: PathPlan): Sample[] {
  const samples: Sample[] = [];
  let reach = 0;
  points.slice(1).forEach((to, index) => {
    const from = points[index];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / 1000;
    const count = Math.max(1, Math.ceil(length / STEP));
    for (let at = index ? 1 : 0; at <= count; at += 1) {
      const share = at / count;
      const spot: Vec3Mm = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
      const surface = plan.isOffGround ? null : space.findSurfaceNear(spot);
      samples.push({ spot: new Vector3(spot[0] / 1000, (surface?.y ?? spot[1]) / 1000 + LIFT, spot[2] / 1000), reach: reach + length * share, state: surface?.isDifficult ? 1 : 0 });
    }
    reach += length;
  });
  if (plan.stop) markBeyond(samples, plan.stop.at);
  return samples;
}

function markBeyond(samples: Sample[], [x, y, z]: Vec3Mm) {
  const stop = new Vector3(x / 1000, y / 1000, z / 1000);
  const nearest = samples.reduce((best, sample, index) => (sample.spot.distanceTo(stop) < samples[best].spot.distanceTo(stop) ? index : best), 0);
  samples.slice(nearest).forEach((sample) => { sample.state = 2; });
}

function buildMarker(inner: number, outer: number, color: string) {
  const marker = new Mesh(new RingGeometry(inner, outer, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
  marker.renderOrder = ORDER;
  return marker;
}

const placeMarker = (marker: Mesh, [x, y, z]: Vec3Mm) => marker.position.set(x / 1000, y / 1000 + LIFT, z / 1000);

function createRibbonMaterial(depthFunc: typeof LessEqualDepth | typeof GreaterDepth, opacity: number) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, depthFunc, side: DoubleSide,
    uniforms: { uOpacity: { value: opacity }, uFree: { value: new Color(COLORS.free) }, uDifficult: { value: new Color(COLORS.difficult) }, uBeyond: { value: new Color(COLORS.beyond) } },
    vertexShader: "attribute vec3 fact; varying vec3 vFact; void main(){ vFact=fact; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: /* glsl */ `varying vec3 vFact; uniform float uOpacity; uniform vec3 uFree; uniform vec3 uDifficult; uniform vec3 uBeyond;
void main(){
  float share=fract(vFact.x/${FEET_5}); float gap=smoothstep(0.,.04,share)*smoothstep(0.,.04,.9-share);
  float hatch=vFact.z>.5&&vFact.z<1.5?step(.45,fract((vFact.x+vFact.y*.12)/.3)):1.;
  float edge=1.-smoothstep(.72,1.,abs(vFact.y));
  vec3 color=vFact.z>1.5?uBeyond:vFact.z>.5?uDifficult:uFree;
  gl_FragColor=vec4(color,uOpacity*gap*edge*mix(.35,1.,hatch));
}`,
  });
}
