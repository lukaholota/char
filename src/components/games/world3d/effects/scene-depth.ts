import { BufferGeometry, DepthTexture, Mesh, MeshBasicMaterial, NearestFilter, RedFormat, UnsignedByteType, UnsignedIntType, type ColorSpace, type PixelFormat, type Texture, Vector4, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer } from "three";

/// Знімок глибини посеред кадру: дим і слід знають, де поверхня, хоча малюються в той самий кадр.
/// Береться лише поки живий хоч один показ, тож звичайний кадр нічого не платить.
export class SceneDepth {
  readonly uniforms = { uSceneDepth: { value: null as DepthTexture | null }, uSceneColor: { value: null as Texture | null }, uSceneLens: { value: new Vector4(0.1, 100, 1, 1) } };
  readonly mesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ transparent: true }));
  private target: WebGLRenderTarget | null = null;

  /// Колір кадру потрібен льоду й інею: крізь грань видно заломлену сцену, а паморозь сідає в темні шви каменю.
  constructor(readonly hasColor = false) {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.onBeforeRender = (renderer, _scene, camera) => this.copy(renderer, camera as PerspectiveCamera);
  }

  private copy(renderer: WebGLRenderer, camera: PerspectiveCamera) {
    const frame = renderer.getRenderTarget() as WebGLRenderTarget | null;
    if (!frame || !camera.isPerspectiveCamera) return;
    const target = this.findTarget(renderer, frame);
    const [source, copy] = [readFramebuffer(renderer, frame), readFramebuffer(renderer, target)];
    if (!source || !copy) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, copy);
    gl.blitFramebuffer(0, 0, frame.width, frame.height, 0, 0, frame.width, frame.height, gl.DEPTH_BUFFER_BIT | (this.hasColor ? gl.COLOR_BUFFER_BIT : 0), gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, source);
    this.uniforms.uSceneLens.value.set(camera.near, camera.far, 1 / frame.width, 1 / frame.height);
  }

  private findTarget(renderer: WebGLRenderer, { width, height, texture }: WebGLRenderTarget) {
    if (this.target?.width === width && this.target.height === height) return this.target;
    this.clear();
    this.target = new WebGLRenderTarget(width, height, { ...(this.hasColor ? { format: texture.format as PixelFormat, type: texture.type, internalFormat: texture.internalFormat, colorSpace: texture.colorSpace as ColorSpace } : { format: RedFormat, type: UnsignedByteType }), minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: new DepthTexture(width, height, UnsignedIntType) });
    renderer.initRenderTarget(this.target);
    this.uniforms.uSceneDepth.value = this.target.depthTexture;
    this.uniforms.uSceneColor.value = this.hasColor ? this.target.texture : null;
    return this.target;
  }

  /// Після показу памʼять повертається: на телефоні це мегабайти.
  clear() {
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.target = null;
  }

  dispose() {
    this.clear();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

function readFramebuffer(renderer: WebGLRenderer, target: WebGLRenderTarget) {
  const known = renderer.properties.get(target) as { __webglMultisampledFramebuffer?: WebGLFramebuffer; __webglFramebuffer?: WebGLFramebuffer };
  return known.__webglMultisampledFramebuffer ?? known.__webglFramebuffer ?? null;
}

export const DEPTH_PARS = /* glsl */ `
uniform highp sampler2D uSceneDepth; uniform vec4 uSceneLens;
float readSceneFar(vec2 pixel){ float d=texture(uSceneDepth,pixel*uSceneLens.zw).r; return uSceneLens.x*uSceneLens.y/(uSceneLens.y-d*(uSceneLens.y-uSceneLens.x)); }
/// Скільки вздовж цього променя до найближчої поверхні.
float findSceneWay(vec3 ray){ vec3 ahead=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); return readSceneFar(gl_FragCoord.xy)/max(dot(ray,ahead),.05); }
`;

/// Колір кадру є лише у високому профілі (SHOWN): легкий місця для текстури не займає й малює власний вигляд.
export const COLOR_PARS = /* glsl */ `
#ifdef SHOWN
uniform highp sampler2D uSceneColor;
#endif
`;
