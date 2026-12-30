import type { DataArrayTexture, IUniform, Texture } from "three";
import { findExpressionOwner, type HeadBase } from "@/rules/world3d/heroes/head-bases";
import { addActClips, loadMotionClips, type MotionClips } from "../motion/motion-clips";
import { CageLinks, linkChest } from "./cage";
import { loadCardMap, type CardPack } from "./card-hair";
import { CLOTH_LAYERS } from "./costume-material";
import { paintSkinSpread, type HeadTextures } from "./head-material";
import { loadBody, loadHeroLibrary, readMorphs, type Figure, type HeroLibrary, type MorphPack, type OpenMorphs } from "./hero-library";
import { loadHeroPack } from "./hero-pack";
import { buildGrain, loadClothLayers, loadHeadShape, loadHeadTone, loadSkinMaps, readGrain, readMarks } from "./hero-textures";
import { FORGET_MS, SharpMap } from "./sharp-map";
import type { SkinTextures } from "./skin-material";
import { findCardHair, findStrandFile } from "./strand-detail";
import type { HeadMorphPack, HeadMorphs, HeadPack, PropPack, StrandPack, WearPack } from "./tailored-parts";

export type Detail = 0 | 1 | 2 | 3;
/// Назви файлів, з яких складається герой; однакове для різних героїв завантажується один раз.
export type HeroParts = { head: HeadBase; figures: readonly Figure[]; face: string | null; strands: readonly string[]; wear: readonly string[]; props: readonly string[] };
export type HeroGrade = { head: HeadPack; morphs: readonly HeadMorphs[]; expressions: OpenMorphs | null; wear: readonly WearPack[]; props: ReadonlyMap<string, PropPack>; strands: ReadonlyMap<string, StrandPack | CardPack> };
export type HeroCommon = { library: HeroLibrary; motion: MotionClips; cloth: IUniform<DataArrayTexture>; skin: SkinTextures; spread: Texture; links: CageLinks; chestLinks: CageLinks; meshes: MeshLoad };
/// Скільки байтів відеопамʼяті займають сітки й пасма всіх героїв разом; понад most запасних рівнів не тримають.
export type MeshLoad = { bytes: number; readonly most: number };
/// grades поповнюється на ходу: ask просить рівень, а герой доти стоїть із тим, що вже має.
export type HeroAssets = HeroCommon & { heads: HeadTextures; grades: ReadonlyMap<Detail, HeroGrade>; ask: (detail: Detail, isClose?: boolean, isMarked?: boolean) => void };

const LIGHT_SIZE = 512;
/// Рельєф основ понад clearHeads: у гурті з багатьох видів кожен зайвий вид коштує вчетверо менше.
const CROWD_SIZE = 256;
const LIGHT_GRAIN = "-256";
/// З цієї відстані видно різницю між легкими й повними картами.
const SHARP_DETAIL = 1;
/// Міміку видно лише зблизька; її пакет чекає першого кадру.
const FACE_DETAIL = 1;
const RETRY_MS = 15_000;
/// Крила доїздять після першого кадру: доти герой стоїть без них.
export const isWings = (name: string) => name.endsWith("-wings");
/// Межі відеопамʼяті за профілем: найбільший бік карт, скільки основ голови водночас мають повні, скільком основам, крім людської, вистачає місця на легкі без зменшення, скільки мс повні чекають без ужитку і скільки байтів геометрії дозволяє запасні рівні. Де бік не більший за легку карту, повної нема.
/// Набір файлів той самий, що Graphics.quality: «Ultra» бере high, «Економний» — light.
const LIMITS = {
  light: { sharpHeads: 0, clearHeads: 3, head: 512, cloth: 256, skin: 256, forgetsAfter: FORGET_MS, meshes: 17_500_000 },
  high: { sharpHeads: 2, clearHeads: 5, head: 1024, cloth: 512, skin: 512, forgetsAfter: 5000, meshes: Infinity },
  lightStudio: { sharpHeads: 0, clearHeads: Infinity, head: 512, cloth: 512, skin: 512, forgetsAfter: Infinity, meshes: Infinity },
  highStudio: { sharpHeads: Infinity, clearHeads: Infinity, head: 2048, cloth: 1024, skin: 1024, forgetsAfter: Infinity, meshes: Infinity },
} as const;

/// Спільна комора героїв: віддає складники й пам'ятає вже завантажене. Герой готовий із найлегшим рівнем і легкими картами, решту просить камера.
export class HeroKit {
  private readonly kept = new Map<string, Promise<unknown>>();
  private readonly ready = new Map<string, HeroAssets>();
  private readonly textures = new Set<Texture>();
  private readonly sharp = new Map<string, SharpMap>();
  private readonly shapes = new Map<string, HeadTextures["shape"]>();
  /// Основи за чергою появи; людська завжди перша.
  private readonly heads = new Set<string>();
  private readonly limits: (typeof LIMITS)[keyof typeof LIMITS];
  private readonly restUntil = new Map<string, number>();
  private marks: ImageBitmap | null = null;
  private hasShownFrame = false;
  private isDisposed = false;

  constructor(private readonly root: string, readonly details: readonly Detail[], isLight: boolean) {
    const quality = isLight ? "light" : "high";
    /// Майстерня тримає героя в одному рівні, сцена — у кількох.
    this.limits = LIMITS[details.length > 1 ? quality : `${quality}Studio`];
  }

  /// Уже завантажена збірка або null: доти на полі стоїть фігурка.
  peek = (parts: HeroParts): HeroAssets | null => this.ready.get(JSON.stringify(parts)) ?? null;

  async load(parts: HeroParts): Promise<HeroAssets> {
    const first = Math.max(...this.details) as Detail;
    const [assets] = await Promise.all([this.gather(parts, first), first <= SHARP_DETAIL && this.sharpen(parts.head)]);
    return assets;
  }

  /// Майстерня показує одного героя: повні карти решти основ звільняються одразу.
  keepSharp(heads: readonly HeroParts["head"][]) {
    const names = heads.map((head) => `head/${head}`);
    this.listSharpHeads().forEach(([name, map]) => names.includes(name) || map.forget());
  }

  /// Речі без самого героя: їх тримає й модель із файлу.
  loadProps = async (names: readonly string[], detail: Detail): Promise<ReadonlyMap<string, PropPack>> =>
    new Map(await Promise.all(names.map(async (name) => [name, await this.open<PropPack>(`props/${name}-${detail}`)] as const)));

  /// Удари, закляття й інші дії: просити після першого кадру — звідти ж починаються й власні карти основ. Повторний виклик нічого не вантажить, а після збою пробує знову.
  async loadActs(signal?: AbortSignal): Promise<void> {
    this.hasShownFrame = true;
    try {
      await this.keep("acts", async () => addActClips((await this.loadCommon()).motion, this.root, signal));
    } catch (error) {
      /// Скасувала попередня сцена, а цій рухи ще потрібні.
      if ((error as Error).name === "AbortError" && !signal?.aborted) return this.loadActs(signal);
      throw error;
    }
  }

  dispose() {
    this.isDisposed = true;
    this.sharp.forEach((map) => map.dispose());
    this.textures.forEach((texture) => texture.dispose());
    this.textures.clear();
    this.kept.clear();
    this.ready.clear();
  }

  private gather(parts: HeroParts, first: Detail): Promise<HeroAssets> {
    const key = JSON.stringify(parts);
    return this.keep(`hero/${key}`, async () => {
      const assets = await this.collect(parts, first).catch((error: unknown) => this.loadHuman(parts, error));
      if (!this.isDisposed) this.ready.set(key, assets);
      return assets;
    });
  }

  private async collect(parts: HeroParts, first: Detail): Promise<HeroAssets> {
    const [common, bodies, heads, grade] = await Promise.all([this.loadCommon(), this.loadBodies(parts.figures), this.loadHeads(parts.head), this.loadGrade(parts, first)]);
    const grades = new Map([[first, grade]]);
    return { ...common, library: { ...common.library, bodies }, heads, grades, ask: this.buildAsk(parts, grades) };
  }

  /// Без форми своєї голови герой до кінця сцени стоїть із людською.
  private loadHuman(parts: HeroParts, error: unknown): Promise<HeroAssets> {
    if (parts.head === "human") throw error;
    console.error(`Голова «${parts.head}» не завантажилась, лишаємо людську`, error);
    return this.load({ ...parts, head: "human", face: null });
  }

  /// Прохання щокадру продовжує строк повним картам: без нього вони звільняються.
  private buildAsk(parts: HeroParts, grades: Map<Detail, HeroGrade>) {
    const key = JSON.stringify(parts);
    return (detail: Detail, isClose = false, isMarked = false) => {
      if (detail <= SHARP_DETAIL) this.askSharp(parts.head);
      else if (isClose) this.listSharp(parts.head).forEach((map) => map.hold());
      if (this.hasShownFrame) {
        this.bring(`Рельєф голови ${parts.head}`, () => this.loadOwnShape(parts.head));
        if (isMarked) this.bring("Зразки міток", this.loadMarks);
        if (detail <= FACE_DETAIL && grades.get(detail)?.expressions === null) this.bring(`Міміка рівня ${detail} героя ${key}`, async () => {
          const expressions = await this.loadExpressions(parts.head, detail);
          grades.set(detail, { ...grades.get(detail)!, expressions });
        });
      }
      const wings = parts.wear.filter(isWings);
      if (this.hasShownFrame && wings.length && grades.get(detail)?.wear.every(({ slot }) => slot !== "wings")) this.bring(`Крила рівня ${detail} героя ${key}`, async () => {
        const packs = await this.loadWear(wings, detail);
        const grade = grades.get(detail)!;
        grades.set(detail, { ...grade, wear: [...grade.wear, ...packs] });
      });
      if (!grades.has(detail) && this.details.includes(detail)) this.bring(`Рівень ${detail} героя ${key}`, async () => grades.set(detail, await this.loadGrade(parts, detail)));
    };
  }

  /// Вантажить один раз, після збою — з перепочинком.
  private bring(name: string, load: () => Promise<unknown>) {
    if (this.isDisposed || (this.restUntil.get(name) ?? 0) > performance.now()) return;
    this.restUntil.set(name, Infinity);
    load().catch((error: unknown) => {
      this.restUntil.set(name, performance.now() + RETRY_MS);
      console.error(`Не завантажилось: ${name}`, error);
    });
  }

  private async sharpen(head: HeroParts["head"]) {
    await Promise.all([this.loadCommon(), this.loadHeads(head), this.loadOwnShape(head).catch((error: unknown) => console.error(`Рельєф голови ${head} не завантажився`, error))]);
    await Promise.all(this.askSharp(head));
  }

  private askSharp = (head: HeroParts["head"]) => (this.isDisposed ? [] : this.listSharp(head).map((map) => map.ask()));

  private listSharp = (head: HeroParts["head"]) => [`head/${head}`, "tone", "cloth", "skin", "grain"].flatMap((name) => this.sharp.get(name) ?? []);

  private listSharpHeads = () => [...this.sharp].filter(([name, { isFull }]) => isFull && name.startsWith("head/"));

  /// Матеріали тримають спільну комірку uniform, тож карта змінюється в усіх героїв без нової компіляції.
  private async openMap<Map extends Texture>(name: string, most: number, load: (size: string, most: number) => Promise<Map>, light = `-${LIGHT_SIZE}`): Promise<IUniform<Map>> {
    const bring = async (isFull: boolean) => this.own(await load(isFull ? "" : light, most));
    const cell = { value: await bring(false) };
    const { limits } = this;
    if (most > LIGHT_SIZE) this.sharp.set(name, new SharpMap(cell, { load: bring, free: this.free, hasRoom: () => !name.startsWith("head/") || this.listSharpHeads().length < limits.sharpHeads, forgetsAfter: limits.forgetsAfter }));
    return cell;
  }

  /// Одна тканина на всіх: її ж беруть речі в руках моделей із файлу.
  openCloth = () => this.keep("cloth", () => this.openMap("cloth", this.limits.cloth, (size, most) => loadClothLayers(`${this.root}/cloth-layers${size}.webp`, CLOTH_LAYERS, undefined, most)));

  private loadGrain = () => this.keep("grain", () => this.openMap("grain", this.limits.head, async (size) => buildGrain(await this.readGrain(size)), LIGHT_GRAIN));

  /// Те саме зображення йде і в зерно тіла, і в шар голови: файл читається один раз.
  private readGrain = (size: string) => this.keep(`grain-image${size}`, () => readGrain(this.root, size));

  /// Своє в кожної основи — лише рельєф і форма; фарба, шорсткість і зморшки спільні.
  private loadHeads = (head: HeroParts["head"]) => this.keep(`heads/${head}`, async (): Promise<HeadTextures> => {
    const [human, tone] = await Promise.all([this.loadOwnShape("human"), this.loadTone()]);
    return { shape: head === "human" ? human : this.lendShape(head, human), tone };
  });

  /// Доки власних карт основи нема, вона показує людський рельєф: перший кадр їх не чекає. Людська карта змінюється сама, тож беремо поточну.
  private lendShape(head: HeroParts["head"], human: HeadTextures["shape"]): HeadTextures["shape"] {
    const { shapes } = this;
    return { get value() { return (shapes.get(head) ?? human).value; } };
  }

  private loadOwnShape = (head: HeroParts["head"]) => this.keep(`shape/${head}`, async () => {
    const light = [...this.heads.add(head)].indexOf(head) > this.limits.clearHeads ? CROWD_SIZE : LIGHT_SIZE;
    const shape = await this.openMap(`head/${head}`, this.limits.head, (size, most) => loadHeadShape(this.root, head, size, size ? light : most));
    this.shapes.set(head, shape);
    return shape;
  });

  private loadTone = () => this.keep("tone", () => this.openMap("tone", this.limits.head, this.readTone));

  private readTone = (size: string, most: number) => loadHeadTone(this.root, size, this.readGrain(size && LIGHT_GRAIN), most, () => this.marks);

  /// Зразки їдуть у вільній альфі спільної фарби, а пікселів у пам'яті вже нема: карта тієї самої якості читається вдруге. Якщо тим часом стала інша, вона вже зі зразками.
  private loadMarks = async () => {
    const tone = await this.loadTone();
    this.marks ??= await readMarks(this.root);
    const marked = this.own(await this.readTone(this.sharp.get("tone")?.isFull ? "" : `-${LIGHT_SIZE}`, this.limits.head));
    const isLate = tone.value.userData.hasMarks;
    this.free(isLate ? marked : tone.value);
    if (!isLate) tone.value = marked;
  };

  /// Чужого тіла герой не чекає: сцена з самих героїнь не вантажить чоловічого.
  private async loadBodies(figures: readonly Figure[]): Promise<HeroLibrary["bodies"]> {
    return Object.fromEntries(await Promise.all(figures.map(async (figure) => [figure, await this.keep(`body-${figure}`, () => loadBody(this.root, figure))] as const)));
  }

  private loadCommon = () => this.keep("common", async (): Promise<HeroCommon> => {
    const [library, motion, cloth, body, grain] = await Promise.all([loadHeroLibrary(this.root), loadMotionClips(this.root), this.openCloth(), this.openMap("skin", this.limits.skin, (size, most) => loadSkinMaps(this.root, size, most)), this.loadGrain()]);
    return { library, motion, cloth, skin: { body, grain }, spread: this.own(paintSkinSpread()), links: new CageLinks(library.author.spots, library.core.body, 0.03, 0.035, 0.02), chestLinks: linkChest(library.author.spots, library.core.body), meshes: { bytes: 0, most: this.limits.meshes } };
  });

  private async loadGrade({ head, face, wear, props, strands }: HeroParts, detail: Detail): Promise<HeroGrade> {
    const [headPack, morphs, expressions, wears, things, locks] = await Promise.all([
      this.open<HeadPack>(`head/human-${detail}`),
      Promise.all(["human-morphs", ...(face ? [`${head}-${face}`] : [])].map(async (name) => {
        const pack = await this.open<HeadMorphPack>(`head/${name}-${detail}`);
        return { ...readMorphs(pack), eyes: pack.eyes };
      })),
      this.hasShownFrame && detail <= FACE_DETAIL ? this.loadExpressions(head, detail) : null,
      /// Майстерня має один рівень і одного героя, тож крила бере одразу.
      this.loadWear(this.details.length > 1 ? wear.filter((name) => !isWings(name)) : wear, detail),
      this.loadProps(props, detail),
      Promise.all(strands.flatMap((name) => findStrandFile(name, detail) ?? []).map(async (file) => [file, findCardHair(file) ? await this.openCards(file, findCardHair(file)!) : await this.open<StrandPack>(`strands/${file}`)] as const)),
    ]);
    return { head: headPack, morphs, expressions, wear: wears, props: things, strands: new Map(locks) };
  }

  private loadWear = (names: readonly string[], detail: Detail) => Promise.all(names.map((name) => this.open<WearPack>(`wear/${name}-${detail}`)));

  private loadExpressions = (head: HeroParts["head"], detail: Detail) => this.open<MorphPack>(`head/${findExpressionOwner(head)}-expressions-${detail}`).then(readMorphs);

  private openCards = async (file: string, name: string): Promise<CardPack> => {
    const [pack, map] = await Promise.all([this.open<CardPack>(`strands/${file}`), this.keep(name, async () => this.own(await loadCardMap(this.root, name)))]);
    return Object.assign(pack, { map });
  };

  private open = <Pack>(name: string) => this.keep(`${name}.bin`, () => loadHeroPack(`${this.root}/${name}.bin`)) as Promise<Pack>;

  /// Текстура, що дійшла вже після виходу, звільняється одразу.
  private own = <Map extends Texture>(texture: Map): Map => {
    if (this.isDisposed) texture.dispose();
    else this.textures.add(texture);
    return texture;
  };

  private free = (texture: Texture) => {
    texture.dispose();
    this.textures.delete(texture);
  };

  /// Невдале завантаження забувається: наступна спроба почне його знову.
  private keep<Value>(name: string, load: () => Promise<Value>): Promise<Value> {
    const known = this.kept.get(name);
    if (known) return known as Promise<Value>;
    const loaded = load();
    this.kept.set(name, loaded);
    loaded.catch(() => this.kept.delete(name));
    return loaded;
  }
}
