import { Vector4 } from "three";

/// Драглисте тіло плазмоїда: товща темніша, край світлий, усередині пливуть смуги й бульбашки.
export type HeroSlime = { height: number };

/// Потребує PELT_GLSL: точка тіла в позі скелета й rollDice звідти. Прозорість удавана — крізь справжню було б видно порожній одяг.
export const SLIME_GLSL = /* glsl */ `uniform vec4 uSlime;
float findBubbles(vec3 at,float size){ vec3 cell=floor(at/size), dice=rollDice(cell); float reach=mix(.10,.27,dice.x), away=length(at/size-cell-.5-(dice-.5)*.42), soft=fwidth(away)+.03;
  return step(.62,dice.y)*smoothstep(.5,.2,soft)*smoothstep(reach+soft,reach*.2,away)*.55; }
float findCurrents(vec3 at){ vec3 bent=at*19.+1.5*sin(at.yzx*27.+vec3(.7,2.1,4.)); bent+=.9*sin(bent.zxy*1.7); return .5+.5*sin(bent.x+bent.y*.8+1.3*sin(bent.z)); }
/// facing: 1 — дивимось углиб, 0 — край.
vec3 dyeSlime(vec3 dye,float facing,vec3 view){
  vec3 at=vRest/uSlime.y*1.78, deep=at-vRestWay*.02+view*.02; float currents=findCurrents(deep), core=smoothstep(.25,.95,facing);
  dye*=dye/max(max(dye.r,dye.g),dye.b); vec3 body=mix(dye,dye*.10,core); body=mix(body,dye*1.7,pow(currents,4.)*.6); return body+(dye*2.4+.04)*(findBubbles(deep,.030)+findBubbles(at+view*.035+5.,.052)*.8); }
/// Світло, що пройшло крізь тіло: на краю й проти лампи драглі світяться самі.
vec3 passThrough(vec3 dye,float facing){ dye*=dye/max(max(dye.r,dye.g),dye.b); return dye*(.06+1.5*pow(1.-facing,2.2)); }`;

export const listSlimeUniforms = (slime?: HeroSlime) => ({ uSlime: { value: new Vector4(slime ? 1 : 0, slime?.height ?? 1, 0, 0) } });
