import { CustomBlending, Matrix4, Mesh, OneFactor, PlaneGeometry, ShaderMaterial, SrcAlphaFactor, Vector2, Vector3, Vector4, ZeroFactor, type CubeTexture, type Data3DTexture, type PerspectiveCamera } from "three";
import { isLightOn, type WorldDocument, type WorldRuntime } from "@/rules/world3d/nodes";
import { listLightSources } from "@/rules/world3d/pool-glows";
import { DEPTH_PARS, SceneDepth } from "../effects/scene-depth";
import { pickWallLayers } from "../lamp-choice";
import { LAMP_SPREAD } from "../lamps";
import { COMMON_PARS, type SharedUniforms } from "../world-material";

export const MAX_EYES = 3;
const MAX_LAMPS = 8;
/// shortcut: понад стільки ламп найдальші від очей видно лише за яскравістю; більше потребує текстури замість списку.
export const MAX_SHINING = 48;
/// Так сцена згасає з відстанню у своєму записі стін.
export const LAMP_WEIGHT = `power*pow(max(1.-away/(reach*${LAMP_SPREAD}),0.),2.4)`;
/// Правило міряє світло відстанню, а не яскравістю: остання третина кола лампи тьмяна, але видима.
/// Запис стін спільний для ламп шару, тож лампу видно, коли вільного світла шару (free) вистачає на її власне (weight).
export const LAMP_SHOWN = "smoothstep(.3,.6,free/max(weight,1e-5))*smoothstep(reach,reach*.95,away)";
/// Після води й диму, перед дощем: негода лишається відчутною й у невідомому.
const VEIL_ORDER = 36;

const VERTEX = /* glsl */ `uniform mat4 uUnproject; varying vec3 vRay;
void main(){ vec4 far=uUnproject*vec4(position.xy,1.,1.); vRay=far.xyz/far.w-cameraPosition; gl_Position=vec4(position.xy,0.,1.); }`;

const FRAGMENT = /* glsl */ `
#include <common>
${COMMON_PARS}
${DEPTH_PARS}
varying vec3 vRay;
uniform highp sampler3D uSeen; uniform samplerCube uEyeMaps[${MAX_EYES}]; uniform vec4 uEyes[${MAX_EYES}]; uniform float uFeet[${MAX_EYES}]; uniform int uEyeCount;
uniform vec4 uCarried[${MAX_LAMPS}]; uniform int uCarriedCount; uniform vec4 uShining[${MAX_SHINING}]; uniform vec2 uShiningKinds[${MAX_SHINING}]; uniform int uShiningCount; uniform float uSky; uniform float uPower; uniform float uTaps;
vec3 findPlace(vec2 step){ vec3 ray=normalize(vRay+dFdx(vRay)*step.x+dFdy(vRay)*step.y); vec3 ahead=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); return cameraPosition+ray*readSceneFar(gl_FragCoord.xy+step)/max(dot(ray,ahead),.05); }
vec3 pickSide(vec3 left,vec3 right){ return dot(left,left)<dot(right,right)?left:right; }
float readClear(samplerCube map, vec3 way, float far){ float stored=textureLod(map,way,0.).r; return stored<.001||stored>far-.1-far*.006?1.:0.; }
/// Кілька проб навколо напрямку: межа тіні мʼяка, а не сходинками.
float findClear(samplerCube map, vec3 eye, vec3 at, float turn){
  vec3 way=at-eye; float far=length(way); way/=max(far,.001); if(uTaps<2.) return readClear(map,way,far);
  vec3 side=normalize(cross(way,abs(way.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))), rise=cross(side,way); float sum=0.;
  for(int i=0;i<8;i++){ if(float(i)>=uTaps) break; float a=turn+float(i)*2.39996; sum+=readClear(map,way+(side*cos(a)+rise*sin(a))*sqrt((float(i)+.3)/uTaps)*.0095,far); }
  return sum/uTaps;
}
void main(){
  vec3 at=findPlace(vec2(0.)); float isSky=step(uSceneLens.y*.97,readSceneFar(gl_FragCoord.xy));
  vec3 across=pickSide(findPlace(vec2(1.,0.))-at,at-findPlace(vec2(-1.,0.))), up=pickSide(findPlace(vec2(0.,1.))-at,at-findPlace(vec2(0.,-1.)));
  vec3 normal=normalize(cross(across,up)); normal*=dot(normal,vRay)>0.?-1.:1.; vec3 near=at+normal*.16;
  float turn=6.2831*ditherNoise(gl_FragCoord.xy), clear=0., keen=0., own=0.;
  #define LOOK(I) if(I<uEyeCount){ vec3 eye=uEyes[I].xyz; vec2 side=at.xz-eye.xz; float mine=smoothstep(1.7,1.2,length(side))*step(uFeet[I]-.3,at.y)*step(at.y,eye.y+1.4); float c=uEyes[I].w<0.?mine:findClear(uEyeMaps[I],eye,near,turn); own=max(own,mine*c); clear=max(clear,c); keen=max(keen,c*smoothstep(uEyes[I].w+.2,uEyes[I].w-.6,distance(at,eye))*step(.1,uEyes[I].w)); }
  LOOK(0) LOOK(1) LOOK(2)
  vec4 light=readLight(near); float open=smoothstep(.03,.25,light.a), wide=smoothstep(.35,.7,light.a);
  float day=max(uSky-.5*(1.-wide),0.)*open; float lamp=uShiningCount<${MAX_SHINING}?0.:smoothstep(.008,.05,max(light.r,max(light.g,light.b)));
  vec3 beside=at+normal*.5; vec3 layers=vec3(0.);
  for(int i=0;i<uShiningCount;i++){ float reach=uShining[i].w, power=uShiningKinds[i].y, away=distance(beside,uShining[i].xyz); layers[int(uShiningKinds[i].x)]+=${LAMP_WEIGHT}; }
  layers*=1.-texture(uOcclusion,clamp((beside-uVolumeMin)/uVolumeSize,0.,1.)).gba;
  for(int i=0;i<uShiningCount;i++){ float reach=uShining[i].w, power=uShiningKinds[i].y, away=distance(beside,uShining[i].xyz), free=layers[int(uShiningKinds[i].x)], weight=${LAMP_WEIGHT}; away=distance(near,uShining[i].xyz); if(away<reach) lamp=max(lamp,${LAMP_SHOWN}); }
  for(int i=0;i<${MAX_LAMPS};i++) if(i<uCarriedCount) lamp=max(lamp,smoothstep(uCarried[i].w,uCarried[i].w*.8,distance(at,uCarried[i].xyz)));
  float lit=max(smoothstep(0.,.3,day),lamp), dark=1.-lit, seen=clear*max(max(lit,keen),own); if(isSky>.5) seen=max(uSky,.35);
  vec3 cell=(near-uVolumeMin)/uVolumeSize; float known=max(smoothstep(.25,.75,texture(uSeen,clamp(cell,0.,1.)).r),seen);
  /// Темний зір бачить форму там, де світло сцени її вже не показує.
  float shown=mix(1.,2.6,dark*max(keen,own)); float hidden=mix(.012,.3,known);
  vec3 tone=mix(vec3(.0012,.0014,.002),vec3(.0065,.008,.0115),known)*(1.-seen);
  gl_FragColor=vec4(tone*uPower,mix(1.,mix(hidden,shown,seen),uPower));
}`;

/// Засліплене око має відʼємну дальність темного зору: воно знає лише власну клітинку.
export const BLIND = -1;

export type ShiningLamp = { at: Vector3; reach: number; power: number; layer: number };

export function listShiningLayers({ nodes }: Pick<WorldDocument, "nodes">, runtime: WorldRuntime): ShiningLamp[] {
  const lights = listLightSources(nodes);
  const layers = pickWallLayers(lights);
  return lights.filter((light) => isLightOn(light, runtime)).map(({ id, at, reach, power }) => ({ at: new Vector3(...at).divideScalar(1000), reach: reach / 1000, power, layer: layers.get(id)! }));
}

/// Одна плівка на весь кадр: що очі бачать — лишається, бачене колись — приглушене, невідоме — темне.
export class SightVeil {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly depth = new SceneDepth();
  private readonly own;

  constructor(shared: SharedUniforms, taps: number) {
    this.own = {
      uUnproject: { value: new Matrix4() }, uSeen: { value: null as Data3DTexture | null }, uEyeMaps: { value: [] as CubeTexture[] }, uEyes: { value: Array.from({ length: MAX_EYES }, () => new Vector4()) },
      uFeet: { value: new Array<number>(MAX_EYES).fill(0) }, uEyeCount: { value: 0 }, uCarried: { value: Array.from({ length: MAX_LAMPS }, () => new Vector4()) }, uCarriedCount: { value: 0 }, uShining: { value: Array.from({ length: MAX_SHINING }, () => new Vector4()) }, uShiningKinds: { value: Array.from({ length: MAX_SHINING }, () => new Vector2()) }, uShiningCount: { value: 0 }, uSky: { value: 1 }, uPower: { value: 0 }, uTaps: { value: taps },
    };
    this.mesh = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...shared, ...this.depth.uniforms, ...this.own }, transparent: true, depthTest: false, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: SrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = VEIL_ORDER;
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => void this.own.uUnproject.value.multiplyMatrices(camera.matrixWorld, (camera as PerspectiveCamera).projectionMatrixInverse);
    this.setPower(0);
  }

  get power() {
    return this.own.uPower.value;
  }

  setPower(power: number) {
    this.own.uPower.value = power;
    this.mesh.visible = this.depth.mesh.visible = power > 0;
    if (power === 0) this.depth.clear();
  }

  setEyes(eyes: readonly { at: Vector3; feet: number; darkvision: number; map: CubeTexture }[]) {
    this.own.uEyeCount.value = eyes.length;
    this.own.uEyeMaps.value = Array.from({ length: MAX_EYES }, (_, index) => (eyes[index] ?? eyes[0]).map);
    eyes.forEach(({ at, feet, darkvision }, index) => {
      this.own.uEyes.value[index].set(at.x, at.y, at.z, darkvision);
      this.own.uFeet.value[index] = feet;
    });
  }

  setLight(sky: number, carried: readonly { at: Vector3; reach: number }[]) {
    this.own.uSky.value = sky;
    this.own.uCarriedCount.value = Math.min(MAX_LAMPS, carried.length);
    carried.slice(0, MAX_LAMPS).forEach(({ at, reach }, index) => this.own.uCarried.value[index].set(at.x, at.y, at.z, reach));
  }

  setShining(lamps: readonly ShiningLamp[], eye: Vector3) {
    const near = lamps.length > MAX_SHINING ? [...lamps].sort((a, b) => a.at.distanceTo(eye) - a.reach - b.at.distanceTo(eye) + b.reach).slice(0, MAX_SHINING) : lamps;
    this.own.uShiningCount.value = near.length;
    near.forEach(({ at, reach, power, layer }, index) => {
      this.own.uShining.value[index].set(at.x, at.y, at.z, reach);
      this.own.uShiningKinds.value[index].set(layer, power);
    });
  }

  setSeen(texture: Data3DTexture) {
    this.own.uSeen.value = texture;
  }

  dispose() {
    this.depth.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
