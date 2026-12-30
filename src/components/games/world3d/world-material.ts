import { Color, DataTexture, DoubleSide, EqualDepth, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, ShaderChunk, Vector2, Vector3, Vector4, type Data3DTexture, type Material, type Texture, type WebGLProgramParametersWithUniforms } from "three";
import { ACRE_PARS, PAINT_ACRES } from "./far-fields";
import { FAR_RIVER_PARS } from "./far-river";
import { EARTHEN_FLOCK, FLOCK_SHADER } from "./foliage";
import { createFieldUniforms, FIELD_PARS, PUT_FIELD, PUT_FLASH } from "./spell-field";
import { TONES_IN_ORDER } from "./biome-looks";
import type { GroundMap } from "./ground-map";
import { PART_MIDDLE } from "./mesh-writer";
import { ROCK_BEDS } from "./rock-beds";
import { CLOUD_LAYER, findLayerIndex, FIRST_CARD, GROUND_TILE, isMetal, SURFACE_LAYERS, type SurfaceLayer } from "./surface-layers";
import { unrollLoops } from "./unroll-loops";

/// Полумʼя, якому забракло справжнього світла, однаково кладе пляму довкола: місце й дальність, а слідом барва й те саме decay, що в ліхтаря.
const MAX_SPARE_FLAMES = 6;
export const createSpareFlames = () => ({ uSpareCount: { value: 0 }, uSpareFlames: { value: Array.from({ length: MAX_SPARE_FLAMES * 2 }, () => new Vector4()) } });

export type SharedUniforms = ReturnType<typeof createSharedUniforms>;

export function createSharedUniforms() {
  return {
    uSurfaceColor: { value: null as Texture | null }, uSurfaceDetail: { value: null as Texture | null }, uParts: { value: null as Texture | null },
    uLight: { value: null as Data3DTexture | null }, uOcclusion: { value: null as Data3DTexture | null }, uVolumeMin: { value: new Vector3() }, uVolumeSize: { value: new Vector3(1, 1, 1) },
    uTime: { value: 0 }, uWind: { value: new Vector2(0.3, 0.1) }, uWet: { value: 0 }, uSnow: { value: 0 }, uAmbient: { value: new Color(0.1, 0.12, 0.16) }, uDeep: { value: 0.05 },
    uFogNear: { value: new Color(0.5, 0.6, 0.7) }, uFogSun: { value: new Color(1, 0.7, 0.4) }, uFogDensity: { value: 0.01 }, uFogBase: { value: 0 }, uFogClear: { value: 0 }, uSunWay: { value: new Vector3(0, 1, 0) },
    uLampBounce: { value: 0.5 }, uDaylight: { value: 0 }, uMasterGlow: { value: 0 }, uHeroFill: { value: 0 }, ...createSpareFlames(), ...createFieldUniforms(),
  };
}

export const COMMON_PARS = /* glsl */ `
uniform highp sampler3D uLight; uniform highp sampler3D uOcclusion; uniform vec3 uVolumeMin; uniform vec3 uVolumeSize; uniform float uTime; uniform vec3 uAmbient; uniform float uDeep; uniform float uLampBounce;
uniform vec3 uFogNear; uniform vec3 uFogSun; uniform float uFogDensity; uniform float uFogBase; uniform float uFogClear; uniform vec3 uSunWay;
vec4 readLight(vec3 p){ vec3 at=(p-uVolumeMin)/uVolumeSize; vec4 found=texture(uLight,clamp(at,0.,1.)); found.rgb*=found.rgb; if(at.x<0.||at.z<0.||at.x>1.||at.z>1.||at.y>1.) found=vec4(0.,0.,0.,1.); return found; }
vec3 applyFog(vec3 color, vec3 p, vec3 eye, float open){
  vec3 way=p-eye; float far=length(way); way/=max(far,.001); far=max(far-uFogClear,0.);
  float height=clamp(exp(-(p.y-uFogBase)*.075),.25,2.4); float haze=1.-exp(-far*uFogDensity*height-max(far-45.,0.)*.0042);
  float glow=pow(max(dot(way,uSunWay),0.),6.); vec3 tone=mix(uFogNear,uFogSun,glow*.75);
  return mix(color,tone,haze*mix(.35,1.,open));
}
float ditherNoise(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

const SURFACE_PARS = /* glsl */ `
uniform highp sampler2DArray uSurfaceColor; uniform highp sampler2DArray uSurfaceDetail; uniform highp sampler2D uParts; uniform float uWet; uniform float uSnow; uniform float uDaylight; uniform int uSpareCount; uniform vec4 uSpareFlames[${MAX_SPARE_FLAMES * 2}];
const float METALS[${SURFACE_LAYERS.length}]=float[](${SURFACE_LAYERS.map((layer) => (isMetal(layer) ? "1." : "0.")).join(",")});
varying vec3 vWorld; varying vec3 vWorldNormal; varying vec2 vSurface;
/// На пруті, тоншому за піксель, звичайний varying продовжує барву далеко за край трикутника, і її квадрат спалахує випадковим кольором.
centroid varying vec3 vTint;
vec4 readClouds(vec2 p){ return texture(uSurfaceDetail,vec3(p,${findLayerIndex(CLOUD_LAYER)}.)); }
/// Великі хвилі тону надають схилу форму: від оливкових низин до сухої соломи, ніде не яскравіше за луку зблизька.
vec3 findRolling(vec2 p){ return mix(vec3(.79,.77,.82),vec3(.94,.82,.92),smoothstep(.3,.68,readClouds(p/230.+.4).x*.6+readClouds(p/61.).z*.4)); }
/// Великі плями тону спільні для землі й рослин на ній.
/// Згори відстань — це висота камери, тож там хвилі тону лишаються слабкими: інакше лука жовкне від наближення.
float findRollingShare(vec3 at){ float away=distance(at,cameraPosition); return mix(.3,1.,smoothstep(12.,45.,away)*smoothstep(.7,.35,(cameraPosition.y-at.y)/away)); }
vec3 findMeadowTone(vec2 p){ vec4 broad=readClouds(p/83.), patchy=readClouds(p/31.+.37); float dry=smoothstep(.36,.64,broad.x*.55+patchy.y*.45); return mix(vec3(.74,.84,.78),vec3(1.14,.98,.8),dry)*(.5+patchy.z); }
/// Дрібні рівні текстури розмивають прозорість: без поправки крони вдалині лисіють.
float findLod(vec2 uv){ vec2 dx=dFdx(uv)*float(textureSize(uSurfaceColor,0).x), dy=dFdy(uv)*float(textureSize(uSurfaceColor,0).x); return max(0.,.5*log2(max(max(dot(dx,dx),dot(dy,dy)),1e-6))); }
/// Соляна підлога й плита на ній беруть тон із місця у світі, тож він переходить через край плити. Шум тут рахований: читати для плити ще й хмари задорого.
vec3 findSaltTone(vec2 p){ vec2 a=p*.31+1.6*sin(p.yx*.17+vec2(.5,2.3)); return mix(vec3(.8,.76,.72),vec3(1.08,1.04,.99),.5+.42*sin(a.x)*sin(a.y)); }
/// Тріскається лише частина підлоги: решта — цілий камінь.
float findCracked(vec2 p){ vec2 a=p*.62+1.9*sin(p.yx*.27+vec2(1.1,.3)); return smoothstep(-.05,.4,sin(a.x)*sin(a.y)); }
float findSaltDip(float high, float cracked){ return mix(.94,mix(.9,.72,cracked),smoothstep(.5,.26,high)); }
mat3 findFrame(vec3 p, vec3 n, vec2 uv){ vec3 q0=dFdx(p), q1=dFdy(p); vec2 s0=dFdx(uv), s1=dFdy(uv); vec3 q1p=cross(q1,n), q0p=cross(n,q0); vec3 t=q1p*s0.x+q0p*s1.x, b=q1p*s0.y+q0p*s1.y; float scale=inversesqrt(max(max(dot(t,t),dot(b,b)),1e-12)); return mat3(t*scale,b*scale,n); }
`;

const SOLID_PARS = /* glsl */ `uniform float uMasterGlow; flat varying ivec2 vKind; flat varying int vSoil; flat varying vec3 vSoilTone; varying float vGlow; varying float vSway; vec4 part;
const float STRAWS=200.;
/// Довжина соломини на цьому місці краю: пасма різної довжини, а кінчик кожної звужується. Здалеку лишаються самі пасма.
float findStraw(float u){ float at=u*STRAWS, lock=u*STRAWS/9.; vec2 dice=fract(sin(floor(vec2(at,lock))*vec2(78.233,39.425))*43758.5); float next=fract(sin(floor(lock+1.)*39.425)*43758.5); float far=smoothstep(.35,1.,fwidth(at)); float tuft=mix(dice.y,next,smoothstep(.55,1.,fract(lock))); return .35+.4*tuft+mix(.4*dice.x-abs(fract(at)-.5)*.5,.1,far); }
/// Стеблина звужується догори й починається не по лінійці; менше нуля — просвіт між стеблами.
float findStrand(vec2 uv, float count){ float at=uv.x*count; float tall=.15+.85*fract(sin(floor(at)*78.233)*43758.5); float up=fract(uv.y*2.); return min(1.-up/tall-abs(fract(at)-.5)*1.6,(up-.2*fract(tall*7.3))*12.); }`;
const isLayer = (name: string, layers: readonly SurfaceLayer[]) => `(${layers.map((layer) => `${name}==${findLayerIndex(layer)}`).join("||")})`;
export const TILING_PARS = /* glsl */ `struct Tiling { vec2 uv; vec2 dx; vec2 dy; vec2 first; vec2 second; mat2 turn; mat2 nextTurn; float share; };
mat2 findTurn(float angle){ float c=cos(angle), s=sin(angle); return mat2(c,s,-s,c); }
/// Дві зсунуті копії, що перетікають за повільним шумом: плитка не повторюється на око. spin ще й повертає кожну копію по-своєму.
Tiling planTiling(vec2 uv, vec2 p, float spin){ float k=readClouds(p/97.+.13).w*11.; float i=floor(k); return Tiling(uv,dFdx(uv),dFdy(uv),sin(vec2(3.,7.)*i),sin(vec2(3.,7.)*(i+1.)),findTurn(i*spin),findTurn((i+1.)*spin),smoothstep(.3,.7,fract(k))); }
Tiling planTiling(vec2 uv, vec2 p){ return planTiling(uv,p,0.); }
vec4 readCopy(highp sampler2DArray sheet, Tiling t, mat2 turn, vec2 shift, float layer){ return textureGrad(sheet,vec3(turn*t.uv+shift,layer),turn*t.dx,turn*t.dy); }
vec4 readTiled(highp sampler2DArray sheet, Tiling t, float layer){
  if(t.share<=0.) return readCopy(sheet,t,t.turn,t.first,layer); if(t.share>=1.) return readCopy(sheet,t,t.nextTurn,t.second,layer);
  return mix(readCopy(sheet,t,t.turn,t.first,layer),readCopy(sheet,t,t.nextTurn,t.second,layer),t.share);
}
`;
const TERRAIN_PARS = /* glsl */ `${FLOCK_SHADER}${ACRE_PARS}
uniform sampler2D uGround; uniform vec4 uGroundFrame; uniform float uGroundScale; uniform vec4 uBeyond; vec4 part=vec4(1.,1e6,0.,1.);${FAR_RIVER_PARS}
${TILING_PARS}vec4 turnBack(vec4 detail, mat2 turn){ return vec4((detail.xy-.5)*turn+.5,detail.zw); }
/// Рельєф повернутої копії дивиться туди ж, куди й решта землі.
vec4 readRelief(Tiling t, float layer){
  if(t.share<=0.) return turnBack(readCopy(uSurfaceDetail,t,t.turn,t.first,layer),t.turn); if(t.share>=1.) return turnBack(readCopy(uSurfaceDetail,t,t.nextTurn,t.second,layer),t.nextTurn);
  return mix(turnBack(readCopy(uSurfaceDetail,t,t.turn,t.first,layer),t.turn),turnBack(readCopy(uSurfaceDetail,t,t.nextTurn,t.second,layer),t.nextTurn),t.share);
}
vec4 readGround(vec2 texel,float page){ return texelFetch(uGround,ivec2(clamp(texel,vec2(0.),uGroundFrame.zw-1.)+vec2(0.,page*uGroundFrame.w)),0); }
/// Рівень води між клітинками плавний: інакше мокрий берег обривається квадратами мапи.
float readLevel(vec2 texel,float mark){ vec2 from=floor(texel-.5), share=fract(texel-.5); float level=0., total=1e-6;
  for(int i=0;i<4;i++){ vec2 step1=vec2(i&1,i>>1); vec4 cell=readGround(from+step1,2.); vec2 near=mix(1.-share,share,step1); float w=near.x*near.y*step(abs(cell.a-mark),.1); level+=(cell.r*65280.+cell.g*255.)*w; total+=w; }
  return level/total*.01-327.68; }
/// За краєм мапи рослинність віддзеркалюється, а не тягнеться смугами.
vec4 readMirrored(vec2 texel,float page){ vec2 last=uGroundFrame.zw-1.; return readGround(last-abs(last-abs(texel)),page); }
`;

const isCard = (name: string) => `(${name}>=${FIRST_CARD})`;
/// Високий пучок, рогіз чи кущ упритул до ока закриває пів екрана: під ногами він стелиться.
const isTuft = (["cover", "flowers", "ferns", "thatch", "twigs"] as const).map((layer) => `vKind.x==${findLayerIndex(layer)}`).join("||");

/// Скелю на зрізі завжди малює камінь (rock-cut), тож і соляна стіна в ній не світиться білою плитою.
const CLIFF = isLayer("kind", ["rock", "salt"]);
const BROKEN_STONE = isLayer("kind", ["fieldstone", "ashlar", "cobble", "brick", "slate"]);
const BROKEN_WOOD = isLayer("kind", ["timber", "planks", "darkwood", "hewn", "bark"]);

/// Кромка зрізу щербата: у мурі випадають цілі камені, у дереві відколюються тріски. Скеля ламається великими уступами.
/// Малюнок зламу — фото самого матеріалу: під тесаною лицьовою плитою бут, у глині камінці.
const BREAK_PARS = /* glsl */ `
float findChip(float k){ return fract(sin(k*12.9898)*43758.5453); }
float findBreakDip(vec3 p, int kind){ if(${CLIFF}) return .42*smoothstep(.25,.75,.5+.25*sin(p.x*1.7+sin(p.z*1.1)*1.3)+.25*sin(p.z*1.9+sin(p.x*.9)*1.5))+.1*findChip(floor((p.x*.83+p.z*.56)*2.3)+floor((p.z*.83-p.x*.56)*1.9)*7.); bool isStone=${BROKEN_STONE}, isWood=${BROKEN_WOOD}; if(!isStone&&!isWood&&kind!=${findLayerIndex("plaster")}) return 0.;
  float along=p.x*.83+p.z*.56; return isWood?.03*findChip(floor(along*17.)):.045*findChip(floor(along*3.7))+.015*findChip(floor(along*13.)+7.); }
float findBreakTone(vec2 p, vec2 laid, int kind, float away){ bool isStone=${BROKEN_STONE}, isWood=${BROKEN_WOOD}; if(!isStone&&!isWood&&kind!=${findLayerIndex("plaster")}&&kind!=${findLayerIndex("earth")}) return 1.;
  int shown=isWood||kind==${findLayerIndex("brick")}?kind:${findLayerIndex("fieldstone")}; float level=clamp(log2(away*float(textureSize(uSurfaceColor,0).x)/2048.),0.,6.); vec2 at=isWood?laid:p/(kind==shown?2.:1.7);
  vec3 near=textureLod(uSurfaceColor,vec3(at,float(shown)),level).rgb, mean=textureLod(uSurfaceColor,vec3(.5,.5,float(shown)),12.).rgb;
  float tone=clamp(dot(near*near,vec3(.33))/max(dot(mean*mean,vec3(.33)),.01),.15,2.6); return mix(1.,pow(tone,isStone?1.25:isWood?.9:.4),smoothstep(75.,30.,away)); }
`;

/// Небо й кути читаємо раз: печерна підлога знає з них, де вона під склепінням, а де під стіною.
const READ_SPACE = /* glsl */ `
  vec4 bounced=readLight(vWorld+vWorldNormal*.55); float open=bounced.a;
  vec3 seen=(vWorld+vWorldNormal*.5-uVolumeMin)/uVolumeSize; vec4 walled=texture(uOcclusion,clamp(seen,0.,1.)); float shade=walled.r;`;

export const READ_PART = "part=texelFetch(uParts,ivec2(vKind.y%64,vKind.y/64),0);";
export const PLACE_CAP = "transformed=cut>position.y&&";
const READ_SOLID = /* glsl */ `
  ${READ_PART}
  if(vWorld.y>part.y-(part.y<1e5&&vSway>=0.?findBreakDip(vWorld,vKind.x):0.)) discard; if(part.x<1.&&part.x<=ditherNoise(gl_FragCoord.xy)+.002) discard;
  bool isSaltPlate=vKind.x==SALT_LAYER&&min(vSurface.x,vSurface.y)>9.; vec2 skin=isSaltPlate?vWorld.xz/GROUND_TILE:vSurface; vec4 paint=texture(uSurfaceColor,vec3(skin,float(vKind.x))); bool isLeaf=${isCard("vKind.x")}; vec4 detail=isLeaf?vec4(.5,.5,.78,1.):texture(uSurfaceDetail,vec3(skin,float(vKind.x)));
  float remote=smoothstep(40.,80.,distance(vWorld,cameraPosition)); float above=vSoil<0?0.:smoothstep(.25,.7,normalize(cameraPosition-vWorld).y); if(vKind.x==${findLayerIndex("cover")}&&vSoil<0&&smoothstep(mix(.2,.06,remote),mix(.5,.12,remote),abs(dot(normalize(cross(dFdx(vWorld),dFdy(vWorld))),normalize(cameraPosition-vWorld))))<=ditherNoise(gl_FragCoord.xy)) discard; bool isFern=vKind.x==${findLayerIndex("ferns")}; if(vKind.x==${findLayerIndex("thatch")}&&vGlow>0.&&findStraw(vSurface.x)<vGlow) discard; if(isLeaf&&paint.a*(1.+mix(.22,-.06,isFern?above:0.)*findLod(vSurface))<.45) discard; float metal=METALS[min(vKind.x,${SURFACE_LAYERS.length - 1})]; float hollow=.5, damp=0., lush=0., pool=0., sunk=0., soaked=0.;
  if(vSoil>=0&&vKind.x==${findLayerIndex("cover")}&&above>0.){ float wide=smoothstep(.15,.7,fwidth(vSurface.x*88.)); if(mix(1.,mix(findStrand(vSurface,88.),findStrand(vSurface,20.),wide),above)<0.) discard; }`.replace("SALT_LAYER", String(findLayerIndex("salt"))).replace("GROUND_TILE", GROUND_TILE.toFixed(1));

const ROCK_UNDER = `float under=isSaltPlate||vKind.x==${findLayerIndex("rock")}?1.-smoothstep(.08,.3,open):0.;
  if(isSaltPlate&&under>0.) paint.rgb*=mix(vec3(1.),findSaltDip(paint.a,findCracked(vWorld.xz))*findSaltTone(vWorld.xz),under);`;

/// На «Економному» рослин мало, тож листя, камінці й стеблини намальовано просто на землі: жодного трикутника й файла.
const STREW_LITTER = /* glsl */ `
  if(!isBarren&&under<=0.){ float nigh=smoothstep(22.,9.,distance(vWorld,cameraPosition))*(1.-cliff)*(1.-pool), warm=max(greens.x,smoothstep(1.2,1.32,local.r/max(local.b,.01)));
    if(nigh>.01) for(int i=0;i<3;i++){ bool isStone=i==2; float size=.15+.07*float(i); vec2 at=p/size+float(i)*3.7, cell=floor(at); vec4 dice=fract(sin(cell.x*vec4(127,269,419,371)+cell.y*vec4(311,183,372,97))*43758.5);
      float grain=max(length(stepX.xz),length(stepY.xz))/size, shown=step(dice.w,isStone?.06+traits.y*.6:mix(.5,.3+.5*wavy,warm))*nigh*smoothstep(.4,.14,grain); vec2 q=findTurn(dice.z*6.3)*(at-cell-.5-(dice.xy-.5)*.38);
      float shape=isStone?.08+.15*dice.x*dice.x-length(q*vec2(1.,1.35)):.13*(1.-q.x*q.x*11.)*mix(.25,1.,warm)-abs(q.y);
      paint.rgb=mix(paint.rgb*(1.-.4*smoothstep(-.11,.02,shape)*shown),isStone?paint.rgb*(1.+.5*dice.z+q.x)+.03:mix(mix(vec3(.4,.42,.2),vec3(.38,.25,.13),warm),vec3(.66,.52,.28),dice.x)*(.9+.8*q.y),smoothstep(-grain,grain,shape)*shown); } }`;

/// blur: здалеку під гострим кутом плитка сходить у свій середній колір, інакше на обрії видно її сітку.
/// calm: з тактичної висоти стеблини на фото стають лускою в піксель завширшки, тож зелень читаємо трохи мʼякше.
/// crust: зелень на камені сідає в западини й рветься об вищі брили, а де її мало, вона вигоріла й сірувата.
/// isCovered: стрімку скелю видно замість землі, тож пласкі шари під нею не читаємо.
/// Сипкі покриви кришаться одне в одне крихтами до пів метра; бруківка тримає рівний край.
const GREEN_LAYERS: readonly SurfaceLayer[] = ["grass", "meadow", "moss", "autumn"];
const READ_TERRAIN = unrollLoops(/* glsl */ `
  vec3 stepX=dFdx(vWorld), stepY=dFdy(vWorld); vec3 plane=abs(normalize(cross(stepX,stepY))), facing=mix(abs(vWorldNormal),plane,.65); facing.y=min(facing.y,abs(vWorldNormal.y)); bool isCrag=vSurface.y>.5; float metal=0.; bool isLeaf=false; vec2 p=vWorld.xz;
  vec4 wide=readClouds(p/61.), waves=readClouds(p/13.7+.21+wide.yz*.12), crumbs=readClouds(p/3.1+.6+waves.zy*.2); float broad=wide.x, wavy=waves.x, fine=crumbs.x;
  vec2 bend=(waves.yz-.5)*2.6+(crumbs.yz-.5)*1.1;
  vec2 home=(findHome(p)-uGroundFrame.xy)*GROUND_STEP, texel=home+bend-.5; vec2 base=floor(texel), share=smoothstep(.08,.92,fract(texel)); vec4 specks=readClouds(p/1.7+.3+waves.yw*.35);
  float near[4]=float[]((1.-share.x)*(1.-share.y),share.x*(1.-share.y),(1.-share.x)*share.y,share.x*share.y), weights[10]=float[](near[0],near[1],near[2],near[3],0.,0.,0.,0.,0.,0.); int kinds[10]=int[](0,0,0,0,EARTH,GRASS,MEADOW,MOSS,AUTUMN,GRAVEL);
  vec3 traits=vec3(0.); vec4 greens=vec4(0.), biome=vec4(0.); float green=0.; vec2 outside=max(max(-texel,texel-uGroundFrame.zw),0.); float far=smoothstep(3.,16.,length(outside)/uGroundScale+(wavy-.5)*12.);
  for(int i=0;i<4;i++){ vec2 corner=base+vec2(float(i&1),float(i>>1)); vec4 found=readGround(corner,0.); traits+=found.gba*near[i]; greens+=readMirrored(corner,1.)*near[i]; biome+=readMirrored(corner,3.)*near[i]; kinds[i]=int(found.r*255.+.5); }
  float rooted=dot(greens,vec4(1.)), crust=0., soil=0., rubble=0., dirt=0., strewn=0.; Tiling spun=planTiling(p/GROUND_TILE,p,2.4);
  greens=mix(greens,uBeyond.w==AUTUMN_LAYER?vec4(.15+.75*smoothstep(.42,.6,broad),.35,0.,.35):vec4(0.,.1+.8*smoothstep(.3,.7,broad),0.,.6),far); biome=mix(biome,vec4(uBeyond.rgb,0.),far); bool isBarren=IS_BARREN; 
  if(!(PAVED(0)||PAVED(1)||PAVED(2)||PAVED(3))){ vec2 loose=texel+((specks.yz-.5)*(isBarren?.6:.8)+(crumbs.zw-.5)*(isBarren?1.4:1.))*GROUND_STEP; float coarse=isBarren||uGroundScale>1.9?.5:1.; loose*=coarse; base=floor(loose); share=isBarren?fract(loose):smoothstep(.08,.92,fract(loose)); weights[0]=(1.-share.x)*(1.-share.y); weights[1]=share.x*(1.-share.y); weights[2]=(1.-share.x)*share.y; weights[3]=share.x*share.y;
    for(int i=0;i<4;i++){ vec2 corner=base+vec2(float(i&1),float(i>>1)); int found=int(readGround(corner/coarse,0.).r*255.+.5); if(found!=PAVING) kinds[i]=found; } }
  if(far<.5){ vec2 trail=home-.5+(specks.yz-.5)*.9*GROUND_STEP; vec2 from=floor(trail), within=smoothstep(0.,1.,fract(trail)); traits.yz=mix(mix(readGround(from,0.).ba,readGround(from+vec2(1.,0.),0.).ba,within.x),mix(readGround(from+vec2(0.,1.),0.).ba,readGround(from+1.,0.).ba,within.x),within.y); }
  float under=isBarren?1.-smoothstep(.08,.3,open):0.; facing=mix(facing,abs(vWorldNormal),under); Tiling lair=spun; lair.uv*=.5; lair.dx*=.5; lair.dy*=.5;
  /// Мох у печері росте островами: біля води й під стіною, а в проході камінь голий.
  rooted*=mix(1.,smoothstep(.68,.86,waves.z*.4+wide.y*.35+fine*.25+min(traits.x,.4)*.9+smoothstep(.35,.75,shade)*.22-.5*traits.y),under);
  for(int i=0;i<4;i++){ if(far>=.5) kinds[i]=int(uBeyond.w+.5); if(IS_GREEN){ green+=weights[i]; weights[i]=0.; if(rooted<.97&&far<.5) kinds[i]=CRAG; } }
  float rut=0.; if(!isBarren&&far<.5) for(int i=0;i<4;i++) if(kinds[i]==SOIL){ float ragged=traits.z+(fine-.5)*.3+(specks.w-.5)*.3; rut+=weights[i]*(smoothstep(.6,.84,ragged)-.4*smoothstep(.42,.22,ragged)); }
  if(rooted<.97&&far<.5){ int slab=-1; soil=green; for(int i=0;i<4;i++) if(kinds[i]==CRAG){ soil+=weights[i]; weights[i]=0.; slab=i; }
    if(slab>=0){ bool isLair=under>.5; Tiling slabs=spun; if(isLair) slabs=lair; float grain=readTiled(uSurfaceColor,slabs,float(isLair?CRAG:GRAVEL)).a, rim=rooted+(.5-grain)*(isLair?.55:.9)+(specks.w-.5)*(isLair?.45:.2)+(crumbs.w-.5)*(isLair?.8:.3); crust=smoothstep(0.,.12,rooted)*(isLair?smoothstep(.6,.8,rim):smoothstep(.36,1.05,rim)); green=soil*crust; weights[slab]=soil-green; dirt=weights[slab]*(isLair?smoothstep(.26,.5,rim)*smoothstep(0.,.1,rooted):smoothstep(.08,.6,rim)*smoothstep(0.,.25,rooted)); weights[slab]-=dirt; rubble=weights[slab]*smoothstep(.04,.4,rooted+(crumbs.y-.5)*.5)*.85; weights[slab]-=rubble; if(!isLair) strewn=smoothstep(.68,.8,grain+(specks.y-.5)*.3)*smoothstep(.05,.35,rooted)*smoothstep(1.,.65,rooted); } }
  /// Ґрунт лягає за згладженою нормаллю й шумом, а не за гранню трикутника: інакше схил рветься на квадрати сітки.
  float slope=isCrag?1.:clamp(abs(vWorldNormal.y)+(isBarren?.16:.24)*(specks.x-.5)+(isBarren?.14:.3)*(fine-.5),0.,1.); if(under>0.) slope=mix(slope,facing.y,under);
  float hung=isBarren||vSurface.x<=0.?0.:smoothstep(.3,.62,vSurface.x+(specks.x-.5)*.7+(fine-.5)*.4); if(hung>0.){ for(int i=0;i<4;i++) weights[i]*=1.-hung; dirt*=1.-hung; rubble*=1.-hung; crust*=1.-hung; green=mix(green,1.,hung); soil=mix(soil,1.,hung); }
  vec4 shore=readGround(home,2.); float poolLevel=(shore.r*65280.+shore.g*255.)*.01-327.68; if(shore.a>0.) poolLevel=readLevel(home,shore.a); float over=vWorld.y-poolLevel, flock=mix(findFlock(p),.5,far), damp=min(traits.x,.4), hollow=traits.z; float earthen=isCrag||under>0.?0.:step(.75,shore.a)*(1.-far)*smoothstep(EARTHEN_FLOCK,EARTHEN_FLOCK-.1,flock+(fine-.5)*.2), turfed=earthen*smoothstep(.2,.75,over+(fine-.5)*.7+(specks.x-.5)*.5); float parched=smoothstep(.44,.64,wide.z*.5+waves.z*.5)*(1.-far), bare=smoothstep(.26,.92,traits.y+(1.-flock)*.03+.34*parched+smoothstep(.86,.72,slope)*.8*(1.-turfed)+(fine-.5)*.14+(wavy-.5)*.42)*(1.-under); if(shore.a>.3) bare=max(bare,smoothstep(.12,-.12,over+(fine-.5)*.3));
  /// На межі лежать окремі камінці: без них трава кінчається рівним обрисом, як вирізаний папір.
  { float verge=4.*green*bare*(1.-bare); if(strewn<=0.&&verge>.15&&traits.y>.1) strewn=.85*smoothstep(.68,.8,readTiled(uSurfaceColor,spun,float(GRAVEL)).a+(specks.y-.5)*.3)*smoothstep(.15,.6,verge)*smoothstep(.1,.35,traits.y); }
  rubble+=strewn*(green+dirt); green*=1.-strewn; dirt*=1.-strewn; float meadow=green*(1.-bare); float scree=smoothstep(.96,.88,slope)*(1.-earthen); weights[4]=green*bare*(1.-scree)+dirt; weights[9]=green*bare*scree+rubble;
  { greens/=max(dot(greens,vec4(1.)),.01); float leaves=smoothstep(.2,.82,greens.x*.86+(wavy-.5)*.5+(fine-.5)*.4+(specks.w-.5)*.9)*smoothstep(0.,.12,greens.x); float mossy=smoothstep(.25,.8,greens.z+(wavy-.5)*.8+(fine-.5)*.3+(hollow-.5)*.5)*(1.-leaves); mossy=mix(mossy,(1.-leaves)*smoothstep(.2,.5,greens.z),under); float tall=smoothstep(.1,.9,greens.y+(flock-.5)*.7+(broad-.5)*.6+(wavy-.5)*.6)*(1.-leaves-mossy);
    weights[8]=meadow*leaves; weights[7]=meadow*mossy; float lawn=1.-leaves-mossy, high=lawn>0.?tall/lawn:0.; weights[6]=meadow*lawn*sqrt(sqrt(high)); weights[5]=meadow*lawn*sqrt(sqrt(max(1.-high,0.))); }
  for(int i=0;i<4;i++) for(int j=i+1;j<10;j++) if(kinds[i]==kinds[j]){ weights[i]+=weights[j]; weights[j]=0.; }
  float cracked=under>0.?findCracked(p):0.;
  /// Сіль лежить на голому камені латками: суцільна від стіни до стіни, вона читалася б плиткою.
  if(under>0.&&weights[8]<.02){ float worn=smoothstep(.76,.9,waves.z*.7+fine*.3)*under; weights[8]=0.; kinds[8]=CRAG; for(int i=0;i<4;i++) if(float(kinds[i])==SALT){ weights[8]+=weights[i]*worn; weights[i]*=1.-worn; } }
  Tiling laid=spun; laid.turn=laid.nextTurn=mat2(1.); float blur=1.+7.*smoothstep(.03,.14,max(length(spun.dx),length(spun.dy))); float melted=smoothstep(1.2,5.,blur), calm=smoothstep(.003,.011,max(min(length(spun.dx),length(spun.dy)),max(length(spun.dx),length(spun.dy))*.25)), aloft=smoothstep(.01,.024,max(length(spun.dx),length(spun.dy))); spun.dx*=blur; spun.dy*=blur; lair.dx*=blur; lair.dy*=blur; vec4 paint=vec4(0.), detail=vec4(0.); float total=0., grit=0., leafy=0., fringe=isBarren?0.:max(smoothstep(0.,.3,green)*smoothstep(1.,.7,green),smoothstep(0.,.5,4.*green*bare*(1.-bare))); if(uBeyond.w==SALT) for(int i=0;i<10;i++) if(IS_LOOSE) grit+=weights[i];
  float cliff=isCrag?1.-hung:smoothstep(mix(.82,.76,green),mix(.68,.58,green),slope)*(1.-turfed); bool isCovered=cliff>=1.;
  for(int i=0;i<10;i++) if(!isCovered&&weights[i]>=.06){ float layer=float(kinds[i]); Tiling plan=spun; if(kinds[i]==PAVING) plan=laid; else if(under>.5&&kinds[i]==CRAG) plan=lair; vec4 c=readTiled(uSurfaceColor,plan,layer); if(IS_GREEN) c=mix(c,textureLod(uSurfaceColor,vec3((p+bend)/GROUND_TILE*.27,layer),mix(2.,6.,melted)),calm*(kinds[i]==AUTUMN?.8:.6)); else if(kinds[i]==PAVING&&!isBarren) c.rgb*=1.1; if(kinds[i]==SOIL) c.rgb=mix(mix(c.rgb,dot(c.rgb,vec3(.3,.5,.2))*(i<4?vec3(1.1,1.,.84):vec3(1.05,1.,.78)),i<4?.4:.8)*(i<4?mix(vec3(.94,.97,.78),vec3(1.42,1.4,1.13),smoothstep(.06,.4,weights[i])*mix(.8,1.,smoothstep(.35,.85,traits.y+(fine-.5)*.16))):vec3(1.12,1.1,.9)),c.rgb*vec3(.94,.97,.78),under); if(!isBarren&&(kinds[i]==CRAG||kinds[i]==GRAVEL)) c.rgb*=STONE_TONE; if(fringe>0.&&IS_SCATTERED) c.rgb*=mix(vec3(1.),vec3(.8,.8,.7),fringe); float w=pow(weights[i]*(.2+c.a),mix(mix(4.,1.3,fringe),1.2,max(melted,calm*.7)));
    if(isBarren){ bool isLoose=IS_LOOSE; if(uBeyond.w==SALT) c.rgb=isLoose?mix(c.rgb,vec3(.8,.77,.74)*mix(1.,.78,under)*(.4+.6*c.a),.7-.25*grit):c.rgb*mix(1.,mix(.62,.85,under),smoothstep(0.,.6,grit)); c.rgb*=mix(1.,float(kinds[i])==SALT?mix(.94,findSaltDip(c.a,cracked),1.-melted):kinds[i]==CRAG?1.12:1.,under); w=exp(2.6*weights[i]+3.2*(isLoose?.44+(c.a-.5)*.3:c.a))*smoothstep(0.,.3,weights[i]); }
    if(crust>0.&&(i>3||kinds[i]==CRAG)) w=pow(soil*(.2+c.a),mix(4.,1.2,max(melted,calm*.7)))*weights[i]/soil;
    paint+=c*w; vec4 relief=readRelief(plan,layer); if(kinds[i]==GRAVEL) relief.xy=mix(vec2(.5),relief.xy,.5); if(float(kinds[i])==SALT) relief.xy=mix(vec2(.5),relief.xy,1.+.7*under); detail+=relief*w; total+=w; if(IS_GREEN) leafy+=w; }
  paint/=max(total,1e-9); if(isCovered) paint.a=.5; detail/=max(total,1e-9); leafy/=max(total,1e-9); vec2 at=p/GROUND_TILE;
  if(green>.02){ paint.rgb*=mix(vec3(1.),findRolling(p),(green-.75*weights[8])*findRollingShare(vWorld)); }
  paint.rgb=mix(paint.rgb,vec3(dot(paint.rgb,vec3(.34)))*vec3(1.04,1.,.93),green*bare*scree);
  if(!isBarren){ float stony=0.; for(int i=0;i<4;i++) if(kinds[i]==CRAG) stony+=weights[i]; if(stony>.05){ float split=smoothstep(.5,.2,textureGrad(uSurfaceColor,vec3(at*.8+.3,SALT),stepX.xz*.8/GROUND_TILE,stepY.xz*.8/GROUND_TILE).a); paint.rgb*=mix(1.,1.-.3*split,stony); } }
  paint.rgb*=1.-mix(.33,.1,aloft)*rut; detail.xy=mix(detail.xy,vec2(.5),.5*max(rut,0.));
  if(isBarren) paint.rgb*=mix(mix(vec3(.8,.76,.72),vec3(1.08,1.04,.99),smoothstep(.3,.7,wavy*.65+wide.y*.35)),findSaltTone(p),under);
  paint.rgb*=sqrt(mix(vec3(.82+broad*.36),findMeadowTone(p)*vec3(.8,.9,.68),leafy));
  paint.rgb*=mix(vec3(1.),mix(vec3(1.06,1.02,.92),vec3(.84,.9,.82),flock),leafy);
  /// Земля без біому — зелено-золота лука зі світлими сухими латками; біоми несуть власний тон.
  vec3 local=biome.rgb*255./128.; float wild=smoothstep(.12,.02,distance(local,vec3(1.)));
  paint.rgb=mix(paint.rgb,dot(paint.rgb,vec3(.3,.5,.2))*mix(mix(vec3(1.13,1.03,.86),vec3(1.,1.12,.77),wild),mix(vec3(1.22,1.05,.78),vec3(1.21,1.24,.92),wild),max(parched,smoothstep(.04,.45,traits.y)*(1.-far)))*mix(vec3(1.),vec3(.92,.99,.98),under),mix((.8+.14*wild)*leafy,.5*meadow,under));
  /// Солома в траві: світлі пасма впоперек ліктя, видні й там, де самої трави вже не малюємо.
  paint.rgb*=mix(vec3(1.),vec3(1.15,1.13,.94),wild*meadow*smoothstep(.54,.72,specks.y*.6+crumbs.z*.4+(paint.a-.5)*.25));
  paint.rgb*=mix(vec3(1.),vec3(.99,.94,.76),weights[8]*(1.-under))*(1.-.35*green*bare*(1.-bare));
  paint.rgb*=mix(vec3(1.),vec3(1.14,.93,.74),weights[7]*(.45+.55*smoothstep(.42,.62,waves.w))*(1.-under));
  /// Зелень лишається оливковою: множники тонів самі заводять її в бірюзу.
  if(!isBarren) paint.rb=mix(paint.rb,vec2(max(paint.r,paint.g*.88),min(paint.b,paint.g*.72)),leafy);
  /// Тон місцини фарбує зелень; земля й камінь беруть лише її світлість, інакше дорога лугом стає оливковою.
  paint.rgb*=isBarren?local:mix(vec3(dot(local,vec3(.3,.5,.2))),local,.25+.75*leafy*smoothstep(4.,18.,distance(vWorld,cameraPosition)));${PAINT_ACRES} float pool=smoothstep(.46,.62,biome.a+(fine-.5)*.3+(paint.a-.5)*-.25), mire=smoothstep(.02,.45,biome.a+(fine-.5)*.2); damp=max(damp,mire); paint.rgb=mix(paint.rgb*mix(1.,.72,mire),vec3(.15,.15,.1)*(.9+wavy*.2),pool*.94);
  if(crust>0.){ float sparse=crust*smoothstep(.95,.5,rooted+(fine-.5)*.4); paint.rgb=mix(paint.rgb,dot(paint.rgb,vec3(.3,.5,.2))*vec3(1.12,1.1,.72),sparse*.7)*(1.-.45*crust*(1.-crust)*4.*(1.-crust)); }
  float lush=max(meadow*(1.-cliff),far);
  /// Рівний край над стіною має її нормаль: узор, покладений збоку, розтягся б на ньому дошками.
  if(cliff>.003){ float rockLayer=earthen>.5?${findLayerIndex("earth")}.:${findLayerIndex("rock")}.; vec3 turned=pow(vec3(facing.x,plane.y,facing.z),vec3(5.)); turned=max(turned/(turned.x+turned.y+turned.z)-.06,0.); turned/=turned.x+turned.y+turned.z; vec4 rock=vec4(0.), stone=vec4(0.); vec2 side=at, across=vec2(0.), along=vec2(0.);
    for(int axis=0;axis<3;axis++){ float turn=turned[axis]; if(turn<=0.) continue; vec2 lies=(axis==0?vWorld.zy:axis==1?vWorld.xz:vWorld.xy)/ROCK_TILE; Tiling face=planTiling(lies,lies*8.); face.dx=(axis==0?stepX.zy:axis==1?stepX.xz:stepX.xy)/ROCK_TILE; face.dy=(axis==0?stepY.zy:axis==1?stepY.xz:stepY.xy)/ROCK_TILE; rock+=readTiled(uSurfaceColor,face,rockLayer)*turn; stone+=readTiled(uSurfaceDetail,face,rockLayer)*turn; if(turn>=max(turned.x,max(turned.y,turned.z))){ side=lies; across=face.dx; along=face.dy; } }
    if(earthen<.5&&!isBarren){ float rift=smoothstep(.56,.24,textureGrad(uSurfaceColor,vec3(side*.7+.3,SALT),across*.7,along*.7).a), seam=readClouds(vec2((vWorld.y+(wavy-.5)*1.2+(vWorld.x-vWorld.z)*.07)/11.,.37)).x, held=isCrag?smoothstep(.95,1.2,vSurface.y-2.+(specks.x-.5)*.7+(fine-.5)*.5):0.;
      /// Одна порода на всю стіну: пласти різняться лише світлотою, а між брилами видно ту саму породу, лише темнішу.
      rock.rgb*=STONE_TONE*biome.rgb*255./128.*mix(.9,1.09,smoothstep(.4,.6,seam))*(.78+.44*rock.a)*(1.-.35*rift)*(isCrag?1.:mix(1.,1.3,smoothstep(.72,.35,vWorldNormal.y))); stone.a*=1.-.4*rift;
      vec3 moss=textureLod(uSurfaceColor,vec3(p/1.9,MOSSY),1.).rgb*sqrt(findMeadowTone(p))*vec3(.84,.8,.68); held*=smoothstep(.4,.62,waves.y*.6+wavy*.4+(rock.a-.5)*-.2); rock.rgb=mix(rock.rgb,mix(moss,dot(moss,vec3(.3,.5,.2))*vec3(1.12,1.02,.74),.65),held*.75); }
    float take=smoothstep(.35,.65,cliff+(rock.a-.5)*.7*(1.-abs(cliff*2.-1.)));
    if(isBarren){ vec2 lying=vWorld.xz/11.; float even=(vWorld.y+(sin(lying.x*1.7+sin(lying.y*1.3)*1.1)+sin(lying.y*2.1+sin(lying.x*.9)*1.4)+sin((lying.x+lying.y)*.7))*.433)/1.15, bed=even+.36*sin(even*2.3), lain=fract(bed); float seam=max(smoothstep(.12,.02,lain),smoothstep(.9,.99,lain))*smoothstep(.25,.6,crumbs.y+(rock.a-.5)*-.6+.12);
    float laid=.88+.2*fract(sin(floor(bed)*12.9)*43.7);
    /// Шов видно лише вздовж частини брил, і до країв кожної він сходить нанівець.
    if(under>.5){ vec3 lies=readBed(findBedLevel(vWorld)); float block=findBlock(lies,facing.x>facing.z?vWorld.z:vWorld.x), worn=(crumbs.y-.5)*.1+(rock.a-.5)*.08;
      seam=2.*smoothstep(.08,0.,lies.y+worn)*step(.5,rollBed(floor(block)*1.9+lies.x))*smoothstep(0.,.3,fract(block))*smoothstep(1.,.7,fract(block)); laid=.94+.12*rollBed(lies.x*1.9+.3);
      /// Сіль шарувата: у товстому пласті видно тонкі шари по 0,2–0,45 м, і кожен відколотий на свою глибину.
      float level=findBedLevel(vWorld)/.32+(waves.y-.5)*1.1+(crumbs.y-.5)*.5, layer=floor(level), held=level-layer, near=smoothstep(.45,.12,fwidth(level))*smoothstep(.62,.38,abs(vWorldNormal.y)); float cell=(facing.x>facing.z?vWorld.z:vWorld.x)/(.35+.75*rollBed(layer+.61))+7.*rollBed(layer+.17)+(crumbs.y-.5)*.8, chip=floor(cell), split=cell-chip;
      float deep=near*smoothstep(.45,.9,rollBed(chip*1.3+layer*4.7))*smoothstep(0.,.12,split)*smoothstep(1.,.88,split); float lower=smoothstep(.22,.02,held+worn), upper=smoothstep(.76,.98,held+worn);
      stone.y+=.24*deep*(upper-lower); laid*=1.+near*.16*(rollBed(layer*2.3+.9)-.5)+.12*deep*upper-.24*deep*lower; }
    rock.rgb*=vec3(1.03,1.,.95)*laid*(1.-.14*seam); stone.a*=1.-.2*seam; }
    paint=mix(paint,rock,take); detail=mix(detail,stone,take); if(take>.5) at=side; }
  /// Під ногами фото вже розмите, тож тріщини плит рахуємо: вони різкі в кожному профілі, а далі від камери зникають у тоні.
  /// Кут клітинки крапок рахуємо від його цілого номера: з дробовою добавкою сусіди отримують різні числа, і крапки стають ромбиками. Далі 9 м землю малює кеш, а в ньому тріщин немає, тож до цієї межі вони гаснуть.
  { float grain=max(length(stepX.xz),length(stepY.xz)), split=under*(1.-cliff)*(1.-min(meadow*2.,1.))*smoothstep(.03,.012,grain)*smoothstep(9.,7.,distance(vWorld,cameraPosition)); if(isBarren&&split>.02){
    if(cracked>0.){ vec2 spot=p/1.05+(waves.xy-.5)*.6+(crumbs.yz-.5)*.12+(specks.xy-.5)*.05, tile=floor(spot), nearest=vec2(9.), next=vec2(9.); float nearId=0., nextId=0.;
      for(int i=0;i<9;i++){ vec2 beside=vec2(float(i%3)-1.,float(i/3)-1.), found=fract(sin(vec2(dot(tile+beside,vec2(12.7,31.1)),dot(tile+beside,vec2(26.9,18.3))))*4375.5), way=beside+.12+.76*found-fract(spot); float id=found.x*7.+found.y*13.; if(dot(way,way)<dot(nearest,nearest)){ next=nearest; nextId=nearId; nearest=way; nearId=id; } else if(dot(way,way)<dot(next,next)){ next=way; nextId=id; } }
      vec2 aside=normalize(next-nearest); float edge=dot(.5*(nearest+next),aside)*1.15, gaping=smoothstep(.12,.4,fract(nearId+nextId)+(waves.w-.5)*.6)*cracked, wideness=mix(.006,.022,smoothstep(.3,.7,specks.z))*gaping;
      float line=smoothstep(1.,.2,edge/max(wideness,grain))*min(1.,wideness/grain), chipped=smoothstep(.09,.0,edge)*gaping;
      paint.rgb*=mix(1.,(1.+.16*(fract(nearId*3.7)-.5)*cracked)*(1.+.12*chipped)*(1.-.28*line),split); paint.a=mix(paint.a,0.,line*split); detail.xy+=(aside*.2*chipped+(vec2(fract(nearId*5.3),fract(nearId*9.1))-.5)*.1*cracked)*split; }
    float close=split*smoothstep(.016,.006,grain); if(close>.02) for(int i=0;i<2;i++){ vec2 fleck=p*(i==0?41.:15.)+waves.xy*3., cell=floor(fleck), part=fleck-cell; part*=part*(3.-2.*part); vec4 dots=fract(sin((cell.x+vec4(0.,1.,0.,1.))*12.7+(cell.y+vec4(0.,0.,1.,1.))*31.1)*4375.5);
      float speck=mix(mix(dots.x,dots.y,part.x),mix(dots.z,dots.w,part.x),part.y); paint.rgb*=1.+close*(i==0?.34*(speck-.5):-.3*smoothstep(.66,.9,speck)); } } }
  { if(under>0.&&isBarren){ float seep=smoothstep(.76,.9,specks.w*.35+wavy*.65)*cliff;
    /// Вода стоїть лише в кількох низинах: вологий обід широкий, саме плесо вузьке, решта підлоги суха.
    float low=wide.y*.7+waves.y*.3+(specks.w-.5)*.1+(crumbs.w-.5)*.08-(paint.a-.5)*.08, basin=low*smoothstep(.955,.985,vWorldNormal.y)*(1.-cliff); damp=max(damp,under*max(seep*.85,smoothstep(.79,.95,basin)*.55*(1.-.8*meadow))); float dip=wide.y*.72+waves.y*.28+(specks.w-.5)*.05; pool=max(pool,under*smoothstep(.84,.9,dip)*smoothstep(.955,.985,vWorldNormal.y)*(1.-cliff)*.8)*(1.-.97*meadow*under); paint.rgb*=1.-.3*pool*under;
    /// Мох у печері матовий і горбкуватий: рівний, він блищав би проти вогню, як вода.
    if(meadow>.02){ vec2 tuft=p*6.6+(specks.xy-.5)*4.; float high=.5+.5*sin(tuft.x)*sin(tuft.y); detail.xy-=vec2(cos(tuft.x)*sin(tuft.y),sin(tuft.x)*cos(tuft.y))*.13*meadow*under; detail.b=mix(detail.b,1.,meadow*under); paint.rgb*=1.+(.65+.3*(high-.5))*meadow*under; } } }
  STREW_LITTER float sunk=0., film=0., soaked=0.; { if(shore.a>0.){ bool isWall=shore.a<.3; if(isWall) over+=(1.-traits.x)*3.; float rough=(wavy-.5)*.5+(fine-.5)*.35, ragged=(specks.x-.5)*.5+(paint.a-.5)*.35;
    float away=over/clamp(length(vWorldNormal.xz),.1,1.), spread=smoothstep(.34,.66,wavy*.55+fine*.45), banked=isBarren?0.:1., wide=mix(mix(mix(.2,1.15,spread),mix(.18,.8,spread),lush),mix(.2,.6,spread),banked); float edgeAway=away/wide+ragged*.6;
    float core=0., wet=mix(smoothstep(1.12,.88,edgeAway),smoothstep(mix(.95,.62,step(.75,shore.a)),mix(.3,.12,step(.75,shore.a)),over+rough),cliff); sunk=smoothstep(.02,-.06,over); if(isWall){ core=smoothstep(.4,.8,traits.x+(wavy-.5)*.5+(fine-.5)*.3); wet=max(smoothstep(1.3,-1.3,over+(wavy-.5)*2.6+rough)*smoothstep(0.,.8,traits.x),core)*cliff; soaked=wet; sunk=0.; } damp=max(damp,isWall?wet*mix(.7,1.,core):max(sunk,smoothstep(.24,.08,over+rough*.15))); vec3 mud=textureLod(uSurfaceColor,vec3(p/2.7,${findLayerIndex("mud")}.),1.5).rgb; paint.rgb=mix(paint.rgb,mud*1.05,wet*max(lush,banked*.45)*(1.-cliff)*.8); lush*=1.-wet*.8; paint.rgb*=mix(1.,mix(.62,isWall?.47:mix(.84,.42,step(.75,shore.a)),cliff),wet*(1.-sunk));
    if(isBarren&&uBeyond.w==SALT){ float crust=smoothstep(.95,1.2,edgeAway)*smoothstep(2.1,1.3,edgeAway+(crumbs.y-.5)*1.4)*mix(1.,smoothstep(.74,.88,waves.y*.6+waves.w*.4),under)*(1.-cliff)*.8; paint.rgb=mix(paint.rgb,mix(vec3(.95,.94,.92),paint.rgb*1.2+.04,under),crust); damp*=1.-crust*.8; }
    if(under>0.&&shore.a<.75){ float brink=under*smoothstep(.985,.9,facing.y)*smoothstep(.5,.05,over+rough*.5)*(1.-sunk); paint.rgb*=1.-.25*brink; damp=max(damp,brink*.8); }
    if(under>0.&&shore.a<.75&&uBeyond.w!=SALT){ float rim=under*smoothstep(.0,.05,over)*smoothstep(.34,.04,over+rough*.45+(specks.x-.5)*.14)*smoothstep(.25,.5,wavy*.6+fine*.4); paint.rgb=mix(paint.rgb,paint.rgb*1.7+vec3(.11,.115,.1),rim*.5); film=rim*smoothstep(.5,.78,specks.y*.5+crumbs.w*.5)*smoothstep(.3,.6,waves.w); }
    if(sunk>0.){ float river=step(.75,shore.a), deep=rough*.3-over, silt=sunk*mix(smoothstep(.1,.75,deep)*mix(.55,.45,river),.35+.5*smoothstep(-.05,.35,deep),banked*(1.-.15*cliff)); paint.rgb=mix(paint.rgb,mud*(.7+.35*wavy)*(1.+.7*banked),silt); paint.rgb*=mix(1.,mix(max(mix(.7,.8,river),banked*.95),mix(mix(.42,.6,under),.5,river)+.15*banked,smoothstep(0.,mix(.8,2.2,under),deep)),sunk); detail.b=mix(detail.b,1.,sunk*.7); lush*=1.-sunk; } } }`
  .replaceAll("ROCK_TILE", "2.7").replaceAll("STONE_TONE", "vec3(.98,.95,.88)").replaceAll("EARTHEN_FLOCK", EARTHEN_FLOCK.toFixed(2)).replaceAll("GROUND_STEP", "uGroundScale")
  .replaceAll("GROUND_TILE", GROUND_TILE.toFixed(1))
  .replace(/PAVED\((\d)\)/g, "kinds[$1]==PAVING").replaceAll("PAVING", String(findLayerIndex("cobble")))
  .replaceAll("IS_GREEN", isLayer("kinds[i]", GREEN_LAYERS)).replaceAll("IS_LOOSE", isLayer("kinds[i]", ["earth", "mud", "gravel", "sand"])).replaceAll("IS_SCATTERED", isLayer("kinds[i]", ["gravel", "sand"])).replace("AUTUMN_LAYER", `${findLayerIndex("autumn")}.`).replaceAll("CRAG", String(findLayerIndex("rock"))).replaceAll("GRAVEL", String(findLayerIndex("gravel"))).replaceAll("SOIL", String(findLayerIndex("earth"))).replaceAll("SALT", `${findLayerIndex("salt")}.`).replaceAll("MOSSY", `${findLayerIndex("moss")}.`).replace("EARTH,GRASS,MEADOW,MOSS,AUTUMN", (["earth", "grass", "meadow", "moss", "autumn"] as const).map(findLayerIndex).join(",")).replace("AUTUMN", String(findLayerIndex("autumn"))));

/// Ліхтарі без тіней не світять крізь стіну: частку заступленого вогню вже пораховано в обʼємі. Рядок працює лише всередині main.
export const HIDE_LAMPS = /* glsl */ `
#define getPointLightInfo(lamp,at,found) getPointLightInfo(lamp,at,found); found.color*=lamp.decay<24.?lampReach[int(lamp.decay*.125)]:1.`;

/// Вогонь, що сюди не дістає або світить у спину, не рахуємо: у кадрі таких більшість, а тінь і блиск коштують однаково.
export const SKIP_UNLIT = /* glsl */ `; found.visible=found.visible&&dot(normal,found.direction)*max(found.color.r,max(found.color.g,found.color.b))>.004
#undef RE_Direct
#define RE_Direct(light,at,facing,eye,coat,look,sum) if(light.visible) RE_Direct_Physical(light,at,facing,eye,coat,look,sum)
#define getDirectionalLightInfo(lamp,found) getDirectionalLightInfo(lamp,found); found.visible=dot(normal,found.direction)>0.`;

const PUT_SURFACE = /* glsl */ `
  vec3 lampReach=1.-walled.gba; float ambientReach=clamp(1.32-shade*1.55,.18,1.);
${HIDE_LAMPS}${SKIP_UNLIT}
  GROWTH
  vec3 tint=vTint*vTint*4.; diffuseColor.rgb*=paint.rgb*paint.rgb*tint;
  float rained=uWet*smoothstep(.62,.95,open)*(metal>.5?0.:1.); float puddle=rained*(1.-lush*.96)*smoothstep(.9,.985,vWorldNormal.y)*smoothstep(.52,.3,paint.a+(readClouds(vWorld.xz/37.).w-.5)*.9-(hollow-.5)*1.3); float rainy=puddle; puddle=max(puddle,pool); lush*=1.-pool; float wetness=max(rained,smoothstep(.35,.95,damp));
  diffuseColor.rgb*=mix(1.,mix(.56,.76,lush),wetness*.85); float surfaceRough=isLeaf?.82-.2*wetness:mix(detail.b,mix(detail.b*mix(mix(.5,.85,under),.94,lush),mix(.045,.2,under),puddle),wetness);
  float snowed=uSnow*smoothstep(.55,.85,open)*smoothstep(.35,.75,vWorldNormal.y+(paint.a-.5)*.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.94),snowed);`;

/// Мох починається у швах і западинах, а на виступах лишається тонкою плівкою; де видно небо, вирішує геометрія: світло змінюється від дверей, а стіна ні.
const GROW_MOSS = `if(vGlow<0.&&!isLeaf&&vKind.x!=${findLayerIndex("glass")}){ bool onTiles=vGlow<-.999; bool onStraw=vKind.x==${findLayerIndex("thatch")}; float held=onTiles?-1.-vGlow:-vGlow; vec2 spread=onTiles?vWorld.xz*1.2:vec2(vWorld.x+vWorld.z*.6,vWorld.y+(vWorld.x-vWorld.z)*.4); vec4 patches=mix(readClouds(spread/2.3),readClouds(spread.yx/6.7+.41),.5); float joint=smoothstep(.62,.28,paint.a);
    vec4 tufts=onTiles?readClouds((onStraw?vSurface:spread)*2.7):vec4(.5); float grown=onTiles?smoothstep(onStraw?.22:.36,onStraw?.95:.74,held*.85+(readClouds((onStraw?vSurface:spread)*.9).x-.5)*.9+(tufts.x-.5)*1.1+(patches.x-.5)*.4+joint*.14+max(0.,-vWorldNormal.z)*.12):smoothstep(.36,.86,vWorldNormal.y*.62+(patches.x-.5)*1.3+(patches.y-.5)*.6+held*.62+joint*.3-.16); grown*=smoothstep(0.,.1,held);
    if(grown>0.){ vec2 lies=spread*.7; float film=grown*(onStraw?.7:1.)*mix(onTiles?.62:.55,onTiles?.94:1.,joint); vec3 pelt=texture(uSurfaceColor,vec3(lies,${findLayerIndex("moss")}.)).rgb; if(onTiles) pelt=mix(pelt,dot(pelt,vec3(.3,.5,.2))*vec3(1.12,1.06,.66),.55)*mix(vec3(1.35,1.2,.85),onStraw?vec3(1.35,1.1,.8):vec3(.82,.9,.76),grown)*(.6+.8*tufts.y); paint.rgb=mix(paint.rgb*(onTiles?1.-.25*grown:1.),pelt,film); detail=mix(detail,texture(uSurfaceDetail,vec3(lies,${findLayerIndex("moss")}.)),film*(onTiles?1.:.6)); } }`;

/// Рослина виростає з кольору своєї землі, а вдалині зливається з ним: згори видно луку, а не окремі темні пучки. Квіти лишаються собою, лише навскіс удалині тьмяніють: інакше поле закінчується білою смугою. Відтінок виду three множить уже після нас, тож землю під темним вересом ділимо на нього наперед, а темному кущеві згори світлішає верх.
const PUT_MEADOW_TONE = ` if(vKind.x>=${findLayerIndex("cover")}&&vKind.x<=${findLayerIndex("ferns")}) diffuseColor.rgb*=findMeadowTone(vWorld.xz);
    if(isLeaf&&vSoil>=0){ vec3 soil=textureLod(uSurfaceColor,vec3(vWorld.xz/${GROUND_TILE.toFixed(1)},float(vSoil)),4.).rgb; soil=mix(soil,textureLod(uSurfaceColor,vec3(vWorld.xz/${GROUND_TILE.toFixed(1)},${findLayerIndex("grass")}.),4.).rgb,vSoil==${findLayerIndex("meadow")}?.7:vSoil==${findLayerIndex("autumn")}?.55:0.); float lawn=${isLayer("vSoil", ["grass", "meadow", "moss"])}?1.:vSoil==${findLayerIndex("autumn")}?.6:0.; soil*=soil*findMeadowTone(vWorld.xz)*vSoilTone; float risen=fract(vSurface.y*2.), leafy=smoothstep(-.03,.05,paint.g-max(paint.r,paint.b)), steep=smoothstep(.25,.7,normalize(cameraPosition-vWorld).y);
#ifdef USE_COLOR
      soil/=mix(vec3(1.),min(vColor.rgb,1.),steep);
#endif
      float far=smoothstep(7.,30.,distance(vWorld,cameraPosition))*steep;
      float across=vSurface.x*30.+risen*2., high=max(paint.r,max(paint.g,paint.b)), bloom=vKind.x==FLOWERS?max(smoothstep(.62,.8,min(paint.r,min(paint.g,paint.b))),smoothstep(.3,.5,high-min(paint.r,paint.b))*step(paint.g*1.02,max(paint.r,paint.b)))*smoothstep(.3,.5,risen):0., strand=mix(fract(sin(floor(across)*12.99)*43758.5),fract(sin(floor(across+1.)*12.99)*43758.5),smoothstep(.2,.8,fract(across)));
      diffuseColor.rgb*=mix((.7+.95*risen)*(.72+.5*strand),1.,steep*.75); float grain=mix(mix(.6,.62,steep),.85,far)+mix(mix(.95,.55,steep),.28,far)*risen+(dot(paint.rgb,vec3(.33))-.35)*mix(1.5,.45,far)+(strand-.5)*.45*steep, soilLight=dot(soil,vec3(.33)), dark=smoothstep(soilLight,soilLight*.35,dot(diffuseColor.rgb,vec3(.33)))*far*.7; vec3 petals=paint.rgb*paint.rgb*.44; diffuseColor.rgb=mix(diffuseColor.rgb,soil*grain,max(max((1.-smoothstep(.0,isFern?.2:.55,risen))*mix(.35,mix(.5,.8,far),lawn),dark),max(lawn*leafy*mix(.2,.8,far),steep*(vKind.x==${findLayerIndex("cover")}?.45+.2*lawn:vKind.x==FLOWERS?.8*lawn:0.)))); if(vKind.x==FLOWERS&&risen>.75&&fract(vSurface.x*2.)<.25) bloom=1.; diffuseColor.rgb=mix(diffuseColor.rgb,petals,bloom);
      float away=distance(vWorld,cameraPosition), gloomy=smoothstep(soilLight*1.1,soilLight*.45,dot(diffuseColor.rgb,vec3(.33))); vec3 rolled=mix(vec3(1.),findRolling(vWorld.xz),findRollingShare(vWorld)); diffuseColor.rgb=mix(diffuseColor.rgb,soil*vec3(.76,.86,.92)*rolled*rolled*(.72+.5*risen)*clamp(.45+dot(paint.rgb,vec3(.33))*1.6,.62,1.2),lawn*(1.-steep)*max(smoothstep(9.,38.,away),smoothstep(3.,9.,away)*gloomy*.9)*(vKind.x==FLOWERS?.6*(1.-bloom):.88)); diffuseColor.rgb=mix(diffuseColor.rgb,dot(diffuseColor.rgb,vec3(.3,.5,.2))*vec3(1.17,1.06,.64),.32*lawn*(1.-bloom)); }
#ifdef USE_COLOR
    if(isLeaf&&vSoil<0){ float dim=smoothstep(.4,.22,max(vColor.r,vColor.g)), above=smoothstep(.25,.7,normalize(cameraPosition-vWorld).y); diffuseColor.rgb*=mix(1.,.8+1.6*smoothstep(-.1,.9,vWorldNormal.y),above*dim); }
#endif
`.replaceAll("FLOWERS", String(findLayerIndex("flowers")));

const PUT_NORMAL = /* glsl */ `
  { vec3 bump=vec3(detail.xy*2.-1.,0.); bump.xy*=(1.-puddle*.96)*(1.-.75*under*wetness); bump.xy*=1.-snowed*.7; bump.z=sqrt(max(1.-dot(bump.xy,bump.xy),.05)); vec2 atUv=SURFACE_UV; if(!isLeaf) normal=normalize(findFrame(-vViewPosition,normal,atUv)*bump);
    float near=smoothstep(34.,12.,length(vViewPosition)); if(rainy*near>.05){ vec2 r=vWorld.xz*5.; float ring=0.; for(int i=0;i<2;i++){ vec2 cell=floor(r)+float(i)*7.; vec2 f=fract(r)-.5; float t=fract(uTime*.9+fract(sin(dot(cell,vec2(12.98,78.23)))*43758.5)); float d=length(f); ring+=sin((d-t*.6)*38.)*smoothstep(.14,.0,abs(d-t*.6))*(1.-t); r=r*1.31+3.7; } normal=normalize(normal+vec3(ring*.07*rainy*near,0.,ring*.05*rainy*near)); } }`;

/// Плесо віддзеркалює хмари: світлі плями пливуть разом із камерою, тож воду видно й згори.
const PUT_POOL_SHINE = `if(pool>.01){ vec3 way=normalize(vWorld-cameraPosition); vec2 mirrored=vWorld.xz-way.xz/min(way.y,-.12)*9.; vec2 ripple=(readClouds(vWorld.xz/1.9+uTime*.012).yz-.5)*1.6; float sky=smoothstep(.3,.75,readClouds((mirrored+ripple)/23.+uTime*.002).x); reflectedLight.indirectSpecular+=uFogNear*pool*open*(.035+.11*sky)*(1.-.6*abs(way.y)); }`;

/// Той самий розрахунок, що в ліхтаря, лише без тіні й блиску, тож підміна одного другим непомітна. Стіни знає з обʼєму, тому в сусідню кімнату не світить.
const PUT_SPARE_FLAMES = /* glsl */ `
  for(int i=0;i<${MAX_SPARE_FLAMES};i++){ if(i>=uSpareCount) break; vec4 spot=uSpareFlames[i*2], glow=uSpareFlames[i*2+1]; vec3 way=spot.xyz-vWorld; float far=length(way); if(far>spot.w) continue;
    reflectedLight.directDiffuse+=diffuseColor.rgb*RECIPROCAL_PI*glow.rgb*getDistanceAttenuation(far,spot.w,glow.w)*max(dot(normal,mat3(viewMatrix)*way)/far,0.)*lampReach[int(glow.w*.125)]; }`;

/// Око звикає до темної породи: холодне заповнення печери читається на ній так само, як на світлій солі, а сама сіль не змінюється. Куди світло ламп не доходить, там лишається темрява.
const DARK_STONE_LIFT = 3.5;

/// Печерній стіні й склепінню світло віддає освітлена підлога: інакше стіни вдалині зливаються в чорне.
/// Удень у кімнату світло заходить крізь вікна й відбивається від дощок і тиньку, тож у глибині воно вже не синє, як небо.
const PUT_LIGHT = /* glsl */ `${PUT_SPARE_FLAMES}
  float cavity=mix(1.,detail.a,.75); float skyReach=mix(uDeep,1.,open*open)*ambientReach*cavity;
  reflectedLight.indirectDiffuse*=skyReach*mix(vec3(1.),dot(irradiance,vec3(.3,.59,.11))/max(irradiance,vec3(.001))*vec3(1.02,1.,.96),uDaylight*(1.-open)); reflectedLight.indirectSpecular*=skyReach*mix(1.,.35,1.-open);
  /// Мокрий камінь темний на сонці; у тіні він віддзеркалює небо, тож глибокої чорноти там немає.
  reflectedLight.indirectDiffuse*=1.+.8*soaked*uDaylight*open;
  reflectedLight.indirectDiffuse*=mix(1.,clamp(.5/max(dot(diffuseColor.rgb,vec3(.21,.72,.07)),.001),1.,${DARK_STONE_LIFT}),under*smoothstep(0.,.01,dot(bounced.rgb,vec3(.21,.72,.07))));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*bounced.rgb*uLampBounce*ambientReach*cavity*(1.+under*mix(2.4,7.,smoothstep(.6,0.,vWorldNormal.y)));
  ${PUT_POOL_SHINE} reflectedLight.directSpecular*=(1.-sunk)*mix(vec3(1.),vec3(.5,.45,.38),under*max(pool,wetness)); reflectedLight.directSpecular/=1.+max(reflectedLight.directSpecular.r,max(reflectedLight.directSpecular.g,reflectedLight.directSpecular.b))/1.2; reflectedLight.directDiffuse*=mix(1.,cavity,.35); if(isLeaf){ float sheen=mix(.3,1.,smoothstep(.25,.7,normalize(cameraPosition-vWorld).y)); reflectedLight.directSpecular*=sheen; reflectedLight.indirectSpecular*=sheen; }`;

/// Площина зрізу — темний тон самого матеріалу з малюнком зламу, тихішим за кімнату.
/// Вивороти тіл без кришки малюють ту саму площину, ніби тіло суцільне. Світло своє, бо площина лежить усередині стіни, у її ж тіні.
const PUT_SECTION = `if(part.y<1e5&&!isLeaf&&vSway<=0.&&(!gl_FrontFacing||vSway<0.)){ vec3 way=vWorld-cameraPosition; vec3 cut=cameraPosition+way*((part.y-cameraPosition.y)/min(way.y,-.001));
    bool isRock=${CLIFF.replaceAll("kind", "vKind.x")}; vec4 stone=textureLod(uSurfaceColor,vec3(isRock?cut.xz/2.7:vec2(.5),isRock?${findLayerIndex("rock")}.:float(vKind.x)),isRock?1.:12.); vec3 tone=stone.rgb*stone.rgb; float gray=max(dot(tone,vec3(.33)),.01); tone=mix(tone,vec3(gray),.2)*(clamp(gray,.05,.16)/gray);
    if(isRock) tone=stone.rgb*stone.rgb*(.03+.36*stone.a);
    outgoingLight=tone*findBreakTone(cut.xz,vSway<0.?vSurface:cut.xz*.6,vKind.x,length(way))*(.9+.2*readClouds(cut.xz*.4).x)*(mix(uAmbient,vec3(dot(uAmbient,vec3(.33))),.75)*2.2+readLight(cut).rgb*.4+uDaylight*.35+.2); }`;

/// Шибка показує світло того, що за нею: темна кімната не світиться, а зсередини видно небо. Знадвору вночі освітлене вікно яскравіше за правду: це орієнтир. Ромби у свинці трохи різняться товщиною й нахилом.
const LOOK_THROUGH_PANE = /* glsl */ `vec2 lattice=vec2(vSurface.x/.15+vSurface.y/.2,vSurface.x/.15-vSurface.y/.2), quarrel=floor(lattice), rim=.5-abs(fract(lattice)-.5); float mood=vTint.z;
    vec2 dice=fract(sin(vec2(dot(quarrel,vec2(12.9,78.2)),dot(quarrel,vec2(39.3,11.1)))+mood*41.)*43758.5); float thin=fwidth(lattice.x)*.7, lead=mix(1.-smoothstep(.035-thin*.5,.035+thin*.5,min(rim.x,rim.y)),.14,smoothstep(.12,.4,thin));
    vec3 way=normalize(vWorld-cameraPosition); float square=min(abs(dot(way,vWorldNormal)),1.); vec3 past=way*.9/max(square,.45); vec3 bent=vec3(dice.x-.5,(dice.y-.5)*.8,dice.x-dice.y)*.7+(paint.rgb-.5)*.5;
    vec4 beyond=readLight(vWorld+past+bent), near=readLight(vWorld-past*.8);
    vec2 inset=min(vTint.xy,1.-vTint.xy); float body=mix(.45,1.,smoothstep(0.,.22,inset.x)*smoothstep(0.,.12,inset.y))*mix(1.3,.58,vTint.y)*(.62+.76*dice.y)*(.7+.6*mood);
    vec3 hue=mix(vec3(1.,.9,.66),vec3(.86,1.,.8),dice.x*.7+mood*.3);
    totalEmissiveRadiance+=((beyond.rgb*mix(PANE_LAMP,vec3(.5),min(1.,beyond.a*2.))*(1.-.6*smoothstep(.6,1.,uDaylight)+PANE_BEACON*smoothstep(.02,.15,near.a-beyond.a)*(1.-smoothstep(.1,.6,uDaylight)))+uFogNear*beyond.a*PANE_SKY)*hue*body+near.rgb*(.03+.4*pow(1.-square,5.)))*(1.-lead);
    diffuseColor.rgb=mix(vec3(.018,.024,.026),vec3(.035,.036,.04),lead); roughnessFactor=mix(.1+.12*dice.x,.6,lead);`.replace("PANE_LAMP", "vec3(16.,11.5,6.5)").replace("PANE_SKY", ".7").replace("PANE_BEACON", "3.0");

/// Місце в тіні ліхтаря рахує піксель, а не вершина: картинка та сама, а шість varying вільні.
const LAMP_SPOT = "vec4(vWorld+vWorldNormal*pointLightShadow.shadowNormalBias+pointShadowMatrix[ i ][3].xyz,1.)";
export function placeLampShadows(shader: WebGLProgramParametersWithUniforms) {
  const swap = (chunk: "shadowmap_pars_vertex" | "shadowmap_vertex" | "shadowmap_pars_fragment" | "lights_fragment_begin", what: string | RegExp, into: string) => ShaderChunk[chunk].replace(what, into);
  shader.vertexShader = shader.vertexShader
    .replace("#include <shadowmap_pars_vertex>", swap("shadowmap_pars_vertex", /varying vec4 vPointShadowCoord.*;/, ""))
    .replace("#include <shadowmap_vertex>", swap("shadowmap_vertex", /vPointShadowCoord\[ i \] = .*;/, ""));
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <shadowmap_pars_fragment>", swap("shadowmap_pars_fragment", /varying vec4 vPointShadowCoord.*;/, "uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];"))
    .replace("#include <lights_fragment_begin>", swap("lights_fragment_begin", "vPointShadowCoord[ i ]", LAMP_SPOT)
      /// Лампа, що сюди не дістає, не коштує й читання власної тіні.
      .replace(/(getPointLightInfo\(.*\);)([^]*?RE_Direct\( directLight.*\);)/, "$1 if ( directLight.visible ) {$2 }"));
}

/// "depth" лише вирізає й лишає глибину; "seen" фарбує те, що глибина вже відібрала, тож сам нічого не вирізає.
/// Скляна стіна пропускає половину зразків: цього вистачає й двом, і порядок малювання не важить. Вікно (vGlow>0) лишається глухим зі своїм свіченням.
const PANE_ALPHA = `(vKind.x==${findLayerIndex("glass")}&&vGlow<=0.?.5:1.)`;

const PASSES = {
  solid: { whole: READ_SOLID, depth: `${READ_SOLID} gl_FragColor=vec4(0.,0.,0.,${PANE_ALPHA}); return;`, seen: READ_SOLID.replaceAll("discard;", ";") },
  terrain: { whole: "", depth: "gl_FragColor=vec4(0.); return;", seen: "" },
};
export type WorldKind = keyof typeof PASSES;
export type WorldPass = keyof typeof PASSES[WorldKind];

/// Той самий матеріал для стін, ґрунту й дахів: різниться лише звідки береться малюнок поверхні.
export function createWorldMaterial(shared: SharedUniforms, kind: WorldKind, pass: WorldPass = "whole"): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ side: DoubleSide, shadowSide: DoubleSide, alphaToCoverage: kind === "solid", colorWrite: pass !== "depth", ...(pass === "seen" ? { depthFunc: EqualDepth, depthWrite: false } : {}) });
  const isTerrain = kind === "terrain";
  if (isTerrain) material.defines!.IS_BARREN = "true";
  material.customProgramCacheKey = () => `world-${kind}-${PASSES[kind][pass]}`;
  const ground = { uGround: { value: new DataTexture(new Uint8Array(4), 1, 1) as Texture }, uGroundFrame: { value: new Vector4(0, 0, 1, 1) }, uGroundScale: { value: 1 }, uBeyond: { value: new Vector4() }, uFarmed: { value: false } };
  material.userData.ground = ground;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, isTerrain ? material.userData.ground : {});
    writeVertex(shader, isTerrain);
    placeLampShadows(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${COMMON_PARS}${SURFACE_PARS}${FIELD_PARS}${isTerrain ? ROCK_BEDS + TERRAIN_PARS : SOLID_PARS + BREAK_PARS}`)
      .replace("#include <map_fragment>", `${PASSES[kind][pass]}${READ_SPACE}${isTerrain ? READ_TERRAIN.replace("STREW_LITTER ", "STREWN" in material.defines! ? STREW_LITTER : "") : ROCK_UNDER}${PUT_SURFACE.replace("GROWTH", isTerrain ? "" : GROW_MOSS)}${isTerrain ? "" : `${PUT_MEADOW_TONE} diffuseColor.a=${PANE_ALPHA};`}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(surfaceRough,.05,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal*.92;")
      .replace("#include <normal_fragment_begin>", isTerrain ? "vec3 normal=normalize(vNormal); if(cliff>.003) normal=normalize(mix(normal,normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))),cliff*(isBarren?.45:.8))); vec3 nonPerturbedNormal=normal;" : "float faceDirection=gl_FrontFacing?1.:-1.; vec3 normal=normalize(vNormal)*(isLeaf?1.:faceDirection); if(isLeaf&&vSoil>=0) normal=normalize(mix(normal,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),.85*(1.-above))); vec3 nonPerturbedNormal=normal;")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL.replace("SURFACE_UV", isTerrain ? "at" : "skin"))
      .replace("#include <emissivemap_fragment>", isTerrain ? "totalEmissiveRadiance+=vec3(.016,.066,.06)*film;" : `if(vKind.x==${findLayerIndex("glass")}&&vGlow>0.){ ${LOOK_THROUGH_PANE} } else if(vKind.x!=${findLayerIndex("thatch")}) totalEmissiveRadiance+=diffuseColor.rgb*max(vGlow,0.)*(isLeaf?(vSoil<0?1.:1./sqrt(max(dot(diffuseColor.rgb,vec3(.333)),.001))):.6+paint.a*.8)*(1.-uDaylight*.5); if(vKind.x>=${SURFACE_LAYERS.length}) totalEmissiveRadiance+=paint.rgb*uMasterGlow; else totalEmissiveRadiance+=diffuseColor.rgb*(part.w*uMasterGlow*.6/sqrt(max(dot(diffuseColor.rgb,vec3(.333)),.001)));`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${PUT_LIGHT}${PUT_FLASH}`)
      .replace("#include <opaque_fragment>", `${isTerrain ? "" : `if(isLeaf&&vKind.x<${SURFACE_LAYERS.length}){ vec3 through=diffuseColor.rgb*uFogSun*vec3(.8,1.,.55)*(pow(max(dot(normalize(vWorld-cameraPosition),uSunWay),0.),3.)*.7+max(-dot(vWorldNormal,uSunWay),0.)*.3+(vSoil<0?.2:0.))*open; if(vSoil>=0) through*=min(1.,.4*dot(outgoingLight,vec3(.33))/max(dot(through,vec3(.33)),1e-4))*smoothstep(40.,6.,distance(vWorld,cameraPosition)); outgoingLight+=through; } ` + PUT_SECTION + " outgoingLight+=vec3(1.,.66,.3)*part.z*(.05+.25*pow(max(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),0.),2.));"}\n#include <opaque_fragment>`)
      .replace("#include <fog_fragment>", `gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWorld,cameraPosition,open);${PUT_FIELD}`);
  };
  return material;
}

export function aimGround(material: Material, { texture, beyond, beyondTone, isFarmed, minX, minZ, step, columns, rows }: GroundMap) {
  const ground = material.userData.ground as { uGround: { value: Texture }; uGroundFrame: { value: Vector4 }; uGroundScale: { value: number }; uBeyond: { value: Vector4 }; uFarmed: { value: boolean } };
  ground.uGround.value = texture;
  ground.uGroundFrame.value.set(minX, minZ, columns, rows);
  ground.uGroundScale.value = 1 / step;
  ground.uBeyond.value.set(...beyondTone, beyond);
  ground.uFarmed.value = isFarmed;
  /// Гола земля й зелена рахуються різними гілками: сталою в шейдері зайва нічого не коштує.
  /// shortcut: новий ґрунт на краю карти перезбирає шейдер землі, готувати обидва наперед — якщо в редакторі це помітять.
  const isBarren = String(!GREEN_LAYERS.some((layer) => findLayerIndex(layer) === beyond));
  if (material.defines!.IS_BARREN === isBarren) return;
  material.defines!.IS_BARREN = isBarren;
  material.needsUpdate = true;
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

/// Тінь від листя має форму листя. Сховане для ока й далі заступає світло, крім речі, що зникла зовсім.
/// Крона не суцільна: сонце проходить крізь неї плямами різного розміру. Малюнок лежить у площині, перпендикулярній до променя, тож не повзе за камерою тіні.
const LEAF_GAPS = `varying vec2 vBeam;
float hashGap(vec2 at){ return fract(sin(dot(at,vec2(12.9898,78.233)))*43758.5453); }
float findGap(vec2 at){ vec2 cell=floor(at), k=smoothstep(0.,1.,fract(at)); return mix(mix(hashGap(cell),hashGap(cell+vec2(1.,0.)),k.x),mix(hashGap(cell+vec2(0.,1.)),hashGap(cell+1.),k.x),k.y); }
bool isLeafGap(){ return findGap(mat2(4.,-1.6,1.6,4.)*vBeam)*.55+findGap(vBeam*11.)*.45+hashGap(floor(vBeam*33.))*.35>.795; }`;

const READ_OWN_PART = /* glsl */ `int ownPart=int(meta.y+${PART_MIDDLE}.5);
#ifdef USE_INSTANCING
  if(sprig.w<0.) ownPart=int(sprig.x+.5);
#endif
`;

export function createShadowMaterials(shared: SharedUniforms) {
  const patch = (shader: WebGLProgramParametersWithUniforms, isSun: boolean) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime; uniform vec2 uWind; uniform highp sampler2D uParts; attribute vec4 meta; attribute vec4 sprig; flat varying int vShape; varying vec2 vSurface; varying vec2 vBeam;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvBeam=mvPosition.xy-viewMatrix[3].xy;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvShape=int(meta.x+.5); vSurface=uv;${SWAY} ${READ_OWN_PART} if(texelFetch(uParts,ivec2(ownPart%64,ownPart/64),0).x<0.||meta.z<0.||(meta.w>.9&&vShape==${findLayerIndex("wax")})) transformed=vec3(0.);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform highp sampler2DArray uSurfaceColor; flat varying int vShape; varying vec2 vSurface; ${isSun ? LEAF_GAPS : ""}`)
      .replace("#include <map_fragment>", `if(${isCard("vShape")}&&(texture(uSurfaceColor,vec3(vSurface,float(vShape))).a<.42${isSun ? `||vShape<${SURFACE_LAYERS.length}&&isLeafGap()` : ""})) discard; if(vShape==${findLayerIndex("glass")}) discard;`);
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
    ? "attribute vec4 shade;"
    : "attribute vec3 color; attribute vec4 meta; attribute vec4 sprig; flat varying ivec2 vKind; flat varying int vSoil; flat varying vec3 vSoilTone; varying float vGlow; varying float vSway; uniform highp sampler2D uParts; uniform float uMasterGlow;\n" + `const vec3 TONES[${TONES_IN_ORDER.length}]=vec3[](${TONES_IN_ORDER.map((tone) => `vec3(${tone.map((value) => value.toFixed(3)).join(",")})`).join(",")});`;
  const write = isTerrain ? "vTint=vec3(.5*sqrt(max(1.+shade.x,.2))); vSurface=vec2(shade.y,shade.z+2.*(1.-shade.w));" : `vTint=color; vSurface=uv; vKind=ivec2(meta.x+.5,meta.y+${PART_MIDDLE}.5); vSoil=-1; vSoilTone=vec3(1.); vGlow=meta.w; vSway=meta.z;\n if(meta.z<0.){ float cut=texelFetch(uParts,ivec2(vKind.y%64,vKind.y/64),0).y-modelMatrix[3].y; ${PLACE_CAP}cut<position.y-meta.z?vec3(position.x,cut-.024+.04*min(meta.w,.5)+.0002*float(vKind.y%5),position.z):vec3(0.); }\n#ifdef USE_INSTANCING\n if(sprig.w<0.){ vKind.y=int(sprig.x+.5); int side=int(fract(meta.x)*10.+.5); if(side>0){ vec3 wide=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vSurface=side==1?uv.yx*wide.zy:side==2?uv*wide.xz:uv*wide.xy; } if(meta.y>.5) vTint*=mod(floor(sprig.y/vec3(65536.,256.,1.)),256.)/64.; if(sprig.z<0.){ vec3 spot=instanceMatrix[3].xyz; vSurface+=fract(vec2(spot.x*.37+spot.z*.53,spot.y*.71+spot.x*.19)); if(vGlow==0.) vGlow=sprig.z*(sprig.w==-2.?1.:1.-max(0.,normal.z*(sprig.w+2.))); } }\n else if(sprig.w>0.){ int look=int(sprig.x+.5); vKind.x=look/64%64; vSoil=look%64-1; vSoilTone=TONES[look/4096]; vSurface+=sprig.yz; if(sprig.y>=1.) vGlow=uMasterGlow; transformed*=1.-smoothstep(sprig.w*.75,sprig.w,distance(cameraPosition,instanceMatrix[3].xyz)); if(${isTuft}) transformed.y*=mix(.3,1.,smoothstep(1.8,3.2,distance(cameraPosition,instanceMatrix[3].xyz))); }\n#endif\n`;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\ninvariant gl_Position; uniform float uTime; uniform vec2 uWind; varying vec3 vWorld; varying vec3 vWorldNormal; varying vec2 vSurface; centroid varying vec3 vTint;\n${pars}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${write}${isTerrain ? "" : SWAY}`)
    .replace("#include <project_vertex>", `#include <project_vertex>\n${PUT_WORLD}`);
}
