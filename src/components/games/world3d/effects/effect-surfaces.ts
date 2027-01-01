import { Color, CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Data3DTexture, type Vector3 } from "three";
import { PRISM_HUES } from "@/rules/world3d/spells/presentation-parts";
import type { SurfaceStep } from "@/rules/world3d/spells/effect-steps";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { COLOR_PARS, type SceneDepth } from "./scene-depth";
import { InstancedLayer } from "./instanced-layer";

const CAPACITY = 64;
/// Порядок збігається з номерами у шейдерах.
const LOOKS = ["weave", "cloth", "murk", "rock", "pane", "fissure", "crater", "mirror", "glass", "prism"] as const satisfies readonly (SurfaceStep["look"] | "fissure" | "crater" | "mirror")[];
const FORMS: readonly SurfaceStep["form"][] = ["upright", "dome", "plate"];
const MOTIONS: readonly SurfaceStep["motion"][] = ["fade", "rise", "fall", "close", "roll", "sweep"];
export type Surface = {
  look: (typeof LOOKS)[number];
  form: SurfaceStep["form"]; motion: SurfaceStep["motion"]; at: Vector3; yaw: number; width: number; height: number; bend: number; bornAt: number; lasts: number; seed: number; body: Color; edge: Color; opacity: number; band?: number;
};

/// Заповнені напівпрозорі полотна, плити й розломи однією програмою: малюнок тче шум, а не текстура.
export class EffectSurfaces extends InstancedLayer<"iFrom" | "iSpan" | "iForm" | "iBody" | "iEdge"> {
  constructor(clock: EffectClock, shared: SharedUniforms, depth: SceneDepth, noise: Data3DTexture, isCalm: boolean) {
    super(CAPACITY, ["iFrom", "iSpan", "iForm", "iBody", "iEdge"], [{ shape: new PlaneGeometry(1, 1, 32, 24), order: 6, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, defines: { FLOW: isCalm ? "0." : "1.", ...(depth.hasColor ? { SHOWN: 1 } : {}) }, uniforms: { ...shared, ...depth.uniforms, uNoise: { value: noise }, uNow: clock.now }, vertexShader: VERTEX, fragmentShader: FRAGMENT }]);
  }

  lay({ look, form, motion, at, yaw, width, height, bend, bornAt, lasts, seed, body, edge, opacity, band = 0 }: Surface) {
    this.add({ iFrom: [at.x, at.y, at.z, bornAt], iSpan: [width, height, yaw, lasts], iForm: [LOOKS.indexOf(look) + band, FORMS.indexOf(form), MOTIONS.indexOf(motion), seed], iBody: [body.r, body.g, body.b, opacity], iEdge: [edge.r, edge.g, edge.b, bend] });
  }
}

const HUES = PRISM_HUES.map((hue) => { const { r, g, b } = new Color(hue); return `vec3(${r},${g},${b})`; }).join();

const VERTEX = /* glsl */ `uniform float uNow; attribute vec4 iFrom,iSpan,iForm,iBody,iEdge; varying vec3 vWorld,vSpan; varying vec2 vUv; varying vec4 vForm,vBody,vEdge; varying float vLife,vOpen,vLift;
void main(){
  float age=uNow-iFrom.w; float life=age/iSpan.w; if(age<0.||life>=1.||iSpan.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float shape=iForm.y, motion=iForm.z, bend=iEdge.w; vec3 local; vOpen=1.; vLift=0.;
  if(shape<.5){ local=vec3((uv.x-.5)*iSpan.x,uv.y*iSpan.y,0.); if(bend>0.){ float a=(uv.x-.5)*bend; local.xz=vec2(sin(a),cos(a))*iSpan.x/bend; vOpen=step(bend,6.); } if(iForm.x>.5&&iForm.x<1.5) local.x+=sin(uv.y*7.-age*3.*FLOW+iForm.w*6.)*.06*iSpan.y*uv.y; }
  else if(shape<1.5){ float a=uv.x*6.2832, b=uv.y*1.5708; local=vec3(cos(a)*cos(b)*iSpan.x*.5,sin(b)*iSpan.y,sin(a)*cos(b)*iSpan.x*.5); vOpen=0.; }
  else { local=vec3((uv.x-.5)*iSpan.x,0.,(uv.y-.5)*iSpan.y); if(motion==4.){ float phase=fract(uv.y*3.-age*.7*FLOW); vLift=smoothstep(0.,.3,phase)*smoothstep(.85,.55,phase)*sin(3.1416*uv.x)*smoothstep(0.,.5,age+1.-FLOW); local.y=bend*vLift; } }
  float settle=(1.-smoothstep(0.,.55,age))*FLOW; if(motion==3.) local.z+=settle*iSpan.x*.9; if(motion==5.) local.y+=mix(.9,(1.-life)*1.7,FLOW);
  float c=cos(iSpan.z), s=sin(iSpan.z); vWorld=iFrom.xyz+vec3(c*local.x+s*local.z,local.y,c*local.z-s*local.x);
  vUv=uv; vSpan=vec3(iSpan.xy,age); vForm=iForm; vBody=iBody; vEdge=iEdge; vLife=life; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }`;

const FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform float uNow; uniform sampler3D uNoise; uniform vec4 uSceneLens; ${COLOR_PARS} varying vec3 vWorld,vSpan; varying vec2 vUv; varying vec4 vForm,vBody,vEdge; varying float vLife,vOpen,vLift;
float dice(float n){ return fract(sin(n*91.7+vForm.w*417.3)*43758.5453); }
float zig(float s){ return mix(dice(floor(s)),dice(floor(s)+1.),fract(s))-.5; }
vec3 findAir(vec3 n){ vec4 lit=readLight(vWorld+n*.25); vec3 air=uAmbient*.9*mix(.25,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3; return air*(.3+.9*max(dot(n,uSunWay),0.)*lit.a+.6*max(n.y,0.)); }
void main(){
  float look=vForm.x, motion=vForm.z, age=vSpan.z, t=uNow*FLOW; vec2 size=vSpan.xy, m=vUv*size; bool plate=vForm.y>1.5;
  float fade=smoothstep(0.,.14,age)*smoothstep(1.,.72,vLife); float lead=0.;
  if(FLOW>0.&&(motion==1.||motion==2.)){ float along=motion==1.?vUv.y:1.-vUv.y; float front=age*2.2-along; if(front<0.) discard; lead=smoothstep(.16,0.,front); }
  float side=mix(1.,smoothstep(0.,.14,min(vUv.x,1.-vUv.x)),vOpen);
  vec2 n=texture(uNoise,vWorld*.7+vec3(0.,-t*.12,vForm.w*3.)).rg; vec3 color=vec3(0.); float cover=0.;
  if(look<.5){
    float warpAt=m.x*1.7+(n.x-.5)*.6, weftAt=m.y*2.6+sin(m.x*2.6+t*2.)*.24; float warp=pow(.5+.5*cos(warpAt*6.2832),5.), weft=pow(.5+.5*cos(weftAt*6.2832),8.); float over=mod(floor(warpAt+.5)+floor(weftAt+.5),2.);
    float thread=max(warp*(.7+.3*over),weft*(1.-.5*over)); float body=side*smoothstep(1.,.8,vUv.y+(n.y-.5)*.3)*smoothstep(0.,.1,vUv.y+(n.x-.5)*.12);
    cover=vBody.a*(.5+.3*thread)*body; color=vBody.rgb*cover*(.8+.4*n.x)+vEdge.rgb*thread*body*.45;
  } else if(look<1.5){
    float fold=sin(m.x*10.+sin(m.y*2.6+t*2.4)*1.5+(n.x-.5)*5.); float hem=smoothstep(0.,.07,vUv.y-n.y*.16)*smoothstep(1.,.9,vUv.y+(n.x-.5)*.12);
    cover=vBody.a*(.55+.3*fold+.3*(n.x-.5))*side*hem; color=vBody.rgb*(.75+.55*fold)*cover+vEdge.rgb*(lead*1.6+smoothstep(.8,1.,fold)*.3)*side*hem;
  } else if(look<2.5){
    /// Широка стіна мряки (ширша за 8 м) клубочиться великими мʼякими валами, а не дрібним крапом.
    float broad=step(8.,size.x); vec2 churn=texture(uNoise,vWorld*(vForm.y>.5?.35:mix(1.3,.3,broad))+vec3(t*.06,-t*.2,vForm.w)).rg;
    float rim=vForm.y>.5?(churn.x-.3)*2.6:min(min(min(vUv.x,1.-vUv.x)*2.6+1.-vOpen,vUv.y*3.+.2),(1.-vUv.y)*1.6)+(churn.x-.56)*2.4;
    float soft=vForm.y>.5?1.:mix(smoothstep(0.,.75,abs(cos(vUv.x*6.2832))),1.,vOpen); cover=smoothstep(0.,.45,rim)*soft*vBody.a; float burn=smoothstep(.24,.05,rim)*smoothstep(-.03,.05,rim)*soft;
    if(vForm.y>.5) burn=burn*.45+smoothstep(.07,0.,vUv.y)*.8;
    color=vBody.rgb*mix(.3+churn.y,.6+.5*churn.y,broad)*cover+vEdge.rgb*burn*(vForm.y>.5?1.8:.7);
  } else if(look<3.5){
    vec3 flatn=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(flatn,cameraPosition-vWorld)<0.) flatn=-flatn;
    vec2 grain=texture(uNoise,vWorld*(plate?.55:1.7)+vForm.w).rg; float vein=smoothstep(.022,0.,abs(texture(uNoise,vWorld*.9+vForm.w*7.).r-.5));
    float border=plate?smoothstep(0.,.08,min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y))+(grain.x-.5)*.14):mix(1.,smoothstep(0.,.1,min(vUv.x,1.-vUv.x)-grain.y*.2+.04),vOpen)*smoothstep(0.,.05,vUv.y-grain.y*.1)*smoothstep(0.,.05,1.-vUv.y-grain.x*.16);
    cover=vBody.a*border*(.75+.5*grain.y); cover=min(cover,.96); color=vBody.rgb*(plate?(.45+1.1*smoothstep(.3,.7,grain.x))*mix(.3,1.2,vLift):.35+1.1*smoothstep(.3,.7,grain.x))*(findAir(flatn)+.03)*cover+vEdge.rgb*border*(plate?smoothstep(.8,1.,vLift)*.2:vein*(.6+.4*sin(t*3.+vWorld.y*6.))*.7);
  } else if(look<4.5){
    vec2 edge=min(m,size-m); float frame=smoothstep(.09,.05,min(edge.x,edge.y)); vec2 cell=abs(fract(m/.48)-.5)*.48; float bar=smoothstep(.026,.008,.24-max(cell.x,cell.y));
    cover=min(.9,vBody.a*(.5+.4*n.x)+.6*max(frame,bar*.6)); color=vBody.rgb*cover+vEdge.rgb*(frame*1.2+bar*.4+lead*1.5);
  } else if(look<5.5){
    float line=(zig(m.y*.6)*.45+zig(m.y*1.9)*.25+zig(m.y*5.5)*.1)*size.x*.75; float off=(vUv.x-.5)*size.x-line;
    float taper=pow(max(sin(3.1416*(vUv.y*.9+.05)),0.),.7); float wide=size.x*.07*taper*(.6+.8*dice(floor(m.y*1.9)+9.)); float d=abs(off)-wide;
    for(float fork=0.;fork<3.;fork++){ float from=.2+.25*fork; float run=(vUv.y-from)*size.y; float reach=size.y*.14; if(run<0.||run>reach) continue; float lean=(dice(fork+3.)>.5?1.:-1.)*.55; d=min(d,abs(off-run*lean-zig(m.y*4.+fork)*.14)-wide*.55*(1.-run/reach)); }
    float shown=FLOW>0.?smoothstep(0.,.03,age/.8-vUv.y):1.; float hole=smoothstep(.02,-.02,d), lip=smoothstep(.16,.01,d)*(1.-hole);
    cover=(hole*.96+lip*.7*smoothstep(.2,.7,n.x+.25))*shown; color=(vBody.rgb*lip*.4*(findAir(vec3(0.,1.,0.))+.08)*(.5+n.y)+vec3(.003)*hole)*shown+vEdge.rgb*vEdge.w*hole*shown*smoothstep(0.,-.09,d)*(.6+.8*n.y);
  } else if(look<6.5){
    vec2 p=(vUv-.5)*2.; float r=length(p); vec2 grain=texture(uNoise,vWorld*.9+vForm.w).rg; float spoke=smoothstep(.09,0.,abs(fract(atan(p.y,p.x)*1.43+zig(r*7.)*.6+vForm.w)-.5))*smoothstep(1.,.45,r)*step(.2,r);
    float wave=FLOW>0.?min(1.,age*2.2):.9; float ring=smoothstep(.1,0.,abs(r-wave+(grain.y-.5)*.12))*(1.-smoothstep(.2,.9,age)); float rim=smoothstep(.09,.01,abs(r-.68+(grain.y-.5)*.22)); float pit=smoothstep(.7,.3,r+(grain.x-.5)*.55);
    float hot=smoothstep(2.4,.2,age); cover=max(pit*.85,max(spoke*.75,rim*.85)); color=vec3(.012,.009,.006)*cover+vBody.rgb*rim*.5*findAir(vec3(0.,1.,0.))+vEdge.rgb*(ring*2.6+(spoke+rim*.7+pit*smoothstep(.55,.75,grain.y))*vEdge.w*hot);
  } else if(look<7.5){
    /// Скол дзеркала: косі краї, фаска зі своїм нахилом і відбите подвірʼя замість власного світла.
    vec2 q=m-size*.5; vec4 gaps=vec4(size.x*.5-abs(q.x)-.07*(1.+sin(q.y*(1.3+vForm.w))),size.y*.5-q.y-q.x*.34-.17*size.x,q.y+size.y*.5,size.x*.5+q.x-(q.y+size.y*.5-.8*size.y)*.5); float gap=min(min(gaps.x,gaps.y),min(gaps.z,gaps.w)); if(gap<0.) discard;
    vec3 eye=normalize(cameraPosition-vWorld), face=normalize(cross(dFdx(vWorld),dFdy(vWorld))); if(dot(face,eye)<0.) face=-face; float bevel=smoothstep(.05,.04,gap); vec3 lean=normalize(face+vec3((n.x-.5)*.05,(n.y-.5)*.05+bevel*(gap==gaps.y?.5:-.12),0.)+bevel*.35*(gap==gaps.x?sign(q.x):0.)*vec3(cos(1.57+vForm.w),0.,sin(1.57+vForm.w)));
    vec3 way=reflect(-eye,lean); vec4 lit=readLight(vWorld+way*1.6); float sky=smoothstep(-.08,.12,way.y+(texture(uNoise,way*1.4+vForm.w).r-.5)*.5); vec3 seen=mix(uAmbient*.35+lit.rgb*.55,uFogNear*1.5+uFogSun*pow(max(dot(way,uSunWay),0.),12.)*lit.a,sky)+lit.rgb*.35;
    float gleam=smoothstep(.12,0.,abs(vUv.x*.6+vUv.y-age*2.6+.2))*FLOW; color=vBody.rgb*seen*(.75+.5*bevel)+vEdge.rgb*gleam*.35*(uFogNear+lit.rgb); cover=mix(.8,.96,bevel); color*=cover;
  } else if(look<8.5){
    /// Гладке скло: крізь нього видно все, а видає його відблиск, що пливе, і кола від дотиків, які гнуть те, що за ним.
    bool isDome=vForm.y>.5; vec2 area=isDome?size*vec2(3.1416,1.57):size, q=vUv*area; vec4 lit=readLight(vWorld); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.8*lit.a+lit.rgb*1.2;
    float beat=age/1.1+vForm.w, k=floor(beat), r=fract(beat); vec2 spot=vec2(.2+.6*dice(k+1.),isDome?.15+.45*dice(k+5.):.2+.55*dice(k+5.))*area; float away=length(q-spot)-r*1.3; float ripple=(exp(-away*away*90.)+.5*exp(-(away+.22)*(away+.22)*140.))*(1.-r)*FLOW;
    float band=fract((q.x*.45+q.y*.6)*.3-t*.3+vForm.w)-.5; float sheen=exp(-band*band*70.)*(.7+.6*n.x);
    float lip=smoothstep(.06,0.,isDome?q.y:min(min(q.x,area.x-q.x),min(q.y,area.y-q.y)))+lead;
    float bend=clamp(ripple+sheen*.7,0.,1.); cover=clamp(vBody.a+bend*.6,0.,.95);
#ifdef SHOWN
    vec3 behind=texture(uSceneColor,(gl_FragCoord.xy+vec2(14.,9.)*(ripple+sheen*.4)+(n-.5)*6.*bend)*uSceneLens.zw).rgb;
#else
    vec3 behind=air*.5;
#endif
    color=behind*(cover-vBody.a)+vBody.rgb*vBody.a*(air*.7+.25)+air*(sheen*.16+ripple*.45)+vEdge.rgb*lip*(.5+.5*air);
    if(isDome&&vEdge.w>0.){ float skim=pow(max(1.-abs(dot(normalize(cross(dFdx(vWorld),dFdy(vWorld))),normalize(cameraPosition-vWorld))),0.),2.)*vEdge.w; cover=min(.95,cover+skim*.55); color+=mix(vBody.rgb,vEdge.rgb,.5)*skim*(.45+.4*air); }
  } else {
    /// Сім завіс світла одна за одною: кожна має свій гребінь на своїй висоті й звисає з нього трохи більше ніж на ярус, тож накладання майже не дорожче за один шар.
    const vec3 HUES[7]=vec3[7](${HUES}); float band=look-9.;
    float wave=.022*sin(m.x*1.5-t*1.7+band*1.9)+.012*sin(m.x*3.9+t*2.4+band*4.), share=((6.65-band)/7.+wave-vUv.y)*7.; if(share<-.06||share>1.3) discard;
    float line=smoothstep(.2,.02,abs(share-.14)), veil=share>.14?1.-(share-.14)/1.16:0.; float ray=pow(.5+.5*sin(m.x*6.+2.2*sin(m.x*1.7+t*1.4+band*2.3)),2.);
    cover=side*min(.92,2.*vBody.a*(.82*line+veil*(.28+.34*ray+.2*(n.x-.5)))); color=HUES[int(band+.5)]*cover*(1.15+.55*line+.5*ray+2.*lead)+vec3(.22)*line*line*ray*side;
  }
  cover*=fade; color*=fade; if(cover<.006&&max(color.r,max(color.g,color.b))<.006) discard; gl_FragColor=vec4(color,cover); }`;
