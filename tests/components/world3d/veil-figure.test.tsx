import { BoxGeometry, Camera, Color, Float32BufferAttribute, Group, InstancedBufferGeometry, Mesh, MeshBasicMaterial, Scene, ShaderMaterial, SkinnedMesh, Texture, type Object3D } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EffectBase } from "@/components/games/world3d/effects/effect-stage";
import { openEffects } from "@/components/games/world3d/effects/open-effects";
import { VeilFigure } from "@/components/games/world3d/effects/veil-figure";
import { listHairTones } from "@/components/games/world3d/hero/strand-hair";
import { createSharedUniforms } from "@/components/games/world3d/world-material";

const PALETTE = { core: "#ffffff", body: "#aaccff", edge: "#aaccff", dark: "#000000" };
const EYE = new Camera();
const isDrawn = (mesh: Object3D) => mesh.visible && mesh.layers.test(EYE.layers);
const buildLevel = () => new Group().add(new Mesh(new BoxGeometry(), new MeshBasicMaterial())) as Group;

describe("пелена невидимості", () => {
  it("ховає й ту деталізацію, у яку фігура перевдяглася посеред показу", () => {
    const [far, near] = [buildLevel(), buildLevel()];
    const [farBody, nearBody] = [far.children[0], near.children[0]];
    const root = new Group().add(far);
    const veil = new VeilFigure(root, 0, 1.8, PALETTE);
    veil.show(1.5, 1);
    expect(isDrawn(farBody)).toBe(false);

    far.removeFromParent();
    root.add(near);
    veil.show(1.6, 1);
    expect(isDrawn(nearBody)).toBe(false);
    expect(near.children).toHaveLength(2);

    veil.dispose();
    for (const [level, body] of [[far, farBody], [near, nearBody]] as const) {
      expect(isDrawn(body)).toBe(true);
      expect(level.children).toEqual([body]);
    }
  });

  it("не вмикає деталізації, яку фігура сама тримає вимкненою", () => {
    const [shown, spare] = [buildLevel(), buildLevel()];
    const [shownBody, spareBody] = [shown.children[0], spare.children[0]];
    spareBody.visible = false;
    const veil = new VeilFigure(new Group().add(shown, spare), 0, 1.8, PALETTE);
    veil.show(1.5, 1);
    expect(spare.children.filter(isDrawn)).toEqual([]);

    [shownBody.visible, spareBody.visible] = [false, true];
    veil.show(1.5, 1);
    expect(shown.children.filter(isDrawn)).toEqual([]);
    expect(spare.children.filter(isDrawn)).toHaveLength(1);

    veil.dispose();
    expect([isDrawn(shownBody), isDrawn(spareBody)]).toEqual([false, true]);
  });
});

describe("пелена вирізаної постаті", () => {
  it("тримається обрису картинки, а суцільне тіло лишає суцільним", () => {
    const picture = new Texture();
    const cutout = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: picture, alphaTest: 0.5 }));
    const solid = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: new Texture() }));
    const root = new Group().add(cutout, solid);
    const veil = new VeilFigure(root, 0, 1.8, PALETTE);
    veil.show(1.5, 1);
    const cuts = root.children.filter((one): one is Mesh<BoxGeometry, ShaderMaterial> => one instanceof Mesh && one.material instanceof ShaderMaterial).map((one) => one.material.uniforms.uCut.value);
    expect(cuts.filter((cut) => cut === picture)).toHaveLength(1);
    expect(cuts).toHaveLength(2);
    veil.dispose();
  });
});

describe("зміна на поверхні тіла", () => {
  it("кожен початок росту має свій номер у малюнку", () => {
    const starts = (["spots", "up", "down", "hand"] as const).map((course) => {
      const root = new Group().add(buildLevel());
      new VeilFigure(root, 0, 1.8, PALETTE, undefined, { step: { pattern: "veins", on: "body", course, cover: 1, glow: 0 }, seed: 0, isCalm: false, uniforms: {} });
      let start = -1;
      root.traverse((part) => { if (part instanceof Mesh && part.material instanceof ShaderMaterial) start = part.material.uniforms.uShape.value.y; });
      return start;
    });
    expect(starts).toEqual([0, 1, 2, 3]);
  });

  it.each([
    [{ pattern: "islands", on: "metal" }, 0],
    [{ pattern: "veins", on: "body" }, 1],
    [{ pattern: "whole", on: "body" }, 2],
    [{ pattern: "whole", on: "body", matter: "stone" }, 3],
    [{ pattern: "islands", on: "body" }, 6],
    [{ pattern: "blindfold", on: "body" }, 7],
    [{ pattern: "scales", on: "body" }, 8],
    [{ pattern: "whole", on: "body", matter: "aged" }, 9],
    [{ pattern: "whole", on: "body", matter: "flush" }, 10],
  ] as const)("%o малюється своїм малюнком", (look, paint) => {
    const root = new Group().add(buildLevel());
    const skin = new VeilFigure(root, 0, 1.8, PALETTE, undefined, { step: { course: "spots", cover: 1, glow: 0, ...look }, seed: 0, isCalm: false, uniforms: {} });
    skin.wear(1, 1);
    const paints: number[] = [];
    root.traverse((part) => { if (part instanceof Mesh && part.material instanceof ShaderMaterial) paints.push(part.material.uniforms.uShape.value.x); });
    expect(paints).toEqual([paint]);
    skin.dispose();
  });

  it.each([
    ["skin", true, ["bare"]],
    ["clothes", true, ["cloth"]],
    ["skin", false, ["cloth"]],
  ] as const)("на %s лягає накладка (гола шкіра окремо: %s) лише на свої меші, і це бруд, а не іржа", (on, hasBareMesh, changed) => {
    const [bare, cloth] = [new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial()), new SkinnedMesh(new BoxGeometry(), new MeshBasicMaterial())];
    cloth.geometry.setAttribute("kind", new Float32BufferAttribute(new Float32Array(cloth.geometry.getAttribute("position").count), 1));
    const root = new Group().add(cloth, ...(hasBareMesh ? [bare] : []));
    const skin = new VeilFigure(root, 0, 1.8, PALETTE, undefined, { step: { pattern: "islands", on, course: "spots", cover: 1, glow: 0 }, seed: 0, isCalm: false, uniforms: {} });
    skin.wear(1, 1);
    const overlaid = Object.entries({ bare, cloth }).filter(([, part]) => root.children.some((one) => one !== part && (one as Mesh).geometry === part.geometry)).map(([name]) => name);
    expect(overlaid).toEqual(changed);
    expect(root.children.flatMap((one) => one instanceof Mesh && one.material instanceof ShaderMaterial ? [one.material.uniforms.uShape.value.x] : [])).toEqual([6]);
    skin.dispose();
  });

  it("від старості волосся сивіє, а після показу має рідну барву", () => {
    const uniforms = { uRoot: { value: new Color("#301808") }, uTip: { value: new Color("#603010") }, uGreyDye: { value: new Color("#777777") }, uAccent: { value: new Color("#aa2200") } };
    const hair = new Mesh(new InstancedBufferGeometry(), new MeshBasicMaterial());
    hair.userData.tones = listHairTones(uniforms);
    const [first, second] = [0, 1].map((seed) => new VeilFigure(new Group().add(buildLevel(), hair), 0, 1.8, PALETTE, undefined, { step: { pattern: "whole", matter: "aged", on: "body", course: "down", cover: 1, glow: 0 }, seed, isCalm: false, uniforms: {} }));
    first.wear(1, 1);
    expect(uniforms.uRoot.value.r).toBeGreaterThan(0.5);
    second.wear(0.5, 1);
    first.dispose();
    second.dispose();
    expect([uniforms.uRoot, uniforms.uTip].map(({ value }) => value.getHexString())).toEqual(["301808", "603010"]);
  });
});

describe("програма пелени", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("обидва різновиди пелени й зміни на поверхні чекають у сцені ще до першого кадру, а кадри нових не додають", () => {
    const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
    const scene = new Scene();
    const hero = { key: "hero:1", spot: { y: 0 }, figure: { root: buildLevel(), height: 1.8 } };
    const effects = openEffects({ quality: "high", isCalm: false, wake: vi.fn(), crew: { list: () => [hero], find: () => hero }, stage: { shared: createSharedUniforms(), scene, space: {} } } as unknown as EffectBase);
    const listVeils = () => [scene, hero.figure.root].flatMap((root) => {
      const veils: boolean[] = [];
      root.traverse((part) => { if (part instanceof Mesh && part.material instanceof ShaderMaterial && part.material.uniforms.uRise && part.material.uniforms.uFloor) veils.push(part instanceof SkinnedMesh); });
      return veils;
    });
    expect(listVeils()).toEqual([false, true, true, false]);
    for (let frame = 0; frame < 3; frame += 1) effects.update(0.016);
    expect(listVeils()).toEqual([false, true, true, false]);
    effects.dispose();
    expect(listVeils()).toEqual([]);
  });
});
