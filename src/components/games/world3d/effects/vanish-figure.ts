import { Color, CustomBlending, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type DataTexture, type IUniform, type MeshStandardMaterial, type Object3D } from "three";
import { copyBody, isOverlay, paintWhitePixel, VEIL_VERTEX } from "./veil-figure";

/// Маска після світу, тіло після маски: де маска лишила глибину, тіла не видно, а світ за ним уже намальовано.
const [MASK_ORDER, BODY_ORDER] = [1, 2];
const HAIR_LEAVES_AT = 0.72;
export type VanishLook = { floor: number; height: number; edge: string; isFromTop: boolean; uniforms: Record<string, IUniform> };

/// Справжня постать розсипається зерном і повертається так само. Її матеріали спільні з іншими героями, тож їх не чіпаємо.
export class VanishFigure {
  private readonly uniforms;
  private readonly whole: DataTexture = paintWhitePixel();
  private readonly materials = new Map<unknown, ShaderMaterial>();
  private readonly masks = new Map<Mesh, { mask: Mesh | null; order: number }>();

  constructor(private readonly root: Object3D, { floor, height, edge, isFromTop, uniforms }: VanishLook) {
    this.uniforms = { uDaylight: uniforms.uDaylight, uFloor: { value: floor }, uHeight: { value: height }, uGone: { value: 0 }, uFromTop: { value: isFromTop ? 1 : 0 }, uEdge: { value: new Color(edge) } };
  }

  /// 0 — постать ціла, 1 — її немає.
  hide(share: number) {
    if (share <= 0) return this.lift();
    this.uniforms.uGone.value = share;
    this.maskNew();
    this.masks.forEach(({ mask }, part) => {
      if (mask ? share < 1 : this.isHairLeft(share)) part.layers.set(0);
      else part.layers.disableAll();
      if (mask) mask.visible = part.visible && share < 1;
    });
  }

  lift() {
    this.masks.forEach(({ mask, order }, part) => {
      part.layers.set(0);
      part.renderOrder = order;
      mask?.removeFromParent();
    });
    this.masks.clear();
  }

  dispose() {
    this.lift();
    this.materials.forEach((material) => material.dispose());
    this.whole.dispose();
  }

  private isHairLeft(share: number) {
    return this.uniforms.uFromTop.value ? share < 1 - HAIR_LEAVES_AT : share < HAIR_LEAVES_AT;
  }

  private maskNew() {
    const parts: Mesh[] = [];
    this.root.traverse((part) => { if (part instanceof Mesh && !isOverlay(part) && !this.masks.has(part)) parts.push(part); });
    parts.forEach((part) => {
      const mask = part.geometry instanceof InstancedBufferGeometry ? null : copyBody(part, this.findMaterial(part), MASK_ORDER);
      this.masks.set(part, { mask, order: part.renderOrder });
      if (mask) part.renderOrder = BODY_ORDER;
    });
  }

  private findMaterial({ material }: Mesh): ShaderMaterial {
    const { map, alphaTest } = material as MeshStandardMaterial;
    const cut = map && alphaTest ? map : this.whole;
    const known = this.materials.get(cut) ?? new ShaderMaterial({ uniforms: { ...this.uniforms, uCut: { value: cut } }, vertexShader: VEIL_VERTEX, fragmentShader: FRAGMENT, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    this.materials.set(cut, known);
    return known;
  }
}

const FRAGMENT = /* glsl */ `uniform float uFloor,uHeight,uGone,uFromTop,uDaylight; uniform vec3 uEdge; uniform sampler2D uCut; varying vec3 vWorld,vOut; varying vec2 vCut;
void main(){ if(texture2D(uCut,vCut).a<.5) discard;
  float up=clamp((vWorld.y-uFloor)/uHeight,0.,1.); vec3 at=vWorld*vec3(34.,29.,31.);
  float grain=(sin(at.x+sin(at.y*.7)*1.7)+sin(at.y*.8+sin(at.z*.9)*1.9)+sin(at.z+sin(at.x*.6)*1.6))/6.+.5;
  float turn=mix(up,1.-up,uFromTop)*.66+grain*.34; float line=uGone*1.1-.05; if(turn>line+.035) discard;
  float rest=step(line,turn); float light=(.45+.55*max(normalize(vOut).y,0.))*mix(.35,1.,uDaylight); gl_FragColor=vec4(uEdge*light,1.)*rest; }`;
