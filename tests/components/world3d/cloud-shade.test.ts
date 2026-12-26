import { Color, Data3DTexture, DepthTexture, PerspectiveCamera, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { describe, expect, it } from "vitest";
import { EffectClouds } from "@/components/games/world3d/effects/effect-clouds";
import type { EffectClock } from "@/components/games/world3d/effects/effect-clock";
import { COLOR_PARS, SceneDepth } from "@/components/games/world3d/effects/scene-depth";
import { PostPipeline, READ_SHADE } from "@/components/games/world3d/post";
import type { SharedUniforms } from "@/components/games/world3d/world-material";

/// Обидві формули рахує сам JavaScript з рядка шейдера: окремої копії в тесті немає. Беремо один канал.
const readShade = (open: number, share: number) => {
  const sum = READ_SHADE.match(/return ([^;]+);/)![1].replace("vec3(1.)", "1.").replace("vec3(open)", "open").replace("vec3(.05,.03,.02)", ".05");
  return new Function("mix", "open", "share", `return ${sum};`)((from: number, to: number, part: number) => from + (to - from) * part, open, share) as number;
};
const liftShade = (light: number, open: number, share: number) => {
  const sum = COLOR_PARS.split("#else")[0].match(/vec3 liftShade\(vec3 light\)\{ return ([^;]+);/)![1].replace(/readShade\([^)]*zw,uShadeShare\)/, "shade");
  return new Function("light", "shade", "uShadeShare", `return ${sum};`)(light, readShade(open, share), share) as number;
};
const paintFrame = (cloud: number, cover: number, wall: number, open: number, share: number) => (wall * (1 - cover) + liftShade(cloud, open, share)) * (share > 0 ? readShade(open, share) : 1);

function openClouds(hasColor: boolean) {
  const clouds = new EffectClouds({} as SharedUniforms, { now: { value: 0 } } as unknown as EffectClock, new SceneDepth(hasColor), new Data3DTexture(), { isLight: !hasColor, isCalm: false });
  return clouds.meshes[0].material;
}

function openPost(hasShade: boolean) {
  let target: WebGLRenderTarget | null = null;
  const drawn: (WebGLRenderTarget | null)[] = [];
  const renderer = { extensions: { has: () => true }, getRenderTarget: () => target, setRenderTarget: (next: WebGLRenderTarget | null) => { target = next; }, render: () => drawn.push(target), clear: () => {}, getClearColor: () => new Color() } as unknown as WebGLRenderer;
  const post = new PostPipeline(renderer, hasShade, 4);
  const { frame, shade } = post as unknown as { frame: WebGLRenderTarget; shade: WebGLRenderTarget[] };
  const take = () => post.takeShade(new DepthTexture(2, 2), new PerspectiveCamera());
  return { post, renderer, frame, shade, drawn, take };
}

describe("тінь кутків і щільний ефект", () => {
  it("суцільна хмара однакова над кутком і над відкритою стіною", () => {
    for (const share of [1, 0.4, 0]) expect(paintFrame(0.5, 1, 0.3, 0.2, share)).toBeCloseTo(paintFrame(0.5, 1, 0.8, 1, share));
  });

  it("крізь рідку хмару кут лишається темним рівно настільки, наскільки його видно", () => {
    const corner = readShade(0.2, 1);
    expect(corner).toBeCloseTo(0.354);
    expect(paintFrame(0.1, 0.25, 0.4, 0.2, 1)).toBeCloseTo(0.1 + 0.4 * 0.75 * corner);
  });

  it("кінцевий прохід і хмара читають ту саму тінь", () => {
    const { passes } = openPost(true).post as unknown as { passes: { final: { fragmentShader: string } } };
    expect(passes.final.fragmentShader).toContain("color*=readShade(uShade,vAt,uShadeShare)");
    const { fragmentShader, defines } = openClouds(true);
    expect(fragmentShader).toContain("gl_FragColor=vec4(liftShade(color),");
    expect(fragmentShader).toContain(READ_SHADE);
    expect(defines).toHaveProperty("SHOWN");
  });

  it("легкий профіль не займає місця для текстури тіні", () => {
    expect(openClouds(false).defines).not.toHaveProperty("SHOWN");
    expect(COLOR_PARS.split("#else")[1]).not.toMatch(/uSceneShade|texture/);
  });

  it("посеред кадру тінь рахується і малювання вертається в кадр", () => {
    const { renderer, frame, shade, drawn, take } = openPost(true);
    renderer.setRenderTarget(frame);
    expect(take()).toEqual({ texture: shade[1].texture, share: 1 });
    expect(drawn).toEqual(shade);
    expect(renderer.getRenderTarget()).toBe(frame);
  });

  it("у дзеркалі води, без тіні й на її нулі посеред кадру нічого не малюється", () => {
    const mirror = openPost(true);
    expect(mirror.take()).toBeNull();
    const off = openPost(true);
    off.post.shadeShare = 0;
    off.renderer.setRenderTarget(off.frame);
    expect(off.take()).toBeNull();
    const light = openPost(false);
    light.renderer.setRenderTarget(light.frame);
    expect(light.take()).toBeNull();
    expect([...mirror.drawn, ...off.drawn, ...light.drawn]).toEqual([]);
  });
});
