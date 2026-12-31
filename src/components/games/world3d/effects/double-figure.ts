import { Color, CustomBlending, DataTexture, FloatType, Group, InstancedBufferGeometry, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, RGBDepthPacking, ShaderMaterial, Skeleton, SkinnedMesh, Vector4, ZeroFactor, type IUniform, type MeshDepthMaterial, type MeshStandardMaterial, type Object3D, type Texture } from "three";
import type { DoubleStep, EffectPalette } from "@/rules/world3d/spells/effect-steps";

/// На стільки секунд запізнюється поза «lag».
const LAG_SECONDS = 0.35;
const LAG_STEP_SECONDS = 0.04;
/// Спершу глибина, тож крізь двійника не видно його нутрощів.
export const DEPTH_ORDER = 27;
type Pose = { at: number; world: Matrix4; inverse: Matrix4 | null; bones: Float32Array | null };
type Part = { body: Mesh; copies: Mesh[]; frozen: Skeleton | null; poses: Pose[] };

/// Копія справжніх мешів постаті: геометрія й матеріали ті самі, своє лише місце, а для тіні — фарба. Привид тут лише обрис для GhostFigure.
export class DoubleFigure {
  readonly root = new Group();
  private readonly uniforms;
  private readonly whole = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private readonly paints = new Map<Texture, ShaderMaterial[]>();
  private readonly parts = new Map<Mesh, Part | null>();
  private readonly outlines: MeshDepthMaterial[] = [];

  constructor(private readonly figure: Object3D, private readonly step: Pick<DoubleStep, "look" | "pose" | "glow">, palette: EffectPalette, seed: number, shared: Record<string, IUniform>) {
    this.uniforms = { ...shared, uShown: { value: 0 }, uTrait: { value: new Vector4(0, step.glow, seed, 0) }, uStand: { value: new Vector4(0, 0, 0, 1) }, uCore: { value: new Color(palette.core) }, uBody: { value: new Color(palette.body) }, uDark: { value: new Color(palette.dark) } };
    this.whole.needsUpdate = true;
    this.copyNew();
  }

  /// shift — куди переставлено всю постать; shown 0..1 — скільки її вже зібралося з диму.
  show(shift: Matrix4, foot: readonly [number, number, number], height: number, shown: number, now: number) {
    this.uniforms.uShown.value = shown;
    this.uniforms.uStand.value.set(...foot, height);
    this.copyNew();
    this.parts.forEach((part) => { if (part) this.movePart(part, shift, shown, now); });
  }

  dispose() {
    this.root.removeFromParent();
    this.parts.forEach((part) => part?.frozen?.dispose());
    this.paints.forEach((passes) => passes.forEach((material) => material.dispose()));
    this.outlines.forEach((material) => material.dispose());
    this.whole.dispose();
  }

  /// Ближче чи далі від камери постать перевдягається в іншу деталізацію: нові меші теж отримують копію.
  private copyNew() {
    this.figure.traverse((body) => {
      if (!(body instanceof Mesh) || this.parts.has(body)) return;
      const isOverlay = body.material instanceof ShaderMaterial && "uCut" in body.material.uniforms;
      const isHair = body.geometry instanceof InstancedBufferGeometry;
      this.parts.set(body, isOverlay || (isHair && this.step.look === "shadow") ? null : this.copyPart(body));
    });
  }

  private copyPart(body: Mesh): Part {
    const frozen = this.step.pose !== "live" && body instanceof SkinnedMesh ? freezeSkeleton(body.skeleton) : null;
    const copies = this.step.look === "solid" ? [dressCopy(body)] : this.step.look === "ghost" && body.customDepthMaterial ? [this.outlineHair(body, body.customDepthMaterial as MeshDepthMaterial)] : this.findPaint(body).map((material, pass) => Object.assign(copyMesh(body, material), { renderOrder: DEPTH_ORDER + pass }));
    if (frozen) copies.forEach((copy) => { (copy as SkinnedMesh).skeleton = frozen; (copy as SkinnedMesh).bindMatrixInverse = new Matrix4(); });
    this.root.add(...copies);
    return { body, copies, frozen, poses: [] };
  }

  private movePart({ body, copies, frozen, poses }: Part, shift: Matrix4, shown: number, now: number) {
    const isSeen = shown > 0 && isVisibleIn(body, this.figure);
    copies.forEach((copy) => { copy.visible = isSeen; });
    if (!isSeen) return;
    const pose = this.step.pose === "live" ? null : this.findPose(body, poses, now);
    copies.forEach((copy) => {
      copy.matrixWorld.multiplyMatrices(shift, pose?.world ?? body.matrixWorld);
      if (pose?.inverse) (copy as SkinnedMesh).bindMatrixInverse.copy(pose.inverse);
    });
    if (!frozen?.boneTexture || !pose?.bones || frozen.boneMatrices === pose.bones) return;
    frozen.boneMatrices = pose.bones;
    (frozen.boneTexture.image.data as Float32Array).set(pose.bones);
    frozen.boneTexture.needsUpdate = true;
  }

  private findPose(body: Mesh, poses: Pose[], now: number): Pose {
    const last = poses[poses.length - 1];
    if (!last || (this.step.pose === "lag" && now - last.at >= LAG_STEP_SECONDS)) poses.push(capturePose(body, now));
    while (poses.length > 1 && poses[1].at <= now - LAG_SECONDS) poses.shift();
    return poses[0];
  }

  /// Зачіску гнуть її власні шейдери; тіньовий матеріал дає сам обрис.
  private outlineHair(body: Mesh, shade: MeshDepthMaterial): Mesh {
    const material = Object.assign(shade.clone(), { depthPacking: RGBDepthPacking, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: ZeroFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor, onBeforeCompile: shade.onBeforeCompile, customProgramCacheKey: shade.customProgramCacheKey });
    this.outlines.push(material);
    const copy = copyMesh(body, material);
    copy.onBeforeRender = (renderer, scene, camera, geometry, _, group) => body.onBeforeShadow(renderer, scene, camera, camera, geometry, shade, group);
    copy.onAfterRender = (renderer, scene, camera, geometry, _, group) => body.onAfterShadow(renderer, scene, camera, camera, geometry, shade, group);
    return copy;
  }

  /// Постать із картинки закінчується там, де закінчується малюнок.
  private findPaint({ material }: Mesh): ShaderMaterial[] {
    const { map, alphaTest } = material as MeshStandardMaterial;
    const cut = map && alphaTest ? map : this.whole;
    const known = this.paints.get(cut);
    if (known) return known;
    const look = { uniforms: { ...this.uniforms, uCut: { value: cut } }, vertexShader: VERTEX, transparent: true };
    const passes = this.step.look === "ghost" ? [new ShaderMaterial({ ...look, transparent: false, fragmentShader: OUTLINE })] : [
      new ShaderMaterial({ ...look, fragmentShader: `${READ_DOUBLE} void main(){ findCover(); gl_FragColor=vec4(0.); }`, colorWrite: false, depthWrite: true }),
      new ShaderMaterial({ ...look, fragmentShader: `${READ_DOUBLE}${PAINT}`, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
    ];
    this.paints.set(cut, passes);
    return passes;
  }
}

function isVisibleIn(part: Object3D, top: Object3D): boolean {
  for (let node: Object3D | null = part; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === top) return true;
  }
  return false;
}

/// Місце копії рахує показ, а не дерево сцени.
function copyMesh(body: Mesh, material: Mesh["material"]): Mesh {
  const copy = body instanceof SkinnedMesh ? new SkinnedMesh(body.geometry, material) : new Mesh(body.geometry, material);
  if (copy instanceof SkinnedMesh && body instanceof SkinnedMesh) Object.assign(copy, { bindMode: body.bindMode, skeleton: body.skeleton, bindMatrix: body.bindMatrix, bindMatrixInverse: body.bindMatrixInverse, boundingSphere: body.boundingSphere });
  return Object.assign(copy, { matrixAutoUpdate: false, matrixWorldAutoUpdate: false, frustumCulled: false, updateMatrixWorld: () => undefined });
}

const dressCopy = (body: Mesh): Mesh => Object.assign(copyMesh(body, body.material), { onBeforeRender: body.onBeforeRender, castShadow: body.castShadow, receiveShadow: body.receiveShadow, renderOrder: body.renderOrder, customDepthMaterial: body.customDepthMaterial });

function freezeSkeleton(source: Skeleton): Skeleton {
  if (!source.boneTexture) source.computeBoneTexture();
  const { width, height } = source.boneTexture!.image as { width: number; height: number };
  const frozen = new Skeleton([]);
  frozen.boneTexture = new DataTexture(new Float32Array(source.boneMatrices!), width, height, RGBAFormat, FloatType);
  frozen.boneTexture.needsUpdate = true;
  return Object.assign(frozen, { update: () => undefined });
}

const capturePose = (body: Mesh, at: number): Pose => ({
  at, world: body.matrixWorld.clone(), inverse: body instanceof SkinnedMesh ? body.bindMatrixInverse.clone() : null, bones: body instanceof SkinnedMesh ? new Float32Array(body.skeleton.boneMatrices!) : null,
});

const VERTEX = /* glsl */ `invariant gl_Position;
#include <common>
#include <skinning_pars_vertex>
uniform float uNow,uFlow; uniform vec4 uTrait,uStand; varying vec3 vSpot,vOut; varying vec2 vCut; varying float vUp;
void main(){ vCut=uv;
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vOut=normalize(mat3(modelMatrix)*objectNormal+vec3(1e-6)); vec4 world=modelMatrix*vec4(transformed,1.); vUp=clamp((world.y-uStand.y)/uStand.w,0.,1.);
/// Димна матерія тягнеться назад тим більше, що вище.
float sway=.045*uStand.w*vUp, t=uNow*uFlow; world.xyz+=vOut*.008+vec3(sin(world.y*5.-t*3.1+uTrait.z*9.),0.,cos(world.y*4.3-t*2.6))*sway;
vSpot=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`;

const READ_DOUBLE = /* glsl */ `precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uCut; uniform float uNow,uFlow,uShown; uniform vec4 uTrait,uStand; varying vec3 vSpot,vOut; varying vec2 vCut; varying float vUp;
float smoke;
/// Зʼявляється й тане клаптями: знизу догори, як дим, а не рівною прозорістю.
float findCover(){ if(texture2D(uCut,vCut).a<.5) discard; vec3 at=(vSpot-uStand.xyz)/uStand.w; smoke=texture(uNoise,at*1.15+vec3(uTrait.z,-uNow*uFlow*.09,0.)).r*.65+texture(uNoise,at*3.4-vec3(0.,uNow*uFlow*.2,uTrait.z)).g*.35;
  float whole=uShown*1.5-vUp*.25-smoke*.45-.02; if(whole<.0) discard; return smoothstep(0.,.22,whole); }`;

const PAINT = /* glsl */ `
uniform vec3 uCore,uBody,uDark; uniform float uDaylight;
void main(){
  float whole=findCover(); vec3 eye=normalize(cameraPosition-vSpot), n=normalize(vOut); if(dot(n,eye)<0.) n=-n; float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.2); float sky=n.y*.5+.5; vec3 tone; float cover;
  float fray=smoothstep(.25,.65,smoke); cover=mix(.96,.72,fray*(1.-vUp*.4)); tone=uDark*(.5+.8*sky)*(.6+.8*fray)*mix(1.,1.8,uDaylight)+uBody*(rim*(.08+uTrait.y)*(.5+fray)+(1.-smoothstep(.02,.2,whole))*uTrait.y*.6);
  gl_FragColor=vec4(tone*cover*whole,cover*whole); }`;

const OUTLINE = /* glsl */ `uniform sampler2D uCut; varying vec3 vSpot,vOut; varying vec2 vCut; varying float vUp;
void main(){ if(texture2D(uCut,vCut).a<.5) discard; vec3 n=normalize(vOut), eye=normalize(cameraPosition-vSpot); if(dot(n,eye)<0.) n=-n; gl_FragColor=vec4(dot(n,eye),max(dot(n,normalize(vec3(.35,.8,.45))),0.),vUp,1.); }`;
