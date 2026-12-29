import { Color, Matrix4, Mesh, ShaderMaterial, Vector3 } from "three";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { StudioStage } from "@/components/games/world3d/hero/studio-stage";
import { listParts, TailoredHero, type HeroLook } from "@/components/games/world3d/hero/tailored-hero";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { CAT_BREED_NAMES } from "@/rules/world3d/heroes/cat-traits";
import { wearBreed } from "@/rules/world3d/heroes/cats";
import { findOwnHead, HEAD_BASES, listFaceNames, type HeadBase } from "@/rules/world3d/heroes/head-bases";
import { nameCell, type PictureSet } from "@/rules/world3d/heroes/pictures";
import { suggestHeroRecipe } from "@/rules/world3d/heroes/recipe-from-sheet";
import { hasSteedBody, HORN_SHAPES, listSpecies, readSpecies, type HeroSpecies } from "@/rules/world3d/heroes/species";
import { BEARDS, HAIRSTYLES, OUTFITS, type Beard, type Hairstyle, type Outfit } from "@/rules/world3d/heroes/wardrobe";

/// Знімаємо вчетверо більшим, ніж клітинка: краї пасом лишаються гладкими.
const SIDE = 768;
const YAW = 0.5;
/// size — сторона кадру в метрах для людської голови, up — центр кадру над очима.
const HEAD_FRAME = { size: 0.48, up: -0.05 };
const FRAMES: Partial<Record<PictureSet, typeof HEAD_FRAME>> = { horns: { size: 0.54, up: 0 }, cats: { size: 0.56, up: 0 }, face: { size: 0.2, up: -0.045 } };
const YAWS: Partial<Record<PictureSet, number>> = { face: 0.12, "species-man": 0.42, "species-woman": 0.42 };
/// Частки зросту: від шиї до колін.
const OUTFIT_FRAME = { top: 0.86, bottom: 0.28 };

type Shot = { key: string | null; recipe: HeroRecipe; retouch?: (look: HeroLook) => HeroLook };
const SEXES = [0, 1] as const;
const listKeys = <Key extends string>(facts: Readonly<Record<Key, unknown>>) => Object.keys(facts) as Key[];
const nameRace = (key: string) => key.replace(/[A-Z]/g, "_$&").toUpperCase();

function makeHead(femininity: number, hair: Hairstyle | null = null, beard: Beard | null = null): HeroRecipe {
  const { body, parts } = DEFAULT_APPEARANCE;
  return {
    ...DEFAULT_APPEARANCE, face: "plain", morphs: {}, slots: { main: null, off: null }, helmetVisible: false,
    body: { ...body, species: "human", femininity, skin: "#8f9296", hair: "#8a6a45", eyes: "#6b7078", stubble: 0 },
    parts: { ...parts, ...OUTFITS.monk.parts, arms: null, hair, beard },
    dyes: { shirt: "#4a4e57", jacket: "#3a3e47", cloth: "#3a3e47", leather: "#3a3e47" },
  };
}

/// Голова-манекен: форма лишається, фарби обличчя не змагаються з волоссям.
const calmDown = (look: HeroLook): HeroLook => ({
  ...look,
  skin: { ...look.skin, lips: look.skin.skin, lipShare: 0, blood: look.skin.skin, depth: 0.2, old: 0, stubble: 0 },
  strands: Object.fromEntries(Object.entries(look.strands).map(([name, strand]) => [name, name.startsWith("brows") ? { ...strand, root: "#5d6066", tip: "#74777d" } : strand])),
});

/// Раси мають різнитися з першого погляду: свій тон шкіри, масть, зачіска й борода; skin і hair — номери в довіднику виду.
type Typical = { skin?: number; hair?: number; man?: Hairstyle | null; woman?: Hairstyle | null; beard?: Beard | null };
const TYPICAL: Partial<Record<HeroSpecies, Typical>> = {
  human: { skin: 0, hair: 1, man: "crop", woman: "wave" },
  elf: { skin: 0, hair: 0, man: "long", woman: "long" },
  halfElf: { skin: 1, hair: 3, man: "curls", woman: "knot" },
  dwarf: { skin: 0, hair: 0, man: "mane", woman: "ringlets", beard: "braids" },
  gnome: { skin: 0, hair: 0, man: "quiff", woman: "knot", beard: "goatee" },
  halfling: { skin: 1, hair: 1, man: "curls", woman: "curls" },
  halfOrc: { skin: 0, hair: 0, man: "crest", woman: "crest" },
  tiefling: { skin: 0, hair: 0, man: "undercut", woman: "undercut" },
  wingedTiefling: { skin: 0, hair: 0, man: "undercut", woman: "undercut" },
  dragonborn: { skin: 0 },
  centaur: { skin: 0, hair: 1, man: "long", woman: "wave" },
  tabaxi: {}, minotaur: {}, leonin: {}, aarakocra: {}, harengon: {},
};
function suggestTypical(race: string, className: string, femininity: number): HeroRecipe {
  const recipe = suggestHeroRecipe({ seed: 1, race, className, femininity });
  if (!recipe) throw new Error(`Немає вигляду для ${race}`);
  const { species } = recipe.body, { skins, hairs, eyes, hasHair, people, cuts, beards } = readSpecies(species), typical: Typical = TYPICAL[species] ?? { man: cuts?.man[0], woman: cuts?.woman[0], beard: beards?.[0] };
  const hair = (femininity ? typical.woman : typical.man) ?? null;
  return {
    ...recipe, slots: { main: null, off: null }, helmetVisible: false, greying: undefined, face: people[femininity ? "woman" : "man"],
    body: { ...recipe.body, build: { ...recipe.body.build, age: 0.45 }, skin: skins[typical.skin ?? 0], hair: hairs[typical.hair ?? 0], eyes: eyes[0], stubble: 0 },
    parts: { ...recipe.parts, hair: hasHair ? hair : null, beard: femininity ? null : (typical.beard ?? null) },
  };
}

const listFaces = (head: HeadBase): Shot[] => {
  const species = listSpecies().find((each) => findOwnHead(each) === head) ?? "human", { skins } = readSpecies(species);
  return SEXES.flatMap((femininity) => Object.keys(listFaceNames(head)).map((face) => {
    const recipe = makeHead(femininity);
    return { key: face, recipe: { ...recipe, styling: 2, head, face, body: { ...recipe.body, species, build: { ...recipe.body.build, age: 0.2 }, skin: skins[0], eyes: "#6a5234" } } };
  }));
};

const listRaces = (femininity: number): Shot[] => listSpecies().map((key) => {
  const recipe = suggestTypical(nameRace(key), "RANGER", femininity);
  return { key, recipe: { ...recipe, parts: { ...recipe.parts, cloak: null, shoulders: null } } };
});

/// Плащ і наплічники ховали б комір шерсті.
function listCats(): Shot[] {
  const typical = suggestTypical("TABAXI", "RANGER", 0), bare = { ...typical, parts: { ...typical.parts, cloak: null, shoulders: null } };
  return [{ key: null, recipe: bare }, ...CAT_BREED_NAMES.map((name) => ({ key: name, recipe: wearBreed(bare, name) }))];
}

const SHOTS: Record<PictureSet, Shot[]> = {
  cats: listCats(),
  "species-man": listRaces(0),
  "species-woman": listRaces(1),
  hair: SEXES.flatMap((femininity) => [null, ...listKeys(HAIRSTYLES)].map((key) => ({ key, recipe: makeHead(femininity, key), retouch: calmDown }))),
  beard: [null, ...listKeys(BEARDS)].map((key) => ({ key, recipe: makeHead(0, null, key), retouch: calmDown })),
  horns: [
    { key: null, recipe: makeHead(0), retouch: calmDown },
    { key: "usual", recipe: makeHead(0), retouch: (look) => ({ ...calmDown(look), wear: [...look.wear, "tiefling-horns"] }) },
    ...HORN_SHAPES.map((shape) => ({ key: shape, recipe: { ...makeHead(0), horns: { shape } }, retouch: calmDown })),
  ],
  face: HEAD_BASES.flatMap(listFaces),
  outfit: SEXES.flatMap((femininity) => listKeys(OUTFITS).map((key: Outfit) => {
    const recipe = suggestTypical("HUMAN", key === "knight" ? "FIGHTER" : nameRace(key), femininity);
    return { key, recipe: { ...recipe, parts: { ...recipe.parts, ...OUTFITS[key].parts, hair: "crop", beard: null } } };
  })),
};
const listCells = () => Object.fromEntries(Object.entries(SHOTS).map(([set, shots]) => [set, shots.map(({ key, recipe: { body, head = "human" } }) => nameCell(set as PictureSet, key, { ...body, head }))]));

const stage = new StudioStage(document.body.appendChild(document.createElement("canvas")));
const kit = new HeroKit("/world3d/figures", [0], false);
Reflect.set(kit, "hasShownFrame", true);
const sky = new Color();
stage.resize(SIDE, SIDE, 1);
stage.scene.children.forEach((part) => { if (part instanceof Mesh) part.visible = false; });
stage.scene.background = sky;

/// Кадр студії непрозорий. Прозорість — різниця між чорним і ясним тлом, прочитана до обробки кольору.
const SKY_LIGHT = 4;
const { passes } = Reflect.get(stage, "post") as { passes: { final: ShaderMaterial } };
const painted = passes.final, raw = painted.clone();
raw.fragmentShader = `varying vec2 vAt; uniform sampler2D uFrom; void main(){ gl_FragColor=vec4(texture2D(uFrom,vAt).rgb/${SKY_LIGHT.toFixed(1)},1.); }`;
painted.uniforms.uBloomShare.value = 0;

const sheet = Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
const pen = sheet.getContext("2d", { willReadFrequently: true })!;
function capture(pass: ShaderMaterial, light: number): ImageData {
  passes.final = pass;
  sky.setScalar(light);
  stage.render(0);
  pen.drawImage(stage.renderer.domElement, 0, 0);
  return pen.getImageData(0, 0, SIDE, SIDE);
}

let hero: TailoredHero | null = null, shown: { set: PictureSet; recipe: HeroRecipe } | null = null;
async function bring(set: PictureSet, at: number) {
  const { recipe, retouch } = SHOTS[set][at], made = buildLookFromRecipe(recipe), look = retouch?.(made) ?? made;
  hero?.dispose();
  hero = new TailoredHero(stage.shared, await kit.load(listParts(look)), look, () => 0, 0, true);
  hero.hold("rest");
  hero.setDetail(0);
  stage.scene.add(hero.root);
  shown = { set, recipe };
}

function aim() {
  const { set, recipe } = shown!, { rig, root } = hero!, tall = recipe.body.heightCm / 100;
  const place = (size: number, target: Vector3) => stage.look(target, YAWS[set] ?? YAW, 0, size / 2 / Math.tan((stage.camera.fov * Math.PI) / 360));
  if (set === "outfit") return place((OUTFIT_FRAME.top - OUTFIT_FRAME.bottom) * tall, new Vector3(0, ((OUTFIT_FRAME.top + OUTFIT_FRAME.bottom) / 2) * tall, 0));
  if (hasSteedBody(recipe.body.species)) return stage.look(new Vector3(0, 0.5 * tall, -0.2 * tall), 0.85, 0, (1.16 * tall) / 2 / Math.tan((stage.camera.fov * Math.PI) / 360));
  const { size, up } = FRAMES[set] ?? HEAD_FRAME;
  const scale = (Reflect.get(hero!, "headPlace") as Matrix4).getMaxScaleOnAxis();
  root.updateWorldMatrix(true, false);
  place(size * scale, rig.findRest("head").clone().add(new Vector3(0, 0.04 + up, 0.03).multiplyScalar(scale)).applyMatrix4(rig.readMatrix("head", new Matrix4())).applyMatrix4(root.matrixWorld));
}

/// Викликається, коли все попрошене в bring() уже доїхало.
function shoot(): string {
  hero!.setDetail(0);
  for (let at = 0; at < 90; at += 1) hero!.update({ spot: new Vector3(), yaw: 0, speed: 0, lookAt: new Vector3(0, shown!.recipe.body.heightCm / 107, 5) }, new Vector3(), 1 / 60);
  aim();
  capture(painted, 0);
  const color = capture(painted, 0), dark = capture(raw, 0).data, light = capture(raw, SKY_LIGHT).data;
  for (let at = 0; at < color.data.length; at += 4) {
    const alpha = 1 - (light[at + 1] - dark[at + 1]) / 255;
    for (let channel = at; channel < at + 3; channel += 1) color.data[channel] /= Math.max(alpha, 1 / 255);
    color.data[at + 3] = alpha * 255;
  }
  pen.putImageData(color, 0, 0);
  return sheet.toDataURL("image/png");
}

Object.assign(window, { stand: { listCells, bring, shoot } });
