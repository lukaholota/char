import { AddEquation, BackSide, Color, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, Vector3, Vector4, type Data3DTexture, type DataTexture } from "three";
import type { CloudLook, EffectPalette } from "@/rules/world3d/spells/effect-steps";
import type { ZoneDrift } from "@/rules/world3d/spells/zone-looks";
import { findDirection, type SpellVolume } from "@/rules/world3d/volumes";
import { findFieldReach, findZoneBound, READ_REACH, READ_ZONE, createWallUniform, findWallHeight, writeZone } from "../spell-field";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import { LAYER_PARS } from "./cloud-layer";
import { CONE_FRONT, EDGE_SPILL, JET_FRONT, PALM_NARROW, PALM_PULL, PILLAR_EDGE, READ_EDGE, SOFT, VEIL_SHARE } from "./cloud-edge";
import { READ_FRONT, type EffectClock } from "./effect-clock";
import { createBodiesUniform, READ_BODIES, writeBodies } from "./near-bodies";
import { DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const LOOKS: readonly CloudLook[] = ["fire", "frost", "mist", "glow", "murk", "jet", "pillar", "blaze", "chill"];
const CAPACITY = 8;
const FOOT = 0.3048;

/// hold — де долоня відносно вершини зони: xyz — збоку від осі, w — уздовж неї.
export type CloudShot = { look: CloudLook; at: Vector3; volume: SpellVolume | null; meters: number; hold: Vector4 | null; reach: DataTexture; palette: EffectPalette; bornAt: number; lasts: number; opens: number; swirl: number; strength: number; seed: number; drift?: ZoneDrift; most?: number };

const STILL_WALL: ZoneDrift = { ahead: 0, up: 0.35 };
/// У смуги «вперед» — від заклинача, у стіни — уздовж першого її відтинка.
function findDrift({ volume, drift }: CloudShot): Vector3 {
  const { ahead, up } = drift ?? (volume?.shape === "wall" ? STILL_WALL : { ahead: 0, up: 0 });
  const points = volume?.points;
  const [x, , z] = points && points.length > 1 ? [points[1][0] - points[0][0], 0, points[1][2] - points[0][2]] : findDirection(volume?.yaw, 0);
  return new Vector3(x, 0, z).normalize().multiplyScalar(ahead).setY(up);
}

/// Рідкий рівний туман не має дрібних язиків: йому досить частини кроків.
const SMOOTH_LOOKS: readonly string[] = ["mist", "glow"];
const [THIN, THIN_SHARE] = [0.5, 0.75];

/// Обʼємний вогонь, дим, іній і туман: промінь іде крізь шум, а карта досяжності й глибина кадру обрізають його об стіни.
export class EffectClouds {
  readonly meshes: Mesh<SphereGeometry, ShaderMaterial>[];
  private readonly geometry = new SphereGeometry(1, 20, 14);
  owner = 0;
  private next = 0;
  private readonly most: number;

  constructor(shared: SharedUniforms, private readonly clock: EffectClock, private readonly depth: SceneDepth, noise: Data3DTexture, { isLight, isCalm }: { isLight: boolean; isCalm: boolean }, capacity = CAPACITY) {
    this.most = isLight ? 26 : 40;
    const sample = { ...shared, ...depth.uniforms, uLayerLens: depth.layer.uniforms.uLayerLens, uNow: clock.now, uNoise: { value: noise } };
    this.meshes = Array.from({ length: capacity }, () => {
      const material = new ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, side: BackSide,
        blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        defines: { STEPS: this.most, FLOW: isCalm ? "0." : "1.", LEAP: isLight ? "false" : "true" },
        uniforms: { ...sample, uTimes: { value: new Vector4() }, uPlace: { value: new Vector4() }, uAim: { value: new Vector4() }, uSide: { value: new Vector4() }, uDrift: { value: new Vector3() }, uZoneWall: createWallUniform(), uBodies: createBodiesUniform(), uZone: { value: 0 }, uSteps: { value: 0 }, uHold: { value: new Vector4() }, uBound: { value: new Vector4() }, uLook: { value: 0 }, uMost: { value: 1 }, uMix: { value: new Vector4() }, uReach: { value: null }, uCore: { value: new Color() }, uBody: { value: new Color() }, uEdge: { value: new Color() }, uDark: { value: new Color() } },
        vertexShader: VERTEX, fragmentShader: FRAGMENT,
      });
      const mesh = new Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 30;
      return mesh;
    });
    depth.layer.add(this.meshes);
  }

  show(shot: CloudShot) {
    const free = this.meshes.findIndex(({ visible }) => !visible);
    const index = free < 0 ? this.next : free;
    const mesh = this.meshes[index];
    this.next = (index + 1) % this.meshes.length;
    const { uniforms } = mesh.material;
    const size = shot.volume ? findFieldReach(shot.volume) : shot.meters;
    const { center, radius } = shot.volume ? findZoneBound(shot.volume) : { center: shot.at, radius: size };
    /// Стіна тонка й довга: язики міряються її висотою, а густина — товщиною.
    const [grain, depth] = shot.volume?.shape === "wall" ? [findWallHeight(shot.volume) * 0.6, (shot.volume.widthFeet ?? 1) * FOOT] : [size, size];
    if (shot.volume) writeZone(uniforms.uAim.value, uniforms.uSide.value, shot.volume, uniforms.uZoneWall.value);
    else uniforms.uAim.value.set(0, 0, 1, 0);
    uniforms.uTimes.value.set(shot.bornAt, shot.lasts, shot.opens, shot.seed);
    uniforms.uPlace.value.set(...shot.at.toArray(), size);
    uniforms.uZone.value = shot.volume ? shot.volume.sizeFeet * FOOT : size;
    if (shot.hold) uniforms.uHold.value.copy(shot.hold);
    else uniforms.uHold.value.set(0, 0, 0, 0);
    uniforms.uBound.value.set(...center.toArray(), radius * EDGE_SPILL);
    uniforms.uLook.value = LOOKS.indexOf(shot.look);
    uniforms.uMost.value = shot.most ?? 1;
    uniforms.uMix.value.set(shot.swirl, shot.strength, 0.17 * Math.min(7, Math.max(1, 6 / grain)), Math.min(9, Math.max(1, 6 / depth)));
    uniforms.uDrift.value.copy(findDrift(shot));
    uniforms.uReach.value = shot.reach;
    uniforms.uSteps.value = this.most * ((shot.look === "pillar" || (SMOOTH_LOOKS.includes(shot.look) && shot.strength <= THIN)) ? THIN_SHARE : 1);
    uniforms.uCore.value.set(shot.palette.core);
    uniforms.uBody.value.set(shot.palette.body);
    uniforms.uEdge.value.set(shot.palette.edge);
    uniforms.uDark.value.set(shot.palette.dark);
    mesh.position.copy(center);
    mesh.scale.setScalar(radius * EDGE_SPILL * 1.03);
    Object.assign(mesh.userData, { until: shot.bornAt + shot.lasts, reach: shot.reach, strength: shot.strength, owner: this.owner });
    mesh.visible = true;
  }

  /// Постать у вогні лишається темним силуетом.
  coat(figures: Parameters<typeof writeBodies>[2]) {
    for (const mesh of this.meshes) if (mesh.visible) writeBodies(mesh.material.uniforms.uBodies.value, mesh.position, figures);
  }

  /// Силою тривалої хмари керує сцена: вона густішає, стоїть і тане, доки її не сховають.
  hold(reach: DataTexture, amount: number) {
    this.meshes.forEach((mesh) => { if (mesh.userData.reach === reach) mesh.material.uniforms.uMix.value.y = mesh.userData.strength * amount; });
  }

  grip(reach: DataTexture, hold: Vector4) {
    this.meshes.forEach((mesh) => { if (mesh.userData.reach === reach) mesh.material.uniforms.uHold.value.copy(hold); });
  }

  move(reach: DataTexture, at: Vector3) {
    for (const mesh of this.meshes) {
      if (mesh.userData.reach !== reach) continue;
      const { uPlace, uBound } = mesh.material.uniforms;
      mesh.position.x += at.x - uPlace.value.x;
      mesh.position.y += at.y - uPlace.value.y;
      mesh.position.z += at.z - uPlace.value.z;
      uPlace.value.setX(at.x).setY(at.y).setZ(at.z);
      uBound.value.setX(mesh.position.x).setY(mesh.position.y).setZ(mesh.position.z);
    }
  }

  hide(reach: DataTexture) {
    this.meshes.forEach((mesh) => { if (mesh.userData.reach === reach) mesh.visible = false; });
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

const VERTEX = /* glsl */ `${COMMON_PARS} uniform vec4 uPlace; varying vec3 vWorld; varying vec4 vLit;
void main(){ vWorld=(modelMatrix*vec4(position,1.)).xyz; vLit=readLight(uPlace.xyz); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `${COMMON_PARS}${DEPTH_PARS}${LAYER_PARS}${READ_REACH}${READ_ZONE}${READ_FRONT}${READ_EDGE}${READ_BODIES}
uniform float uNow,uZone,uMost,uDaylight; uniform float uSteps; uniform highp sampler3D uNoise; uniform vec4 uHold,uTimes,uPlace,uAim,uSide,uBound,uMix; uniform vec3 uDrift; uniform int uLook; uniform highp sampler2D uReach; uniform vec3 uCore,uBody,uEdge,uDark;
varying vec3 vWorld; varying vec4 vLit; ${GLOW_PARS}
float age, flow, life, open, billow, stride, zone, wide; vec3 spot;
/// Поріг не різкіший за крок променя, інакше дрібний шум лягає сіткою.
float cutNoise(float from,float to,float value){ float blur=min(stride*.45,.16); return smoothstep(from-blur*.5,to+blur,value); }
vec2 readNoise(vec3 p){ return texture(uNoise,p).rg; }
vec3 turnAround(vec3 o, float turn){ float c=cos(turn), s=sin(turn); return vec3(o.x*c-o.z*s,o.y,o.x*s+o.z*c); }
/// Край кулі заданого заклинанням розміру. Клуб без зони шкоди (іскра на цілі) лишається меншим за свою мірку.
float findBallReach(vec3 spin){ return findBallEdge(readNoise(spin*.36-vec3(0.,flow*.07,0.)).x,readNoise(spin*.95).y,readNoise(spin*2.7-vec3(0.,flow*.4,0.)).x,age)*(uAim.w<.5?.84:1.); }
/// x — густина, y — жар, z — відстань до межі: порожнє місце проходимо великим кроком.
vec3 sampleFire(vec3 o, float far, vec3 way){
  float front=uPlace.w*open; if(far>front*1.06) return vec3(0.,0.,front*1.06-far);
  vec3 spin=turnAround(way,uMix.x*flow)+uTimes.w; float inside=front*findBallReach(spin)-far; if(inside<0.) return vec3(0.,0.,inside*.6);
  vec3 q=o*uMix.z/(.35+.65*open)+uTimes.w; q.y-=flow*.13; q=turnAround(q,uMix.x*flow*(1.-far/uPlace.w)); vec2 bulge=readNoise(q); vec2 lick=readNoise(q*2.6+vec3(0.,-flow*.3,bulge.x*.22)); billow=bulge.x*.54+lick.x*.24+lick.y*.18; if(stride<.3) billow+=(readNoise(q*6.3-vec3(0.,flow*.7,lick.y*.3)).y-.45)*.34*(1.-smoothstep(.12,.3,stride)); billow+=.05; spot=q;
  float cool=smoothstep(.02,.27,life); float erode=smoothstep(.16,.92,life-.24*life*(o.y/uPlace.w+readNoise(spin*.36).x-.5)); float rim=1.-smoothstep(0.,.3*uPlace.w,inside);
  float dense=smoothstep(0.,${SOFT.ball}*uPlace.w,inside)*cutNoise(erode*.88-.05,erode*.88+.16,billow-rim*mix(.46,.16,smoothstep(.8,3.,uPlace.w))*(1.+erode));
  float crack=smoothstep(.66,.34,billow); float heat=mix(.62+1.15*crack,crack*crack*1.15,cool)*(1.-.35*rim)*(1.-smoothstep(.24,.5,life));
  return vec3(dense,heat,inside);
}
vec3 sampleFrost(vec3 o, float far, vec3 way){
  float front=uPlace.w*open; vec3 seed=vec3(uTimes.w); float streak=readNoise(way*1.5+seed+vec3(0.,far*.03-flow*.35,0.)).y;
  float behind=(uAim.w>1.5?front*${CONE_FRONT}:front*findBallReach(way+seed))-far; if(behind<0.) return vec3(0.,0.,behind);
  float after=max(age-uTimes.z,0.)/max(uTimes.y-uTimes.z,.01); vec3 q=o*uMix.z*1.25-way*flow*.8+seed; vec2 puff=readNoise(q); float curl=readNoise(q*2.8+puff.x*.3).y;
  float crest=exp(-behind/(.12*uPlace.w))*(1.-smoothstep(0.,.3,after)); float body=streak*.42+puff.x*.4+curl*.36; float low=smoothstep(.12*uZone+.2,-.6,o.y)*.9*smoothstep(-3.4,-1.6,o.y)+.1*smoothstep(-5.,-2.,o.y);
  float dense=smoothstep(.5-crest*.3,.98-crest*.25,body)*(crest*1.9+.34*mix(1.,low,smoothstep(0.,.45,after)))*(1.-smoothstep(.25,1.,after))*smoothstep(0.,min(.5,${SOFT.ball}*uPlace.w),behind);
  /// Нижче землі під ногами мряка тане: над урвищем її край мʼякий. Звичайний нахил до цілі на землі рівня не змінює, лише круте пікірування.
  if(uAim.w>1.5) dense*=(1.+3.5*exp(-far*.7)*(1.-smoothstep(0.,.25,after)))*smoothstep(-1.75,-.35,o.y-min(uAim.y+.45,0.)*1.5*uZone); return vec3(dense*.62,clamp(curl*.55+crest*.65,0.,1.),behind);
}
vec3 sampleMist(vec3 o, float far, vec3 way){
  float size=uPlace.w*(.45+.55*open); vec3 flat3=vec3(o.x,o.y*.72,o.z); float reach=length(flat3); bool isBall=uAim.w>.5&&uAim.w<1.5; float inside=(isBall?size*findBallReach(way+uTimes.w):size)-reach; if(inside<0.) return vec3(0.,0.,inside);
  vec3 q=turnAround(o,uMix.x*(flow+.25)*(1.-.75*reach/size))*uMix.z*1.2+uTimes.w-uDrift*flow*uMix.z; q.y-=flow*.12; vec2 bulge=readNoise(q); vec2 lick=readNoise(q*2.7+bulge.y*.2);
  float body=bulge.x*.62+lick.y*.45; float gone=smoothstep(uTimes.y>4.?.72:.25,1.,life);
  if(uLook==2&&abs(uMix.x)>2.){ float high=clamp(o.y/size*.6+.5,0.,1.); float around=length(o.xz); float hem=size*mix(1.,.3,smoothstep(0.,.75,high)); inside=min(inside,hem-around); if(inside<0.) return vec3(0.,0.,min(inside,-.03)); float arms=.5+.5*cos(atan(o.z,o.x)*3.-uMix.x*(flow+.3)*1.6-high*5.+around/size*3.); body*=mix(.62,1.22,arms); }
  if(uLook==3&&size<2.) return vec3(pow(inside/size,2.2)*(.75+.35*lick.x)*(1.-gone),.5+.5*inside/size,inside);
  /// У зоні туман стоїть до самої межі, а подих без зони розходиться нанівець.
  float torn=uAim.w>.5?inside/(size*.1)+(bulge.y-.5)*.8+.15:inside/size+(bulge.y-.5)*1.1+(lick.x-.5)*.45-.12;
  return vec3(smoothstep(0.,.42,torn)*smoothstep(0.,uAim.w>.5?${SOFT.ball}*size:.12*size,inside)*smoothstep(.42+gone*.55,.8+gone*.4,body),lick.y*(1.-.6*reach/size),inside);
}
/// Струмінь біжить уздовж осі й догорає від рук до краю.
vec3 sampleJet(vec3 o, float far, vec3 way){
  float rim=1.; if(uAim.w>4.5){ float along=dot(o,uAim.xyz); rim=1.-sqrt(max(dot(o,o)-along*along,0.))/(uSide.w*mix(.14,1.,smoothstep(0.,2.2,along))); if(rim<=-.08) return vec3(0.,0.,-.02); }
  float front=uPlace.w*open; float after=max(age-uTimes.z,0.)/max(uTimes.y-uTimes.z,.01); float streak=readNoise(way*1.6+uTimes.w+vec3(0.,-flow*.5,0.)).y; float claw=uLook==8?smoothstep(.36,.62,readNoise(way*1.15+uTimes.w*3.1).x):1.; float behind=front*${JET_FRONT}*mix(.62,1.,claw)-far; if(behind<0.) return vec3(0.,0.,behind);
  float share=far/uPlace.w; float left=share-smoothstep(.2,1.05,after)*1.05; if(left<-.02) return vec3(0.,0.,left*uPlace.w);
  vec3 q=o*uMix.z*1.5-uAim.xyz*flow*uMix.z*8.+uTimes.w; vec2 bulge=readNoise(q); vec2 lick=readNoise(q*2.6+bulge.y*.2); billow=bulge.x*.55+lick.x*.3+lick.y*.22; spot=q; float torn=mix(.34,.74,after)+share*.08; if(uLook==8) torn+=.2*share+.12*(1.-claw)*smoothstep(.15,.5,share)-.3*(1.-smoothstep(.05,.4,share));
  float dense=cutNoise(torn-.05,torn+.17,billow)*smoothstep(0.,min(.5,.04*uPlace.w),behind)*smoothstep(-.02,.2,left)*smoothstep(-.03,.09,rim+(billow-.5)*.3); float heat=(.45+1.7*smoothstep(.35,.8,billow))*(1.15-.55*share)*(1.-smoothstep(.3,1.,after)*.8);
  if(uLook==8){ float high=o.y/uPlace.w-min(uAim.y,0.)*share; dense*=mix(2.6,.4,smoothstep(0.,.75,share))*mix(1.,smoothstep(.12,-.14,high),smoothstep(.12,.6,share)); return vec3(dense,clamp(billow*1.5-.25,0.,1.),behind); }
  return vec3(dense,heat,behind);
}
/// Вогонь, що стоїть: язики біжать від землі вгору й рвуться до краю зони.
vec3 sampleBlaze(vec3 o){
  bool isBall=uAim.w<1.5; float tall=isBall?uZone*2.:uAim.w>5.5?uSide.x:abs(uAim.w-4.)<.5?uZone:uSide.w; float high=(isBall?o.y+uZone:uAim.w>5.5?zoneRise:o.y)/tall; if(high>open) return vec3(0.,0.,min((open-high)*tall,-.05));
  vec3 q=vec3(o.x,o.y*.55,o.z)*uMix.z*1.5+uTimes.w; q.y-=flow*uMix.z*2.4; vec2 bulge=readNoise(q); vec2 lick=readNoise(q*2.6+vec3(0.,-flow*.25,bulge.y*.2)); billow=bulge.x*.55+lick.x*.3+lick.y*.22; spot=q; float torn=mix(.34,.74,smoothstep(0.,1.,high)); if(!isBall&&uAim.w<5.5) torn=mix(torn,.95,smoothstep(.95,1.7,1.-zone/wide+high*.8));
  return vec3(cutNoise(torn-.05,torn+.17,billow)*smoothstep(0.,.12,open-high),(.34+1.15*smoothstep(.42,.82,billow))*(1.2-.7*high),1.);
}
/// Стіна з туману, води чи піску: пасма повільно здіймаються, гребінь рваний.
vec3 sampleSheet(vec3 o){
  float high=zoneRise/uSide.x; if(high>open) return vec3(0.,0.,min((open-high)*uSide.x,-.05));
  vec3 run=normalize(uDrift+vec3(0.,1e-4,0.)); vec3 q=(o-run*dot(o,run)*.7)*uMix.z*.6+uTimes.w-uDrift*flow*uMix.z; vec2 bulge=readNoise(q); vec2 lick=readNoise(q*2.3+bulge.y*.25); float body=bulge.x*.6+lick.y*.45;
  return vec3((.25+.75*cutNoise(.34,.62,body))*smoothstep(0.,.16+.2*lick.x,open*1.02-high),smoothstep(.28,.72,bulge.y*.45+lick.x*.55)*.85+.15*high,1.);
}
/// Крига стоїть суцільними брилами: грань тримає один тон, а світліє лише злам між ними.
vec3 sampleIce(vec3 o){
  float high=zoneRise/uSide.x; vec2 warp=readNoise(o*.16+uTimes.w); vec2 grain=readNoise(o*vec3(1.3,.5,1.3)+uTimes.w*3.); vec3 k=o*vec3(1.25,.5,1.25)+warp.xyx*1.1+uTimes.w*7.; vec3 base=floor(k-.5); vec2 gap=vec2(9.); float tone=0.; float tilt=0.;
  for(int i=0;i<8;i++){ vec3 cell=base+vec3(i&1,(i>>1)&1,i>>2); vec3 lot=fract(sin(vec3(dot(cell,vec3(127.1,311.7,74.7)),dot(cell,vec3(269.5,183.3,246.1)),dot(cell,vec3(113.5,271.9,124.6))))*43758.5453); vec3 way=k-cell-.5-(lot-.5)*.9; float off=length(way); if(off<gap.x){ gap=vec2(off,gap.x); tone=lot.x; tilt=dot(way,lot.yzx*2.-1.); } else gap.y=min(gap.y,off); }
  if(high>(uSide.y>1.5?1.02:.78+.22*tone)*open) return vec3(0.,0.,min((open*.78-high)*uSide.x,-.05)); float crack=(1.-smoothstep(.0,.05,gap.y-gap.x))*smoothstep(.35,.65,grain.y);
  return vec3(.5+.35*tone+.15*grain.x,.14+tone*.2+tilt*.42+grain.x*.42+crack*.16+.12*high,1.);
}
/// Світло падає згори вниз: пасма ковзають до землі, верх тане в небі.
vec3 samplePillar(vec3 o){
  float tall=abs(uAim.w-2.)<.5?uSide.w:uPlace.w; float front=tall*(1.-open)*1.02-.4; if(o.y<front) return vec3(0.,0.,min(o.y-front,-.05));
  float off=length(o.xz)/uZone; if(off>1.06) return vec3(0.,0.,min((1.-off)*uZone,-.05)); float streak=readNoise(vec3(o.x*.3,o.y*.025+flow*.16,o.z*.3)+uTimes.w).x; float fine=readNoise(vec3(o.x*.85,o.y*.05+flow*.34,o.z*.85)+uTimes.w).y; float core=exp(-off*off*5.);
  float dense=(.16+smoothstep(.36,.7,streak*.55+fine*.45))*(${PILLAR_EDGE})*(.35+core)*(1.-smoothstep(.75,1.,life))*(1.-smoothstep(.45,1.,o.y/tall)); return vec3(dense,clamp(core*.75+fine*.35,0.,1.),1.);
}
void main(){
  age=uNow-uTimes.x; flow=age*FLOW; life=age/uTimes.y; if(age<0.||life>1.) discard;
  float opening=clamp((age-.07)/max(uTimes.z-.07,.01),0.,1.); open=uLook==0?mix(.07-.03*min(age/.07,1.),1.,1.-pow(1.-opening,3.2)):findFront(age/uTimes.z);
  vec3 ray=normalize(vWorld-cameraPosition); vec3 back=cameraPosition-uBound.xyz; float b=dot(back,ray); float c=dot(back,back)-uBound.w*uBound.w; float h=b*b-c; if(h<=0.) discard; h=sqrt(h);
  float near=max(-b-h,0.); float fullWay=findSceneWay(ray,findLayerPixel(floor(gl_FragCoord.xy))), limit=min(-b+h,fullWay); float finest=uBound.w/uSteps;
  bool isLine=abs(uAim.w-5.)<.5; bool isWall=uAim.w>5.5; if(isLine||abs(uAim.w-2.)<.5){ vec3 axis=isLine?uAim.xyz:vec3(0.,1.,0.); float tube=(isLine?uSide.w:uZone)*${EDGE_SPILL}+length(uHold.xyz); vec3 across=ray-axis*dot(ray,axis); vec3 off=cameraPosition-uPlace.xyz; off-=axis*dot(off,axis); float qa=max(dot(across,across),1e-5); float qb=dot(off,across); float cut=qb*qb-qa*(dot(off,off)-tube*tube); if(cut<=0.) discard; cut=sqrt(cut); near=max(near,(-qb-cut)/qa); limit=min(limit,(-qb+cut)/qa); finest=tube*2.4/uSteps; }
  if(limit<=near) discard; stride=isWall?max(uSide.w*.5,.07):max(finest,(limit-near)/uSteps); float way=near+stride*ditherNoise(gl_FragCoord.xy+5.588238*mod(floor(uNow*60.),64.)); vec3 color=vec3(0.); float clear=1.;
  vec3 air=uFogNear*1.35*mix(.35,1.,vLit.a)+uFogSun*.22*vLit.a+vLit.rgb*1.1; float lum=dot(air,vec3(.3,.5,.2)); vec3 smoke=uDark*air*min(1.,mix(.28,1.,uDaylight)/max(lum,1e-3)); float thick=(uLook==0?2.9:uLook==1?1.35:uLook==4?2.6:uLook==5||uLook==7?2.4:uLook==6?1.:1.9)*uMix.w*uMix.y*(uLook==0?1.-.72*smoothstep(.36,.95,life):1.);
  /// Слабкий спалах без зони, вигорівши, лишає пасма диму, а не чорну кулю за постаттю.
  if(uLook==0&&uAim.w<.5) thick*=1.-.97*(1.-smoothstep(.45,.9,uMix.y))*smoothstep(.26,.52,life);
  /// Біля ока крок дрібний: зблизька видно язики, а не розмите тло. Полумʼя впритул до камери прозоре.
  bool isBurning=uLook==0||uLook==5||uLook==7; float widest=stride; float sceneWay=fullWay; bool isBody=sceneWay<-b+h; float shape=isBurning&&isBody?findBody(cameraPosition+ray*sceneWay)*(1.-smoothstep(.3,.65,life)):0.;
  /// Порожнє поза зоною перестрибуємо одразу: інакше кроки скінчаться раніше, ніж промінь дійде до хмари над самою землею.
  for(int i=0;i<STEPS;i++){
    if(way>limit||clear<(LEAP?.03:.02)) break; if(uLook==0) stride=clamp(way*.045,.09,widest*1.25);
    vec3 o=cameraPosition+ray*way-uPlace.xyz; vec3 lap=isWall&&uLook==7?vec3(sin(o.y*6.-flow*5.+o.z*2.),0.,sin(o.y*5.-flow*4.+o.x*2.))*.09*min(max(o.y,0.)*1.5,1.):vec3(0.); float narrow=1., sent=1.; if(uHold.w>0.){ float along=dot(o,uAim.xyz), past=along-uHold.w, pull=${PALM_PULL}; sent=smoothstep(-.06,.1,past); o-=uHold.xyz*pull; if(uAim.w<3.5){ narrow=uLook==8?1.+.8*pull:${PALM_NARROW}; o=uAim.xyz*along+(o-uAim.xyz*along)*narrow; } } float far=length(o); zone=uAim.w>1.5?findZoneDepth(o+lap,uAim,uSide,uZone):isBurning&&uLook!=0?uZone-far:99.; wide=findZoneWidth(far,uAim,uSide,uZone); if(!isWall&&zone<.12*wide&&zone>-.12*wide) zone+=findZoneTear(readNoise(o*uMix.z*2.+uTimes.w-vec3(0.,flow*.2,0.)).x)*wide; if(zone<=0.){ way+=isWall?max(-zone*(uLook==7?.5:1.),.03):max(-zone/narrow,stride*.5); continue; } vec3 out3=o/max(far,.001);
    vec3 found=uLook==0?sampleFire(o,far,out3):uLook==1?isWall?sampleIce(o):sampleFrost(o,far,out3):uLook==5||uLook==8?sampleJet(o,far,out3):uLook==6?samplePillar(o):uLook==7?sampleBlaze(o):isWall?sampleSheet(o):sampleMist(o,far,out3);
    if(found.z<0.){ way+=max(stride,-found.z*.55); continue; }
    float room=readReaches(uReach,out3).g-far; float walled=uLook==6?smoothstep(-.8,-.2,room):uLook==1&&!isWall?smoothstep(-.1,1.1,room):smoothstep(-.02,.3,room); float soft=smoothstep(0.,.35,limit-way+.05); float amount=found.x*walled*sent*mix(.35,1.,soft)*smoothstep(0.,isWall?uSide.w*.7:${SOFT.zone}*wide+.02,zone);
    if(isBurning) amount*=smoothstep(.8,3.6,way);
    float pace=stride*clamp(.35/max(amount*thick*stride,.001),.4,1.);
    /// Далі за густим місцем і в порожньому помилка кроку майже не видна, тож там він довший.
    if(LEAP) pace=amount>.003?pace/max(clear,.6):stride*1.5;
    if(amount>.003){
      float cover=1.-exp(-amount*thick*pace); vec3 light;
      if(uLook==0||uLook==5||uLook==7){ float heat=max(found.y,0.); float shade=clamp(.5+(billow-readNoise(spot+vec3(.012,.06,.02)).x*.6-billow*.42)*3.4,.08,1.5); vec3 tone=mix(uEdge*.7,uBody*1.25,smoothstep(.3,.72,heat)); tone=mix(tone,uCore*2.1,smoothstep(.92,1.6,heat));
        light=tone*smoothstep(.1,.42,heat)+smoke*mix(1.,1.9,smoothstep(.2,.8,life))*shade*(.75+1.1*smoothstep(-.6,.9,o.y/uPlace.w))*1.3+uEdge*.07*(1.-smoothstep(.1,.45,life)); }
      else if(uLook==1&&isWall) light=mix(mix(uDark*.55,uEdge,smoothstep(0.,.35,found.y)),mix(uBody,uCore*1.1,smoothstep(.6,1.,found.y)),smoothstep(.25,.75,found.y))*(lum*.75+.3);
      else if(uLook==1||uLook==8) light=mix(mix(uEdge,uBody,.3),mix(uBody,uCore,.7),smoothstep(.35,1.,found.y))*(lum*.75+.4+found.y*.2);
      else if(uLook==2&&isWall) light=mix(mix(uEdge,uBody,smoothstep(.1,.6,found.y)),uCore,smoothstep(.62,1.,found.y))*(lum*.75+.28);
      else if(uLook==2) light=mix(uEdge,uCore,found.y)*(air*.9+.12);
      else if(uLook==3) light=mix(uEdge,uBody,found.y)*1.35*(1.-smoothstep(.2,1.,life));
      else if(uLook==6) light=mix(uEdge,uCore,found.y)*1.3;
      else { float rim=smoothstep(.55,.15,found.x); light=uDark*air+mix(uEdge,uBody,rim)*rim*1.5*(1.-life); }
      color+=clear*cover*light; clear*=1.-cover;
    }
    way+=pace;
  }
  if(isBurning&&isBody) clear=max(clear,.1); color*=1.-.62*shape; if(clear>.996) discard; float held=1.-clear, most=uMost; color=liftGlow(color); gl_FragColor=vec4(color,held*(uLook==3||uLook==6?.2:1.))*${VEIL_SHARE};
}`;
