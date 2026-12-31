import { AddEquation, BufferGeometry, Color, CustomBlending, Float32BufferAttribute, HalfFloatType, Matrix4, Mesh, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, type IUniform, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from "three";

type CloudMesh = Mesh<BufferGeometry, ShaderMaterial>;
type Shader = { uniforms: Record<string, IUniform>; defines: Record<string, number>; pars: string };

/// Сторона буфера менша за кадр у стільки разів. На меншому кадрі нижчих якостей рідша сітка вже видна плямами.
const SHRINK = { high: 6, light: 4 };
const CLEAR = new Color(0);
const MOST_BALLS = 8;
/// Зона, що стоїть, тече поволі: доки камера нерухома, буфер оновлюється рідше за кадр. Коли ж час стоїть, кадр просять лише рухи на столі, тож малюється кожен.
export const CALM_SECONDS = 0.045;

/// Усі хмари рахуються в одному малому буфері, а в кадр їх кладе один прямокутник: ціна обходу йде за площею на екрані.
export class CloudLayer {
  readonly uniforms = { uLayer: { value: null as Texture | null }, uLayerLens: { value: new Vector4(1, 1, 1, 1) }, uLayerFar: { value: 1 }, uLayerBalls: { value: Array.from({ length: MOST_BALLS }, () => new Vector4()) } };
  readonly cover: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly clouds = new Set<CloudMesh>();
  private target: WebGLRenderTarget | null = null;
  private painted: { at: number; view: Matrix4; shown: CloudMesh[]; target: WebGLRenderTarget } | null = null;
  private readonly shrink: number;

  constructor({ uniforms, defines, pars }: Shader) {
    this.shrink = defines.SHOWN ? SHRINK.high : SHRINK.light;
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    this.cover = new Mesh(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, defines,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { ...uniforms, ...this.uniforms, uFrame: { value: new Vector4(-1, -1, 1, 1) } }, vertexShader: COVER_VERTEX, fragmentShader: `${pars}${COVER_FRAGMENT}`,
    }));
    this.cover.frustumCulled = false;
    this.cover.renderOrder = 30;
    geometry.setDrawRange(0, 0);
  }

  add(meshes: readonly CloudMesh[]) {
    meshes.forEach((mesh) => { this.clouds.add(mesh); hideFromFrame(mesh); });
  }

  remove(meshes: readonly CloudMesh[]) {
    meshes.forEach((mesh) => this.clouds.delete(mesh));
  }

  paint(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, frame: WebGLRenderTarget) {
    const shown = sortFarFirst([...this.clouds].filter(({ visible }) => visible), camera);
    this.cover.geometry.setDrawRange(0, shown.length ? 6 : 0);
    if (!shown.length) return;
    const target = this.findTarget(frame);
    const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), at = shown[0].material.uniforms.uNow?.value;
    if (this.isStillFresh(shown, view, target, at)) return;
    this.painted = { at, view, shown, target };
    const { edges, far } = findCover(shown, camera);
    this.cover.material.uniforms.uFrame.value.copy(edges);
    this.uniforms.uLayerFar.value = far;
    writeBalls(this.uniforms.uLayerBalls.value, shown, camera);
    cleanTarget(renderer, target);
    for (const mesh of shown) {
      mesh.geometry.setDrawRange(0, Infinity);
      renderer.renderBufferDirect(camera, scene, mesh.geometry, mesh.material, mesh, null as never);
      hideFromFrame(mesh);
    }
    renderer.setRenderTarget(frame);
  }

  private isStillFresh(shown: CloudMesh[], view: Matrix4, target: WebGLRenderTarget, now: number): boolean {
    const last = this.painted;
    return last !== null && last.target === target && now > last.at && now - last.at < CALM_SECONDS && last.view.equals(view)
      && shown.length === last.shown.length && shown.every((mesh, index) => mesh === last.shown[index] && mesh.userData.isHeld);
  }

  clear() {
    this.target?.dispose();
    this.target = null;
    this.painted = null;
    this.uniforms.uLayer.value = null;
    this.cover.geometry.setDrawRange(0, 0);
  }

  dispose() {
    this.clear();
    this.cover.geometry.dispose();
    this.cover.material.dispose();
  }

  private findTarget(frame: { width: number; height: number }) {
    const width = Math.ceil(frame.width / this.shrink), height = Math.ceil(frame.height / this.shrink);
    if (this.target?.width === width && this.target.height === height) return this.target;
    this.target?.dispose();
    this.target = new WebGLRenderTarget(width, height, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
    this.uniforms.uLayer.value = this.target.texture;
    this.uniforms.uLayerLens.value.set(frame.width / width, frame.height / height, width, height);
    return this.target;
  }
}

/// Сцена готує хмарі геометрію й програму, а трикутників у самому кадрі немає: інакше відеокарта збирає програму вдруге, під його формат.
const hideFromFrame = ({ geometry }: CloudMesh) => geometry.setDrawRange(0, 0);

const sortFarFirst = (meshes: CloudMesh[], { position }: PerspectiveCamera) => meshes.sort((a, b) => b.position.distanceToSquared(position) - a.position.distanceToSquared(position));

/// Прямокутник на екрані, за який не виходить жодна хмара, і найдальша її точка вздовж погляду.
export function findCover(meshes: readonly Mesh[], camera: PerspectiveCamera) {
  const edges = new Vector4(1, 1, -1, -1), { elements } = camera.projectionMatrix;
  let far = 0;
  for (const { position, scale } of meshes) {
    const { x, y, z } = new Vector3().copy(position).applyMatrix4(camera.matrixWorldInverse), radius = scale.x, near = -z - radius;
    far = Math.max(far, -z + radius);
    if (near <= camera.near) return { edges: edges.set(-1, -1, 1, 1), far: Math.max(...meshes.map((mesh) => mesh.position.distanceTo(camera.position) + mesh.scale.x)) };
    const reach = (value: number, side: number, lens: number) => { const edge = value + side * radius; return (edge * lens) / (edge * side > 0 ? near : -z + radius); };
    edges.set(Math.min(edges.x, reach(x, -1, elements[0])), Math.min(edges.y, reach(y, -1, elements[5])), Math.max(edges.z, reach(x, 1, elements[0])), Math.max(edges.w, reach(y, 1, elements[5])));
  }
  return { edges: edges.set(Math.max(edges.x, -1), Math.max(edges.y, -1), Math.min(edges.z, 1), Math.min(edges.w, 1)), far };
}

/// Кулі хмар відносно камери: поле w — радіус, нуль — вільне місце.
function writeBalls(balls: Vector4[], meshes: readonly CloudMesh[], { matrixWorldInverse }: PerspectiveCamera) {
  const nearest = meshes.slice(-MOST_BALLS);
  balls.forEach((ball, index) => {
    const mesh = nearest[index];
    if (mesh) ball.set(...new Vector3().copy(mesh.position).applyMatrix4(matrixWorldInverse).toArray(), mesh.scale.x);
    else ball.set(0, 0, 0, 0);
  });
}

function cleanTarget(renderer: WebGLRenderer, target: WebGLRenderTarget) {
  const [color, alpha] = [renderer.getClearColor(new Color()), renderer.getClearAlpha()];
  renderer.setRenderTarget(target);
  renderer.setClearColor(CLEAR, 0);
  renderer.state.buffers.color.setMask(true);
  renderer.clear(true, false, false);
  renderer.setClearColor(color, alpha);
}

export const LAYER_PARS = /* glsl */ `
uniform vec4 uLayerLens;
vec2 findLayerPixel(vec2 cell){ return floor((cell+.5)*uLayerLens.xy)+.5; }
`;

const COVER_VERTEX = /* glsl */ `uniform vec4 uFrame; varying vec2 vSlope; void main(){ vec2 at=mix(uFrame.xy,uFrame.zw,position.xy); vSlope=at/vec2(projectionMatrix[0][0],projectionMatrix[1][1]); gl_Position=vec4(at,0.,1.); }`;

/// Девʼять сусідніх клітинок згладжують зерно обходу; вага за схожістю глибини не пускає туман із тла на постать перед ним, і навпаки.
const COVER_FRAGMENT = /* glsl */ `${LAYER_PARS}
uniform highp sampler2D uLayer; uniform float uLayerFar; uniform vec4 uLayerBalls[${MOST_BALLS}]; varying vec2 vSlope;
/// Де вздовж погляду хмари починаються (x) і закінчуються (y).
vec2 findSpan(){
  vec3 way=vec3(vSlope,-1.); float size=dot(way,way); vec2 span=vec2(1e6,0.);
  for(int i=0;i<${MOST_BALLS};i++){ vec4 ball=uLayerBalls[i]; float mid=dot(way,ball.xyz), cut=mid*mid-size*(dot(ball.xyz,ball.xyz)-ball.w*ball.w); if(ball.w<=0.||cut<=0.) continue; cut=sqrt(cut); span=vec2(min(span.x,max((mid-cut)/size,0.)),max(span.y,(mid+cut)/size)); }
  return span;
}
/// Мотузка, тонша за клітинку, не має в буфері своєї глибини: від хмари за нею лишаємо тільки частку, що стоїть перед нею.
float findAhead(float here,float there){ vec2 span=findSpan(); return clamp((here-span.x)/max(min(there,span.y)-span.x,.01),0.,1.); }
void main(){
  vec2 spot=gl_FragCoord.xy/uLayerLens.xy-.5, base=floor(spot+.5), part=spot-base; float here=min(readSceneFar(gl_FragCoord.xy),uLayerFar); vec4 found=vec4(0.); float sum=0., back=0.;
  for(int i=0;i<9;i++){
    vec2 side=vec2(i%3,i/3)-1., cell=clamp(base+side,vec2(0.),uLayerLens.zw-1.), share=mix(.75-part*part,.5*(.5+side*part)*(.5+side*part),abs(side));
    float there=min(readSceneFar(findLayerPixel(cell)),uLayerFar), kept=(share.x*share.y+.001)/(.02+abs(there-here)/here);
    found+=texelFetch(uLayer,ivec2(cell),0)*kept; back+=there*kept; sum+=kept;
  }
  found/=sum; back/=sum; float apart=smoothstep(.06,.2,back/here-1.);
  if(apart>0.) found*=mix(1.,(1.-pow(1.-min(found.a,.999),findAhead(here,back)))/max(found.a,.001),apart);
  if(found.a<.002&&dot(found.rgb,vec3(1.))<.002) discard;
  gl_FragColor=vec4(liftShade(found.rgb),found.a);
}`;
