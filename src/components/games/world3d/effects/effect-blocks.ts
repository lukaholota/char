import { BufferAttribute, BufferGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import type { StructureBlock } from "@/rules/world3d/spells/structure-plans";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { GLOW_PARS } from "./scene-depth";

const CAPACITY = 160;
const MATTERS = ["stone", "ice"] as const;
/// yaw і lean — поворот самої брили у світі; opens — за скільки секунд вона виходить із землі, glow — світло в її тріщинах, поки рухається.
export type Block = Pick<StructureBlock, "size" | "yaw" | "lean" | "rise" | "swing" | "isBrick"> & { at: Vector3; floor: number; bornAt: number; lasts: number; opens: number; seed: number; glow: number; matter: (typeof MATTERS)[number]; colors: { core: Color; body: Color } };

/// Обтесані брили: виходять із землі, стоять і розсипаються на важкі уламки.
export class EffectBlocks extends InstancedLayer<"iPlace" | "iTurn" | "iSize" | "iLook" | "iBody" | "iCore"> {
  constructor(clock: EffectClock, shared: SharedUniforms, noise: Data3DTexture, isCalm: boolean) {
    super(CAPACITY, ["iPlace", "iTurn", "iSize", "iLook", "iBody", "iCore"], [{
      /// До знімка глибини: дим і тінь кутків мусять бачити брилу як звичайний камінь.
      shape: buildChippedBox(), order: 3, depthWrite: true, uniforms: { ...shared, uNoise: { value: noise }, uNow: clock.now, uFlow: { value: isCalm ? 0 : 1 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    }]);
  }

  raise({ at, floor, yaw, lean, rise, swing, size, isBrick, bornAt, lasts, opens, seed, glow, matter, colors: { core, body } }: Block): number {
    return this.add({
      iPlace: [at.x, at.y, at.z, bornAt], iTurn: [yaw, lean, rise, swing], iSize: [...size, seed], iLook: [lasts, opens, glow, MATTERS.indexOf(matter) * 2 + Number(isBrick)],
      iBody: [body.r, body.g, body.b, floor], iCore: [core.r, core.g, core.b, 0],
    });
  }
}

/// Коробка з восьми шматків: поки брила ціла, шви між ними сховані.
function buildChippedBox(): BufferGeometry {
  const [spots, faces, cells]: number[][] = [[], [], []];
  const ends = [-1, 1];
  for (const x of ends) for (const y of ends) for (const z of ends) for (const axis of [0, 1, 2]) for (const side of ends) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [u, v] of side > 0 ? corners : [...corners].reverse()) {
      const spot = [0, 0, 0];
      [spot[axis], spot[(axis + 1) % 3], spot[(axis + 2) % 3]] = [side, u, v];
      [x, y, z].forEach((cell, at) => spots.push(cell * 0.25 + spot[at] * 0.25));
      faces.push(...[0, 1, 2].map((at) => (at === axis ? side : 0)));
      cells.push(x, y, z);
    }
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(spots), 3)).setAttribute("normal", new BufferAttribute(new Float32Array(faces), 3)).setAttribute("aCell", new BufferAttribute(new Float32Array(cells), 3));
}

const VERTEX = /* glsl */ `uniform float uNow,uFlow; attribute vec3 aCell; attribute vec4 iPlace,iTurn,iSize,iLook,iBody,iCore; varying vec3 vWorld,vLocal,vSpot,vFace,vBody,vCore; varying vec4 vLook; varying float vUp; flat varying vec3 vSize;
const float FALLS=1.5;
vec3 shake(vec3 p){ return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))))*43758.5)-.5; }
vec3 turnAbout(vec3 v,vec3 axis,float angle){ return mix(axis*dot(axis,v),v,cos(angle))+cross(axis,v)*sin(angle); }
void main(){
  float age=uNow-iPlace.w, lasts=iLook.x; if(age<0.||age>=lasts||iSize.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float seed=iSize.w; vec3 size=iSize.xyz, chance=shake(vec3(seed*71.,aCell.x*3.+aCell.y*5.,aCell.z*7.+seed));
  /// Шви між шматками не посередині, а кути збиті: рівних коробок у камені немає.
  vec3 inner=1.-abs(position)*2., cut=shake(vec3(seed*31.))*.36+position.yzx*.3*shake(vec3(seed*17.+3.)); vec3 local=(position+inner*cut)*size+shake(position*7.3+seed*13.)*min(size*.13,vec3(.075));
  float rising=clamp(age/iLook.y,0.,1.), up=rising*rising*(2.3-1.3*rising), after=max(age-iLook.y,0.); vec3 base=iPlace.xyz; base.y-=iTurn.z*(1.-up)+uFlow*.05*sin(after*18.)*exp(-after*9.)*step(1.,rising); 
  vec3 X=vec3(cos(iTurn.x),0.,-sin(iTurn.x)), Z=vec3(sin(iTurn.x),0.,cos(iTurn.x)); float tilt=-iTurn.y; vec3 Y=vec3(0.,1.,0.)*cos(tilt)+Z*sin(tilt), Zt=Z*cos(tilt)-vec3(0.,1.,0.)*sin(tilt); mat3 turn=mat3(X,Y,Zt);
  base+=Z*iTurn.w*sin(3.1416*up)*uFlow+(X*sin(age*18.+seed*9.)+Z*sin(age*15.+seed*5.))*.011*(1.-rising)*uFlow;
  vec3 middle=turn*(aCell*.25*size+vec3(0.,size.y*.5,0.)), part=turn*(local-aCell*.25*size);
  /// Кожен шматок падає, лягає і вгрузає в землю.
  float f=max(age-(lasts-FALLS)-(chance.x+.5)*.35-(.5-aCell.y*.5)*.12,0.)*uFlow; vec3 at=base+middle; 
  if(f>0.){ float high=max(at.y-iBody.w-.06,.01), lands=(.5+sqrt(.25+19.6*high))/9.8, t=min(f,lands); vec3 out1=normalize(turn*(aCell*vec3(.6,.1,1.4))+chance*1.2+1e-4); out1.y=0.; at+=out1*(.5+chance.y*.7)*(t+.25*(1.-exp(-(f-t)*6.))); at.y+=.5*t-4.9*t*t;
    part=turnAbout(part,normalize(chance+vec3(.01,0.,.3)),t*(2.+5.*chance.z)*1.4)*mix(1.,.93,smoothstep(0.,.1,f)); float goes=smoothstep(lasts-.45,lasts,age); at.y-=goes*.3; part*=1.-.6*goes; }
  vWorld=at+part; if(uFlow<.5) vWorld.y-=(size.y+iPlace.y-iBody.w)*smoothstep(lasts-.6,lasts,age);
  vLocal=local+seed*37.; vSpot=position; vFace=normal; vBody=iBody.rgb; vCore=iCore.rgb; vSize=size; vUp=vWorld.y-iBody.w; vLook=vec4(iLook.z*(1.-smoothstep(0.,.35,after)),iLook.w,smoothstep(0.,.2,f),seed); gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform sampler3D uNoise; uniform float uDaylight,uNow; ${GLOW_PARS} varying vec3 vWorld,vLocal,vSpot,vFace,vBody,vCore; varying vec4 vLook; varying float vUp; flat varying vec3 vSize;
void main(){
  if(vUp<-.5) discard;
  vec3 eye=normalize(cameraPosition-vWorld), hard=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(hard,eye)<0.) hard=-hard; bool isIce=vLook.y>1.5, isBrick=mod(vLook.y,2.)>.5;
  vec2 grain=texture(uNoise,vLocal*.7).rg, fine=texture(uNoise,vLocal*2.9).rg; float bed=texture(uNoise,vLocal*vec3(.35,2.3,.35)).r, seamed=texture(uNoise,vLocal*vec3(.9,.55,.9)+.31).r;
  /// Відстань до найближчого ребра в метрах: там камінь збитий і світліший.
  vec3 rest=(.5-abs(vSpot))*vSize+abs(vFace)*9.; float edge=min(rest.x,min(rest.y,rest.z)), worn=1.-smoothstep(.0,.03+.07*fine.x,edge); float split=1.-smoothstep(.0,.05,abs(seamed-.47)); split*=smoothstep(.45,.65,grain.x);
  float joint=0., tone=1.; if(isBrick&&abs(vFace.y)<.5){ vec2 wall=vec2(abs(vFace.x)>.5?vLocal.z:vLocal.x,vLocal.y)/vec2(.46,.23); float row=floor(wall.y); wall.x+=mod(row,2.)*.5+.13*sin(row*7.); vec2 cell=fract(wall); vec2 near=min(cell,1.-cell)*vec2(.46,.23); joint=1.-smoothstep(.006,.022,min(near.x,near.y)+(fine.y-.5)*.012); tone=.78+.44*fract(sin(dot(floor(wall),vec2(12.9,78.2))+vLook.w*9.)*4375.5); }
  float pit=smoothstep(.3,.7,grain.x*.6+fine.x*.4); vec3 pigment=vBody*mix(.5,1.02,pit)*(.8+.4*smoothstep(.35,.65,bed))*tone; pigment=mix(pigment,pigment*1.5+.03,worn*.6); pigment*=1.-.72*joint-.6*split*(1.-joint)*(isIce?0.:1.);
  vec3 n=normalize(hard+(vec3(grain.x,fine.x,fine.y)-.45)*(isIce?.3:.6)); vec4 lit=readLight(vWorld+hard*.12); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a;
  /// Земля біля підніжжя: свіжий ґрунт на камені й тінь під ним.
  float low=smoothstep(.5,.0,vUp+(grain.y-.5)*.5); if(!isIce) pigment=mix(pigment,vec3(.085,.062,.042),low*.6); float shaded=mix(1.,.55,smoothstep(.3,0.,vUp)*(1.-max(hard.y,0.)));
  vec3 lamp=lit.rgb*(.5+.8*max(n.y*.4+.5,0.)); vec3 shade=air*(.38+.4*max(n.y,0.)+.32*max(dot(n,normalize(vec3(.55,.62,.45))),0.))+lamp+uFogSun*max(dot(n,uSunWay),0.)*lit.a; vec3 seen=pigment*shade*shaded;
  if(isIce){ float skim=pow(1.-clamp(dot(n,eye),0.,1.),3.); vec3 bounce=reflect(-eye,n); float milk=smoothstep(.4,.75,texture(uNoise,vLocal*1.1-eye*.35).r); seen=mix(mix(vec3(.15,.18,.19),vBody*vBody*.4,.4),vec3(.78,.85,.88),milk*.14+worn*.5+split*.12)*(air*.85+lamp+uFogSun*lit.a*.35)+(uFogNear*lit.a+uAmbient+lit.rgb)*skim*.55+(uFogSun*lit.a+lit.rgb)*pow(max(dot(bounce,uSunWay),0.),40.)*1.4; }
  float vein=split*(1.-worn)+smoothstep(.25,0.,vUp)*.5*fine.x; seen+=liftGlow(mix(vBody,vCore,.4)*vein*vLook.x*1.1);
  gl_FragColor=vec4(applyFog(seen,vWorld,cameraPosition,lit.a),1.); }`;
