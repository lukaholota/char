import { BackSide, Color, Data3DTexture, DirectionalLight, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RedFormat, Scene, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector3, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { openRenderer } from "../open-renderer";
import { PartStates } from "../part-states";
import { PostPipeline } from "../post";
import { paintSurfaceTextures, type SurfaceTextures } from "../surface-textures";
import { createSharedUniforms } from "../world-material";

const BACKDROP = /* glsl */ `varying vec3 vWay; uniform vec3 uLow,uHigh; void main(){ vec3 way=normalize(vWay); float glow=exp(-dot(way.xy-vec2(.0,-.02),way.xy-vec2(.0,-.02))*3.2)*step(way.z,0.); gl_FragColor=vec4(mix(uLow,uHigh,glow),1.); }`;
/// Панелі світла: велика тепла спереду, холодна збоку, дві вузькі ззаду для контуру.
const PANELS: readonly { at: [number, number, number]; size: [number, number]; color: [number, number, number] }[] = [
  { at: [3.4, 3.2, 3.6], size: [3, 3.4], color: [9.5, 8.6, 7.5] }, { at: [-5, 1.4, 2.2], size: [3.4, 4.5], color: [1.5, 1.8, 2.3] },
  { at: [-3.4, 3, -4], size: [1.2, 4], color: [9, 10, 12] }, { at: [4, 2.5, -4], size: [1, 3.6], color: [8, 6.6, 5] }, { at: [0, 6, 0], size: [5, 5], color: [1.7, 1.7, 1.8] },
];

type Lamp = { color: [number, number, number]; power: number; from: [number, number, number] };
type LightSetup = { key: Lamp; rims: readonly [Lamp, Lamp, Lamp]; low: [number, number, number]; high: [number, number, number]; around: number; exposure: number };
const LIGHT_SETUPS = {
  studio: {
    key: { color: [1, 0.93, 0.85], power: 2.5, from: [2.2, 2.6, 3.4] },
    rims: [{ color: [0.75, 0.86, 1], power: 2.1, from: [-2.6, 2.6, -3] }, { color: [1, 0.82, 0.62], power: 1.3, from: [3, 2, -2.8] }, { color: [0.8, 0.88, 1], power: 0.35, from: [-3, 1.2, 2.6] }],
    low: [0.012, 0.013, 0.017], high: [0.085, 0.08, 0.078], around: 0.55, exposure: 1.12,
  },
  day: {
    key: { color: [1, 0.96, 0.88], power: 3.6, from: [1.8, 4.2, 2.6] },
    rims: [{ color: [0.7, 0.84, 1], power: 0.9, from: [-2.6, 3, -3] }, { color: [1, 0.95, 0.85], power: 0.6, from: [3, 2.4, -2.8] }, { color: [0.72, 0.85, 1], power: 0.8, from: [-3, 1.6, 2.6] }],
    low: [0.2, 0.25, 0.3], high: [0.42, 0.5, 0.58], around: 0.8, exposure: 1,
  },
  night: {
    key: { color: [1, 0.62, 0.32], power: 1.9, from: [2.4, 0.9, 2.8] },
    rims: [{ color: [0.42, 0.58, 1], power: 1.5, from: [-2.6, 3.2, -3] }, { color: [0.4, 0.55, 1], power: 0.5, from: [3, 2.6, -2.8] }, { color: [0.4, 0.52, 0.9], power: 0.3, from: [-3, 1.8, 2.6] }],
    low: [0.004, 0.006, 0.012], high: [0.02, 0.025, 0.045], around: 0.14, exposure: 1.1,
  },
} as const satisfies Record<string, LightSetup>;
export type StudioLight = keyof typeof LIGHT_SETUPS;

/// Фотостудія майстерні персонажа: світло, однакове для всіх героїв.
export class StudioStage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(24, 1, 0.1, 40);
  readonly shared = createSharedUniforms();
  private readonly post: PostPipeline;
  private readonly key = new DirectionalLight();
  private readonly rims = [new DirectionalLight(), new DirectionalLight(), new DirectionalLight()];
  private readonly keyFrom = new Vector3();
  private readonly backdrop: Mesh<SphereGeometry, ShaderMaterial>;
  private environment: WebGLRenderTarget;
  private readonly volumes: Data3DTexture[];
  private readonly parts = new PartStates();
  private surfaces: SurfaceTextures | null = null;
  private isDisposed = false;
  private time = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = openRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.post = new PostPipeline(this.renderer, true, 4);
    this.volumes = [new Data3DTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1), new Data3DTexture(new Uint8Array([0]), 1, 1, 1)];
    Object.assign(this.volumes[1], { format: RedFormat, type: UnsignedByteType, unpackAlignment: 1 });
    this.volumes.forEach((volume) => { volume.needsUpdate = true; });
    [this.shared.uLight.value, this.shared.uOcclusion.value] = this.volumes;
    this.shared.uParts.value = this.parts.texture;
    this.shared.uFogDensity.value = 0;
    this.shared.uDeep.value = 1;
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.normalBias = 0.008;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.radius = 3.5;
    this.backdrop = new Mesh(new SphereGeometry(18, 32, 20), new ShaderMaterial({ side: BackSide, depthWrite: false, vertexShader: "varying vec3 vWay; void main(){ vWay=(modelViewMatrix*vec4(position,0.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: BACKDROP, uniforms: { uLow: { value: new Color() }, uHigh: { value: new Color() } } }));
    this.scene.add(this.backdrop, this.key, this.key.target, ...this.rims);
    this.environment = this.bakeEnvironment();
    this.scene.environment = this.environment.texture;
    this.setLight("studio");
  }

  setLight(light: StudioLight) {
    const { key, rims, low, high, around, exposure }: LightSetup = LIGHT_SETUPS[light];
    [this.key, ...this.rims].forEach((lamp, at) => {
      const { color, power, from } = [key, ...rims][at];
      lamp.color.setRGB(...color);
      lamp.intensity = power;
      lamp.position.set(...from);
    });
    this.keyFrom.set(...key.from);
    this.backdrop.material.uniforms.uLow.value.setRGB(...low);
    this.backdrop.material.uniforms.uHigh.value.setRGB(...high);
    this.scene.environmentIntensity = around;
    this.post.exposure = exposure;
  }

  /// Лише для фігур із матеріалом світу (істоти): герої цих шарів не читають.
  async paintSurfaces(sheets: "high" | "light") {
    this.surfaces = await paintSurfaceTextures(this.renderer, sheets, () => !this.isDisposed);
    this.shared.uSurfaceColor.value = this.surfaces?.color.texture ?? null;
    this.shared.uSurfaceDetail.value = this.surfaces?.detail.texture ?? null;
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.post.resize(Math.round(width * ratio), Math.round(height * ratio));
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  look(target: Vector3, yaw: number, pitch: number, distance: number) {
    this.camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(target);
    this.camera.lookAt(target);
    this.key.target.position.copy(target);
    const reach = Math.max(0.35, distance * 0.3);
    Object.assign(this.key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 12 });
    this.key.position.copy(target).add(this.keyFrom);
    this.key.shadow.camera.updateProjectionMatrix();
    this.backdrop.position.copy(this.camera.position);
  }

  render(seconds: number) {
    this.time += seconds;
    this.shared.uTime.value = this.time;
    this.renderer.info.reset();
    this.post.render(this.scene, this.camera, this.time);
  }

  dispose() {
    this.isDisposed = true;
    this.surfaces?.dispose();
    [this.post, this.parts, this.environment, this.key, this.key.shadow, this.backdrop.geometry, this.backdrop.material, ...this.volumes].forEach((part) => part.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private bakeEnvironment(): WebGLRenderTarget {
    const room = new Scene();
    room.background = new Color(0.16, 0.16, 0.18);
    const panel = new PlaneGeometry(1, 1);
    const meshes = PANELS.map(({ at, size, color }) => {
      const mesh = new Mesh(panel, new MeshBasicMaterial({ color: new Color(...color), side: 2 }));
      mesh.position.set(...at);
      mesh.scale.set(size[0], size[1], 1);
      mesh.lookAt(0, 0, 0);
      return mesh;
    });
    room.add(...meshes);
    const generator = new PMREMGenerator(this.renderer);
    const baked = generator.fromScene(room, 0.03, 0.1, 30);
    generator.dispose();
    panel.dispose();
    meshes.forEach((mesh) => mesh.material.dispose());
    return baked;
  }
}
