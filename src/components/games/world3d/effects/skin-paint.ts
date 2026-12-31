import { COMMON_PARS } from "../world-material";
import { GLOW_PARS } from "./scene-depth";

/// Речовина росте в просторі спокою, тож лежить на поверхні й рухається разом із нею, а не пливе по тілу.
export const SKIN_FRAGMENT = /* glsl */ `precision highp sampler3D; ${COMMON_PARS} uniform float uDaylight; ${GLOW_PARS}
uniform float uFloor,uHeight,uRise,uLeft; uniform vec3 uCore,uEdge,uDark,uBase; uniform vec4 uShape,uSkin; uniform sampler2D uCut; uniform sampler3D uNoise; varying vec3 vWorld,vOut,vRest; varying vec2 vCut; varying float vMetal;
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
void main(){
  if(texture2D(uCut,vCut).a<.5||(uSkin.x>.5&&vMetal<.5)) discard; vec3 at=vRest*uSkin.y; float up=clamp((vWorld.y-uFloor)/uHeight,0.,1.); vec2 broad=texture(uNoise,at*1.9+uSkin.z).rg, fine=texture(uNoise,at*6.3+uSkin.z).rg; float ragged=(broad.g-.5)*1.5+(fine.g-.5)*1.1, ring, inside;
  if(uShape.x<.5) inside=spreadIslands(at,up,ragged,ring);
  else { float grown=smoothstep(0.,.4,uRise-findWait(up,broad.r)); ring=grown;
    if(uShape.x<1.5){ vec2 thread=texture(uNoise,at*.9+uSkin.z*3.).rg; float way=min(abs(thread.r-.5),abs(broad.r-.5)*1.4); inside=grown*(.02+.09*uShape.z)-way-.03*(1.-grown); inside*=6.; }
    else inside=grown*1.3-.3-ragged*.35*(1.-grown)-(1.-uShape.z)*broad.r; }
  float cover=smoothstep(0.,.045,inside), brink=smoothstep(-.075,0.,inside)*(1.-smoothstep(.0,.085,inside)); if(max(cover,brink)<.01) discard;
  /// Кірка зʼїдена ямками: нормаль нахиляє той самий шум, з якого вони намальовані.
  vec3 n=normalize(vOut); if(dot(n,cameraPosition-vWorld)<0.) n=-n; float pit=texture(uNoise,at*9.+.37).g, step1=texture(uNoise,(at+vec3(.004,0.,0.))*9.+.37).g-pit, step2=texture(uNoise,(at+vec3(0.,.004,0.))*9.+.37).g-pit, step3=texture(uNoise,(at+vec3(0.,0.,.004))*9.+.37).g-pit; n=normalize(n-vec3(step1,step2,step3)*4.5);
  vec4 lit=readLight(vWorld+n*.2); vec3 air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.7*lit.a+lit.rgb*1.3; vec3 shade=air*(.4+.5*max(n.y,0.)+.35*max(dot(n,normalize(vec3(.55,.3,.45))),0.))+uFogSun*max(dot(n,uSunWay),0.)*lit.a;
  /// Від країв до середини: блідий наліт, руда кірка, темна виїдена яма.
  float eaten=smoothstep(.25,.75,ring+(fine.r-.5)*.7)*.8+smoothstep(.55,.35,pit)*.45; vec3 rust=mix(uBase,vec3(dot(uBase,vec3(.3,.6,.1))),.42)*1.05, crust=mix(rust,mix(uDark,rust,.22),clamp(eaten,0.,1.)); crust=mix(crust,mix(vec3(dot(uEdge,vec3(.33))),uEdge,.35)*.8,(1.-smoothstep(.02,.22,ring))*.6*smoothstep(.42,.62,broad.r)*step(uShape.x,.5)); crust*=.7+.6*fine.g;
  float alive=uShape.w*mix(.06,1.,1.-smoothstep(.75,1.,uRise)); vec3 glow=liftGlow(mix(uEdge,uCore,brink*brink*.5)*brink*brink*alive*.55); float left=smoothstep(0.,1.,uLeft); float solid=cover*left; gl_FragColor=vec4(crust*(shade+.015)*solid+glow*left,solid);
}`;
