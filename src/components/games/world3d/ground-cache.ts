import { BufferAttribute, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, Scene, Vector4, WebGLArrayRenderTarget, type Material, type MeshStandardMaterial, type Object3D, type Texture, type Vector3, type WebGLRenderer } from "three";
import { runSlice, type Steps } from "@/rules/world3d/movement/steps";
import type { CutNode, WorldNode } from "@/rules/world3d/nodes";
import type { DepthFirst } from "./depth-first";
import { countSheen, GROUND_FROM, GROUND_TO } from "./draw-underlay";
import { isSameList, type LandMesh } from "./land-mesh";
import { awaitPrograms } from "./warm-programs";
import { createWorldMaterial, type SharedUniforms } from "./world-material";

const LEVELS = 3;
const MAPS = 3;
/// Один запасний квадрат: новий печемо в нього, а показуємо, коли він готовий увесь. Разом із мипами й глибиною це 38 МіБ.
const SLOTS = LEVELS + 1;
const SIDE = 768;
const STRIPS = 6;
/// Згори видно й сусідній квадрат цілком, тож там він має бути майже такий самий чіткий.
const EYE_GROWTH = 2.5;
const BOARD_GROWTH = 1.6;
/// Квадрат стає лише на кратні місця: перепечений, він дає ті самі точки, що й до того.
const SNAPS = 48;
const DRIFT = 1 / 8;
const EYE_SIZE = 36;
const BOARD_SIZE = 24;
const BOARD_STEP = 1.5;
const BOARD_STEPS = 4;
const STEP_SLACK = 0.7;
/// Ближче малює нинішній шлях: там видно дрібну фактуру. З картинкою майстра мапу ґрунту вже нема куди підʼєднати, а без неї барва збігається лише далі.
const NEAR = 9;
const NEAR_PICTURE = 19;
const EVEN = 0.9;
/// Мип далекого квадрата тягне чорне з ями на стільки метрів.
const PIT_MARGIN = 1.2;
const CALM_SECONDS = 0.25;
const MEASURE_MS = 1;
const TALLEST = 450;
const NOTHING = new Scene();

const PARS = /* glsl */ `uniform sampler2DArray uKept; uniform vec4 uKeptAt[${LEVELS}]; uniform float uKeptMap; uniform bool uIsBarren;`;
const FIND = /* glsl */ `vec4 kept=uKeptAt[0]; vec2 keptIn=(p-kept.xy)/kept.z;
  for(int i=1;i<${LEVELS};i++){ if(max(abs(keptIn.x-.5),abs(keptIn.y-.5))<.48) break; kept=uKeptAt[i]; keptIn=(p-kept.xy)/kept.z; }
  vec2 keptX=stepX.xz/kept.z, keptY=stepY.xz/kept.z;`;
const READ = /* glsl */ `vec4 paint=textureGrad(uKept,vec3(keptIn,kept.w),keptX,keptY), detail=textureGrad(uKept,vec3(keptIn,kept.w+1.),keptX,keptY), keptRest=textureGrad(uKept,vec3(keptIn,kept.w+2.),keptX,keptY);
  paint.rgb/=.7; float lush=keptRest.r, damp=keptRest.g, pool=keptRest.b, shored=(keptRest.a*255.-128.)/127., sunk=max(shored,0.), film=max(-shored,0.);
  float cliff=0., metal=0., soaked=0., hollow=.5; bool isBarren=IS_BARREN, isLeaf=false; vec2 at=p/3.; float under=isBarren?1.-smoothstep(.08,.3,open):0.;`;
/// Два тони землі залежать від відстані, а малюнок спечено для однієї: решту домножуємо тут.
const RETONE = /* glsl */ `if(lush>.02){
    float share=findRollingShare(vWorld), away=distance(vWorld,cameraPosition);
    if(share>.31){ vec3 rolling=findRolling(p); paint.rgb*=mix(vec3(1.),rolling,lush*share)/mix(vec3(1.),rolling,lush*.3); }
#ifndef HAS_PICTURE
    if(away<18.){ vec2 texel=(findHome(p)-uGroundFrame.xy)*uGroundScale-.5, corner=floor(texel), part2=texel-corner; vec3 local=mix(mix(readMirrored(corner,3.).rgb,readMirrored(corner+vec2(1.,0.),3.).rgb,part2.x),mix(readMirrored(corner+vec2(0.,1.),3.).rgb,readMirrored(corner+1.,3.).rgb,part2.x),part2.y)*255./128.;
      vec3 grey=vec3(dot(local,vec3(.3,.5,.2))); paint.rgb*=mix(grey,local,.25+.75*lush*smoothstep(4.,18.,away))/max(mix(grey,local,.25+.75*lush),.01); }
#endif
  }`;

function splitLand(fragment: string) {
  const [from, to] = [fragment.indexOf(GROUND_FROM), fragment.indexOf(GROUND_TO)];
  return from < 0 || to < from ? null : { head: fragment.slice(0, from).replace("#include <common>", `#include <common>\n${PARS}`), land: fragment.slice(from, to), tail: fragment.slice(to) };
}

/// Та сама земля згори: замість світла віддає суміш своїх шарів. Сяйво берега є лише над водою, а мул лише під нею, тож вони ділять один канал. Без знайомих країв лишаємо шейдер як був.
export function writeBaker(fragment: string): string {
  const split = splitLand(fragment);
  if (!split) return fragment;
  const land = split.land.replaceAll("findRollingShare(vWorld)", ".3").replaceAll("smoothstep(4.,18.,distance(vWorld,cameraPosition))", "1.").replaceAll("smoothstep(9.,7.,distance(vWorld,cameraPosition))", "0.");
  /// Біом тут змінна, а не стала: одна програма на всі світи, тож збираємо її, ще не знаючи світу.
  return `${split.head}${land} gl_FragColor=uKeptMap<.5?vec4(paint.rgb*.7,paint.a):uKeptMap<1.5?detail:vec4(lush,damp,pool,(128.+127.*(sunk-film))/255.); }`.replaceAll("IS_BARREN", "uIsBarren");
}

/// Дешева земля: готові шари замість десятків читань. Світло, дощ, сніг, туман і зріз скелі далі ті самі.
export function writeKept(fragment: string): string {
  const split = splitLand(fragment);
  return split ? countSheen(`${split.head}${GROUND_FROM}, stepY=dFdy(vWorld); vec2 p=vWorld.xz; ${FIND} ${READ} ${RETONE}\n${split.tail}`) : fragment;
}

export const canKeepGround = ({ profile, isDepthFirst }: { profile: string; isDepthFirst: boolean }) => profile === "high" && isDepthFirst;

export type Square = { minX: number; minZ: number; size: number };
type Kept = Square & { slot: number };
type Job = Kept & { level: number; strip: number; camera: OrthographicCamera };
type Piece = { land: Mesh; geometry: BufferGeometry; order: ArrayLike<number>; boxes: Float32Array };
export type View = { seconds: number; eye: Vector3; target: Vector3; distance: number; isInEyes: boolean; isQuiet: boolean; nodes: readonly WorldNode[] };
export type GroundStage = {
  renderer: WebGLRenderer; scene: Scene; land: Pick<LandMesh, "lands" | "ground">; terrain: MeshStandardMaterial; shared: SharedUniforms; depthFirst: DepthFirst;
  dress: (material: MeshStandardMaterial) => void; settle: (part: readonly Object3D[]) => Promise<void>;
};

/// Пологу землю далі від очей печемо згори у три квадрати довкола камери й далі лише читаємо. Кручі, ями й усе поруч малює звична програма.
/// Лампи лягають після спеченого, а зелена земля світла не читає, тож двері й згаслий вогонь кеша не скидають.
export class GroundCache {
  private readonly uniforms = { uKept: { value: null as Texture | null }, uKeptAt: { value: Array.from({ length: LEVELS }, () => new Vector4(0, 0, 1, 0)) }, uKeptMap: { value: 0 }, uIsBarren: { value: false } };
  private readonly kept: MeshStandardMaterial;
  private readonly seen: MeshStandardMaterial;
  private readonly baker: MeshStandardMaterial;
  /// Відеокарта доробляє програму аж на першому малюванні, і це пів секунди. Тож порожній трикутник дешевої землі стоїть у світі завжди: усе стається на найпершому кадрі, за завісою.
  private readonly samples: Mesh[];
  private readonly bakery = new Scene();
  private readonly bakerReady: Promise<void>;
  private target: WebGLArrayRenderTarget | null = null;
  private key: readonly unknown[] = [];
  private calm = 0;
  private warmed = -1;
  private isWarming = false;
  private isDisposed = false;
  private measuring: Steps<void> | null = null;
  private pieces: Piece[] = [];
  private levels: (Kept | null)[] = Array(LEVELS).fill(null);
  private job: Job | null = null;
  private boardStep = 0;
  private window: Square | null = null;
  private dividedAt: Vector3 | null = null;
  private slack = 0;

  constructor(private readonly stage: GroundStage) {
    const { terrain, shared, depthFirst, dress } = stage;
    [this.kept, this.seen] = (["whole", "seen"] as const).map((pass) => {
      const material = createWorldMaterial(shared, "terrain", pass);
      [material.userData, material.defines] = [terrain.userData, terrain.defines];
      this.rewrite(material, "kept", writeKept);
      dress(material);
      return material;
    });
    this.baker = createWorldMaterial(shared, "terrain");
    this.baker.userData = terrain.userData;
    this.rewrite(this.baker, "bake", writeBaker);
    depthFirst.pair(terrain, this.kept, this.seen);
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3)).setAttribute("normal", new BufferAttribute(new Float32Array(9), 3));
    const [kept, seen, baker] = [this.kept, this.seen, this.baker].map((material) => Object.assign(new Mesh(geometry, material), { frustumCulled: false }));
    this.samples = [kept, seen];
    stage.scene.add(kept);
    this.bakerReady = this.tryBaker(new Scene().add(baker)).catch(() => undefined);
  }

  /// До всього, що малює світ: після правки стара земля не має прожити й кадру.
  update(view: View) {
    const { land, terrain } = this.stage;
    const key = [land.ground.map, terrain.version, ...land.lands.map(({ geometry }) => geometry), ...(terrain.defines!.IS_BARREN === "true" ? [view.nodes] : [])];
    if (!isSameList(key, this.key)) {
      this.key = key;
      this.forget();
    }
    this.calm = view.isQuiet ? this.calm + view.seconds : 0;
    if (this.calm >= CALM_SECONDS && land.ground.map) this.prepare(view);
    this.divide(view.eye);
  }

  dispose() {
    this.isDisposed = true;
    this.forget();
    this.samples[0].removeFromParent();
    this.samples[0].geometry.dispose();
    [this.kept, this.seen, this.baker, this.target].forEach((part) => part?.dispose());
  }

  private forget() {
    for (const { land, geometry } of this.pieces) {
      land.material = this.stage.terrain;
      geometry.clearGroups();
    }
    this.pieces = [];
    this.bakery.clear();
    this.levels.fill(null);
    [this.job, this.window, this.dividedAt, this.calm] = [null, null, null, 0];
    this.measuring = this.measure();
  }

  /// Один короткий крок за кадр.
  private prepare(view: View) {
    if (this.measuring) {
      if (runSlice(this.measuring, MEASURE_MS)) this.measuring = null;
    } else if (this.warmed !== this.stage.terrain.version) void this.warm();
    else this.bake(view);
  }

  private *measure(): Steps<void> {
    const { lands, ground } = this.stage.land;
    for (const land of lands) {
      const boxes = yield* measureTriangles(land.geometry, ground.cuts);
      this.pieces.push({ land, geometry: land.geometry, order: land.geometry.index!.array.slice(), boxes });
      this.bakery.add(new Mesh(land.geometry, this.baker));
    }
  }

  /// Програми збираємо, поки світ за завісою чи поки землю малює звична. Збій означає лише паузу на першому кадрі кеша.
  async warm() {
    if (this.isWarming) return;
    this.isWarming = true;
    /// Уже посеред гри: нова програма ще збирається, і кадр на неї не чекає.
    this.samples[0].visible = this.warmed < 0;
    const { terrain: { version }, settle } = this.stage;
    this.kept.needsUpdate = this.seen.needsUpdate = true;
    await Promise.all([this.bakerReady, settle(this.samples).catch(() => undefined)]);
    if (this.isDisposed) return;
    this.samples[0].visible = true;
    this.warmed = version;
    this.isWarming = false;
  }

  /// Світло пекареві байдуже, тож він збирається найпершим, поки їдуть атласи й складається світ.
  private async tryBaker(tryout: Scene) {
    const { renderer } = this.stage;
    const [known, camera] = [new Set(renderer.info.programs), new OrthographicCamera()];
    this.draw(0, () => renderer.compile(tryout, camera));
    await awaitPrograms(renderer, known, 1, 1);
    if (!this.isDisposed) this.draw(0, () => renderer.render(tryout, camera));
  }

  private bake(view: View) {
    const job = this.job ??= this.findStale(view);
    if (!job) return;
    if (job.strip < STRIPS * MAPS) this.bakeStrip(job);
    else {
      this.draw(0, (target) => {
        this.stage.renderer.autoClear = false;
        target.texture.generateMipmaps = true;
        this.stage.renderer.render(NOTHING, job.camera);
        target.texture.generateMipmaps = false;
      });
      this.levels[job.level] = job;
      this.job = null;
      this.hang();
    }
    job.strip += 1;
  }

  private bakeStrip({ slot, strip, camera }: Job) {
    const map = strip % MAPS;
    this.uniforms.uKeptMap.value = map;
    this.uniforms.uIsBarren.value = this.stage.terrain.defines!.IS_BARREN === "true";
    this.draw(slot * MAPS + map, (target) => {
      target.scissor.set(0, Math.floor(strip / MAPS) * (SIDE / STRIPS), SIDE, SIDE / STRIPS);
      this.stage.renderer.autoClear = true;
      this.stage.renderer.render(this.bakery, camera);
    });
  }

  private draw(layer: number, paint: (target: WebGLArrayRenderTarget) => void) {
    const { renderer } = this.stage;
    const target = this.target ??= this.openTarget();
    const [before, { autoClear }] = [renderer.getRenderTarget(), renderer];
    renderer.setRenderTarget(target, layer);
    paint(target);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  /// Рівні мипів відводяться лише з увімкненою генерацією, а далі вмикаємо її раз на готовий квадрат.
  private openTarget() {
    const target = new WebGLArrayRenderTarget(SIDE, SIDE, SLOTS * MAPS, { minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: 4 });
    this.stage.renderer.initRenderTarget(target);
    target.texture.generateMipmaps = false;
    target.scissorTest = true;
    this.uniforms.uKept.value = target.texture;
    return target;
  }

  /// Спершу найдрібніший квадрат: він під ногами.
  private findStale({ eye, target, distance, isInEyes }: View): Job | null {
    const wish = Math.log(Math.max(1, (distance * 1.1) / BOARD_SIZE)) / Math.log(BOARD_STEP);
    if (Math.abs(wish - this.boardStep) > STEP_SLACK) this.boardStep = Math.min(BOARD_STEPS, Math.round(wish));
    const [middle, base, growth] = isInEyes ? [eye, EYE_SIZE, EYE_GROWTH] : [target, BOARD_SIZE * BOARD_STEP ** this.boardStep, BOARD_GROWTH];
    for (const [level, known] of this.levels.entries()) {
      const size = base * growth ** level;
      const isNear = known?.size === size && [middle.x - known.minX, middle.z - known.minZ].every((from) => Math.abs(from - size / 2) <= size * DRIFT);
      if (isNear) continue;
      const [minX, minZ] = [middle.x, middle.z].map((at) => Math.round((at * SNAPS) / size) * (size / SNAPS) - size / 2);
      const slot = Array.from({ length: SLOTS }, (_, index) => index).find((index) => !this.levels.some((one) => one?.slot === index))!;
      return { level, slot, size, minX, minZ, strip: 0, camera: aimDown({ size, minX, minZ }) };
    }
    return null;
  }

  private hang() {
    const ready = this.levels.filter((level) => level !== null).sort((one, other) => one.size - other.size);
    if (ready.length < LEVELS) return;
    ready.forEach(({ minX, minZ, size, slot }, index) => this.uniforms.uKeptAt.value[index].set(minX, minZ, size, slot * MAPS));
    this.window = ready[LEVELS - 1];
    this.dividedAt = null;
  }

  private divide(eye: Vector3) {
    if (!this.window || (this.dividedAt && this.dividedAt.distanceTo(eye) <= this.slack)) return;
    const near = this.stage.terrain.defines!.HAS_PICTURE ? NEAR_PICTURE : NEAR;
    let nearest = Infinity;
    for (const { land, geometry, order, boxes } of this.pieces) {
      const index = geometry.index!;
      const { count, nearest: own } = divideTriangles({ order, boxes, into: index.array as Uint32Array }, this.window, eye, near);
      nearest = Math.min(nearest, own);
      index.needsUpdate = true;
      geometry.clearGroups();
      if (count) geometry.addGroup(0, count, 1);
      if (count < order.length) geometry.addGroup(count, order.length - count, 0);
      land.material = [this.stage.terrain, this.kept];
    }
    this.dividedAt = eye.clone();
    this.slack = Math.max(1, nearest - near);
  }

  private rewrite(material: MeshStandardMaterial, name: string, write: (fragment: string) => string) {
    const [compile, findKey] = [material.onBeforeCompile, material.customProgramCacheKey];
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = write(shader.fragmentShader);
    };
    material.customProgramCacheKey = () => `${findKey.call(material)}-${name}`;
  }
}

/// Верхом угору +Z: такий погляд дзеркалить X, тож ліво й право міняємо місцями.
function aimDown({ minX, minZ, size }: Square) {
  const camera = new OrthographicCamera(size / 2, -size / 2, size / 2, -size / 2, 1, TALLEST * 2);
  camera.up.set(0, 0, 1);
  camera.position.set(minX + size / 2, TALLEST, minZ + size / 2);
  camera.lookAt(minX + size / 2, 0, minZ + size / 2);
  return camera;
}

const BOX = 5;
const MEASURED_AT_ONCE = 3000;

/// Рамка кожного пологого трикутника: краї за X і Z та верх. Стрімкі й ті, що край ями, лишаються NaN і не проходять жодного порівняння.
export function* measureTriangles({ attributes: { position, normal }, index }: BufferGeometry, cuts: readonly Pick<CutNode, "at" | "size">[]): Steps<Float32Array> {
  const [spots, facings, order] = [position.array, normal.array, index!.array];
  const pits = cuts.map(({ at, size }) => ({ x: at[0] / 1000, z: at[2] / 1000, reach: Math.hypot(size[0], size[2]) / 2000 + PIT_MARGIN }));
  const boxes = new Float32Array((order.length / 3) * BOX).fill(NaN);
  for (let from = 0, box = 0; from < order.length; from += 3, box += BOX) {
    if (from % MEASURED_AT_ONCE === 0) yield;
    const [a, b, c] = [order[from] * 3, order[from + 1] * 3, order[from + 2] * 3];
    if (!(facings[a + 1] > EVEN && facings[b + 1] > EVEN && facings[c + 1] > EVEN)) continue;
    const [minX, maxX, minZ, maxZ] = [Math.min(spots[a], spots[b], spots[c]), Math.max(spots[a], spots[b], spots[c]), Math.min(spots[a + 2], spots[b + 2], spots[c + 2]), Math.max(spots[a + 2], spots[b + 2], spots[c + 2])];
    if (pits.some(({ x, z, reach }) => Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ)) < reach)) continue;
    [boxes[box], boxes[box + 1], boxes[box + 2], boxes[box + 3], boxes[box + 4]] = [minX, maxX, minZ, maxZ, Math.max(spots[a + 1], spots[b + 1], spots[c + 1])];
  }
  return boxes;
}

/// Готові трикутники стають на початок, решта — у кінець. nearest — відстань до найближчого, який узагалі міг би бути готовим.
export function divideTriangles({ order, boxes, into }: { order: ArrayLike<number>; boxes: Float32Array; into: Uint16Array | Uint32Array }, { minX, minZ, size }: Square, eye: { x: number; y: number; z: number }, near: number) {
  const rim = size * 0.02;
  const [left, right, top, bottom] = [minX + rim, minX + size - rim, minZ + rim, minZ + size - rim];
  let [front, back, nearest] = [0, order.length, Infinity];
  for (let from = 0, box = 0; from < order.length; from += 3, box += BOX) {
    const isInside = boxes[box] >= left && boxes[box + 1] <= right && boxes[box + 2] >= top && boxes[box + 3] <= bottom;
    const away = isInside ? Math.hypot(Math.max(boxes[box] - eye.x, 0, eye.x - boxes[box + 1]), Math.max(eye.y - boxes[box + 4], 0), Math.max(boxes[box + 2] - eye.z, 0, eye.z - boxes[box + 3])) : 0;
    if (isInside && away < nearest) nearest = away;
    const isReady = isInside && away >= near;
    const to = isReady ? front : back -= 3;
    if (isReady) front += 3;
    [into[to], into[to + 1], into[to + 2]] = [order[from], order[from + 1], order[from + 2]];
  }
  return { count: front, nearest };
}
