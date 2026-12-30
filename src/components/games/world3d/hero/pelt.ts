import { Color, Vector4 } from "three";
import { CAT_PATTERNS } from "@/rules/world3d/heroes/cat-traits";
import type { SpeciesPelt } from "@/rules/world3d/heroes/species";
import type { HeroCat } from "@/rules/world3d/parse-appearance";

export type HeroPelt = SpeciesPelt & { height: number; cat?: HeroCat };

/// Шерсть однакова на голові, шиї й тілі: плями й волоски ростуть із точки тіла в позі скелета, тож шва між сітками не видно.
export const PELT_VERTEX = /* glsl */ `varying vec3 vRest,vRestWay;`;
export const PELT_PUT_REST = /* glsl */ `vRest=position; vRestWay=normal;`;

/// uCat: барва візерунка; ціле — номер масті, половинка — без шерсті; 0 — типова табаксі. catPart: 1 — хвіст, 2 — вухо, 3 — китиці, 4 — мочка носа, 5 — волоски всередині вуха.
/// Масть рахуємо з точки тіла, тож вона однакова на тілі, голові й пасмах у кожній деталізації.
const CAT_PARS = /* glsl */ `uniform vec4 uCat; float catPart=0.,catLong=0.;
float findNoise(vec2 at); float findSpots(vec3 at,float big);
bool isBareCat(){ return fract(uCat.a)>.25; }
float findNoise3(vec3 at){ return (findNoise(at.xy+at.z*.37)+findNoise(at.zy+at.x*.41+7.)+findNoise(at.xz+at.y*.29+13.))/3.; }
/// Складки голої шкіри: на лобі, шиї й згинах.
float findCrease(float away){ return exp(-away*away/(.0022*.0022)); }
float findCatFolds(){ vec3 at=vRest/uTall*1.78; float side=abs(at.x), wobble=(findNoise(at.xy*55.)-.5)*.004, brow=at.y-.40*side+wobble, throat=at.y-2.4*side*side+wobble*3.;
  float forehead=(findCrease(brow-1.757)+.8*findCrease(brow-1.769)+.55*findCrease(brow-1.781))*smoothstep(.034,.014,side)*step(.04,at.z);
  float neck=(findCrease(throat-1.555)+findCrease(throat-1.527)+findCrease(throat-1.498))*smoothstep(.30,.60,findNoise(vec2(at.x*38.,at.y*19.+at.z*31.)));
  return -.95*min(forehead+neck,1.)+(findNoise3(at*70.)-.5)*.22; }
float cutPatch(float value,float edge){ float soft=max(.035,fwidth(value)); return smoothstep(edge-soft,edge+soft,value); }
float findStripes(vec3 at,vec3 head){
  float ragged=(findNoise3(at*vec3(16.,11.,16.))-.5), side=abs(at.x); if(catPart==1.) return cutPatch(sin(catLong*95.+ragged*3.),.10);
  if(catPart>1.) return .35; if(side>.21) return cutPatch(sin(side*92.+ragged*7.),.28);
  if(head.y>.66){ float hx=abs(head.x), crown=cutPatch(sin(hx*330.+(head.y-.80)*60.+ragged*5.),.35)*.85*smoothstep(.795,.808,head.y), cheek=cutPatch(sin((head.y+.42*head.z)*235.+ragged*7.),.45)*.85*smoothstep(.040,.054,hx)*smoothstep(.105,.080,head.z)*smoothstep(.812,.795,head.y); return max(crown,cheek); }
  float leg=smoothstep(.86,.80,at.y); return cutPatch(sin((at.y+.30*side*(1.-leg))*mix(74.,88.,leg)+ragged*8.),.22)*mix(smoothstep(.02,.09,side+max(-at.z,0.)),1.,leg); }
/// Скільки другої барви в цій точці.
float findCatPattern(float kind,vec3 at,vec3 head){
  float side=abs(at.x), ragged=(findNoise3(at*vec3(120.,70.,120.))-.5)*.10+(findNoise3(at*30.)-.5)*.06;
  if(kind<1.5) return 0.; if(kind<2.5) return findStripes(at,head);
  if(kind<3.5) return catPart>1.?.3:catPart==1.?cutPatch(sin(catLong*80.+ragged*30.),.35):head.y>.70?findSpots(vRest*62.,0.)*smoothstep(.10,.07,head.z)*smoothstep(.030,.042,abs(head.x)+max(head.y-.80,0.)*2.):findSpots(vRest*27.,1.)*smoothstep(.02,.10,side+max(-at.z,0.));
  if(kind<4.5){ if(catPart>0.) return catPart==3.?.6:1.; float face=length((head-vec3(0.,.742,.118))/vec3(.064,.062,.080)); return max(max(smoothstep(1.30,.72,face+ragged*2.),smoothstep(.42,.60,side+ragged)),step(side,.30)*smoothstep(.52,.24,at.y+ragged)); }
  if(kind<5.5){ if(catPart>1.) return 0.; if(catPart==1.) return smoothstep(.93,1.,catLong/.95); if(head.y>.60){ float blaze=.007+.040*smoothstep(.800,.738,head.y), chin=smoothstep(.720,.700,head.y)*smoothstep(.075,.055,side+ragged*.2); return max(smoothstep(.004,-.004,side-blaze+ragged*.10)*smoothstep(.02,.05,head.z)*smoothstep(.835,.80,head.y),chin*smoothstep(-.01,.03,head.z)); }
    float bib=smoothstep(.012,-.012,side-.105*smoothstep(1.05,1.45,at.y)+ragged*.4)*smoothstep(-.01,.03,at.z)*step(side,.2); return max(max(bib,smoothstep(.60,.63,side+ragged)),step(side,.30)*smoothstep(.27,.23,at.y+ragged)); }
  return cutPatch(findNoise3(at*vec3(9.,8.,9.)+3.)+ragged*.35,.56); }
vec3 dyeCat(vec3 dye,float mask){
  float kind=floor(uCat.a); vec3 at=vRest/uTall*1.78, head=at-vec3(0.,1.55,0.); head=head/mix(1.,1.20,smoothstep(-.03,.06,head.y))+vec3(0.,.62,0.); vec3 second=kind>4.5&&kind<5.5?vec3(.80,.77,.71):uCat.rgb;
  if(catPart==5.) return mix(dye,vec3(.80,.72,.62),.70);
  vec3 coat=mix(dye,second,findCatPattern(kind,at,head)); if(kind>5.5){ float dark=cutPatch(findNoise3(at*vec3(8.,7.,8.)+21.)+(findNoise3(at*60.)-.5)*.05,.57); coat=mix(coat,vec3(.022,.018,.016),catPart>1.?step(0.,vRest.x):dark); }
  float light=dot(coat,vec3(.25,.6,.15)); vec3 pink=mix(coat,vec3(.58,.34,.28),.65);
  if(catPart==4.) return mix(coat,light>.09&&kind!=4.?vec3(.46,.17,.15):vec3(.028,.018,.016),smoothstep(.55,.85,mask));
  if(catPart==2.&&!(kind>3.5&&kind<4.5)) return mix(coat,light>.05?pink*(isBareCat()?vec3(.82,.66,.66):vec3(1.)):mix(coat,pink,.35),smoothstep(.46,.12,mask));
  if(catPart==1.) mask=min(mask,.5); float pale=kind<1.5?.08:kind<3.5?.62:kind<4.5?(head.y>.68||catPart>0.?0.:.22):.10; if(isBareCat()) return mix(coat*(1.+.42*min(findCatFolds()+.12,0.)),mask<.5?pink:vec3(.05,.022,.02),abs(mask-.5)*(mask<.5?.5:1.8));
  return mask<.5?mix(mix(coat,vec3(.80,.74,.64),pale),coat,mask*2.):mix(coat,vec3(.020,.013,.011),(mask-.5)*(light>.3?1.7:2.)); }`;

/// uPelt: 1 — шерсть, 1.25 — луска, 2 — пір'я; скільки плям, наскільки світле черево, маска барви тіла. uTall — зріст, метри. Маска: 0 — світле, .5 — барва гравця, 1 — темне.
export const PELT_GLSL = /* glsl */ `varying vec3 vRest,vRestWay; uniform vec4 uPelt; uniform vec4 uPale; uniform float uTall; ${CAT_PARS}
vec3 rollDice(vec3 cell){ return fract(sin(vec3(dot(cell,vec3(127.1,311.7,74.7)),dot(cell,vec3(269.5,183.3,246.1)),dot(cell,vec3(113.5,271.9,124.6))))*43758.5453); }
/// На ребрі грані згладжування читає маску поза 0…1: без межі барва там яскравіша за сонце й розпливається плямою.
vec3 dyePelt(vec3 dye,float mask){ mask=clamp(mask,0.,1.); if(uCat.a>0.) return dyeCat(dye,mask); return mask<.5?mix(mix(dye,uPale.rgb,uPale.a),dye,mask*2.):mix(dye,dye*vec3(.16,.11,.07),mask*2.-1.); }
/// big: 1 — розетка тіла, рване кільце різної товщини; до .5 — суцільна нерівна пляма, як на морді й хвості.
float findSpots(vec3 at,float big){
  vec3 low=floor(at-.5), way=vec3(9.), dice=vec3(0.); float near=9.;
  for(int by=0;by<8;by++){ vec3 cell=low+vec3(by&1,(by>>1)&1,by>>2), roll=rollDice(cell), to=(at-cell-.5-(roll-.5)*.5)*mix(vec3(1.),.72+.62*roll.yzx,1.-.4*big); float far=length(to); if(far<near){ near=far; way=to; dice=roll; } }
  vec3 turn=way/max(near,.01); float soft=max(.03,fwidth(near)), wave=sin(dot(turn,dice*8.-4.)*1.8+dice.z*6.), lobe=sin(dot(turn,dice.zxy*7.-3.5)*(1.+big)+dice.x*9.), ring=smoothstep(.5,1.,big), size=mix(.34,.40,big)+.16*(dice.x-.5)+(.058+.017*big)*lobe, inner=size-.17-.09*wave;
  float full=smoothstep(size+soft,size-soft,near), hole=smoothstep(inner+soft,inner-soft,near); return full*mix(1.,.3,hole*ring)*mix(mix(1.,smoothstep(-.75,-.35,wave),ring),1.,hole)*smoothstep(.7,.3,soft); }
/// Спереду шия, груди й живіт світлі й без плям.
float findBelly(){ return uPelt.z*smoothstep(.25,.85,vRestWay.z)*smoothstep(.13,.05,abs(vRest.x))*smoothstep(.8,.95,vRest.y); }
/// Голова в суцільних плямах, вухо чисте; на шиї — ті самі розетки, що на тілі. wool — розгортка шерсті: y росте від носа, далі 1.5 — хвіст.
float findHeadSpots(vec2 wool){
  if(wool.y>1.5) return findSpots(vRest*27.,.28);
  float high=vRest.y/uTall, neck=smoothstep(.876,.852,high), face=smoothstep(.13,.10,wool.y), ear=smoothstep(.972,.988,high)*smoothstep(.030,.040,abs(vRest.x)/uTall);
  float head=mix(face<1.?findSpots(vRest*56.,0.):0.,face>0.?findSpots(vRest*82.,0.):0.,face)*(1.-ear)*smoothstep(.034,.055,wool.y); return mix(head,neck>0.?findSpots(vRest*28.,1.)*(1.-findBelly()):0.,neck); }
float findNoise(vec2 at){ vec2 cell=floor(at), part=at-cell; part*=part*(3.-2.*part); vec4 dice=fract(sin(vec4(dot(cell,vec2(127.1,311.7)),dot(cell+vec2(1.,0.),vec2(127.1,311.7)),dot(cell+vec2(0.,1.),vec2(127.1,311.7)),dot(cell+1.,vec2(127.1,311.7))))*43758.5453); return mix(mix(dice.x,dice.y,part.x),mix(dice.z,dice.w,part.x),part.y); }
/// Дрібне пір'я черепицею: at.y росте від дзьоба назад, кожен ряд накриває наступний.
float layFeathers(vec2 at){ float row=floor(at.y); vec2 lane=at.x+.5*mod(vec2(row,row+1.),2.), side=abs(fract(lane)-.5), dice=fract(sin(floor(lane)*127.1+vec2(row,row+1.)*311.7)*43758.5453)-.5; float down=at.y-row, tip=.62-2.*side.x*side.x, soft=fwidth(at.y)*.7+.03; vec2 tone=vec2(.55+.72*down,.55*down)+.25*side+.35*dice-.14*smoothstep(.08,.02,side); return (mix(tone.y,tone.x,smoothstep(tip+soft,tip-soft,down))-.55)*smoothstep(.75,.25,fwidth(at.y)); }
vec3 findHeadSpace(){ return vRest/uTall*1.78-vec3(0.,.93,0.); }
/// Розгортка потилиці: доріжка впоперек і шлях від маківки назад і вниз; та сама, що в comb_hackles у beasts.py. at — простір голови.
vec2 combBack(vec3 at){ float low=.747-at.y, back=mix(.055,.020,smoothstep(.03,.08,low))-at.z, up=max(-low,0.), down=low>0.?low:(atan(back,max(up,1e-6))-1.5708)*.1, lane=atan(at.x,low>0.?back:length(vec2(up,back)))*.1; return vec2(lane,down); }
/// Розгортка шерсті від носа має на потилиці полюс: волоски сходилися б там багатокутником, тож ззаду вони йдуть від маківки вниз.
vec2 combNape(vec2 wool,vec2 own){ vec3 at=findHeadSpace(); return wool.y>.12&&wool.y<1.5&&max(at.z,at.y-.85)+findNoise(at.xy*140.)*.03<.0?combBack(at):own; }
/// Маківка, потилиця й шия орла: довгі пір'їни рядами від маківки до коміра.
float layHackles(vec3 at){ vec2 comb=combBack(at); float lane=comb.x, down=comb.y; return layFeathers(vec2(lane/.0121,down/.0165+(findNoise(vec2(lane*95.,down*34.))-.5)*1.1))*1.6+(findNoise(vec2(lane*75.,down*11.))-.5)*.7; }
/// feather — власна розгортка: окрема пір'їна (y від 2) має темний стрижень, шкіра до потилиці — дрібне пір'я морди, далі — довге.
float findPlumes(vec2 feather){ if(feather.y>1.5) return -.45*smoothstep(.0020,.0002,abs(feather.x))*smoothstep(.0011,.0004,fwidth(feather.x)); vec3 at=findHeadSpace(); return mix(layFeathers(feather*110.)*smoothstep(.05,.09,feather.y),layHackles(at),max(smoothstep(.062,.036,at.z),smoothstep(.700,.672,at.y))); }
bool isScaly(){ return uPelt.x>1.1&&uPelt.x<1.5; }
vec3 findFullSize(){ return vRest/uTall*1.78; }
float scalePatch=0.;
float findScales(){ vec3 at=findFullSize()*52., low=floor(at-.5), seed=vec3(0.); vec2 near=vec2(9.); float tone=0.;
  for(int by=0;by<8;by++){ vec3 cell=low+vec3(by&1,(by>>1)&1,by>>2), roll=rollDice(cell), spot=cell+.5+(roll-.5)*.7; float far=length(at-spot); if(far<near.x){ near=vec2(far,near.x); tone=roll.x-.5; seed=spot; } else near.y=min(near.y,far); }
  scalePatch=smoothstep(.57,.60,findNoise3(seed*.30));
  return (smoothstep(0.,.22,near.y-near.x)*.30-.23+tone*.20)*smoothstep(1.3,.5,fwidth(at.x)+fwidth(at.y)); }
/// Луска: світлі горло, груди й живіт; темні щитки гуртами на плечах, стегнах і спині.
float findScaleCoat(){ vec3 at=findFullSize(); float side=abs(at.x), belly=smoothstep(.20,.90,vRestWay.z)*smoothstep(.150,.030,side-.02*smoothstep(1.2,1.4,at.y))*smoothstep(.80,.98,at.y);
  float shoulders=smoothstep(1.18,1.34,at.y)*smoothstep(.08,.15,side)*smoothstep(.56,.44,side), thighs=smoothstep(.50,.62,at.y)*smoothstep(1.00,.90,at.y)*step(side,.3), back=smoothstep(-.1,-.6,vRestWay.z)*smoothstep(.85,1.0,at.y);
  return mix(mix(uPelt.w,.20,belly*uPelt.z),.78,scalePatch*max(max(shoulders,thighs),back)*(1.-belly)); }
float findStrands(){ if(isBareCat()) return findCatFolds(); if(isScaly()) return findScales(); vec3 way=abs(vRestWay); if(uPelt.x>1.5) return layFeathers((abs(vRest.x)>.2?vec2(vRest.y,abs(vRest.x)):vec2(mix(vRest.x,vRest.z,step(way.z,way.x)),-vRest.y))*vec2(95.,46.))*.5; bool isArm=abs(vRest.x)>.2; vec3 at=isArm?vRest.yxz:vRest; way=isArm?way.yxz:way; at.y+=(findNoise((at.xy+at.zz)*vec2(150.,26.))-.5)*.030; vec2 many=vec2(430.,62.), lock=vec2(120.,36.); float side=smoothstep(.4,.6,way.x/(way.x+way.z+.001)), soft=smoothstep(1.1,.35,fwidth(at.x*430.)+fwidth(at.z*430.)); vec2 bend=vec2((findNoise((at.xy+at.zz)*vec2(24.,30.))-.5)*.022,0.);
  float fine=mix(findNoise((at.xy+bend)*many),findNoise((at.zy+bend)*many),side), broad=mix(findNoise((at.xy+bend)*lock),findNoise((at.zy+bend)*lock),side); return (fine-.5)*soft+(broad-.5)*.7; }
/// Біле пір'я голови й шиї сходить на ключицях рваним краєм; нижче — барва гравця.
float findPale(float plume){ return smoothstep(.818,.840,(vRest.y+(findNoise(vRest.xy*vec2(70.,22.))+findNoise(vRest.zy*vec2(70.,22.))-1.)*.045+plume*.05)/uTall)*smoothstep(.14,.09,abs(vRest.x)); }
float findCoat(float plume){ if(uPelt.x>1.5) return mix(uPelt.w,.06,findPale(plume)); float belly=findBelly(); if(isScaly()) return findScaleCoat(); return mix(mix(uPelt.w,.12,belly),.97,findSpots(vRest*28.,1.)*uPelt.y*(1.-belly)); }
/// Рельєф волосків без власної розгортки: нахил беремо з різниці висот сусідніх пікселів.
vec3 combNormal(vec3 spot,vec3 way,float height){ vec3 along=dFdx(spot), up=dFdy(spot), one=cross(up,way), two=cross(way,along); float area=dot(along,one); return normalize(abs(area)*way-sign(area)*(dFdx(height)*one+dFdy(height)*two)); }`;

/// Шерсть матова, як на голові: відблиск неба сірим лягав на темні груди. Кігті блищать.
export const PELT_PUT_MATT = /* glsl */ `if(uPelt.x>0.){ float matt=mix(1.,.06,smoothstep(.6,.85,finish.r)); material.specularColor*=matt; material.specularColorBlended*=matt; material.specularF90*=matt; }`;

/// Одноколірне пірʼя: світле лишається барвою тіла.
const SAME = new Vector4(0, 0, 0, 0);
const CREAM = new Vector4(0.72, 0.62, 0.46, 0.7);
const readPale = (pale: string) => { const { r, g, b } = new Color(pale); return new Vector4(r, g, b, 0.96); };

/// Шерсть на передпліччях, кистях і литках; isWhole — на всьому тілі й голові, голі лише очі, ніс, рот і вуха.
export type HeroFur = { color: string; height: number; isWhole?: boolean };
export const FUR_GLSL = /* glsl */ `uniform vec4 uFur;
float findFur(float nail){ vec3 at=vRest/uTall*1.78; float ragged=(findNoise(at.xy*vec2(60.,90.))+findNoise(at.zy*vec2(60.,90.))-1.)*.09; if(uFur.a>1.5) return 1.-nail; return uFur.a*(1.-nail)*max(smoothstep(.34,.47,abs(at.x)+ragged),smoothstep(.62,.50,at.y+ragged)*step(abs(at.x),.3)); }
float findFaceFur(){ vec3 at=findHeadSpace(); float ragged=(findNoise(at.xy*vec2(170.,95.))+findNoise(at.zy*vec2(170.,95.))-1.)*.34, away=length(vec2(at.x/.054,(at.y-.748)/(at.y>.748?.052:.062))), front=smoothstep(.015,.045,at.z); return mix(1.,smoothstep(.80,1.22,away+ragged),front)*mix(1.,.35,smoothstep(.086,.096,abs(at.x))); }`;
export const listFurUniforms = (fur?: HeroFur) => { const { r, g, b } = new Color(fur?.color ?? 0); return { uFur: { value: new Vector4(r, g, b, fur ? (fur.isWhole ? 2 : 1) : 0) }, ...(fur ? { uTall: { value: fur.height } } : {}) }; };

/// Скільки світлого на череві й грудях кожної масті.
const CAT_BELLY: Record<HeroCat["pattern"], number> = { plain: 0.3, striped: 0.8, spotted: 1, point: 0.5, tuxedo: 0, calico: 0 };
export const layCatPelt = (pelt: SpeciesPelt, cat: HeroCat): SpeciesPelt & { cat: HeroCat } => ({ ...pelt, spots: 0, belly: CAT_BELLY[cat.pattern], cat });
const readCat = ({ pattern, color, fluff }: HeroCat) => { const { r, g, b } = new Color(color); return new Vector4(r, g, b, CAT_PATTERNS.indexOf(pattern) + (fluff === "bare" ? 1.5 : 1)); };

export const listPeltUniforms = (pelt?: HeroPelt) => ({ uCat: { value: pelt?.cat ? readCat(pelt.cat) : new Vector4(0, 0, 0, 0) }, uPelt: { value: pelt ? new Vector4(pelt.feathers ? 2 : pelt.scales ? 1.25 : 1, pelt.spots, pelt.belly, pelt.coat ?? 0.5) : new Vector4(0, 0, 0, 0) }, uTall: { value: pelt?.height ?? 1 }, uPale: { value: pelt?.pale ? readPale(pelt.pale) : pelt?.feathers ? SAME : CREAM } });
