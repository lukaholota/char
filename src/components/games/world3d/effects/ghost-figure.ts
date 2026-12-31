import { Color, CustomBlending, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type IUniform, type Object3D, type WebGLRenderer } from "three";
import type { DoubleStep, EffectPalette } from "@/rules/world3d/spells/effect-steps";
import { DEPTH_ORDER, DoubleFigure } from "./double-figure";
import { GLOW_PARS } from "./scene-depth";

const UP = new Vector3(0, 1, 0);
/// Півсторони картини в зростах постаті: місце для зброї, здійнятих рук і диму.
const ROOM = 0.85;
const LEAN = 0.55;
const SPIRITS = { soul: [1, 0, 0], echo: [0, 1, 0], ancestor: [0, 0, 1] } as const;
export type GhostStand = { foot: Vector3; height: number; along: Vector3; trail: Vector3 };
type GhostTools = { renderer: WebGLRenderer; camera: PerspectiveCamera; isLight: boolean };

export const findSpirit = ({ spirit, motion }: Pick<DoubleStep, "spirit" | "motion">) => spirit ?? (motion === "loom" ? "ancestor" : "soul");

/// Постать знімається обрисом у маленьку картину, а в сцені стоїть один аркуш диму: ні складок, ні зворотного боку крізь нього не видно.
export class GhostFigure {
  readonly root: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly figure: DoubleFigure;
  private readonly studio = new Scene();
  private readonly lens = new PerspectiveCamera();
  private readonly picture: WebGLRenderTarget;
  private readonly uniforms;
  private isReady = false;

  constructor(body: Object3D, step: DoubleStep, palette: EffectPalette, seed: number, shared: Record<string, IUniform>, private readonly tools: GhostTools) {
    this.figure = new DoubleFigure(body, step, palette, seed, shared);
    this.studio.add(this.figure.root);
    const side = tools.isLight ? 192 : 320;
    this.picture = new WebGLRenderTarget(side, side, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.uniforms = {
      ...shared, uPicture: { value: this.picture.texture }, uSeen: { value: new Matrix4() }, uSpan: { value: new Vector2(0, 1) }, uTrail: { value: new Vector2() }, uSpirit: { value: new Vector3(...SPIRITS[findSpirit(step)]) },
      uShown: { value: 0 }, uGlow: { value: step.glow }, uSeed: { value: seed }, uCore: { value: new Color(palette.core) }, uBody: { value: new Color(palette.body) },
    };
    this.root = createSheet(this.uniforms);
    Object.assign(this.root, { renderOrder: DEPTH_ORDER, matrixAutoUpdate: false, frustumCulled: false, visible: false });
    void tools.renderer.compileAsync(this.studio, this.lens).then(() => { this.isReady = true; });
  }

  show(shift: Matrix4, { foot, height, along, trail }: GhostStand, shown: number, now: number) {
    this.uniforms.uShown.value = shown;
    this.root.visible = shown > 0 && this.isReady;
    if (shown <= 0) return;
    this.figure.show(shift, [foot.x, foot.y, foot.z], height, shown, now);
    const middle = foot.clone().addScaledVector(along, height / 2);
    this.aimLens(middle, height, along);
    const find = (at: Vector3) => at.clone().applyMatrix4(this.uniforms.uSeen.value).multiplyScalar(0.5).addScalar(0.5);
    const [low, high, centre, behind] = [foot, foot.clone().addScaledVector(along, height), middle, middle.clone().add(trail)].map(find);
    this.uniforms.uSpan.value.set(low.y, high.y);
    this.uniforms.uTrail.value.set(behind.x - centre.x, behind.y - centre.y);
    this.placeSheet(foot, height, along, trail.length());
    if (this.isReady) this.takePicture();
  }

  dispose() {
    this.root.removeFromParent();
    this.root.geometry.dispose();
    this.root.material.dispose();
    this.figure.dispose();
    this.picture.dispose();
  }

  private aimLens(middle: Vector3, height: number, along: Vector3) {
    const { lens, tools: { camera } } = this, far = Math.max(0.5, camera.position.distanceTo(middle)), room = height * ROOM;
    lens.position.copy(camera.position);
    lens.up.copy(along);
    lens.lookAt(middle);
    Object.assign(lens, { fov: MathUtils.radToDeg(2 * Math.atan(room / far)), near: Math.max(0.05, far - room * 2), far: far + room * 2 });
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    this.uniforms.uSeen.value.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse);
  }

  /// Аркуш стоїть там, де й постать, тож герой затуляє його по-справжньому; згори він відхиляється, щоб не стати ребром.
  private placeSheet(foot: Vector3, height: number, along: Vector3, trail: number) {
    const eye = this.tools.camera.position.clone().sub(foot).normalize();
    const face = eye.clone().lerp(UP, 1 - Math.abs(along.y)).normalize();
    const rise = along.clone().addScaledVector(eye.clone().setY(0), -LEAN * Math.max(0, eye.y) * Math.abs(along.y)).normalize();
    const side = rise.clone().cross(face).normalize();
    const [wide, tall] = [height * ROOM * 2 + trail * 2, height * ROOM * 2.6];
    const middle = foot.clone().addScaledVector(rise, height * 0.55).addScaledVector(UP, 0.05 * (1 - Math.abs(along.y)));
    this.root.matrix.makeBasis(side.multiplyScalar(wide), rise.multiplyScalar(tall), face).setPosition(middle);
    this.root.matrixWorldNeedsUpdate = true;
  }

  private takePicture() {
    const { renderer } = this.tools, before = renderer.getRenderTarget(), color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.picture);
    renderer.setClearColor(0x000000, 0);
    renderer.render(this.studio, this.lens);
    renderer.setRenderTarget(before);
    renderer.setClearColor(color, alpha);
  }
}

const createSheet = (uniforms: Record<string, IUniform>) => new Mesh(new PlaneGeometry(), new ShaderMaterial({ uniforms, vertexShader: SHEET_VERTEX, fragmentShader: SHEET_FRAGMENT, transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }));

/// Порожній аркуш, щоб програма зібралася ще до першого привида.
export const createGhostSample = (shared: Record<string, IUniform>) => Object.assign(createSheet({
  ...shared, uPicture: { value: null }, uSeen: { value: new Matrix4() }, uSpan: { value: new Vector2(0, 1) }, uTrail: { value: new Vector2() }, uSpirit: { value: new Vector3() }, uShown: { value: 0 }, uGlow: { value: 0 }, uSeed: { value: 0 }, uCore: { value: new Color() }, uBody: { value: new Color() },
}), { visible: false, frustumCulled: false });

const SHEET_VERTEX = /* glsl */ `varying vec3 vSpot; void main(){ vec4 world=modelMatrix*vec4(position,1.); vSpot=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`;

/// У картині r — нахил поверхні до ока, g — світло на ній, a — обрис. Розмиті рівні картини кажуть, як глибоко точка всередині обрису.
const SHEET_FRAGMENT = /* glsl */ `precision highp sampler3D;
uniform sampler2D uPicture; uniform sampler3D uNoise; uniform mat4 uSeen; uniform vec2 uSpan,uTrail; uniform vec3 uSpirit,uCore,uBody; uniform float uShown,uGlow,uSeed,uNow,uFlow,uDaylight; varying vec3 vSpot;
${GLOW_PARS}
float tall,upward,time,loose;
vec4 look(vec2 at,float level){ vec2 off=abs(at-.5); return max(off.x,off.y)>.498?vec4(0.):textureLod(uPicture,at,level); }
float findSmoke(vec2 at){ vec2 p=(at-vec2(.5,uSpan.x))/tall; return texture(uNoise,vec3(p*vec2(1.1,.8)-vec2(0.,time*.11),uSeed+time*.03)).r*.62+texture(uNoise,vec3(p*vec2(3.1,2.1)-vec2(0.,time*.2),uSeed*2.+.4)).g*.38; }
/// Світло живе на краю обрису й спадає всередину: x — яскравість, y — чи край дивиться вгору до світла. Затінений край тонший, тож обрис не читається контуром.
vec2 findEdge(vec2 at,float level){
  float whole=look(at,level).a; if(whole<.01) return vec2(0.);
  float near=0., wide=0.; vec2 inward=vec2(0.);
  for(int k=0;k<6;k++){ float turn=float(k)*1.0472+.4; vec2 way=vec2(cos(turn),sin(turn)); near+=look(at+way*tall*.013,level+.7).a; float far=look(at+way*tall*.065,level+2.5).a; wide+=far; inward+=way*far; }
  float lit=smoothstep(-.75,.8,dot(-inward/max(length(inward),.05),vec2(-.5,.866)));
  return vec2(whole*(.62*pow(clamp(2.*(1.-near/6.),0.,1.),1.4)*mix(.25,1.15,lit)+.38*clamp(1.6*(1.-wide/6.),0.,1.)*mix(.5,1.,lit)),lit);
}
void main(){
  vec4 seen=uSeen*vec4(vSpot,1.); vec2 at=seen.xy/seen.w*.5+.5; tall=max(uSpan.y-uSpan.x,.05); upward=(at.y-uSpan.x)/tall; time=uNow*uFlow+uSeed*7.;
  float smoke=findSmoke(at), fine=findSmoke(at*2.3+.37), gone=1.-uShown;
  float legs=smoothstep(mix(.48,.24,uSpirit.z),-.08*uSpirit.z,upward)*mix(.85,.6,uSpirit.y);
  loose=clamp(legs+gone*1.2,0.,1.4);
  /// Що слабше тримається, то далі дим відносить від обрису.
  vec2 bend=(vec2(smoke,fine)-.5)*tall*(.012+.24*loose), spot=at+bend-vec2(0.,gone*.12*tall);
  float level=.3+2.2*loose+uSpirit.z*.4;
  vec2 rim=findEdge(spot,level); float edge=rim.x*(1.-.65*smoothstep(.1,.8,loose)); vec4 inside=look(spot,level+.4);
  float hint=inside.a*(.04+smoothstep(.35,.8,upward)*(.34*inside.g*inside.g+.3*pow(clamp(1.-inside.r/max(inside.a,.05),0.,1.),2.)))*mix(1.,.7,uSpirit.y)*(1.+.5*uSpirit.z);
  float wisps=0.;
  for(int k=1;k<=5;k++){ float far=float(k); vec2 sway=vec2((smoke-.5)*.1*far+sin(upward*7.-time*.9+far*1.7)*.012*far,-.05*far)*tall; wisps+=look(at+sway,2.+far*.35).a*(1.-far/6.5); wisps+=look(at+vec2(sway.x*1.6,.065*far*tall),2.4+far*.4).a*(1.-far/6.5)*legs*1.3; }
  float strands=smoothstep(.46,.72,smoke*.55+fine*.5);
  wisps*=.26*strands*(1.-.75*inside.a)*(uSpirit.x*1.25+uSpirit.y*.25+uSpirit.z*.8);
  float echo=0.;
  if(uSpirit.y>.5&&length(uTrail)>.004){
    for(int k=1;k<=3;k++){ float far=float(k)/3.; echo+=findEdge(at-uTrail*far+bend*(1.+far),level+.5+far).x*(.8-.5*far); }
    float smear=0.; for(int k=0;k<9;k++){ float far=(float(k)+.5)/9.; smear+=look(at-uTrail*far*1.15+bend,2.6).a*(1.-far); }
    echo+=smear/9.*.42*smoothstep(.3,.75,smoke*.6+fine*.4);
    echo*=1.-.7*inside.a;
  }
  float hold=loose+.3*(1.-rim.y), held=smoothstep(hold-.42,hold+.16,smoke*.75+fine*.25+.12), breath=mix(.62,1.12,smoothstep(.3,.7,smoke));
  float matter=(edge+hint)*held*breath+(wisps+echo*mix(1.,held,.6))*smoothstep(1.25,.5,gone+legs*.4);
  matter*=smoothstep(0.,.12,uShown)*smoothstep(-.06,.05,upward)*mix(1.,.75,uSpirit.y);
  if(matter<.004) discard;
  vec3 pale=mix(uBody,uCore,clamp(edge*.75,0.,1.)); pale=mix(vec3(dot(pale,vec3(.3,.59,.11))),pale,mix(.85,.6,uSpirit.x));
  float cover=clamp(matter*mix(.5,.72,uSpirit.x),0.,.85);
  gl_FragColor=vec4(liftGlow(pale*matter*(.42+.7*uGlow)*(1.+.35*uDaylight)),cover);
}`;
