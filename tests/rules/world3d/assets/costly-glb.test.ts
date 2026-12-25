import { describe, expect, it } from "vitest";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { flattenModel } from "@/rules/world3d/assets/flatten-model";
import { inspectModel } from "@/rules/world3d/assets/inspect-model";
import { ASSET_LIMITS, type AssetPurpose } from "@/rules/world3d/assets/limits";
import { readAccessor } from "@/rules/world3d/assets/read-accessor";
import { readClips } from "@/rules/world3d/assets/read-clips";
import { openGlb } from "@/rules/world3d/assets/read-glb";
import { readImageSize } from "@/rules/world3d/assets/read-image-size";
import { requireShortLists } from "@/rules/world3d/assets/require-short-lists";
import { buildPngHeader, draftBox, GlbDraft, packGlb } from "./build-glb";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const inspect = (bytes: Uint8Array, purpose: AssetPurpose = "prop") => {
  const before = process.memoryUsage().arrayBuffers;
  const inspected = inspectModel(bytes, purpose, DEFAULT_FITS[purpose]);
  return { said: inspected.ok ? "прийнято" : inspected.reason, grewMb: (process.memoryUsage().arrayBuffers - before) / 1024 / 1024, inspected };
};
const JSON_ROOM = ASSET_LIMITS.jsonBytes - 300;

describe("малий файл, який коштує дорого", () => {
  it.each<[string, string, string, string]>([
    ["списки у вузлах", '"nodes":', "[", "]"],
    ["обʼєкти в невідомому полі", '"zz":', '{"a":', "}"],
    ["списки в нотатках, куди схема не заглядає", '"extras":', "[", "]"],
  ])("%s, вкладені один в одного на весь опис: відмова ще до розбору", (_, field, open, close) => {
    const levels = Math.floor(JSON_ROOM / (open.length + close.length)) - 10;
    const { said } = inspect(packGlb(`{"asset":{"version":"2.0"},${field}${open.repeat(levels)}${open === "[" ? "" : "1"}${close.repeat(levels)}}`));
    expect(said).toMatch(/Вкладених рівнів в описі моделі/);
  });

  it("дужки й коми в назвах — просто текст", () => {
    const { said } = inspect(packGlb(`{"asset":{"version":"2.0","generator":"${'[{\\"'.repeat(1000)}${",".repeat(800_000)}"}}`));
    expect(said).toMatch(/немає жодної поверхні/);
  });

  it.each<[string, (list: string) => string, string]>([
    ["порожні вузли", (list) => `"nodes":[${list}]`, "{}"],
    ["вузли-числа", (list) => `"nodes":[${list}]`, "1"],
    ["порожні набори даних", (list) => `"accessors":[${list}]`, "{}"],
  ])("%s на весь опис: відмова ще до розбору", (_, build, item) => {
    const { said } = inspect(packGlb(`{"asset":{"version":"2.0"},${build(new Array(Math.floor(JSON_ROOM / (item.length + 1))).fill(item).join(","))}}`));
    expect(said).toMatch(/Полів в описі моделі разом/);
  });

  it.each<[string, (list: unknown[]) => Json, RegExp]>([
    ["вузли", (nodes) => ({ nodes }), /Обʼєктів у файлі: 600\s000/],
    ["набори даних", (accessors) => ({ accessors }), /Наборів даних/],
    ["матеріали", (materials) => ({ materials }), /Матеріалів/],
    ["картинки", (images) => ({ images }), /Текстур/],
    ["ділянки", (bufferViews) => ({ bufferViews }), /Ділянок даних/],
    ["частини однієї сітки", (primitives) => ({ meshes: [{ primitives }] }), /Окремих частин у файлі/],
    ["канали одного руху", (channels) => ({ animations: [{ channels }] }), /Записів одного виду/],
    ["форми однієї сітки", (targets) => ({ meshes: [{ primitives: [{ targets }] }] }), /Записів одного виду/],
    ["атрибути однієї частини", (list) => ({ meshes: [{ primitives: [{ attributes: { ...list.slice(0, 150_000) } }] }] }), /Записів одного виду/],
    ["атрибути однієї форми", (list) => ({ meshes: [{ primitives: [{ targets: [{ ...list.slice(0, 150_000) }] }] }] }), /Записів одного виду/],
    ["назви форм", (targetNames) => ({ meshes: [{ extras: { targetNames } }] }), /Записів одного виду/],
    ["діти, розкидані по вузлах", (list) => ({ nodes: Array.from({ length: 1000 }, (_, at) => ({ children: list.slice(at * 600, at * 600 + 600) })) }), /Записів одного виду/],
  ])("%s, сотні тисяч порожніх записів: відмова до перевірки схемою", (_, build, reason) => {
    const { said } = inspect(packGlb(JSON.stringify({ asset: { version: "2.0" }, ...build(new Array(600_000).fill({})) })));
    expect(said).toMatch(reason);
  });

  it("вміст розширень, нотаток і чужих полів не рахується: схема його не читає", () => {
    const many = Array.from({ length: ASSET_LIMITS.jsonEntries + 1 }, () => 1);
    expect(() => requireShortLists({ nodes: [{ extras: { many }, extensions: { many } }], materials: null, many })).not.toThrow();
    expect(() => requireShortLists({ nodes: [{ matrix: many }] })).toThrow(/Записів одного виду/);
  });

  it("відмова за схемою не повторює чужий ключ цілком", () => {
    const { said } = inspect(packGlb(`{"asset":{"version":"2.0"},"meshes":[{"primitives":[{"attributes":{"${"k".repeat(1_000_000)}":0}}]}]}`));
    expect(said).toMatch(/не відповідає glTF 2\.0/);
    expect(said.length).toBeLessThan(300);
  });

  it("спільний семплер на сотню каналів рахується за кожен канал", () => {
    const keys = 20_000;
    const draft = draftBox();
    const input = draft.addNumbers(Array.from({ length: keys }, (_, at) => at / 1000), 1);
    const output = draft.addNumbers(Array.from({ length: keys * 3 }, (_, at) => at % 7), 3);
    for (let at = 0; at < 100; at += 1) draft.gltf.nodes.push({});
    const move = (channels: number) => draft.build((gltf: Json) => (gltf.animations = [{ samplers: [{ input, output }], channels: Array.from({ length: channels }, (_, at) => ({ sampler: 0, target: { node: at + 1, path: "translation" } })) }]));
    expect(() => readClips(openGlb(move(100)))).toThrow(/Чисел в усіх анімаціях разом: 10\s000\s000/);
    expect(readClips(openGlb(move(40)))[0].tracks).toHaveLength(40);
    expect(readClips(openGlb(draft.build((gltf: Json) => (gltf.animations = [{ samplers: [], channels: [{ sampler: 5, target: { path: "translation" } }] }]))))).toEqual([]);
  });

  it("скелети зі спільним довгим набором матриць читають лише свої кістки", () => {
    const draft = draftBox();
    const matrices = draft.addNumbers(Array.from({ length: 100_000 * 16 }, (_, at) => ((at % 16) % 5 === 0 ? 1 : 0)), 16);
    for (let at = 0; at < 40; at += 1) draft.gltf.skins.push({ joints: [0], inverseBindMatrices: matrices });
    const model = openGlb(draft.build());
    flattenModel(model);
    flattenModel(model);
    const box = openGlb(draftBox().build());
    flattenModel(box);
    expect(model.spent.numbers).toBe(box.spent.numbers * 2 + 40 * 16);
  });

  it("забагато скелетів і забагато привʼязок: відмова", () => {
    const refuse = (skins: unknown[]) => inspect(draftBox().build((gltf: Json) => (gltf.skins = skins))).said;
    expect(refuse(Array.from({ length: 501 }, () => ({ joints: [0] })))).toMatch(/Скелетів у файлі: 501/);
    expect(refuse(Array.from({ length: 81 }, () => ({ joints: new Array(100).fill(0) })))).toMatch(/Привʼязок до кісток разом: 8\s100/);
  });

  it.each<[string, Json, (draft: GlbDraft, accessor: number) => void, RegExp]>([
    ["матриць кісток", { count: 4_000_000, type: "MAT4" }, (draft, accessor) => draft.gltf.skins.push({ joints: [0], inverseBindMatrices: accessor }), /прийнято/],
    ["часу анімації", { count: 2_000_000_000, type: "SCALAR" }, (draft, accessor) => Object.assign(draft.gltf, { animations: [{ samplers: [{ input: accessor, output: accessor }], channels: [{ sampler: 0, target: { node: 0, path: "translation" } }] }] }), /Чисел в усіх анімаціях/],
    ["вершин", { count: 700_000, type: "VEC3" }, (draft, accessor) => (draft.gltf.meshes[0] = { primitives: new Array(40).fill({ attributes: { POSITION: accessor } }) }), /Вершин у моделі|Трикутників у моделі/],
  ])("розріджений набір %s без даних у файлі не займає памʼяті наперед", (_, shape, use, reason) => {
    const draft = draftBox();
    const [indices, values] = [draft.addBytes(new Uint8Array(4)), draft.addBytes(new Uint8Array(64))];
    draft.gltf.accessors.push({ componentType: 5126, ...shape, sparse: { count: 1, indices: { bufferView: indices, componentType: 5125 }, values: { bufferView: values } } });
    use(draft, draft.gltf.accessors.length - 1);
    const file = draft.build();
    expect(file.byteLength).toBeLessThan(4096);
    const { said, grewMb } = inspect(file, "creature");
    expect(said).toMatch(reason);
    expect(grewMb).toBeLessThan(20);
  });

  it("спільна межа розпакованих чисел спиняє набір, який оминає решту лічильників", () => {
    const draft = draftBox();
    const zeros = draft.addNumbers([0], 1, "int");
    const wide = (type: string) => draft.gltf.accessors.push({ componentType: 5126, count: 250_000, type, sparse: { count: 1, indices: { bufferView: draft.gltf.accessors[zeros].bufferView, componentType: 5125 }, values: { bufferView: draft.addBytes(new Uint8Array(64)) } } }) - 1;
    const shape = wide("VEC3");
    draft.gltf.meshes[0] = { primitives: [{ attributes: { POSITION: shape }, targets: Array.from({ length: 12 }, () => ({ POSITION: shape, NORMAL: shape })) }] };
    const model = openGlb(draft.build());
    model.spent.numbers = ASSET_LIMITS.decodedNumbers - 100;
    expect(() => readClips(model)).not.toThrow();
    expect(() => readAccessor(model, shape, ["VEC3"], "вершини")).toThrow(/Чисел у моделі разом/);
    expect(model.spent.numbers).toBe(ASSET_LIMITS.decodedNumbers - 100);
  });
});

it("JPEG із маркером без довжини показує справжній розмір, а не підкладений", () => {
  const frame = (height: number, width: number) => [0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  /// Хто читає після ff01 «довжину», перестрибує справжній кадр і сідає рівно на підкладений.
  const hidden = [0xff, 0x01, 0xff, 0xfe, 0, 4, 0, 0, ...frame(4500, 7000)];
  const lie = new Uint8Array(2 + 2 + 0xfffe + 40);
  lie.set([0xff, 0xd8, ...hidden]);
  lie.set(frame(16, 16), 2 + 2 + 0xfffe);
  expect(readImageSize(lie)).toEqual({ type: "jpeg", width: 7000, height: 4500 });
  const restarted = new Uint8Array(64);
  restarted.set([0xff, 0xd8, 0xff, 0xd0, 0xff, 0xd9, 0xff, 0xff, ...frame(20, 30).slice(1)]);
  expect(readImageSize(restarted)).toEqual({ type: "jpeg", width: 30, height: 20 });
});

/// Модель упритул до межі: 250 000 трикутників, 160 кісток, 32 млн пікселів.
it("чесна модель на межі всіх лімітів проходить", () => {
  const [side, bones] = [354, 160];
  const draft = new GlbDraft();
  const rows = Array.from({ length: side * side }, (_, at) => [at % side, Math.floor(at / side)]);
  const faces = rows.flatMap(([x, y], at) => (x + 1 < side && y + 1 < side ? [at, at + 1, at + side, at + 1, at + side + 1, at + side] : [])).slice(0, ASSET_LIMITS.triangles * 3);
  const attributes = {
    POSITION: draft.addNumbers(rows.flatMap(([x, y]) => [x / side, y / side, Math.sin(x / 9) / 20]), 3), NORMAL: draft.addNumbers(rows.flatMap(() => [0, 0, 1]), 3), TEXCOORD_0: draft.addNumbers(rows.flatMap(([x, y]) => [x / side, y / side]), 2),
    JOINTS_0: draft.addNumbers(rows.flatMap(([, y]) => [y % bones, 0, 0, 0]), 4, "short"), WEIGHTS_0: draft.addNumbers(rows.flatMap(() => [1, 0, 0, 0]), 4),
  };
  const indices = draft.addNumbers(faces, 1, "int");
  for (const height of [4096, 3716]) draft.gltf.images.push({ bufferView: draft.addBytes(buildPngHeader(4096, height)), mimeType: "image/png" });
  draft.gltf.textures.push({ source: 0 }, { source: 1 });
  draft.gltf.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, normalTexture: { index: 1 } });
  draft.gltf.meshes.push({ primitives: [{ attributes, indices, material: 0 }] });
  draft.gltf.nodes.push({ mesh: 0, skin: 0 }, ...Array.from({ length: bones }, (_, at) => ({ name: `bone ${at}`, translation: [0, at ? 0.005 : 0, 0] })));
  draft.gltf.skins.push({ joints: Array.from({ length: bones }, (_, at) => at + 1) });
  const times = draft.addNumbers(Array.from({ length: 300 }, (_, at) => at / 30), 1);
  const turns = draft.addNumbers(Array.from({ length: 300 }, (_, at) => [0, Math.sin(at / 600), 0, Math.cos(at / 600)]).flat(), 4);
  const joints = Array.from({ length: bones }, (_, at) => ({ sampler: 0, target: { node: at + 1, path: "rotation" } }));
  const file = draft.build((gltf: Json) => (gltf.animations = Array.from({ length: 12 }, (_, at) => ({ name: `Рух ${at}`, samplers: [{ input: times, output: turns }], channels: joints }))));
  const { inspected, said } = inspect(file, "creature");
  expect(said).toBe("прийнято");
  expect(inspected).toMatchObject({ report: { triangles: 249_218, bones, textures: 2, rig: "file" } });
}, 60_000);
