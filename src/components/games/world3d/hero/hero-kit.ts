import type { DataArrayTexture, IUniform, Texture } from "three";
import { addActClips, loadMotionClips, type MotionClips } from "../motion/motion-clips";
import { CageLinks } from "./cage";
import { CLOTH_LAYERS } from "./costume-material";
import { paintSkinSpread, type HeadTextures } from "./head-material";
import { loadBody, loadHeroLibrary, readMorphs, type Figure, type HeroLibrary } from "./hero-library";
import { loadHeroPack } from "./hero-pack";
import { loadClothLayers, loadGrain, loadHeadMaps, loadSkinMaps } from "./hero-textures";
import type { SkinTextures } from "./skin-material";
import { findStrandFile } from "./strand-detail";
import type { HeadMorphPack, HeadMorphs, HeadPack, PropPack, StrandPack, WearPack } from "./tailored-parts";

export type Detail = 0 | 1 | 2 | 3;
/// Назви файлів, з яких складається герой; однакове для різних героїв завантажується один раз.
export type HeroParts = { head: "human"; figures: readonly Figure[]; strands: readonly string[]; wear: readonly string[]; props: readonly string[] };
export type HeroGrade = { head: HeadPack; morphs: HeadMorphs; wear: readonly WearPack[]; props: ReadonlyMap<string, PropPack>; strands: ReadonlyMap<string, StrandPack> };
export type HeroCommon = { library: HeroLibrary; motion: MotionClips; cloth: IUniform<DataArrayTexture>; skin: SkinTextures; spread: Texture; links: CageLinks };
/// grades поповнюється на ходу: ask просить рівень, а герой доти стоїть із тим, що вже має.
export type HeroAssets = HeroCommon & { heads: HeadTextures; grades: ReadonlyMap<Detail, HeroGrade>; ask: (detail: Detail) => void };

const LIGHT_MAPS = "-512";
/// З цієї відстані видно різницю між легкими й повними картами.
const SHARP_DETAIL = 1;
const RETRY_MS = 15_000;

/// Спільна комора героїв: віддає складники й пам'ятає вже завантажене. Герой готовий із найлегшим рівнем і легкими картами, решту просить камера.
export class HeroKit {
  private readonly kept = new Map<string, Promise<unknown>>();
  private readonly ready = new Map<string, HeroAssets>();
  private readonly textures = new Set<Texture>();
  private isDisposed = false;

  constructor(private readonly root: string, readonly details: readonly Detail[], private readonly isLight: boolean) {}

  /// Уже завантажена збірка або null: доти на полі стоїть фігурка.
  peek = (parts: HeroParts): HeroAssets | null => this.ready.get(JSON.stringify(parts)) ?? null;

  load(parts: HeroParts): Promise<HeroAssets> {
    const key = JSON.stringify(parts);
    return this.keep(`hero/${key}`, async () => {
      const first = Math.max(...this.details) as Detail;
      const [common, bodies, heads, grade] = await Promise.all([this.loadCommon(), this.loadBodies(parts.figures), this.loadHeads(parts.head), this.loadGrade(parts, first), first <= SHARP_DETAIL && this.sharpen(parts.head)]);
      const grades = new Map([[first, grade]]);
      const assets = { ...common, library: { ...common.library, bodies }, heads, grades, ask: this.buildAsk(parts, grades) };
      if (!this.isDisposed) this.ready.set(key, assets);
      return assets;
    });
  }

  /// Речі без самого героя: їх тримає й модель із файлу.
  loadProps = async (names: readonly string[], detail: Detail): Promise<ReadonlyMap<string, PropPack>> =>
    new Map(await Promise.all(names.map(async (name) => [name, await this.open<PropPack>(`props/${name}-${detail}`)] as const)));

  /// Удари, закляття й інші дії: просити після першого кадру. Повторний виклик нічого не вантажить, а після збою пробує знову.
  async loadActs(signal?: AbortSignal): Promise<void> {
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
    this.textures.forEach((texture) => texture.dispose());
    this.textures.clear();
    this.kept.clear();
    this.ready.clear();
  }

  /// Герой просить рівень щокадру, доки не отримає; після збою — перепочинок, а не шквал запитів.
  private buildAsk(parts: HeroParts, grades: Map<Detail, HeroGrade>) {
    const restUntil = new Map<Detail, number>();
    return (detail: Detail) => {
      if (this.isDisposed || grades.has(detail) || !this.details.includes(detail) || (restUntil.get(detail) ?? 0) > performance.now()) return;
      restUntil.set(detail, Infinity);
      if (detail <= SHARP_DETAIL) void this.sharpen(parts.head);
      this.loadGrade(parts, detail).then((grade) => grades.set(detail, grade), (error: unknown) => {
        restUntil.set(detail, performance.now() + RETRY_MS);
        console.error(`Рівень ${detail} героя не завантажився`, error);
      });
    };
  }

  /// Матеріали тримають спільну комірку uniform, тож повна карта з'являється в усіх героїв без нової компіляції. Без неї герой лишається з легкою.
  private async sharpen(head: HeroParts["head"]) {
    if (this.isLight) return;
    try {
      const [{ cloth, skin }, { maps }] = await Promise.all([this.loadCommon(), this.loadHeads(head)]);
      await Promise.all([
        this.replaceMap(maps, `head/${head}`, () => loadHeadMaps(`${this.root}/head/${head}`)),
        this.replaceMap(cloth, "cloth", () => this.loadCloth("")),
        this.replaceMap(skin.body, "skin", () => loadSkinMaps(this.root)),
      ]);
    } catch (error) {
      console.error("Повні карти героя не завантажились", error);
    }
  }

  private replaceMap = (cell: IUniform<DataArrayTexture>, name: string, load: () => Promise<DataArrayTexture>) => this.keep(`full/${name}`, async () => {
    const full = this.own(await load());
    if (this.isDisposed) return;
    this.textures.delete(cell.value);
    cell.value.dispose();
    cell.value = full;
  });

  private loadCloth = (size: string) => loadClothLayers(`${this.root}/cloth-layers${size}.webp`, CLOTH_LAYERS);

  private loadGrain = () => this.keep("grain", async () => this.own(await loadGrain(this.root)));

  private loadHeads = (head: string) => this.keep(`heads/${head}`, async (): Promise<HeadTextures> => {
    const [maps, grain] = await Promise.all([loadHeadMaps(`${this.root}/head/${head}`, LIGHT_MAPS), this.loadGrain()]);
    return { maps: { value: this.own(maps) }, grain };
  });

  /// Чужого тіла герой не чекає: сцена з самих героїнь не вантажить чоловічого.
  private async loadBodies(figures: readonly Figure[]): Promise<HeroLibrary["bodies"]> {
    return Object.fromEntries(await Promise.all(figures.map(async (figure) => [figure, await this.keep(`body-${figure}`, () => loadBody(this.root, figure))] as const)));
  }

  private loadCommon = () => this.keep("common", async (): Promise<HeroCommon> => {
    const [library, motion, cloth, body, grain] = await Promise.all([loadHeroLibrary(this.root), loadMotionClips(this.root), this.loadCloth(LIGHT_MAPS).then(this.own), loadSkinMaps(this.root, LIGHT_MAPS).then(this.own), this.loadGrain()]);
    return { library, motion, cloth: { value: cloth }, skin: { body: { value: body }, grain }, spread: this.own(paintSkinSpread()), links: new CageLinks(library.author.spots, library.core.body, 0.03, 0.035, 0.02) };
  });

  private async loadGrade({ head, wear, props, strands }: HeroParts, detail: Detail): Promise<HeroGrade> {
    const [headPack, morphs, wears, things, locks] = await Promise.all([
      this.open<HeadPack>(`head/${head}-${detail}`),
      this.open<HeadMorphPack>(`head/${head}-morphs-${detail}`).then((pack) => ({ ...readMorphs(pack), eyes: pack.eyes })),
      Promise.all(wear.map((name) => this.open<WearPack>(`wear/${name}-${detail}`))),
      this.loadProps(props, detail),
      Promise.all(strands.flatMap((name) => findStrandFile(name, detail) ?? []).map(async (file) => [file, await this.open<StrandPack>(`strands/${file}`)] as const)),
    ]);
    return { head: headPack, morphs, wear: wears, props: things, strands: new Map(locks) };
  }

  private open = <Pack>(name: string) => this.keep(`${name}.bin`, () => loadHeroPack(`${this.root}/${name}.bin`)) as Promise<Pack>;

  /// Текстура, що дійшла вже після виходу, звільняється одразу.
  private own = <Map extends Texture>(texture: Map): Map => {
    if (this.isDisposed) texture.dispose();
    else this.textures.add(texture);
    return texture;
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
