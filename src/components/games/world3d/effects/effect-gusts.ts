import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import { READ_FRONT, type EffectClock } from "./effect-clock";
import { READ_FUNNEL } from "./funnel-path";
import { InstancedLayer } from "./instanced-layer";
import { DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

const CAPACITY = 12;
const ROWS = 26;
const AROUND = 44;
/// Частка радіуса лійки й швидкість кожної оболонки: внутрішня вузька й швидка, зовнішня тягнеться клаптями.
const LAYERS = [{ share: 0.5, speed: 3.4, cover: 0.9 }, { share: 0.78, speed: 2.3, cover: 0.8 }, { share: 1.06, speed: 1.4, cover: 0.6 }];
export type Gust = { at: Vector3; bornAt: number; lasts: number; opens: number; radius: number; tall: number; lean: number; swirl: number; strength: number; glow: number; seed: number; isCalm: boolean; colors: { body: Color; edge: Color; dark: Color } };

/// Обʼєм лійки малюється в малому полотні й дрібного не вміє: рвані смуги вітру лежать на оболонках у повному кадрі.
export class EffectGusts extends InstancedLayer<"iFrom" | "iLook" | "iPath" | "iBody" | "iEdge" | "iDark"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iLook", "iPath", "iBody", "iEdge", "iDark"], [{
      shape: shapeShell(), order: 31, side: DoubleSide, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now },
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
    }]);
  }

  spin({ at, bornAt, lasts, opens, radius, tall, lean, swirl, strength, glow, seed, isCalm, colors: { body, edge, dark } }: Gust) {
    LAYERS.forEach(({ share, speed, cover }, index) => this.add({
      iFrom: [at.x, at.y, at.z, bornAt], iLook: [radius, tall, lasts, opens], iPath: [lean, share, isCalm ? 0 : speed * swirl, seed + index * 0.37],
      iBody: [body.r, body.g, body.b, Math.min(1, strength * cover)], iEdge: [edge.r, edge.g, edge.b, glow], iDark: [dark.r, dark.g, dark.b, isCalm ? 0 : 1],
    }));
  }
}

function shapeShell(): BufferGeometry {
  const spots: number[] = [], faces: number[] = [];
  for (let row = 0; row <= ROWS; row += 1) for (let side = 0; side <= AROUND; side += 1) {
    spots.push(row / ROWS, side / AROUND, 0);
    if (row === ROWS || side === AROUND) continue;
    const at = row * (AROUND + 1) + side;
    faces.push(at, at + 1, at + AROUND + 1, at + 1, at + AROUND + 2, at + AROUND + 1);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(spots), 3));
  shape.setIndex(faces);
  return shape;
}

const VERTEX = /* glsl */ `uniform float uNow; ${READ_FRONT}${READ_FUNNEL} attribute vec4 iFrom,iLook,iPath,iBody,iEdge,iDark; varying vec3 vWorld,vOut; varying vec4 vFacts,vPath,vBody,vEdge; varying vec3 vDark;
void main(){
  float age=uNow-iFrom.w, life=age/iLook.z; if(age<0.||life>=1.||iLook.x<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float open=findFront(age/iLook.w), flow=age*iDark.w, high=position.x*(.86+.16*sin(iPath.w*31.)), a=position.y*6.2831853; float tall=iLook.y*mix(.22,1.,open), reach=iLook.x*mix(.45,1.,open);
  /// Оболонка зімʼята: кожна пласка по-своєму й обертається разом зі своїм потоком.
  float turn=a-flow*iPath.z*.8+iPath.w*9.; float crush=1.+.13*sin(turn*2.+high*5.)+.07*sin(turn*3.-high*9.+flow); vec2 axis=findFunnelAxis(high,flow,iPath.x,iFrom.xyz); vec3 out3=vec3(cos(a),0.,sin(a));
  vWorld=iFrom.xyz+vec3(axis.x,high*tall,axis.y)+out3*reach*findFunnelGirth(high)*iPath.y*crush; vOut=normalize(out3-vec3(0.,.35,0.)); vFacts=vec4(high,position.y,age,smoothstep(1.-min(.32,1.3/iLook.z),1.,life)); vPath=vec4(flow*iPath.z,high*tall,iPath.w,open); vBody=iBody; vEdge=iEdge; vDark=iDark.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS}${DEPTH_PARS} uniform sampler3D uNoise; uniform float uDaylight; ${GLOW_PARS} varying vec3 vWorld,vOut; varying vec4 vFacts,vPath,vBody,vEdge; varying vec3 vDark;
vec2 readNoise(vec3 p){ return texture(uNoise,p).rg; }
/// Шум має період 1, тож ціле число обертів у його висоті скручує смуги в гвинт без шва.
vec2 readWind(float turn, float round, float rise, float twist, float seed){ float a=turn*6.2831853; return readNoise(vec3(cos(a)*round,rise+turn*twist,sin(a)*round)+seed); }
void main(){
  float high=vFacts.x, up=vPath.y, spun=vPath.x/6.2831853; vec3 away=vWorld-cameraPosition; float enter=length(away); vec3 ray=away/enter, n=normalize(vOut); float facing=abs(dot(normalize(n.xz),normalize(ray.xz)));
  float turn=vFacts.y+spun; vec2 broad=readWind(turn,.16,up*.95,1.,vPath.z), fine=readWind(turn,.3,up*2.7,3.,vPath.z*2.), clump=readWind(vFacts.y+spun*.6,.3,up*.3,0.,vPath.z*3.);
  float streak=broad.x*.55+fine.y*.5, holes=smoothstep(.3,.5,clump.x+.12*(fine.x-.48)); float torn=(1.-smoothstep(.55,1.,high+(clump.y-.45)*.9+(broad.y-.45)*.3))*smoothstep(0.,.06,high);
  float behind=findSceneWay(ray)-enter; float cover=smoothstep(.43,.66,streak)*holes*torn*smoothstep(.02,.2,facing)*mix(1.25,.85,facing)*smoothstep(0.,.22,behind)*mix(.4,1.,smoothstep(.3,2.4,behind))*smoothstep(.6,1.6,enter)*(1.-vFacts.w)*vBody.w*smoothstep(0.,.25,vPath.w); if(cover<.012) discard;
  vec4 lit=readLight(vWorld); vec3 key=normalize(uSunWay+vec3(0.,.4,0.)); float side=clamp(dot(n,key)*.55+.5,0.,1.), grain=smoothstep(.45,.62,streak); vec3 air=uFogNear*1.05*mix(.35,1.,lit.a)+uAmbient*.4+lit.rgb*1.1;
  vec3 tone=mix(mix(vDark,vEdge.rgb,.12+.88*grain),vBody.rgb,grain*side*.95); vec3 seen=tone*(air*mix(.5,1.1,side)+uFogSun*.5*lit.a*side*side);
  if(vEdge.w>0.){ float heat=grain*.9+(1.-high)*.35; seen=mix(seen,liftGlow(mix(vEdge.rgb*.7,vBody.rgb*1.8,smoothstep(.3,1.,heat))),vEdge.w); }
  cover=min(cover,.85); gl_FragColor=vec4(seen*cover,cover); }`;
