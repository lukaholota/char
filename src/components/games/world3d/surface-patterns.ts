import { CLOUD_LAYER, SURFACE_LAYERS, type SurfaceLayer } from "./surface-layers";
import { findPhotoTone } from "./surface-photos";

const HELPERS = /* glsl */ `
float hash1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec2 wrap(vec2 p, vec2 per){ return p-per*floor(p/per); }
float noise(vec2 p, vec2 per){
  vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  float a=hash1(wrap(i,per)), b=hash1(wrap(i+vec2(1,0),per)), c=hash1(wrap(i+vec2(0,1),per)), d=hash1(wrap(i+vec2(1,1),per));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
float fbm(vec2 uv, vec2 per, int octaves){
  float sum=0., weight=.5, total=0.;
  for(int i=0;i<octaves;i++){ sum+=weight*noise(uv*per, per); total+=weight; weight*=.52; per*=2.; }
  return sum/total;
}
struct Cell { float near; float edge; vec2 id; vec2 offset; };
Cell cells(vec2 uv, vec2 per, float chaos){
  vec2 p=uv*per, i=floor(p), f=fract(p); Cell found; found.near=9.; found.edge=9.; vec2 best=vec2(0.);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), id=wrap(i+g,per); vec2 r=g+mix(vec2(.5),hash2(id),chaos)-f; float d=dot(r,r); if(d<found.near){ found.near=d; best=r; found.id=id; found.offset=r; } }
  for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 g=vec2(x,y), id=wrap(i+g,per); vec2 r=g+mix(vec2(.5),hash2(id),chaos)-f; vec2 way=r-best; if(dot(way,way)>.0001) found.edge=min(found.edge, dot(.5*(best+r), normalize(way))); }
  found.near=sqrt(found.near); return found;
}
struct Block { float edge; vec2 id; vec2 local; };
Block blocks(vec2 uv, vec2 count, float shift, float unevenness){
  float row=floor(uv.y*count.y); float offset=fract(row*shift)+(hash1(vec2(row,7.))-.5)*unevenness*.5; float column=uv.x*count.x+offset;
  Block found; found.id=vec2(mod(floor(column),count.x),row); found.local=vec2(fract(column),fract(uv.y*count.y));
  vec2 cell=1./count; vec2 gap=min(found.local,1.-found.local)*cell; found.edge=min(gap.x,gap.y); return found;
}
struct Surface { vec3 color; float height; float rough; };
Surface make(vec3 color, float height, float rough){ Surface s; s.color=color; s.height=height; s.rough=rough; return s; }
Surface soil(vec2 uv, vec3 dark, vec3 light, float bumps){
  float broad=fbm(uv,vec2(4.),5), fine=fbm(uv+.2,vec2(30.),4); Cell pebble=cells(uv,vec2(26.),.9); float size=.09+.2*hash1(pebble.id+3.); float grain=smoothstep(size,size*.55,pebble.near+(fine-.5)*.1)*step(.78,hash1(pebble.id));
  vec3 color=mix(dark,light,broad*.65+fine*.4); color=mix(color,light*1.05,grain*.4);
  return make(color,broad*.5+fine*.35*bumps+grain*.14,.9-grain*.1);
}
`;

/// Те, чого немає серед фото, намальовано формулою.
const LEAF_SHAPES = `float cover=0.; vec3 color=vec3(.5); float lift=0.; for(int i=0;i<4;i++){ Cell c=cells(uv+float(i)*.27,vec2(5.),.8); float id=hash1(c.id+float(i)*5.); vec2 r=c.offset; float turn=id*6.28; r=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*r; float shape=.33-length(r*vec2(1.,1.75)); shape*=step(length(uv-.5),.49); float leaf=smoothstep(0.,.03,shape); float vein=smoothstep(.025,.0,abs(r.y)); color=mix(color,vec3(.55+.45*fract(id*9.))*(1.-vein*.25),leaf); cover=max(cover,leaf); lift+=leaf*.2; } return make(color,cover,.7);`;

const PATTERNS: Partial<Record<SurfaceLayer, string>> = {
  iron: `float broad=fbm(uv,vec2(5.),4), fine=fbm(uv+.4,vec2(50.),3); float rust=smoothstep(.55,.78,broad); vec3 color=mix(vec3(.24,.235,.23),vec3(.4,.39,.38),fine); color=mix(color,vec3(.2,.095,.045),rust*.75); return make(color,.5+fine*.2+broad*.22,mix(.42,.85,rust)+fine*.1);`,
  copper: `float broad=fbm(uv,vec2(6.),5), fine=fbm(uv+.4,vec2(40.),3); float patina=smoothstep(.5,.72,broad); vec3 color=mix(vec3(.62,.28,.13),vec3(.82,.45,.25),fine); color=mix(color,vec3(.13,.36,.29),patina*.85); return make(color,.5+fine*.12+patina*.12,mix(.3,.78,patina));`,
  snow: `float broad=fbm(uv,vec2(4.),4), fine=fbm(uv,vec2(60.),3); return make(mix(vec3(.66,.73,.83),vec3(.93,.95,.98),broad*.6+fine*.5),broad*.65+fine*.15,.72-fine*.25);`,
  ice: `Cell c=cells(uv+(fbm(uv,vec2(6.),3)-.5)*.1,vec2(4.),1.); float crack=smoothstep(.025,.0,c.edge); float cloud=fbm(uv,vec2(5.),5); return make(mix(vec3(.2,.4,.5),vec3(.68,.83,.9),cloud*.75+crack*.6),.5+cloud*.12-crack*.2,.1+cloud*.22);`,
  crystal: `Cell c=cells(uv,vec2(5.),1.); float facet=dot(c.offset,normalize(hash2(c.id)-.5))+.5; float veil=fbm(uv,vec2(4.,7.),4); return make(mix(vec3(.3),vec3(1.),facet*.45+smoothstep(.35,.75,veil)*.6),.5+facet*.12,.1+.14*veil);`,
  glass: `float wave=fbm(uv,vec2(3.,6.),3); return make(vec3(.62,.7,.66)*(.7+wave*.4),wave*.35,.08+wave*.08);`,
  cloth: `vec2 t=uv*72.; float weave=mod(floor(t.x)+floor(t.y),2.); float thread=mix(sin(fract(t.x)*3.14),sin(fract(t.y)*3.14),weave); float fold=fbm(uv,vec2(5.),4); return make(vec3(.5+.28*thread+.35*(fold-.5)),thread*.6+fold*.25,.94);`,
  bone: `float broad=fbm(uv,vec2(5.),4), line=noise(uv*vec2(10.,60.),vec2(10.,60.)); return make(mix(vec3(.42,.35,.24),vec3(.79,.73,.6),broad*.8+line*.25),.5+line*.2+broad*.2,.68);`,
  ash: `Surface s=soil(uv,vec3(.055,.053,.052),vec3(.25,.24,.235),.8); Cell c=cells(uv,vec2(24.),1.); s.color=mix(s.color,vec3(.5,.13,.03),smoothstep(.12,.05,c.near)*step(.95,hash1(c.id))*.8); return s;`,
  quilt: `vec2 d=abs(fract(vec2(uv.x+uv.y,uv.x-uv.y)*3.)-.5); float seam=.5-max(d.x,d.y); float puff=smoothstep(0.,.32,seam); float stitch=smoothstep(.035,.015,seam)*step(.4,fract((uv.x+(d.x>d.y?-uv.y:uv.y))*24.)); vec2 p=uv*64.; float thread=.5+.25*sin(p.x*6.2832)*sin(p.y*6.2832); float wear=fbm(uv,vec2(8.),3); return make(vec3((.5+wear*.22+thread*.14)*(.55+.5*puff)+stitch*.22),puff*.9+thread*.04+stitch*.12,.92);`,
  leather: `Cell c=cells(uv,vec2(46.),.95); float wear=fbm(uv,vec2(6.),4); return make(vec3(.55+wear*.5+c.edge*.25),smoothstep(0.,.3,c.edge)*.5+wear*.3,.58+wear*.18);`,
  fur: `float warp=fbm(uv,vec2(5.),3)*.06; float hair=noise(vec2((uv.x+warp)*120.,uv.y*18.),vec2(120.,18.))*.6+noise(vec2((uv.x-warp)*210.,uv.y*26.),vec2(210.,26.))*.4; return make(vec3(.42+hair*.7+fbm(uv,vec2(7.),3)*.2),hair,.95);`,
  scales: `Block b=blocks(uv,vec2(18.,26.),.5,0.); vec2 r=(b.local-vec2(.5,.1))*vec2(1.,.75); float plate=smoothstep(.62,.38,length(r)); return make(vec3(.45+plate*.5+(hash1(b.id)-.5)*.2),plate*(1.-b.local.y*.5),.42+.2*(1.-plate));`,
  cover: LEAF_SHAPES, flowers: LEAF_SHAPES, ferns: LEAF_SHAPES, twigs: LEAF_SHAPES, firs: LEAF_SHAPES,
  birch: `float peel=fbm(uv,vec2(5.,9.),4); float dash=noise(vec2(uv.x*5.,uv.y*34.),vec2(5.,34.)); float mark=max(smoothstep(.76,.86,dash)*.75,smoothstep(.84,.93,noise(vec2(uv.x*4.,uv.y*9.)+peel*.6,vec2(4.,9.)))); vec3 color=mix(vec3(.72,.7,.66),vec3(.93,.9,.85),peel); return make(mix(color*vec3(.86,.84,.8),vec3(.2,.17,.15),mark),.6-mark*.4+peel*.15,.75);`,
  gold: `float fine=fbm(uv,vec2(30.),3), broad=fbm(uv,vec2(5.),3); return make(mix(vec3(.62,.4,.13),vec3(.95,.71,.32),broad*.5+fine*.4),.5+fine*.15,.24+fine*.25);`,
  wax: `float drip=fbm(uv,vec2(20.,4.),4); return make(mix(vec3(.72,.62,.45),vec3(.93,.87,.72),drip),drip*.6,.4);`,
  steel: `float broad=fbm(uv,vec2(4.),4), brushed=noise(uv*vec2(6.,150.),vec2(6.,150.)); float scratch=smoothstep(.86,.97,noise(vec2(uv.x*7.+uv.y*3.,uv.y*60.),vec2(7.,60.))); vec3 color=mix(vec3(.4,.41,.43),vec3(.62,.63,.65),broad*.7+brushed*.3); return make(color+scratch*.12,.5+brushed*.05-scratch*.12+broad*.1,.3+broad*.2+brushed*.05);`,
  mail: `vec2 p=uv*vec2(20.,26.); float row=floor(p.y); p.x+=mod(row,2.)*.5; vec2 f=fract(p)-.5; float ring=length(f*vec2(1.,.82)); float wire=smoothstep(.19,.05,abs(ring-.36)); float next=smoothstep(.2,.05,abs(length((f+vec2(.5,-.95))*vec2(1.,.82))-.36)); float metal=max(wire,next*.75); return make(mix(vec3(.05),vec3(.5,.51,.53)*(.8+hash1(floor(p))*.3),metal),metal*.9,.34+.3*(1.-metal));`,
  weave: `vec2 p=uv*36.; vec2 id=floor(p), f=fract(p); float over=mod(id.x+id.y,2.); float slub=noise(uv*vec2(36.,5.),vec2(36.,5.))*.5+noise(uv*vec2(5.,36.),vec2(5.,36.))*.5; vec2 round_=sin(f*3.14159); float thread=mix(round_.y*(.55+.45*round_.x),round_.x*(.55+.45*round_.y),over); return make(vec3(.52+thread*.26+slub*.24),thread*.6+slub*.4,.9);`,
  wool: `float bend=(fbm(uv,vec2(10.),3)-.5)*.5; float rib=.5+.5*sin((uv.x*30.+uv.y*30.+bend)*6.2832); float yarn=.5+.5*sin((uv.x*46.-uv.y*46.+bend)*6.2832); float fuzz=noise(uv*vec2(110.,70.),vec2(110.,70.))*.5+noise(uv*vec2(60.,130.),vec2(60.,130.))*.5; float felt=fbm(uv,vec2(7.),4); return make(vec3(.38+rib*.1+yarn*.05+fuzz*.2+felt*.36),rib*.32+yarn*.14+fuzz*.4,.97);`,
};

/// Насичені шари міряють рельєф у різних одиницях: сила нормалі вирівнює їх на око.
const NORMAL_STRENGTH: Partial<Record<SurfaceLayer, number>> = { snow: 0.55, ice: 0.3, glass: 0.12, quilt: 1.1, steel: 0.3, weave: 0.4, cloth: 0.3, wool: 0.35, wax: 0.4, iron: 0.4, copper: 0.4, gold: 0.35 };

const paintPlainTone = (layer: SurfaceLayer) => {
  const tone = findPhotoTone(layer) ?? 0x808080;
  const [red, green, blue] = [16, 8, 0].map((shift) => (((tone >> shift) & 255) / 255) ** 2.2).map((value) => value.toFixed(3));
  return `float broad=fbm(uv,vec2(5.),4); return make(vec3(${red},${green},${blue})*(.7+broad*.6),broad,.9);`;
};

export const buildPatternShader = (layers: readonly SurfaceLayer[]) => /* glsl */ `
precision highp float;
uniform int uLayer; uniform int uPass; uniform float uTexel; uniform float uStrength; in vec2 vPoint; out vec4 outColor;
${HELPERS}
${layers.map((layer) => `Surface pattern${SURFACE_LAYERS.indexOf(layer)}(vec2 uv){ ${PATTERNS[layer] ?? paintPlainTone(layer)} }`).join("\n")}
Surface surface(vec2 uv){ uv=fract(uv); ${layers.map((layer) => `if(uLayer==${SURFACE_LAYERS.indexOf(layer)}) return pattern${SURFACE_LAYERS.indexOf(layer)}(uv);`).join(" ")} return make(vec3(1.,0.,1.),.5,1.); }
float cloud(vec2 shift){ return smoothstep(.22,.78,fbm(vPoint+shift,vec2(5.),5)); }
void main(){
  if(uPass==1&&uLayer==${SURFACE_LAYERS.indexOf(CLOUD_LAYER)}){ outColor=vec4(cloud(vec2(0.)),cloud(vec2(.31,.72)),cloud(vec2(.63,.17)),cloud(vec2(.11,.45))); return; }
  Surface s=surface(vPoint);
  if(uPass==0){ outColor=vec4(sqrt(clamp(s.color,0.,1.)),clamp(s.height,0.,1.)); return; }
  float e=uTexel*1.25; float dx=surface(vPoint+vec2(e,0.)).height-surface(vPoint-vec2(e,0.)).height; float dy=surface(vPoint+vec2(0.,e)).height-surface(vPoint-vec2(0.,e)).height;
  vec3 n=normalize(vec3(vec2(-dx,-dy)*uStrength*.014/e,1.)); float cavity=clamp(.45+s.height*.75,0.,1.);
  outColor=vec4(n.xy*.5+.5,clamp(s.rough,.04,1.),cavity);
}`;
export const findNormalStrength = (layer: SurfaceLayer) => NORMAL_STRENGTH[layer] ?? 1;
