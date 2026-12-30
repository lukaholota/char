import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Sphere, Vector3, Vector4 } from "three";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import type { WorldSpace } from "@/rules/world3d/space";
import type { CrewActor } from "../actors/actor-crew";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { Quality } from "../world-stage";
import { buildBoneHeap, type BoneCounts } from "./death-aura-bones";

const COUNTS: Record<Quality, BoneCounts & { shells: number; rows: number; spokes: number }> = {
  high: { skulls: 68, bones: 250, ribs: 22, bits: 320, claws: 18, shells: 2, rows: 40, spokes: 24 },
  light: { skulls: 40, bones: 120, ribs: 9, bits: 140, claws: 9, shells: 1, rows: 28, spokes: 18 },
};
/// Мірки комети у зростах хазяїна: куля довкола нього, короткий ніс попереду, довгий хвіст позаду й гребінь хвилі по коліно-пояс.
const [BALL, DOME, NOSE, TAIL, CREST] = [0.66, 1.12, 0.62, 1.8, 0.34];
const [ACROSS, ALONG, GRID_SPILL] = [7, 14, 1.15];
const CLEAR_SPOTS = 8;
const FADE_SECONDS = 1.8;
const REST_SECONDS = 0.3;
const HIDDEN = -99;
const [FLOOR_REACH_MM, SIGHT_HEIGHT_MM] = [900, 450];

/// Лич наче мчить на хвилі останків: гребінь із черепів і кісток здіймається спереду, обтікає його боками й тане хвостом за спиною, а над усім — темно-зелене підводне полумʼя. Два виклики малювання, рух — лише в шейдері.
export class DeathAura {
  readonly root = new Group();
  private readonly uniforms;
  private readonly heap: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly flame: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly settledAt = new Vector3(Infinity);
  private readonly lastSpot = new Vector3();
  private settledSpace: WorldSpace | null = null;
  private settledYaw = 0;
  private lastYaw = 0;
  private restSeconds = 0;
  private shown = 0;

  constructor(shared: SharedUniforms, quality: Quality, private readonly isCalm: boolean) {
    const { shells, rows, spokes, ...counts } = COUNTS[quality];
    this.uniforms = {
      ...shared, uAuraTime: { value: isCalm ? 4 : 0 }, uCalm: { value: isCalm ? 1 : 0 }, uShown: { value: 0 }, uInner: { value: 1 }, uCrest: { value: 0 }, uBaseY: { value: 0 },
      uBall: { value: new Vector4() },
      uFloor: { value: new Array<number>(ACROSS * ALONG).fill(0) },
      uClear: { value: Array.from({ length: CLEAR_SPOTS }, () => new Vector3()) },
    };
    this.heap = new Mesh(buildBoneHeap(counts), new ShaderMaterial({ uniforms: this.uniforms, vertexShader: BONE_VERTEX, fragmentShader: BONE_FRAGMENT, side: DoubleSide }));
    this.flame = new Mesh(buildComet(shells, rows, spokes), new ShaderMaterial({ uniforms: this.uniforms, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT, side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    /// Нижче кілець під фігурками: мітки на полі лишаються поверх полумʼя.
    this.flame.renderOrder = 1;
    this.root.add(this.flame, this.heap);
  }

  get isGone() {
    return this.shown === 0;
  }

  /// Іде за хазяїном і тягне хвіст за його спиною; підлогу під собою переміряє, коли той зупинився.
  follow(owner: CrewActor, others: readonly CrewActor[], space: WorldSpace, seconds: number) {
    this.root.visible = owner.place.visible && owner.figure.root.visible;
    this.root.position.copy(owner.spot);
    this.uniforms.uBaseY.value = owner.spot.y;
    this.root.rotation.y = owner.yaw;
    this.reach(owner.figure.height, owner.radius);
    const isStill = this.lastSpot.distanceToSquared(owner.spot) < 1e-6 && Math.abs(owner.yaw - this.lastYaw) < 0.01;
    this.restSeconds = isStill ? this.restSeconds + seconds : 0;
    this.lastSpot.copy(owner.spot);
    this.lastYaw = owner.yaw;
    const hasMoved = this.settledAt.distanceToSquared(owner.spot) > 0.02 || Math.abs(owner.yaw - this.settledYaw) > 0.25;
    if (this.settledSpace !== space || (this.restSeconds >= REST_SECONDS && hasMoved)) this.settle(space);
    this.part(owner, others);
  }

  /// Підіймається й осідає плавно; true, поки це триває.
  advance(seconds: number, isAlive: boolean) {
    const wanted = isAlive ? 1 : 0;
    if (!this.isCalm) this.uniforms.uAuraTime.value += seconds;
    if (this.shown === wanted) return false;
    this.shown = this.isCalm ? wanted : Math.min(1, Math.max(0, this.shown + Math.sign(wanted - this.shown) * (seconds / FADE_SECONDS)));
    this.uniforms.uShown.value = this.shown;
    return true;
  }

  dispose() {
    this.root.removeFromParent();
    [this.heap, this.flame].forEach(({ geometry, material }) => {
      geometry.dispose();
      material.dispose();
    });
  }

  private reach(height: number, bodyRadius: number) {
    const ball = this.uniforms.uBall.value;
    if (ball.z === height * TAIL) return;
    ball.set(height * BALL, height * NOSE, height * TAIL, height * DOME);
    this.uniforms.uCrest.value = height * CREST;
    this.uniforms.uInner.value = bodyRadius + 0.3;
    const around = new Sphere(new Vector3(0, ball.w / 2, (ball.y - ball.z) / 2), (ball.y + ball.z) / 2 + ball.x + 0.5);
    [this.heap, this.flame].forEach(({ geometry }) => { geometry.boundingSphere = around; });
    this.settledSpace = null;
  }

  /// Підлога під кометою — маленька сітка замірів, спільна для полумʼя й кісток.
  private settle(space: WorldSpace) {
    this.settledSpace = space;
    this.settledAt.copy(this.root.position);
    this.settledYaw = this.root.rotation.y;
    const { x: width, y: nose, z: tail } = this.uniforms.uBall.value;
    const [sine, cosine] = [Math.sin(this.settledYaw), Math.cos(this.settledYaw)];
    this.uniforms.uFloor.value.forEach((_, index, floor) => {
      const x = ((index % ACROSS) / (ACROSS - 1) * 2 - 1) * width * GRID_SPILL;
      const z = -tail + (Math.floor(index / ACROSS) / (ALONG - 1)) * (nose + tail);
      floor[index] = this.findFloor(space, this.settledAt.x + cosine * x + sine * z, this.settledAt.z - sine * x + cosine * z);
    });
  }

  /// Висота підлоги відносно хазяїна; HIDDEN — там обрив або стіна, і нічого не виринає.
  private findFloor(space: WorldSpace, atX: number, atZ: number) {
    const { x, y, z } = this.settledAt;
    const [wideX, high, wideZ] = [atX, y, atZ].map((meters) => Math.round(meters * 1000));
    const surface = space.findSurfaceNear([wideX, high, wideZ], FLOOR_REACH_MM);
    if (!surface) return HIDDEN;
    const isOpen = space.isRayClear([Math.round(x * 1000), high + SIGHT_HEIGHT_MM, Math.round(z * 1000)], [wideX, Math.round(surface.y) + SIGHT_HEIGHT_MM, wideZ], BLOCKS_SIGHT);
    return isOpen ? surface.y / 1000 - y : HIDDEN;
  }

  private part(owner: CrewActor, others: readonly CrewActor[]) {
    const reach = this.uniforms.uBall.value.z + 1;
    const [sine, cosine] = [Math.sin(owner.yaw), Math.cos(owner.yaw)];
    const near = others.filter((other) => other !== owner && other.figure.root.visible && Math.abs(other.spot.y - owner.spot.y) < 1.5 && Math.hypot(other.spot.x - owner.spot.x, other.spot.z - owner.spot.z) < reach + other.radius);
    this.uniforms.uClear.value.forEach((clear, index) => {
      const other = near[index];
      if (!other) return void clear.set(0, 0, 0);
      const [x, z] = [other.spot.x - owner.spot.x, other.spot.z - owner.spot.z];
      clear.set(cosine * x - sine * z, sine * x + cosine * z, other.radius + 0.1);
    });
  }
}

/// Комета з оболонок: шар 0 лежить на камінні, решта — куполи один в одному. aShape: уздовж хвоста, впоперек, номер шару.
function buildComet(shells: number, rows: number, spokes: number) {
  const places: number[] = [], index: number[] = [];
  for (let layer = 0; layer <= shells; layer += 1) {
    const first = places.length / 3;
    for (let row = 0; row <= rows; row += 1) for (let spoke = 0; spoke <= spokes; spoke += 1) {
      places.push(row / rows, spoke / spokes, layer);
      if (!row || !spoke) continue;
      const at = first + row * (spokes + 1) + spoke, behind = at - spokes - 1;
      index.push(behind - 1, at - 1, at, behind - 1, at, behind);
    }
  }
  const comet = new BufferGeometry();
  const shape = new BufferAttribute(new Float32Array(places), 3);
  comet.setAttribute("position", shape);
  comet.setAttribute("aShape", shape);
  comet.setIndex(index);
  return comet;
}

const COMET = /* glsl */ `uniform float uAuraTime,uShown,uCalm,uInner,uCrest; uniform vec4 uBall; uniform vec3 uClear[${CLEAR_SPOTS}]; uniform float uFloor[${ACROSS * ALONG}];
float findRoom(vec2 at){ float room=1.; for(int i=0;i<${CLEAR_SPOTS};i++) if(uClear[i].z>0.) room*=smoothstep(uClear[i].z,uClear[i].z+.35,distance(at,uClear[i].xy)); return room; }
/// Півширина краплі на відстані s уздовж неї: кругла спереду, загострена позаду.
float findWidth(float s){ float d=min(s>0.?s/uBall.y:-s/uBall.z,1.); return uBall.x*(s>0.?sqrt(1.-d*d):1.-pow(d,1.6)); }
float readFloor(int across,int along,float other){ float found=uFloor[along*${ACROSS}+across]; return found<-50.?other:found; }
float findFloor(vec2 at){
  vec2 cell=clamp(vec2((at.x/(uBall.x*${GRID_SPILL})+1.)*${(ACROSS - 1) / 2}., (at.y+uBall.z)/(uBall.y+uBall.z)*${ALONG - 1}.),vec2(0.),vec2(${ACROSS - 1}.-.001,${ALONG - 1}.-.001));
  ivec2 i=ivec2(cell); vec2 f=cell-vec2(i); float near=uFloor[int(cell.y+.5)*${ACROSS}+int(cell.x+.5)]; if(near<-50.) return near;
  return mix(mix(readFloor(i.x,i.y,near),readFloor(i.x+1,i.y,near),f.x),mix(readFloor(i.x,i.y+1,near),readFloor(i.x+1,i.y+1,near),f.x),f.y); }
/// Висота хвилі: вал довкола ніг (спереду найвищий) і спадистий хвіст, якими назад біжать горби.
float findCrest(vec2 at){
  float s=at.y, t=uAuraTime, r=length(at); float across=min(abs(at.x)/max(findWidth(s),.01),1.);
  float off=(r-uInner-.24)/(r<uInner+.24?.22:uBall.x*.45);
  float ridge=exp(-off*off)*mix(.62,1.,smoothstep(-.4,.8,s/max(r,.01)));
  float stream=s<0.?.6*(1.-pow(min(-s/uBall.z,1.),1.4)):0.;
  float swell=1.+.2*sin(s*6.+t*3.2+abs(at.x)*2.5)+.12*sin(at.x*7.-t*2.1+s*3.);
  return uCrest*max(ridge,stream)*(1.-smoothstep(.72,1.,across))*smoothstep(uInner-.2,uInner+.06,r)*swell*findRoom(at)*uShown;
}`;

const BONE_VERTEX = /* glsl */ `${COMET}
attribute float aPaint; attribute vec3 aHome; attribute vec4 aDice; varying vec3 vWorld,vFacing,vLocal; varying float vPaint,vRise,vTone,vSkull;
mat3 turnX(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0.,0.,c,s,0.,-s,c); }
mat3 turnY(float a){ float c=cos(a), s=sin(a); return mat3(c,0.,-s,0.,1.,0.,s,0.,c); }
mat3 turnZ(float a){ float c=cos(a), s=sin(a); return mat3(c,s,0.,-s,c,0.,0.,0.,1.); }
void main(){
  float t=uAuraTime; float isSkull=aHome.z>.5&&aHome.z<1.5?1.:0., isClaw=step(1.5,aHome.z);
  /// Кожна кістка виринає на гребені попереду, обтікає лича й несеться хвостом, доки не потоне.
  float cycle=fract(t/(6.+5.*aDice.w)+aHome.y);
  float s=mix(uBall.y*.95,-uBall.z*mix(.92,.35,isClaw),pow(cycle,1.35))+.12*sin(t*.9+aDice.y*6.28);
  vec2 at=vec2(aHome.x*findWidth(s)*.9+.07*sin(t*1.3+s*2.+aDice.x*6.28),s);
  float near=max(length(at),.01), ring=uInner+.02+aDice.z*aDice.z*.3; if(near<ring){ at*=ring/near; near=ring; }
  float up=smoothstep(0.,.07,cycle)*(1.-smoothstep(.82,1.,cycle)); float roll=0., curl=0.;
  /// Третина решток — сам гребінь: здіймаються перед ним, перекочуються, як пінна хвиля, і розходяться по боках.
  float isSurf=step(.67,fract(aHome.y*7.31));
  if(isSurf>.5){
    float run=fract(abs(aHome.x)+t*(.09+.06*aDice.w)); float angle=sign(aHome.x)*run*2.5;
    roll=t*(1.8+aDice.w)+aDice.x*6.28; near=uInner+.26+.15*cos(roll)+aDice.z*.12; at=near*vec2(sin(angle),cos(angle));
    up=smoothstep(0.,.03,run)*(1.-smoothstep(.8,1.,run)); curl=uCrest*.3*sin(roll)*(1.-.5*run)*(1.-isSkull*.5);
  }
  up=mix(up,1.,uCalm)*findRoom(at)*smoothstep(aDice.y*.6,aDice.y*.6+.4,uShown);
  float ground=findFloor(at);
  if(up<.01||ground<-50.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  // Течія назад, а біля лича — по дузі довкола нього. Черепи дивляться в бік того, хто дивиться, кожен по-своєму перекошений.
  vec2 radial=at/near; vec2 dir=normalize(mix(vec2(0.,-1.),vec2(radial.y,-radial.x)*sign(radial.x+1e-4),max(isSurf,1.-smoothstep(uInner+.2,uInner+.9,near))));
  vec3 seen=(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix); vec2 eye=seen.xz-at;
  float yaw=isSkull>.5?atan(eye.x,eye.y)+(aDice.z-.5)*1.8:isClaw>.5?aDice.z*6.28:atan(-dir.y,dir.x)+(aDice.z-.5)*1.2;
  float pitch=mix((aDice.y-.5)*mix(1.3,.9,isClaw),-.75+(aDice.y-.5)*.8,isSkull)+.22*sin(t*(1.3+isClaw)+aDice.w*9.)+(1.-up)*1.1+isSurf*.6*cos(roll)*(1.-isSkull*.6);
  mat3 turn=turnY(yaw+.2*sin(t*.7+aDice.w*6.))*turnX(pitch)*turnZ((aDice.w-.5)*mix(1.4,.9,max(isSkull,isClaw))+.16*sin(t*1.4+aDice.x*7.));
  vec3 local=turn*position;
  float depth=mix(1.-aDice.x*aDice.x*.8,.85,isSurf);
  float height=ground+mix(-.3,max(.035,findCrest(at)*depth+curl)+.035*isSkull-.07*isClaw,up);
  vec4 world=modelMatrix*vec4(vec3(at.x,height,at.y)+local,1.);
  vWorld=world.xyz; vFacing=mat3(modelMatrix)*(turn*normal); vLocal=position; vRise=height+local.y-ground; vPaint=aPaint; vTone=aDice.w; vSkull=isSkull;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;

const BONE_FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform float uAuraTime,uCrest; varying vec3 vWorld,vFacing,vLocal; varying float vPaint,vRise,vTone,vSkull;
void main(){
  vec3 n=normalize(vFacing); if(!gl_FrontFacing) n=-n;
  vec4 lit=readLight(vWorld+vec3(0.,.25,0.));
  vec3 lamp=uAmbient*.9*mix(.25,1.,lit.a)+uFogNear*.6*lit.a+lit.rgb*1.3;
  float grime=sin(vLocal.x*38.+vTone*31.)*sin(vLocal.y*29.+vTone*17.)*sin(vLocal.z*43.+1.3);
  float high=smoothstep(0.,uCrest,vRise);
  vec3 bone=mix(vec3(.028,.036,.018),vec3(.215,.215,.125),clamp(vTone*.6+grime*.7+.05+.35*vSkull,0.,1.));
  vec3 color=bone*(lamp*(.45+.55*max(n.y,0.))+max(dot(n,uSunWay),0.)*lit.a*.6+.05)*mix(.3,1.15,high);
  color+=vec3(.006,.13,.028)*smoothstep(.14,0.,vRise)*(.3+.7*max(-n.y,0.))+vec3(.004,.05,.016)*(1.-abs(n.y));
  color=mix(color,vec3(.001,.006,.002),clamp(vPaint,0.,1.));
  if(vPaint>1.5) color=vec3(.12,.95,.2)*(.75+.25*sin(uAuraTime*2.3+vTone*40.));
  gl_FragColor=vec4(applyFog(color,vWorld,cameraPosition,lit.a),1.);
}`;

const FLAME_VERTEX = /* glsl */ `${COMET}
attribute vec3 aShape; varying vec3 vWorld,vNormal; varying vec2 vAt,vFlow; varying float vLayer,vTail,vSolid,vHigh,vTip;
void main(){
  float t=uAuraTime, layer=aShape.z; float s=mix(-uBall.z,uBall.y,layer<.5?aShape.x:sin(aShape.x*1.5708)); float around=aShape.y*3.14159;
  float tail=clamp(-s/uBall.z,0.,1.); float wide=findWidth(s)*(layer<.5?1.04:1.-(layer-1.)*.2);
  vec3 spot=vec3(layer<.5?(aShape.y*2.-1.)*wide:cos(around)*wide,.015,s); vec3 slope=vec3(0.,1.,0.); vHigh=0.; vTip=0.;
  if(layer<.5){
    vec2 at=spot.xz; vHigh=findCrest(at); spot.y+=vHigh*.82;
    slope=vec3(findCrest(at-vec2(.07,0.))-findCrest(at+vec2(.07,0.)),.17,findCrest(at-vec2(0.,.07))-findCrest(at+vec2(0.,.07)));
  } else {
    /// Повільні язики: бік купола дихає, а гребені вистрілюють угору й зносяться до хвоста.
    float flick=sin(s*2.6+t*1.5+around*3.)*sin(s*3.7+t*2.3-around*2.+layer*2.);
    float lick=max(0.,sin(s*3.1+t*1.9+layer*4.)*sin(around*4.+s*1.3-t*.6)); vTip=lick;
    spot.x*=1.+flick*.09;
    spot.y=sin(around)*uBall.w*wide/uBall.x*(1.-.35*tail)*(1.+flick*.08)+lick*lick*uBall.x*(.12+.18*tail)*sin(around);
    spot.z-=lick*.2; spot.x+=.16*sin(s*2.1+t*1.1)*tail;
  }
  float ground=findFloor(spot.xz); vSolid=step(-50.,ground); spot.y+=mix(0.,ground,vSolid);
  float ahead=s>0.?s/uBall.y:-.4*tail; float side=sqrt(max(0.,1.-ahead*ahead));
  vNormal=mat3(modelMatrix)*(layer<.5?slope:vec3(cos(around)*side,sin(around)*side,ahead));
  vec4 world=modelMatrix*vec4(spot,1.); vWorld=world.xyz; vAt=spot.xz; vFlow=vec2(s,around); vLayer=layer; vTail=tail;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;

const FLAME_FRAGMENT = /* glsl */ `${COMET}
uniform float uBaseY; varying vec3 vWorld,vNormal; varying vec2 vAt,vFlow; varying float vLayer,vTail,vSolid,vHigh,vTip;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y); }
void main(){
  if(vSolid<.999) discard;
  float t=uAuraTime; float room=.2+.8*findRoom(vAt); float body=1.-smoothstep(.7,1.,vTail);
  float cloud=noise(vec2(vFlow.x*1.7+t*1.1+vLayer*17.,vFlow.y*3.4+sin(vFlow.x*1.9+t*.8)*.9))*.65+noise(vec2(vFlow.x*3.9+t*2.3,vFlow.y*8.-t*.5))*.35;
  if(vLayer<.5){
    /// Тіло хвилі під кістками: темна маса з проблисками решток, що пливуть назад, і яскравішим гребенем.
    /// Висота домішана в координати, щоб на крутих схилах рештки не розтягувались у смуги.
    float grain=noise(vec2((vAt.x+vHigh*.7)*9.,(vAt.y+t*.6+vHigh*1.3)*5.)+noise(vec2(vAt.x,vAt.y+t*.6+vHigh)*2.6)*2.4); float ribs=pow(1.-abs(grain*2.-1.),5.);
    float facing=max(dot(normalize(vNormal),vec3(.25,.92,.3)),0.); float foam=smoothstep(.45,1.,vHigh/uCrest)*smoothstep(.35,.75,cloud);
    float alpha=smoothstep(.01,.13,vHigh)*.94*body; float shade=.28*(1.-smoothstep(.7,1.,abs(vFlow.y/1.5708-1.)))*body*room*uShown*smoothstep(uInner-.2,uInner+.1,length(vAt));
    vec3 mass=vec3(.001,.009,.004)*(.5+facing)+vec3(.02,.048,.022)*ribs*(.3+facing)+vec3(.004,.065,.014)*foam;
    gl_FragColor=vec4(mass*alpha,max(alpha,shade)); return;
  }
  float rim=pow(max(1.-abs(dot(normalize(vNormal),normalize(cameraPosition-vWorld))),0.),1.6); float lick=smoothstep(.36,.82,cloud);
  /// Краї язиків і верх купола розчиняються — інакше видно грані сітки, а не полумʼя.
  float alpha=(.035+rim*.55+vTail*.3)*(.08+1.25*lick*lick)*body*room*uShown*(1.-.3*(vLayer-1.))*(1.-.75*vTip)*(1.-.5*smoothstep(uBall.w*.45,uBall.w,vWorld.y-uBaseY));
  if(alpha<.008) discard;
  vec3 tone=mix(vec3(.003,.08,.018),vec3(.04,.6,.1),lick*(.3+.7*max(rim,vTail)));
  gl_FragColor=vec4(tone*alpha*.85,alpha*.4);
}`;
