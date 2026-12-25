import { Color, DataTexture, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, RGBAFormat, RGBADepthPacking, Sphere, Vector2, Vector3, BufferAttribute, type Material, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import type { SharedUniforms } from "../world-material";
import { HERO_FRAGMENT_PARS, HERO_PUT_FOG, HERO_PUT_LIGHT, HERO_READ_LIGHT, HERO_VERTEX_PARS, patchHeroMaterial } from "./hero-shading";

/// spots — точки всіх волосин підряд: xyz і відкритість небу; whole — скільки волосин у повній зачісці.
export type Strands = { spots: DataTexture; seeds: Float32Array | Uint8Array; count: number; points: number; whole: number };
/// share — яка частка повної зачіски малюється; joints — скільки точок має стрічка здалеку.
export type StrandDetail = { share: number; joints?: number };
/// thins — наскільки повільно волосини зникають, коли стають вужчими за піксель; solid — непрозорість решти відносно справжньої; loose — на скільки метрів волосина вибивається з пасма; fades — з якої частки пікселя коротка щетина лишається самій текстурі шкіри.
export type StrandLook = { root: string; tip: string; width: number; taper: number; gloss: number; spread: number; thins: number; solid: number; loose?: number; fades?: number };
/// Голова й груди рухаються окремо: нижня частина довгого волосся лягає на плечі.
export type StrandPlace = { head: Matrix4; chest: Matrix4 };

const TEXTURE_WIDTH = 2000;

const PLACE_STRAND = /* glsl */ `
uniform highp sampler2D uSpots; uniform float uPoints,uWidth,uTaper,uThins,uSolid,uLoose,uFades; uniform vec2 uScreen; uniform mat4 uHead,uChest; attribute vec2 seeds;
varying vec4 vHair; varying vec3 vWayView; varying float vAcross;
vec4 readSpot(float at){ int spot=int(float(gl_InstanceID)*uPoints+at+.5); vec4 found=texelFetch(uSpots,ivec2(spot%${TEXTURE_WIDTH},spot/${TEXTURE_WIDTH}),0);
  float along=at/(uPoints-1.); vec3 turn=vec3(seeds.x*6.28,seeds.x*41.,seeds.x*97.)+vec3(3.1,2.3,2.7)*along; found.xyz+=sin(turn)*uLoose*smoothstep(.08,.9,along)*(.35+1.3*fract(seeds.x*23.7)); return found; }
vec3 place(vec3 p){ float low=smoothstep(.66,.56,p.y); return mix((uHead*vec4(p,1.)).xyz,(uChest*vec4(p,1.)).xyz,low); }`;
const PUT_STRAND = /* glsl */ `
  float at=floor(position.y*(uPoints-1.)+.5); vec4 spot=readSpot(at); vec3 here=place(spot.xyz), before=place(readSpot(max(at-1.,0.)).xyz), after=place(readSpot(min(at+1.,uPoints-1.)).xyz);
  vec4 seen=viewMatrix*modelMatrix*vec4(here,1.); vec3 way=normalize(mat3(viewMatrix)*mat3(modelMatrix)*(after-before));
  bool isNear=isPerspectiveMatrix(projectionMatrix); vec3 eye=isNear?normalize(-seen.xyz):vec3(0.,0.,1.); vec3 aside=normalize(cross(way,eye));
  float pixel=(isNear?-seen.z:1.)*2./(projectionMatrix[1][1]*uScreen.y);
  float real=uWidth*mix(1.,uTaper,smoothstep(.35,1.,position.y))*(.7+seeds.x*.6); float drawn=max(real,pixel*.95); float fill=real/drawn, kept=clamp(fill*uThins,0.,1.); if(fract(seeds.x*7.13+seeds.y*3.7)>kept) drawn=0.;
  seen.xyz+=aside*position.x*drawn; vHair=vec4(spot.a,position.y,seeds); vWayView=way; vAcross=position.x*2.;`;

const FRAGMENT_PARS = /* glsl */ `${HERO_FRAGMENT_PARS}
uniform vec3 uRoot,uTip; uniform float uLoose,uGloss,uSpread; varying vec4 vHair; varying vec3 vWayView; varying float vAcross; varying float vCover; varying vec3 vRound;
vec3 strandWay, hue; float strandShade;`;

/// Три шляхи світла у волосині: білий відблиск, пофарбований відблиск зсередини й світло наскрізь.
const STRAND_LIGHT = /* glsl */ `
#undef RE_Direct
#define RE_Direct RE_Direct_Strand
float lobe(float x,float width){ return exp(-x*x/(2.*width*width))/(width*2.5066); }
void RE_Direct_Strand(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  float sinL=clamp(dot(strandWay,light.direction),-1.,1.), sinV=clamp(dot(strandWay,v),-1.,1.); float tilt=asin(sinL)+asin(sinV); float cosL=sqrt(max(0.,1.-sinL*sinL));
  vec3 flatL=normalize(light.direction-strandWay*sinL), flatV=normalize(v-strandWay*sinV); float turn=dot(flatL,flatV); float half_=sqrt(clamp(.5+.5*turn,0.,1.));
  float jitter=(vHair.z-.5)*.12; float face=clamp((dot(vRound,light.direction)+.45)/1.45,0.,1.); float reach=face*strandShade;
  float white=lobe(tilt+.10+jitter,.11)*half_*.25; float dyed=lobe(tilt-.14+jitter,.20)*exp(-1.6*(1.-turn)*.9)*.9; float through=lobe(tilt+.02,.24)*exp(-3.2*(1.+turn));
  reflectedLight.directSpecular+=light.color*cosL*uGloss*(white*.055*reach+pow(hue,vec3(1.15))*dyed*.42*reach+sqrt(hue)*hue*through*1.5*strandShade);
  reflectedLight.directDiffuse+=light.color*hue*RECIPROCAL_PI*(.35+.65*cosL)*mix(face,1.,.08)*strandShade*1.05;
}`;

const READ_STRAND = /* glsl */ `${HERO_READ_LIGHT}
  strandWay=normalize(vWayView); float cover=vCover*(uLoose>0.?smoothstep(.0,.07,vHair.y-.13*fract(vHair.z*13.7+vHair.w*5.1)*fract(vHair.z*31.3)):1.);
  float grit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+vHair.z*97.3+vHair.w*31.7); diffuseColor.a=uLoose>0.?floor(cover*4.+grit)*.25:cover; if(diffuseColor.a<.004) discard;
  hue=mix(uRoot,uTip,smoothstep(.05,.95,vHair.y+(vHair.w-.5)*.5)); hue*=mix(vec3(1.),mix(vec3(.62,.58,.56),vec3(1.42,1.36,1.24),vHair.w),uSpread)*mix(.78,1.22,vHair.z);
  strandShade=mix(.26,1.,smoothstep(0.02,.75,vHair.x)); float cavity=strandShade; diffuseColor.rgb=hue; float wetness=uWet*smoothstep(.62,.95,open);`;

export function buildStrands(shared: SharedUniforms, strands: Strands, look: StrandLook, place: StrandPlace, bounds: Sphere, { share, joints = strands.points }: StrandDetail = { share: 1 }) {
  const drawn = Math.min(strands.count, Math.round(strands.whole * share));
  const geometry = buildRibbon(strands, drawn, Math.min(joints, strands.points), bounds);
  const screen = new Vector2(1, 1);
  const uniforms = {
    uSpots: { value: strands.spots }, uPoints: { value: strands.points }, uWidth: { value: look.width * Math.sqrt(strands.whole / drawn) }, uTaper: { value: look.taper }, uThins: { value: look.thins }, uSolid: { value: look.solid }, uLoose: { value: look.loose ?? 0 }, uFades: { value: look.fades ?? 0 }, uScreen: { value: screen }, uHead: { value: place.head }, uChest: { value: place.chest },
    uRoot: { value: new Color(look.root) }, uTip: { value: new Color(look.tip) }, uGloss: { value: look.gloss }, uSpread: { value: look.spread },
  };
  // Брови й щетина лежать на шкірі тонким шаром, тож їх можна просто змішати; у зачісці волосини перекривають одна одну.
  const layer = look.loose ? { alphaToCoverage: true } : { transparent: true, depthWrite: false };
  const material = patchHeroMaterial(new MeshStandardMaterial({ ...layer, side: 2, roughness: 0.6 }), look.loose ? "strand" : "short-strand", shared, uniforms, patchStrand);
  const mesh = new Mesh(geometry, material);
  const shadowScreen = new Vector2(1, 1);
  const shadows = [new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: 2 }), new MeshDistanceMaterial({ side: 2 })].map((shadow) => patchShadow(shadow, { ...uniforms, uScreen: { value: shadowScreen } }));
  [mesh.customDepthMaterial, mesh.customDistanceMaterial] = shadows;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.onBeforeRender = (renderer) => readScreen(renderer, screen);
  mesh.onBeforeShadow = (renderer) => readScreen(renderer, shadowScreen);
  return { mesh, dispose: () => [geometry, material, ...shadows].forEach((part) => part.dispose()) };
}

function readScreen(renderer: WebGLRenderer, into: Vector2) {
  const target = renderer.getRenderTarget();
  if (target) into.set(target.width, target.height);
  else renderer.getDrawingBufferSize(into);
}

export function paintStrandSpots(spots: Float32Array): DataTexture {
  const height = Math.ceil(spots.length / 4 / TEXTURE_WIDTH);
  const values = new Float32Array(TEXTURE_WIDTH * height * 4);
  values.set(spots);
  const texture = new DataTexture(values, TEXTURE_WIDTH, height, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}

/// Волосини перемішані випадково, тож перша частка завжди рівномірно покриває голову.
function buildRibbon({ seeds }: Strands, count: number, points: number, bounds: Sphere): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  const corners = Array.from({ length: points * 2 }, (_, at) => [at % 2 ? 0.5 : -0.5, Math.floor(at / 2) / (points - 1), 0]).flat();
  const index = Array.from({ length: points - 1 }, (_, at) => [0, 1, 2, 2, 1, 3].map((corner) => corner + at * 2)).flat();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(corners.map((_, at) => (at % 3 === 2 ? 1 : 0))), 3));
  geometry.setAttribute("seeds", new InstancedBufferAttribute(seeds, 2, seeds instanceof Uint8Array));
  geometry.setIndex(index);
  geometry.instanceCount = count;
  geometry.boundingSphere = bounds;
  return geometry;
}

function patchStrand(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${HERO_VERTEX_PARS}${PLACE_STRAND} varying float vCover; varying vec3 vRound;`)
    .replace("#include <begin_vertex>", `vec3 transformed=vec3(0.); ${PUT_STRAND} vCover=clamp(fill/max(kept,.001)*uSolid,0.,1.)*(uFades>0.?smoothstep(uFades*.5,uFades,fill):1.); vWorld=(modelMatrix*vec4(here,1.)).xyz;
  vec3 middle=place(vec3(0.,min(spot.y,.80)+.01,.035)); vRound=normalize(mat3(viewMatrix)*mat3(modelMatrix)*(here-middle)); vWorldNormal=normalize(mat3(modelMatrix)*(here-middle));`)
    .replace("#include <project_vertex>", "vec4 mvPosition=seen; gl_Position=projectionMatrix*mvPosition;")
    .replace("#include <worldpos_vertex>", "vec4 worldPosition=vec4(vWorld,1.);")
    .replace("#include <defaultnormal_vertex>", "#include <defaultnormal_vertex>\n transformedNormal=vec3(0.,0.,1.);");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\nuniform float uWet;\n${FRAGMENT_PARS}`)
    .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STRAND_LIGHT}`)
    .replace("#include <map_fragment>", READ_STRAND)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.6,.42,wetness);")
    .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vRound); vec3 nonPerturbedNormal=normal; float faceDirection=1.;")
    .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor=vec3(.02);material.specularColorBlended=vec3(.02);")
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${HERO_PUT_LIGHT}`)
    .replace("#include <fog_fragment>", HERO_PUT_FOG);
}

/// Сонце пише в тінь глибину, точкова лампа — відстань; без власного матеріалу для обох у тінь лягає непоставлена стрічка.
function patchShadow(material: Material, uniforms: Record<string, { value: unknown }>): Material {
  material.customProgramCacheKey = () => "strand-shadow";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${PLACE_STRAND}`)
      .replace("#include <begin_vertex>", `vec3 transformed=vec3(0.); ${PUT_STRAND}`)
      .replace("#include <project_vertex>", "vec4 mvPosition=seen; gl_Position=projectionMatrix*mvPosition;")
      .replace("#include <worldpos_vertex>", "vec4 worldPosition=modelMatrix*vec4(here,1.);");
  };
  return material;
}

export const STRAND_BOUNDS = new Sphere(new Vector3(0, 1.62, 0.02), 0.42);
