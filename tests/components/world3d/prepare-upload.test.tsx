import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MESH_LOOK } from "@/components/games/world3d/assets/convert-mesh";
import { LibraryRefusal, readLibrary, uploadModel, type ModelUpload } from "@/components/games/world3d/assets/library-client";
import { hasOwnMaterials, needsBlender } from "@/components/games/world3d/assets/open-model-files";
import { checkUpload, openUpload } from "@/components/games/world3d/assets/prepare-upload";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { ASSET_LIMITS } from "@/rules/world3d/assets/limits";
import type { ModelProgress } from "@/rules/world3d/assets/model-stages";
import { openGlb } from "@/rules/world3d/assets/read-glb";
import { draftBox } from "../../rules/world3d/assets/build-glb";

const file = (name: string, body: BlobPart) => new File([body], name);
const CORNERS = [[0, 0, 0], [20, 0, 0], [20, 10, 0], [0, 10, 0], [0, 0, 30], [20, 0, 30], [20, 10, 30], [0, 10, 30]];
const FACES = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
const OBJ = [...CORNERS.map((spot) => `v ${spot.join(" ")}`), ...FACES.map((face) => `f ${face.map((at) => at + 1).join(" ")}`)].join("\n");

/// Брусок 20 × 10 × 30 мм, висота — по Z, як у файлах для друку.
function buildStl(count = FACES.length): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(84 + FACES.length * 50));
  view.setUint32(80, count, true);
  FACES.forEach((face, row) => face.forEach((corner, at) => CORNERS[corner].forEach((value, axis) => view.setFloat32(84 + row * 50 + 12 + at * 12 + axis * 4, value, true))));
  return view.buffer;
}

async function open(files: File[], look = {}) {
  const opened = await openUpload(files, { ...DEFAULT_MESH_LOOK, ...look });
  if (!opened.ok) return opened;
  return checkUpload(opened.bytes, "prop", DEFAULT_FITS.prop);
}

describe("підготовка моделі в браузері", () => {
  it(".glb проходить без змін", async () => {
    const bytes = draftBox().build();
    expect(await openUpload([file("box.glb", bytes as Uint8Array<ArrayBuffer>)], DEFAULT_MESH_LOOK)).toEqual({ ok: true, bytes });
  });

  it.each([["двійковий .stl", () => file("mini.STL", buildStl())], [".obj", () => file("mini.obj", OBJ)]])("%s стає моделлю в метрах і стоїть вертикально", async (_name, pick) => {
    expect(await open([pick()])).toMatchObject({ ok: true, report: { triangles: 12, materials: 1, bones: 0, isRigged: false, sizeMm: [20, 30, 10] } });
    expect(await open([pick()], { unit: "cm", up: "y" })).toMatchObject({ ok: true, report: { sizeMm: [200, 100, 300] } });
  });

  describe(".obj із матеріалами .mtl", () => {
    const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (letter) => letter.charCodeAt(0));
    const PAINTED = ["mtllib mini.mtl", ...CORNERS.map((spot) => `v ${spot.join(" ")}`), "vt 0 0", "vt 1 0", "vt 1 0.25",
      ...FACES.flatMap((face, at) => [`usemtl ${["cloak", "blade", "ghost"][Math.floor(at / 4)]}`, `f ${face.map((corner, turn) => `${corner + 1}/${turn + 1}`).join(" ")}`])].join("\n");
    const MTL = ["newmtl cloak", "Kd 0 0 0", "map_Kd -s 2 2 1 textures\\cloth.png", "newmtl blade", "Kd 1 0 0", "Pr 0.2", "Pm 1", "Ke 0 0 1", "newmtl unused", "map_Kd absent.png"].join("\n");
    const readFile = async (files: File[]) => {
      const opened = await openUpload(files, DEFAULT_MESH_LOOK);
      if (!opened.ok) throw new Error(opened.reason);
      return openGlb(opened.bytes);
    };

    it("кожен матеріал лишається собою: картинка, метал, світіння, а невідомий бере вибраний колір", async () => {
      const files = [file("mini.obj", PAINTED), file("mini.mtl", MTL), file("cloth.png", PNG)];
      expect(hasOwnMaterials(files)).toBe(true);
      expect(await open(files)).toMatchObject({ ok: true, report: { triangles: 12, materials: 3, sizeMm: [20, 30, 10] } });
      const { gltf: json } = await readFile(files);
      expect(json.materials).toMatchObject([
        { pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 } } },
        { emissiveFactor: [0, 0, 1], pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], metallicFactor: 1, roughnessFactor: 0.2 } },
        { pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.9 } },
      ]);
      expect(json.images).toHaveLength(1);
    });

    it("розгортка перевернута для glTF і повторює картинку, як сказано в .mtl", async () => {
      const { gltf: json, bin } = await readFile([file("mini.obj", PAINTED), file("mini.mtl", MTL), file("cloth.png", PNG)]);
      const accessor = json.accessors![json.meshes![0].primitives[0].attributes.TEXCOORD_0];
      const { byteOffset = 0 } = json.bufferViews![accessor.bufferView!];
      const view = new DataView(bin.buffer, bin.byteOffset + byteOffset);
      const spots = new Set(Array.from({ length: accessor.count }, (_, at) => `${view.getFloat32(at * 8, true)} ${view.getFloat32(at * 8 + 4, true)}`));
      expect(spots).toEqual(new Set(["0 1", "2 1", "2 0.5"]));
    });

    it("прозорість: частка дає напівпрозоре, картинка кольору в map_d — вирізане", async () => {
      const see = async (lines: string[]) => (await readFile([file("mini.obj", PAINTED), file("cloth.png", PNG), file("mini.mtl", ["newmtl cloak", ...lines].join("\n"))])).gltf.materials![0];
      expect(await see(["d 0.25"])).toMatchObject({ alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 0.25] } });
      expect(await see(["Tr 0.25"])).toMatchObject({ alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 0.75] } });
      expect(await see(["map_Kd cloth.png", "map_d cloth.png"])).toMatchObject({ alphaMode: "MASK" });
    });

    it("бракує картинки чи вона не читається — каже якої саме", async () => {
      expect(await open([file("mini.obj", PAINTED), file("mini.mtl", MTL)])).toMatchObject({ ok: false, reason: expect.stringContaining("Бракує текстур: cloth.png.") });
      expect(await open([file("mini.obj", PAINTED), file("mini.mtl", MTL), file("cloth.png", "x")])).toMatchObject({ ok: false, reason: expect.stringContaining("«cloth.png» не прочитати") });
    });

    it("без .mtl — один вибраний матеріал, як і раніше", async () => {
      expect(hasOwnMaterials([file("mini.obj", PAINTED)])).toBe(false);
      expect(await open([file("mini.obj", PAINTED)])).toMatchObject({ ok: true, report: { triangles: 12, materials: 1 } });
    });
  });

  it.each(["round", "square"] as const)("підставка %s додається під ноги", async (stand) => {
    const checked = await open([file("mini.stl", buildStl())], { stand });
    expect(checked).toMatchObject({ ok: true, report: { materials: 2, bones: 0 } });
    expect(checked.ok && checked.report.sizeMm[1]).toBe(32);
  });

  it("статична фігурка не обіцяє рухів", async () => {
    const opened = await openUpload([file("mini.stl", buildStl())], DEFAULT_MESH_LOOK);
    const checked = opened.ok ? checkUpload(opened.bytes, "character", DEFAULT_FITS.character) : opened;
    expect(checked).toMatchObject({ ok: true, report: { isRigged: false } });
    expect(checked.ok && checked.report.notes.join(" ")).toContain("стоятиме нерухомо");
  });

  it.each<[string, () => File[], string]>([
    ["нічого не вибрано", () => [], "Виберіть файл"],
    [".fbx", () => [file("hero.fbx", "x")], "Файл .fbx прочитає лише редактор моделей"],
    [".blend поруч із текстурою", () => [file("wood.png", "x"), file("hero.blend", "x")], "збережіть як glTF Binary"],
    ["архів", () => [file("hero.zip", "x")], "Розпакуйте"],
    ["самі картинки", () => [file("wood.png", "x")], "немає моделі"],
    ["дві моделі", () => [file("a.glb", "x"), file("b.glb", "x")], "по одній"],
    ["заголовок .stl обіцяє мільярди трикутників", () => [file("bomb.stl", buildStl(0xffffffff))], "менше даних, ніж заявлено"],
    ["обрізаний .stl", () => [file("cut.stl", buildStl().slice(0, 200))], "менше даних, ніж заявлено"],
    ["порожній .obj", () => [file("empty.obj", "# nothing")], "немає поверхонь"],
    ["нечисла в .obj", () => [file("nan.obj", "v a b c\nv 1 0 0\nv 0 1 0\nf 1 2 3")], "не числа"],
  ])("відмова: %s", async (_name, pick, reason) => {
    const opened = await openUpload(pick(), DEFAULT_MESH_LOOK);
    expect(opened).toMatchObject({ ok: false });
    expect(!opened.ok && opened.reason).toContain(reason);
  });

  it("завеликий файл не читає в памʼять", async () => {
    const large = file("large.glb", "x");
    Object.defineProperty(large, "size", { value: ASSET_LIMITS.sourceBytes + 1 });
    const read = vi.spyOn(large, "arrayBuffer");
    expect(await openUpload([large], DEFAULT_MESH_LOOK)).toMatchObject({ ok: false, reason: expect.stringContaining("Файл завеликий: 33 МБ, а можна до 32 МБ.") });
    expect(read).not.toHaveBeenCalled();
  });

  it("підказку про Blender показує лише там, де вона допоможе", () => {
    expect(needsBlender([file("a.fbx", "")])).toBe(true);
    expect(needsBlender([file("a.fbx", ""), file("a.glb", "")])).toBe(false);
  });
});

describe("клієнт бібліотеки", () => {
  afterEach(() => vi.unstubAllGlobals());
  const upload: ModelUpload = { purpose: "prop", fit: DEFAULT_FITS.prop, details: { name: "Скриня", author: "Я", sourceUrl: null, license: "own" }, thumbnail: null };

  /// Підмінний XMLHttpRequest: тест сам вирішує, коли пішли байти й що відповів сервер.
  class FakeRequest {
    static last: FakeRequest;
    upload: { onprogress?(event: { loaded: number; total: number }): void } = {};
    onprogress?: () => void;
    onloadend?: () => void;
    status = 0;
    responseText = "";
    readonly open = vi.fn();
    readonly setRequestHeader = vi.fn();
    readonly send = vi.fn();
    constructor() { FakeRequest.last = this; }
    abort() { this.status = 0; this.responseText = ""; this.onloadend?.(); }
    answer(status: number, text: string) { this.status = status; this.responseText = text; this.onloadend?.(); }
    say(line: string) { this.status = 200; this.responseText += line; this.onprogress?.(); }
  }
  const start = (watch?: Parameters<typeof uploadModel>[2]) => {
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
    const sending = uploadModel(new Uint8Array(4), upload, watch);
    return { sending, request: FakeRequest.last };
  };

  it("показує причину сервера словами, а код лишає для коду", async () => {
    const { sending, request } = start();
    request.answer(409, JSON.stringify({ error: "quota", message: "Місце скінчилося" }));
    await expect(sending).rejects.toMatchObject({ status: 409, error: "quota", message: "Місце скінчилося" });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "unauthorized" }, { status: 401 })));
    await expect(readLibrary()).rejects.toMatchObject({ message: "Вхід завершився. Увійдіть знову." });
  });

  it("веде поступ від байтів до етапів і віддає модель з останнього рядка", async () => {
    const seen: ModelProgress[] = [];
    const { sending, request } = start({ onProgress: (progress) => seen.push(progress) });
    expect(request.setRequestHeader).toHaveBeenCalledWith("Accept", "application/x-ndjson");
    request.upload.onprogress?.({ loaded: 1, total: 2 });
    request.say('{"stage":"check"}\n{"sta');
    request.say('ge":"near"}\n');
    request.answer(200, `${request.responseText}{"status":200,"body":{"assetId":7,"version":2}}\n`);
    expect(await sending).toEqual({ assetId: 7, version: 2 });
    expect(seen.map(({ label }) => label)).toEqual(["Передаємо файл", "Перевіряємо файл", "Готуємо вигляд зблизька"]);
    expect(seen.map(({ share }) => share)).toEqual(seen.map(({ share }) => share).sort());
  });

  it("відмова посеред обробки — та сама причина, а не успіх", async () => {
    const { sending, request } = start();
    request.answer(200, '{"stage":"check"}\n{"status":422,"body":{"error":"refused","message":"Забагато кісток"}}\n');
    await expect(sending).rejects.toMatchObject({ status: 422, message: "Забагато кісток" });
  });

  it("обрив мережі, обірваний потік і зламана відповідь — теж зрозуміла відмова", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    await expect(readLibrary()).rejects.toBeInstanceOf(LibraryRefusal);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 502 })));
    await expect(readLibrary()).rejects.toMatchObject({ status: 502, message: "Не вдалося виконати дію. Спробуйте ще раз." });
    const cut = start();
    cut.request.answer(200, '{"stage":"near"}\n');
    await expect(cut.sending).rejects.toMatchObject({ status: 0, error: "offline" });
    const broken = start();
    broken.request.answer(502, "<html>");
    await expect(broken.sending).rejects.toMatchObject({ status: 502, message: "Не вдалося виконати дію. Спробуйте ще раз." });
  });

  it("сервер замовк — не чекає вічно, але кожна новина відсуває межу", async () => {
    vi.useFakeTimers();
    try {
      const { sending, request } = start();
      const refused = expect(sending).rejects.toMatchObject({ error: "offline" });
      await vi.advanceTimersByTimeAsync(100_000);
      request.say('{"stage":"check"}\n');
      await vi.advanceTimersByTimeAsync(100_000);
      expect(request.responseText).not.toBe("");
      await vi.advanceTimersByTimeAsync(20_000);
      await refused;
    } finally {
      vi.useRealTimers();
    }
  });

  it("скасування людиною — не помилка звʼязку", async () => {
    const off = new AbortController();
    const { sending } = start({ signal: off.signal });
    off.abort();
    await expect(sending).rejects.toMatchObject({ name: "AbortError" });
    await expect(uploadModel(new Uint8Array(4), upload, { signal: off.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});
