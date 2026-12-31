/// Важкі хмари. Кожен норов сам каже, скільки речовини в точці; спільні лише клуби, просвіт довкола постатей і світло.
/// Номери норовів — порядок GAS_FORMS у effect-volumes.ts.
export const GAS = /* glsl */ `
uniform int uForm; uniform vec3 uWay;
float high, heat, face;
vec2 rollDice(vec2 cell){ return fract(sin(vec2(dot(cell,vec2(12.9,78.2)),dot(cell,vec2(39.3,11.1)))+uTimes.w*9.)*43758.5); }
/// Клуби: cover 0 — порожньо, 1 — суцільно.
float knead(vec3 q, float cover){
  vec3 lap=q*.3+uTimes.w; lap.y-=flow*.035; vec2 bulge=readNoise(lap); vec2 curl=readNoise(q*.72+vec3(bulge.y*.35,-flow*.07,uTimes.w)); float fine=stride<.3?readNoise(q*2.6+vec3(0.,-flow*.12,curl.x*.3)).y:.45;
  float body=(bulge.x*.7+curl.x*.3-mix(.76,.31,cover))/.26; body-=(1.-clamp(body*.5,0.,1.))*(fine*1.2+curl.y*.45-.42); return clamp(body,0.,1.); }
/// Стеля хмари — купчасті горби, що нижчають до краю: газ важкий і розповзається ногою вперед.
float findHeap(vec3 o){
  float far=length(o.xz); vec3 q=vec3(turnBy(o.xz,uShape.z*flow*.16),0.).xzy; q.y=o.y*2.3; vec2 broad=readNoise(vec3(q.x*.17,uTimes.w+flow*.012,q.z*.17)); vec2 hill=readNoise(vec3(q.x*.42,uTimes.w*2.+flow*.03,q.z*.42));
  float front=uPlace.w*open*(.7+.62*(broad.x-.18)+.24*(hill.y-.45)); float inside=front-far; if(inside<-.25*uPlace.w) return -(-inside-.2*uPlace.w); float deep=inside/(uPlace.w*.62);
  float top=uShape.x*mix(.16,1.,sqrt(clamp(deep,0.,1.)))*(.38+1.15*(hill.x*.65+broad.y*.35))*mix(.6,1.,open); high=max(o.y,0.)/top; if(high>1.25||o.y<-.4) return -max((high-1.25)*top*.6,.06);
  return knead(q,smoothstep(-.12,.4,deep)*(1.-smoothstep(.35,1.12,high))*(1.-gone*.75))*(1.-gone);
}
/// Вал котиться: верх його краю біжить назовні й підминає землю, а поза ним стелиться низька ковдра.
float findBank(vec3 o){
  float far=length(o.xz); vec2 dir=o.xz/max(far,.01); vec2 lobe=readNoise(vec3(dir.x*.42,uTimes.w+flow*.012,dir.y*.42)); float low=exp(-max(o.y,0.)*3.2); float front=uPlace.w*mix(.25,1.,open)*(.72+.75*(lobe.x-.42)+.5*(lobe.y-.4)*low);
  float girth=uShape.x*(.2+.62*lobe.y)*mix(.75,1.,open)*(1.-gone*.5); if(far>front+girth*.6+.2||o.y>uShape.x*1.1||o.y<-.4) return -max(max(far-front-girth*.6-.2,o.y-uShape.x*1.1),.08);
  vec2 part=vec2(far-front+girth*.9,o.y-girth*.8); float roll=length(part*vec2(.8,1.))/girth; vec2 hill=readNoise(vec3(o.x*.2+flow*.01,uTimes.w*2.,o.z*.2)); float bed=uShape.x*(.16+.5*hill.x)*step(part.x,0.); float over=max(o.y,0.)/max(bed,.05);
  float crest=1.-smoothstep(.5,1.12,roll), cloth=(1.-smoothstep(.4,1.15,over))*step(part.x,girth*.3); vec2 turned=turnBy(part,flow*1.15); vec3 q=crest>cloth?vec3(o.xz+dir*(turned.x-part.x),turned.y*1.7).xzy:vec3(o.x,o.y*2.6-flow*.2,o.z);
  high=crest>cloth?clamp(part.y/girth*.5+.5,0.,1.):clamp(over*.8,0.,1.); return knead(q*1.15,max(crest,cloth)*(1.-gone*.8))*(1.-gone);
}
/// Сувої лежать спіраллю: що ближче до середини, то вищі, і весь час загортаються всередину.
float findCurl(vec3 o){
  float far=length(o.xz), size=uPlace.w*mix(.45,1.,open), winds=log(max(far,.3)); vec2 warp=readNoise(vec3(o.xz*.24,uTimes.w+flow*.02))-.46; float edge=far/size-warp.x*.55; if(edge>1.1||o.y>uShape.x*1.25||o.y<-.4) return -max(max((edge-1.1)*size*.6,o.y-uShape.x*1.25),.08);
  float phase=atan(o.z,o.x)/3.1415927+winds*1.15+flow*.2+warp.y*.9; float ridge=.5+.5*cos(6.2831853*phase); ridge=sqrt(ridge);
  float top=uShape.x*mix(1.1,.42,smoothstep(0.,1.,far/size))*(.16+.9*ridge)*mix(.5,1.,open); high=max(o.y,0.)/top; if(high>1.3) return -max((high-1.3)*top*.5,.06);
  vec3 q=vec3(turnBy(o.xz,winds*1.5+flow*.42),0.).xzy; q.y=o.y*1.7-ridge*.5; return knead(q*1.1,(1.-smoothstep(.72,1.05,edge))*(1.-smoothstep(.4,1.15,high))*mix(.3,1.,ridge)*(1.-gone*.8))*(1.-gone);
}
/// Кожна клітинка підлоги має свою щілину; одні сичать, інші мовчать, і всі дихають не в такт.
const float VENT=1.75;
float findSteam(vec3 o){
  float edge=length(o.xz)/(uPlace.w*mix(.3,1.,open)); if(edge>1.||o.y>uShape.x*1.1||o.y<-.3) return -max(max((edge-1.)*uPlace.w*.8,o.y-uShape.x*1.1),.1); vec2 cell=floor(o.xz/VENT), dice=rollDice(cell); vec2 part=o.xz-(cell+.5)*VENT;
  float up=max(o.y,0.)/(uShape.x*(.5+.55*dice.y)); high=up; vec2 sway=vec2(sin(o.y*2.3-flow*1.6+dice.x*40.),cos(o.y*1.9-flow*1.3+dice.y*40.))*.2*min(up,1.); float wide=mix(.12,.42,min(up,1.)); float r=length(part-(dice-.5)*.6-sway)/wide; float fence=smoothstep(VENT*.5,VENT*.4,max(abs(part.x),abs(part.y)));
  vec2 grain=readNoise(vec3(o.x*.8,o.y*.5-flow*.62+dice.x,o.z*.8)); float breath=.45+.55*sin(flow*1.3+dice.x*40.-o.y*1.8);
  float wisp=step(.3,dice.y)*fence*(1.-smoothstep(.2,1.,r))*(1.-smoothstep(.45,1.,up))*smoothstep(.34,.58,grain.x)*(.55+.45*breath)*2.2; float film=exp(-max(o.y,0.)*5.5)*smoothstep(.36,.68,grain.y)*.5;
  float dense=(wisp+film)*(1.-smoothstep(.82,1.,edge))*(1.-gone); return dense>.004?dense:-.12;
}
/// Купчастий дим росте вгору кулями, а жар видно в западинах між ними.
float findBoil(vec3 o){
  float far=length(o.xz); vec2 hill=readNoise(vec3(o.x*.23,uTimes.w+flow*.035,o.z*.23)); float edge=far/(uPlace.w*mix(.2,1.,open))-(hill.y-.45)*.8; float top=uShape.x*(.12+1.5*hill.x*(1.-.45*min(edge,1.)))*mix(.35,1.,open); high=max(o.y,0.)/top; if(edge>1.05||high>1.3||o.y<-.4) return -max(max((edge-1.05)*uPlace.w*.5,(high-1.3)*top*.5),.07);
  vec3 q=vec3(o.x,o.y*.9-flow*.42,o.z); vec2 broad=readNoise(q*.32+uTimes.w), ball=readNoise(q*.85+vec3(broad.y*.3,flow*.05,uTimes.w)); float bumps=1.-abs(ball.x-.48)*4.2; float fine=stride<.3?readNoise(q*2.2+ball.y*.2).x-.48:0.; float cover=(1.-smoothstep(.7,1.02,edge))*(1.-smoothstep(.55,1.2,high-bumps*.16))*(1.-gone*.8);
  float body=clamp((broad.x*.65+bumps*.22-mix(.74,.26,cover)-fine*.35)/.2,0.,1.); heat=clamp(smoothstep(.45,.6,readNoise(q*.44+vec3(flow*.03,.37,flow*.02)).x+fine*.12)*smoothstep(1.,.35,bumps)*smoothstep(1.1,.3,high)+.4*smoothstep(.3,0.,high),0.,1.)*(1.-gone); return body*(1.-gone);
}
/// Обличчя повернуті до глядача, спливають у темряві й розмиваються, щоразу деінде.
float findShroud(vec3 o){
  vec2 slow=readNoise(o*.22+vec3(flow*.03,-flow*.05,uTimes.w)), curl=readNoise(o*.6+vec3(slow.y*.4,-flow*.08,0.)); float shell=length(o*vec3(1.,uPlace.w/uShape.x,1.))/(uPlace.w*mix(.3,1.,open)); float torn=shell-(slow.x-.46)*.7-(curl.x-.46)*.35; if(torn>1.05||o.y<-.4) return -max((torn-1.05)*uShape.x*.5,.08);
  high=smoothstep(.4,.62,curl.x*.6+slow.y*.4); face=0.; vec2 look=cameraPosition.xz-uPlace.xz; float base=atan(look.y,look.x);
  for(int i=0;i<4;i++){ float beat=flow/3.1+float(i)*.29+.2; vec2 dice=rollDice(vec2(float(i),floor(beat))); beat=fract(beat); float turn=base+(float(i)-1.5)*.62+(dice.x-.5)*.34; vec3 dir=vec3(cos(turn),0.,sin(turn)); vec3 d=o-dir*min(uPlace.w*.7,3.4)-vec3(0.,uShape.x*(.3+.32*dice.y),0.); float size=.46+.2*dice.x;
    vec2 p=vec2(dot(d.xz,vec2(-dir.z,dir.x)),d.y)/size; p+=(curl-.46)*.55; float oval=smoothstep(1.,.62,length(p*vec2(1.3,.92)))*smoothstep(.55,.1,abs(dot(d,dir))/size); if(oval<=0.) continue; float eyes=smoothstep(.27,.13,length(vec2(abs(p.x)-.31,(p.y-.2)*1.35))), mouth=smoothstep(.3,.15,length(vec2(p.x*1.35,(p.y+.45)*.75))); face=max(face,smoothstep(0.,.3,beat)*(1.-smoothstep(.6,1.,beat))*oval*(1.-eyes)*(1.-mouth)*(.35+.65*smoothstep(.32,.6,curl.x))); }
  float body=smoothstep(1.02,.55,torn)*(.22+1.1*smoothstep(.4,.66,slow.y*.45+curl.y*.55)); return clamp(body+face*.4,0.,1.4)*(1.-gone);
}
/// Повітря видно лише з пилу, який воно несе: довгі смуги біжать за вітром, а той завертає.
float findDraft(vec3 o){
  float along=dot(o.xz,uWay.xz), aside=dot(o.xz,vec2(-uWay.z,uWay.x)), size=uPlace.w; float bent=aside-size*.34*open*sin(along/size*2.3+.5); float lift=o.y-uShape.x*(.42+.16*sin(along*.6+1.)); float edge=length(vec2(along/size,bent/(size*.46))); if(edge>1.05||abs(lift)>uShape.x*.62||o.y<-.2) return -.14;
  vec2 lane=readNoise(vec3(along*.055-flow*.42,bent*.62,lift*.62+uTimes.w)), hair=readNoise(vec3(along*.12-flow*.95,bent*1.25,lift*1.1+uTimes.w)); high=clamp(o.y/uShape.x,0.,1.); float come=1.-smoothstep(-.1,.35,along/size-mix(-1.2,1.3,open));
  float dense=smoothstep(.57,.72,lane.x*.62+hair.x*.4)*(1.-smoothstep(.55,1.,edge))*(1.-smoothstep(.3,.62,abs(lift)/uShape.x))*come*(1.-gone)*.62; return dense>.004?dense:-.1;
}
float findGas(vec3 o){ heat=0.; face=0.;
  if(uForm==1) return findBank(o); if(uForm==2) return findCurl(o); if(uForm==3) return findSteam(o); if(uForm==4) return findBoil(o); if(uForm==5) return findShroud(o); if(uForm==6) return findDraft(o); return findHeap(o); }
float sampleBody(vec3 o){ float dense=findGas(o); if(dense<=0.) return dense; return dense*mix(.22,1.,findRoom(uPlace.xyz+o)); }
vec3 paintBody(vec3 o, float dense){
  float here=high, hot=heat, seen=face; bool isThin=uForm==3||uForm>=5; float ahead=isThin?.25*dense:max(findGas(o+key*.34),0.); float shade=exp(-ahead*1.7-(1.-clamp(here,0.,1.))*.7); float low=smoothstep(0.,.8,here);
  vec3 tone=mix(uDark,mix(uEdge,uBody,smoothstep(.25,.8,shade)),mix(.6,1.,shade)*mix(.75,1.,low)); tone=mix(tone,uCore,smoothstep(.6,.98,shade)*.45);
  if(uForm==4) tone=mix(uDark,uEdge*1.9,smoothstep(.12,.85,shade)); if(uForm==5) tone=mix(uDark*.6,uEdge*2.1,shade*shade*here);
  vec3 air=sky*mix(.62,1.,low)*mix(.75,1.08,shade)+beam*shade; vec3 lit=tone*air+uBody*uGlow*shade*.5;
  if(hot>0.) lit+=mix(uBody*2.6,uCore*2.4,hot*hot*.75)*hot; if(seen>0.) lit=mix(lit,mix(uBody,uCore,seen*.45)*(air*.6+.1),seen*.65); return lit; }
const float THICK=4.2, MOST_ON_BODY=.5;`;
