import { Color, DataTexture, DoubleSide, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, Vector2, Vector3, Vector4, type Data3DTexture, type Material, type Texture, type WebGLProgramParametersWithUniforms } from "three";
import { createFieldUniforms, FIELD_PARS, PUT_FIELD, PUT_FLASH } from "./spell-field";
import { TONES_IN_ORDER } from "./biome-looks";
import type { GroundMap } from "./ground-map";
import { PART_MIDDLE } from "./mesh-writer";
import { CLOUD_LAYER, findLayerIndex, FIRST_CARD, GROUND_TILE, isMetal, SURFACE_LAYERS, type SurfaceLayer } from "./surface-layers";

export type SharedUniforms = ReturnType<typeof createSharedUniforms>;

export function createSharedUniforms() {
  return {
    uSurfaceColor: { value: null as Texture | null }, uSurfaceDetail: { value: null as Texture | null }, uParts: { value: null as Texture | null },
    uLight: { value: null as Data3DTexture | null }, uOcclusion: { value: null as Data3DTexture | null }, uVolumeMin: { value: new Vector3() }, uVolumeSize: { value: new Vector3(1, 1, 1) },
    uTime: { value: 0 }, uWind: { value: new Vector2(0.3, 0.1) }, uWet: { value: 0 }, uSnow: { value: 0 }, uAmbient: { value: new Color(0.1, 0.12, 0.16) }, uDeep: { value: 0.05 },
    uFogNear: { value: new Color(0.5, 0.6, 0.7) }, uFogSun: { value: new Color(1, 0.7, 0.4) }, uFogDensity: { value: 0.01 }, uFogBase: { value: 0 }, uSunWay: { value: new Vector3(0, 1, 0) },
    uLampBounce: { value: 0.5 }, uDaylight: { value: 0 }, uHeroFill: { value: 0 }, ...createFieldUniforms(),
  };
}

export const COMMON_PARS = /* glsl */ `
uniform highp sampler3D uLight; uniform highp sampler3D uOcclusion; uniform vec3 uVolumeMin; uniform vec3 uVolumeSize; uniform float uTime; uniform vec3 uAmbient; uniform float uDeep; uniform float uLampBounce;
uniform vec3 uFogNear; uniform vec3 uFogSun; uniform float uFogDensity; uniform float uFogBase; uniform vec3 uSunWay;
vec4 readLight(vec3 p){ vec3 at=(p-uVolumeMin)/uVolumeSize; vec4 found=texture(uLight,clamp(at,0.,1.)); found.rgb*=found.rgb; if(at.x<0.||at.z<0.||at.x>1.||at.z>1.||at.y>1.) found=vec4(0.,0.,0.,1.); return found; }
vec3 applyFog(vec3 color, vec3 p, vec3 eye, float open){
  vec3 way=p-eye; float far=length(way); way/=max(far,.001);
  float height=clamp(exp(-(p.y-uFogBase)*.075),.25,2.4); float haze=1.-exp(-far*uFogDensity*height-max(far-45.,0.)*.0042);
  float glow=pow(max(dot(way,uSunWay),0.),6.); vec3 tone=mix(uFogNear,uFogSun,glow*.75);
  return mix(color,tone,haze*mix(.35,1.,open));
}
float ditherNoise(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

const SURFACE_PARS = /* glsl */ `
uniform highp sampler2DArray uSurfaceColor; uniform highp sampler2DArray uSurfaceDetail; uniform highp sampler2D uParts; uniform float uWet; uniform float uSnow; uniform float uDaylight;
const float METALS[${SURFACE_LAYERS.length}]=float[](${SURFACE_LAYERS.map((layer) => (isMetal(layer) ? "1." : "0.")).join(",")});
varying vec3 vWorld; varying vec3 vWorldNormal; varying vec2 vSurface;
/// На пруті, тоншому за піксель, звичайний varying продовжує барву далеко за край трикутника, і її квадрат спалахує випадковим кольором.
centroid varying vec3 vTint;
vec4 readClouds(vec2 p){ return texture(uSurfaceDetail,vec3(p,${findLayerIndex(CLOUD_LAYER)}.)); }
/// Великі хвилі тону надають схилу форму: від оливкових низин до сухої соломи, ніде не яскравіше за луку зблизька.
vec3 findRolling(vec2 p){ return mix(vec3(.78,.77,.88),vec3(.94,.81,.98),smoothstep(.3,.68,readClouds(p/230.+.4).x*.6+readClouds(p/61.).z*.4)); }
/// Великі плями тону спільні для землі й рослин на ній.
/// Згори відстань — це висота камери, тож там хвилі тону лишаються слабкими: інакше лука жовкне від наближення.
float findRollingShare(vec3 at){ float away=distance(at,cameraPosition); return mix(.3,1.,smoothstep(12.,45.,away)*smoothstep(.7,.35,(cameraPosition.y-at.y)/away)); }
vec3 findMeadowTone(vec2 p){ vec4 broad=readClouds(p/83.), patchy=readClouds(p/31.+.37); float dry=broad.x*.6+patchy.y*.4; return mix(vec3(.66,.82,.7),vec3(1.06,.95,.72),dry)*(.86+patchy.z*.28); }
/// Дрібні рівні текстури розмивають прозорість: без поправки крони вдалині лисіють.
float findLod(vec2 uv){ vec2 dx=dFdx(uv)*float(textureSize(uSurfaceColor,0).x), dy=dFdy(uv)*float(textureSize(uSurfaceColor,0).x); return max(0.,.5*log2(max(max(dot(dx,dx),dot(dy,dy)),1e-6))); }
mat3 findFrame(vec3 p, vec3 n, vec2 uv){ vec3 q0=dFdx(p), q1=dFdy(p); vec2 s0=dFdx(uv), s1=dFdy(uv); vec3 q1p=cross(q1,n), q0p=cross(n,q0); vec3 t=q1p*s0.x+q0p*s1.x, b=q1p*s0.y+q0p*s1.y; float scale=inversesqrt(max(max(dot(t,t),dot(b,b)),1e-12)); return mat3(t*scale,b*scale,n); }
`;

const SOLID_PARS = /* glsl */ `flat varying ivec2 vKind; flat varying int vSoil; flat varying vec3 vSoilTone; varying float vGlow; varying float vSway; vec4 part;
const float STRAWS=200.;
/// Довжина соломини на цьому місці краю: пасма різної довжини, а кінчик кожної звужується. Здалеку лишаються самі пасма.
float findStraw(float u){ float at=u*STRAWS, lock=u*STRAWS/9.; vec2 dice=fract(sin(floor(vec2(at,lock))*vec2(78.233,39.425))*43758.5); float next=fract(sin(floor(lock+1.)*39.425)*43758.5); float far=smoothstep(.35,1.,fwidth(at)); float tuft=mix(dice.y,next,smoothstep(.55,1.,fract(lock))); return .35+.4*tuft+mix(.4*dice.x-abs(fract(at)-.5)*.5,.1,far); }
/// Стеблина звужується догори й починається не по лінійці; менше нуля — просвіт між стеблами.
float findStrand(vec2 uv, float count){ float at=uv.x*count; float tall=.15+.85*fract(sin(floor(at)*78.233)*43758.5); float up=fract(uv.y*2.); return min(1.-up/tall-abs(fract(at)-.5)*1.6,(up-.2*fract(tall*7.3))*12.); }`;
const isLayer = (name: string, layers: readonly SurfaceLayer[]) => `(${layers.map((layer) => `${name}==${findLayerIndex(layer)}`).join("||")})`;
const TERRAIN_PARS = /* glsl */ `
uniform sampler2D uGround; uniform vec4 uGroundFrame; uniform float uGroundScale; uniform vec4 uBeyond; vec4 part=vec4(1.,1e6,0.,1.);
struct Tiling { vec2 uv; vec2 dx; vec2 dy; vec2 first; vec2 second; mat2 turn; mat2 nextTurn; float share; };
mat2 findTurn(float angle){ float c=cos(angle), s=sin(angle); return mat2(c,s,-s,c); }
/// Дві зсунуті копії, що перетікають за повільним шумом: плитка не повторюється на око. spin ще й повертає кожну копію по-своєму.
Tiling planTiling(vec2 uv, vec2 p, float spin){ float k=readClouds(p/97.+.13).w*11.; float i=floor(k); return Tiling(uv,dFdx(uv),dFdy(uv),sin(vec2(3.,7.)*i),sin(vec2(3.,7.)*(i+1.)),findTurn(i*spin),findTurn((i+1.)*spin),smoothstep(.3,.7,fract(k))); }
Tiling planTiling(vec2 uv, vec2 p){ return planTiling(uv,p,0.); }
vec4 readCopy(highp sampler2DArray sheet, Tiling t, mat2 turn, vec2 shift, float layer){ return textureGrad(sheet,vec3(turn*t.uv+shift,layer),turn*t.dx,turn*t.dy); }
vec4 readTiled(highp sampler2DArray sheet, Tiling t, float layer){
  if(t.share<=0.) return readCopy(sheet,t,t.turn,t.first,layer); if(t.share>=1.) return readCopy(sheet,t,t.nextTurn,t.second,layer);
  return mix(readCopy(sheet,t,t.turn,t.first,layer),readCopy(sheet,t,t.nextTurn,t.second,layer),t.share);
}
vec4 turnBack(vec4 detail, mat2 turn){ return vec4((detail.xy-.5)*turn+.5,detail.zw); }
/// Рельєф повернутої копії дивиться туди ж, куди й решта землі.
vec4 readRelief(Tiling t, float layer){
  if(t.share<=0.) return turnBack(readCopy(uSurfaceDetail,t,t.turn,t.first,layer),t.turn); if(t.share>=1.) return turnBack(readCopy(uSurfaceDetail,t,t.nextTurn,t.second,layer),t.nextTurn);
  return mix(turnBack(readCopy(uSurfaceDetail,t,t.turn,t.first,layer),t.turn),turnBack(readCopy(uSurfaceDetail,t,t.nextTurn,t.second,layer),t.nextTurn),t.share);
}
vec4 readGround(vec2 texel,float page){ return texelFetch(uGround,ivec2(clamp(texel,vec2(0.),uGroundFrame.zw-1.)+vec2(0.,page*uGroundFrame.w)),0); }
/// За краєм мапи рослинність віддзеркалюється, а не тягнеться смугами.
vec4 readMirrored(vec2 texel,float page){ vec2 last=uGroundFrame.zw-1.; return readGround(last-abs(last-abs(texel)),page); }
`;

const isCard = (name: string) => `(${name}>=${FIRST_CARD})`;

const READ_SOLID = /* glsl */ `
  part=texelFetch(uParts,ivec2(vKind.y%64,vKind.y/64),0);
  if(vWorld.y>part.y) discard; if(part.x<1.&&part.x<=ditherNoise(gl_FragCoord.xy)+.002) discard;
  vec4 paint=texture(uSurfaceColor,vec3(vSurface,float(vKind.x))); bool isLeaf=${isCard("vKind.x")}; vec4 detail=isLeaf?vec4(.5,.5,.78,1.):texture(uSurfaceDetail,vec3(vSurface,float(vKind.x)));
  float remote=smoothstep(40.,80.,distance(vWorld,cameraPosition)); float above=vSoil<0?0.:smoothstep(.25,.7,normalize(cameraPosition-vWorld).y); if(vKind.x==${findLayerIndex("cover")}&&vSoil<0&&smoothstep(mix(.2,.06,remote),mix(.5,.12,remote),abs(dot(normalize(cross(dFdx(vWorld),dFdy(vWorld))),normalize(cameraPosition-vWorld))))<=ditherNoise(gl_FragCoord.xy)) discard; bool isFern=vKind.x==${findLayerIndex("ferns")}; if(vKind.x==${findLayerIndex("thatch")}&&vGlow>0.&&findStraw(vSurface.x)<vGlow) discard; if(isLeaf&&paint.a*(1.+mix(.22,-.06,isFern?above:0.)*findLod(vSurface))<.45) discard; float metal=METALS[vKind.x]; float hollow=.5, damp=0., lush=0., pool=0., sunk=0.;
  if(vSoil>=0&&vKind.x==${findLayerIndex("cover")}&&above>0.){ float wide=smoothstep(.15,.7,fwidth(vSurface.x*88.)); if(mix(1.,mix(findStrand(vSurface,88.),findStrand(vSurface,20.),wide),above)<0.) discard; }`;

/// blur: здалеку під гострим кутом плитка сходить у свій середній колір, інакше на обрії видно її сітку.
/// calm: з тактичної висоти стеблини на фото стають лускою в піксель завширшки, тож зелень читаємо трохи мʼякше.
/// crust: зелень на камені сідає в западини й рветься об вищі брили, а де її мало, вона вигоріла й сірувата.
/// Сипкі покриви кришаться одне в одне крихтами до пів метра; бруківка тримає рівний край.
const READ_TERRAIN = /* glsl */ `
  vec3 stepX=dFdx(vWorld), stepY=dFdy(vWorld); vec3 facing=mix(abs(vWorldNormal),abs(normalize(cross(stepX,stepY))),.65); facing.y=min(facing.y,abs(vWorldNormal.y)); float metal=0.; bool isLeaf=false; vec2 p=vWorld.xz;
  vec4 wide=readClouds(p/61.), waves=readClouds(p/13.7+.21), crumbs=readClouds(p/3.1+.6); float broad=wide.x, wavy=waves.x, fine=crumbs.x;
  vec2 bend=(waves.yz-.5)*2.6+(crumbs.yz-.5)*1.1;
  vec2 texel=(p-uGroundFrame.xy)*GROUND_STEP; texel+=bend-.5; vec2 base=floor(texel), share=smoothstep(.08,.92,fract(texel)); vec4 specks=readClouds(p/1.7+.3);
  float near[4]=float[]((1.-share.x)*(1.-share.y),share.x*(1.-share.y),(1.-share.x)*share.y,share.x*share.y), weights[10]=float[](near[0],near[1],near[2],near[3],0.,0.,0.,0.,0.,0.); int kinds[10]=int[](0,0,0,0,EARTH,GRASS,MEADOW,MOSS,AUTUMN,GRAVEL);
  vec3 traits=vec3(0.); vec4 greens=vec4(0.), biome=vec4(0.); float green=0.; vec2 outside=max(max(-texel,texel-uGroundFrame.zw),0.); float far=smoothstep(3.,16.,length(outside)/uGroundScale+(wavy-.5)*12.);
  for(int i=0;i<4;i++){ vec2 corner=base+vec2(float(i&1),float(i>>1)); vec4 found=readGround(corner,0.); traits+=found.gba*near[i]; greens+=readMirrored(corner,1.)*near[i]; biome+=readMirrored(corner,3.)*near[i]; kinds[i]=int(found.r*255.+.5); }
  float rooted=dot(greens,vec4(1.)), crust=0., soil=0.; Tiling spun=planTiling(p/GROUND_TILE,p,2.4);
  greens=mix(greens,uBeyond.w==AUTUMN_LAYER?vec4(.15+.75*smoothstep(.42,.6,broad),.35,0.,.35):vec4(0.,.1+.8*smoothstep(.3,.7,broad),0.,.6),far); biome=mix(biome,vec4(uBeyond.rgb,0.),far); bool isBarren=!(IS_BEYOND_GREEN); 
  if(!(PAVED(0)||PAVED(1)||PAVED(2)||PAVED(3))){ vec2 loose=texel+((specks.yz-.5)*(isBarren?.6:2.4)+(crumbs.zw-.5)*1.4)*GROUND_STEP; if(isBarren) loose*=.5; base=floor(loose); share=isBarren?fract(loose):smoothstep(.08,.92,fract(loose)); weights[0]=(1.-share.x)*(1.-share.y); weights[1]=share.x*(1.-share.y); weights[2]=(1.-share.x)*share.y; weights[3]=share.x*share.y;
    for(int i=0;i<4;i++){ vec2 corner=base+vec2(float(i&1),float(i>>1)); int found=int(readGround(isBarren?corner/.5:corner,0.).r*255.+.5); if(found!=PAVING) kinds[i]=found; } }
  if(far<.5){ vec2 trail=(p-uGroundFrame.xy)*GROUND_STEP-.5+(specks.yz-.5)*.9*GROUND_STEP; vec2 from=floor(trail), within=smoothstep(0.,1.,fract(trail)); traits.y=mix(mix(readGround(from,0.).b,readGround(from+vec2(1.,0.),0.).b,within.x),mix(readGround(from+vec2(0.,1.),0.).b,readGround(from+1.,0.).b,within.x),within.y); }
  for(int i=0;i<4;i++){ if(far>=.5) kinds[i]=int(uBeyond.w+.5); if(IS_GREEN){ green+=weights[i]; weights[i]=0.; if(rooted<.97&&far<.5) kinds[i]=CRAG; } }
  if(rooted<.97&&far<.5){ int slab=-1; soil=green; for(int i=0;i<4;i++) if(kinds[i]==CRAG){ soil+=weights[i]; weights[i]=0.; slab=i; }
    if(slab>=0){ crust=smoothstep(0.,.12,rooted)*smoothstep(.6,.88,rooted+(.5-readTiled(uSurfaceColor,spun,float(CRAG)).a)*.9+(readClouds(p/.55).x-.5)*.8+(crumbs.w-.5)*.5); green=soil*crust; weights[slab]=soil-green; } }
  float damp=min(traits.x,.4), hollow=traits.z; float bare=smoothstep(.36,.62,traits.y+smoothstep(.88,.74,facing.y)*.8+(fine-.5)*.42+(wavy-.5)*.42); float meadow=green*(1.-bare); float scree=smoothstep(.98,.9,facing.y+(specks.x-.5)*.16); weights[4]=green*bare*(1.-scree); weights[9]=green*bare*scree;
  { greens/=max(dot(greens,vec4(1.)),.01); float leaves=smoothstep(.2,.82,greens.x*.86+(wavy-.5)*.5+(fine-.5)*.4+(specks.w-.5)*.9)*smoothstep(0.,.12,greens.x); float mossy=smoothstep(.35,.65,greens.z+(wavy-.5)*.8+(hollow-.5)*.5)*(1.-leaves); float tall=smoothstep(.1,.9,greens.y+(broad-.5)*.9+(wavy-.5)*.6)*(1.-leaves-mossy);
    weights[8]=meadow*leaves; weights[7]=meadow*mossy; float lawn=1.-leaves-mossy, high=lawn>0.?tall/lawn:0.; weights[6]=meadow*lawn*sqrt(sqrt(high)); weights[5]=meadow*lawn*sqrt(sqrt(max(1.-high,0.))); }
  for(int i=0;i<4;i++) for(int j=i+1;j<10;j++) if(kinds[i]==kinds[j]){ weights[i]+=weights[j]; weights[j]=0.; }
  Tiling laid=spun; laid.turn=laid.nextTurn=mat2(1.); float blur=1.+7.*smoothstep(.03,.14,max(length(spun.dx),length(spun.dy))); float melted=smoothstep(1.2,5.,blur), calm=smoothstep(.003,.011,max(length(spun.dx),length(spun.dy))); spun.dx*=blur; spun.dy*=blur; vec4 paint=vec4(0.), detail=vec4(0.); float total=0., grit=0.; if(uBeyond.w==SALT) for(int i=0;i<10;i++) if(IS_LOOSE) grit+=weights[i];
  for(int i=0;i<10;i++){ if(weights[i]<.02) continue; float layer=float(kinds[i]); Tiling plan=spun; if(kinds[i]==PAVING) plan=laid; vec4 c=readTiled(uSurfaceColor,plan,layer); if(IS_GREEN) c=mix(c,textureLod(uSurfaceColor,vec3(p/GROUND_TILE,layer),5.),calm*.5); if(kinds[i]==SOIL) c.rgb*=vec3(.88,.94,.84); float w=pow(weights[i]*(.2+c.a),mix(4.,1.2,melted));
    if(isBarren){ bool isLoose=IS_LOOSE; if(uBeyond.w==SALT) c.rgb=isLoose?mix(c.rgb,vec3(.8,.77,.74)*(.4+.6*c.a),.7-.25*grit):c.rgb*mix(1.,.62,smoothstep(0.,.6,grit)); w=exp(2.6*weights[i]+3.2*(isLoose?.44+(c.a-.5)*.3:c.a))*smoothstep(0.,.3,weights[i]); }
    if(crust>0.&&(kinds[i]==CRAG||IS_GREEN)) w=pow(soil*(.2+c.a),mix(4.,1.2,melted))*weights[i]/soil;
    paint+=c*w; vec4 relief=readRelief(plan,layer); if(kinds[i]==GRAVEL) relief.xy=mix(vec2(.5),relief.xy,.5); detail+=relief*w; total+=w; }
  paint/=max(total,1e-6); detail/=max(total,1e-6); vec2 at=p/GROUND_TILE;
  if(green>.02){ paint.rgb*=mix(vec3(1.),findRolling(p),green*findRollingShare(vWorld)); }
  paint.rgb=mix(paint.rgb,vec3(dot(paint.rgb,vec3(.34)))*vec3(1.04,1.,.93),green*bare*scree);
  if(isBarren) paint.rgb*=mix(vec3(.8,.76,.72),vec3(1.08,1.04,.99),smoothstep(.3,.7,wavy*.65+wide.y*.35));
  paint.rgb*=sqrt(mix(vec3(.82+broad*.36),findMeadowTone(p)*vec3(.8,.9,.68),meadow));
  paint.rgb*=mix(vec3(1.),vec3(.9,.92,.96),weights[8])*(1.-.8*green*bare*(1.-bare));
  paint.rgb*=mix(vec3(1.),vec3(1.1,.9,.8),weights[7]*smoothstep(.42,.62,waves.w)*.8);
  paint.rgb*=biome.rgb*255./128.; float pool=smoothstep(.46,.62,biome.a+(fine-.5)*.3+(paint.a-.5)*-.25), mire=smoothstep(.02,.45,biome.a+(fine-.5)*.2); damp=max(damp,mire); paint.rgb=mix(paint.rgb*mix(1.,.72,mire),vec3(.15,.15,.1)*(.9+wavy*.2),pool*.94);
  if(crust>0.){ float sparse=crust*smoothstep(.95,.5,rooted+(fine-.5)*.4); paint.rgb=mix(paint.rgb,dot(paint.rgb,vec3(.3,.5,.2))*vec3(1.12,1.1,.72),sparse*.7)*(1.-.45*crust*(1.-crust)*4.*(1.-crust)); }
  float cliff=smoothstep(mix(.82,.74,green),mix(.7,.56,green),facing.y); float lush=max(meadow*(1.-cliff),far);
  if(cliff>.003){ float rockLayer=${findLayerIndex("rock")}.; vec3 turned=pow(facing,vec3(5.)); turned=max(turned/(turned.x+turned.y+turned.z)-.06,0.); turned/=turned.x+turned.y+turned.z; vec4 rock=vec4(0.), stone=vec4(0.); vec2 side=at;
    for(int axis=0;axis<3;axis++){ float turn=turned[axis]; if(turn<=0.) continue; vec2 lies=(axis==0?vWorld.zy:axis==1?vWorld.xz:vWorld.xy)/ROCK_TILE; Tiling face=planTiling(lies,lies*8.); face.dx=(axis==0?stepX.zy:axis==1?stepX.xz:stepX.xy)/ROCK_TILE; face.dy=(axis==0?stepY.zy:axis==1?stepY.xz:stepY.xy)/ROCK_TILE; rock+=readTiled(uSurfaceColor,face,rockLayer)*turn; stone+=readTiled(uSurfaceDetail,face,rockLayer)*turn; if(turn>=max(turned.x,max(turned.y,turned.z))) side=lies; }
    float take=smoothstep(.35,.65,cliff+(rock.a-.5)*.7*(1.-abs(cliff*2.-1.)));
    vec2 lying=vWorld.xz/11.; float even=(vWorld.y+(sin(lying.x*1.7+sin(lying.y*1.3)*1.1)+sin(lying.y*2.1+sin(lying.x*.9)*1.4)+sin((lying.x+lying.y)*.7))*.433)/1.15, bed=even+.36*sin(even*2.3), lain=fract(bed); float seam=max(smoothstep(.12,.02,lain),smoothstep(.9,.99,lain))*smoothstep(.25,.6,crumbs.y+(rock.a-.5)*-.6+.12);
    rock.rgb*=vec3(1.03,1.,.95)*(.88+.2*fract(sin(floor(bed)*12.9)*43.7))*(1.-.14*seam); stone.a*=1.-.2*seam; paint=mix(paint,rock,take); detail=mix(detail,stone,take); if(take>.5) at=side; }
  float sunk=0.; { vec4 shore=readGround((p-uGroundFrame.xy)*GROUND_STEP,2.); if(shore.a>0.){ float over=vWorld.y-(shore.r*65280.+shore.g*255.)*.01+327.68; float rough=(wavy-.5)*.5+(fine-.5)*.35, ragged=(specks.x-.5)*.5+(paint.a-.5)*.35;
    float away=over/clamp(length(vWorldNormal.xz),.1,1.), spread=smoothstep(.34,.66,wavy*.55+fine*.45), wide=mix(mix(.2,1.15,spread),mix(.18,.8,spread),lush); float edgeAway=away/wide+ragged*.6;
    float wet=mix(smoothstep(1.12,.88,edgeAway),smoothstep(mix(.95,.62,step(.75,shore.a)),mix(.3,.12,step(.75,shore.a)),over+rough),cliff); sunk=smoothstep(.02,-.06,over); damp=max(damp,max(sunk,smoothstep(.24,.08,over+rough*.15))); vec3 mud=textureLod(uSurfaceColor,vec3(p/2.7,${findLayerIndex("mud")}.),1.5).rgb; paint.rgb=mix(paint.rgb,mud*1.05,wet*lush*(1.-cliff)*.8); lush*=1.-wet*.8; paint.rgb*=mix(1.,mix(.62,mix(.84,.42,step(.75,shore.a)),cliff),wet*(1.-sunk));
    if(uBeyond.w==SALT){ float crust=smoothstep(.95,1.2,edgeAway)*smoothstep(2.1,1.3,edgeAway+(crumbs.y-.5)*1.4)*(1.-cliff)*.8; paint.rgb=mix(paint.rgb,vec3(.95,.94,.92),crust); damp*=1.-crust*.8; }
    if(sunk>0.){ float river=step(.75,shore.a), deep=rough*.3-over, silt=sunk*smoothstep(.1,.75,deep)*mix(.55,.45,river); paint.rgb=mix(paint.rgb,mud*(.7+.35*wavy),silt); paint.rgb*=mix(1.,mix(mix(.7,.8,river),mix(.42,.5,river),smoothstep(0.,.8,deep)),sunk); detail.b=mix(detail.b,1.,sunk*.7); lush*=1.-sunk; } } }`
  .replaceAll("ROCK_TILE", "2.7").replaceAll("GROUND_STEP", "uGroundScale")
  .replaceAll("GROUND_TILE", GROUND_TILE.toFixed(1))
  .replace(/PAVED\((\d)\)/g, "kinds[$1]==PAVING").replaceAll("PAVING", String(findLayerIndex("cobble")))
  .replaceAll("IS_GREEN", isLayer("kinds[i]", ["grass", "meadow", "moss", "autumn"])).replace("IS_BEYOND_GREEN", isLayer("int(uBeyond.w+.5)", ["grass", "meadow", "moss", "autumn"])).replaceAll("IS_LOOSE", isLayer("kinds[i]", ["earth", "mud", "gravel", "sand"])).replace("AUTUMN_LAYER", `${findLayerIndex("autumn")}.`).replaceAll("CRAG", String(findLayerIndex("rock"))).replaceAll("GRAVEL", String(findLayerIndex("gravel"))).replace("SOIL", String(findLayerIndex("earth"))).replaceAll("SALT", `${findLayerIndex("salt")}.`).replace("EARTH,GRASS,MEADOW,MOSS,AUTUMN", (["earth", "grass", "meadow", "moss", "autumn"] as const).map(findLayerIndex).join(","));

/// Ліхтарі без тіней не світять крізь стіну: частку заступленого вогню вже пораховано в обʼємі. Рядок працює лише всередині main.
export const HIDE_LAMPS = /* glsl */ `
#define getPointLightInfo(lamp,at,found) getPointLightInfo(lamp,at,found); found.color*=lampReach[int(lamp.decay*.125)]`;

const PUT_SURFACE = /* glsl */ `
  vec4 bounced=readLight(vWorld+vWorldNormal*.55); float open=bounced.a;
  vec3 seen=(vWorld+vWorldNormal*.5-uVolumeMin)/uVolumeSize; vec4 walled=texture(uOcclusion,clamp(seen,0.,1.)); float shade=walled.r; vec3 lampReach=1.-walled.gba; float ambientReach=clamp(1.32-shade*1.55,.18,1.);
${HIDE_LAMPS}
  GROWTH
  vec3 tint=vTint*vTint*4.; diffuseColor.rgb*=paint.rgb*paint.rgb*tint;
  float rained=uWet*smoothstep(.62,.95,open)*(metal>.5?0.:1.); float puddle=rained*(1.-lush*.96)*smoothstep(.9,.985,vWorldNormal.y)*smoothstep(.52,.3,paint.a+(readClouds(vWorld.xz/37.).w-.5)*.9-(hollow-.5)*1.3); float rainy=puddle; puddle=max(puddle,pool); lush*=1.-pool; float wetness=max(rained,smoothstep(.35,.95,damp));
  diffuseColor.rgb*=mix(1.,mix(.56,.76,lush),wetness*.85); float surfaceRough=isLeaf?.82-.2*wetness:mix(detail.b,mix(detail.b*mix(.5,.94,lush),.045,puddle),wetness);
  float snowed=uSnow*smoothstep(.55,.85,open)*smoothstep(.35,.75,vWorldNormal.y+(paint.a-.5)*.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.94),snowed);`;

/// Мох починається у швах і западинах, а на виступах лишається тонкою плівкою; де видно небо, вирішує геометрія: світло змінюється від дверей, а стіна ні.
const GROW_MOSS = `if(vGlow<0.&&!isLeaf){ bool onTiles=vGlow<-.999; bool onStraw=vKind.x==${findLayerIndex("thatch")}; float held=onTiles?-1.-vGlow:-vGlow; vec2 spread=vec2(vWorld.x+vWorld.z*.6,vWorld.y+(vWorld.x-vWorld.z)*.4); vec4 patches=mix(readClouds(spread/2.3),readClouds(spread.yx/6.7+.41),.5); float joint=smoothstep(.62,.28,paint.a);
    vec4 tufts=onTiles?readClouds(vSurface*2.7):vec4(.5); float grown=onTiles?smoothstep(onStraw?.22:.36,onStraw?.95:.74,held*.85+(readClouds(vSurface*.9).x-.5)*.9+(tufts.x-.5)*1.1+(patches.x-.5)*.4+joint*.14+max(0.,-vWorldNormal.z)*.12):smoothstep(.36,.86,vWorldNormal.y*.62+(patches.x-.5)*1.3+(patches.y-.5)*.6+held*.62+joint*.3-.16); grown*=smoothstep(0.,.1,held);
    if(grown>0.){ vec2 lies=spread*.7; float film=grown*(onStraw?.7:1.)*mix(onTiles?.62:.55,onTiles?.94:1.,joint); vec3 pelt=texture(uSurfaceColor,vec3(lies,${findLayerIndex("moss")}.)).rgb; if(onTiles) pelt=mix(pelt,dot(pelt,vec3(.3,.5,.2))*vec3(1.12,1.06,.66),.55)*mix(vec3(1.35,1.2,.85),onStraw?vec3(1.35,1.1,.8):vec3(.82,.9,.76),grown)*(.6+.8*tufts.y); paint.rgb=mix(paint.rgb*(onTiles?1.-.25*grown:1.),pelt,film); detail=mix(detail,texture(uSurfaceDetail,vec3(lies,${findLayerIndex("moss")}.)),film*(onTiles?1.:.6)); } }`;

/// Рослина виростає з кольору своєї землі, а вдалині зливається з ним: згори видно луку, а не окремі темні пучки. Квіти лишаються собою, лише навскіс удалині тьмяніють: інакше поле закінчується білою смугою.
const PUT_MEADOW_TONE = ` if(vKind.x>=${findLayerIndex("cover")}&&vKind.x<=${findLayerIndex("ferns")}) diffuseColor.rgb*=findMeadowTone(vWorld.xz);
    if(isLeaf&&vSoil>=0){ vec3 soil=textureLod(uSurfaceColor,vec3(vWorld.xz/${GROUND_TILE.toFixed(1)},float(vSoil)),4.).rgb; soil=mix(soil,textureLod(uSurfaceColor,vec3(vWorld.xz/${GROUND_TILE.toFixed(1)},${findLayerIndex("grass")}.),4.).rgb,vSoil==${findLayerIndex("meadow")}?.7:vSoil==${findLayerIndex("autumn")}?.55:0.); float lawn=${isLayer("vSoil", ["grass", "meadow", "moss"])}?1.:vSoil==${findLayerIndex("autumn")}?.6:0.; soil*=soil*findMeadowTone(vWorld.xz)*vSoilTone; float risen=fract(vSurface.y*2.), leafy=smoothstep(-.03,.05,paint.g-max(paint.r,paint.b)), steep=smoothstep(.25,.7,normalize(cameraPosition-vWorld).y), far=smoothstep(7.,30.,distance(vWorld,cameraPosition))*steep;
      float across=vSurface.x*30.+risen*2., high=max(paint.r,max(paint.g,paint.b)), bloom=vKind.x==FLOWERS?max(smoothstep(.62,.8,min(paint.r,min(paint.g,paint.b))),smoothstep(.3,.5,high-min(paint.r,paint.b))*step(paint.g*1.02,max(paint.r,paint.b)))*smoothstep(.3,.5,risen):0., strand=mix(fract(sin(floor(across)*12.99)*43758.5),fract(sin(floor(across+1.)*12.99)*43758.5),smoothstep(.2,.8,fract(across)));
      diffuseColor.rgb*=mix((.7+.95*risen)*(.72+.5*strand),1.,steep*.75); float grain=mix(mix(.6,.62,steep),.85,far)+mix(mix(.95,.55,steep),.28,far)*risen+(dot(paint.rgb,vec3(.33))-.35)*mix(1.5,.45,far)+(strand-.5)*.45*steep, soilLight=dot(soil,vec3(.33)), dark=smoothstep(soilLight,soilLight*.35,dot(diffuseColor.rgb,vec3(.33)))*far*.7; vec3 petals=paint.rgb*paint.rgb*.62; diffuseColor.rgb=mix(diffuseColor.rgb,soil*grain,max(max((1.-smoothstep(.0,.55,risen))*mix(.35,mix(.5,.8,far),lawn),dark),max(lawn*leafy*mix(.2,.8,far),steep*(vKind.x==${findLayerIndex("cover")}?.45+.2*lawn:vKind.x==FLOWERS?.8*lawn:0.)))); if(vKind.x==FLOWERS&&risen>.75&&fract(vSurface.x*2.)<.25) bloom=1.; diffuseColor.rgb=mix(diffuseColor.rgb,petals,bloom);
      float away=distance(vWorld,cameraPosition), gloomy=smoothstep(soilLight*1.1,soilLight*.45,dot(diffuseColor.rgb,vec3(.33))); vec3 rolled=mix(vec3(1.),findRolling(vWorld.xz),findRollingShare(vWorld)); diffuseColor.rgb=mix(diffuseColor.rgb,soil*vec3(.76,.86,.92)*rolled*rolled*(.74+.26*risen)*clamp(.45+dot(paint.rgb,vec3(.33))*1.6,.62,1.2),lawn*(1.-steep)*max(smoothstep(9.,38.,away),smoothstep(3.,9.,away)*gloomy*.9)*(vKind.x==FLOWERS?.6*(1.-bloom):.88)); }`.replaceAll("FLOWERS", String(findLayerIndex("flowers")));

const PUT_NORMAL = /* glsl */ `
  { vec3 bump=vec3(detail.xy*2.-1.,0.); bump.xy*=1.-puddle*.96; bump.xy*=1.-snowed*.7; bump.z=sqrt(max(1.-dot(bump.xy,bump.xy),.05)); vec2 atUv=SURFACE_UV; normal=normalize(findFrame(-vViewPosition,normal,atUv)*bump);
    float near=smoothstep(34.,12.,length(vViewPosition)); if(rainy*near>.05){ vec2 r=vWorld.xz*5.; float ring=0.; for(int i=0;i<2;i++){ vec2 cell=floor(r)+float(i)*7.; vec2 f=fract(r)-.5; float t=fract(uTime*.9+fract(sin(dot(cell,vec2(12.98,78.23)))*43758.5)); float d=length(f); ring+=sin((d-t*.6)*38.)*smoothstep(.14,.0,abs(d-t*.6))*(1.-t); r=r*1.31+3.7; } normal=normalize(normal+vec3(ring*.07*rainy*near,0.,ring*.05*rainy*near)); } }`;

/// Плесо віддзеркалює хмари: світлі плями пливуть разом із камерою, тож воду видно й згори.
const PUT_POOL_SHINE = `if(pool>.01){ vec3 way=normalize(vWorld-cameraPosition); vec2 mirrored=vWorld.xz-way.xz/min(way.y,-.12)*9.; vec2 ripple=(readClouds(vWorld.xz/1.9+uTime*.012).yz-.5)*1.6; float sky=smoothstep(.3,.75,readClouds((mirrored+ripple)/23.+uTime*.002).x); reflectedLight.indirectSpecular+=uFogNear*pool*open*(.035+.11*sky)*(1.-.6*abs(way.y)); }`;

const PUT_LIGHT = /* glsl */ `
  float cavity=mix(1.,detail.a,.75); float skyReach=mix(uDeep,1.,open*open)*ambientReach*cavity;
  reflectedLight.indirectDiffuse*=skyReach; reflectedLight.indirectSpecular*=skyReach*mix(1.,.35,1.-open);
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*bounced.rgb*uLampBounce*ambientReach*cavity;
  ${PUT_POOL_SHINE} reflectedLight.directSpecular*=1.-sunk; reflectedLight.directSpecular/=1.+max(reflectedLight.directSpecular.r,max(reflectedLight.directSpecular.g,reflectedLight.directSpecular.b))/1.2; reflectedLight.directDiffuse*=mix(1.,cavity,.35); if(isLeaf){ float sheen=mix(.3,1.,smoothstep(.25,.7,normalize(cameraPosition-vWorld).y)); reflectedLight.directSpecular*=sheen; reflectedLight.indirectSpecular*=sheen; }`;

/// Площина зрізу — темний рівний тон самого матеріалу: будь-який малюнок тут перетягував би погляд від кімнати.
/// Вивороти тіл без кришки малюють ту саму площину, ніби тіло суцільне. Світло своє, бо площина лежить усередині стіни, у її ж тіні.
const PUT_SECTION = `if(part.y<1e5&&!isLeaf&&vSway<=0.&&(!gl_FrontFacing||vSway<0.)){ vec3 way=vWorld-cameraPosition; vec3 cut=cameraPosition+way*((part.y-cameraPosition.y)/min(way.y,-.001));
    vec3 tone=textureLod(uSurfaceColor,vec3(.5,.5,float(vKind.x)),12.).rgb; tone*=tone; float gray=max(dot(tone,vec3(.33)),.01); tone=mix(tone,vec3(gray),.2)*(clamp(gray,.05,.16)/gray);
    outgoingLight=tone*(.9+.2*readClouds(cut.xz*.4).x)*(mix(uAmbient,vec3(dot(uAmbient,vec3(.33))),.75)*2.2+readLight(cut).rgb*.4+uDaylight*.35+.2); }`;

/// Шибка показує світло того, що за нею: темна кімната не світиться, а зсередини видно небо. Знадвору вночі освітлене вікно яскравіше за правду: це орієнтир. Ромби у свинці трохи різняться товщиною й нахилом.
const LOOK_THROUGH_PANE = /* glsl */ `vec2 lattice=vec2(vSurface.x/.15+vSurface.y/.2,vSurface.x/.15-vSurface.y/.2), quarrel=floor(lattice), rim=.5-abs(fract(lattice)-.5); float mood=vTint.z;
    vec2 dice=fract(sin(vec2(dot(quarrel,vec2(12.9,78.2)),dot(quarrel,vec2(39.3,11.1)))+mood*41.)*43758.5); float thin=fwidth(lattice.x)*.7, lead=mix(1.-smoothstep(.035-thin*.5,.035+thin*.5,min(rim.x,rim.y)),.14,smoothstep(.12,.4,thin));
    vec3 way=normalize(vWorld-cameraPosition); float square=min(abs(dot(way,vWorldNormal)),1.); vec3 past=way*.9/max(square,.45); vec3 bent=vec3(dice.x-.5,(dice.y-.5)*.8,dice.x-dice.y)*.7+(paint.rgb-.5)*.5;
    vec4 beyond=readLight(vWorld+past+bent), near=readLight(vWorld-past*.8);
    vec2 inset=min(vTint.xy,1.-vTint.xy); float body=mix(.45,1.,smoothstep(0.,.22,inset.x)*smoothstep(0.,.12,inset.y))*mix(1.3,.58,vTint.y)*(.62+.76*dice.y)*(.7+.6*mood);
    vec3 hue=mix(vec3(1.,.9,.66),vec3(.86,1.,.8),dice.x*.7+mood*.3);
    totalEmissiveRadiance+=((beyond.rgb*mix(PANE_LAMP,vec3(.5),min(1.,beyond.a*2.))*(1.-.6*smoothstep(.6,1.,uDaylight)+PANE_BEACON*smoothstep(.02,.15,near.a-beyond.a)*(1.-smoothstep(.1,.6,uDaylight)))+uFogNear*beyond.a*PANE_SKY)*hue*body+near.rgb*(.03+.4*pow(1.-square,5.)))*part.w*(1.-lead);
    diffuseColor.rgb=mix(vec3(.018,.024,.026),vec3(.035,.036,.04),lead); roughnessFactor=mix(.1+.12*dice.x,.6,lead);`.replace("PANE_LAMP", "vec3(16.,11.5,6.5)").replace("PANE_SKY", ".7").replace("PANE_BEACON", "3.0");

/// Той самий матеріал для стін, ґрунту й дахів: різниться лише звідки береться малюнок поверхні.
export function createWorldMaterial(shared: SharedUniforms, kind: "solid" | "terrain"): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ side: DoubleSide, shadowSide: DoubleSide });
  const isTerrain = kind === "terrain";
  material.customProgramCacheKey = () => `world-${kind}`;
  const ground = { uGround: { value: new DataTexture(new Uint8Array(4), 1, 1) as Texture }, uGroundFrame: { value: new Vector4(0, 0, 1, 1) }, uGroundScale: { value: 1 }, uBeyond: { value: new Vector4() } };
  material.userData.ground = ground;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, isTerrain ? ground : {});
    writeVertex(shader, isTerrain);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${COMMON_PARS}${SURFACE_PARS}${FIELD_PARS}${isTerrain ? TERRAIN_PARS : SOLID_PARS}`)
      .replace("#include <map_fragment>", `${isTerrain ? READ_TERRAIN : READ_SOLID}${PUT_SURFACE.replace("GROWTH", isTerrain ? "" : GROW_MOSS)}${isTerrain ? "" : PUT_MEADOW_TONE}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(surfaceRough,.05,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal*.92;")
      .replace("#include <normal_fragment_begin>", isTerrain ? "vec3 normal=normalize(vNormal); if(cliff>.003) normal=normalize(mix(normal,normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),cliff*.45)); vec3 nonPerturbedNormal=normal;" : "float faceDirection=gl_FrontFacing?1.:-1.; vec3 normal=normalize(vNormal)*(isLeaf?1.:faceDirection); if(isLeaf&&vSoil>=0) normal=normalize(mix(normal,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),.85*(1.-above))); vec3 nonPerturbedNormal=normal;")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL.replace("SURFACE_UV", isTerrain ? "at" : "vSurface"))
      .replace("#include <emissivemap_fragment>", isTerrain ? "" : `if(vKind.x==${findLayerIndex("glass")}&&vGlow>0.){ ${LOOK_THROUGH_PANE} } else if(vKind.x!=${findLayerIndex("thatch")}) totalEmissiveRadiance+=diffuseColor.rgb*max(vGlow,0.)*part.w*(isLeaf?1.:.6+paint.a*.8)*(1.-uDaylight*.5);`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${PUT_LIGHT}${PUT_FLASH}`)
      .replace("#include <opaque_fragment>", `${isTerrain ? "" : "if(isLeaf){ vec3 through=diffuseColor.rgb*uFogSun*vec3(.8,1.,.55)*(pow(max(dot(normalize(vWorld-cameraPosition),uSunWay),0.),3.)*.7+max(-dot(vWorldNormal,uSunWay),0.)*.3+(vSoil<0?.2:0.))*open; if(vSoil>=0) through*=min(1.,.4*dot(outgoingLight,vec3(.33))/max(dot(through,vec3(.33)),1e-4))*smoothstep(40.,6.,distance(vWorld,cameraPosition)); outgoingLight+=through; } " + PUT_SECTION + " outgoingLight+=vec3(1.,.66,.3)*part.z*(.05+.25*pow(max(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),0.),2.));"}\n#include <opaque_fragment>`)
      .replace("#include <fog_fragment>", `gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWorld,cameraPosition,open);${PUT_FIELD}`);
  };
  return material;
}

export function aimGround(material: Material, { texture, beyond, beyondTone, minX, minZ, step, columns, rows }: GroundMap) {
  const ground = material.userData.ground as { uGround: { value: Texture }; uGroundFrame: { value: Vector4 }; uGroundScale: { value: number }; uBeyond: { value: Vector4 } };
  ground.uGround.value = texture;
  ground.uGroundFrame.value.set(minX, minZ, columns, rows);
  ground.uGroundScale.value = 1 / step;
  ground.uBeyond.value.set(...beyondTone, beyond);
}

const SWAY = /* glsl */ ` if(meta.z>0.){
#ifdef USE_INSTANCING
  vec3 root=instanceMatrix[3].xyz;
#else
  vec3 root=position;
#endif
  float phase=dot(root.xz,vec2(.35,.27)); float gust=.6+.4*sin(uTime*.7+phase*.35); vec2 push=uWind*meta.z*gust;
  transformed.xz+=push*(.55+.45*sin(uTime*2.1+phase*2.3))+uWind.yx*meta.z*.35*sin(uTime*5.3+phase*9.+position.y*4.); transformed.y-=length(push)*.12; }`;
const PUT_WORLD = /* glsl */ `
  vec3 facing=objectNormal;
#ifdef USE_INSTANCING
  mat4 toWorld=modelMatrix*instanceMatrix; facing/=vec3(dot(instanceMatrix[0],instanceMatrix[0]),dot(instanceMatrix[1],instanceMatrix[1]),dot(instanceMatrix[2],instanceMatrix[2]));
#else
  mat4 toWorld=modelMatrix;
#endif
  vWorld=(toWorld*vec4(transformed,1.)).xyz; vWorldNormal=normalize(mat3(toWorld)*facing);`;

/// Тінь від листя має форму листя, а сховане для ока й далі заступає світло.
/// Крона не суцільна: сонце проходить крізь неї плямами різного розміру. Малюнок лежить у площині, перпендикулярній до променя, тож не повзе за камерою тіні.
const LEAF_GAPS = `varying vec2 vBeam;
float hashGap(vec2 at){ return fract(sin(dot(at,vec2(12.9898,78.233)))*43758.5453); }
float findGap(vec2 at){ vec2 cell=floor(at), k=smoothstep(0.,1.,fract(at)); return mix(mix(hashGap(cell),hashGap(cell+vec2(1.,0.)),k.x),mix(hashGap(cell+vec2(0.,1.)),hashGap(cell+1.),k.x),k.y); }
bool isLeafGap(){ return findGap(mat2(4.,-1.6,1.6,4.)*vBeam)*.55+findGap(vBeam*11.)*.45+hashGap(floor(vBeam*33.))*.35>.795; }`;

export function createShadowMaterials(shared: SharedUniforms) {
  const patch = (shader: WebGLProgramParametersWithUniforms, isSun: boolean) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime; uniform vec2 uWind; attribute vec4 meta; flat varying int vShape; varying vec2 vSurface; varying vec2 vBeam;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvBeam=mvPosition.xy-viewMatrix[3].xy;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvShape=int(meta.x+.5); vSurface=uv;${SWAY} if(meta.z<0.||(meta.w>.9&&vShape==${findLayerIndex("wax")})) transformed=vec3(0.);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform highp sampler2DArray uSurfaceColor; flat varying int vShape; varying vec2 vSurface; ${isSun ? LEAF_GAPS : ""}`)
      .replace("#include <map_fragment>", `if(${isCard("vShape")}&&(texture(uSurfaceColor,vec3(vSurface,float(vShape))).a<.42${isSun ? "||isLeafGap()" : ""})) discard; if(vShape==${findLayerIndex("glass")}) discard;`);
  };
  const [depth, distance] = [new MeshDepthMaterial({ side: DoubleSide }), new MeshDistanceMaterial({ side: DoubleSide })];
  for (const [material, key] of [[depth, "depth"], [distance, "distance"]] as const) {
    material.onBeforeCompile = (shader) => patch(shader, key === "depth");
    material.customProgramCacheKey = () => `world-shadow-${key}`;
  }
  return { depth, distance, dispose: () => { depth.dispose(); distance.dispose(); } };
}

function writeVertex(shader: WebGLProgramParametersWithUniforms, isTerrain: boolean) {
  const pars = isTerrain
    ? ""
    : "attribute vec3 color; attribute vec4 meta; attribute vec4 sprig; flat varying ivec2 vKind; flat varying int vSoil; flat varying vec3 vSoilTone; varying float vGlow; varying float vSway; uniform highp sampler2D uParts;\n" + `const vec3 TONES[${TONES_IN_ORDER.length}]=vec3[](${TONES_IN_ORDER.map((tone) => `vec3(${tone.map((value) => value.toFixed(3)).join(",")})`).join(",")});`;
  const write = isTerrain ? "vTint=vec3(.5);" : `vTint=color; vSurface=uv; vKind=ivec2(meta.x+.5,meta.y+${PART_MIDDLE}.5); vSoil=-1; vSoilTone=vec3(1.); vGlow=meta.w; vSway=meta.z;\n if(meta.z<0.){ float cut=texelFetch(uParts,ivec2(vKind.y%64,vKind.y/64),0).y-modelMatrix[3].y; transformed=cut>position.y&&cut<position.y-meta.z?vec3(position.x,cut-.024+.04*min(meta.w,.5)+.0002*float(vKind.y%5),position.z):vec3(0.); }\n#ifdef USE_INSTANCING\n if(sprig.w<0.){ vKind.y=int(sprig.x+.5); int side=int(fract(meta.x)*10.+.5); if(side>0){ vec3 wide=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vSurface=side==1?uv.yx*wide.zy:side==2?uv*wide.xz:uv*wide.xy; } if(meta.y>.5) vTint*=mod(floor(sprig.y/vec3(65536.,256.,1.)),256.)/64.; if(sprig.z<0.){ vec3 spot=instanceMatrix[3].xyz; vSurface+=fract(vec2(spot.x*.37+spot.z*.53,spot.y*.71+spot.x*.19)); if(vGlow==0.) vGlow=sprig.z*(sprig.w==-2.?1.:1.-max(0.,normal.z*(sprig.w+2.))); } }\n else if(sprig.w>0.){ int look=int(sprig.x+.5); vKind.x=look/64%64; vSoil=look%64-1; vSoilTone=TONES[look/4096]; vSurface+=sprig.yz; transformed*=1.-smoothstep(sprig.w*.75,sprig.w,distance(cameraPosition,instanceMatrix[3].xyz)); }\n#endif\n`;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\nuniform float uTime; uniform vec2 uWind; varying vec3 vWorld; varying vec3 vWorldNormal; varying vec2 vSurface; centroid varying vec3 vTint;\n${pars}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${write}${isTerrain ? "" : SWAY}`)
    .replace("#include <project_vertex>", `#include <project_vertex>\n${PUT_WORLD}`);
}
