import { ClampToEdgeWrapping, DepthTexture, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RGBAFormat, RGBFormat, RGFormat, Scene, ShaderMaterial, UnsignedInt101111Type, UnsignedIntType, Vector2, WebGLRenderTarget, type Object3D, type PerspectiveCamera, type RenderTargetOptions, type Texture, type WebGLRenderer } from "three";
import type { Steps } from "@/rules/world3d/movement/steps";
import type { Grade } from "./exposure";
import { awaitPrograms, ShadowLooks, uploadTextures, type Look } from "./warm-programs";

const LEVELS = 5;
const VERTEX = "varying vec2 vAt; void main(){ vAt=uv; gl_Position=vec4(position.xy,0.,1.); }";
const DOWN = /* glsl */ `varying vec2 vAt; uniform sampler2D uFrom; uniform vec2 uTexel; uniform float uFirst;
vec3 take(vec2 o){ vec3 c=min(texture2D(uFrom,vAt+o*uTexel).rgb,vec3(24.)); if(uFirst>.5){ float peak=max(c.r,max(c.g,c.b)); float knee=clamp(peak-.62,0.,.9); c*=max(peak-1.05,knee*knee*.3)/max(peak,.001); c/=1.+peak*.04; } return c; }
void main(){ vec3 c=take(vec2(0.))*.25; c+=(take(vec2(-1.,-1.))+take(vec2(1.,-1.))+take(vec2(-1.,1.))+take(vec2(1.,1.)))*.125; c+=(take(vec2(-2.,0.))+take(vec2(2.,0.))+take(vec2(0.,-2.))+take(vec2(0.,2.)))*.0625; gl_FragColor=vec4(c,1.); }`;
const UP = /* glsl */ `varying vec2 vAt; uniform sampler2D uFrom,uUnder; uniform vec2 uTexel; uniform float uShare;
void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.)/16.; c+=texture2D(uFrom,vAt+vec2(float(x),float(y))*uTexel).rgb*w; } gl_FragColor=vec4(texture2D(uUnder,vAt).rgb+c*uShare,1.); }`;
const SHADE = /* glsl */ `varying vec2 vAt; uniform sampler2D uDepth; uniform vec2 uTexel; uniform vec4 uLens;
float eyeZ(vec2 p){ float d=texture2D(uDepth,p).r; return uLens.x*uLens.y/(uLens.y-d*(uLens.y-uLens.x)); }
vec3 eyeAt(vec2 p){ p=(floor(p/uTexel+.01)+.5)*uTexel; float z=eyeZ(p); return vec3((p*2.-1.)*uLens.zw*z,z); }
void main(){ vec3 p=eyeAt(vAt); if(p.z>90.){ gl_FragColor=vec4(1.,p.z,0.,1.); return; }
  vec3 r=eyeAt(vAt+vec2(uTexel.x,0.))-p, l=p-eyeAt(vAt-vec2(uTexel.x,0.)), u=eyeAt(vAt+vec2(0.,uTexel.y))-p, d=p-eyeAt(vAt-vec2(0.,uTexel.y));
  vec3 n=normalize(cross(abs(u.z)<abs(d.z)?u:d,abs(r.z)<abs(l.z)?r:l)); float torn=max(min(abs(u.z),abs(d.z)),min(abs(r.z),abs(l.z)))/p.z; float turn=6.2831*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float reach=.62, size=clamp(reach/(p.z*uLens.w)*.5,.004,.12), spread=min(reach,size*2.*p.z*uLens.w), hidden=0.;
  for(int i=0;i<12;i++){ float a=turn+float(i)*2.39996; float far=sqrt((float(i)+.5)/12.); vec2 at=vAt+vec2(cos(a)*uLens.w/uLens.z,sin(a))*far*size; vec3 v=eyeAt(at)-p; float dist=length(v); hidden+=max(dot(n,v)/max(dist,.001)-.12,0.)*smoothstep(spread*1.6,spread*.3,dist); }
  gl_FragColor=vec4(clamp(1.-hidden/12.*2.1*smoothstep(.05,.02,torn),0.,1.),p.z,0.,1.); }`;
const BLUR = /* glsl */ `varying vec2 vAt; uniform sampler2D uFrom; uniform vec2 uTexel;
void main(){ vec2 mid=texture2D(uFrom,vAt).rg; float sum=0.,total=0.; for(int y=-2;y<=1;y++) for(int x=-2;x<=1;x++){ vec2 s=texture2D(uFrom,vAt+vec2(float(x),float(y))*uTexel).rg; float w=exp(-abs(s.y-mid.y)*6./max(mid.y*.12,.3)); sum+=s.x*w; total+=w; } gl_FragColor=vec4(sum/max(total,.001),mid.y,0.,1.); }`;
/// Наскільки тінь кутків гасить кадр у цій точці. Той самий множник знімає із себе щільний ефект, що кутки закрив.
export const READ_SHADE = /* glsl */ `vec3 readShade(sampler2D shade,vec2 at,float share){ float open=texture2D(shade,at).r; return mix(vec3(1.),vec3(open)+vec3(.05,.03,.02)*(1.-open),.85*share); }`;
/// uGrade: крутість середини, насиченість темного, холод у тінях, насиченість світлого. Осереддя полумʼя біліє, помаранчевим лишається ореол.
const FINAL = /* glsl */ `varying vec2 vAt; uniform sampler2D uFrom,uBloom,uShade; uniform float uExposure,uTime,uShadeShare,uBloomShare; uniform vec2 uTexel; uniform vec4 uGrade;
${READ_SHADE}
vec3 squeeze(vec3 v){ vec3 a=v*(v+.0245786)-.000090537; vec3 b=v*(.983729*v+.4329510)+.238081; return a/b; }
vec3 toneMap(vec3 c){ const mat3 inM=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 outM=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); return clamp(outM*squeeze(inM*c),0.,1.); }
void main(){ vec3 color=texture2D(uFrom,vAt).rgb; vec3 e=texture2D(uFrom,vAt+vec2(uTexel.x,0.)).rgb,w=texture2D(uFrom,vAt-vec2(uTexel.x,0.)).rgb,n=texture2D(uFrom,vAt+vec2(0.,uTexel.y)).rgb,s=texture2D(uFrom,vAt-vec2(0.,uTexel.y)).rgb;
  color=clamp(color+(color-(e+w+n+s)*.25)*.55,min(min(e,w),min(n,s)),max(max(e,w),max(n,s))); if(uShadeShare>0.) color*=readShade(uShade,vAt,uShadeShare);
  color+=texture2D(uBloom,vAt).rgb*uBloomShare; vec2 off=vAt-.5; color*=1.-dot(off,off)*.55; color*=uExposure; float peak=max(color.r,max(color.g,color.b)); float over=max(peak-0.6,0.), held=min(peak,0.6)+over*(.2+.96/(1.2+over)); color=toneMap(mix(color*(held/max(peak,1e-4)),vec3(held),smoothstep(4.,16.,peak)*0.5));
  color=pow(color,vec3(1./2.2)); color=mix(color,color*color*(3.-2.*color),uGrade.x); float grey=dot(color,vec3(.3,.59,.11)); color=mix(color+vec3(-.012,.002,.016)*uGrade.z*(1.-smoothstep(0.,.45,grey)),color*vec3(1.018,1.,.975),smoothstep(.35,.9,grey)); color=mix(vec3(grey),color,mix(uGrade.y,uGrade.w,smoothstep(.2,.5,grey)));
  color+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.013; gl_FragColor=vec4(color,1.); }`;

type Pass = ShaderMaterial;
const createPass = (fragmentShader: string, uniforms: Record<string, unknown>): Pass =>
  new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, blending: NoBlending, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(uniforms).map(([key, value]) => [key, { value }])) });

/// Матеріали тіні й глибини рендерер бере сам посеред кадру; щоб зібрати їх наперед, меші мають ненадовго їх вдягти.
function wearLook(scene: Object3D, findLook: Look) {
  const worn: { mesh: Mesh; material: Mesh["material"] }[] = [];
  scene.traverse((object) => {
    const look = object instanceof Mesh && findLook(object);
    if (!look) return;
    worn.push({ mesh: object, material: object.material });
    object.material = look;
  });
  return () => worn.forEach(({ mesh, material }) => { mesh.material = material; });
}

/// Сцена малюється в HDR із згладжуванням, далі — тінь у кутках, світіння вогню й плівковий тон.
/// Кадр, середовище й дзеркало води пишуться в шістнадцятибітні цілі. Без жодного з цих розширень вони чорні, тож краще одразу сказати гравцеві, що 3D не буде.
export const canPaintFrame = (extensions: Pick<WebGLRenderer["extensions"], "has">) => extensions.has("EXT_color_buffer_float") || extensions.has("EXT_color_buffer_half_float");

/// Непрозорому кадру прозорість не потрібна: упакований формат удвічі менший, а його дрібну сходинку ховає зерно FINAL. Де його не малюють, лишається повний.
export const pickFrameFormat = (extensions: Pick<WebGLRenderer["extensions"], "has">) =>
  extensions.has("EXT_color_buffer_float") ? { format: RGBFormat, type: UnsignedInt101111Type } : { format: RGBAFormat, type: HalfFloatType };

export class PostPipeline {
  private readonly frame: WebGLRenderTarget;
  private readonly bloom: WebGLRenderTarget[];
  private readonly rise: WebGLRenderTarget[];
  private readonly shade: WebGLRenderTarget[];
  private readonly scene = new Scene();
  private readonly lens = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly passes = {
    down: createPass(DOWN, { uFrom: null, uTexel: new Vector2(), uFirst: 0 }), up: createPass(UP, { uFrom: null, uUnder: null, uTexel: new Vector2(), uShare: 0.9 }),
    shade: createPass(SHADE, { uDepth: null, uTexel: new Vector2(), uLens: [0.1, 100, 1, 1] }), blur: createPass(BLUR, { uFrom: null, uTexel: new Vector2() }),
    final: createPass(FINAL, { uFrom: null, uBloom: null, uShade: null, uExposure: 1, uTime: 0, uShadeShare: 0, uBloomShare: 0.17, uGrade: [0, 1.09, 1, 1.09], uTexel: new Vector2() }),
  };
  private readonly shadowLooks = new ShadowLooks();
  exposure = 1;
  grade: Grade = [0, 1.09, 1, 1.09];
  /// Сила тіні в кутках; на нулі прохід не малюється зовсім.
  shadeShare = 1;

  constructor(private readonly renderer: WebGLRenderer, private readonly hasShade: boolean, samples: number) {
    const color = pickFrameFormat(renderer.extensions);
    const target = (look: RenderTargetOptions = color) => new WebGLRenderTarget(2, 2, { ...look, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping });
    this.frame = new WebGLRenderTarget(2, 2, { ...color, samples, depthBuffer: true });
    if (hasShade) this.frame.depthTexture = new DepthTexture(2, 2, UnsignedIntType);
    this.bloom = Array.from({ length: LEVELS }, () => target());
    this.rise = Array.from({ length: LEVELS - 1 }, () => target());
    this.shade = hasShade ? [0, 1].map(() => target({ format: RGFormat, type: HalfFloatType })) : [];
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(width: number, height: number, samples = this.frame.samples) {
    if (this.frame.samples !== samples) {
      this.frame.samples = samples;
      this.frame.dispose();
    }
    this.frame.setSize(width, height);
    this.bloom.forEach((level, index) => level.setSize(Math.max(2, width >> (index + 1)), Math.max(2, height >> (index + 1))));
    this.rise.forEach((level, index) => level.setSize(this.bloom[index].width, this.bloom[index].height));
    this.shade.forEach((level) => level.setSize(Math.max(2, width >> 1), Math.max(2, height >> 1)));
  }

  /// Програма залежить від того, куди малюють, тож збираємо кожну для її справжньої цілі. Готові програми вдруге не збираються.
  async compile(scene: Scene, camera: PerspectiveCamera, looks: Look[] = []) {
    const { renderer, passes } = this;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.frame);
    renderer.compile(scene, camera);
    for (const look of [...this.shadowLooks.list(scene), ...looks]) {
      const takeOff = wearLook(scene, look);
      renderer.compile(scene, camera);
      takeOff();
    }
    for (const pass of Object.values(passes)) {
      this.quad.material = pass;
      renderer.setRenderTarget(pass === passes.final ? null : this.bloom[0]);
      renderer.compile(this.scene, this.lens);
    }
    renderer.setRenderTarget(previous);
    await awaitPrograms(renderer);
    await uploadTextures(renderer, scene);
  }

  /// Те саме порціями й без власних проходів: світ уже на екрані й довгої паузи не пробачить.
  *compileSteps(scene: Scene, camera: PerspectiveCamera, looks: Look[] = []): Steps<void> {
    const { renderer } = this;
    const drawn: Object3D[] = [];
    scene.traverse((object) => void ("material" in object && drawn.push(object)));
    for (const look of [() => undefined, ...this.shadowLooks.list(scene), ...looks]) for (const object of drawn) {
      const previous = renderer.getRenderTarget();
      const takeOff = wearLook(object, look);
      renderer.setRenderTarget(this.frame);
      renderer.compile(object, camera, scene);
      renderer.setRenderTarget(previous);
      takeOff();
      yield;
    }
  }

  /// Додане до світу, що вже на екрані. Повний обхід чекав би на весь світ удруге: секунди замість частки. Порожньої черги відеокарти посеред гри не дочекатися, тож спроба одна. Тіней ці речі не кидають.
  async compilePart(part: readonly Object3D[], scene: Scene, camera: PerspectiveCamera) {
    const { renderer } = this;
    const known = new Set(renderer.info.programs);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.frame);
    part.forEach((object) => renderer.compile(object, camera, scene));
    renderer.setRenderTarget(previous);
    await awaitPrograms(renderer, known, 1, 1);
    for (const object of part) await uploadTextures(renderer, object);
  }

  /// Один кадр наперед, разом із тим, що зараз поза ним: поворот камери теж не має чекати на нову програму.
  async warm(scene: Scene, camera: PerspectiveCamera) {
    const hidden: Object3D[] = [];
    scene.traverse((object) => void ("geometry" in object && object.frustumCulled && hidden.push(object)));
    hidden.forEach((object) => { object.frustumCulled = false; });
    this.render(scene, camera, 0);
    hidden.forEach((object) => { object.frustumCulled = true; });
    await awaitPrograms(this.renderer, new Set(this.renderer.info.programs));
  }

  render(scene: Scene, camera: PerspectiveCamera, time: number) {
    const { renderer, passes } = this;
    renderer.setRenderTarget(this.frame);
    renderer.clear();
    renderer.render(scene, camera);
    const shadeShare = this.hasShade ? this.shadeShare : 0;
    if (shadeShare > 0) this.renderShade(this.frame.depthTexture, camera);
    this.renderBloom();
    const { uniforms } = passes.final;
    uniforms.uFrom.value = this.frame.texture;
    uniforms.uBloom.value = this.rise[0].texture;
    uniforms.uShade.value = this.shade[1]?.texture ?? null;
    uniforms.uShadeShare.value = shadeShare;
    uniforms.uExposure.value = this.exposure;
    uniforms.uGrade.value = this.grade;
    uniforms.uTime.value = time;
    uniforms.uTexel.value.set(1 / this.frame.width, 1 / this.frame.height);
    this.draw(passes.final, null);
  }

  /// Тінь кутків ще до ефектів, посеред кадру: глибину їм уже скопійовано. Дзеркалу й оточенню, що малюють не в кадр, її немає.
  takeShade = (depth: DepthTexture, camera: PerspectiveCamera) => {
    if (!this.hasShade || this.shadeShare <= 0 || this.renderer.getRenderTarget() !== this.frame) return null;
    this.renderShade(depth, camera);
    this.renderer.setRenderTarget(this.frame);
    return { texture: this.shade[1].texture, share: this.shadeShare };
  };

  dispose() {
    [this.frame, ...this.bloom, ...this.rise, ...this.shade].forEach((target) => target.dispose());
    this.frame.depthTexture?.dispose();
    Object.values(this.passes).forEach((pass) => pass.dispose());
    this.quad.geometry.dispose();
    this.shadowLooks.dispose();
  }

  private renderShade(depth: DepthTexture | null, camera: PerspectiveCamera) {
    const { shade, blur } = this.passes;
    const slope = Math.tan((camera.fov * Math.PI) / 360);
    shade.uniforms.uDepth.value = depth;
    shade.uniforms.uTexel.value.set(1 / this.frame.width, 1 / this.frame.height);
    shade.uniforms.uLens.value = [camera.near, camera.far, slope * camera.aspect, slope];
    this.draw(shade, this.shade[0]);
    blur.uniforms.uFrom.value = this.shade[0].texture;
    blur.uniforms.uTexel.value.set(1 / this.shade[0].width, 1 / this.shade[0].height);
    this.draw(blur, this.shade[1]);
  }

  private renderBloom() {
    const { down, up } = this.passes;
    let source: { texture: Texture; width: number; height: number } = this.frame;
    this.bloom.forEach((level, index) => {
      down.uniforms.uFrom.value = source.texture;
      down.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
      down.uniforms.uFirst.value = index === 0 ? 1 : 0;
      this.draw(down, level);
      source = level;
    });
    for (let index = LEVELS - 2; index >= 0; index -= 1) {
      up.uniforms.uFrom.value = source.texture;
      up.uniforms.uUnder.value = this.bloom[index].texture;
      up.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
      this.draw(up, this.rise[index]);
      source = this.rise[index];
    }
  }

  private draw(pass: Pass, target: WebGLRenderTarget | null) {
    this.quad.material = pass;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.lens);
  }
}
