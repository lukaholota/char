import { AddEquation, BackSide, Color, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, Vector3, Vector4, type Data3DTexture, type DataTexture } from "three";
import type { EffectPalette, GasForm, LightForm, VolumeLook } from "@/rules/world3d/spells/effect-steps";
import { READ_REACH } from "../spell-field";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import { LAYER_PARS } from "./cloud-layer";
import { READ_FRONT, type EffectClock } from "./effect-clock";
import { READ_FUNNEL } from "./funnel-path";
import { GAS } from "./gas-forms";
import { LIGHT } from "./light-forms";
import { NOTHING_KEPT, paceMeshes, shiftMeshes, type Kept, type Pace } from "./held-life";
import { createBodiesUniform, READ_BODIES, writeBodies } from "./near-bodies";
import { DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const LOOKS: readonly VolumeLook[] = ["funnel", "gas", "shaft"];
const CAPACITY: Readonly<Record<VolumeLook, number>> = { funnel: 5, gas: 6, shaft: 6 };
/// За стільки тіло тане наприкінці; те саме число в шейдері.
const FADE_SECONDS = 1.3;
/// Порядок збігається з номерами норовів у шейдерах gas-forms.ts і light-forms.ts.
const GAS_FORMS: readonly GasForm[] = ["heap", "bank", "seethe", "steam", "boil", "shroud", "draft", "surge", "creep", "window"];
const LIGHT_FORMS: readonly LightForm[] = ["beam", "storm", "triad", "well", "ray"];
const FORMS: Readonly<Record<VolumeLook, readonly string[]>> = { funnel: [], gas: GAS_FORMS, shaft: LIGHT_FORMS };
const STEPS: Readonly<Record<VolumeLook, { high: number; light: number }>> = { funnel: { high: 44, light: 26 }, gas: { high: 64, light: 30 }, shaft: { high: 26, light: 18 } };
/// Наскільки тіло виходить за свій радіус: пил біля ступні лійки, рваний край газу.
const SPILL: Readonly<Record<VolumeLook, number>> = { funnel: 1.35, gas: 1.12, shaft: 1.04 };

/// at — місце на підлозі; axis — куди від нього тягнеться тіло; way — куди дме вздовж землі, для creep — увесь шлях у метрах; narrows — частка радіуса вгорі стовпа світла.
export type VolumeShot = { look: VolumeLook; form?: GasForm | LightForm; way: Vector3; at: Vector3; axis: Vector3; radius: number; tall: number; lean: number; narrows: number; swirl: number; strength: number; glow: number; reach: DataTexture; palette: EffectPalette; bornAt: number; lasts: number; opens: number; seed: number };

/// Вітер, важкий газ і стовп світла: кожне тіло має власну програму, а малює їх той самий шар, що й хмари.
export class EffectVolumes {
  readonly meshes: Mesh<SphereGeometry, ShaderMaterial>[];
  readonly groups: Mesh[][];
  private readonly geometry = new SphereGeometry(1, 20, 14);
  owner = 0;
  kept: Kept = NOTHING_KEPT;

  constructor(shared: SharedUniforms, private readonly clock: EffectClock, private readonly depth: SceneDepth, noise: Data3DTexture, { isLight, isCalm }: { isLight: boolean; isCalm: boolean }) {
    const sample = { ...shared, ...depth.uniforms, uLayerLens: depth.layer.uniforms.uLayerLens, uNow: clock.now, uNoise: { value: noise } };
    const groups = LOOKS.map((look) => Array.from({ length: CAPACITY[look] }, () => {
      const material = new ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, side: BackSide,
        blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        defines: { STEPS: STEPS[look][isLight ? "light" : "high"], FLOW: isCalm ? "0." : "1.", SPILL: SPILL[look].toFixed(2), [look.toUpperCase()]: 1 },
        uniforms: { ...sample, uTimes: { value: new Vector4() }, uPlace: { value: new Vector4() }, uAxis: { value: new Vector4() }, uShape: { value: new Vector4() }, uBound: { value: new Vector4() }, uBodies: createBodiesUniform(), uReach: { value: null }, uGlow: { value: 0 }, uForm: { value: 0 }, uWay: { value: new Vector3() }, uCore: { value: new Color() }, uBody: { value: new Color() }, uEdge: { value: new Color() }, uDark: { value: new Color() } },
        vertexShader: VERTEX, fragmentShader: `${PARS}${BODIES[look]}${MARCH}`,
      });
      const mesh = new Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 30;
      mesh.name = look;
      return mesh;
    }));
    this.groups = groups;
    this.meshes = groups.flat();
    depth.layer.add(this.meshes);
  }

  /// Повертає, чим пересунути тіло слідом за рукою; коли місце вже зайняв інший показ, рух його не чіпає.
  show(shot: VolumeShot): (at: Vector3) => void {
    const places = this.meshes.filter(({ name }) => name === shot.look);
    const mesh = places.find(({ visible }) => !visible) ?? places.filter(({ userData }) => !this.kept.has(userData.owner)).sort((left, right) => left.userData.until - right.userData.until)[0] ?? places[0];
    const { uniforms } = mesh.material;
    const wide = shot.radius * SPILL[shot.look] + shot.lean * 1.4;
    const bound = Math.hypot(shot.tall / 2, wide);
    mesh.position.copy(shot.at).addScaledVector(shot.axis, shot.tall / 2);
    mesh.scale.setScalar(bound * 1.03);
    uniforms.uTimes.value.set(shot.bornAt, shot.lasts, shot.opens, shot.seed);
    uniforms.uPlace.value.set(...shot.at.toArray(), shot.radius);
    uniforms.uAxis.value.set(...shot.axis.toArray(), wide);
    uniforms.uShape.value.set(shot.tall, shot.look === "shaft" ? shot.narrows : shot.lean, shot.swirl, shot.strength);
    uniforms.uBound.value.set(...mesh.position.toArray(), bound);
    uniforms.uReach.value = shot.reach;
    uniforms.uGlow.value = shot.glow;
    uniforms.uForm.value = Math.max(0, FORMS[shot.look].indexOf(shot.form ?? ""));
    uniforms.uWay.value.copy(shot.way);
    ([["uCore", "core"], ["uBody", "body"], ["uEdge", "edge"], ["uDark", "dark"]] as const).forEach(([name, tone]) => uniforms[name].value.set(shot.palette[tone]));
    Object.assign(mesh.userData, { until: shot.bornAt + shot.lasts, owner: this.owner, isHeld: false });
    mesh.visible = true;
    const shown = (mesh.userData.shown ?? 0) + 1;
    mesh.userData.shown = shown;
    return (at) => {
      if (mesh.userData.shown !== shown) return;
      mesh.position.copy(at).addScaledVector(shot.axis, shot.tall / 2);
      uniforms.uPlace.value.set(...at.toArray(), shot.radius);
      uniforms.uBound.value.set(...mesh.position.toArray(), bound);
    };
  }

  coat(figures: Parameters<typeof writeBodies>[2]) {
    for (const mesh of this.meshes) if (mesh.visible) writeBodies(mesh.material.uniforms.uBodies.value, mesh.position, figures);
  }

  shift(owner: number, way: Vector3) {
    shiftMeshes(this.meshes, owner, way);
  }

  pace(owner: number, pace: Pace) {
    paceMeshes(this.meshes, owner, pace, FADE_SECONDS);
  }

  erase(owner: number) {
    this.meshes.forEach((mesh) => { if (mesh.userData.owner === owner) mesh.visible = false; });
  }

  update() {
    for (const mesh of this.meshes) if (mesh.visible && mesh.userData.until < this.clock.now.value) mesh.visible = false;
  }

  clear() {
    this.meshes.forEach((mesh) => { mesh.visible = false; });
  }

  dispose() {
    this.depth.layer.remove(this.meshes);
    this.meshes.forEach((mesh) => mesh.material.dispose());
    this.geometry.dispose();
  }
}

const VERTEX = /* glsl */ `${COMMON_PARS} uniform vec4 uPlace,uAxis,uShape; varying vec3 vWorld; varying vec4 vLit;
void main(){ vWorld=(modelMatrix*vec4(position,1.)).xyz; vLit=readLight(uPlace.xyz+uAxis.xyz*min(uShape.x*.4,1.2)); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const PARS = /* glsl */ `${COMMON_PARS}${DEPTH_PARS}${LAYER_PARS}${READ_REACH}${READ_FRONT}${READ_BODIES}${READ_FUNNEL}
uniform float uNow,uDaylight,uGlow; uniform highp sampler3D uNoise; uniform vec4 uTimes,uPlace,uAxis,uShape,uBound; uniform highp sampler2D uReach; uniform int uForm; uniform vec3 uWay,uCore,uBody,uEdge,uDark;
varying vec3 vWorld; varying vec4 vLit; ${GLOW_PARS}
float age, flow, life, open, gone, stride; vec3 sky, beam, key;
vec2 readNoise(vec3 p){ return texture(uNoise,p).rg; }
vec2 turnBy(vec2 p, float turn){ float c=cos(turn), s=sin(turn); return vec2(p.x*c-p.y*s,p.x*s+p.y*c); }
/// Довкола постаті речовина рідша, щоб фігурка лишалася читабельною.
float findRoom(vec3 p){ float room=1.; for(int i=0;i<8;i++){ vec4 body=uBodies[i]; if(body.w<=0.) continue; vec3 o=p-body.xyz; room=min(room,smoothstep(.18,.62,length(vec2(length(o.xz),max(o.y-body.w,0.)))/body.w)); } return room; }
`;

/// Кожне тіло відповідає на два питання: скільки речовини в точці (від'ємне — метри до неї) і якої вона барви.
const BODIES: Readonly<Record<VolumeLook, string>> = {
  funnel: /* glsl */ `
float streak, share, side, high, skirt;
float sampleBody(vec3 o){
  float tall=uShape.x*mix(.22,1.,open); high=o.y/tall; if(high>1.08||o.y<-.25) return -.3; float up=max(high,0.);
  vec2 p=o.xz-findFunnelAxis(up,age*FLOW,uShape.y,uPlace.xyz); float r=length(p), reach=uPlace.w*mix(.45,1.,open); float girth=reach*findFunnelGirth(up); share=r/girth;
  float dusty=exp(-max(o.y,0.)*3.4)*(1.-smoothstep(.25,.85,r/reach)); if(share>1.45&&dusty<.02) return -max((share-1.45)*girth*.6,.05);
  float pace=flow*uShape.z; vec2 around=p/max(r,.01); float theta=atan(p.y,p.x)/6.2831853;
  /// Три шари крутяться кожен зі своєю швидкістю: внутрішній найшвидший, зовнішній тягнеться клаптями.
  vec2 fast=turnBy(around,pace*3.6)*.42, slow=turnBy(around,pace*1.5)*.34; float climb=o.y*.62-pace*.12;
  vec2 inner=readNoise(vec3(fast.x,climb+theta+pace*.573,fast.y)+vec3(0.,share*.25,uTimes.w)); vec2 outer=readNoise(vec3(slow.x+.37,o.y*.34+theta+pace*.239-pace*.05,slow.y)+vec3(uTimes.w,share*.3,0.)); vec2 clump=readNoise(vec3(turnBy(p,pace*1.1)*.3,o.y*.22-pace*.1).xzy+uTimes.w*3.);
  float fine=stride<.34?readNoise(vec3(fast.x*2.3,climb*3.1+theta*2.+pace*1.146,fast.y*2.3)).y:.45;
  streak=mix(inner.x,outer.x,smoothstep(.45,1.,share))*.62+fine*.4; float torn=(clump.x-.48)*.6+(outer.y-.45)*.5; float rim=share-torn*mix(.35,1.,up);
  float wall=smoothstep(.12,.68,share)*(1.-smoothstep(.72,1.08,rim))*(1.-smoothstep(.62,1.02,high+(clump.y-.45)*.7+gone*.6));
  float body=wall*(.04+1.5*smoothstep(.4,.72,streak+(clump.x-.48)*.2)); skirt=dusty*smoothstep(.3,.75,clump.x*.6+outer.y*.55)*smoothstep(-.25,.02,o.y);
  side=dot(around,key.xz); return (body*mix(1.5,.75,up)+skirt*.9)*(1.-gone)*mix(.45,1.,findRoom(uPlace.xyz+o));
}
vec3 paintBody(vec3 o, float dense){
  float lit=clamp(.42+.5*side*smoothstep(.2,.8,share)+.28*(high-.35),0.,1.); float grain=smoothstep(.36,.72,streak); vec3 tone=mix(mix(uDark,uEdge,.3+.7*grain),uBody,smoothstep(.15,.85,grain*.75+lit*.35)); tone=mix(tone,uCore,smoothstep(.72,1.1,grain*.7+lit*.5)*.6); tone=mix(tone,mix(uEdge,uBody,.4),clamp(skirt/max(dense,.01),0.,1.)*.6);
  vec3 seen=tone*(sky*mix(.45,1.05,lit)+beam*lit*lit); if(uGlow<=0.) return seen; float heat=grain*1.1+(1.-share)*.5-high*.35; return mix(seen,mix(mix(uEdge*.8,uBody*1.5,smoothstep(.15,.6,heat)),uCore*2.2,smoothstep(.7,1.15,heat)),uGlow); }
const float THICK=2.2, MOST_ON_BODY=.55;`,
  gas: GAS,
  shaft: LIGHT,
};

const MARCH = /* glsl */ `
void main(){
  age=uNow-uTimes.x; flow=age*FLOW; life=age/uTimes.y; if(age<0.||life>1.) discard; open=findFront(age/uTimes.z); gone=smoothstep(1.-min(.32,1.3/uTimes.y),1.,life);
  vec3 ray=normalize(vWorld-cameraPosition); vec3 back=cameraPosition-uBound.xyz; float b=dot(back,ray); float h=b*b-dot(back,back)+uBound.w*uBound.w; if(h<=0.) discard; h=sqrt(h);
  float sceneWay=findSceneWay(ray,findLayerPixel(floor(gl_FragCoord.xy))), near=max(-b-h,0.), limit=min(-b+h,sceneWay);
  vec3 off=cameraPosition-uPlace.xyz; off-=uAxis.xyz*dot(off,uAxis.xyz); vec3 across=ray-uAxis.xyz*dot(ray,uAxis.xyz); float qa=max(dot(across,across),1e-5), qb=dot(off,across), cut=qb*qb-qa*(dot(off,off)-uAxis.w*uAxis.w); if(cut<=0.) discard; cut=sqrt(cut); near=max(near,(-qb-cut)/qa); limit=min(limit,(-qb+cut)/qa);
#ifdef GAS
  float rise=abs(ray.y)<1e-4?1e-4:ray.y; vec2 slab=(uPlace.y+vec2(-.4,uShape.x*1.7)-cameraPosition.y)/rise; near=max(near,min(slab.x,slab.y)); limit=min(limit,max(slab.x,slab.y));
#endif
  if(limit<=near) discard;
  stride=max((limit-near)/float(STEPS),.05); float way=near+stride*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+mod(floor(uNow*60.),64.))*43758.5453); vec3 color=vec3(0.); float clear=1.;
  key=normalize(uSunWay+vec3(0.,.55,0.)); sky=uFogNear*1.2*mix(.35,1.,vLit.a)+vLit.rgb*.95; beam=uFogSun*.55*vLit.a+uFogNear*.3*vLit.a+vLit.rgb*.45;
  for(int i=0;i<STEPS;i++){
    if(way>limit||clear<.02) break; vec3 o=cameraPosition+ray*way-uPlace.xyz; float dense=sampleBody(o);
    if(dense<=0.){ way+=max(stride,-dense*.7); continue; }
#ifdef GAS
    float far=length(o); dense*=smoothstep(-.02,.3,readReaches(uReach,o/max(far,.001)).g-far);
#endif
    dense*=mix(.35,1.,smoothstep(0.,.35,limit-way+.05))*smoothstep(.4,2.,way)*uShape.w; float cover=1.-exp(-dense*THICK*stride); if(cover>.002){ color+=clear*cover*paintBody(o,dense); clear*=1.-cover; }
    way+=stride;
  }
  float held=1.-clear;
#ifdef GAS
  /// У темряві й постаті темні: тінь лягає на саме тіло, хоч довкола нього й просвіт.
  if(uForm==5&&sceneWay<-b+h){ vec3 seen=cameraPosition+ray*sceneWay; held=max(held,MOST_ON_BODY*findBody(seen)*smoothstep(1.,.75,length(seen-uPlace.xyz)/(uPlace.w*mix(.3,1.,open)))*(1.-gone)); }
#endif
  if(held<.004) discard;
#ifdef SHAFT
  /// Світло додається, а не застилає: стеля яскравості не дає сцені вибілитися.
  color*=.6*(sceneWay<-b+h?mix(1.,.6,findBody(cameraPosition+ray*sceneWay)):1.); held*=.12;
#else
  if(sceneWay<-b+h){ float most=mix(1.,MOST_ON_BODY,findBody(cameraPosition+ray*sceneWay)); if(held>most){ color*=most/held; held=most; } }
#endif
  gl_FragColor=vec4(liftGlow(color),held);
}`;
