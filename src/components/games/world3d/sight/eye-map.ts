import { BufferGeometry, CubeCamera, DoubleSide, HalfFloatType, Mesh, NearestFilter, NoBlending, RedFormat, Scene, ShaderMaterial, Vector3, WebGLCubeRenderTarget, type WebGLRenderer } from "three";

const REDRAW_METERS = 0.02;
const REACH_METERS = 160;

/// Відстань від одного ока до найближчої перешкоди в кожному напрямку. Малюється лише коли око чи світ зрушили.
export class EyeMap {
  readonly at = new Vector3(Infinity, 0, 0);
  readonly target: WebGLCubeRenderTarget;
  private readonly camera: CubeCamera;
  private drawn: BufferGeometry | null = null;

  constructor(size: number) {
    this.target = new WebGLCubeRenderTarget(size, { type: HalfFloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
    this.camera = new CubeCamera(0.05, REACH_METERS, this.target);
  }

  draw(renderer: WebGLRenderer, blockers: BlockerScene, at: Vector3) {
    if (this.drawn === blockers.geometry && this.at.distanceTo(at) < REDRAW_METERS) return;
    this.drawn = blockers.geometry;
    this.at.copy(at);
    this.camera.position.copy(at);
    this.camera.update(renderer, blockers.scene);
  }

  dispose() {
    this.target.dispose();
  }
}

export class BlockerScene {
  readonly scene = new Scene();
  private readonly mesh = new Mesh(new BufferGeometry(), new ShaderMaterial({
    side: DoubleSide, blending: NoBlending,
    vertexShader: "varying vec3 vAt; void main(){ vec4 at=modelMatrix*vec4(position,1.); vAt=at.xyz; gl_Position=projectionMatrix*viewMatrix*at; }",
    fragmentShader: "varying vec3 vAt; void main(){ gl_FragColor=vec4(distance(vAt,cameraPosition),0.,0.,1.); }",
  }));

  constructor() {
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  get geometry() {
    return this.mesh.geometry;
  }

  show(geometry: BufferGeometry) {
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
