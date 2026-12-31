/// Тіла зі світла. Норов каже, де в точці світло: streak — промені, heart — серцевина, brim — край.
/// Номери норовів — порядок LIGHT_FORMS у effect-volumes.ts.
export const LIGHT = /* glsl */ `
float streak, heart, brim, bolt;
/// Промені сходяться вгорі, тож шум береться в частках радіуса, а вздовж осі майже не міняється.
float findBeam(vec3 o, vec3 off, float along){
  float fall=uShape.x*(1.-open); if(along<fall) return -max(fall-along,.1); float wide=uPlace.w*mix(1.,uShape.y,along/uShape.x), r=length(off)/wide; if(r>1.03) return -max((r-1.03)*wide,.05);
  vec3 q=off/wide*uPlace.w; vec2 broad=readNoise(q*.3+uAxis.xyz*(along*.02+flow*.012)+uTimes.w), fine=readNoise(q*.95+uAxis.xyz*(along*.035-flow*.025)+uTimes.w*2.);
  streak=smoothstep(.41,.66,broad.x*.5+fine.x*.5); brim=smoothstep(.84,.98,r); heart=exp(-r*r*3.); float dust=smoothstep(.45,.8,readNoise(o*.55+vec3(flow*.02,flow*.05,0.)).x);
  return (.02+1.9*streak*streak+.4*brim*(.3+streak)+.16*heart)*(1.+.9*dust)*smoothstep(1.03,.95,r)*(1.-smoothstep(.55,1.,along/uShape.x))*(1.+1.6*exp(-along*3.));
}
/// Удари світла в бурі: кожен стовп спалахує у своєму місці й одразу гасне.
float findBolts(vec2 at, float along){
  float lit=0.; for(int i=0;i<4;i++){ float beat=flow*.8+float(i)*.27, turn=floor(beat); vec2 dice=fract(sin(vec2(turn*12.9+float(i)*78.2,turn*39.3+float(i)*11.1)+uTimes.w*9.)*43758.5); vec2 off=at-vec2(cos(dice.x*6.283),sin(dice.x*6.283))*sqrt(dice.y)*uPlace.w*.85; float wide=.2+.16*exp(-along*2.); lit+=exp(-dot(off,off)/(wide*wide)-fract(beat)*5.); }
  return lit*open; }
/// Буря: сяйво крутиться полотнищами, край темніший і рваний, а світло бʼє з неї стовпами.
float findStorm(vec3 off, float along){
  float fall=uShape.x*(1.-open); if(along<fall) return -max(fall-along,.1); float r=length(off)/uPlace.w; if(r>1.08) return -max((r-1.08)*uPlace.w,.05);
  vec2 gust=readNoise(vec3(turnBy(off.xz,flow*.55+along*.22)*.23,along*.07-flow*.05+uTimes.w)), rain=readNoise(vec3(turnBy(off.xz,flow*.2+along*.05)*1.3,along*.05+flow*.34));
  streak=smoothstep(.54,.68,rain.x*.7+gust.y*.32); heart=smoothstep(.44,.6,gust.x); bolt=findBolts(off.xz,along); brim=smoothstep(.6,.96,r+(gust.y-.45)*.4)*smoothstep(1.08,.97,r);
  return (.02*heart+1.1*streak*streak*(.25+heart)+.55*brim*heart+9.*bolt)*smoothstep(1.08,.96,r)*(1.-smoothstep(.45,1.,along/uShape.x))*(1.+exp(-along*2.5));
}
/// Три стовпи довкола місця: спалахують по черзі, кожен дзвінко, а далі горять рівно.
float findTriad(vec3 off, float along){
  float dense=0., near=9.; streak=heart=brim=0.;
  for(int i=0;i<3;i++){
    float turn=atan(-uWay.z,-uWay.x)+float(i)*2.0944, late=age-float(i)*.6; float lit=mix(1.,smoothstep(0.,.26,late),FLOW); vec2 part=off.xz-vec2(cos(turn),sin(turn))*uPlace.w*.76; float wide=uPlace.w*.24*mix(1.,.5,along/uShape.x), r=length(part)/wide;
    near=min(near,(r-1.)*wide); if(r>1.||along<uShape.x*(1.-lit)) continue; vec2 grain=readNoise(vec3(part/wide*.34,along*.03-flow*.03+float(i)*.37));
    float ray=smoothstep(.4,.62,grain.x), ring=1.+2.4*exp(-max(late,0.)*3.6)*FLOW; streak=max(streak,ray); heart=max(heart,exp(-r*r*4.)*min(ring,2.)); brim=max(brim,smoothstep(.7,.95,r)); dense+=(.12+.85*ray*ray+.5*exp(-r*r*4.))*ring*smoothstep(1.,.82,r)*(1.+1.3*exp(-along*3.));
  }
  return dense>0.?dense*(1.-smoothstep(.45,1.,along/uShape.x)):-max(near,.05);
}
/// Світло біжить угору вздовж тіла хвилями: порожнє посередині, тож постать стоїть у ньому, а не за ним.
float findWell(vec3 off, float along){
  float up=along/uShape.x; if(up>open) return -.1; float wide=uPlace.w*(.8+.45*exp(-along*3.4)+.22*up*up), r=length(off)/wide; if(r>1.) return -max((r-1.)*wide,.04);
  vec2 dir=off.xz/max(length(off.xz),.01); vec2 lace=readNoise(vec3(turnBy(dir,flow*.35+along*.5)*.4,along*.16-flow*.5+uTimes.w)), fine=readNoise(vec3(dir*.95,along*.3-flow*.95));
  float run=.5+.5*sin(along*3.4-flow*5.+lace.y*6.); streak=smoothstep(.45,.6,lace.x*.55+fine.x*.45); heart=streak*run; brim=smoothstep(.45,.9,r); return (.02+2.1*streak*streak)*mix(1.,.25+1.6*run*run,FLOW)*smoothstep(.3,.72,r)*smoothstep(1.,.84,r)*(1.-smoothstep(.4,1.,up+(lace.y-.45)*.5))*(1.+1.4*exp(-along*4.));
}
/// Смуга сонця з долоні: вузька біля диска, ширшає й несе пил до першої перешкоди.
float findRay(vec3 o, vec3 off, float along){
  float stop=min(uShape.x,readReaches(uReach,uAxis.xyz).g+.3); if(along>stop*open) return -.2; float wide=uPlace.w*mix(.34,1.,smoothstep(0.,3.2,along)), r=length(off)/wide; if(r>1.) return -max((r-1.)*wide,.04); vec3 q=off/wide*uPlace.w;
  vec2 broad=readNoise(q*.45+uAxis.xyz*(along*.05-flow*.3)+uTimes.w), fine=readNoise(q*1.5+uAxis.xyz*(along*.028-flow*.2)), dust=readNoise(o*.42-uAxis.xyz*flow*.24);
  streak=smoothstep(.43,.64,broad.x*.45+fine.x*.55); heart=exp(-r*r*6.); brim=smoothstep(.6,.95,r);
  return (.05+1.5*streak*streak+1.8*heart)*(.45+1.1*smoothstep(.36,.66,dust.x))*smoothstep(1.,.5,r)*(1.+1.5*exp(-along*1.1))*(1.-smoothstep(stop-.6,stop,along));
}
float findLight(vec3 o){
  float along=dot(o,uAxis.xyz); if(along<-.1||along>uShape.x) return -.3; vec3 off=o-uAxis.xyz*along;
  if(uForm==1) return findStorm(off,along); if(uForm==2) return findTriad(off,along); if(uForm==3) return findWell(off,along); if(uForm==4) return findRay(o,off,along); return findBeam(o,off,along); }
float sampleBody(vec3 o){ float dense=findLight(o); return dense<=0.?dense:dense*(1.-gone); }
vec3 paintBody(vec3 o, float dense){
  if(uForm==1) return mix(mix(uEdge,uBody,heart*.6+streak*.4)*mix(1.,.8,brim),uCore,clamp(streak*.35+bolt*3.,0.,1.));
  if(uForm==4) return mix(mix(uEdge*1.1,uBody,.25+.6*streak),uCore,clamp(heart*.75+streak*streak*.25,0.,.85));
  /// Удар з неба спалахує сліпуче й осідає; золото й сині краї лишаються барвою, а не білиною.
  float white=clamp(streak*streak*.5+heart*.35,0.,.75)*(uForm==2?.35:1.-.6*uGlow); return mix(mix(uEdge,uBody,.35+.5*streak+.4*uGlow*(1.-brim)),uCore,white)*(1.+uGlow*(.5+2.5*exp(-age*4.)*FLOW)); }
const float THICK=.3, MOST_ON_BODY=1.;`;
