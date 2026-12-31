/// Важкі хмари. Кожен норов сам каже, скільки речовини в точці; спільні лише клуби, просвіт довкола постатей і світло.
/// Номери норовів — порядок GAS_FORMS у effect-volumes.ts.
export const GAS = /* glsl */ `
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
  float crest=1.-smoothstep(.5,1.12,roll), cloth=(1.-smoothstep(.4,1.15,over))*step(part.x,girth*.3); vec2 core=vec2(far-uPlace.w*mix(.25,1.,open)*.7,o.y-uShape.x*.4), turned=turnBy(core,flow*1.15); vec3 q=crest>cloth?vec3(o.xz+dir*(turned.x-core.x),turned.y*1.7).xzy:vec3(o.x,o.y*2.6-flow*.2,o.z);
  high=crest>cloth?clamp(part.y/girth*.5+.5,0.,1.):clamp(over*.8,0.,1.); return knead(q*1.15,max(crest,cloth)*(1.-gone*.8))*(1.-gone);
}
/// Хвора маса: важкі куполи поволі здіймаються й осідають, а гуща лежить при землі.
float findSeethe(vec3 o){
  float far=length(o.xz); vec2 broad=readNoise(vec3(o.x*.16,uTimes.w+flow*.012,o.z*.16)), swell=readNoise(vec3(o.x*.34,uTimes.w*2.+flow*.05,o.z*.34)); float inside=uPlace.w*mix(.3,1.,open)*(.7+.62*(broad.x-.3)+.2*(swell.y-.45))-far; if(inside<-.25*uPlace.w) return -(-inside-.2*uPlace.w);
  float deep=inside/(uPlace.w*.42), dome=smoothstep(.32,.68,swell.x); float top=uShape.x*(.5+.5*dome)*mix(.3,1.,sqrt(clamp(deep,0.,1.)))*mix(.45,1.,open); high=max(o.y,0.)/top; if(high>1.25||o.y<-.4) return -max((high-1.25)*top*.6,.06);
  float body=knead(vec3(o.x*.6,o.y*1.9-flow*.1,o.z*.6),smoothstep(-.1,.32,deep)*(1.-smoothstep(.62,1.14,high))*(1.-gone*.75)); float mire=exp(-max(o.y,0.)*1.5)*(.3+.5*broad.y)*smoothstep(0.,.45,deep); return max(body*mix(1.3,.5,min(high,1.)),mire)*(1.-gone);
}
/// Кожна цівка бʼє зі своєї щілини окремо від сусідніх: при землі густа, над головами ледь видна.
const float VENT=2.3;
float findSteam(vec3 o){
  float edge=length(o.xz)/(uPlace.w*mix(.45,1.,open)), up=max(o.y,0.)/uShape.x; if(edge>1.||up>1.||o.y<-.3) return -max(max((edge-1.)*uPlace.w*.8,(up-1.)*uShape.x),.1); high=up; vec2 cell=floor(o.xz/VENT), dice=rollDice(cell); vec2 part=o.xz-(cell+.5)*VENT-(dice-.5)*.9;
  vec2 sway=vec2(sin(o.y*1.6-flow*1.1+dice.x*40.),cos(o.y*1.4-flow*.9+dice.y*40.))*.24*up; float wide=.22+.46*up, r=length(part-sway)/wide; if(r>2.2&&length(part)>1.) return -.12; vec2 grain=readNoise(vec3(part.x*.8+dice.x*3.,o.y*.55-flow*.42,part.y*.8+dice.y*3.)+uTimes.w), curl=readNoise(vec3(part.x*2.1,o.y*1.5-flow*.9,part.y*2.1)+grain.y*.3);
  float come=1.-smoothstep(-.12,.12,up-mix(-.1,1.15,open)*(1.-.3*dice.y)); float breath=.78+.22*sin(flow*1.2+dice.x*40.-o.y*1.7); float plume=smoothstep(1.25,.2,r+(.46-grain.x)*1.9+(.46-curl.x)*1.1)*breath*come*mix(1.6,.06,smoothstep(.04,.52,up))*(1.-smoothstep(.7,1.,up));
  float mound=exp(-dot(part,part)*3.4-max(o.y,0.)*5.)*(.35+1.1*smoothstep(.36,.62,grain.y))*come; float dense=(plume+mound)*(1.-smoothstep(.78,1.,edge))*(1.-gone); return dense>.004?dense:-.08;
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
/// Чорний вал котиться назовні низько над землею: попереду біжить блідий кістяний пил, позаду лишаються рвані пасма.
float findSurge(vec3 o){
  float far=length(o.xz); vec2 dir=o.xz/max(far,.01); vec2 lobe=readNoise(vec3(dir.x*.6,uTimes.w+flow*.025,dir.y*.6)); float front=uPlace.w*mix(.03,.97,open)*(.88+.55*(lobe.x-.48)), girth=uShape.x*(.26+.55*lobe.y); if(far>front+girth*2.2||o.y>uShape.x*1.25||o.y<-.4) return -max(max(far-front-girth*2.2,o.y-uShape.x*1.25),.08);
  vec2 part=vec2(far-front,o.y-girth*.8); float roll=length(part*vec2(.8,1.))/girth; vec2 turned=turnBy(part,flow*2.2); vec2 hill=readNoise(vec3(o.x*.24,uTimes.w*2.+flow*.03,o.z*.24)); float bed=uShape.x*(.24+.5*smoothstep(.36,.64,hill.x)), behind=step(part.x,0.);
  float crest=1.-smoothstep(.45,1.12,roll), cloth=(1.-smoothstep(.3,1.12,max(o.y,0.)/bed))*behind*mix(.8,1.,smoothstep(-14.,0.,part.x)); vec3 q=crest>cloth?vec3(o.xz+dir*(turned.x-part.x),turned.y*1.6).xzy:vec3(o.x+flow*.15*dir.x,o.y*2.2-flow*.12,o.z+flow*.15*dir.y); high=crest>cloth?clamp(part.y/girth*.5+.55,0.,1.):clamp(o.y/bed*.6,0.,1.);
  float ahead=(part.x-girth*.95)/.55; vec2 dust=readNoise(vec3(o.xz*.7-dir*flow*.8,o.y*.5).xzy); heat=exp(-ahead*ahead-max(o.y,0.)*2.4)*smoothstep(.36,.62,dust.x)*(1.-smoothstep(.85,1.,open)*.7); return max(knead(q*1.05,max(crest,cloth)*(1.-gone*.8)),heat*.45)*(1.-gone);
}
/// Повітря видно лише з пилу, який воно несе: довгі смуги біжать за вітром, а той завертає.
float findDraft(vec3 o){
  float along=dot(o.xz,uWay.xz), aside=dot(o.xz,vec2(-uWay.z,uWay.x)), size=uPlace.w; float bent=aside-size*.34*open*sin(along/size*2.3+.5); float lift=o.y-uShape.x*(.42+.12*sin(along*.6+1.)+.1*sin(bent*.9-flow*.6)); float edge=length(vec2(along/size,bent/(size*.46))); if(edge>1.05||abs(lift)>uShape.x*.62||o.y<-.2) return -.14;
  vec2 lane=readNoise(vec3(along*.055-flow*.42,bent*.42+sin(along*.35)*.12,lift*.26+uTimes.w)), hair=readNoise(vec3(along*.12-flow*.95,bent*.85,lift*.45+uTimes.w)); high=clamp(o.y/uShape.x,0.,1.); float come=1.-smoothstep(-.1,.35,along/size-mix(-1.2,1.3,open));
  float dense=smoothstep(.5,.74,lane.x*.62+hair.x*.4)*(1.-smoothstep(.55,1.,edge))*(1.-smoothstep(.3,.62,abs(lift)/uShape.x))*come*(1.-gone)*.62; return dense>.004?dense:-.1;
}
/// Низька мряка повзе від тіла до тіла, звивається дорогою і збирається калюжею довкола ступнів. Радіус обʼєму — ширина плюс увесь шлях.
float findCreep(vec3 o){
  float len=length(uWay.xz), wide=uPlace.w-len; vec2 along=len>.01?uWay.xz/len:vec2(1.,0.); float went=dot(o.xz,along), aside=dot(o.xz,vec2(-along.y,along.x)); float share=clamp(went/max(len,.01),0.,1.); float bend=len>.01?(sin(went*1.5+uTimes.w*20.)*.34+sin(went*3.1-flow*.25)*.09)*sin(share*3.14159):0.;
  vec2 broad=readNoise(vec3(o.x*.24-along.x*flow*.03,uTimes.w,o.z*.24-along.y*flow*.03)), hill=readNoise(vec3(o.x*.62-along.x*flow*.07,uTimes.w*2.+flow*.03,o.z*.62-along.y*flow*.07)); float head=len>.01?len*min(open*1.25,1.):0.; float pooled=len>.01?smoothstep(.78,1.,open):open; float apart=length(vec2(went-clamp(went,0.,head),aside-bend));
  float girth=wide*mix(.7,len>.01?1.25:1.,max(smoothstep(.55,1.,share)*pooled,len>.01?0.:open))*(.62+.85*(broad.x-.2)+.5*(hill.y-.45)); float inside=girth-apart; if(inside<-.3) return inside*.7; float deep=clamp(inside/(girth*.75),0.,1.); float top=uShape.x*(.3+.7*sqrt(deep))*(.5+1.1*hill.x); high=max(o.y,0.)/top; if(high>1.25||o.y<-.3) return -max((high-1.25)*top*.6,.05);
  vec3 q=vec3(o.x-along.x*flow*.22,o.y*2.2-flow*.08,o.z-along.y*flow*.22); float bed=(.2+.85*smoothstep(.3,.62,broad.y*.6+hill.x*.4))*smoothstep(0.,.5,deep)*(1.-smoothstep(0.,1.,high)); return max(knead(q*.9,.95*smoothstep(-.1,.45,deep)*(1.-smoothstep(0.,1.15,high))*(1.-gone*.8))*(1.-.65*min(high,1.)),bed)*1.35*(1.-gone);
}
/// Нічна хмара сідає на голову вінцем, лягає на плечі й стікає спиною. Вінець розходиться, і за головою видно небо зі сну.
/// shortcut: спина — це бік, протилежний заклиначеві; брати справжній поворот постаті, коли хмара ходитиме за нею.
vec2 pane;
float findWindow(vec3 o){
  float settled=smoothstep(0.,.45,open), opened=smoothstep(.45,1.,open)*(1.-smoothstep(0.,.7,gone)); vec3 look=normalize(vec3(cameraPosition.x-uPlace.x,0.,cameraPosition.z-uPlace.z)), d=o-vec3(0.,uShape.x*.56+.5*(1.-settled),0.);
  vec2 p=vec2(dot(d.xz,vec2(look.z,-look.x)),d.y); float depth=dot(d,look); vec2 slow=readNoise(o*.6+vec3(uTimes.w,flow*.05,0.)), curl=readNoise(o*1.55+vec3(slow.y*.5,flow*.13,uTimes.w));
  float r=length(p-vec2(0.,-.01)), size=uPlace.w/.8; float crown=length(vec2(r-mix(.1,.43,opened)*size,depth+.16))/(mix(.32,(.06+.22*slow.x)*mix(1.35,.7,smoothstep(-.3,.4,p.y)),opened)*size), cap=abs(length(d-look*-.05)-.2)/.09+3.*max(-d.y-.02,0.), mantle=length(vec2(length(d.xz)-.27,(d.y+.25)*1.1))/.21; crown=min(crown,cap);
  float fell=(-d.y-.12)/(.95*settled+.05), down=clamp(fell,0.,1.); vec2 cape=vec2(dot(d.xz,uWay.xz)-.23-.24*down-.05*sin(down*7.-flow),dot(d.xz,vec2(-uWay.z,uWay.x))-.06*sin(down*5.-flow*.7)); float tail=length(cape/vec2(.2,.42*(1.-.5*down)))+max(max(fell-1.,-fell),0.)*3.;
  float torn=min(min(crown,mantle),tail)-(slow.x-.48)*1.6-(curl.x-.48)*1.2; high=clamp(.62+d.y*.5+(curl.x-.48)*.9,0.,1.); float body=smoothstep(1.02,.5,torn)*(.3+1.2*smoothstep(.36,.62,curl.x*.6+slow.y*.4))*(1.-gone)*(tail<min(crown,mantle)?1.7:1.); body*=1.-.9*smoothstep(-.08,.06,depth)*smoothstep(.3,.17,length(p+vec2(0.,.05)));
  float hole=(mix(.02,.47,opened)+(slow.x-.48)*.2+(curl.x-.48)*.14)*size; if(r<hole&&depth<-.12&&depth>-.34){ heat=smoothstep(hole,hole-.17,r)*opened; pane=p; return max(heat*4.5,body); }
  return body>.004?body:-clamp((torn-1.02)*.1,.03,.2);
}
/// Зорі лежать за напрямком погляду, місяць — ближче, а серпанок ще ближче: коли камера обертається, вони зсуваються одне повз одного.
vec3 paintNight(vec3 o, vec3 air){
  vec3 dir=normalize(o+uPlace.xyz-cameraPosition); vec2 far=vec2(atan(dir.z,dir.x),dir.y)*62., cell=floor(far), dice=rollDice(cell); float spark=smoothstep(.2,.03,length(fract(far)-.25-dice*.5))*step(.45,dice.x)*(.5+.5*dice.y)*(.65+.35*sin(flow*(1.+dice.y*2.)+dice.x*40.));
  vec2 part=pane-vec2(.21,.19); float away=length(part), halo=exp(-away*away*24.), disc=smoothstep(.165,.115,away); vec2 drift=readNoise(vec3(pane.x*1.1-flow*.045,pane.y*2.4,uTimes.w+flow*.02)), wisp=readNoise(vec3(pane.x*2.6-flow*.09,pane.y*5.,uTimes.w*3.));
  float veil=smoothstep(.36,.64,drift.x*.65+wisp.x*.35-part.y*1.3); vec3 night=mix(uEdge*.6,uDark*.8,smoothstep(-.35,.35,pane.y))*(.5+air*.4); vec3 moon=mix(uCore,vec3(1.,.88,.68),.55)*(.62+.5*readNoise(vec3(part*2.6,.3)).x);
  vec3 seen=mix(night+uCore*spark*(1.-halo)*.9+uBody*halo*.4,moon,disc); return mix(seen,mix(uEdge,uBody,.35+.4*wisp.x)*(air*.45+.12+halo*.75),veil*.82); }
float findGas(vec3 o){ heat=0.; face=0.; if(uForm==8) return findCreep(o); if(uForm==9) return findWindow(o);
  if(uForm==1) return findBank(o); if(uForm==2) return findSeethe(o); if(uForm==3) return findSteam(o); if(uForm==4) return findBoil(o); if(uForm==5) return findShroud(o); if(uForm==6) return findDraft(o); if(uForm==7) return findSurge(o); return findHeap(o); }
float sampleBody(vec3 o){ float dense=findGas(o); if(dense<=0.) return dense; return dense*mix(uForm>=8?.8:.22,1.,findRoom(uPlace.xyz+o)); }
vec3 paintBody(vec3 o, float dense){
  float here=high, hot=heat, seen=face; vec2 here2=pane; bool isThin=uForm==3||uForm==5||uForm==6; float ahead=isThin?.25*dense:max(findGas(o+key*.34),0.); pane=here2; float shade=exp(-ahead*1.7-(1.-clamp(here,0.,1.))*.7); if(uForm==2) shade=mix(shade,.6,.45); float low=smoothstep(0.,.8,here);
  vec3 tone=mix(uDark,mix(uEdge,uBody,smoothstep(.25,.8,shade)),mix(.6,1.,shade)*mix(.75,1.,low)); tone=mix(tone,uCore,smoothstep(.6,.98,shade)*.45);
  if(uForm==3) tone=mix(uEdge*1.7,mix(uBody,uCore,.5)*.8,smoothstep(.35,1.,shade)*.6); if(uForm==4) tone=mix(uDark,uEdge*1.9,smoothstep(.12,.85,shade)); if(uForm==5) tone=mix(uDark*.6,uEdge*2.1,shade*shade*here); if(uForm==7) tone=mix(uDark,mix(uEdge,uBody,.4)*.9,min(shade*shade*here*1.2,1.));
  if(uForm>=8) tone=mix(tone,vec3(dot(tone,vec3(.3,.59,.11))),uForm==8?.3:.4);
  vec3 air=sky*mix(.62,1.,low)*mix(.75,1.08,shade)+beam*shade; vec3 lit=tone*air+uBody*uGlow*shade*.5;
  if(uForm==4) lit+=mix(uBody*2.6,uCore*2.4,hot*hot*.75)*hot; if(uForm==7) lit=mix(lit,uCore*air*.8,clamp(hot*1.6,0.,.9)); if(uForm==9) lit=mix(lit,paintNight(o,air),hot); if(seen>0.) lit=mix(lit,mix(uBody,uCore,seen*.45)*(air*.6+.1),seen*.65); return lit; }
const float THICK=4.2;
/// Темрява гасить і постаті, решта хмар лишає їх наполовину видними.
#define MOST_ON_BODY (uForm==5?.64:.5)`;
