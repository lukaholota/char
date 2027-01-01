import { Color, CustomBlending, DataTexture, InstancedBufferGeometry, MathUtils, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SkinnedMesh, Texture, Vector3, Vector4, type IUniform, type MeshStandardMaterial, type Object3D } from "three";
import type { EffectPalette, SkinStep, VeilStep } from "@/rules/world3d/spells/effect-steps";
import { COSTUME_KINDS } from "../hero/costume-material";
import type { HairTone } from "../hero/strand-hair";
import { SKIN_FRAGMENT } from "./skin-paint";

const HAIR_HIDES_AT = 0.9;
const METALS = ["brass", "steel", "mail"].map((kind) => COSTUME_KINDS.indexOf(kind as (typeof COSTUME_KINDS)[number]));
/// Порядок збігається з номерами у skin-paint.ts.
const PAINTS = ["rust", "veins", "skin", "stone", "bark", "metal", "sores", "blindfold", "scales", "aged", "flush"] as const;
const COURSES: readonly SkinStep["course"][] = ["spots", "up", "down", "hand"];
export type SkinChange = { step: Pick<SkinStep, "pattern" | "matter" | "course" | "on" | "cover" | "glow">; seed: number; isCalm: boolean; uniforms: Record<string, IUniform> };
/// Волосся накладки не має, тож від старості сивіє сама його барва.
const HAIR_GREYS = 0.6;
const COATS: readonly VeilStep["coat"][] = ["hot", "rime"];

/// Друга шкіра поверх фігури: пелена проходить знизу вгору, тіло під нею зникає, лишається тонкий контур.
/// Прозорість самих матеріалів героя не чіпаємо — вони спільні для всіх фігур.
export class VeilFigure {
  private readonly uniforms;
  private readonly whole = paintWhitePixel();
  private readonly material: ShaderMaterial;
  /// Постать із картинки закінчується там, де закінчується малюнок, тож і накладка вирізана ним.
  private readonly cutouts = new Map<Texture, ShaderMaterial>();
  /// Меш фігури → його накладка; у волосся накладки немає.
  private readonly skins = new Map<Mesh, Mesh | null>();

  constructor(private readonly root: Object3D, floor: number, height: number, palette: EffectPalette, coat?: VeilStep["coat"], private readonly change?: SkinChange) {
    this.uniforms = { uFloor: { value: floor }, uHeight: { value: height }, uRise: { value: 0 }, uLeft: { value: 1 }, uCoat: { value: coat ? COATS.indexOf(coat) + 1 : 0 }, uCore: { value: new Color(palette.core) }, uEdge: { value: new Color(palette.body) }, ...(change ? this.listSkinUniforms(change, height, palette) : {}) };
    this.material = this.buildMaterial(this.whole);
    this.coverNew();
  }

  private listSkinUniforms({ step, seed, isCalm, uniforms }: SkinChange, height: number, palette: EffectPalette) {
    const bodies: Mesh[] = [];
    this.root.traverse((part) => { if (part instanceof Mesh && part.visible) bodies.push(part); });
    const isMetal = step.on === "metal" && bodies.some(hasMetal);
    const tallest = Math.max(...bodies.filter((body) => body instanceof SkinnedMesh).map(measureHeight), 0);
    const scale = step.on === "weapon" || !tallest ? 1 : height / tallest;
    return {
      ...uniforms, uEyes: { value: findEyes(bodies, height, scale) }, uShape: { value: new Vector4(PAINTS.indexOf(findPaint(step)), COURSES.indexOf(step.course), step.cover, step.glow) },
      /// Моделі бестіарію виліплені не в метрах: візерунок міряється зростом постаті.
      uSkin: { value: new Vector4(isMetal ? 1 : 0, scale, seed, isCalm ? 0 : 1) }, uDark: { value: new Color(palette.dark) }, uBase: { value: new Color(palette.edge) },
    };
  }

  private buildMaterial(cut: Texture): ShaderMaterial {
    return new ShaderMaterial({ uniforms: { ...this.uniforms, uCut: { value: cut } }, vertexShader: VEIL_VERTEX, fragmentShader: this.change ? SKIN_FRAGMENT : FRAGMENT, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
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

  /// Тіло лишається собою, а жар чи іній розходиться по ньому від грудей: spread і left 0–1.
  wear(spread: number, left: number) {
    this.uniforms.uRise.value = spread;
    this.uniforms.uLeft.value = left;
    this.coverNew();
    this.skins.forEach((skin, part) => { if (skin) skin.visible = part.visible; });
    if (this.change?.step.matter === "aged") this.fadeHair(HAIR_GREYS * spread * left);
  }

  private fadeHair(share: number) {
    this.skins.forEach((_, part) => (part.userData.tones as HairTone[] | undefined)?.forEach(({ now, own }) => now.copy(own).lerp(this.uniforms.uCore.value, share)));
  }

  /// Тіло знову видно, а готова програма відеокарти лишається для наступної пелени.
  lift() {
    if (this.change?.step.matter === "aged") this.fadeHair(0);
    this.skins.forEach((skin, part) => {
      part.layers.set(0);
      skin?.removeFromParent();
    });
    this.skins.clear();
  }

  dispose() {
    this.lift();
    this.material.dispose();
    this.cutouts.forEach((material) => material.dispose());
    this.whole.dispose();
  }

  /// Ближче чи далі від камери фігура перевдягається в іншу деталізацію: нові меші теж під пелену.
  private coverNew() {
    this.root.traverse((part) => {
      if (!(part instanceof Mesh) || isOverlay(part) || this.skins.has(part)) return;
      this.skins.set(part, part.geometry instanceof InstancedBufferGeometry || !this.isChanged(part) ? null : copyBody(part, this.findMaterial(part), 7));
    });
  }

  /// Зброя — окремі суцільні меші, а тіло й одяг тримає скелет. Фігурка без скелета — теж тіло.
  private isChanged(part: Mesh): boolean {
    if (!this.change) return true;
    const { on } = this.change.step;
    if (on === "weapon") return !(part instanceof SkinnedMesh);
    if (on === "skin" || on === "clothes") return this.isBare(part) === (on === "skin") && (part instanceof SkinnedMesh || !this.hasSkeleton());
    return part instanceof SkinnedMesh || !this.hasSkeleton();
  }

  /// Одяг героя знає, з чого кожен його клапоть (`kind`), а голова, очі й руки — окремі меші без цього. Де голої шкіри окремо немає, нею вважаємо все тіло.
  private isBare(part: Mesh): boolean {
    let hasBareParts = false;
    this.root.traverse((one) => { hasBareParts ||= one instanceof SkinnedMesh && !isOverlay(one) && !one.geometry.getAttribute("kind"); });
    return !hasBareParts || !part.geometry.getAttribute("kind");
  }

  private hasSkeleton(): boolean {
    let isFound = false;
    this.root.traverse((part) => { isFound ||= part instanceof SkinnedMesh; });
    return isFound;
  }

  private findMaterial({ material }: Mesh): ShaderMaterial {
    const { map, alphaTest } = material as MeshStandardMaterial;
    if (!map || !alphaTest) return this.material;
    const cutout = this.cutouts.get(map) ?? this.buildMaterial(map);
    this.cutouts.set(map, cutout);
    return cutout;
  }
}

export const isOverlay = ({ material }: Mesh) => material instanceof ShaderMaterial && "uCut" in material.uniforms;

/// Накладка ділить із тілом форму, скелет і місце; відрізняється лише фарбою.
export function copyBody(body: Mesh, material: ShaderMaterial, renderOrder: number): Mesh {
  const copy = body instanceof SkinnedMesh ? new SkinnedMesh(body.geometry, material) : new Mesh(body.geometry, material);
  if (copy instanceof SkinnedMesh && body instanceof SkinnedMesh) {
    copy.bindMode = body.bindMode;
    copy.bind(body.skeleton, body.bindMatrix);
    copy.boundingSphere = body.boundingSphere;
  }
  Object.assign(copy, { matrixWorld: body.matrixWorld, matrixWorldAutoUpdate: false, matrixAutoUpdate: false, frustumCulled: false, renderOrder });
  body.parent!.add(copy);
  return copy;
}

/// Для тіл без вирізу: білий піксель нічого не відкидає, а порожня текстура three прозора.
export const paintWhitePixel = () => Object.assign(new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), { needsUpdate: true });

const findPaint = ({ pattern, matter, on }: SkinChange["step"]): (typeof PAINTS)[number] => pattern === "whole" ? matter ?? "skin" : pattern === "veins" || pattern === "blindfold" || pattern === "scales" ? pattern : on === "metal" || on === "weapon" ? "rust" : "sores";
const hasMetal = ({ geometry }: Mesh) => {
  const kinds = geometry.getAttribute("kind");
  return Boolean(kinds) && Array.prototype.some.call(kinds.array, (kind: number) => METALS.includes(kind));
};
const USUAL_EYES = { high: 0.93, ahead: 0.09, apart: 0.032 };
/// Висота очей, їхній винос уперед і розмір голови проти людської, у метрах спокою.
function findEyes(bodies: readonly Mesh[], height: number, scale: number): Vector3 {
  const center = bodies.map(({ geometry }) => geometry.getAttribute("eyeCenter")).find(Boolean);
  if (!center) return new Vector3(height * USUAL_EYES.high, USUAL_EYES.ahead, 1);
  return new Vector3(center.getY(0) * scale, center.getZ(0) * scale, MathUtils.clamp((Math.abs(center.getX(0)) * scale) / USUAL_EYES.apart, 0.8, 1.6));
}
function measureHeight({ geometry }: Mesh): number {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox!.max.y - geometry.boundingBox!.min.y;
}

export const VEIL_VERTEX = /* glsl */ `#include <common>
#include <skinning_pars_vertex>
attribute float kind; varying vec3 vWorld,vOut,vRest; varying vec2 vCut; varying float vMetal;
void main(){ vCut=uv; vRest=position; vMetal=${METALS.map((kind) => `(abs(kind-${kind}.)<.5)`).join("||")}?1.:0.;
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vOut=normalize(mat3(modelMatrix)*objectNormal); vec4 world=modelMatrix*vec4(transformed,1.); world.xyz+=vOut*.006; vWorld=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`;

const FRAGMENT = /* glsl */ `uniform float uFloor,uHeight,uRise,uLeft,uCoat; uniform vec3 uCore,uEdge; uniform sampler2D uCut; varying vec3 vWorld,vOut; varying vec2 vCut;
void main(){ if(texture2D(uCut,vCut).a<.5) discard;
  if(uCoat>.5){
    float rim=1.-abs(dot(normalize(vOut),normalize(cameraPosition-vWorld))); float away=abs((vWorld.y-uFloor)/uHeight-.62); float spread=1.-smoothstep(uRise*.8-.2,uRise*.8,away);
    vec3 at=vWorld*(uCoat<1.5?17.:31.); float blot=(sin(at.x+sin(at.y*.7)*1.7)+sin(at.y*.8+sin(at.z*.9)*1.9)+sin(at.z+sin(at.x*.6)*1.6))/6.+.5;
    if(uCoat<1.5){ float up=(vWorld.y-uFloor)/uHeight; float heat=spread*smoothstep(.42,.86,blot+.2*rim)*smoothstep(.84,.76,up)*uLeft; gl_FragColor=vec4(mix(uEdge,uCore,heat*heat*.55)*heat*1.7,heat*.72); return; }
    float rime=spread*smoothstep(.5,.82,blot+.25*rim+.3*max(vOut.y,0.))*uLeft; gl_FragColor=vec4(mix(uEdge,uCore,.6)*(.26+.3*rim)*rime,rime*.5); return; }
  float up=(vWorld.y-uFloor)/uHeight; float line=uRise*1.3-.1+sin(vWorld.x*13.+vWorld.z*17.)*.025; float covered=smoothstep(line+.03,line-.05,up); if(covered<.01) discard; float front=smoothstep(.13,0.,abs(up-line))*step(uRise,.999);
  float skim=pow(max(1.-abs(dot(normalize(vOut),normalize(cameraPosition-vWorld))),0.),2.4); float full=1.-smoothstep(.98,1.45,uRise);
  vec3 wave=sin(vWorld*vec3(19.,11.,17.)+vec3(vWorld.y*7.,uRise*9.+vWorld.x*5.,vWorld.x*9.)); float ripple=pow(1.-abs(wave.x+wave.y+wave.z)/3.,7.)*full;
  vec3 tone=mix(uEdge*.3,uEdge*.85,skim)*full+uCore*(front*1.1+skim*.55*uLeft+ripple*.34); gl_FragColor=vec4(tone*covered*uLeft,min(covered*(full*.96+skim*.3),1.)*uLeft); }`;
