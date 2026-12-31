import { AlwaysDepth, Color, CustomBlending, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type DataTexture, type IUniform, type MeshStandardMaterial, type Object3D } from "three";
import { copyBody, isOverlay, paintWhitePixel, VEIL_VERTEX } from "./veil-figure";

/// Маска після світу, тіло після маски: де маска лишила глибину, тіла не видно, а світ за ним уже намальовано.
/// Після тіла розсипані місця дістають глибину землі, інакше розрив чи туман за постаттю мали б дірку в її формі.
const [MASK_ORDER, BODY_ORDER, CLEAR_ORDER] = [1, 2, 3];
const HAIR_LEAVES_AT = 0.72;
export type VanishLook = { floor: number; height: number; edge: string; isFromTop: boolean; uniforms: Record<string, IUniform> };

/// Справжня постать розсипається зерном і повертається так само. Її матеріали спільні з іншими героями, тож їх не чіпаємо.
export class VanishFigure {
  private readonly uniforms;
  private readonly whole: DataTexture = paintWhitePixel();
  private readonly materials = new Map<string, ShaderMaterial>();
  private readonly masks = new Map<Mesh, { covers: Mesh[]; order: number }>();

  constructor(private readonly root: Object3D, { floor, height, edge, isFromTop, uniforms }: VanishLook) {
    this.uniforms = { uDaylight: uniforms.uDaylight, uFloor: { value: floor }, uHeight: { value: height }, uGone: { value: 0 }, uFromTop: { value: isFromTop ? 1 : 0 }, uEdge: { value: new Color(edge) } };
  }

  /// 0 — постать ціла, 1 — її немає.
  hide(share: number) {
    if (share <= 0) return this.lift();
    this.uniforms.uGone.value = share;
    this.maskNew();
    this.masks.forEach(({ covers }, part) => {
      if (covers.length ? share < 1 : this.isHairLeft(share)) part.layers.set(0);
      else part.layers.disableAll();
      covers.forEach((cover) => { cover.visible = part.visible && share < 1; });
    });
  }

  lift() {
    this.masks.forEach(({ covers, order }, part) => {
      part.layers.set(0);
      part.renderOrder = order;
      covers.forEach((cover) => cover.removeFromParent());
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
      const covers = part.geometry instanceof InstancedBufferGeometry ? [] : [copyBody(part, this.findMaterial(part, false), MASK_ORDER), copyBody(part, this.findMaterial(part, true), CLEAR_ORDER)];
      this.masks.set(part, { covers, order: part.renderOrder });
      if (covers.length) part.renderOrder = BODY_ORDER;
    });
  }

  private findMaterial({ material }: Mesh, isClearing: boolean): ShaderMaterial {
    const { map, alphaTest } = material as MeshStandardMaterial;
    const cut = map && alphaTest ? map : this.whole;
    const key = `${cut.uuid}${isClearing}`;
    const known = this.materials.get(key) ?? new ShaderMaterial({
      uniforms: { ...this.uniforms, uCut: { value: cut } }, vertexShader: VEIL_VERTEX, fragmentShader: isClearing ? CLEAR : FRAGMENT,
      ...(isClearing ? { colorWrite: false, depthFunc: AlwaysDepth } : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
    });
    this.materials.set(key, known);
    return known;
  }
}

const CRUMBLE = /* glsl */ `uniform float uFloor,uHeight,uGone,uFromTop,uDaylight; uniform vec3 uEdge; uniform sampler2D uCut; varying vec3 vWorld,vOut; varying vec2 vCut;
float findTurn(){ float up=clamp((vWorld.y-uFloor)/uHeight,0.,1.); vec3 at=vWorld*vec3(34.,29.,31.);
  float grain=(sin(at.x+sin(at.y*.7)*1.7)+sin(at.y*.8+sin(at.z*.9)*1.9)+sin(at.z+sin(at.x*.6)*1.6))/6.+.5;
  return mix(up,1.-up,uFromTop)*.66+grain*.34; }`;

const FRAGMENT = /* glsl */ `${CRUMBLE}
void main(){ if(texture2D(uCut,vCut).a<.5) discard; float turn=findTurn(), line=uGone*1.1-.05; if(turn>line+.035) discard;
  float rest=step(line,turn); float light=(.45+.55*max(normalize(vOut).y,0.))*mix(.35,1.,uDaylight); gl_FragColor=vec4(uEdge*light,1.)*rest; }`;

const CLEAR = /* glsl */ `${CRUMBLE} uniform mat4 projectionMatrix;
void main(){ if(texture2D(uCut,vCut).a<.5||findTurn()>=uGone*1.1-.05) discard;
  vec3 way=vWorld-cameraPosition; float far=way.y<-.001?(uFloor-.02-cameraPosition.y)/way.y:40.; vec4 ground=projectionMatrix*viewMatrix*vec4(cameraPosition+way*clamp(far,1.,40.),1.);
  gl_FragDepth=clamp(ground.z/ground.w*.5+.5,0.,1.); gl_FragColor=vec4(0.); }`;
