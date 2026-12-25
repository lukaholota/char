import { Color, CustomBlending, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SkinnedMesh, type Object3D } from "three";
import type { EffectPalette } from "@/rules/world3d/spells/effect-steps";

const HAIR_HIDES_AT = 0.9;

/// Друга шкіра поверх фігури: пелена проходить знизу вгору, тіло під нею зникає, лишається тонкий контур.
/// Прозорість самих матеріалів героя не чіпаємо — вони спільні для всіх фігур.
export class VeilFigure {
  private readonly uniforms;
  private readonly material: ShaderMaterial;
  /// Меш фігури → його накладка; у волосся накладки немає.
  private readonly skins = new Map<Mesh, Mesh | null>();

  constructor(private readonly root: Object3D, floor: number, height: number, palette: EffectPalette) {
    this.uniforms = { uFloor: { value: floor }, uHeight: { value: height }, uRise: { value: 0 }, uLeft: { value: 1 }, uCore: { value: new Color(palette.core) }, uEdge: { value: new Color(palette.body) } };
    this.material = new ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    this.coverNew();
  }

  /// rise 0–1 — доки піднялася пелена, 1–2 — як вона тане; left — скільки контуру лишається.
  show(rise: number, left: number) {
    this.uniforms.uRise.value = rise;
    this.uniforms.uLeft.value = left;
    this.coverNew();
    this.skins.forEach((skin, part) => {
      if (rise < (skin ? 1 : HAIR_HIDES_AT)) part.layers.set(0);
      else part.layers.disableAll();
      if (skin) skin.visible = part.visible;
    });
  }

  /// Тіло знову видно, а готова програма відеокарти лишається для наступної пелени.
  lift() {
    this.skins.forEach((skin, part) => {
      part.layers.set(0);
      skin?.removeFromParent();
    });
    this.skins.clear();
  }

  dispose() {
    this.lift();
    this.material.dispose();
  }

  /// Ближче чи далі від камери фігура перевдягається в іншу деталізацію: нові меші теж під пелену.
  private coverNew() {
    this.root.traverse((part) => {
      if (!(part instanceof Mesh) || part.material === this.material || this.skins.has(part)) return;
      this.skins.set(part, part.geometry instanceof InstancedBufferGeometry ? null : this.copyBody(part));
    });
  }

  private copyBody(body: Mesh): Mesh {
    const copy = body instanceof SkinnedMesh ? new SkinnedMesh(body.geometry, this.material) : new Mesh(body.geometry, this.material);
    if (copy instanceof SkinnedMesh && body instanceof SkinnedMesh) {
      copy.bindMode = body.bindMode;
      copy.bind(body.skeleton, body.bindMatrix);
      copy.boundingSphere = body.boundingSphere;
    }
    Object.assign(copy, { matrixWorld: body.matrixWorld, matrixWorldAutoUpdate: false, matrixAutoUpdate: false, frustumCulled: false, renderOrder: 7 });
    body.parent!.add(copy);
    return copy;
  }
}

const VERTEX = /* glsl */ `#include <common>
#include <skinning_pars_vertex>
varying vec3 vWorld,vOut;
void main(){
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vOut=normalize(mat3(modelMatrix)*objectNormal); vec4 world=modelMatrix*vec4(transformed,1.); world.xyz+=vOut*.006; vWorld=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`;

const FRAGMENT = /* glsl */ `uniform float uFloor,uHeight,uRise,uLeft; uniform vec3 uCore,uEdge; varying vec3 vWorld,vOut;
void main(){
  float up=(vWorld.y-uFloor)/uHeight; float line=uRise*1.3-.1+sin(vWorld.x*13.+vWorld.z*17.)*.025; float covered=smoothstep(line+.03,line-.05,up); if(covered<.01) discard; float front=smoothstep(.13,0.,abs(up-line))*step(uRise,.999);
  float skim=pow(max(1.-abs(dot(normalize(vOut),normalize(cameraPosition-vWorld))),0.),2.4); float full=1.-smoothstep(.98,1.45,uRise);
  vec3 wave=sin(vWorld*vec3(19.,11.,17.)+vec3(vWorld.y*7.,uRise*9.+vWorld.x*5.,vWorld.x*9.)); float ripple=pow(1.-abs(wave.x+wave.y+wave.z)/3.,7.)*full;
  vec3 tone=mix(uEdge*.3,uEdge*.85,skim)*full+uCore*(front*1.1+skim*.55*uLeft+ripple*.34); gl_FragColor=vec4(tone*covered*uLeft,min(covered*(full*.96+skim*.3),1.)*uLeft); }`;
