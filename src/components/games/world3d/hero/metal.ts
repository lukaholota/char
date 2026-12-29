import { Color, Vector4 } from "three";

/// Металева шкіра механічних рас: обличчя, шия й руки зі швами між ланками.
export type HeroMetal = { color: string; height: number };

/// Потребує PELT_GLSL: точка тіла в позі скелета звідти. Повертає глибину шва 0…1.
export const METAL_GLSL = /* glsl */ `uniform vec4 uMetal;
float cutSeam(float away,float wide){ float soft=fwidth(away)+.0002; return smoothstep(wide+soft,wide-soft,away); }
float ringSeam(float along,float apart,float wide){ return cutSeam(abs(fract(along/apart)-.5)*apart,wide); }
float findBodySeams(){ vec3 at=vRest/uTall*1.78; return abs(at.x)>.2?ringSeam(abs(at.x),.052,.0011):ringSeam(at.y,.017,.0012); }
float farLine(vec2 at,vec2 from,vec2 to){ vec2 way=to-from, own=at-from; return length(own-way*clamp(dot(own,way)/dot(way,way),0.,1.)); }
float findMetalNeck(vec3 at){ return smoothstep(-.0006,.0006,.641+.5*clamp(.095-at.z,0.,.12)-at.y)*(1.-smoothstep(.068,.070,abs(at.x))*step(.660,at.y)); }
float findFaceSeams(vec3 at){ vec2 side=vec2(abs(at.x),at.y); float front=step(.0,at.z), away=farLine(side,vec2(.0275,.700),vec2(.0300,.640)); away=min(away,farLine(side,vec2(.0300,.690),vec2(.0560,.722))); away=min(away,farLine(side,vec2(.0560,.722),vec2(.0640,.800))); away=min(away,farLine(side,vec2(.0,.836),vec2(.0640,.800))); away=min(away,farLine(side,vec2(.0,.836),vec2(.0,.900))); return front*cutSeam(away,.00055); }
float findNeckSeams(vec3 at){ return ringSeam(at.y+.35*at.z,.0135,.0011); }`;

export const listMetalUniforms = (metal?: HeroMetal) => { const { r, g, b } = new Color(metal?.color ?? 0); return { uMetal: { value: new Vector4(r, g, b, metal ? 1 : 0) }, ...(metal ? { uTall: { value: metal.height } } : {}) }; };
