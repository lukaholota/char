import { BoxGeometry, Camera, Group, Mesh, MeshBasicMaterial, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { VeilFigure } from "@/components/games/world3d/effects/veil-figure";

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
