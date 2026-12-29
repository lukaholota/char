import { BufferAttribute, BufferGeometry, Group, Matrix4, SkinnedMesh, Sphere, Texture, type Object3D } from "three";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { buildCards, type CardPack } from "../hero/card-hair";
import { EXPRESSIONS } from "../hero/face-motion";
import { buildLookFromRecipe } from "../hero/look-from-recipe";
import { buildStrands, paintStrandSpots } from "../hero/strand-hair";
import type { SharedUniforms } from "../world-material";

/// Перший герой стоїть здалеку й може бути голеним. Решта шейдерів волосся й рухоме обличчя збираються на цих зразках, а не посеред гри.
export function buildHeroSamples(shared: SharedUniforms, hero: Object3D, quality: "high" | "light", hasCards = true) {
  const hair = [buildStrandSample(shared), ...(hasCards ? [buildCardSample(shared)] : [])];
  const face = quality === "high" ? buildMimicSample(hero) : null;
  const root = new Group().add(...hair.map(({ mesh }) => mesh), ...(face ? [face] : []));
  const dispose = () => {
    hair.forEach((sample) => sample.dispose());
    face?.geometry.dispose();
    root.removeFromParent();
  };
  return { root, dispose };
}

const PLACE = { head: new Matrix4(), chest: new Matrix4() };
const findSampleLook = () => Object.values(buildLookFromRecipe(DEFAULT_APPEARANCE).strands)[0];

/// Пасма зачісок, борід, брів і вій — одна програма, готові зачіски картками — друга: решту відмінностей несуть змінні.
function buildStrandSample(shared: SharedUniforms) {
  const spots = paintStrandSpots(new Float32Array(12));
  const strands = { spots, seeds: new Uint8Array(2), count: 1, points: 3, whole: 1 };
  const sample = buildStrands(shared, strands, findSampleLook(), PLACE, new Sphere());
  return { mesh: sample.mesh, dispose: () => { sample.dispose(); spots.dispose(); } };
}

function buildCardSample(shared: SharedUniforms) {
  const cards = { step: 1, map: new Texture(), gain: [1, 1], roots: [0, 1], ragged: 0, read: (part: string) => (part === "index" ? new Uint16Array(3) : new Int8Array(9)) } satisfies CardPack;
  return finishSteps(buildCards(shared, cards, findSampleLook(), PLACE, new Sphere(), null, {}));
}

/// Міміка є лише на близькому рівні, а форми в сітці дають шкірі іншу програму.
function buildMimicSample(hero: Object3D): SkinnedMesh | null {
  const face = hero.getObjectByName("face");
  if (!(face instanceof SkinnedMesh)) return null;
  const corner = () => new BufferAttribute(new Float32Array(9), 3);
  const geometry = new BufferGeometry().setAttribute("position", corner()).setAttribute("normal", corner());
  geometry.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(12), 4)).setAttribute("skinWeight", new BufferAttribute(new Float32Array(12), 4));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = EXPRESSIONS.map(corner);
  const sample = new SkinnedMesh(geometry, face.material);
  sample.bind(face.skeleton, new Matrix4());
  sample.name = "face";
  sample.castShadow = sample.receiveShadow = true;
  return sample;
}
