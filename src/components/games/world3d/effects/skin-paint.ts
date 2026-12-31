import { COMMON_PARS } from "../world-material";
import { GLOW_PARS } from "./scene-depth";

/// Речовина росте в просторі спокою, тож лежить на поверхні й рухається разом із нею, а не пливе по тілу.
export const SKIN_FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform float uDaylight; ${GLOW_PARS}
uniform float uFloor,uHeight,uRise,uLeft; uniform vec3 uCore,uEdge,uDark,uBase; uniform vec4 uShape,uSkin; uniform vec3 uEyes; uniform sampler2D uCut; uniform sampler3D uNoise; varying vec3 vWorld,vOut,vRest; varying vec2 vCut; varying float vMetal;
vec3 rollCell(vec3 p){ p=fract((p+uSkin.z*17.)*vec3(.1031,.103,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
const float CELL=.13;
/// Коли сюди дійде: врізнобій, від ступень чи від голови.
float findWait(float up, float chance){ return uShape.y<.5?chance*.6:mix(uShape.y<1.5?up:1.-up,chance,.16)*.72; }
/// Відстань усередину найближчого острівця у частках клітинки; менше нуля — ще чистий метал.
float spreadIslands(vec3 at, float up, float ragged, out float ring){
  vec3 grid=at/CELL-.5, base=floor(grid); float inside=-1.; ring=0.;
  for(int i=0;i<8;i++){ vec3 cell=base+vec3(i&1,(i>>1)&1,(i>>2)&1), dice=rollCell(cell); if(dice.x>uShape.z*1.15) continue;
    float grown=smoothstep(0.,.4,uRise-findWait(up,dice.z)); if(grown<=0.) continue; vec3 middle=cell+.5+(dice-.5)*.55-.5; float wide=(.14+.62*dice.y*dice.y)*grown, depth=wide-length((grid-middle)*vec3(1.,.72,1.))-ragged*.52*grown; if(depth>inside){ inside=depth; ring=depth/max(wide,.01); } }
  return inside;
}
vec3 faceEye(){ vec3 n=normalize(vOut); return dot(n,cameraPosition-vWorld)<0.?-n:n; }
vec3 readShade(vec3 n){ vec4 lit=readLight(vWorld+n*.2); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3; return air*(.4+.5*max(n.y,0.)+.35*max(dot(n,normalize(vec3(.55,.3,.45))),0.))+uFogSun*max(dot(n,uSunWay),0.)*lit.a; }
/// Свіжий край світиться, доки речовина ще росте.
void lay(vec3 matter, float cover, float brink, float strength){ float alive=uShape.w*mix(.06,1.,1.-smoothstep(.75,1.,uRise)), left=smoothstep(0.,1.,uLeft); vec3 glow=liftGlow(mix(uEdge,uCore,brink*.5)*brink*alive*strength); gl_FragColor=vec4(matter*cover*left+glow*left,cover*left); }
/// Іржа на металі: щербаті острівці кірки.
void paintRust(vec3 at, float up){
  vec2 broad=texture(uNoise,at*1.9+uSkin.z).rg, fine=texture(uNoise,at*6.3+uSkin.z).rg; float ragged=(broad.g-.5)*1.5+(fine.g-.5)*1.1, ring, inside=spreadIslands(at,up,ragged,ring);
  float cover=smoothstep(0.,.045,inside), brink=smoothstep(-.075,0.,inside)*(1.-smoothstep(.0,.085,inside)); if(max(cover,brink)<.01) discard;
  /// Кірка зʼїдена ямками: нормаль нахиляє той самий шум, з якого вони намальовані.
  vec3 n=faceEye(); float pit=texture(uNoise,at*9.+.37).g, step1=texture(uNoise,(at+vec3(.004,0.,0.))*9.+.37).g-pit, step2=texture(uNoise,(at+vec3(0.,.004,0.))*9.+.37).g-pit, step3=texture(uNoise,(at+vec3(0.,0.,.004))*9.+.37).g-pit; n=normalize(n-vec3(step1,step2,step3)*4.5);
  /// Від країв до середини: блідий наліт, руда кірка, темна виїдена яма.
  float eaten=smoothstep(.25,.75,ring+(fine.r-.5)*.7)*.8+smoothstep(.55,.35,pit)*.45; vec3 rust=mix(uBase,vec3(dot(uBase,vec3(.3,.6,.1))),.42)*1.05, crust=mix(rust,mix(uDark,rust,.22),clamp(eaten,0.,1.)); crust=mix(crust,mix(vec3(dot(uEdge,vec3(.33))),uEdge,.35)*.8,(1.-smoothstep(.02,.22,ring))*.6*smoothstep(.42,.62,broad.r)); crust*=.7+.6*fine.g;
  lay(crust*(readShade(n)+.015),cover,brink*brink,.55);
}
/// Нормаль у просторі спокою: там, де лежить і візерунок.
vec3 findRestFace(){ vec3 way=cross(dFdx(vRest),dFdy(vRest)); return way/max(length(way),1e-9); }
/// Скільки метрів по поверхні до межі двох найближчих клітинок; chance однаковий з обох боків межі, owner — свій у кожної клітинки.
float findSeam(vec3 place, vec3 scale, vec3 face, out float chance, out vec3 owner){
  vec3 at=place*scale, base=floor(at-.5), mine=vec3(0.), other=vec3(0.); float near=9., next=9.; owner=vec3(.5);
  for(int i=0;i<8;i++){ vec3 cell=base+vec3(i&1,(i>>1)&1,(i>>2)&1), dice=rollCell(cell), spot=cell+.5+(dice-.5)*.7; float far=dot(at-spot,at-spot);
    if(far<near){ next=near; other=mine; near=far; mine=spot; owner=dice; } else if(far<next){ next=far; other=spot; } }
  chance=rollCell(mine+other).x; float apart=max(distance(mine,other),.01); vec3 slope=(mine-other)/apart*scale; return (next-near)/(2.*apart*max(length(slope-face*dot(slope,face)),.35*length(slope)));
}
/// Лінія, тонша за піксель, блідне, а не рветься на крапки.
float drawLine(float away, float wide, float pixel){ float thick=max(wide,pixel*.7); return (1.-smoothstep(thick*.35,thick+pixel*.45,away))*min(1.,wide/thick); }
/// Плавний зсув: лінії вигинаються, але ніде не складаються петлями.
vec3 swayLines(vec3 at, float far){ return at+vec3(sin(at.y*21.+at.z*13.)+.5*sin(at.y*47.+at.x*31.),.6*sin(at.x*17.+at.z*23.),sin(at.y*19.-at.x*16.)+.5*sin(at.y*41.+at.z*37.))*far; }
float findStroke(vec2 at, vec2 from, vec2 to, float thick, float thin){ vec2 way=to-from; float along=clamp(dot(at-from,way)/dot(way,way),0.,1.); return length(at-from-way*along)-mix(thick,thin,along); }
/// Відстань до відбитка розчепіреної долоні на грудях; менше нуля — під долонею.
vec2 placeHand(vec3 at){ return mat2(.978,.21,-.21,.978)*(at.xy-vec2(.012,.752*uHeight))/1.8; }
float findHand(vec3 at){
  vec2 p=placeHand(at);
  float palm=length(max(abs(p-vec2(0.,-.012))-vec2(.022,.022),0.))-.022, fingers=min(min(findStroke(p,vec2(-.032,.02),vec2(-.05,.064),.0088,.0088),findStroke(p,vec2(-.011,.03),vec2(-.0175,.09),.009,.009)),min(findStroke(p,vec2(.0125,.03),vec2(.0175,.086),.0088,.0088),findStroke(p,vec2(.034,.018),vec2(.051,.057),.0082,.0082)));
  return min(min(palm,fingers),findStroke(p,vec2(-.028,-.022),vec2(-.08,.008),.012,.0105))*1.8+(1.-smoothstep(-.03,.03,at.z))*.3;
}
/// Долоню стягли донизу: під кожним пальцем і пʼястком — нерівна смуга, що сходить нанівець.
float findSmear(vec3 at){
  vec2 p=placeHand(at); float streak=texture(uNoise,vec3(p.x*9.,p.y*.7,uSkin.z)).g, down=-p.y-.02, reach=.05+.16*streak*uRise;
  return smoothstep(.05,.036,abs(p.x+.004))*smoothstep(0.,.02,down)*smoothstep(reach,reach*.35,down)*smoothstep(.34,.52,streak+.12*smoothstep(.08,0.,down))*smoothstep(-.03,.03,at.z);
}
/// Жилки тягнуться вздовж тіла: стовбури тоншають від початку, гілочки відходять від них і сходять нанівець; решта тіла лишається видною.
void paintVeins(vec3 at, float up, float pixel){
  vec2 broad=texture(uNoise,at*1.1+uSkin.z).rg; bool isPrint=uShape.y>2.5; float hand=isPrint?findHand(at):1., course=isPrint?clamp(hand/.62,0.,1.):uShape.y<1.5?up:1.-up, grown=smoothstep(0.,.4,uRise-(isPrint?course*.6+.06:findWait(up,broad.r)));
  float smear=isPrint?findSmear(at)*smoothstep(.1,.5,uRise):0., print=isPrint?max(smoothstep(.004,-.005,hand+(broad.g-.5)*.006)*smoothstep(0.,.12,uRise),smear*.85):0.; if(max(grown,print)<=0.) discard;
  vec3 along=swayLines(at+uSkin.z,.011), face=findRestFace(), dice; float kin, twigKin, trunk=findSeam(along,vec3(6.2,2.6,6.2),face,kin,dice), twig=findSeam(along+.3,vec3(17.,9.5,17.),face,twigKin,dice);
  float calm=mix(1.,.6,smoothstep(.84,.9,up)), taper=(uShape.y<.5?.45+1.1*broad.g:mix(1.35,.4,course))*calm, isTrunk=smoothstep(0.,.1,mix(.5,1.,uShape.z)-kin)*(isPrint?smoothstep(.05,.11,hand):1.), thick=.0085*taper*(.5+.8*kin)*grown*isTrunk;
  float beside=smoothstep(.055,.004,trunk)*isTrunk, line=max(drawLine(trunk,thick,pixel),drawLine(twig,.004*beside*taper*smoothstep(.45,1.,grown)*step(twigKin,.55),pixel)*.85);
  float halo=exp(-trunk*trunk/.00035)*isTrunk*grown*.4*calm; vec3 n=faceEye(), shade=readShade(n);
  float wave=.5+.5*sin((uShape.y<.5?broad.r*1.6+up:course*1.6)*6.-uTime*2.6*uSkin.w), pulse=mix(.22,1.,wave*wave*wave), fresh=1.-smoothstep(.55,1.,grown);
  vec3 blood=mix(uDark,uEdge,isPrint?mix(.85,.12,smoothstep(0.,.45,course)):.38), bruise=mix(uBase,uEdge,.3); float cover=clamp(line*.86+halo*(1.-line),0.,1.);
  /// Під долонею кров густа, до країв відбитка темніє й переходить у жилки.
  if(isPrint){ float bruised=exp(-max(hand,0.)*60.)*grown*.22; cover=max(cover,bruised*(.6+.8*broad.g)); }
  if(print>0.){ float deep=max(smoothstep(0.,-.02,hand),smear*.6); blood=mix(blood,mix(uEdge*.22,uEdge*.75,deep*(.5+.6*broad.g)),print); cover=max(cover,print*.94); line=mix(line,.12,print); }
  if(cover<.01) discard;
  float left=smoothstep(0.,1.,uLeft); vec3 light=liftGlow(mix(uEdge,uCore,line*line*.45))*uShape.w*(line*(pulse*.75+fresh*.6)+halo*pulse*.16);
  gl_FragColor=vec4((mix(bruise,blood,line)*(shade+.02)*cover+light)*left,cover*left);
}
/// Виразки, опіки й паморозь на тілі: мʼякі плями, крізь які видно одяг.
void paintSores(vec3 at, float up){
  vec2 broad=texture(uNoise,at*1.9+uSkin.z).rg; float ring, inside=spreadIslands(at,up,(broad.g-.5)*1.1,ring); float cover=smoothstep(0.,.3,inside), brink=smoothstep(-.2,.15,inside)*(1.-smoothstep(.15,.5,inside)); if(max(cover,brink)<.01) discard;
  vec3 n=faceEye(), sore=mix(mix(uBase,uEdge,.3),mix(uBase,uDark,.7),smoothstep(.15,.7,ring)); lay(sore*(readShade(n)+.015),cover*.74+brink*.12,brink*brink,.3);
}
/// Суцільна речовина: 2 — воскова шкіра, крізь яку вгадується одяг, 3 — камінь широкими площинами, 4 — кора, 5 — метал.
void paintWhole(vec3 at, float up, float pixel){
  vec2 broad=texture(uNoise,at*1.1+uSkin.z).rg; float grown=smoothstep(0.,.4,uRise-findWait(up,broad.r)), inside=grown*1.3-.3-(broad.g-.5)*.5*(1.-grown), cover=smoothstep(0.,.12,inside), brink=smoothstep(-.09,0.,inside)*(1.-smoothstep(0.,.14,inside)); if(max(cover,brink)<.01) discard;
  vec3 n=faceEye(), eye=normalize(cameraPosition-vWorld), dice; float chance, deep=.42+(broad.r-.5)*.5, dense=mix(.2,.66,uShape.z), gloss=.16, tight=14., groove=0.;
  if(uShape.x>2.5&&uShape.x<4.5){
    bool isStone=uShape.x<3.5; float calm=mix(1.,.35,smoothstep(.83,.88,up)); vec3 size=isStone?vec3(.17,.21,.17):vec3(.055,.3,.055); float seam=findSeam(swayLines(at,isStone?.012:.005),1./size,findRestFace(),chance,dice);
    n=normalize(n+(dice-.5)*(isStone?.75:.5)); deep=(isStone?.78:.42)+(dice.y-.5)*(isStone?.75:.5)+(broad.r-.5)*.25; dense=.96; gloss=isStone?.07:.02;
    groove=isStone?max(drawLine(seam,.0045*grown*smoothstep(.2,.6,broad.g),pixel)*step(chance,.5)*.8*calm,(1.-smoothstep(0.,.018,seam))*.2*calm):drawLine(seam,.0075*(.3+chance)*(.4+broad.g),pixel)*.85;
  } else if(uShape.x>4.5){ deep=.3+(broad.r-.5)*.2; dense=.95; gloss=.95; tight=38.; }
  vec3 tone=mix(mix(uBase,uDark,clamp(deep,0.,1.)),uDark*.3,groove), shade=readShade(n); float rim=1.-max(dot(n,eye),0.); vec4 lit=readLight(vWorld+n*.2);
  vec3 lamp=uFogSun*pow(max(dot(n,normalize(uSunWay+eye)),0.),tight)*lit.a+(lit.rgb+uFogNear*.5)*pow(max(dot(n,normalize(vec3(.35,.85,.3)+eye)),0.),tight);
  if(uShape.x>2.5) shade*=.5+.85*smoothstep(-.35,.9,dot(n,normalize(vec3(.45,.75,.35)))); if(uShape.x>4.5) tone*=mix(.35,1.35,smoothstep(-.35,.75,reflect(-eye,n).y)); else if(uShape.x<2.5) tone*=1.+.35*rim*rim;
  lay(tone*(shade+.015)+lamp*gloss*mix(uEdge,vec3(1.),.4)*(1.-groove),cover*dense,brink*brink,.45);
}
/// Старість: барва йде з тіла й одягу, сухе береться плямами й сіткою тріщин, а краї лусочок біліють.
void paintAged(vec3 at, float up, float pixel){
  vec2 broad=texture(uNoise,at*1.3+uSkin.z).rg, fine=texture(uNoise,at*7.+uSkin.z).rg; float grown=smoothstep(0.,.45,uRise-findWait(up,broad.r)); if(grown<.01) discard;
  vec3 face=findRestFace(), plate, crumb; float chance, kin, wide=findSeam(swayLines(at,.007),vec3(13.,17.,13.),face,chance,plate), small=findSeam(swayLines(at+.7,.002),vec3(44.,58.,44.),face,kin,crumb), split=smoothstep(.45,1.,grown);
  float crack=max(drawLine(wide,.0034*(.35+chance)*(.5+broad.g),pixel)*step(chance,.7),drawLine(small,.0011*(.4+kin),pixel)*.6)*split, curl=smoothstep(.001,.004,small)*(1.-smoothstep(.004,.009,small))*split*(1.-smoothstep(.002,.006,pixel));
  vec3 n=faceEye(), tone=mix(uBase,uEdge,.3+.45*plate.y*split+.5*(fine.g-.4)); tone=mix(tone,uDark,.4*smoothstep(.5,.68,broad.r+(fine.r-.45)*.35)); tone=mix(tone,uCore,curl*.45); n=normalize(n+(crumb-.5)*.3*split); float hollow=.7+.45*smoothstep(-.5,.6,n.y+.4*n.z);
  lay(mix(tone*hollow,uDark*.3,crack)*(readShade(n)+.015),max(grown*mix(.4,.8,uShape.z)*(.8+.4*broad.g),crack*.92),0.,0.);
}
/// Кров приливає до шкіри: теплою хвилею від грудей або, згори, до обличчя й шиї.
void paintFlush(vec3 at, float up){
  float broad=texture(uNoise,at*1.6+uSkin.z).r-.45; bool isFace=uShape.y>1.5; float away=isFace?max(.95-up,0.)*2.6:length((at-vec3(0.,.74*uHeight,.07))*vec3(1.,.85,.6))/uHeight, reach=uRise*(isFace?.42:.5);
  float warm=smoothstep(reach,-.02,away+broad*.2)*(isFace?1.:1.-.6*smoothstep(1.,.3,uLeft)), wave=smoothstep(reach-.22,reach-.04,away)*smoothstep(reach+.03,reach-.04,away)*(1.-smoothstep(.7,1.,uRise)); if(max(warm,wave)<.01) discard;
  vec3 n=faceEye(); float left=smoothstep(0.,1.,uLeft), cover=warm*uShape.z*(.75+.9*broad)*left; gl_FragColor=vec4(uEdge*(readShade(n)+.015)*cover+liftGlow(mix(uEdge,uCore,.5)*(wave*.5+warm*.3))*uShape.w*left,cover);
}
/// Густе чорнило: натікає на очі повʼязкою довкола голови, а з її краю повзуть патьоки.
void paintBlindfold(vec3 at, float pixel){
  vec2 p=vec2(atan(at.x,at.z-uEyes.y+.08*uEyes.z)*.09,(at.y-uEyes.x)/uEyes.z), broad=texture(uNoise,at*3.1+uSkin.z).rg; if(p.y>.08||p.y<-.34||length(at.xz-vec2(0.,uEyes.y-.08*uEyes.z))>(p.y>-.13?.16:.21)*uEyes.z) discard;
  float high=.044+(broad.r-.5)*.036, deep=min(high-p.y,p.y-mix(high,-.034+(broad.g-.5)*.03,smoothstep(0.,.3,uRise)));
  for(int i=-1;i<2;i++){ float column=floor(p.x/.034)+float(i); vec3 dice=rollCell(vec3(column,3.,7.)); float ran=smoothstep(.12+.3*dice.z,1.,uRise), tip=-.02-(.03+.26*dice.y*dice.y)*ran, wide=(.0065+.0065*dice.x)*smoothstep(0.,.2,ran)*(1.+.45*smoothstep(tip+.03,tip,p.y));
    float run=wide-length(p-vec2((column+.5+(dice.x-.5)*.6)*.034+sin(p.y*70.+dice.z*6.)*.0014,clamp(p.y,tip,0.))), near=max(.012-abs(deep-run),0.)/.012; deep=max(deep,run)+near*near*.003; }
  float thick=clamp(deep/.009,0.,1.), swell=(sqrt(1.-(1.-thick)*(1.-thick))+.35*texture(uNoise,vec3(p.x*5.,p.y*2.2+uTime*.05*uSkin.w,uSkin.z)).g)*.0045, cover=smoothstep(-.4,.6,deep/max(pixel,1e-4));
  vec3 n=faceEye(), right=dFdx(vWorld), above=dFdy(vWorld), across=cross(above,n), along=cross(n,right); float area=dot(right,across); n=normalize(abs(area)*n-sign(area)*(dFdx(swell)*across+dFdy(swell)*along)); if(cover<.01) discard;
  vec3 eye=normalize(cameraPosition-vWorld), shade=readShade(n); vec4 lit=readLight(vWorld+n*.2); float skim=pow(1.-max(dot(n,eye),0.),3.);
  vec3 shine=uFogSun*pow(max(dot(n,normalize(uSunWay+eye)),0.),110.)*lit.a+(lit.rgb+uFogNear)*pow(max(dot(n,normalize(vec3(.35,.85,.3)+eye)),0.),60.);
  lay(uDark*.5*shade+shine*.45+uBase*shade*skim*.6,cover,0.,0.);
}
/// Луска дракона: кожен ряд виїжджає з-під верхнього й лягає внахлист, від ключиць до пояса й ліктів.
const vec2 SCALE=vec2(.0838,.118); const float ROW=.066;
void paintScales(vec3 at, float pixel){
  /// Міряємо від очей: окремий одяг вкорочує тіло, тож зріст меша обманює.
  float tall=uEyes.x/1.68, close=1.-smoothstep(.004,.014,pixel), side=at.x<0.?-1.:1.; at/=tall; vec2 arm=vec2(abs(at.x)-.17,at.y-1.44), slope=vec2(.636,-.772); float along=dot(arm,slope), off=dot(arm,vec2(.772,.636));
  bool isArm=along>.02&&off>-.07&&abs(at.x)>.19; vec2 p=isArm?vec2(atan(at.z,off)*.0533*side,1.44-along):vec2(atan(at.x,at.z)*.16,at.y); if(!isArm&&length(at.xz)>.3) discard;
  float low=isArm?1.44-.36*uShape.z:1.44-.5*uShape.z, columns=isArm?4.:12., shadow=1., cover=0., deep=-1., grown=0.; vec2 spot=vec2(0.); vec3 dice=vec3(0.); float first=floor((1.5-p.y)/ROW);
  for(int i=-3;i<2;i++){ float row=first+float(i), shift=mod(row,2.)*.5, root=1.5-row*ROW; if(row<0.) continue;
    float column=floor(p.x/SCALE.x-shift+.5), middle=(column+shift)*SCALE.x; vec3 roll=rollCell(vec3(mod(column,columns)+(isArm?40.*side:0.),row,5.)); if(root-SCALE.y<low+(roll.x-.5)*.1) continue;
    float came=smoothstep(0.,.32,uRise-(row*.075+roll.y*.1)), down=(root+(1.-came)*.1-p.y)/SCALE.y; if(came<=0.) continue;
    float wide=SCALE.x*.54*(1.-pow(max(down-.4,0.)/.6,1.8))*smoothstep(-.02,.25,down), inside=min((wide-abs(p.x-middle))*.8,down*SCALE.y)*mix(.6,1.,came);
    if(inside>0.){ if(deep<0.){ deep=inside; grown=came; spot=vec2((p.x-middle)/(SCALE.x*.5),down); dice=roll; }
      cover+=(1.-cover)*smoothstep(0.,max(pixel,.0012),inside)*smoothstep(0.,.12,came); if(cover>.98) break; }
    else if(deep<0.) shadow=min(shadow,smoothstep(-.002,.022,-inside));
  }
  if(cover<.01) discard;
  vec3 n=faceEye(), eye=normalize(cameraPosition-vWorld), right=normalize(cross(vec3(0.,1.,0.),n)+vec3(1e-4,0.,0.)), above=cross(n,right); float ridge=smoothstep(.16,0.,abs(spot.x)), bevel=1.-smoothstep(.002,.009,deep);
  n=normalize(n+right*(spot.x*.75+sign(spot.x)*ridge*.35)+above*(.3-.75*spot.y-bevel*.5*close)+(dice-.5)*.22*close);
  vec3 shade=readShade(n); vec4 lit=readLight(vWorld+n*.2); float worn=texture(uNoise,at*7.+uSkin.z).g, rim=1.-max(dot(n,eye),0.);
  shade*=.55+.75*smoothstep(-.35,.9,dot(n,normalize(vec3(.45,.75,.35)))); vec3 tone=mix(uBase,uEdge,.45+.4*dice.z*close)*(.88+.45*worn)*mix(.6,1.25,smoothstep(-.4,.8,reflect(-eye,n).y)); tone=mix(uDark*.35,tone,mix(mix(.5,.2,close),1.,shadow));
  vec3 lamp=uFogSun*pow(max(dot(n,normalize(uSunWay+eye)),0.),16.)*lit.a+(lit.rgb+uFogNear*.6)*pow(max(dot(n,normalize(vec3(.35,.85,.3)+eye)),0.),12.);
  lay(tone*(shade+.02)+lamp*mix(uEdge,uCore,.5)*.42*shadow+uEdge*shade*(bevel*.35+rim*rim*.2)*shadow,cover,(1.-smoothstep(.3,1.,grown))*.3,.5);
}
void main(){
  vec3 at=vRest*uSkin.y; float up=clamp((vWorld.y-uFloor)/uHeight,0.,1.), pixel=length(fwidth(at)); if(texture2D(uCut,vCut).a<.5||(uSkin.x>.5&&vMetal<.5)) discard;
  if(uShape.x<.5) paintRust(at,up); else if(uShape.x<1.5) paintVeins(at,up,pixel); else if(uShape.x>9.5) paintFlush(at,up); else if(uShape.x>8.5) paintAged(at,up,pixel); else if(uShape.x>7.5) paintScales(at,pixel); else if(uShape.x>6.5) paintBlindfold(at,pixel); else if(uShape.x>5.5) paintSores(at,up); else paintWhole(at,up,pixel);
}`;
