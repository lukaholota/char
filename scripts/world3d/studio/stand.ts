import { Mesh, OrthographicCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3, WebGLRenderTarget, type Texture } from "three";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { MEADOW, type MeadowLight } from "@/components/games/world3d/hero/studio-meadow";
import { needModels } from "@/components/games/world3d/prop-models";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type PropNode, type WorldDocument } from "@/rules/world3d/nodes";
import type { PropModel } from "@/rules/world3d/props";
import { buildTerrainTiles, findNoise } from "@/rules/world3d/templates/terrain";

const FACE = 2048;
const VIEW = { width: 6144, height: 3072 };
const FRAMES = 40;
const FACES = [[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map(([x, y, z]) => new Vector3(x, y, z));
/// Перший рядок картинки — небо, стовпці — кут навколо героя; колір стиснуто так, як його розгортає studio-meadow.
const UNROLL = /* glsl */ `uniform sampler2D uFrame; uniform mat4 uInto;
void main(){ vec2 at=gl_FragCoord.xy/vec2(${VIEW.width}.,${VIEW.height}.); float turn=(at.x-.5)*6.2831853, fall=at.y*3.14159265;
  vec4 spot=uInto*vec4(vec3(cos(turn)*sin(fall),cos(fall),sin(turn)*sin(fall)),0.); vec3 way=spot.xyz;
  if(way.z>-1e-4||max(abs(way.x),abs(way.y))>-way.z*1.0005) discard;
  vec3 color=max(texture2D(uFrame,way.xy/-way.z*.5+.5).rgb,0.); gl_FragColor=vec4(sqrt(color/(color+1.)),1.); }`;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/// Рівна галявина: довкола героя сама трава, від стіни MEADOW.wall — кущі, каміння й дерева в кілька рядів.
export function buildMeadow(light: MeadowLight): WorldDocument {
  const ground = buildTerrainTiles({ corner: [-64_000, 0, -64_000], tiles: [4, 4], side: 32, cell: 1000, findHeight: () => 0, findPaint: (x, z) => (findNoise(x, z, 5200) > 0.35 ? "meadow" : "grass") });
  let count = 0;
  const place = (model: PropModel, turn: number, away: number, scale = 1): PropNode => ({ id: `prop-${(count += 1)}`, kind: "prop", model, at: [Math.round(Math.cos(turn) * away * 1000), 0, Math.round(Math.sin(turn) * away * 1000)], yaw: Math.round((turn * 211) % 360), scale });
  const ring = (models: readonly PropModel[], many: number, away: number, spread: number, scale: number) => Array.from({ length: many }, (_, at) => {
    const shake = (salt: number) => Math.abs((Math.sin(at * 12.9898 + salt * 78.233) * 43758.5453) % 1);
    return place(models[at % models.length], ((at + shake(1) * 0.7) / many) * Math.PI * 2, away + shake(2) * spread, scale * (0.85 + shake(3) * 0.35));
  });
  const fires = light === "night" ? [place("campfire", 0.85, MEADOW.wall - 0.6, 1.3), place("campfire", -1.75, MEADOW.wall - 0.4, 1.3), place("log", 1.02, MEADOW.wall), place("log", -1.95, MEADOW.wall)] : [];
  const nodes = [
    ...ground, ...fires,
    ...ring(["bush", "stones", "fern", "bush", "boulder", "fern"], 26, MEADOW.wall + 1.2, 2.5, 1),
    ...ring(["birch", "oak", "bush", "pine"], 22, MEADOW.wall + 4, 4, 1),
    ...ring(["pine", "oak", "birch", "oak", "pine"], 34, MEADOW.wall + 10, 7, 1.1),
    ...ring(["pine", "oak"], 40, MEADOW.wall + 20, 8, 1.2),
  ];
  return { settings: { ...DEFAULT_WORLD_SETTINGS, hour: MEADOW.hours[light], windPercent: 0 }, nodes };
}

let stage: WorldStage | null = null;
async function openStage() {
  stage = new WorldStage(document.body.appendChild(document.createElement("canvas")), { ...findGraphics("high"), pixels: FACE * FACE, ratio: 1 });
  await stage.prepare(() => true);
  return stage;
}

/// Кадр гри до тонування, розгорнутий в одну панораму навколо очей героя.
async function shoot(light: MeadowLight) {
  const world = stage ?? await openStage();
  world.resize(FACE, FACE, 1);
  world.show(buildMeadow(light), EMPTY_RUNTIME);
  await needModels([]);
  world.refreshModels();
  const eye = new Vector3(0, MEADOW.eye, 0);
  world.rig.look({ target: eye, yaw: 0, pitch: 0.3, distance: 24 }, true);
  world.focus = [0, 0, 0];
  const { camera } = world.rig;
  const look = (face: Vector3, seconds: number) => {
    world.rig.update(0.03);
    camera.position.copy(eye);
    camera.up.set(0, Math.abs(face.y) > 0.5 ? 0 : 1, Math.abs(face.y) > 0.5 ? 1 : 0);
    camera.lookAt(eye.clone().add(face));
    Object.assign(camera, { fov: 90, aspect: 1, near: 0.05 });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    world.render(seconds);
  };
  world.time = 8;
  for (let at = 0; at < FRAMES; at += 1) {
    look(FACES[at % FACES.length], 0.033);
    await wait(60);
  }
  const target = new WebGLRenderTarget(VIEW.width, VIEW.height, { depthBuffer: false });
  const frame = (world as unknown as { post: { frame: { texture: Texture } } }).post.frame.texture;
  const uniforms = { uFrame: { value: frame }, uInto: { value: camera.matrixWorldInverse.clone() } };
  const paint = new ShaderMaterial({ uniforms, vertexShader: "void main(){ gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: UNROLL, depthTest: false, depthWrite: false });
  const sheet = new Scene().add(new Mesh(new PlaneGeometry(2, 2), paint));
  const { renderer } = world;
  renderer.setRenderTarget(target);
  renderer.clear();
  for (const face of FACES) {
    for (let at = 0; at < 3; at += 1) look(face, 0);
    uniforms.uInto.value.makeRotationFromQuaternion(camera.getWorldQuaternion(new Quaternion())).invert();
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(sheet, new OrthographicCamera());
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
  }
  const pixels = new Uint8Array(VIEW.width * VIEW.height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, VIEW.width, VIEW.height, pixels);
  target.dispose();
  return { image: writePicture(pixels), average: findAverage(pixels) };
}

function writePicture(pixels: Uint8Array) {
  const canvas = Object.assign(document.createElement("canvas"), VIEW);
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer), VIEW.width, VIEW.height), 0, 0);
  return canvas.toDataURL("image/png");
}

/// Середній лінійний колір того, що видно за героєм: смуга від землі біля дерев до крон.
function findAverage(pixels: Uint8Array) {
  const sum = [0, 0, 0];
  let count = 0;
  for (let row = Math.round(VIEW.height * 0.3); row < VIEW.height * 0.7; row += 8)
    for (let column = 0; column < VIEW.width; column += 8, count += 1)
      sum.forEach((_, side) => { const kept = (pixels[(row * VIEW.width + column) * 4 + side] / 255) ** 2; sum[side] += kept / (1 - Math.min(kept, 0.96)); });
  return sum.map((value) => +(value / count).toFixed(3));
}

Object.assign(window, { stand: { shoot } });
