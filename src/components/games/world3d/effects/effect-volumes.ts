import { AddEquation, BackSide, Color, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, Vector3, Vector4, type Data3DTexture, type DataTexture } from "three";
import type { EffectPalette, VolumeLook } from "@/rules/world3d/spells/effect-steps";
import { READ_REACH } from "../spell-field";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import { LAYER_PARS } from "./cloud-layer";
import { READ_FRONT, type EffectClock } from "./effect-clock";
import { READ_FUNNEL } from "./funnel-path";
import { createBodiesUniform, READ_BODIES, writeBodies } from "./near-bodies";
import { DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const LOOKS: readonly VolumeLook[] = ["funnel", "gas", "shaft"];
const CAPACITY: Readonly<Record<VolumeLook, number>> = { funnel: 3, gas: 2, shaft: 4 };
const STEPS: Readonly<Record<VolumeLook, { high: number; light: number }>> = { funnel: { high: 44, light: 26 }, gas: { high: 40, light: 26 }, shaft: { high: 26, light: 18 } };
/// Наскільки тіло виходить за свій радіус: пил біля ступні лійки, рваний край газу.
const SPILL: Readonly<Record<VolumeLook, number>> = { funnel: 1.35, gas: 1.12, shaft: 1.04 };

/// at — місце на підлозі; axis — куди від нього тягнеться тіло; narrows — частка радіуса вгорі стовпа світла.
export type VolumeShot = { look: VolumeLook; at: Vector3; axis: Vector3; radius: number; tall: number; lean: number; narrows: number; swirl: number; strength: number; glow: number; reach: DataTexture; palette: EffectPalette; bornAt: number; lasts: number; opens: number; seed: number };

/// Вітер, важкий газ і стовп світла: кожне тіло має власну програму, а малює їх той самий шар, що й хмари.
export class EffectVolumes {
  readonly meshes: Mesh<SphereGeometry, ShaderMaterial>[];
  readonly groups: Mesh[][];
  private readonly geometry = new SphereGeometry(1, 20, 14);
  owner = 0;

  constructor(shared: SharedUniforms, private readonly clock: EffectClock, private readonly depth: SceneDepth, noise: Data3DTexture, { isLight, isCalm }: { isLight: boolean; isCalm: boolean }) {
    const sample = { ...shared, ...depth.uniforms, uLayerLens: depth.layer.uniforms.uLayerLens, uNow: clock.now, uNoise: { value: noise } };
    const groups = LOOKS.map((look) => Array.from({ length: CAPACITY[look] }, () => {
      const material = new ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, side: BackSide,
        blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        defines: { STEPS: STEPS[look][isLight ? "light" : "high"], FLOW: isCalm ? "0." : "1.", SPILL: SPILL[look].toFixed(2), [look.toUpperCase()]: 1 },
        uniforms: { ...sample, uTimes: { value: new Vector4() }, uPlace: { value: new Vector4() }, uAxis: { value: new Vector4() }, uShape: { value: new Vector4() }, uBound: { value: new Vector4() }, uBodies: createBodiesUniform(), uReach: { value: null }, uGlow: { value: 0 }, uCore: { value: new Color() }, uBody: { value: new Color() }, uEdge: { value: new Color() }, uDark: { value: new Color() } },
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

  show(shot: VolumeShot) {
    const places = this.meshes.filter(({ name }) => name === shot.look);
    const mesh = places.find(({ visible }) => !visible) ?? places.reduce((oldest, other) => (other.userData.until < oldest.userData.until ? other : oldest));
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
    ([["uCore", "core"], ["uBody", "body"], ["uEdge", "edge"], ["uDark", "dark"]] as const).forEach(([name, tone]) => uniforms[name].value.set(shot.palette[tone]));
    Object.assign(mesh.userData, { until: shot.bornAt + shot.lasts, owner: this.owner });
    mesh.visible = true;
  }

  coat(figures: Parameters<typeof writeBodies>[2]) {
    for (const mesh of this.meshes) if (mesh.visible) writeBodies(mesh.material.uniforms.uBodies.value, mesh.position, figures);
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
uniform float uNow,uDaylight,uGlow; uniform highp sampler3D uNoise; uniform vec4 uTimes,uPlace,uAxis,uShape,uBound; uniform highp sampler2D uReach; uniform vec3 uCore,uBody,uEdge,uDark;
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
  gas: /* glsl */ `
float high, under;
vec3 findGasNoise(vec3 o){ float turn=uShape.z*flow*.16; vec3 q=vec3(turnBy(o.xz,turn),0.).xzy; q.y=o.y*2.3; return q; }
/// Стеля хмари — купчасті горби, що нижчають до краю: газ важкий і розповзається ногою вперед.
float findGas(vec3 o){
  float far=length(o.xz); vec3 q=findGasNoise(o); vec2 broad=readNoise(vec3(q.x*.17,uTimes.w+flow*.012,q.z*.17)); vec2 hill=readNoise(vec3(q.x*.42,uTimes.w*2.+flow*.03,q.z*.42));
  float front=uPlace.w*open*(.7+.62*(broad.x-.18)+.24*(hill.y-.45)); float inside=front-far; if(inside<-.25*uPlace.w) return -(-inside-.2*uPlace.w); float deep=inside/(uPlace.w*.62);
  float top=uShape.x*mix(.16,1.,sqrt(clamp(deep,0.,1.)))*(.38+1.15*(hill.x*.65+broad.y*.35))*mix(.6,1.,open); high=max(o.y,0.)/top; if(high>1.25||o.y<-.4) return -max((high-1.25)*top*.6,.06);
  vec3 lap=q*.3+uTimes.w; lap.y-=flow*.035; vec2 bulge=readNoise(lap); vec2 curl=readNoise(q*.72+vec3(bulge.y*.35,-flow*.07,uTimes.w)); float fine=stride<.3?readNoise(q*2.6+vec3(0.,-flow*.12,curl.x*.3)).y:.45;
  float cover=smoothstep(-.12,.4,deep)*(1.-smoothstep(.35,1.12,high))*(1.-gone*.75); float body=(bulge.x*.7+curl.x*.3-mix(.76,.31,cover))/.26; body-=(1.-clamp(body*.5,0.,1.))*(fine*1.2+curl.y*.45-.42);
  return clamp(body,0.,1.)*(1.-gone);
}
float sampleBody(vec3 o){ float dense=findGas(o); if(dense<=0.) return dense; return dense*mix(.22,1.,findRoom(uPlace.xyz+o)); }
vec3 paintBody(vec3 o, float dense){
  float here=high, ahead=max(findGas(o+key*.34),0.); float shade=exp(-ahead*1.7-(1.-clamp(here,0.,1.))*.7); float low=smoothstep(0.,.8,here);
  vec3 tone=mix(uDark,mix(uEdge,uBody,smoothstep(.25,.8,shade)),mix(.6,1.,shade)*mix(.75,1.,low)); tone=mix(tone,uCore,smoothstep(.6,.98,shade)*.45);
  return tone*(sky*mix(.62,1.,low)*mix(.75,1.08,shade)+beam*shade)+uBody*uGlow*shade*.5; }
const float THICK=4.2, MOST_ON_BODY=.5;`,
  shaft: /* glsl */ `
float ray2, core2, edge2;
float sampleBody(vec3 o){
  float along=dot(o,uAxis.xyz); if(along<-.1||along>uShape.x) return -.3; float fall=uShape.x*(1.-open); if(along<fall) return -max(fall-along,.1); vec3 off=o-uAxis.xyz*along; float wide=uPlace.w*mix(1.,uShape.y,along/uShape.x); float r=length(off)/wide; if(r>1.03) return -max((r-1.03)*wide,.05);
  /// Промені сходяться вгорі, тож шум береться в частках радіуса, а вздовж осі майже не міняється.
  vec3 q=off/wide*uPlace.w; vec2 broad=readNoise(q*.3+uAxis.xyz*(along*.02+flow*.012)+uTimes.w); vec2 fine=readNoise(q*.95+uAxis.xyz*(along*.035-flow*.025)+uTimes.w*2.);
  ray2=smoothstep(.41,.66,broad.x*.5+fine.x*.5); edge2=smoothstep(.84,.98,r); core2=exp(-r*r*3.); float dust=smoothstep(.45,.8,readNoise(o*.55+vec3(flow*.02,flow*.05,0.)).x);
  return (.02+1.9*ray2*ray2+.4*edge2*(.3+ray2)+.16*core2)*(1.+.9*dust)*smoothstep(1.03,.95,r)*(1.-smoothstep(.55,1.,along/uShape.x))*(1.+1.6*exp(-along*3.))*(1.-gone);
}
vec3 paintBody(vec3 o, float dense){ return mix(mix(uEdge,uBody,.35+.5*ray2),uCore,clamp(ray2*ray2*.5+core2*.35,0.,.75)); }
const float THICK=.3, MOST_ON_BODY=1.;`,
};

const MARCH = /* glsl */ `
void main(){
  age=uNow-uTimes.x; flow=age*FLOW; life=age/uTimes.y; if(age<0.||life>1.) discard; open=findFront(age/uTimes.z); gone=smoothstep(1.-min(.32,1.3/uTimes.y),1.,life);
  vec3 ray=normalize(vWorld-cameraPosition); vec3 back=cameraPosition-uBound.xyz; float b=dot(back,ray); float h=b*b-dot(back,back)+uBound.w*uBound.w; if(h<=0.) discard; h=sqrt(h);
  float sceneWay=findSceneWay(ray,findLayerPixel(floor(gl_FragCoord.xy))), near=max(-b-h,0.), limit=min(-b+h,sceneWay);
  vec3 off=cameraPosition-uPlace.xyz; off-=uAxis.xyz*dot(off,uAxis.xyz); vec3 across=ray-uAxis.xyz*dot(ray,uAxis.xyz); float qa=max(dot(across,across),1e-5), qb=dot(off,across), cut=qb*qb-qa*(dot(off,off)-uAxis.w*uAxis.w); if(cut<=0.) discard; cut=sqrt(cut); near=max(near,(-qb-cut)/qa); limit=min(limit,(-qb+cut)/qa); if(limit<=near) discard;
  stride=max((limit-near)/float(STEPS),.05); float way=near+stride*ditherNoise(gl_FragCoord.xy+5.588238*mod(floor(uNow*60.),64.)); vec3 color=vec3(0.); float clear=1.;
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
  float held=1.-clear; if(held<.004) discard;
#ifdef SHAFT
  /// Світло додається, а не застилає: стеля яскравості не дає сцені вибілитися.
  color*=.6; held*=.12;
#else
  if(sceneWay<-b+h){ float most=mix(1.,MOST_ON_BODY,findBody(cameraPosition+ray*sceneWay)); if(held>most){ color*=most/held; held=most; } }
#endif
  gl_FragColor=vec4(liftGlow(color),held);
}`;
