import { type MeshStandardMaterial, type IUniform, type WebGLProgramParametersWithUniforms } from "three";
import { COMMON_PARS, HIDE_LAMPS, placeLampShadows, type SharedUniforms } from "../world-material";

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
  float skyReach=mix(uDeep,1.,open*open)*ambientReach*cavity; vec3 heroBounce=bounced.rgb*uLampBounce*ambientReach*cavity, heroAround=irradiance*RECIPROCAL_PI*skyReach+heroBounce;
  reflectedLight.indirectDiffuse*=skyReach; reflectedLight.indirectSpecular*=skyReach*mix(1.,.35,1.-open); reflectedLight.indirectDiffuse+=material.diffuseContribution*heroBounce;
  // Впритул до вогню пряме світло наближається до межі, а не вибілює обличчя. Сонце просто неба цю межу піднімає: його стримує витримка.
  float heroMost=.4, heroSoft=.22;
  #if NUM_DIR_LIGHTS > 0
  heroMost+=directionalLights[0].color.r*RECIPROCAL_PI*open*open*material.diffuseContribution.r;
  #endif
  float heroHot=max(max(reflectedLight.directDiffuse.r,max(reflectedLight.directDiffuse.g,reflectedLight.directDiffuse.b))-heroMost,0.); reflectedLight.directDiffuse*=(heroMost+heroHot/(1.+heroHot/heroSoft))/(heroMost+heroHot);
  // Підсвітка — частка світла, що вже є навколо, і добір до межі читання в темряві. Метал дифузного не має: йому лише відблиск по краях.
  vec3 heroShine=material.specularColorBlended*material.metalness, heroEye=normalize(cameraPosition-vWorld), heroSide=normalize(vWorldNormal), heroKey=normalize(heroEye*.6+vec3(0.,.8,0.)+normalize(cross(vec3(0.,1.,0.),heroEye)+vec3(1e-4))*.55);
  float heroEdge=pow(max(1.-abs(dot(heroSide,heroEye)),0.),2.5), heroShape=.2+.8*pow(clamp(dot(heroSide,heroKey)*.6+.4,0.,1.),1.5), heroGrey=max(dot(material.diffuseContribution+heroShine,vec3(.33)),.02), heroLeast=max(uHeroFill*.34,1e-4);
  float heroLit=max(dot(heroAround,vec3(.33))+dot(reflectedLight.directDiffuse+reflectedLight.directSpecular*material.metalness,vec3(.33))/heroGrey*.35,0.);
  vec3 heroLack=mix(vec3(1.),uAmbient/max(dot(uAmbient,vec3(.33)),1e-4),.35)*heroLeast*exp(-heroLit/heroLeast)*mix(.5,1.,cavity);
  float heroGain=.6+.3/sqrt(heroGrey), heroShare=uHeroFill>0.?.25:0.;
  float heroNear=dot(heroAround,vec3(.33)), heroShade=heroNear/max(heroNear+dot(reflectedLight.directDiffuse,vec3(.33))/heroGrey,1e-4), heroDark=(uHeroFill>0.?1.:0.)*(1.-material.metalness)*clamp(heroShade,0.,1.)*1.1;
  #ifdef HERO_SKIN
  float heroDeep=1.-smoothstep(.06,.2,heroGrey); heroGain+=.17/(heroGrey+.05)*heroDeep; heroLack+=heroAround*heroDeep*1.3*exp(-heroLit*heroLit/(heroLeast*heroLeast*4.));
  float heroFair=smoothstep(.2,.4,heroGrey); reflectedLight.indirectDiffuse*=1.-heroFair*.5*(1.-heroShape); heroShare=heroShare*(1.-heroFair)+heroDark*.4*(1.-smoothstep(.06,.3,heroGrey));
  #else
  heroShare+=heroDark*(1.-smoothstep(.06,.18,heroGrey));
  #endif
  reflectedLight.indirectDiffuse+=material.diffuseContribution*heroShape*(heroAround*heroShare+heroLack*heroGain);
  // Плавно за нахилом площини: відбите небо не має межі посеред кіраси.
  float heroUp=dot(normal,viewMatrix[1].xyz), heroSky=.3+.7*smoothstep(-1.,1.,heroUp); reflectedLight.indirectSpecular*=mix(1.,heroSky,material.metalness);
  reflectedLight.indirectSpecular+=heroShine*((heroAround*.5+heroLack)*(heroShape*.25+heroEdge*1.3)+heroLack*heroSky);`;
export const HERO_PUT_FOG = "gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWorld,cameraPosition,open);";

export type HeroUniforms = Record<string, IUniform>;

export function patchHeroMaterial(material: MeshStandardMaterial, key: string, shared: SharedUniforms, uniforms: HeroUniforms, patch: (shader: WebGLProgramParametersWithUniforms) => void) {
  material.customProgramCacheKey = () => `hero-${key}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, uniforms);
    patch(shader);
    placeLampShadows(shader);
    if (key === "skin" || key === "head" || key === "eye") shader.fragmentShader = `#define HERO_SKIN\n${shader.fragmentShader}`;
  };
  return material;
}
