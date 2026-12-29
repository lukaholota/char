import { READ_SHADE, type PostPipeline } from "../post";
import { CloudLayer } from "./cloud-layer";
import { BufferGeometry, DepthTexture, Mesh, MeshBasicMaterial, NearestFilter, RedFormat, UnsignedByteType, UnsignedIntType, type ColorSpace, type PixelFormat, type Texture, Vector4, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";

/// Знімок глибини посеред кадру: дим і слід знають, де поверхня, хоча малюються в той самий кадр.
/// Береться лише поки живий хоч один показ, тож звичайний кадр нічого не платить.
export class SceneDepth {
  readonly uniforms = { uSceneDepth: { value: null as DepthTexture | null }, uSceneColor: { value: null as Texture | null }, uSceneShade: { value: null as Texture | null }, uShadeShare: { value: 0 }, uSceneLens: { value: new Vector4(0.1, 100, 1, 1) } };
  readonly mesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ transparent: true }));
  readonly layer: CloudLayer;
  private target: WebGLRenderTarget | null = null;

  /// Колір кадру потрібен льоду й інею: крізь грань видно заломлену сцену, а паморозь сідає в темні шви каменю.
  constructor(readonly hasColor = false, private readonly takeShade?: PostPipeline["takeShade"]) {
    this.layer = new CloudLayer({ uniforms: this.uniforms, defines: hasColor ? { SHOWN: 1 } : {}, pars: `${DEPTH_PARS}${COLOR_PARS}` });
    this.mesh.add(this.layer.cover);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.onBeforeRender = (renderer, scene, camera) => this.copy(renderer, scene, camera as PerspectiveCamera);
  }

  private copy(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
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
    const shade = target.depthTexture && this.takeShade?.(target.depthTexture, camera);
    this.uniforms.uSceneShade.value = shade ? shade.texture : null;
    this.uniforms.uShadeShare.value = shade ? shade.share : 0;
    this.layer.paint(renderer, scene, camera, frame);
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
    this.layer.clear();
  }

  dispose() {
    this.clear();
    this.layer.dispose();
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
float findSceneWay(vec3 ray,vec2 pixel){ vec3 ahead=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); return readSceneFar(pixel)/max(dot(ray,ahead),.05); }
float findSceneWay(vec3 ray){ return findSceneWay(ray,gl_FragCoord.xy); }
`;

/// Крива кадру (post.ts) стискає яскраве; уночі сяйво чарів підіймаємо рівно на стільки, вдень воно лишається як є.
/// Найслабшу барву не чіпаємо: інакше жовта середина вогню вигоряє в біле чи кремове.
export const GLOW_PARS = /* glsl */ `
float findGlowGain(float peak){ float y=max(peak,.6)-.6, b=1.2-y; return 1.+((sqrt(b*b+.96*y)-b)/.4-y)/max(peak,.6); }
vec3 liftGlow(vec3 light){ vec3 held=min(light,vec3(1.17)); float peak=max(max(held.r,max(held.g,held.b)),1e-4), least=min(held.r,min(held.g,held.b)); return mix(light,max(light,held*(1.+(findGlowGain(peak*1.8)-1.)*smoothstep(0.,.2,(held-least)/peak))),1.-smoothstep(0.,.9,uDaylight)); }
`;

/// Колір кадру є лише у високому профілі (SHOWN): легкий місця для текстури не займає й малює власний вигляд.
export const COLOR_PARS = /* glsl */ `
#ifdef SHOWN
uniform highp sampler2D uSceneColor; uniform sampler2D uSceneShade; uniform float uShadeShare;
${READ_SHADE}
/// Кадр наприкінці множиться на тінь кутків. Своє світло ефект від неї звільняє наперед, інакше крізь туман видно двері за ним.
vec3 liftShade(vec3 light){ return uShadeShare>0.?light/readShade(uSceneShade,gl_FragCoord.xy*uSceneLens.zw,uShadeShare):light; }
#else
vec3 liftShade(vec3 light){ return light; }
#endif
`;
