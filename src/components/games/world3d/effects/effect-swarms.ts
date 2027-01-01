import { BufferAttribute, BufferGeometry, type Color, type Data3DTexture, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { LEAF_PARS } from "./effect-noise";
import { READ_FUNNEL } from "./funnel-path";
import { InstancedLayer } from "./instanced-layer";
import type { SceneDepth } from "./scene-depth";

const CAPACITY = 3200;
/// Порядок збігається з номерами у VERTEX.
const FORMS = ["insect", "leaf", "debris"] as const;
export type SwarmBody = {
  at: Vector3; bornAt: number; lasts: number; opens: number; form: (typeof FORMS)[number]; size: number; seed: number;
  /// Радіус рою, його висота, номер вихору й скільки їх; для пориву замість вихору — напрям.
  /// lean — рій несе лійка вітру з таким нахилом; null — кружляє сам.
  radius: number; height: number; whirl: number; whirls: number; gust: Vector3 | null; lean: number | null; tint: Color; trim: Color;
};

/// Рій рахує відеокарта: кожне тіло знає лише свій вихор і власне число, тож сотні комах не коштують процесорові нічого.
export class EffectSwarms extends InstancedLayer<"iFrom" | "iLook" | "iPath" | "iTint" | "iTrim"> {
  constructor(clock: EffectClock, shared: SharedUniforms, _depth: SceneDepth, noise: Data3DTexture) {
    super(CAPACITY, ["iFrom", "iLook", "iPath", "iTint", "iTrim"], [{ shape: shapeBodies(), order: 3, depthWrite: true, side: 2, uniforms: { ...shared, uNoise: { value: noise }, uNow: clock.now }, vertexShader: VERTEX, fragmentShader: FRAGMENT }]);
  }

  release({ at, bornAt, lasts, opens, form, size, seed, radius, height, whirl, whirls, gust, lean, tint, trim }: SwarmBody) {
    this.add({
      iFrom: [at.x, at.y, at.z, bornAt], iLook: [size, lasts, opens, seed], iPath: gust ? [gust.x, gust.z, radius, -height] : [whirl, whirls, radius, height],
      iTint: [tint.r, tint.g, tint.b, FORMS.indexOf(form)], iTrim: [trim.r, trim.g, trim.b, lean === null ? 0 : 1 + lean],
    });
  }
}

/// aPart: x — вид тіла, y — частина (0 черевце, 1 крило), z — бік крила, w — частка вздовж крила.
function shapeBodies(): BufferGeometry {
  const spots: number[] = [], parts: number[] = [];
  const put = (kind: number, part: number, corners: readonly (readonly [number, number, number, number, number])[]) => corners.forEach(([x, y, z, side, along]) => { spots.push(x, y, z); parts.push(kind, part, side, along); });
  const rings = [[-0.5, 0], [-0.28, 0.095], [0.02, 0.085], [0.2, 0.12], [0.38, 0.09], [0.5, 0]] as const;
  for (let at = 0; at + 1 < rings.length; at += 1) for (let side = 0; side < 5; side += 1) {
    const place = ([z, radius]: readonly [number, number], turn: number): [number, number, number, number, number] => [Math.sin((turn / 5) * Math.PI * 2) * radius, Math.cos((turn / 5) * Math.PI * 2) * radius, z, 0, 0];
    const [a, b, c, d] = [place(rings[at], side), place(rings[at], side + 1), place(rings[at + 1], side), place(rings[at + 1], side + 1)];
    put(0, 0, [a, b, c, b, d, c]);
  }
  for (const side of [1, -1]) for (const [back, long, wide] of [[0.2, 0.72, 0.26], [0.04, 0.56, 0.3]]) {
    const outline = [[0, 0], [0.45, 0.5], [0.85, 0.34], [1, -0.06], [0.7, -0.5], [0.25, -0.42]].map(([along, off]): [number, number, number, number, number] => [side * along * long, 0.07, back + off * wide - along * 0.16, side, along]);
    for (let at = 1; at + 1 < outline.length; at += 1) put(0, 1, [outline[0], outline[at], outline[at + 1]]);
  }
  const leaf = (along: number, side: number): [number, number, number, number, number] => [side * Math.sin(Math.PI * Math.min(1, along * 0.93 + 0.04)) ** 0.8 * 0.26, Math.abs(side) * 0.09 + (along - 0.5) ** 2 * 0.35, along - 0.5, side, along];
  for (let row = 0; row < 6; row += 1) for (const side of [-1, 1]) {
    const [low, high] = [row / 6, (row + 1) / 6];
    put(1, 1, [leaf(low, 0), leaf(low, side), leaf(high, 0), leaf(low, side), leaf(high, side), leaf(high, 0)]);
  }
  /// Грудка чи тріска: кутастий шматок без жодної рівної грані.
  const top = [0.04, 0.42, 0.1], low = [-0.06, -0.36, -0.04];
  const belt = [[0.24, 0.05, 0.1], [0.02, -0.06, 0.3], [-0.27, 0.08, 0.03], [-0.05, 0, -0.26]];
  belt.forEach((corner, at) => { const next = belt[(at + 1) % belt.length]; for (const face of [[top, next, corner], [low, corner, next]]) put(2, 0, face.map(([x, y, z]): [number, number, number, number, number] => [x, y, z, 0, 0])); });
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(spots), 3));
  shape.setAttribute("aPart", new BufferAttribute(new Float32Array(parts), 4));
  return shape;
}

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 aPart,iFrom,iLook,iPath,iTint,iTrim; varying vec3 vWorld,vTint,vTrim; varying vec4 vPart; varying float vLeafRoll;
${READ_FUNNEL}
float roll(float at){ return fract(sin(at*127.1+iLook.w*311.7)*43758.5453); }
/// Спершу рій стоїть суцільною завісою над усією зоною, а тоді стягується у вихори; кожне пʼяте тіло лишається між ними.
vec3 findSpot(float age){
  float a=roll(1.)*6.2832, share=roll(2.), up=roll(3.); vec3 flit=vec3(sin(age*(5.+4.*roll(4.))+a),sin(age*(6.+5.*roll(5.))+a*2.),cos(age*(5.5+4.*roll(6.))+a*3.));
  if(iTrim.w>.5){
    float climb=fract(up+age*(.07+.13*share)); float open=mix(.22,1.,1.-pow(1.-clamp(age/iLook.z,0.,1.),2.)); float turn=a-age*(2.6+3.2*roll(4.)); float out1=mix(.55,1.18,sqrt(roll(5.)))+.14*sin(age*2.1+a*3.);
    vec2 axis=findFunnelAxis(climb,age,iTrim.w-1.,iFrom.xyz); return vec3(axis.x,climb*iPath.w*open+.05,axis.y)+vec3(cos(turn),.0,sin(turn))*iPath.z*findFunnelGirth(climb)*out1*mix(.45,1.,open)+flit*.03; }
  if(iPath.w<0.){ float far=iPath.z*2.6, run=fract(share+age*.9)*far-far*.5; vec3 way=vec3(iPath.x,0.,iPath.y), side=vec3(-way.z,0.,way.x); return way*run+side*(roll(7.)-.5)*iPath.z*1.5+vec3(0.,(.12+.88*up)*-iPath.w+sin(run*2.+a)*.22,0.)+flit*.06; }
  float drawn=smoothstep(iLook.z*.6,iLook.z*2.4,age)*(iPath.y>1.5?step(.2,roll(10.)):1.), turn=iPath.x/iPath.y*6.2832; float wander=age*.32; float home=iPath.y>1.5?.56:0.;
  vec3 veil=vec3(sin(a+age*.5)*sqrt(share)*iPath.z*.95,(.06+.9*up)*iPath.w*.8,cos(a+age*.5)*sqrt(share)*iPath.z*.95);
  vec3 middle=vec3(sin(turn+wander),0.,cos(turn+wander))*home*iPath.z; float climb=fract(up+age*.16*(.6+share)); float girth=(iPath.y>1.5?min(iPath.z*.3,.62):iPath.z*.8)*(.22+.78*climb)*(.72+.4*share); float spin=a+age*(5.2-2.6*climb)*(mod(iPath.x,2.)<.5?1.:-1.);
  vec3 coil=middle+vec3(sin(spin)*girth,climb*iPath.w,cos(spin)*girth); coil.xz+=vec2(sin(age*1.1+iPath.x+climb*3.),cos(age*.9+iPath.x*2.+climb*2.4))*.24*climb;
  return mix(veil,coil,drawn)+flit*mix(.17,.07,drawn);
}
void main(){
  float age=uNow-iFrom.w, life=age/iLook.y; if(age<0.||life>=1.||iLook.x<=0.||abs(aPart.x-iTint.w)>.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float late=roll(9.)*.5*iLook.z, shown=smoothstep(late,late+.25,age)*(1.-smoothstep(.8+.12*roll(8.),.88+.12*roll(8.),life)); if(shown<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  if(iTrim.w>.5){ float climb=fract(roll(3.)+age*(.07+.13*roll(2.))); shown*=smoothstep(0.,.05,climb)*smoothstep(1.,.86,climb); }
  vec3 here=findSpot(age), ahead=findSpot(age+.03)-here; vec3 way=normalize(ahead+vec3(1e-4,0.,0.)), side=normalize(cross(vec3(0.,1.,0.),way)+vec3(1e-4)), up=cross(way,side); vec3 p=position;
  if(aPart.x<.5&&aPart.y>.5){ float beat=sin(uNow*(46.+16.*roll(11.))+roll(12.)*6.28)*.95+.25; float reach=abs(p.x); p=vec3(sign(p.x)*reach*cos(beat),p.y+reach*sin(beat),p.z); }
  if(aPart.x>.5){ float t=age*(5.+6.*roll(11.))+roll(12.)*6.28, c=cos(t), s=sin(t); p.xy=mat2(c,s,-s,c)*p.xy; float t2=age*(3.+4.*roll(13.)); c=cos(t2); s=sin(t2); p.yz=mat2(c,s,-s,c)*p.yz; }
  vWorld=iFrom.xyz+here+(side*p.x+up*p.y+way*p.z)*iLook.x*(.7+.6*roll(14.))*(abs(aPart.x-1.)<.5?.62:1.)*shown; vLeafRoll=roll(16.); vTint=iTint.rgb*(.7+.6*roll(15.)); vTrim=iTrim.rgb; vPart=aPart; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform sampler3D uNoise; varying vec3 vWorld,vTint,vTrim; varying vec4 vPart; varying float vLeafRoll;
${LEAF_PARS}
void main(){
  vec3 eye=normalize(cameraPosition-vWorld), n=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(n,eye)<0.) n=-n; vec4 lit=readLight(vWorld+n*.1); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3; float sun=dot(n,uSunWay);
  vec3 pigment=vTint; vec3 seen=vec3(0.);
  if(vPart.y>.5){ bool isLeaf=vPart.x>.5; float rib=smoothstep(.12,.02,abs(vPart.z)); pigment=isLeaf?shadeLeaf(mix(vTint,vTrim,gl_FrontFacing?1.:0.),vLeafRoll)*(.85-.25*rib):vTrim*(.55+.45*vPart.w); seen=pigment*(uFogSun*max(-sun,0.)*lit.a*.7+air*.2);
    /// Крильце майже прозоре: пропускає половину точок, зате ловить відблиск.
    if(!isLeaf&&ditherNoise(gl_FragCoord.xy)>.62) discard; seen+=isLeaf?vec3(0.):air*.55*pow(max(dot(reflect(-eye,n),normalize(vec3(.3,.9,.2))),0.),10.); }
  vec3 shade=air*(.5+.4*max(n.y,0.)+.25*max(dot(n,normalize(vec3(.55,.3,.45))),0.))+uFogSun*max(sun,0.)*lit.a; float shell=vPart.y<.5?pow(max(dot(reflect(-eye,n),normalize(vec3(.3,.9,.2))),0.),18.)*.5:0.; gl_FragColor=vec4(pigment*(shade+.015)+seen+air*shell,1.);
}`;
