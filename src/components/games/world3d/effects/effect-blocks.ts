import { BufferAttribute, BufferGeometry, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, type Color, type Data3DTexture, type Vector3 } from "three";
import type { StructureBlock } from "@/rules/world3d/spells/structure-plans";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { InstancedLayer } from "./instanced-layer";
import { GLOW_PARS } from "./scene-depth";

const CAPACITY = 160;
/// Порядок збігається з номерами у шейдерах.
const MATTERS = ["stone", "ice", "marble", "force"] as const;
const FINISHES = ["plain", "brick", "wood", "lit"] as const;
/// yaw і lean — поворот самої брили у світі; opens — за скільки секунд вона виходить із землі, glow — світло в її тріщинах, поки рухається.
export type Block = Pick<StructureBlock, "size" | "yaw" | "lean" | "rise" | "swing" | "finish" | "round"> & { at: Vector3; floor: number; bornAt: number; lasts: number; opens: number; seed: number; glow: number; matter: (typeof MATTERS)[number]; colors: { core: Color; body: Color } };

/// Обтесані брили: виходять із землі, стоять і розсипаються на важкі уламки.
export class EffectBlocks extends InstancedLayer<"iPlace" | "iTurn" | "iSize" | "iLook" | "iBody" | "iCore"> {
  constructor(clock: EffectClock, shared: SharedUniforms, noise: Data3DTexture, isCalm: boolean) {
    const look = { uniforms: { ...shared, uNoise: { value: noise }, uNow: clock.now, uFlow: { value: isCalm ? 0 : 1 } }, vertexShader: VERTEX };
    /// До знімка глибини: дим і тінь кутків мусять бачити брилу як звичайний камінь.
    const solid = { ...look, order: 3, depthWrite: true, fragmentShader: FRAGMENT };
    super(CAPACITY, ["iPlace", "iTurn", "iSize", "iLook", "iBody", "iCore"], [
      { ...solid, shape: buildChippedBox() }, { ...solid, shape: buildChippedDrum(), defines: { ROUND: 1 } },
      { ...look, shape: buildChippedBox(), order: 27, defines: { FORCE: 1 }, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, fragmentShader: FORCE },
    ]);
  }

  raise({ at, floor, yaw, lean, rise, swing, size, finish, round, bornAt, lasts, opens, seed, glow, matter, colors: { core, body } }: Block): number {
    return this.add({
      iPlace: [at.x, at.y, at.z, bornAt], iTurn: [yaw, lean, rise, swing], iSize: [...size, seed], iLook: [lasts, opens, glow, MATTERS.indexOf(matter) * 4 + FINISHES.indexOf(finish)],
      iBody: [body.r, body.g, body.b, floor], iCore: [core.r, core.g, core.b, round],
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

const SECTORS = 5;
/// Такі самі вісім шматків, але круглі збоку: колони, бази, шпилі.
function buildChippedDrum(): BufferGeometry {
  const [spots, faces, cells]: number[][] = [[], [], []];
  const put = (cell: number[], points: readonly number[][], normals: readonly number[][]) => points.forEach((point, at) => { spots.push(...point); faces.push(...normals[at]); cells.push(...cell); });
  for (let quarter = 0; quarter < 4; quarter += 1) for (const level of [-1, 1]) {
    const middle = ((quarter + 0.5) * Math.PI) / 2;
    const cell = [Math.sign(Math.cos(middle)), level, Math.sign(Math.sin(middle))];
    const [low, high] = level < 0 ? [-0.5, 0] : [0, 0.5];
    const turns = Array.from({ length: SECTORS + 1 }, (_, at) => ((quarter + at / SECTORS) * Math.PI) / 2).map((turn) => [Math.cos(turn), Math.sin(turn)]);
    turns.slice(1).forEach(([x1, z1], at) => {
      const [x0, z0] = turns[at];
      const [a, b, c, d] = [[x0 / 2, low, z0 / 2], [x1 / 2, low, z1 / 2], [x1 / 2, high, z1 / 2], [x0 / 2, high, z0 / 2]];
      const [n0, n1] = [[x0, 0, z0], [x1, 0, z1]];
      put(cell, [a, c, b, a, d, c], [n0, n1, n1, n0, n0, n1]);
      put(cell, [[0, high, 0], c, d], [[0, 1, 0], [0, 1, 0], [0, 1, 0]]);
      put(cell, [[0, low, 0], a, b], [[0, -1, 0], [0, -1, 0], [0, -1, 0]]);
    });
    for (const [[x, z], side] of [[turns[0], 1], [turns[SECTORS], -1]] as const) {
      const [e, f, g, h] = [[0, low, 0], [x / 2, low, z / 2], [x / 2, high, z / 2], [0, high, 0]];
      const normal = [z * side, 0, -x * side];
      put(cell, side > 0 ? [e, g, f, e, h, g] : [e, f, g, e, g, h], Array.from({ length: 6 }, () => normal));
    }
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(spots), 3)).setAttribute("normal", new BufferAttribute(new Float32Array(faces), 3)).setAttribute("aCell", new BufferAttribute(new Float32Array(cells), 3));
}

const VERTEX = /* glsl */ `uniform float uNow,uFlow; attribute vec3 aCell; attribute vec4 iPlace,iTurn,iSize,iLook,iBody,iCore; varying vec3 vWorld,vLocal,vSpot,vFace,vBody,vCore; varying vec4 vLook; varying float vUp; flat varying vec3 vSize;
const float FALLS=1.5;
vec3 shake(vec3 p){ return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))))*43758.5)-.5; }
vec3 turnAbout(vec3 v,vec3 axis,float angle){ return mix(axis*dot(axis,v),v,cos(angle))+cross(axis,v)*sin(angle); }
void main(){
  float age=uNow-iPlace.w, lasts=iLook.x; float kind=floor(iLook.w/4.); bool isMine=(kind>2.5)==
#ifdef FORCE
    true;
#else
    false;
#endif
#ifndef FORCE
  isMine=isMine&&(iCore.w>0.)==
#ifdef ROUND
    true;
#else
    false;
#endif
#endif
  if(!isMine||age<0.||age>=lasts||iSize.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float seed=iSize.w; vec3 size=iSize.xyz, chance=shake(vec3(seed*71.,aCell.x*3.+aCell.y*5.,aCell.z*7.+seed));
  /// Шви між шматками не посередині, а кути збиті: рівних коробок у камені немає.
  vec3 inner=1.-abs(position)*2., cut=shake(vec3(seed*31.))*.36+position.yzx*.3*shake(vec3(seed*17.+3.)); vec3 local=(position+inner*cut)*size+shake(position*7.3+seed*13.)*min(size*.13,vec3(.075));
#ifdef FORCE
  local=position*size;
#endif
#ifdef ROUND
  local=position*size+shake(position*7.3+seed*13.)*size*.02; local.xz*=mix(1.,iCore.w,position.y+.5);
#endif
  float rising=clamp(age/iLook.y,0.,1.), up=rising*rising*(2.3-1.3*rising), after=max(age-iLook.y,0.); vec3 base=iPlace.xyz; base.y-=iTurn.z*(1.-up)+uFlow*.05*sin(after*18.)*exp(-after*9.)*step(1.,rising); 
  
#ifdef ROUND
  /// Шпиль вузький, поки йде крізь вежу, й розкривається вже нагорі.
  if(iCore.w<.3) local.xz*=mix(.45,1.,smoothstep(.72,1.,up));
#endif
  vec3 X=vec3(cos(iTurn.x),0.,-sin(iTurn.x)), Z=vec3(sin(iTurn.x),0.,cos(iTurn.x)); float tilt=-iTurn.y; vec3 Y=vec3(0.,1.,0.)*cos(tilt)+Z*sin(tilt), Zt=Z*cos(tilt)-vec3(0.,1.,0.)*sin(tilt); mat3 turn=mat3(X,Y,Zt);
  base+=Z*iTurn.w*sin(3.1416*up)*uFlow+(X*sin(age*18.+seed*9.)+Z*sin(age*15.+seed*5.))*.011*(1.-rising)*uFlow;
  vec3 middle=turn*(aCell*.25*size+vec3(0.,size.y*.5,0.)), part=turn*(local-aCell*.25*size);
  /// Кожен шматок падає, лягає і вгрузає в землю.
  float f=max(age-(lasts-FALLS)-(chance.x+.5)*.35-(.5-aCell.y*.5)*.12,0.)*uFlow; vec3 at=base+middle; 
  if(f>0.){ float high=max(at.y-iBody.w-.06,.01), lands=(.5+sqrt(.25+19.6*high))/9.8, t=min(f,lands); vec3 out1=normalize(turn*(aCell*vec3(.6,.1,1.4))+chance*1.2+1e-4); out1.y=0.; at+=out1*(.5+chance.y*.7)*(t+.25*(1.-exp(-(f-t)*6.))); at.y+=.5*t-4.9*t*t;
    part=turnAbout(part,normalize(chance+vec3(.01,0.,.3)),t*(2.+5.*chance.z)*1.4)*mix(1.,.93,smoothstep(0.,.1,f)); float goes=smoothstep(lasts-.45,lasts,age); at.y-=goes*.3; part*=1.-.6*goes; }
  vWorld=at+part; if(uFlow<.5) vWorld.y-=(size.y+iPlace.y-iBody.w)*smoothstep(lasts-.6,lasts,age);
  vLocal=local+seed*37.; vSpot=position; vFace=normal; vBody=iBody.rgb; vCore=iCore.rgb; vSize=size; vUp=vWorld.y-iBody.w; vLook=vec4(iLook.z*(1.-smoothstep(0.,.35,after)),iLook.w,smoothstep(0.,.2,f),seed);
#ifdef FORCE
  vLook.x=iLook.z*(.25*(1.-rising)+step(1.,rising)*exp(-after*6.));
#endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform sampler3D uNoise; uniform float uDaylight,uNow; ${GLOW_PARS} varying vec3 vWorld,vLocal,vSpot,vFace,vBody,vCore; varying vec4 vLook; varying float vUp; flat varying vec3 vSize;
void main(){
  if(vUp<-.5) discard;
  vec3 eye=normalize(cameraPosition-vWorld), hard=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(hard,eye)<0.) hard=-hard; float kind=floor((vLook.y+.1)/4.), finish=floor(mod(vLook.y+.1,4.)); bool isIce=kind==1., isMarble=kind==2., isBrick=finish==1.;
  vec2 grain=texture(uNoise,vLocal*.7).rg, fine=texture(uNoise,vLocal*2.9).rg; float bed=texture(uNoise,vLocal*vec3(.42,1.27,.42)+vec3(0.,.3*texture(uNoise,vLocal*.23).r,0.)).r, seamed=texture(uNoise,vLocal*vec3(.9,.55,.9)+.31).r;
  /// Відстань до найближчого ребра в метрах: там камінь збитий і світліший.
  vec3 rest=(.5-abs(vSpot))*vSize+abs(vFace)*9.;
#ifdef ROUND
  rest=vec3(9.,abs(vFace.y)>.5?(.5-length(vSpot.xz))*vSize.x:(.5-abs(vSpot.y))*vSize.y,9.);
#endif
  float edge=min(rest.x,min(rest.y,rest.z)), worn=1.-smoothstep(.0,.03+.07*fine.x,edge); float split=1.-smoothstep(.0,.05,abs(seamed-.47)); split*=smoothstep(.45,.65,grain.x)*(isIce?0.:1.);
  float joint=0., tone=isMarble||isIce?1.:.8+.4*fract(vLook.w*91.7); if(isBrick&&abs(vFace.y)<.5){ vec2 wall=vec2(abs(vFace.x)>.5?vLocal.z:vLocal.x,vLocal.y)/vec2(.46,.23); float row=floor(wall.y); wall.x+=mod(row,2.)*.5+.13*sin(row*7.); vec2 cell=fract(wall); vec2 near=min(cell,1.-cell)*vec2(.46,.23); joint=1.-smoothstep(.006,.022,min(near.x,near.y)+(fine.y-.5)*.012); tone=.78+.44*fract(sin(dot(floor(wall),vec2(12.9,78.2))+vLook.w*9.)*4375.5); }
  float pit=smoothstep(.3,.7,grain.x*.6+fine.x*.4); vec3 pigment=vBody*mix(.5,1.02,pit)*(.8+.4*smoothstep(.35,.65,bed))*tone; pigment=mix(pigment,pigment*1.5+.03,worn*.6); pigment*=1.-.72*joint-.6*split*(1.-joint);
  if(isMarble){ float vein=1.-smoothstep(0.,.03,abs(texture(uNoise,vLocal*.55+grain.xyx*.12).r-.5)); pigment=vBody*(.9+.14*pit)*(1.-.28*vein*grain.y*1.6); pigment=mix(pigment,vBody*1.12,worn*.4); }
  if(finish==2.){ float board=vLocal.x*7., fiber=texture(uNoise,vLocal*vec3(5.,.5,5.)).r; pigment=vBody*(.55+.7*fiber)*(.8+.35*fract(floor(board)*.37))*(1.-.7*smoothstep(.08,.0,abs(fract(board)-.5)-.42+.04)); }
  vec3 n=normalize(hard+(vec3(grain.x,fine.x,fine.y)-.45)*(isIce?.1:isMarble?.12:.6)); vec4 lit=readLight(vWorld+hard*.12); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a;
  /// Земля біля підніжжя: свіжий ґрунт на камені й тінь під ним.
  float low=smoothstep(.5,.0,vUp+(grain.y-.5)*.5); if(!isIce) pigment=mix(pigment,vec3(.085,.062,.042),low*(isMarble?.15:.6)); float shaded=mix(1.,.55,smoothstep(.3,0.,vUp)*(1.-max(hard.y,0.)));
  vec3 lamp=lit.rgb*(.5+.8*max(n.y*.4+.5,0.)); vec3 shade=air*(.38+.4*max(n.y,0.)+.32*max(dot(n,normalize(vec3(.85,.6,.12))),0.))+lamp+uFogSun*max(dot(n,uSunWay),0.)*lit.a; vec3 seen=pigment*shade*shaded;
  if(isIce){ float skim=pow(1.-clamp(dot(n,eye),0.,1.),3.); vec3 bounce=reflect(-eye,n); float milk=smoothstep(.35,.7,texture(uNoise,vLocal*.16-eye*.12).r), tall=clamp(vSpot.y+.5,0.,1.); seen=mix(mix(vec3(.1,.14,.16),vBody*vBody*.42,.45),vec3(.78,.85,.88),milk*.12+tall*tall*.12+worn*.34*fine.x)*(air*.85+lamp+uFogSun*lit.a*.35)+(uFogNear*lit.a+uAmbient+lit.rgb)*skim*.55+(uFogSun*lit.a+lit.rgb)*pow(max(dot(bounce,uSunWay),0.),40.)*.5; }
  if(finish==3.) seen=liftGlow(mix(vBody,vCore,.35+.5*pit)*1.3);
  float vein=isIce?0.:split*(1.-worn)+smoothstep(.25,0.,vUp)*.5*fine.x; seen+=liftGlow(mix(vBody,vCore,.4)*vein*vLook.x*1.1);
  gl_FragColor=vec4(applyFog(seen,vWorld,cameraPosition,lit.a),1.); }`;

/// Сила — майже чисте скло: світяться самі ребра, стики поперечин і мить, коли прут замикається.
const FORCE = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform sampler3D uNoise; uniform float uDaylight,uNow; ${GLOW_PARS} varying vec3 vWorld,vLocal,vSpot,vFace,vBody,vCore; varying vec4 vLook; varying float vUp; flat varying vec3 vSize;
void main(){
  /// Внутрішні стінки шматків видно лише в уламках.
  if(vUp<0.||(vLook.z<.01&&dot(abs(vFace),abs(vSpot))<.47)) discard;
  vec3 eye=normalize(cameraPosition-vWorld), n=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(n,eye)<0.) n=-n; vec4 lit=readLight(vWorld); vec3 air=uAmbient+uFogNear*.7*lit.a+lit.rgb+uFogSun*lit.a*.4;
  vec3 rest=(.5-abs(vSpot))*vSize+abs(vFace)*9.; float edge=min(rest.x,min(rest.y,rest.z)), rim=1.-smoothstep(.0,.011+fwidth(edge),edge), skim=pow(1.-clamp(dot(n,eye),0.,1.),2.5);
  float up=vSpot.y+.5, joint=vSize.y>1.?exp(-min(abs(up-.04),min(abs(up-.5),abs(up-.96)))*vSize.y*13.):0.; float drift=.6+.4*texture(uNoise,vWorld*1.4+vec3(0.,uNow*.15,0.)).r, flash=vLook.x;
  float glint=pow(max(dot(reflect(-eye,n),uSunWay),0.),30.)*lit.a, cover=.02+.05*skim+.15*rim*drift+.16*joint; vec3 seen=vBody*air*(.02+.13*skim+.2*rim*drift)+liftGlow(vCore*(joint*.5*(.2+rim)+flash*(.05+.8*rim+.9*joint)))+(uFogSun*lit.a+lit.rgb*.5)*glint*.6;
  gl_FragColor=vec4(seen,cover); }`;
