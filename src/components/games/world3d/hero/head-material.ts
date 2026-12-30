import { Color, DataTexture, FloatType, LinearFilter, MeshPhysicalMaterial, RGBAFormat, type DataArrayTexture, type IUniform, type Matrix3, type Texture, type Vector2, type Vector4 } from "three";
import type { HeroMarks } from "@/rules/world3d/appearance";
import type { SpeciesFlesh } from "@/rules/world3d/heroes/species";
import type { SharedUniforms } from "../world-material";
import { CORNEA_GLSL, LID_EDGES_GLSL } from "./eyes";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";
import { type HeroMetal, listMetalUniforms, METAL_GLSL } from "./metal";
import { type HeroSlime, listSlimeUniforms, SLIME_GLSL } from "./slime";
import { ROT_GLSL } from "./rot";
import { FUR_GLSL, type HeroFur, type HeroPelt, listFurUniforms, listPeltUniforms, PELT_GLSL, PELT_PUT_MATT, PELT_PUT_REST, PELT_VERTEX } from "./pelt";
import { buildMarkUniforms, MARKS_PARS, PUT_MARK_GLOSS, PUT_MARK_SLOPE, PUT_PAINT, PUT_SCARS_AND_TATTOO, READ_SCARS } from "./skin-marks";

/// shape — своє в кожної голови: нахил і заглибини; затінення/кривина/просвічування. tone — спільне: розмальовані зони відносно тону шкіри; шорсткість/губи/щетина; нахил і глибина зморшок; зерно.
export type HeadTextures = { shape: IUniform<DataArrayTexture>; tone: IUniform<DataArrayTexture> };
export type HeadColors = SpeciesFlesh & { isRotten?: boolean; skin: string; hair: string; cover: number; beard: string; beardCover: readonly [cheeks: number, chin: number, lip: number]; brow: string; browCover: readonly [bold: number, fine: number]; gloss: number; old: number; folds?: number; fair: number; relief: number; rested: number; feminine: number; marks?: HeroMarks; pelt?: HeroPelt; fur?: HeroFur; metal?: HeroMetal; slime?: HeroSlime };

/// Наскільки далеко світло кожного кольору розходиться під шкірою (міліметри² і вага), за d'Eon та Luebke.
const SPREAD: readonly [number, number, number, number][] = [
  [0.0064, 0.233, 0.455, 0.649], [0.0484, 0.1, 0.336, 0.344], [0.187, 0.118, 0.198, 0], [0.567, 0.113, 0.007, 0.007], [1.99, 0.358, 0.004, 0], [7.41, 0.078, 0, 0],
];

/// Рядок — кривина, стовпець — кут до світла: скільки світла лишається після розсіювання.
export function paintSkinSpread(width = 128, height = 32): DataTexture {
  const values = new Float32Array(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const radius = 1 / Math.max(((row + 0.5) / height) * 0.3, 0.004);
    const steps = 90;
    const reach = Math.min(Math.PI, 11 / radius);
    const shares = Array.from({ length: steps * 2 + 1 }, (_, at) => {
      const turn = ((at - steps) / steps) * reach;
      const far = 2 * radius * Math.sin(Math.abs(turn) / 2);
      return { turn, share: [1, 2, 3].map((color) => SPREAD.reduce((sum, layer) => sum + (layer[color] * Math.exp((-far * far) / (2 * layer[0]))) / (2 * Math.PI * layer[0]), 0)) };
    });
    const totals = [0, 1, 2].map((color) => shares.reduce((sum, { share }) => sum + share[color], 0));
    for (let column = 0; column < width; column += 1) {
      const angle = Math.acos(((column + 0.5) / width) * 2 - 1);
      for (let color = 0; color < 3; color += 1) values[(row * width + column) * 4 + color] = shares.reduce((sum, { turn, share }) => sum + Math.max(0, Math.cos(angle + turn)) * share[color], 0) / totals[color];
      values[(row * width + column) * 4 + 3] = 1;
    }
  }
  const texture = new DataTexture(values, width, height, RGBAFormat, FloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} ${PELT_VERTEX} varying vec2 vSkin; attribute float scalp; varying float vScalp,vMouth,vSocket; varying vec4 vLid; uniform mat3 uGaze[2]; uniform vec4 uEyeballs[2]; uniform float uBlink; ${CORNEA_GLSL}`;
/// Форма веде повіку по прямій, а око кругле ще й з опуклою рогівкою: шкіра не підходить до нього ближче, ніж у спокої. Під зімкненою повікою рогівка сідає, і та лягає рівно по кулі — з нормаллю трохи пласкішою за кулю, бо на рідких сітках рухомих нормалей нема.
const CLEAR_EYES = /* glsl */ `#include <morphtarget_vertex>
#ifdef USE_MORPHTARGETS
  float shut=smoothstep(.2,.7,uBlink);
  for(int eye=0;eye<2;eye++){ vec3 middle=uEyeballs[eye].xyz, way=transformed-middle; float radius=uEyeballs[eye].w, rest=distance(position,middle), far=length(way);
    if(rest<radius*1.5&&way.z>0.){ float need=min(rest,radius+.0009-.00045*shut)+radius*findCornea((way/far)*uGaze[eye])*(1.-shut); float moved=distance(transformed,position)/radius; transformed+=way*(max(need,far)/far-1.);
      objectNormal=mix(normalize(objectNormal),normalize(way*vec3(.72,.72,1.)),smoothstep(.06-.04*shut,.3-.2*shut,moved)*smoothstep(1.4,1.2,far/radius)); } }
#endif`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
varying vec2 vSkin; varying float vScalp,vMouth,vSocket; varying vec4 vLid; uniform float uWet; uniform vec3 uBeard,uBrow; uniform vec3 uBeardCover; uniform vec2 uBrowCover;
uniform highp sampler2DArray uShape,uTone; uniform sampler2D uSpread; uniform vec3 uSkin,uLips,uHair,uLids; uniform vec3 uBlood; uniform float uCover,uLipShare,uStubble,uGloss,uDepth,uOld,uFolds,uFair,uRelief,uRested,uFeminine,uRot;
${ROT_GLSL}
${LID_EDGES_GLSL}
/// Веснянки на світлій шкірі: нерівні цятки, що зникають, щойно стають дрібнішими за піксель.
float findFreckles(vec2 at,float share){ at=mat2(.8,.6,-.6,.8)*at; vec2 cell=floor(at); vec3 dice=fract(sin(vec3(dot(cell,vec2(127.1,311.7)),dot(cell,vec2(269.5,183.3)),dot(cell,vec2(419.2,371.9))))*43758.5453); float size=.12+.2*dice.z*dice.z; return smoothstep(size,size*.35,distance(fract(at),.3+.4*dice.xy))*step(1.-share,fract(dice.z*7.3))*(.4+.6*dice.x)*smoothstep(.7,.25,fwidth(at.x)+fwidth(at.y)); }
${PELT_GLSL} ${FUR_GLSL} ${METAL_GLSL} ${SLIME_GLSL}
/// Точка людської голови, хоч би яку велику голову має раса: міра — відстань між очима.
uniform vec4 uEyeballs[2]; vec3 findOwnHead(){ vec3 from=vRest-vec3(0.,uEyeballs[0].yz); return from*.064/abs(uEyeballs[0].x-uEyeballs[1].x)+vec3(0.,.765,.072); }
vec3 smoothNormal, halfNormal; float thinness, bend, dark, pitted, underBrow, strands, fur, metal, seam, gelEdge;${MARKS_PARS}`;

const SKIN_LIGHT = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Head
void RE_Direct_Head(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  /// Червоне теж трохи йде за рельєфом: інакше на сонці кожна пора світиться помаранчевою цяткою.
  vec3 facing=vec3(dot(mix(smoothNormal,halfNormal,.6),light.direction),dot(halfNormal,light.direction),dot(mix(halfNormal,n,.2),light.direction))*.5+.5;
  facing=mix(facing,facing*.8+.2,max(vSocket,underBrow));
  vec3 lit=vec3(texture2D(uSpread,vec2(facing.r,bend)).r,texture2D(uSpread,vec2(facing.g,bend)).g,texture2D(uSpread,vec2(facing.b,bend)).b); lit=mix(lit,vec3(dot(lit,vec3(.3,.5,.2))),dark*.75);
  vec3 lamp=mix(vec3(dot(light.color,vec3(.2126,.7152,.0722))),light.color,.6);
  reflectedLight.directDiffuse+=lamp*lit*BRDF_Lambert(material.diffuseContribution);
  float through=pow(clamp(dot(v,-normalize(light.direction+n*.3)),0.,1.),2.)+.25*clamp(-dot(smoothNormal,light.direction),0.,1.); reflectedLight.directDiffuse+=lamp*mix(vec3(1.45,.83,.71),vec3(1.),dark*.7)*uSkin*through*thinness*.3;
  /// Рельєф може додати до блиску гладкої шкіри щонайбільше третину: інакше складка чи пора, розвернута до бокового світла, спалахує мокрою смугою.
  float bumped=clamp(min(dot(halfNormal,light.direction),dot(smoothNormal,light.direction)*1.33),0.,1.); PhysicalMaterial oily=material; oily.roughness=max(material.roughness*.66,.28);
  reflectedLight.directSpecular+=bumped*lamp*mix(BRDF_GGX(light.direction,v,halfNormal,material),BRDF_GGX(light.direction,v,halfNormal,oily),.22);
}`;

const READ_HEAD = /* glsl */ `${HERO_READ_LIGHT}
  /// Розгортка на щоках і вухах удвічі ширша, ніж посередині: без поправки зерно там лягає смугами.
  float across=vSkin.x-.335;
  vec3 tint=texture(uTone,vec3(vSkin,0.)).rgb*2., finish=texture(uTone,vec3(vSkin,1.)).rbg, bump=texture(uShape,vec3(vSkin,0.)).rgb, form=texture(uShape,vec3(vSkin,1.)).rgb, grain=texture(uTone,vec3(vec2(across*(.85+2.5*abs(across))*15.,vSkin.y*11.),3.)).rgb, aged=texture(uTone,vec3(vSkin,2.)).rgb, coarse=texture(uTone,vec3(vec2(across*(.85+2.5*abs(across))*6.6,vSkin.y*4.1)+.37,3.)).rgb;
  /// Над оком ті самі канали тримають не губи й бороду, а дві форми брів.
  float overEye=step(.45,vLid.y)*step(length(vLid.xyz),4.6), browed=min(.95,dot(finish.bg,uBrowCover)*overEye); finish.g=mix(finish.g,textureLod(uTone,vec3(vSkin,1.),3.5).b,.75); finish.g=mix(smoothstep(.01,.38,finish.g),finish.g,uFeminine); finish.gb*=1.-overEye;
  /// Межа бороди в карті ламана: уздовж губ її веде розмита карта, інакше вона обрізає губу ребром.
  float lipSide=smoothstep(.01,.08,textureLod(uTone,vec3(vSkin,1.),4.).b)*(1.-overEye)*(1.-uFeminine); finish.b=mix(finish.b,smoothstep(.03,.5,textureLod(uTone,vec3(vSkin,1.),3.2).g+(grain.b-.5)*.35)*.85,lipSide);${READ_SCARS}
  /// У темній шкірі меланін гасить розсіяне червоне світло: без цього тіні на ній ідуть у червону пляму.
  dark=1.-smoothstep(.03,.24,dot(uSkin,vec3(.2126,.7152,.0722)));
  /// Під зеленою й сірою шкірою кров інша: зони лишаються, а відтінок румʼянцю беремо з кольору крові виду.
  float cold=1.-smoothstep(.95,1.5,uSkin.r/max(uSkin.g,.001)); dark=max(dark,cold);
  /// На темній шкірі кровʼю налиті місця не червоніші, а темніші.
  float warm=clamp((tint.r-tint.g)*4.,0.,1.)*(1.-cold*.7), frown=smoothstep(.06,.04,abs(across))*smoothstep(.06,.035,abs(vSkin.y-.165)), smileLine=smoothstep(.045,.02,abs(abs(across)-.075))*smoothstep(.08,.04,abs(vSkin.y-.45)), calm=1.-min(uFolds,1.)*max(frown*.75,smileLine*.45), folds=smoothstep(.06,.32,1.-aged.b)*uFolds*3.4*calm, lined=min((1.-aged.b)*(uOld+folds*.45),2.)*calm; tint=pow(tint,vec3(uDepth)); float rested=uRested*smoothstep(3.1,1.9,length(vLid.xyz))*smoothstep(-.3,-.6,vLid.y); tint=mix(tint,vec3(1.),rested); float flush=log2(max(tint.r,.02)/max(tint.g,.02))*.63, light=dot(tint,vec3(.3,.5,.2)); tint=mix(tint,light*pow(uBlood/dot(uBlood,vec3(.3,.5,.2)),vec3(flush)),cold); float deepSkin=dark*(1.-cold); tint=mix(tint,vec3(light),deepSkin*.25)*pow(max(tint.g,.02)/max(tint.r,.02)*pow(max(light,.02),.3),deepSkin*.8); pitted=uRelief*.62*(1.-finish.g)*(1.-form.b)*(1.-min(vSocket,1.)*.7)*(1.-cold*.5); tint*=1.-(coarse.b*.11+grain.b*.12)*pitted; 
  /// Під щелепою й під краєм волосся небо закрите: карта заглибин про це не знає.
  float cavity=pow(form.r,1.8-.6*min(vSocket,1.))*mix(.75,1.,bump.b)*(1.-lined*.38)*(1.-.45*smoothstep(.35,-.75,normalize(vWorldNormal).y))*(1.-.4*step(.9,uCover)*smoothstep(.02,.45,vScalp)); bend=clamp(form.g,.02,.98); thinness=form.b; cavity=mix(cavity,1.,rested*.7);
  /// Западина під зовнішнім кінцем брови: затінення складалися там у чорний клин. Складку повіки й жіночі очі не чіпаємо.
  underBrow=smoothstep(-.05,.3,vLid.y+.4*vLid.x-.55)*smoothstep(-1.2,0.,vLid.x)*smoothstep(3.4,2.2,length(vLid.xyz))*max(0.,1.-1.5*uRested); cavity=mix(cavity,sqrt(cavity),underBrow);
  /// Ніздря зсередини темна: сонце крізь стінку носа засвічувало її червоним.
  float hollow=smoothstep(.36,.16,form.r)*smoothstep(.05,.03,abs(abs(across)-.03))*smoothstep(.035,.02,abs(vSkin.y-.415)); thinness*=1.-hollow; tint=mix(tint,vec3(dot(tint,vec3(.3,.5,.2))*.7),hollow*.8);
  /// Ямка під нижньою губою в чоловіка без цього зливається в чорну щілину.
  float underLip=exp(-pow((vSkin.y-.61)/.013,2.))*smoothstep(.085,.05,abs(across))*min(1.,uStubble*4.); cavity=mix(cavity,1.,underLip*.6);
  /// Світла шкіра жива плямами крові, а не темними плямами: щоки, ніс, підборіддя рожевіші, під очима холодніше.
  if(uFair>0.){ vec2 cheek=(vec2(abs(across),vSkin.y)-vec2(.125,.385))/vec2(.075,.075), nose=vec2(across,vSkin.y-.375)/vec2(.04,.045), chin=vec2(across,vSkin.y-.67)/vec2(.08,.04), sunspot=(vSkin-vec2(.156,.392))/vec2(.032,.042);
    tint=mix(tint,vec3(.94),uFair*.8*exp(-dot(sunspot,sunspot))); vec2 flushed=cheek+.25*sin(cheek.yx*vec2(2.1,2.5)+vSkin.x*vec2(8.,11.)); float onCheek=exp(-dot(cheek,cheek)), onNose=exp(-dot(nose,nose));
    tint*=mix(vec3(1.),vec3(1.,.94,1.),uFair)*mix(vec3(1.),vec3(.94,.56,.60),min(1.,uFair*.69*max(max(exp(-dot(flushed,flushed)),onNose),exp(-dot(chin,chin))*.7)));
    tint*=mix(vec3(1.),vec3(.88,.92,1.),uFair*smoothstep(3.1,1.9,length(vLid.xyz))*smoothstep(-.3,-.6,vLid.y));
    tint*=mix(vec3(1.),vec3(.74,.54,.43),min(1.,uFair*1.7)*findFreckles(vec2(across*(.85+2.5*abs(across))*105.,vSkin.y*68.),.5*clamp(onCheek+onNose,0.,1.))); }
  /// Самі лінії зникають за крок від обличчя: здалеку вік видно мішками під очима, запалими щоками й скронями та плямистою шкірою.
  if(uFolds>0.){ float gap=length(vLid.xyz), side=abs(across), bag=exp(-pow((gap-1.95)/.26,2.))*smoothstep(-.45,-1.,vLid.y), lidded=smoothstep(1.9,1.3,gap)*smoothstep(-.3,-.8,vLid.y);
    vec2 cheek=(vec2(side,vSkin.y)-vec2(.155,.47))/vec2(.035,.075), temple=(vec2(side,vSkin.y)-vec2(.2,.17))/vec2(.03,.05); float broad=smoothstep(.04,.3,1.-textureLod(uTone,vec3(vSkin,2.),3.5).b);
    float sunken=clamp(max(max(bag*.9,broad*.6),max(exp(-dot(cheek,cheek))*.6,exp(-dot(temple,temple))*.5)),0.,1.); tint*=mix(vec3(1.),vec3(.66,.56,.53),sunken*uFolds)*mix(vec3(1.),vec3(.94,.82,.84),lidded*uFolds);
    vec2 ruddy=vec2(side,vSkin.y-.385)/vec2(.13,.05); tint*=mix(vec3(1.),vec3(1.02,.86,.84),exp(-dot(ruddy,ruddy))*uFolds*(1.-cold));
    float blotch=smoothstep(.55,.72,texture(uTone,vec3(vSkin*vec2(2.6,2.)+.13,3.)).b)*(1.-finish.g); tint*=mix(vec3(1.),vec3(.80,.70,.62),blotch*uFolds*uFolds*.6); }
  vec3 albedo=uSkin*tint*mix(vec3(1.),uLids,warm)*mix(vec3(1.),vec3(.94,.87,.84),lined);
  /// На темній шкірі губи коричнево-сливові й темніші згори: яскраві виглядають маскою.
  vec3 lipTone=uLips*mix(vec3(1.),tint,.55-.25*deepSkin); lipTone=mix(lipTone,mix(vec3(dot(lipTone,vec3(.3,.5,.2))),lipTone,.68)*vec3(1.03,.94,1.)*mix(.86,1.08,smoothstep(.529,.539,vSkin.y)),deepSkin)*mix(1.,mix(.84,1.,smoothstep(.529,.539,vSkin.y)),(1.-uFeminine)*(1.-deepSkin)); albedo=mix(albedo,lipTone,finish.g*uLipShare); vec2 lipEnd=(vec2(abs(vSkin.x-.335),vSkin.y)-vec2(.084,.526))/vec2(.016,.01); albedo*=1.-.45*exp(-dot(lipEnd,lipEnd))*(1.-overEye)*(1.-uFeminine);
  /// Найтемніша жива шкіра відбиває близько 4 % світла: нижче тон іде в чорну діру.
  float melanin=1.-smoothstep(.03,.24,dot(uSkin,vec3(.2126,.7152,.0722))), deep=max(dot(albedo,vec3(.2126,.7152,.0722)),.004); albedo*=mix(1.,sqrt(1.+.0012/(deep*deep)),melanin);${PUT_SCARS_AND_TATTOO}
  /// Повна борода — це щетина на краю й густа фарба всередині: щетина та сама, що й без бороди.
  float beardCover=mix(uBeardCover.x,mix(uBeardCover.z,uBeardCover.y,smoothstep(.54,.57,vSkin.y)),vMouth), hairs=clamp(finish.b*1.15*max(uStubble,min(beardCover,1.)*1.3),0.,1.); albedo=mix(albedo,mix(albedo*vec3(.50,.53,.58),uHair,.38),clamp(hairs*(.55+grain.b*.95),0.,.92)*(1.-.5*underLip));
  /// Під густою бородою шкіра темна: інакше вона світить між волосинами й розсипає бороду на цятки.
  float fibre=texture(uTone,vec3(across*(.85+2.5*abs(across))*9.,vSkin.y*1.3,3.)).b, seated=min(finish.b/.72,1.), rooted=smoothstep(.10,1.,seated+(grain.b-.5)*.5*seated*(1.-seated)), bearded=min(.96,rooted*beardCover*.84*mix(.72+.3*fibre+.26*grain.b,1.,rooted)), streak=smoothstep(.72,1.,finish.b); albedo=mix(albedo,uBrow*(.5+grain.b*.7),browed);
  /// Паралельні волоски між широкими штрихами карти: те саме зерно, розтягнуте вниз.
  /// Темні проміжки між штрихами — лише в глибині: на межі вони злились би в темний обідок. Під світлим волоссям і проміжки світлі.
  float inside=smoothstep(.70,.82,textureLod(uTone,vec3(vSkin,1.),3.).g), paleBeard=smoothstep(.10,.40,dot(uBeard,vec3(.2126,.7152,.0722)));
  albedo*=mix(vec3(1.),mix(vec3(.60,.62,.68),vec3(1.),paleBeard),rooted*rooted*min(beardCover,1.)*(.3+.6*grain.b)); albedo=mix(albedo,uBeard*mix(.55,mix(mix(.2,.6,paleBeard),.95,streak*streak)+.3*fibre*streak,inside),bearded*(1.-.5*underLip));${PUT_PAINT}
  /// Голена голова: лише легкий відтінок коренів із рваним краєм, без шапочки.
  float capped=uCover<1.?uCover*vScalp*(.4+1.2*grain.b):uCover>1.?smoothstep(.78,1.,vScalp):smoothstep(.45,.95,vScalp-grain.b*.3*(1.-vScalp)); capped=mix(capped,smoothstep(.04,.5,vScalp)*(.35+.45*grain.b),smoothstep(4.6,3.4,length(vLid.xyz))); albedo=mix(albedo,uHair*(.7+grain.b*.5),capped);
  /// Край повіки: тонка волога смужка без пігменту, рожева лише у слізному куточку; уздовж верхнього краю — тінь від коренів вій, найгустіша до скроні.
  vec3 lids=findLidEdges(vLid.xy,vLid.w); float hug=smoothstep(1.3,1.2,length(vLid.xyz))*step(.2,vLid.z), outer=smoothstep(-.7,.5,vLid.x), soft=max(.026,fwidth(lids.x)), brim=.034*(1.+uFeminine*(.4+2.3*smoothstep(-.1,.6,vLid.x))*(.6+.8*grain.b));
  float corner=hug*smoothstep(-.5,-.72,vLid.x)*smoothstep(1.2,1.08,length(vLid.xyz))*smoothstep(.16,.04,max(lids.x,lids.y)), rim=max(corner,hug*lids.z*smoothstep(.052,.02,abs(lids.y))*.55); albedo=mix(albedo,mix(uSkin,uSkin*uLids,.6)*mix(vec3(1.02,.85,.81),vec3(1.02,.72,.66),corner),rim*.6);
  float tail=uFeminine*smoothstep(.2,.55,vLid.x)*smoothstep(1.04,.86,vLid.x), lash=max(hug*lids.z,smoothstep(1.5,1.36,length(vLid.xyz))*step(.2,vLid.z)*tail)*max(max(smoothstep(brim+soft*(1.+uFeminine),brim-soft,abs(lids.x))*mix(.65,.95,outer),smoothstep(.045,.01,abs(lids.y))*mix(.25*outer,.6,tail)),smoothstep(.3,.02,abs(lids.x))*.4*tail); albedo=mix(albedo,min(uHair*.28,vec3(.03,.018,.011))+.002,lash); if(uPelt.x>0.){ strands=findStrands(); albedo=dyePelt(uSkin,findCoat(strands))*(1.+strands*.75); finish.r=.95; dark=1.; bend=.02; thinness=0.; }
  fur=0.; if(uFur.a>1.5){ strands=findStrands(); fur=findFaceFur(); albedo=mix(albedo,uFur.rgb*(1.+strands*1.4),fur); finish.r=mix(finish.r,.95,fur); thinness*=1.-fur; }
  /// Повіки, брови й губи лишаються темнішими за метал настільки ж, наскільки були темніші за шкіру.
  metal=0.; seam=0.; if(uMetal.a>0.){ vec3 at=findOwnHead(); float neck=findMetalNeck(at), inked=clamp(dot(albedo,vec3(.33))/max(dot(uSkin,vec3(.33)),.01),.12,1.); metal=1.-capped; seam=max(findNeckSeams(at)*neck,findFaceSeams(at)*(1.-neck)*metal); albedo=mix(albedo,uMetal.rgb*mix(.55,1.05,cavity)*mix(inked,1.,neck)*(1.-.88*seam),metal); finish.r=mix(finish.r,mix(.38,.8,seam),metal); bend=mix(bend,.02,metal); thinness*=1.-metal; }
  if(uSlime.x>0.){ vec3 view=normalize(vViewPosition); gelEdge=clamp(dot(normalize(vNormal),view),0.,1.); albedo=dyeSlime(uSkin,gelEdge,view); finish.rg=vec2(.12,0.); cold=0.; bend=.4; dark=1.; thinness=0.; }
  diffuseColor.rgb=uRot>0.?rotSkin(albedo,vSkin):albedo; float wetness=max(uWet*smoothstep(.62,.95,open),rim);`;

const PUT_NORMAL = /* glsl */ ` smoothNormal=normal;
  { vec3 slope=vec3((bump.rg*2.-1.)*1.7*uRelief+(grain.rg*2.-1.)*mix(.8,.3,cold)*(1.-finish.g)+(coarse.rg*2.-1.)*.32*pitted+(aged.rg*2.-1.)*(uOld*calm+folds),1.);${PUT_MARK_SLOPE} mat3 turn=findFrame(-vViewPosition,normal,vSkin); normal=normalize(turn*normalize(slope)); if(uPelt.x>0.) normal=combNormal(-vViewPosition,smoothNormal,strands*.0011); if(fur>0.) normal=normalize(mix(normal,combNormal(-vViewPosition,smoothNormal,strands*.0014),fur)); if(uSlime.x>0.) normal=smoothNormal; if(metal>0.) normal=normalize(mix(normal,combNormal(-vViewPosition,smoothNormal,-seam*.0016),metal)); halfNormal=normalize(mix(smoothNormal,normal,.45)); }`;

export function createHeadMaterial(shared: SharedUniforms, textures: HeadTextures, spread: Texture, colors: HeadColors, { gazes, blink, openings, eyeballs }: { gazes: readonly Matrix3[]; blink: IUniform<number>; openings: readonly Vector2[]; eyeballs: readonly Vector4[] }) {
  const linear = (hex: string) => ({ value: new Color(hex) });
  const uniforms = {
    ...listPeltUniforms(colors.pelt), ...listFurUniforms(colors.fur), ...listMetalUniforms(colors.metal), ...listSlimeUniforms(colors.slime), uShape: textures.shape, uTone: textures.tone, uSpread: { value: spread },
    uSkin: linear(colors.skin), uLips: linear(colors.lips), uHair: linear(colors.hair), uCover: { value: colors.cover }, uLipShare: { value: colors.lipShare }, uStubble: { value: colors.stubble }, uBeard: linear(colors.beard), uBeardCover: { value: colors.beardCover }, uBrow: linear(colors.brow), uBrowCover: { value: colors.browCover }, uGloss: { value: colors.gloss },
    uRot: { value: colors.isRotten ? 1 : 0 }, uLids: linear(colors.lids), uBlood: linear(colors.blood), uDepth: { value: colors.depth }, uOld: { value: colors.old }, uFolds: { value: colors.folds ?? 0 }, uFair: { value: colors.fair }, uRelief: { value: colors.relief }, uFeminine: { value: colors.feminine }, uRested: { value: colors.rested }, uGaze: { value: gazes }, uBlink: blink, uOpenings: { value: openings }, uEyeballs: { value: eyeballs }, ...buildMarkUniforms(colors.marks, textures.tone),
  };
  return patchHeroMaterial(new MeshPhysicalMaterial({ sheen: 0.12, sheenRoughness: 0.5, sheenColor: "#ffe9dc" }), "head", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", "").replace("#include <morphtarget_vertex>", "")
      .replace("#include <morphnormal_vertex>", `#include <morphnormal_vertex>\n#include <begin_vertex>\n${PELT_PUT_REST} vSkin=vec2(uv.x,1.-uv.y); vScalp=scalp; vMouth=smoothstep(.043,.031,abs(position.x)); vSocket=0.; { int side=position.x*uEyeballs[0].x>0.?0:1; vLid=vec4((position-uEyeballs[side].xyz)/uEyeballs[side].w,float(side)); vLid.x*=sign(uEyeballs[side].x); } for(int eye=0;eye<2;eye++){ vec3 way=(position-uEyeballs[eye].xyz)/uEyeballs[eye].w; way.x*=sign(uEyeballs[eye].x); vec2 off=vec2((way.x+.25)/1.05,(way.y-.85)/.42); vSocket+=exp(-dot(off,off))*step(0.,way.z); }\n${CLEAR_EYES}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${SKIN_LIGHT}`)
      .replace("#include <map_fragment>", READ_HEAD)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor=mix(clamp((finish.r+(.13+cold*.1)*finish.g)*uGloss*mix(1.,.62,wetness),.16,1.),1.,max(capped,bearded));${PUT_MARK_GLOSS}`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal*.92;")
      .replace("#include <normal_fragment_maps>", PUT_NORMAL)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>\nfloat clear=max(metal,uSlime.x); material.specularColor=mix(vec3(.028),material.specularColor,clear);material.specularColorBlended=mix(vec3(.028),material.specularColorBlended,clear);material.specularF90=mix(.15,1.,clear); ${PELT_PUT_MATT} if(uPelt.x>0.) material.sheenColor=vec3(0.);`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
  /// Більша добавка у западинах світиться там, де лампи нема: смуга під бровою, помаранчеве підборіддя.
  reflectedLight.indirectDiffuse*=(1.-vSocket*.22)*mix(mix(vec3(1.05,.99,.95),vec3(1.015),dark*.8),vec3(1.),form.r); reflectedLight.directDiffuse*=mix(mix(vec3(.90,.70,.63),vec3(.72),dark*.8),vec3(1.),smoothstep(.1,.75,form.r))*(1.-.85*hollow);
${HERO_PUT_LIGHT} if(uSlime.x>0.) reflectedLight.indirectDiffuse+=passThrough(uSkin,gelEdge)*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.02));
  float shine=(1.-max(capped,bearded)*.9)*smoothstep(.15,.8,form.r)*mix(.55,1.,bump.b)*mix(1.,.6,cold); reflectedLight.directSpecular*=shine; reflectedLight.indirectSpecular*=shine;
  /// Підсвітка героя досі давала шкірі лише дифузне світло, тож у тіні обличчя було матовим, як глина.
  { vec3 keyWay=normalize((viewMatrix*vec4(heroKey,0.)).xyz);
  /// Небо світить згори: у тіні форму й пори видно лише тим, що від нього відвернуте.
  float faced=dot(smoothNormal,keyWay); reflectedLight.indirectDiffuse*=mix(mix(.72,1.,smoothstep(-.35,.75,faced))*clamp(1.+1.1*(dot(normal,keyWay)-faced),.7,1.1),1.,underBrow);
  PhysicalMaterial film=material; film.roughness=clamp(roughnessFactor,.46,.75); reflectedLight.indirectSpecular+=2.*PI*(heroAround+heroLack)*clamp(dot(normal,keyWay),0.,1.)*BRDF_GGX(keyWay,normalize(vViewPosition),normal,film)*mix(.3,1.,smoothstep(.66,.38,finish.r))*shine*.3; }`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}
