import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeroKit, type HeroParts } from "@/components/games/world3d/hero/hero-kit";

type Texture = { name: string; isDisposed: boolean; dispose(): void };
const server = vi.hoisted(() => ({ asked: [] as string[], held: new Map<string, () => void>(), broken: new Set<string>(), textures: [] as Texture[], reliefSizes: {} as Record<string, number | undefined> }));

const answer = vi.hoisted(() => async (name: string) => {
  server.asked.push(name);
  await new Promise<void>((done) => server.held.set(name, done));
  if (server.broken.has(name)) throw new Error(name);
});
const buildTexture = vi.hoisted(() => (name: string): Texture => {
  const texture = { name, isDisposed: false, dispose() { this.isDisposed = true; } };
  server.textures.push(texture);
  return texture;
});
const sendTexture = vi.hoisted(() => async (name: string): Promise<Texture> => {
  await answer(name);
  return buildTexture(name);
});

vi.mock("@/components/games/world3d/hero/hero-pack", () => ({ loadHeroPack: async (url: string) => { const name = url.replace("/f/", "").replace(".bin", ""); await answer(name); return { name, read: () => [] }; } }));
vi.mock("@/components/games/world3d/hero/hero-textures", () => ({
  loadClothLayers: (url: string) => sendTexture(url.replace("/f/", "").replace(".webp", "")),
  readGrain: async (_root: string, size = "") => { await answer(`grain${size}`); return `grain${size}`; },
  buildGrain: buildTexture,
  loadHeadShape: (_root: string, head: string, size = "", most?: number) => {
    server.reliefSizes[`${head}${size}`] = most;
    return sendTexture(`head/${head}-shape${size}`);
  },
  loadHeadTone: async (_root: string, size = "", _grain?: unknown, _most?: number, findMarks: () => unknown = () => null) => {
    const tone = await sendTexture(`tone${size}`);
    return Object.assign(tone, { userData: { hasMarks: !!findMarks() } });
  },
  readMarks: async () => { await answer("head/marks"); return "marks"; },
  loadSkinMaps: (_root: string, size = "") => sendTexture(`skin${size}`),
}));
vi.mock("@/components/games/world3d/hero/card-hair", () => ({ loadCardMap: (_root: string, name: string) => sendTexture(`strands/${name}`) }));
vi.mock("@/components/games/world3d/hero/hero-library", () => ({
  loadHeroLibrary: async () => ({ core: { body: 0 }, author: { spots: [], height: 1.8 }, bodies: {}, traits: {} }),
  loadBody: async (_root: string, figure: string) => { await answer(`body-${figure}`); return { figure }; },
  readMorphs: () => ({}),
}));
vi.mock("@/components/games/world3d/motion/motion-clips", () => ({ loadMotionClips: async () => ({}), addActClips: async (_motion: unknown, _root: string, signal?: AbortSignal) => { await answer("motion-acts"); signal?.throwIfAborted(); } }));
vi.mock("@/rules/world3d/heroes/head-bases", () => ({ findExpressionOwner: (head: string) => head }));
vi.mock("@/components/games/world3d/hero/cage", () => ({ CageLinks: class {}, linkChest: () => ({}) }));

const PARTS: HeroParts = { head: "human", figures: ["male"], face: null, strands: ["hair-crop", "lashes"], wear: ["coat"], props: ["sword"] };
const waitForReal = setTimeout;
const settle = () => new Promise((done) => waitForReal(done));

async function deliver(isWanted: (name: string) => boolean = () => true) {
  for (let round = 0; round < 6; round += 1) {
    await settle();
    [...server.held].filter(([name]) => isWanted(name)).forEach(([name, send]) => { server.held.delete(name); send(); });
  }
  await settle();
}

beforeEach(() => {
  server.asked.length = server.textures.length = 0;
  server.held.clear();
  server.broken.clear();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("комора героїв", () => {
  it("показує героя після найлегшого рівня й легких карт, решту чекає на прохання", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const loading = kit.load(PARTS);
    expect(kit.peek(PARTS)).toBeNull();
    await deliver();
    const hero = await loading;
    expect(kit.peek(PARTS)).toBe(hero);
    expect([...hero.grades.keys()]).toEqual([3]);
    expect(server.asked).toContain("strands/hair-crop-far");
    expect(server.asked.filter((name) => /-[012]$|lashes|^cloth-layers$|shape$|^skin$|^tone$/.test(name))).toEqual([]);

    hero.ask(1);
    hero.ask(1);
    await deliver();
    expect([...hero.grades.keys()]).toEqual([3, 1]);
    expect(server.asked.filter((name) => name === "wear/coat-1")).toHaveLength(1);
    expect(server.asked.some((name) => name.endsWith("-2"))).toBe(false);
  });

  it("зачіска картками має свій файл на кожен рівень, одну текстуру на всі й звільняє її", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const loading = kit.load({ ...PARTS, strands: ["hair-wave"] });
    await deliver();
    const hero = await loading;
    hero.ask(1);
    await deliver();
    expect([...hero.grades].map(([detail, { strands }]) => [detail, [...strands.keys()]])).toEqual([[3, ["hair-wave-3"]], [1, ["hair-wave-1"]]]);
    expect(server.asked.filter((name) => name === "strands/hair-wave")).toHaveLength(1);
    const map = server.textures.find(({ name }) => name === "strands/hair-wave")!;
    expect([...hero.grades.values()].flatMap(({ strands }) => [...strands.values()]).every((pack) => "map" in pack && (pack.map as unknown) === map)).toBe(true);
    kit.dispose();
    expect(map.isDisposed).toBe(true);
  });

  it.each([
    ["самі героїні", [["female"]], ["body-female"]],
    ["самі герої", [["male"]], ["body-male"]],
    ["і героїня, і герой", [["female"], ["male"]], ["body-female", "body-male"]],
    ["постать між ними", [["male", "female"]], ["body-female", "body-male"]],
  ] as const)("%s: вантажить лише потрібні тіла, кожне один раз", async (_, crowd, bodies) => {
    const kit = new HeroKit("/f", [3], true);
    const loading = Promise.all(crowd.map((figures) => kit.load({ ...PARTS, figures })));
    await deliver();
    const heroes = await loading;
    expect(server.asked.filter((name) => name.startsWith("body-")).sort()).toEqual(bodies);
    heroes.forEach(({ library }, at) => expect(Object.keys(library.bodies)).toEqual(crowd[at]));
  });

  it("обірване тіло героїні не чіпає героя, що вже стоїть, і вантажиться з другої спроби", async () => {
    const kit = new HeroKit("/f", [3], true);
    const lady: HeroParts = { ...PARTS, figures: ["female"] };
    const loading = kit.load(PARTS);
    await deliver();
    const hero = await loading;
    server.broken.add("body-female");
    const failed = expect(kit.load(lady)).rejects.toThrow("body-female");
    await deliver();
    await failed;
    expect(kit.peek(PARTS)).toBe(hero);
    expect(kit.peek(lady)).toBeNull();

    server.broken.clear();
    const again = kit.load(lady);
    await deliver();
    expect(Object.keys((await again).library.bodies)).toEqual(["female"]);
    expect(server.asked.filter((name) => name === "body-male")).toHaveLength(1);
  });

  it("обличчя вантажить разом із рівнем героя, а міміку — лише для портрета", async () => {
    const kit = new HeroKit("/f", [0, 3], true);
    kit.loadActs().catch(() => undefined);
    const loading = kit.load({ ...PARTS, face: "face-lady" });
    await deliver();
    expect(server.asked).toContain("head/human-face-lady-3");
    expect(server.asked.some((name) => name.includes("expressions"))).toBe(false);
    (await loading).ask(0);
    await deliver();
    expect(server.asked).toEqual(expect.arrayContaining(["head/human-face-lady-0", "head/human-expressions-0"]));
  });

  it.each([["майстерня", [0], 0], ["сцена, де герой одразу зблизька", [0, 3], 3]] as const)("%s: міміка чекає першого кадру й приходить до того самого рівня", async (_, details, first) => {
    const kit = new HeroKit("/f", details, false);
    const listMoods = () => server.asked.filter((name) => name.includes("expressions"));
    const loading = kit.load(PARTS);
    await deliver();
    const hero = await loading;
    expect([...hero.grades.keys()]).toEqual([first]);
    hero.ask(0);
    await deliver();
    const plain = hero.grades.get(0)!;
    expect(plain.expressions).toBeNull();
    expect(listMoods()).toEqual([]);

    void kit.loadActs();
    hero.ask(0);
    hero.ask(0);
    await deliver();
    expect(listMoods()).toEqual(["head/human-expressions-0"]);
    expect(hero.grades.get(0)).toEqual({ ...plain, expressions: {} });
    expect(hero.grades.get(0)!.wear).toBe(plain.wear);
  });

  it.each([["телефон", [2, 3], true], ["комп'ютер", [1, 2, 3], false]] as const)("%s: до першого кадру крил не просить, потім бере їх до кожного рівня по разу", async (_, details, isLight) => {
    const kit = new HeroKit("/f", details, isLight);
    const listWings = () => server.asked.filter((name) => name.includes("wings"));
    const loading = kit.load({ ...PARTS, wear: ["coat", "bird-wings"] });
    await deliver();
    const hero = await loading;
    hero.ask(3);
    await deliver();
    expect(listWings()).toEqual([]);
    void kit.loadActs();
    for (const detail of [3, 3, 2] as const) { hero.ask(detail); await deliver(); }
    hero.ask(2);
    await deliver();
    expect(listWings()).toEqual(["wear/bird-wings-3", "wear/bird-wings-2"]);
    expect(hero.grades.get(3)!.wear).toHaveLength(2);
  });

  it("у майстерні крила є одразу", async () => {
    const loading = new HeroKit("/f", [0], false).load({ ...PARTS, wear: ["bird-wings"] });
    await deliver();
    expect((await loading).grades.get(0)!.wear).toHaveLength(1);
  });

  it("обірвані крила не ховають героя", async () => {
    server.broken.add("wear/bird-wings-3");
    const kit = new HeroKit("/f", [2, 3], true);
    const loading = kit.load({ ...PARTS, wear: ["coat", "bird-wings"] });
    await deliver();
    const hero = await loading;
    void kit.loadActs();
    hero.ask(3);
    await deliver();
    expect(hero.grades.get(3)!.wear).toHaveLength(1);
  });

  const ORC: HeroParts = { ...PARTS, head: "orc" as HeroParts["head"], face: "face-tusker" };

  it("форму голови виду просить до першого кадру, її карти — після, а сітку й повзунки ділить із людською", async () => {
    const kit = new HeroKit("/f", [0, 3], true);
    const loading = Promise.all([kit.load(ORC), kit.load(PARTS)]);
    await deliver();
    const [orc] = await loading;
    const heads = () => server.asked.filter((name) => name.startsWith("head/")).sort();
    expect(heads()).toEqual(["head/human-3", "head/human-morphs-3", "head/human-shape-512", "head/orc-face-tusker-3"]);
    void kit.loadActs();
    orc.ask(0);
    await deliver();
    expect(heads()).toEqual(expect.arrayContaining(["head/orc-face-tusker-0", "head/orc-expressions-0", "head/orc-shape-512"]));
  });

  it("без форми своєї голови герой виходить із людською, а не зникає", async () => {
    server.broken.add("head/orc-face-tusker-3");
    const kit = new HeroKit("/f", [2, 3], true);
    const loading = kit.load(ORC);
    await deliver();
    const hero = await loading;
    expect(kit.peek(ORC)).toBe(hero);
    expect(hero.heads).toBe((await kit.load(PARTS)).heads);
    expect(console.error).toHaveBeenCalled();
  });

  it("у майстерні без власного рельєфу герой стоїть із людським", async () => {
    server.broken.add("head/orc-shape-512");
    const loading = new HeroKit("/f", [0], false).load(ORC);
    await deliver();
    expect((await loading).heads.shape.value).toMatchObject({ name: "head/human-shape-512" });
    expect(server.asked).toContain("head/orc-face-tusker-0");
  });

  it("без спільних файлів не виходить жоден герой", async () => {
    server.broken.add("head/human-3");
    const loading = new HeroKit("/f", [2, 3], true).load(ORC);
    const failed = expect(loading).rejects.toThrow("head/human-3");
    await deliver();
    await failed;
  });

  it("повна карта стає в ту саму комірку, а легка звільняється", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const loading = kit.load(PARTS);
    await deliver();
    const { heads: { tone }, ask } = await loading;
    const light = tone.value as unknown as Texture;
    ask(1);
    await deliver();
    expect(light).toMatchObject({ name: "tone-512", isDisposed: true });
    expect(tone.value).toMatchObject({ name: "tone", isDisposed: false });
  });

  it("на слабкому пристрої повних карт не просить", async () => {
    const kit = new HeroKit("/f", [2, 3], true);
    const loading = kit.load(PARTS);
    await deliver();
    (await loading).ask(2);
    await deliver();
    expect(server.textures.map(({ name }) => name).sort()).toEqual(["cloth-layers-512", "grain-256", "head/human-shape-512", "skin-512", "tone-512"]);
  });

  it.each([["Економний", [2, 3], true, 2], ["звичайна якість", [1, 2, 3], false, 1]] as const)("%s: зразки міток вантажить лише для поміченого героя й лише після першого кадру", async (_, details, isLight, near) => {
    const kit = new HeroKit("/f", details, isLight);
    const loading = kit.load(PARTS);
    await deliver();
    const { ask, heads: { tone } } = await loading;
    ask(near, false, true);
    await deliver();
    const plain = tone.value as unknown as Texture, before = [...server.asked];
    expect(before).not.toContain("head/marks");
    expect(tone.value.userData.hasMarks).toBe(false);

    void kit.loadActs();
    ask(near);
    await deliver();
    expect(server.asked).not.toContain("head/marks");

    ask(near, false, true);
    ask(near, false, true);
    await deliver();
    expect(server.asked.slice(before.length).filter((name) => !name.includes("expressions"))).toEqual(["motion-acts", "head/marks", plain.name]);
    expect(tone.value).toMatchObject({ name: plain.name, isDisposed: false, userData: { hasMarks: true } });
    expect(plain.isDisposed).toBe(true);
  });

  it("повна карта, що дійшла разом зі зразками, лишається, а зайва легка звільняється", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const loading = kit.load(PARTS);
    await deliver();
    const { ask, heads: { tone } } = await loading;
    void kit.loadActs();
    ask(2, false, true);
    await deliver((name) => name === "head/marks");
    ask(1, false, true);
    await deliver((name) => name === "tone");
    expect(tone.value).toMatchObject({ name: "tone", userData: { hasMarks: true } });
    await deliver();
    expect(tone.value).toMatchObject({ name: "tone", isDisposed: false });
    expect(server.textures.filter(({ name, isDisposed }) => name.startsWith("tone") && !isDisposed)).toHaveLength(1);
  });

  it("збій детального рівня лишає героя й пробує ще раз лише після перепочинку", async () => {
    const kit = new HeroKit("/f", [2, 3], true);
    const loading = kit.load(PARTS);
    await deliver();
    const hero = await loading;
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    server.broken.add("wear/coat-2");
    hero.ask(2);
    await deliver();
    hero.ask(2);
    expect([...hero.grades.keys()]).toEqual([3]);
    expect(kit.peek(PARTS)).toBe(hero);
    expect(server.asked.filter((name) => name === "wear/coat-2")).toHaveLength(1);

    server.broken.clear();
    clock.mockReturnValue(17_000);
    hero.ask(2);
    await deliver();
    expect(hero.grades.has(2)).toBe(true);
  });

  it("рухи дій вантажить один раз, а після збою — знову", async () => {
    const kit = new HeroKit("/f", [3], true);
    const countAsked = () => server.asked.filter((name) => name === "motion-acts").length;
    server.broken.add("motion-acts");
    const failed = expect(kit.loadActs()).rejects.toThrow("motion-acts");
    await deliver();
    await failed;
    server.broken.clear();
    const both = [kit.loadActs(), kit.loadActs()];
    await deliver();
    await Promise.all(both);
    await kit.loadActs();
    expect(countAsked()).toBe(2);
  });

  it("сцена, що закрилася, не забирає рухів у наступної", async () => {
    const kit = new HeroKit("/f", [3], true);
    const closing = new AbortController();
    const first = expect(kit.loadActs(closing.signal)).rejects.toThrow();
    const second = kit.loadActs(new AbortController().signal);
    await settle();
    closing.abort();
    await deliver();
    await first;
    await expect(second).resolves.toBeUndefined();
  });

  it("вихід посеред завантаження звільняє й ті карти, що дійшли пізніше", async () => {
    const early = new HeroKit("/f", [1, 2, 3], false);
    void early.load(PARTS);
    await deliver((name) => name === "grain-256");
    early.dispose();
    await deliver();
    expect(early.peek(PARTS)).toBeNull();
    expect(server.textures).toHaveLength(5);
    expect(server.textures.filter(({ isDisposed }) => !isDisposed)).toEqual([]);

    const late = new HeroKit("/f", [1, 2, 3], false);
    const loading = late.load(PARTS);
    await deliver();
    (await loading).ask(1);
    await settle();
    late.dispose();
    await deliver();
    expect(server.textures.length).toBeGreaterThan(5);
    expect(server.textures.filter(({ isDisposed }) => !isDisposed)).toEqual([]);
  });
});

describe("відеопамʼять повних карт", () => {
  const FULL = ["head/human-shape", "tone"];
  const listAlive = () => server.textures.filter(({ isDisposed }) => !isDisposed).map(({ name }) => name).sort();
  const listFull = () => listAlive().filter((name) => /layers$|shape$|^skin$|^tone$/.test(name));
  const findParts = (head: string) => ({ ...PARTS, head }) as HeroParts;
  const show = async (kit: HeroKit, head = "human") => {
    const loading = kit.load(findParts(head));
    await deliver();
    return loading;
  };
  /// Щосекунди ті, хто поруч, просять повних карт, як це робить кадр.
  const live = async (seconds: number, near: readonly { ask: (detail: 1) => void }[]) => {
    for (let second = 0; second < seconds; second += 1) {
      near.forEach((hero) => hero.ask(1));
      vi.advanceTimersByTime(1000);
      await deliver();
    }
  };

  it("поруч тримаються, після відходу звільняються, після повернення є знову — і комірка ніколи не порожня", async () => {
    const hero = await show(new HeroKit("/f", [1, 2, 3], false));
    const isWhole = () => [hero.cloth, hero.heads.shape, hero.heads.tone, hero.skin.body].every(({ value }) => !(value as unknown as Texture).isDisposed);
    await live(45, [hero]);
    expect(listFull()).toEqual(FULL);
    expect(server.asked.filter((name) => name === "tone")).toHaveLength(1);

    await live(3, []);
    expect(listFull()).toEqual(FULL);
    vi.advanceTimersByTime(1000);
    await settle();
    expect([listFull(), isWhole()]).toEqual([FULL, true]);
    await deliver();
    expect(isWhole()).toBe(true);
    expect(listAlive()).toEqual(["cloth-layers-512", "grain-256", "head/human-shape-512", "skin-512", "tone-512"]);

    await live(1, [hero]);
    expect([listFull(), isWhole()]).toEqual([FULL, true]);
  });

  it("хитання камери за межею рівня 1, але ближче 8 м, не вантажить карт по колу; далі вони звільняються", async () => {
    const hero = await show(new HeroKit("/f", [1, 2, 3], false));
    const stand = async (seconds: number, isClose: boolean) => {
      for (let second = 0; second < seconds; second += 1) {
        hero.ask(2, isClose);
        await live(1, []);
      }
    };
    await stand(3, true);
    expect(listFull()).toEqual([]);
    for (let swing = 0; swing < 3; swing += 1) {
      await live(2, [hero]);
      await stand(3, true);
      await stand(3, false);
      await stand(3, true);
    }
    expect(listFull()).toEqual(FULL);
    expect(server.asked.filter((name) => name === "tone")).toHaveLength(1);
    await stand(7, false);
    expect(listFull()).toEqual([]);
  });

  it("щонайбільше дві основи мають повні карти, третя чекає на місце", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const [human, orc, elf] = [await show(kit), await show(kit, "orc"), await show(kit, "elf")];
    void kit.loadActs();
    const listHeads = () => listFull().filter((name) => name.startsWith("head/"));
    await live(3, [human, orc, elf]);
    expect(listHeads()).toEqual(["head/human-shape", "head/orc-shape"]);
    for (let second = 0; second < 40; second += 1) {
      await live(1, [orc, elf]);
      expect(listHeads().length).toBeLessThanOrEqual(2);
    }
    expect(listHeads()).toEqual(["head/elf-shape", "head/orc-shape"]);
  });

  it("перший кадр не чекає власних карт основи: доти вона має живий людський рельєф, а людський від заміни не зникає", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const [human, orc] = [await show(kit), await show(kit, "orc")];
    const findShape = (hero: typeof human) => hero.heads.shape.value as unknown as Texture;
    await live(1, [human, orc]);
    expect(server.asked.filter((name) => name.startsWith("head/orc-shape"))).toEqual([]);
    expect([findShape(orc), findShape(orc).name, findShape(orc).isDisposed]).toEqual([findShape(human), "head/human-shape", false]);

    void kit.loadActs();
    server.broken.add("head/orc-shape-512");
    await live(3, [orc]);
    expect([findShape(orc), server.asked.filter((name) => name === "head/orc-shape-512").length]).toEqual([findShape(human), 1]);
    server.broken.clear();
    await live(15, [orc]);
    expect([findShape(orc).name, findShape(orc).isDisposed]).toEqual(["head/orc-shape", false]);
    expect(findShape(human).isDisposed).toBe(false);

    await live(40, []);
    expect([findShape(orc).name, findShape(human).name]).toEqual(["head/orc-shape-512", "head/human-shape-512"]);
    kit.dispose();
    expect(listAlive()).toEqual([]);
  });

  it("на телефоні далекий герой теж отримує власні карти основи — лише легкі", async () => {
    const kit = new HeroKit("/f", [2, 3], true);
    const orc = await show(kit, "orc");
    void kit.loadActs();
    orc.ask(3);
    await deliver();
    expect(orc.heads.shape.value).toMatchObject({ name: "head/orc-shape-512" });
    expect(listFull()).toEqual([]);
  });

  it.each([
    ["на телефоні четверта", true, 3],
    ["на ПК шоста", false, 5],
  ] as const)("%s основа гурту має зменшений рельєф, а людська й перші — повний легкий", async (_, isLight, clear) => {
    server.reliefSizes = {};
    const kit = new HeroKit("/f", [2, 3], isLight);
    void kit.loadActs();
    const crowd = ["orc", "elf", "dwarf", "gnome", "tiefling", "halfling", "human"];
    for (const head of crowd) {
      (await show(kit, head)).ask(3);
      await deliver();
    }
    const findSizes = (heads: readonly string[]) => heads.map((head) => server.reliefSizes[`${head}-512`]);
    expect(new Set(findSizes(["human", ...crowd.slice(0, clear)]))).toEqual(new Set([512]));
    expect(new Set(findSizes(crowd.slice(clear, -1)))).toEqual(new Set([256]));
  });

  it("карти, спільні для двох героїв, живуть, доки поруч хоч один", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const loading = Promise.all([kit.load(PARTS), kit.load({ ...PARTS, wear: ["robe"] })]);
    await deliver();
    const [gone, near] = await loading;
    await live(2, [gone, near]);
    await live(60, [near]);
    expect(listFull()).toEqual(FULL);
  });

  it("не дійшла легка карта — повна лишається до наступної спроби", async () => {
    const hero = await show(new HeroKit("/f", [1, 2, 3], false));
    await live(1, [hero]);
    server.broken.add("tone-512");
    await live(35, []);
    expect(listFull()).toEqual(["tone"]);
    server.broken.clear();
    await live(20, []);
    expect(listFull()).toEqual([]);
  });

  it("вихід посеред звільнення не лишає ні карт, ні таймерів", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const hero = await show(kit);
    await live(1, [hero]);
    vi.advanceTimersByTime(31_000);
    await settle();
    kit.dispose();
    await deliver();
    hero.ask(1);
    await deliver();
    expect([listAlive(), vi.getTimerCount()]).toEqual([[], 0]);
  });

  it("майстерня тримає повні карти лише показаної основи й без строку", async () => {
    const kit = new HeroKit("/f", [0], false);
    await show(kit);
    kit.keepSharp(["human", "orc"] as unknown as HeroParts["head"][]);
    await show(kit, "orc");
    expect(listFull()).toEqual(["cloth-layers", "head/human-shape", "head/orc-shape", "skin", "tone"]);
    kit.keepSharp(["orc"] as unknown as HeroParts["head"][]);
    await deliver();
    vi.advanceTimersByTime(3_600_000);
    await deliver();
    expect(listFull()).toEqual(["cloth-layers", "head/orc-shape", "skin", "tone"]);
    await show(kit);
    expect(listFull()).toContain("head/human-shape");
  });
});
