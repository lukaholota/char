import { MeshStandardMaterial, type Material } from "three";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, patchHeroMaterial } from "../hero/hero-shading";
import type { SharedUniforms } from "../world-material";

/// У розставленої моделі номер частини світу лежить у instanceColor; фігура частини не має, тож розтин і «небачене» веде сама гра.
const VERTEX_PART = /* glsl */ `
#ifdef USE_INSTANCING_COLOR
  vPart=int(instanceColor.x+.5);
  #define instanceColor vec3(1.)
#else
  vPart=-1;
#endif
#include <color_vertex>`;
const VERTEX_WORLD = /* glsl */ `#include <project_vertex>
#ifdef USE_INSTANCING
  mat4 toWorld=modelMatrix*instanceMatrix;
#else
  mat4 toWorld=modelMatrix;
#endif
  vWorld=(toWorld*vec4(transformed,1.)).xyz; vWorldNormal=normalize(mat3(toWorld)*objectNormal);`;
const READ_PART = /* glsl */ `vec4 part=vPart<0?vec4(1.,1e6,0.,1.):texelFetch(uParts,ivec2(vPart%64,vPart/64),0);
  if(vWorld.y>part.y) discard; if(part.x<1.&&part.x<=ditherNoise(gl_FragCoord.xy)+.002) discard;
#include <map_fragment>
${HERO_READ_LIGHT} float cavity=1.;`;
/// Метал лежить у тій самій текстурі, що й шорсткість: окремої вибірки для нього на high уже немає.
const READ_METAL = /* glsl */ `float metalnessFactor=metalness;
#ifdef USE_ROUGHNESSMAP
  metalnessFactor*=texelRoughness.b;
#endif
  float rained=uWet*smoothstep(.62,.95,open)*(1.-metalnessFactor); diffuseColor.rgb*=mix(1.,.62,rained*.85); roughnessFactor*=mix(1.,.55,rained);
  float snowed=uSnow*smoothstep(.55,.85,open)*smoothstep(.35,.75,vWorldNormal.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.94),snowed);`;
const PUT_HIGHLIGHT = /* glsl */ `outgoingLight+=vec3(1.,.66,.3)*part.z*(.05+.25*pow(max(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),0.),2.));
#include <opaque_fragment>`;

/// Тіло й волосся на одній картинці лишаються прозорими. Без запису глибини крізь щоку видно рот, а крізь штани — ноги. Скло глибини не пише: за ним зникло б тіло.
export function keepDepth(material: Material) {
  if (material.transparent && material.opacity >= 1) [material.depthWrite, material.forceSinglePass, material.alphaTest] = [true, true, Math.max(material.alphaTest, 0.02)];
}

/// Матеріал чужої моделі у світлі, тумані й негоді нашого світу. Програма одна на набір карт, а не на модель.
export function createModelMaterial(source: MeshStandardMaterial, shared: SharedUniforms): MeshStandardMaterial {
  const material = new MeshStandardMaterial().copy(source);
  keepDepth(material);
  /// Затінення щілин дає об'єм світу, а карт на high лишилось п'ять.
  [material.metalnessMap, material.aoMap] = [null, null];
  return patchHeroMaterial(material, "model", shared, {}, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${HERO_VERTEX_PARS} flat varying int vPart;`)
      .replace("#include <color_vertex>", VERTEX_PART)
      .replace("#include <project_vertex>", VERTEX_WORLD);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${HERO_FRAGMENT_PARS}\nuniform highp sampler2D uParts; uniform float uWet; uniform float uSnow; flat varying int vPart;`)
      .replace("#include <map_fragment>", READ_PART)
      .replace("#include <metalnessmap_fragment>", READ_METAL)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT.replaceAll("uHeroFill", "modelFill").replace("float skyReach", "float modelFill=vPart<0?uHeroFill:0.; float skyReach")}`)
      .replace("#include <opaque_fragment>", PUT_HIGHLIGHT)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
}
