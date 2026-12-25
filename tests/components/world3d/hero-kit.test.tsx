import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeroKit, type HeroParts } from "@/components/games/world3d/hero/hero-kit";

type Texture = { name: string; isDisposed: boolean; dispose(): void };
const server = vi.hoisted(() => ({ asked: [] as string[], held: new Map<string, () => void>(), broken: new Set<string>(), textures: [] as Texture[] }));

const answer = vi.hoisted(() => async (name: string) => {
  server.asked.push(name);
  await new Promise<void>((done) => server.held.set(name, done));
  if (server.broken.has(name)) throw new Error(name);
});
const sendTexture = vi.hoisted(() => async (name: string): Promise<Texture> => {
  await answer(name);
  const texture = { name, isDisposed: false, dispose() { this.isDisposed = true; } };
  server.textures.push(texture);
  return texture;
});

vi.mock("@/components/games/world3d/hero/hero-pack", () => ({ loadHeroPack: async (url: string) => { const name = url.replace("/f/", "").replace(".bin", ""); await answer(name); return { name, read: () => [] }; } }));
vi.mock("@/components/games/world3d/hero/hero-textures", () => ({
  loadClothLayers: (url: string) => sendTexture(url.replace("/f/", "").replace(".webp", "")),
  loadGrain: () => sendTexture("grain"),
  loadHeadMaps: (path: string, size = "") => sendTexture(`${path.replace("/f/", "")}-maps${size}`),
  loadSkinMaps: (_root: string, size = "") => sendTexture(`skin${size}`),
}));
vi.mock("@/components/games/world3d/hero/hero-library", () => ({
  loadHeroLibrary: async () => ({ core: { body: 0 }, author: { spots: [], height: 1.8 }, bodies: {}, traits: {} }),
  loadBody: async (_root: string, figure: string) => { await answer(`body-${figure}`); return { figure }; },
  readMorphs: () => ({}),
}));
vi.mock("@/components/games/world3d/motion/motion-clips", () => ({ loadMotionClips: async () => ({}), addActClips: async (_motion: unknown, _root: string, signal?: AbortSignal) => { await answer("motion-acts"); signal?.throwIfAborted(); } }));
vi.mock("@/components/games/world3d/hero/cage", () => ({ CageLinks: class {} }));

const PARTS: HeroParts = { head: "human", figures: ["male"], strands: ["hair-crop", "lashes"], wear: ["coat"], props: ["sword"] };
const settle = () => new Promise((done) => setTimeout(done));

async function deliver(isWanted: (name: string) => boolean = () => true) {
  for (let round = 0; round < 6; round += 1) {
    await settle();
    [...server.held].filter(([name]) => isWanted(name)).forEach(([name, send]) => { server.held.delete(name); send(); });
  }
  await settle();
}

describe("комора героїв", () => {
  beforeEach(() => {
    server.asked.length = server.textures.length = 0;
    server.held.clear();
    server.broken.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("показує героя після найлегшого рівня й легких карт, решту чекає на прохання", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const loading = kit.load(PARTS);
    expect(kit.peek(PARTS)).toBeNull();
    await deliver();
    const hero = await loading;
    expect(kit.peek(PARTS)).toBe(hero);
    expect([...hero.grades.keys()]).toEqual([3]);
    expect(server.asked).toContain("strands/hair-crop-far");
    expect(server.asked.filter((name) => /-[012]$|lashes|^cloth-layers$|maps$|^skin$/.test(name))).toEqual([]);

    hero.ask(1);
    hero.ask(1);
    await deliver();
    expect([...hero.grades.keys()]).toEqual([3, 1]);
    expect(server.asked.filter((name) => name === "wear/coat-1")).toHaveLength(1);
    expect(server.asked.some((name) => name.endsWith("-2"))).toBe(false);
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

  it("повна карта стає в ту саму комірку, а легка звільняється", async () => {
    const kit = new HeroKit("/f", [1, 2, 3], false);
    const loading = kit.load(PARTS);
    await deliver();
    const { cloth, ask } = await loading;
    const light = cloth.value as unknown as Texture;
    ask(1);
    await deliver();
    expect(light).toMatchObject({ name: "cloth-layers-512", isDisposed: true });
    expect(cloth.value).toMatchObject({ name: "cloth-layers", isDisposed: false });
  });

  it("на слабкому пристрої повних карт не просить", async () => {
    const kit = new HeroKit("/f", [2, 3], true);
    const loading = kit.load(PARTS);
    await deliver();
    (await loading).ask(2);
    await deliver();
    expect(server.textures.map(({ name }) => name).sort()).toEqual(["cloth-layers-512", "grain", "head/human-maps-512", "skin-512"]);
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
    await deliver((name) => name === "grain");
    early.dispose();
    await deliver();
    expect(early.peek(PARTS)).toBeNull();
    expect(server.textures).toHaveLength(4);
    expect(server.textures.filter(({ isDisposed }) => !isDisposed)).toEqual([]);

    const late = new HeroKit("/f", [1, 2, 3], false);
    const loading = late.load(PARTS);
    await deliver();
    (await loading).ask(1);
    await settle();
    late.dispose();
    await deliver();
    expect(server.textures.length).toBeGreaterThan(8);
    expect(server.textures.filter(({ isDisposed }) => !isDisposed)).toEqual([]);
  });
});
