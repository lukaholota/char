import { BackSide, BoxGeometry, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector4, type Data3DTexture, type IUniform, type Vector3 } from "three";
import { COMMON_PARS, type SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";
import { findPlace, NOTHING_KEPT, paceMeshes, type Kept, type Pace } from "./held-life";
import { createBodiesUniform, READ_BODIES, writeBodies } from "./near-bodies";
import { COLOR_PARS, DEPTH_PARS, GLOW_PARS, type SceneDepth } from "./scene-depth";

type Uniforms = Record<string, IUniform>;
export type GroundPlace = { at: Vector3; meters: number; reach: number; bornAt: number; lasts: number; opens: number; seed: number };
export type GroundTools = { shared: SharedUniforms; clock: EffectClock; depth: SceneDepth; noise: Data3DTexture };

/// Те, що лежить на самій землі: коробка читає глибину кадру, тож малюнок іде за сходинками й камінням.
export class GroundLayer {
  readonly meshes: Mesh<BoxGeometry, ShaderMaterial>[];
  private readonly geometry = new BoxGeometry(2, 2, 2);
  owner = 0;
  kept: Kept = NOTHING_KEPT;
  private next = 0;

  constructor(capacity: number, { shared, clock, depth, noise }: GroundTools, fragment: string, createUniforms: () => Uniforms) {
    this.clock = clock;
    this.meshes = Array.from({ length: capacity }, () => {
      const mesh = new Mesh(this.geometry, new ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, side: BackSide, defines: depth.hasColor ? { SHOWN: 1 } : {}, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        uniforms: { ...shared, ...depth.uniforms, uNow: clock.now, uNoise: { value: noise }, uTimes: { value: new Vector4() }, uPlace: { value: new Vector4() }, uBodies: createBodiesUniform(), ...createUniforms() },
        vertexShader: "varying vec3 vWorld; void main(){ vWorld=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.); }",
        fragmentShader: `${GROUND_PARS}${fragment}`,
      }));
      return Object.assign(mesh, { frustumCulled: false, visible: false, renderOrder: 5 });
    });
  }

  private readonly clock: EffectClock;

  protected lay({ at, meters, reach, bornAt, lasts, opens, seed }: GroundPlace): Uniforms {
    const index = findPlace(this.meshes, this.next, this.kept);
    const mesh = this.meshes[index];
    this.next = (index + 1) % this.meshes.length;
    mesh.position.copy(at);
    mesh.scale.set(reach, Math.min(reach, TALLEST), reach);
    mesh.material.uniforms.uTimes.value.set(bornAt, lasts, opens, seed);
    mesh.material.uniforms.uPlace.value.set(at.x, at.y, at.z, meters);
    Object.assign(mesh.userData, { until: bornAt + lasts, owner: this.owner });
    mesh.visible = true;
    return mesh.material.uniforms;
  }

  /// Постаті, що стоять на знаку чи в калюжі, лишаються собою.
  coat(figures: Parameters<typeof writeBodies>[2]) {
    for (const mesh of this.meshes) if (mesh.visible) writeBodies(mesh.material.uniforms.uBodies.value, mesh.position, figures);
  }

  update() {
    for (const mesh of this.meshes) if (mesh.visible && mesh.userData.until < this.clock.now.value) mesh.visible = false;
  }

  pace(owner: number, pace: Pace) {
    paceMeshes(this.meshes, owner, pace);
  }

  erase(owner: number) {
    this.meshes.forEach((mesh) => { if (mesh.userData.owner === owner) mesh.visible = false; });
  }

  clear() {
    this.meshes.forEach((mesh) => { mesh.visible = false; });
  }

  dispose() {
    this.meshes.forEach((mesh) => mesh.material.dispose());
    this.geometry.dispose();
  }
}

/// На стільки метрів угору й униз від місця знак іще лягає на сходи.
const TALLEST = 0.9;
/// findGround дає місце на поверхні, його зсув від середини, нормаль і світло; усе, що поза коробкою, відкинуто.
const GROUND_PARS = /* glsl */ `${COMMON_PARS}${DEPTH_PARS}${COLOR_PARS} uniform float uDaylight,uNow; ${GLOW_PARS}${READ_BODIES}
/// Носок чобота лежить нижче, ніж пелена вже вважає тілом.
float findBoots(vec3 at){ float worn=findBody(at); for(int i=0;i<uBodies.length();i++){ vec3 way=at-uBodies[i].xyz; if(uBodies[i].w>0.) worn=max(worn,smoothstep(.3,.24,length(way.xz)/uBodies[i].w)*smoothstep(.015,.04,way.y)); } return worn; }
uniform highp sampler3D uNoise; uniform vec4 uTimes,uPlace; varying vec3 vWorld; vec3 p,o,normal,eye,air; vec4 lit; float age,life,away;
void findGround(float reach){
  age=uNow-uTimes.x; life=age/uTimes.y; vec3 ray=normalize(vWorld-cameraPosition); away=findSceneWay(ray); p=cameraPosition+ray*away; o=p-uPlace.xyz; eye=-ray;
  normal=cross(dFdx(p),dFdy(p)); float steep=length(normal); normal=steep>1e-9?normal/steep:vec3(0.,1.,0.); if(dot(normal,eye)<0.) normal=-normal;
  if(age<0.||life>=1.||max(abs(o.x),abs(o.z))>reach||abs(o.y)>${TALLEST}) discard;
  lit=readLight(p+vec3(0.,.3,0.)); air=uAmbient*.9*mix(.3,1.,lit.a)+uFogNear*.9*lit.a+lit.rgb*1.3+uFogSun*max(dot(normal,uSunWay),0.)*.8*lit.a;
}`;
