import { Color, Vector2, Vector3, Vector4, type IUniform, type Texture } from "three";
import type { HeroMarks } from "@/rules/world3d/appearance";
import { layPattern, layScar, MOST_SCARS, SCAR_SHAPES } from "@/rules/world3d/heroes/marks";

export const needsMarkSamples = (marks?: HeroMarks) => !!(marks?.scars?.length || marks?.tattoo || marks?.paint);

/// Зразки лежать у вільному каналі спільних карт обличчя, а що з них і куди наносити — числа самого героя: двоє не ділять чужий шрам. Доки зразків у карті нема, мітки не малюються.
export function buildMarkUniforms(marks: HeroMarks | undefined, tone: IUniform<Texture>) {
  const { scars = [], tattoo, paint, freckles = 0, moles = 0 } = marks ?? {};
  const laid = scars.map(layScar), slots = Array.from({ length: MOST_SCARS }, (_, at) => laid.at(at));
  const inks = [tattoo, paint].map((ink) => (ink ? { ...layPattern(ink.pattern, ink.side), color: new Color(ink.color), strength: ink.strength } : null));
  return {
    uMarked: { get value() { return !!marks && (!needsMarkSamples(marks) || !!tone.value.userData.hasMarks); } },
    uScarSpot: { value: slots.map((scar) => (scar ? new Vector4(...scar.at, scar.tile, scar.strength) : new Vector4(0, 0, 0, -1))) },
    uScarWay: { value: slots.flatMap((scar) => { const [a, b, c, d] = scar?.way ?? [1, 0, 0, 1]; return [a, c, b, d]; }) },
    uScarMm: { value: slots.map((scar) => new Vector2(...(scar?.mm ?? [1, 1]))) },
    uInkTile: { value: inks.map((ink) => new Vector4(...(ink?.tile ?? [0, 0, 0, 0]))) },
    uInkBack: { value: inks.map((ink) => new Vector4(...(ink?.back ?? [-1, 0]), ink?.side ?? 0, ink?.strength ?? -1)) },
    uInkColor: { value: inks.map((ink) => ink?.color ?? new Color()) },
    uSpots: { value: new Vector3(freckles, moles, 0) },
  };
}

export const MARKS_PARS = /* glsl */ `
#define BURN ${SCAR_SHAPES.indexOf("burn")}.
#define BITE ${SCAR_SHAPES.indexOf("bite")}.
uniform bool uMarked; uniform vec4 uScarSpot[${MOST_SCARS}], uInkTile[2], uInkBack[2]; uniform mat2 uScarWay[${MOST_SCARS}]; uniform vec2 uScarMm[${MOST_SCARS}]; uniform vec3 uInkColor[2], uSpots;
float scarred=0., scarDeep=0., burnt=0., bitten=0., painted=0., pixelMm; vec2 scarSlope=vec2(0.);
float readScarTile(vec2 cell,float tile,float row,float blur){ return textureLod(uTone,vec3((vec2(tile,row)+clamp(cell,.02,.98))*.25,0.),blur).a; }
void readScars(vec2 at,vec2 pixel){
  float wide=float(textureSize(uTone,0).x)*.25;
  for(int i=0;i<${MOST_SCARS};i++){ vec4 spot=uScarSpot[i]; if(spot.w<0.) continue;
    mat2 way=uScarWay[i]; vec2 cell=way*(at-spot.xy)+.5; if(cell.x<=0.||cell.y<=0.||cell.x>=1.||cell.y>=1.) continue;
    float blur=clamp(log2(max(max(length(way[0])*pixel.x,length(way[1])*pixel.y)*wide,1.)),0.,4.), step_=exp2(blur)/wide;
    vec2 rise=vec2(readScarTile(cell+vec2(step_,0.),spot.z,0.,blur)-readScarTile(cell-vec2(step_,0.),spot.z,0.,blur),readScarTile(cell+vec2(0.,step_),spot.z,0.,blur)-readScarTile(cell-vec2(0.,step_),spot.z,0.,blur))/step_;
    float force=.45+.95*spot.w; scarSlope-=(rise*way)/uScarMm[i]*force*(spot.z==BITE?2.6:1.7); scarDeep+=(readScarTile(cell,spot.z,0.,blur)*2.-1.)*force;
    float tissue=readScarTile(cell,spot.z,1.,blur)*(.4+.6*spot.w); scarred=max(scarred,tissue); if(spot.z==BURN) burnt=max(burnt,tissue); if(spot.z==BITE) bitten=max(bitten,tissue); } }
/// Скільки міліметрів углиб узору: 0 — край, від’ємне — чиста шкіра.
float readPattern(int i,vec2 at,vec2 pixel){
  bool isNape=at.x>.67; float off=isNape?.8342-at.x:at.x-.335, side=uInkBack[i].z; if(uInkBack[i].w<0.||off*side<0.) return -4.;
  vec2 tile=uInkTile[i].yz*.5, size=vec2(.5); float layer=uInkTile[i].x, top=uInkTile[i].w, across=(abs(off)/.335*500.+6.)/1024.;
  if(isNape){ if(uInkBack[i].x<0.||(at.x<.75&&at.y<.28)||at.y>.95) return -4.; tile=vec2(uInkBack[i].x*.25,.5); size.x=.25; layer=0.; top=uInkBack[i].y; across=(abs(off)/.17*244.+6.)/1024.; }
  float down=at.y-top; if(down<.004||down>.496||across>size.x-.002) return -4.;
  float blur=clamp(log2(max(max(pixel.x*1.46,pixel.y)*float(textureSize(uTone,0).x),1.)),0.,2.5);
  return (textureLod(uTone,vec3(tile+vec2(across,down),layer),blur).a-.5)*8.; }
float findSpots(vec2 at,float cells,float share,float size){ vec2 cell=floor(at*cells); vec3 dice=fract(sin(vec3(dot(cell,vec2(127.1,311.7)),dot(cell,vec2(269.5,183.3)),dot(cell,vec2(419.2,371.9))))*43758.5453); float around=size*(.42+1.15*dice.z*dice.z), soft=max(fwidth(at.x)+fwidth(at.y),.0001)*cells*.6; return step(1.-share,fract(dice.z*7.3))*(1.-smoothstep(around*.45-soft*.2,around+soft,distance(fract(at*cells),.3+.4*dice.xy)))*min(1.,around*around/(soft*soft*.6)); }`;

/// Рубцева шкіра не має ні пор, ні щетини, ні країв губ і брів; лише дрібні сліди зубів борода вкриває.
export const READ_SCARS = /* glsl */ `
  vec2 markPixel=vec2(0.);
  if(uMarked){ markPixel=fwidth(vSkin); pixelMm=(length(dFdx(vViewPosition))+length(dFdy(vViewPosition)))*500.; readScars(vec2(across,vSkin.y),markPixel);
  finish.b*=1.-min(1.,max(0.,scarred-bitten)*1.4); browed*=1.-min(1.,scarred*1.3); finish.g*=1.-.5*scarred; }`;

/// Тату лежить під шкірою: край мʼякий, а тон шкіри, рум’янець і зерно видно крізь нього.
export const PUT_SCARS_AND_TATTOO = /* glsl */ `
  if(uMarked){ vec2 even=vec2(across*(.85+2.5*abs(across))*1.45,vSkin.y);
  float freckled=findSpots(even+.13,96.,uSpots.x*.80*(.55+.45*sin(even.x*41.+2.*sin(even.y*33.)))*mix(.3,1.,smoothstep(.20,.36,vSkin.y))*(1.-smoothstep(.40,.62,vSkin.y))*(1.-smoothstep(.10,.30,abs(across))),.23)*step(vSkin.x,.67);
  albedo*=mix(vec3(1.),mix(vec3(.66,.47,.37),vec3(.52,.44,.42),dark),freckled*(.45+.4*uSpots.x)); albedo*=mix(vec3(1.),vec3(.50,.37,.31),findSpots(even+.41,17.,uSpots.y*.20,.062)*step(.27,vSkin.y)*step(vSkin.x,.67)*step(1.35,length(vLid.xyz)));
  float light=dot(albedo,vec3(.2126,.7152,.0722)), sunk=1.-smoothstep(-.42,.02,scarDeep), raised=smoothstep(.0,.40,scarDeep), edge=scarred*(1.-scarred)*4.;
  vec3 healed=mix(uSkin*mix(mix(vec3(1.03,.82,.78),vec3(.74,.45,.42),sunk),vec3(1.17,1.04,1.0),raised),uSkin*mix(mix(vec3(2.05,1.66,1.58),vec3(1.15,.86,.82),sunk),vec3(2.7,2.25,2.15),raised)+.008,deepSkin);
  /// Старий опік плямистий: натягнуті тяжі світліші за шкіру, западини між ними темніші; яскраво-червоного в ньому нема.
  float isBurnt=step(.001,burnt), taut=smoothstep(-.55,.45,scarDeep+(coarse.b-.5)*.6); healed=mix(healed,uSkin*mix(mix(vec3(.80,.53,.49),vec3(1.20,.98,.94),taut),mix(vec3(1.45,1.08,1.02),vec3(2.9,2.35,2.2),taut),deepSkin),isBurnt);
  /// На зеленій і синій шкірі самого тону крові замало: слід зуба тримає ще й темна ямка.
  healed*=mix(vec3(1.),mix(vec3(1.08),vec3(.62,.52,.50),sunk),step(.001,bitten)*(1.-isBurnt));
  albedo=mix(albedo,healed,scarred*mix(.88,.95,isBurnt))*mix(vec3(1.),mix(vec3(.86,.70,.66),vec3(.74,.58,.55),isBurnt),edge*.55);
  float soft=max(.55,pixelMm*.75), inked=smoothstep(-soft,soft,readPattern(0,vSkin,markPixel)+(coarse.b-.5)*.35)*max(uInkBack[0].w,0.); inked*=(.55+.42*uInkBack[0].w)*(1.-.75*scarred)*(1.-.10*grain.b);
  /// Темне чорнило на темній шкірі мусить бути темніше за неї, а світле лишається світлим.
  float darkInk=1.-smoothstep(.04,.20,dot(uInkColor[0],vec3(.2126,.7152,.0722)));
  albedo=mix(albedo,uInkColor[0]*mix(.62,mix(.28,.12,deepSkin),darkInk)*(.72+.5*light/max(dot(uSkin,vec3(.2126,.7152,.0722)),.002)*.5)+albedo*.06,inked); }`;

/// Фарба лежить зверху: на опуклих місцях стерта, у порах і складках тримається.
export const PUT_PAINT = /* glsl */ `
  if(uMarked){ float soft=max(.6,pixelMm*.75), rub=(coarse.b-.5)*1.1+(grain.b-.5)*.35, fresh=max(uInkBack[1].w,0.);
  painted=smoothstep(-soft,soft,readPattern(1,vSkin,markPixel)+rub*.8)*smoothstep(-.60,.70,rub+(fresh-.5)*1.7+(1.-form.r)*.5)*step(0.,uInkBack[1].w)*(1.-.55*bearded);
  albedo=mix(albedo,uInkColor[1]*(.42+.40*grain.b),painted*(.52+.36*fresh)); }`;

export const PUT_MARK_SLOPE = /* glsl */ `
  if(uMarked) slope.xy=slope.xy*(1.-.65*scarred)*(1.-.25*painted)+scarSlope;`;
export const PUT_MARK_GLOSS = /* glsl */ `
  if(uMarked) roughnessFactor=mix(mix(roughnessFactor,burnt>.001?.26:.44,scarred*(burnt>.001?.85:.55)),.92,painted*.85);`;
