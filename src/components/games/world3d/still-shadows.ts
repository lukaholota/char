import { Object3D, type Frustum, type WebGLCubeRenderTarget, type WebGLRenderer } from "three";

/// Тіні ліхтарів від нерухомого світу малюємо раз: далі їх копіюємо, а поверх малюємо лише тих, хто рухається.
export class StillShadows {
  /// Стоїть у сцені одразу за нерухомим світом: коли three доходить сюди, у карті є світ і ще немає нікого рухомого.
  readonly seam = new Seam((frustum) => this.passWorld(frustum));
  private awaited: { frustum: Frustum; save: () => void } | null = null;

  constructor(private readonly renderer: WebGLRenderer, private readonly world: readonly Object3D[]) {}

  /// Діє на один бік однієї карти.
  hideWorld() {
    for (const part of this.world) part.visible = false;
  }

  /// Прохід тіней міг обірватися, не дійшовши до шва: світ не лишається схованим, а чужий бік — збереженим.
  startAfresh() {
    for (const part of this.world) part.visible = true;
    this.awaited = null;
  }

  onWorldDrawn(frustum: Frustum, save: () => void) {
    this.awaited = { frustum, save };
  }

  /// Копіює глибину одного боку й знову привʼязує карту, у яку зараз малює three.
  copy(from: WebGLCubeRenderTarget, to: WebGLCubeRenderTarget, side: number, drawn: WebGLCubeRenderTarget) {
    const { renderer } = this;
    const { state } = renderer;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const findBuffer = (map: WebGLCubeRenderTarget) => (renderer.properties.get(map) as { __webglFramebuffer: WebGLFramebuffer[] }).__webglFramebuffer[side];
    [from, to].forEach((map) => renderer.initRenderTarget(map));
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, findBuffer(from));
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, findBuffer(to));
    gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    state.bindFramebuffer(gl.FRAMEBUFFER, findBuffer(drawn));
  }

  private passWorld(frustum: unknown) {
    const { awaited } = this;
    this.startAfresh();
    if (awaited && awaited.frustum === frustum) awaited.save();
  }
}

/// Нічого не малює: three питає про видимість кожного, хто кидає тінь, і саме тоді дає знати, що дійшов сюди.
class Seam extends Object3D {
  readonly isMesh = true;

  constructor(private readonly pass: (frustum: unknown) => void) {
    super();
    this.castShadow = true;
  }

  override intersectsFrustum(frustum: unknown) {
    this.pass(frustum);
    return false;
  }
}
