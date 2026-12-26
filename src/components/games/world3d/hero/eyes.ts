import { BufferAttribute, BufferGeometry, Color, Matrix3, MeshStandardMaterial, Vector3 } from "three";
import type { SharedUniforms } from "../world-material";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, HERO_VERTEX_WORLD, patchHeroMaterial } from "./hero-shading";

const RINGS = 26;
const SPOKES = 36;
/// Частка радіуса ока, яку займає райдужка: трохи більша за справжню, щоб погляд читався здалеку.
const IRIS = 0.53;
const CORNEA = 0.075;

export type Eyeball = { center: Vector3; radius: number };

/// lidSpots — поверхня навколо ока: від неї рахується тінь під повіками. share — частка повної густоти сітки: здалеку опуклості не видно.
export function buildEyes(balls: readonly Eyeball[], lidSpots: Float32Array, headBone: number, share = 1): BufferGeometry {
  const [rings, spokes] = [RINGS * share, SPOKES * share];
  const perEye = (rings + 1) * (spokes + 1);
  const arrays = { position: new Float32Array(perEye * 6), eyeAt: new Float32Array(perEye * 6), eyeCenter: new Float32Array(perEye * 6), eyeShade: new Float32Array(perEye * 2) };
  const index: number[] = [];
  balls.forEach((ball, eye) => {
    const lids = findSpotsNear(lidSpots, ball);
    for (let ring = 0; ring <= rings; ring += 1) for (let spoke = 0; spoke <= spokes; spoke += 1) {
      const at = eye * perEye + ring * (spokes + 1) + spoke;
      const way = findEyeWay(ring / rings, spoke / spokes);
      const spot = way.clone().multiplyScalar(ball.radius * (1 + findCornea(Math.hypot(way.x, way.y), way.z))).add(ball.center);
      spot.toArray(arrays.position, at * 3);
      way.toArray(arrays.eyeAt, at * 3);
      ball.center.toArray(arrays.eyeCenter, at * 3);
      arrays.eyeShade[at] = findNearest(lids, spot) / ball.radius;
      if (ring < rings && spoke < spokes) index.push(at, at + spokes + 1, at + 1, at + 1, at + spokes + 1, at + spokes + 2);
    }
  });
  const geometry = new BufferGeometry();
  const count = perEye * 2;
  geometry.setAttribute("position", new BufferAttribute(arrays.position, 3));
  geometry.setAttribute("eyeAt", new BufferAttribute(arrays.eyeAt, 3));
  geometry.setAttribute("eyeCenter", new BufferAttribute(arrays.eyeCenter, 3));
  geometry.setAttribute("eyeShade", new BufferAttribute(arrays.eyeShade, 1));
  geometry.setAttribute("skinIndex", new BufferAttribute(Uint8Array.from({ length: count * 4 }, (_, at) => (at % 4 ? 0 : headBone)), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(Float32Array.from({ length: count * 4 }, (_, at) => (at % 4 ? 0 : 1)), 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/// Полюс дивиться вперед: там найгустіша сітка, бо там райдужка.
function findEyeWay(ring: number, spoke: number): Vector3 {
  const turn = Math.PI * 0.62 * ring ** 1.25;
  const around = spoke * Math.PI * 2;
  return new Vector3(Math.sin(turn) * Math.cos(around), Math.sin(turn) * Math.sin(around), Math.cos(turn));
}

function findCornea(out: number, forward: number): number {
  const share = Math.max(0, 1 - out / (IRIS * 1.08));
  return forward > 0 ? CORNEA * share * share * (3 - 2 * share) : 0;
}

function findSpotsNear(spots: Float32Array, { center, radius }: Eyeball): Vector3[] {
  const near: Vector3[] = [];
  for (let spot = 0; spot < spots.length / 3; spot += 1) {
    const at = new Vector3(spots[spot * 3], spots[spot * 3 + 1], spots[spot * 3 + 2]);
    if (at.distanceTo(center) < radius * 1.5 && at.z > center.z) near.push(at);
  }
  return near;
}

const findNearest = (spots: readonly Vector3[], at: Vector3) => Math.sqrt(spots.reduce((least, spot) => Math.min(least, spot.distanceToSquared(at)), 1));

export type EyeColors = { iris: string; ring: string; sclera: string; glow: number; slit: number; pupil: number };

const VERTEX_PARS = /* glsl */ `${HERO_VERTEX_PARS} attribute vec3 eyeAt; attribute vec3 eyeCenter; attribute float eyeShade; uniform mat3 uGaze; varying vec3 vEyeAt; varying vec3 vEyeView; varying float vEyeShade;`;
const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS} varying vec3 vEyeAt; varying vec3 vEyeView; varying float vEyeShade; uniform vec3 uIris,uRing,uSclera; uniform float uGlow,uSlit,uPupil;
float hash21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float grain(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float ringGrain(float turn,float cells,float far){ float at=(turn/6.2831853+.5)*cells; float a=floor(at),f=fract(at); f=f*f*(3.-2.*f); return mix(grain(vec2(mod(a,cells)*7.3,far)),grain(vec2(mod(a+1.,cells)*7.3,far)),f); }`;
/// Райдужка лежить під рогівкою: зсув за напрямом погляду дає глибину без окремої геометрії.
const READ_EYE = /* glsl */ `${HERO_READ_LIGHT}
  vec3 at=normalize(vEyeAt); vec3 seen=normalize(vEyeView); float cavity=mix(.42,1.,smoothstep(.0,.34,vEyeShade));
  vec3 bent=refract(-seen,vec3(0.,0.,1.),1./1.33); vec2 iris=(at.xy+bent.xy/max(-bent.z,.35)*.17*smoothstep(${IRIS.toFixed(3)},.2,length(at.xy)))/${IRIS.toFixed(3)};
  float far=length(iris), turn=atan(iris.y,iris.x); float isIris=at.z>0.?1.-smoothstep(.93,1.03,far):0.;
  float fibres=ringGrain(turn,64.,far*3.+2.)*.55+ringGrain(turn,150.,far*5.)*.45; float collar=exp(-pow((far-.46-(fibres-.5)*.12)/.1,2.));
  vec3 color=mix(uIris*.8,uIris*2.1,fibres)*(1.+collar*.55); color=mix(color,uRing,smoothstep(.7,.98,far+(fibres-.5)*.14)*.86); color=mix(color,color*vec3(1.35,1.05,.7),collar*.35);
  vec2 hole=iris*vec2(mix(1.,3.4,uSlit),mix(1.,.55,uSlit)); float pupil=1.-smoothstep(uPupil-.035,uPupil+.035,length(hole)+(fibres-.5)*.03); color*=1.-pupil*.985; color*=mix(1.45,.62,smoothstep(-.85,.75,iris.y)); cavity*=mix(1.,.66,smoothstep(.0,.5,at.y));
  float vein=pow(1.-abs(grain(vec2(at.y*26.+grain(at.xy*11.)*3.,at.x*7.))*2.-1.),9.)*smoothstep(.55,.95,length(at.xy)); vec3 white=uSclera*mix(vec3(1.),vec3(.93,.62,.56),clamp(vein*.6+smoothstep(.6,1.,abs(at.x))*.32,0.,1.));
  diffuseColor.rgb=mix(white,color,isIris); float wetness=0.;`;

export function createEyeMaterial(shared: SharedUniforms, colors: EyeColors) {
  const linear = (hex: string) => ({ value: new Color(hex) });
  const uniforms = { uIris: linear(colors.iris), uRing: linear(colors.ring), uSclera: linear(colors.sclera), uGlow: { value: colors.glow }, uSlit: { value: colors.slit }, uPupil: { value: colors.pupil }, uGaze: { value: new Matrix3() } };
  const material = patchHeroMaterial(new MeshStandardMaterial({ roughness: 0.07 }), "eye", shared, uniforms, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal=uGaze*normal;")
      .replace("#include <begin_vertex>", "vec3 transformed=eyeCenter+uGaze*(position-eyeCenter); vEyeAt=eyeAt; vEyeShade=eyeShade;")
      .replace("#include <project_vertex>", `#include <project_vertex>\n${HERO_VERTEX_WORLD}
#ifdef USE_SKINNING
  mat3 turned=mat3(modelMatrix)*mat3(bindMatrixInverse*skinMatrix*bindMatrix)*uGaze;
#else
  mat3 turned=mat3(modelMatrix)*uGaze;
#endif
  vEyeView=transpose(turned)*(cameraPosition-vWorld);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <map_fragment>", READ_EYE)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=color*isIris*uGlow;")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT} reflectedLight.directDiffuse*=cavity;
#if NUM_DIR_LIGHTS > 0
  { vec3 back=reflect(-normalize(vViewPosition),normal); float facing=dot(back,directionalLights[0].direction); reflectedLight.directSpecular+=directionalLights[0].color*smoothstep(.968,.978,facing)*smoothstep(.1,.35,vEyeShade)*.32; }
#endif
  reflectedLight.directSpecular*=smoothstep(.05,.3,vEyeShade); reflectedLight.indirectSpecular*=mix(.25,1.,cavity);`)
      .replace("#include <fog_fragment>", HERO_PUT_FOG);
  });
  return { material, gaze: uniforms.uGaze.value };
}
