import { BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector4, type Material, type Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { finishSteps, runSlice, type Steps } from "@/rules/world3d/movement/steps";
import type { WaterNode } from "@/rules/world3d/nodes";
import { rotateFlat, toRadians } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";
import { createDice, hashText, MeshWriter } from "./mesh-writer";
import { isSameWater, type Poured } from "./water-edits";
import { buildJets, FALL_LOOK, FALL_VERTEX, planFall, type FallPlan } from "./water-fall";
import { createSurfaceMaterial, LOOKS, MOST_SWIMMERS, type SurfaceStyle } from "./water-look";
import { WaterMirror } from "./water-mirror";
import { buildSpray, SPRAY_LOOK, SPRAY_VERTEX } from "./water-spray";
import { drawShore, splitShore, stepShore, type Obstacle, type Shore } from "./water-stones";
import { buildWaterSurface } from "./water-surface";
import { buildWakes } from "./water-wakes";
import { createWaterTexture, WATER_PARS } from "./water-waves";
import { COMMON_PARS, type SharedUniforms } from "./world-material";
import { mergeSolids } from "./world-mesh";

type Solid = { solid: Material };

const HAZE_PUFFS = 130;
/// Вода одного рівня: водоспад і річка, що його живить, не завжди збігаються до міліметра.
const SAME_LEVEL = 700;
const CALM_PACE = 0.12;
const FULL_LIFT = 0.6;
/// Разом із найдовшим кроком шматок лишається в межах 8 мс.
const SLICE_MS = 3;

export class Waters {
  readonly root = new Group();
  private readonly materials = new Map<string, Material>();
  private poured: Poured | null = null;
  private steps: Steps<Mesh[]> | null = null;
  private frame = 0;
  private pieces = new Map<string, BufferGeometry>();
  readonly mirror = new WaterMirror();
  private readonly own = { uWater: { value: createWaterTexture() }, uPace: { value: 1 }, uSwimmers: { value: Array.from({ length: MOST_SWIMMERS }, () => new Vector4()) }, ...this.mirror.uniforms };

  constructor(private readonly shared: SharedUniforms, private readonly world: Solid, private readonly isLight = false) {
    this.isCalm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /// «Менше руху»: вода ледь пливе, а краплі не летять.
  get isCalm() { return this.own.uPace.value < 1; }
  set isCalm(isCalm: boolean) { this.own.uPace.value = isCalm ? CALM_PACE : 1; }

  /// Перша вода готова одразу. Після правки біля неї стара лишається на місці, поки нова рахується шматками між кадрами.
  show(nodes: readonly WaterNode[], ground: Ground) {
    const before = this.poured;
    this.poured = { nodes, ground };
    if (before && isSameWater(before, this.poured)) return;
    this.halt();
    this.steps = this.build(nodes, ground);
    if (before) this.frame = requestAnimationFrame(this.work);
    else this.finish();
  }

  finish() {
    this.halt();
    if (this.steps) this.replace(finishSteps(this.steps));
  }

  /// Кола розходяться від перших чотирьох плавців; нульова сила спиняє перебір у шейдері.
  follow(swimmers: readonly { spot: Vector3; waterTop: number; lift: number }[]) {
    this.own.uSwimmers.value.forEach((place, at) => {
      const swimmer = swimmers[at];
      if (swimmer) place.set(swimmer.spot.x, swimmer.waterTop, swimmer.spot.z, Math.min(1, swimmer.lift / FULL_LIFT));
      else place.w = 0;
    });
  }

  clear() {
    this.halt();
    [this.steps, this.poured] = [null, null];
    this.empty();
  }

  private halt() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private empty() {
    this.root.children.slice().forEach((mesh) => { (mesh as Mesh).geometry.dispose(); mesh.removeFromParent(); });
  }

  dispose() {
    this.clear();
    this.materials.forEach((material) => material.dispose());
    this.materials.clear();
    this.own.uWater.value.dispose();
    this.mirror.dispose();
    this.root.removeFromParent();
  }

  private readonly work = () => {
    this.frame = 0;
    if (!this.steps) return;
    const done = runSlice(this.steps, SLICE_MS);
    if (done) this.replace(done.value);
    else this.frame = requestAnimationFrame(this.work);
  };

  private replace(meshes: readonly Mesh[]) {
    this.steps = null;
    this.empty();
    if (meshes.length) this.root.add(...meshes);
  }

  private *build(nodes: readonly WaterNode[], ground: Ground): Steps<Mesh[]> {
    const falls: FallPlan[] = [];
    for (const node of nodes) if (node.style === "fall") { falls.push(planFall(node, ground)); yield; }
    const banks = nodes.filter(({ style }) => style === "river" || style === "still");
    const shores: Shore[] = [];
    for (const node of banks) shores.push(yield* stepShore(node, ground, falls.map((plan) => plan.node)));
    const obstacles = shores.flatMap((shore) => shore.obstacles);
    const meshes: (Mesh | null)[] = [yield* this.buildFoam(falls, banks, shores)];
    for (const node of nodes) {
      if (node.style !== "fall") meshes.push(yield* this.buildSurface(node, node.style, ground, falls, obstacles));
      if (node.style === "marsh") meshes.push(this.buildHaze(node, ground));
      yield;
    }
    const spray = buildSpray(falls, ground.wheels, nodes);
    meshes.push(spray && this.buildSprayMesh(spray));
    meshes.push(yield* this.buildStones([...shores.flatMap(splitShore), ...falls.flatMap(({ stones }) => splitShore({ stones, roots: [], logs: [], tufts: [], obstacles: [] }))]));
    return meshes.filter((mesh) => mesh !== null);
  }

  /// Струмені, плівка, буруни й піна біля каменів усієї карти — одна сітка й один виклик.
  private *buildFoam(falls: readonly FallPlan[], banks: readonly WaterNode[], shores: readonly Shore[]): Steps<Mesh | null> {
    const filled: Mesh[] = [];
    for (const plan of falls) { filled.push(placeAt(new Mesh(buildJets(plan, this.isLight)), plan.node, 0)); yield; }
    for (const [at, node] of banks.entries()) {
      const wakes = node.style === "river" && buildWakes(node, shores[at].obstacles);
      if (wakes) filled.push(new Mesh(wakes));
      yield;
    }
    if (!filled.length) return null;
    filled.forEach((part) => part.updateMatrix());
    const mesh = new Mesh(mergeGeometries(filled.map((part) => part.geometry.applyMatrix4(part.matrix))), this.findShader("fall", FALL_LOOK, FALL_VERTEX));
    mesh.renderOrder = 21;
    return mesh;
  }

  /// Каміння, коріння й колоди — одна сітка на карту в матеріалі світу: один виклик і жодного нового шейдера.
  private *buildStones(things: readonly Shore[]): Steps<Mesh | null> {
    const pieces = new Map<string, BufferGeometry>();
    for (const thing of things) {
      const key = JSON.stringify(thing);
      pieces.set(key, this.pieces.get(key) ?? this.drawThing(thing));
      yield;
    }
    this.pieces = pieces;
    const geometry = mergeSolids([...pieces.values()]);
    if (!geometry) return null;
    const mesh = new Mesh(geometry, this.world.solid);
    mesh.receiveShadow = true;
    return mesh;
  }

  private drawThing(thing: Shore): BufferGeometry {
    const writer = new MeshWriter(this.isLight);
    drawShore(writer, thing);
    return writer.build();
  }

  private *buildSurface(node: WaterNode, style: SurfaceStyle, ground: Ground, falls: readonly FallPlan[], obstacles: readonly Obstacle[]): Steps<Mesh> {
    const isNear = (height: number) => Math.abs(height - node.at[1]) < SAME_LEVEL;
    const geometry = yield* buildWaterSurface({ node, ground, speed: LOOKS[style].speed, falls: falls.filter((plan) => isNear(plan.node.at[1])), brinks: falls.filter(({ node: { at, size } }) => isNear(at[1] + size[1])), obstacles, isLight: this.isLight });
    const mesh = placeAt(new Mesh(geometry, this.findMaterial(style)), node, 20);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildSprayMesh(geometry: BufferGeometry): Mesh {
    const mesh = new Mesh(geometry, this.findShader("spray", SPRAY_LOOK, SPRAY_VERTEX));
    mesh.frustumCulled = false;
    mesh.renderOrder = 31;
    return mesh;
  }

  /// Туман лежить пасмами над самою водою й ледь повзе; згори він зникає, бо пасма стоять ребром.
  private buildHaze(node: WaterNode, ground: Ground): Mesh {
    const dice = createDice(hashText(node.id));
    const level = node.at[1] / 1000;
    const spots: number[] = [];
    for (let attempt = 0; attempt < HAZE_PUFFS * 4 && spots.length < HAZE_PUFFS * 4; attempt += 1) {
      const [localX, localZ] = [(dice.roll() - 0.5) * node.size[0], (dice.roll() - 0.5) * node.size[2]];
      const flat = rotateFlat(localX, localZ, node.yaw);
      if ((ground.findHeight((node.at[0] + flat.x) / 1000, (node.at[2] + flat.z) / 1000) ?? level) <= level) spots.push(localX / 1000, localZ / 1000, dice.between(4, 9), dice.roll());
    }
    const geometry = new InstancedBufferGeometry();
    geometry.index = new PlaneGeometry(1, 1).index;
    geometry.setAttribute("position", new PlaneGeometry(1, 1).getAttribute("position"));
    geometry.setAttribute("seed", new InstancedBufferAttribute(new Float32Array(spots), 4));
    geometry.instanceCount = spots.length / 4;
    const mesh = new Mesh(geometry, this.findShader("haze", /* glsl */ `
      varying vec2 vAt; varying vec3 vWorld; varying float vFade;
      void main(){ float body=smoothstep(1.,.2,abs(vAt.x))*smoothstep(-1.,-.55,vAt.y)*smoothstep(1.,-.5,vAt.y); float wisp=waterNoise(vec2(vWorld.x+vWorld.z,vWorld.y*2.6)*.55+vec2(uTime*uPace*.05,vFade*9.)); vec4 bounced=readLight(vWorld); vec3 pale=mix(uFogNear,vec3(dot(uFogNear,vec3(.33))),.6); vec3 color=pale*1.2*mix(.2,1.,bounced.a)+uFogSun*.12+bounced.rgb*.3; gl_FragColor=vec4(color,body*smoothstep(.05,.95,wisp)*vFade*.36); }`,
      `attribute vec4 seed; varying vec2 vAt; varying vec3 vWorld; varying float vFade; uniform float uTime,uPace;
      void main(){ vAt=position.xy*2.; vec4 root=modelMatrix*vec4(seed.x+sin(uTime*uPace*.04+seed.w*6.3)*1.6,0.,seed.y+cos(uTime*uPace*.03+seed.w*9.)*1.2,1.); vec3 way=cameraPosition-root.xyz; float away=length(way); vec2 side=normalize(vec2(way.z,-way.x)+1e-4); root.xz+=side*position.x*seed.z; root.y+=(position.y+.5)*(.7+seed.w*.9); vWorld=root.xyz; vFade=smoothstep(1.5,6.,away)*(.6+seed.w*.4)*(1.-smoothstep(.3,.95,abs(way.y)/away)*.85); gl_Position=projectionMatrix*viewMatrix*root; }`));
    mesh.frustumCulled = false;
    return placeAt(mesh, node, 31);
  }

  private findMaterial(style: SurfaceStyle): Material {
    return this.keep(style, () => createSurfaceMaterial(style, this.shared, this.own));
  }

  private findShader(key: string, fragment: string, vertex: string): Material {
    return this.keep(key, () => new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...this.shared, ...this.own }, vertexShader: vertex, fragmentShader: `${COMMON_PARS}${WATER_PARS}${fragment}` }));
  }

  private keep(key: string, create: () => Material): Material {
    const material = this.materials.get(key) ?? create();
    this.materials.set(key, material);
    return material;
  }
}

function placeAt(mesh: Mesh, node: WaterNode, order: number): Mesh {
  mesh.position.set(node.at[0] / 1000, node.at[1] / 1000, node.at[2] / 1000);
  mesh.rotation.y = toRadians(node.yaw);
  mesh.renderOrder = order;
  return mesh;
}
