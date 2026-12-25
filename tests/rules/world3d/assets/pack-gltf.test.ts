import { describe, expect, it } from "vitest";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { inspectModel } from "@/rules/world3d/assets/inspect-model";
import { packGltf } from "@/rules/world3d/assets/pack-gltf";
import { estimatePhoneLoad } from "@/rules/world3d/assets/phone-load";
import { buildPngHeader, draftBox } from "./build-glb";

type Json = Record<string, unknown> & { buffers: { uri?: string; byteLength: number }[]; images: { uri?: string }[]; bufferViews: { buffer: number; byteOffset?: number }[] };
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

/// Той самий ящик, але дані й картинка лежать окремими файлами.
function draftFolder(change: (gltf: Json) => void = () => undefined): { source: Uint8Array; bin: Uint8Array } {
  const draft = draftBox();
  let bin = new Uint8Array();
  const glb = draft.build((gltf) => Object.assign(gltf, { images: [], textures: [] }));
  const jsonSize = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonSize))) as Json & { materials: { pbrMetallicRoughness: object }[]; textures: object[] };
  bin = new Uint8Array(glb.subarray(28 + jsonSize));
  gltf.buffers[0].uri = "Box%20data.bin";
  gltf.images = [{ uri: "textures/wood.png" }];
  gltf.textures = [{ source: 0 }];
  gltf.materials[0].pbrMetallicRoughness = { baseColorTexture: { index: 0 } };
  change(gltf);
  return { source: encode(gltf), bin };
}
const png = buildPngHeader(64, 32);
const inspect = (bytes: Uint8Array) => inspectModel(bytes, "prop", DEFAULT_FITS.prop);
const pack = (files: [string, Uint8Array][], change?: (gltf: Json) => void) => packGltf(draftFolder(change).source, new Map(files));

describe("комплект .gltf з файлами", () => {
  const { source, bin } = draftFolder();

  it("стає одним .glb, який проходить звичайну перевірку", () => {
    const inspected = inspect(packGltf(source, new Map([["Box data.bin", bin], ["textures/wood.png", png]])));
    expect(inspected).toMatchObject({ ok: true, report: { triangles: 12, textures: 1, sizeMm: [2000, 1000, 1000] } });
  });

  it("знаходить файли, вибрані без тек, і з іншим регістром", () => {
    expect(inspect(packGltf(source, new Map([["box DATA.bin", bin], ["Wood.PNG", png]])))).toMatchObject({ ok: true });
    expect(inspect(packGltf(source, new Map([["model/Box data.bin", bin], ["model/textures/wood.png", png], ["model/old/wood.png", new Uint8Array(4)]])))).toMatchObject({ ok: true });
  });

  it("називає кожен файл, якого бракує, а не вгадує між однаковими", () => {
    expect(() => pack([])).toThrow("Бракує файлів: Box data.bin, wood.png");
    expect(() => pack([["Box data.bin", bin], ["a/wood.png", png], ["b/wood.png", png]])).toThrow("Бракує файлів: wood.png");
    expect(() => pack([], (gltf) => { gltf.images = Array.from({ length: 9 }, (_, at) => ({ uri: `t${at}.png` })); })).toThrow("і ще 5");
  });

  it("читає вбудовані дані й кілька сховищ", () => {
    const uri = `data:application/octet-stream;base64,${Buffer.from(bin).toString("base64")}`;
    const packed = pack([["wood.png", png]], (gltf) => {
      gltf.buffers = [{ uri: "data:;base64,AAAAAA==", byteLength: 4 }, { uri, byteLength: bin.byteLength }];
      gltf.bufferViews.forEach((view) => { view.buffer = 1; });
    });
    expect(inspect(packed)).toMatchObject({ ok: true, report: { sizeMm: [2000, 1000, 1000] } });
  });

  it("картинка, яка вже лежить у сховищі, лишається на місці", () => {
    expect(() => pack([["Box data.bin", bin]], (gltf) => { gltf.images = [{ bufferView: 0 } as object]; })).not.toThrow();
  });

  it.each<[string, (gltf: Json) => void, string]>([
    ["адреса в мережі", (gltf) => { gltf.images[0].uri = "https://example.com/a.png"; }, "лише вибрані файли"],
    ["адреса без протоколу", (gltf) => { gltf.images[0].uri = "//example.com/a.png"; }, "лише вибрані файли"],
    ["файл на диску", (gltf) => { gltf.buffers[0].uri = "file:///etc/passwd"; }, "лише вибрані файли"],
    ["вихід за межі комплекту", (gltf) => { gltf.images[0].uri = "../../secret.png"; }, "Бракує файлів: secret.png"],
    ["зіпсований base64", (gltf) => { gltf.images[0].uri = "data:image/png;base64,***"; }, "Вбудовані дані"],
    ["сховище коротше", (gltf) => { gltf.buffers[0].byteLength = 1_000_000; }, "«Box data.bin» коротший"],
    ["вбудоване сховище коротше", (gltf) => { gltf.buffers[0] = { uri: "data:;base64,AAAA", byteLength: 99 }; }, "Файл моделі коротший"],
    ["чужий номер сховища", (gltf) => { gltf.bufferViews[0].buffer = 7; }, "не описує"],
    ["відʼємний розмір", (gltf) => { gltf.buffers[0].byteLength = -1; }, "Не вдалося прочитати .gltf"],
  ])("відмова: %s", (_name, change, reason) => {
    expect(() => pack([["Box data.bin", bin], ["wood.png", png]], change)).toThrow(reason);
  });

  it("відмова: одне велике сховище, названо сто разів", () => {
    const large = new Uint8Array(8 * 1024 * 1024);
    expect(() => pack([["wood.png", png], ["big.bin", large]], (gltf) => { gltf.buffers = Array.from({ length: 100 }, () => ({ uri: "big.bin", byteLength: large.byteLength })); })).toThrow(/Файли разом завеликі: \S+ МБ, а можна до 32 МБ/);
  });

  it("відмова: не JSON", () => {
    expect(() => packGltf(new Uint8Array([1, 2, 3]), new Map())).toThrow("опис моделі пошкоджено");
  });

  it("імʼя зі знаком % без коду не валить пошук", () => {
    expect(() => pack([["Box data.bin", bin], ["100%.png", png]], (gltf) => { gltf.images[0].uri = "100%.png"; })).not.toThrow();
  });
});

describe("прогноз для телефона", () => {
  it("рахує середній рівень: зайві трикутники сервер прибере, а текстури лишаються", () => {
    expect(estimatePhoneLoad({ triangles: 200_000, textures: 0 }, "character")).toEqual({ triangles: 15_000, textureMegabytes: 0, verdict: "easy" });
    expect(estimatePhoneLoad({ triangles: 900, textures: 6 }, "prop")).toEqual({ triangles: 900, textureMegabytes: 32, verdict: "fair" });
    expect(estimatePhoneLoad({ triangles: 900, textures: 20 }, "prop").verdict).toBe("heavy");
  });
});
