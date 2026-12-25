import { type MeshStandardMaterial, type IUniform, type WebGLProgramParametersWithUniforms } from "three";
import { COMMON_PARS, HIDE_LAMPS, type SharedUniforms } from "../world-material";

/// Спільне світло світу для шкіри, очей і волосся: небо, лампи, вологість і туман ті самі, що в стін.
export const HERO_VERTEX_PARS = /* glsl */ `varying vec3 vWorld; varying vec3 vWorldNormal;`;
export const HERO_VERTEX_WORLD = /* glsl */ ` vWorld=(modelMatrix*vec4(transformed,1.)).xyz; vWorldNormal=normalize(mat3(modelMatrix)*objectNormal);`;
export const HERO_FRAGMENT_PARS = /* glsl */ `
varying vec3 vWorld; varying vec3 vWorldNormal; uniform float uHeroFill; ${COMMON_PARS}
mat3 findFrame(vec3 p, vec3 n, vec2 uv){ vec3 q0=dFdx(p), q1=dFdy(p); vec2 s0=dFdx(uv), s1=dFdy(uv); vec3 q1p=cross(q1,n), q0p=cross(n,q0); vec3 t=q1p*s0.x+q0p*s1.x, b=q1p*s0.y+q0p*s1.y; float scale=inversesqrt(max(max(dot(t,t),dot(b,b)),1e-20)); return mat3(t*scale,b*scale,n); }
vec4 findReach(vec3 p){ vec4 walled=texture(uOcclusion,clamp((p-uVolumeMin)/uVolumeSize,0.,1.)); return vec4(clamp(1.32-walled.r*1.55,.18,1.),1.-walled.gba); }`;
export const HERO_READ_LIGHT = /* glsl */ ` vec4 bounced=readLight(vWorld+vWorldNormal*.35); float open=bounced.a; vec4 reaches=findReach(vWorld+vWorldNormal*.35); float ambientReach=reaches.x; vec3 lampReach=reaches.yzw;${HIDE_LAMPS}
`;
export const HERO_PUT_LIGHT = /* glsl */ `
  float skyReach=mix(uDeep,1.,open*open)*ambientReach*cavity; reflectedLight.indirectDiffuse*=skyReach; reflectedLight.indirectSpecular*=skyReach*mix(1.,.35,1.-open);
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*bounced.rgb*uLampBounce*ambientReach*cavity;
  vec3 heroEye=normalize(cameraPosition-vWorld), heroSide=normalize(vWorldNormal); float heroEdge=pow(max(1.-abs(dot(heroSide,heroEye)),0.),2.5), heroShape=.25+.75*clamp(dot(heroSide,normalize(heroEye+vec3(0.,.7,0.))),0.,1.);
  // Впритул до вогню пряме світло наближається до межі, а не вибілює обличчя.
  float heroHot=max(max(reflectedLight.directDiffuse.r,max(reflectedLight.directDiffuse.g,reflectedLight.directDiffuse.b))-.4,0.); reflectedLight.directDiffuse*=(.4+heroHot/(1.+heroHot/.22))/(.4+heroHot);
  // Лише недобір до рівня читання: на світлі добавка тане, у темряві темне сукно піднімається сильніше за світле.
  float heroLit=dot(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse,vec3(.33))/max(dot(diffuseColor.rgb,vec3(.33)),.02); float heroLack=uHeroFill*uHeroFill/max(uHeroFill+heroLit,1e-4);
  reflectedLight.indirectDiffuse+=mix(vec3(1.),uAmbient/max(dot(uAmbient,vec3(.33)),1e-4),.35)*heroLack*mix(.5,1.,cavity)*((diffuseColor.rgb*.6+sqrt(diffuseColor.rgb)*.3)*heroShape+heroEdge*.05);`;
export const HERO_PUT_FOG = "gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWorld,cameraPosition,open);";

export type HeroUniforms = Record<string, IUniform>;

export function patchHeroMaterial(material: MeshStandardMaterial, key: string, shared: SharedUniforms, uniforms: HeroUniforms, patch: (shader: WebGLProgramParametersWithUniforms) => void) {
  material.customProgramCacheKey = () => `hero-${key}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, uniforms);
    patch(shader);
  };
  return material;
}
