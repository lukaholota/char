import { describe, expect, it } from "vitest";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { inspectModel } from "@/rules/world3d/assets/inspect-model";
import { ASSET_LIMITS } from "@/rules/world3d/assets/limits";
import { buildPngHeader, draftBox, GlbDraft, packGlb } from "./build-glb";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const refuse = (bytes: Uint8Array) => {
  const inspected = inspectModel(bytes, "prop", DEFAULT_FITS.prop);
  return inspected.ok ? "прийнято" : inspected.reason;
};
const refuseBox = (change: (gltf: Json) => void) => refuse(draftBox().build(change));

function draftPicture(bytes: Uint8Array, copies = 1): Uint8Array {
  const draft = draftBox();
  for (let at = 0; at < copies; at += 1) draft.gltf.images.push({ bufferView: draft.addBytes(bytes), mimeType: "image/png" });
  return draft.build();
}

describe("ворожі й зламані файли", () => {
  it.each<[string, () => string, RegExp]>([
    ["не glb", () => refuse(new TextEncoder().encode("<script>alert(1)</script> просто текст")), /не файл \.glb/],
    ["порожній", () => refuse(new Uint8Array()), /не файл \.glb/],
    ["старий GLB", () => refuse(packGlb("{}", undefined, 1)), /Версія GLB 1/],
    ["обрізаний", () => refuse(draftBox().build().subarray(0, 400)), /заявлено .+ байтів, а є 400/],
    ["частина довша за файл", () => {
      const file = draftBox().build();
      new DataView(file.buffer).setUint32(12, 0x7fffffff, true);
      return refuse(file);
    }, /виходить за кінець файлу/],
    ["частина без заголовка", () => {
      const file = Uint8Array.from([...packGlb("{}"), 0, 0]);
      new DataView(file.buffer).setUint32(8, file.byteLength, true);
      return refuse(file);
    }, /виходить за кінець файлу/],
    ["завеликий", () => refuse(new Uint8Array(ASSET_LIMITS.sourceBytes + 1)), /Файл завеликий: 33 МБ, а можна до 32 МБ\./],
    ["зіпсований JSON", () => refuse(packGlb("{\"asset\":")), /Опис моделі у файлі пошкоджено/],
    ["не UTF-8", () => refuse(packGlb(Uint8Array.from([0xff, 0xfe, 0xff, 0xff]))), /пошкоджено/],
    ["JSON-бомба", () => refuse(packGlb(" ".repeat(ASSET_LIMITS.jsonBytes + 4))), /Опис моделі завеликий: 5 МБ, а можна до 4 МБ\./],
    ["опис першим не йде", () => {
      const file = packGlb("{}");
      new DataView(file.buffer).setUint32(16, 0x004e4942, true);
      return refuse(file);
    }, /немає опису/],
    ["не та версія glTF", () => refuseBox((gltf) => (gltf.asset.version = "1.0")), /Версія glTF 1\.0/],
    ["поле не того типу", () => refuseBox((gltf) => (gltf.nodes = "усі")), /не відповідає glTF 2\.0 \(nodes\)/],
    ["зовнішній файл даних", () => refuseBox((gltf) => (gltf.buffers[0].uri = "https://evil.example/x.bin")), /посилається на інший файл/],
    ["картинка за адресою", () => refuseBox((gltf) => gltf.images.push({ uri: "http://169.254.169.254/latest" })), /посилається на інший файл/],
    ["вбудована адреса data:", () => refuseBox((gltf) => gltf.images.push({ uri: "data:image/svg+xml,<svg/>" })), /посилається на інший файл/],
    ["два сховища", () => refuseBox((gltf) => gltf.buffers.push({ byteLength: 4 })), /2 сховища/],
    ["Draco", () => refuseBox((gltf) => (gltf.extensionsRequired = ["KHR_draco_mesh_compression"])), /стиснено Draco/],
    ["Meshopt без позначки", () => refuseBox((gltf) => (gltf.bufferViews[0].extensions = { EXT_meshopt_compression: {} })), /стиснено Meshopt/],
    ["невідоме обовʼязкове розширення", () => refuseBox((gltf) => (gltf.extensionsRequired = ["EVIL_run_script"])), /EVIL_run_script/],
    ["дані за межами", () => refuseBox((gltf) => (gltf.bufferViews[0].byteLength = 9_000_000)), /виходять за його межі/],
    ["сховище більше за файл", () => refuseBox((gltf) => (gltf.buffers[0].byteLength = 9_000_000)), /виходять за його межі/],
    ["набір чисел довший за дані", () => refuseBox((gltf) => (gltf.accessors[0].count = 9)), /виходить за межі даних|не збігаються/],
    ["невідомий тип чисел", () => refuseBox((gltf) => (gltf.accessors[0].componentType = 1234)), /невідомому вигляді/],
    ["вибірковий набір", () => refuseBox((gltf) => (gltf.accessors[0].sparse = { count: 1 })), /sparse/],
    ["номер вершини за межами", () => refuseBox((gltf) => (gltf.accessors[0].count = 7) && (gltf.accessors[1].count = 7)), /посилається на вершину, якої немає/],
    ["мільярд вершин на папері", () => refuseBox((gltf) => (gltf.accessors[0].count = 1_000_000_000)), /Вершин у моделі: 1\s000\s000\s000/],
    ["сітка, повторена тисячі разів", () => refuseBox((gltf) => {
      gltf.accessors[2].count = 9_000;
      gltf.nodes = Array.from({ length: 900 }, () => ({ mesh: 0 }));
    }), /Трикутників у моделі: 2\s700\s000, а можна до 250\s000/],
    ["забагато частин", () => refuseBox((gltf) => (gltf.nodes = Array.from({ length: 1001 }, () => ({ mesh: 0 })))), /Окремих частин у сцені: 1\s001/],
    ["забагато обʼєктів", () => refuseBox((gltf) => (gltf.nodes = Array.from({ length: 4001 }, () => ({})))), /Обʼєктів у файлі/],
    ["забагато матеріалів", () => refuseBox((gltf) => (gltf.materials = Array.from({ length: 33 }, () => ({})))), /Матеріалів: 33, а можна до 32/],
    ["забагато кісток", () => refuseBox((gltf) => (gltf.skins = [{ joints: Array.from({ length: 161 }, (_, at) => at) }])), /Кісток: 161/],
    ["глибоке дерево", () => refuseBox((gltf) => (gltf.nodes = Array.from({ length: 200 }, (_, at) => ({ ...(at < 199 ? { children: [at + 1] } : { mesh: 0 }) })))), /Вкладених рівнів/],
    ["коло вузлів", () => refuseBox((gltf) => (gltf.nodes = [{ children: [1], mesh: 0 }, { children: [0] }])), /замкнено в коло/],
    ["двоє батьків", () => refuseBox((gltf) => (gltf.nodes = [{ children: [2] }, { children: [2] }, { mesh: 0 }])), /замкнено в коло/],
    ["дитина, якої немає", () => refuseBox((gltf) => (gltf.nodes[0].children = [77])), /замкнено в коло/],
    ["скелет, якого немає", () => refuse(brokenSkin((gltf) => (gltf.nodes[0].skin = 5))), /замкнено в коло/],
    ["кістка, якої немає", () => refuse(brokenSkin((gltf) => (gltf.skins[0].joints = [0, 99]))), /замкнено в коло|пошкоджено/],
    ["нульовий масштаб", () => refuseBox((gltf) => (gltf.nodes[0].scale = [1, 0, 1])), /стиснуто в площину/],
    ["нескінченний масштаб", () => refuseBox((gltf) => (gltf.nodes = [{ children: [1], scale: [1e300, 1e300, 1e300] }, { mesh: 0, scale: [1e300, 1e300, 1e300] }])), /нескінченн/],
    ["порожнє число у вершині", () => refuse(draftNumbers([NaN, 0, 0, 1, 0, 0, 0, 1, 0])), /нескінченне чи порожнє число \(рядок 1\)/],
    ["гігантська модель", () => refuse(draftNumbers([0, 0, 0, 5000, 0, 0, 0, 5000, 0])), /5000 м, а можна до 1000 м/],
    ["модель-порошинка", () => refuse(draftNumbers([0, 0, 0, 1e-5, 0, 0, 0, 1e-5, 0])), /менша за 1 мм/],
    ["лише лінії", () => refuseBox((gltf) => (gltf.meshes[0].primitives[0].mode = 1)), /жодної поверхні/],
    ["без трикутників", () => refuseBox((gltf) => (gltf.accessors[2].count = 2)), /жодного трикутника/],
    ["порожня сцена", () => refuseBox((gltf) => (gltf.nodes = [])), /жодної поверхні/],
    ["картинка-скрипт", () => refuse(draftPicture(new TextEncoder().encode("<svg onload=alert(1)>".padEnd(64)))), /не є картинкою/],
    ["картинка-бомба", () => refuse(draftPicture(buildPngHeader(60_000, 60_000))), /60\s000, а можна до 4\s?096/],
    ["забагато пікселів разом", () => refuse(draftPicture(buildPngHeader(4096, 4096), 2)), /Пікселів у всіх текстурах разом/],
    ["матеріал, якого немає", () => refuseBox((gltf) => (gltf.meshes[0].primitives[0].material = 9)), /матеріал, якого немає/],
  ])("%s — відмова зі зрозумілою причиною", (_, run, reason) => expect(run()).toMatch(reason));

  it("випадково зіпсований файл дає відмову або модель, але ніколи не виняток", () => {
    const good = draftBox().build();
    let seed = 7;
    const pick = (limit: number) => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % limit;
    for (let run = 0; run < 1500; run += 1) {
      const broken = good.slice();
      for (let at = 0; at < 4; at += 1) broken[12 + pick(broken.length - 12)] = pick(256);
      expect(typeof refuse(broken)).toBe("string");
    }
  });
});

function draftNumbers(spots: number[]): Uint8Array {
  const draft = new GlbDraft();
  draft.gltf.meshes.push({ primitives: [{ attributes: { POSITION: draft.addNumbers(spots, 3) } }] });
  draft.gltf.nodes.push({ mesh: 0 });
  return draft.build();
}

function brokenSkin(change: (gltf: Json) => void): Uint8Array {
  const draft = draftBox();
  Object.assign((draft.gltf.meshes[0].primitives as Json[])[0].attributes, { JOINTS_0: draft.addNumbers(new Array(32).fill(0), 4, "short"), WEIGHTS_0: draft.addNumbers(new Array(32).fill(0.25), 4) });
  draft.gltf.nodes[0].skin = 0;
  draft.gltf.skins.push({ joints: [0] });
  return draft.build(change);
}
