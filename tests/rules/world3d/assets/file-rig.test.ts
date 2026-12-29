import { describe, expect, it } from "vitest";
import { carryActs, guessActs } from "@/rules/world3d/assets/clip-acts";
import { parseActs } from "@/rules/world3d/assets/parse-acts";
import { DEFAULT_FITS, type AssetFit } from "@/rules/world3d/assets/fit-model";
import { inspectModel } from "@/rules/world3d/assets/inspect-model";
import { ASSET_LIMITS } from "@/rules/world3d/assets/limits";
import { IDENTITY, invertMatrix, multiply, type Matrix } from "@/rules/world3d/assets/matrix";
import { draftBox, draftMannequin, GlbDraft, listMixamoJoints } from "./build-glb";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Channel = { node: number; path?: string; times?: number[]; values?: number[]; mode?: string };
const SWING = [0, 0, 0, 1, 0, 0, 0.6, 0.8];
const AS_IS: AssetFit = { tilt: 0, yaw: 0, heightMm: null, pivot: "file" };

function addClip(draft: GlbDraft, name: string | undefined, channels: readonly Channel[]) {
  const gltf = draft.gltf as Json;
  const samplers = channels.map(({ path = "rotation", times = [0, 1], values = SWING, mode }) => ({
    input: draft.addNumbers(times, 1), output: draft.addNumbers(values, path === "rotation" ? 4 : path === "weights" ? 1 : 3), ...(mode ? { interpolation: mode } : {}),
  }));
  (gltf.animations ??= []).push({ name, samplers, channels: channels.map(({ node, path = "rotation" }, sampler) => ({ sampler, target: { node, path } })) });
  return draft;
}

/// Два ящики на двох кістках без скіна: анімовано самі вузли.
function draftArm(): GlbDraft {
  const draft = draftBox();
  draft.gltf.nodes = [{ name: "Base", mesh: 0, children: [1] }, { name: "Arm", mesh: 0, translation: [0, 2, 0], scale: [-1, 1, 1] }];
  return draft;
}
const wolfJoints = () => listMixamoJoints().filter(({ name }) => !/Arm|Hand/.test(name));

function inspect(draft: GlbDraft, fit: AssetFit = AS_IS, change?: (gltf: Json) => void) {
  const inspected = inspectModel(draft.build(change), "creature", fit);
  if (!inspected.ok) throw new Error(inspected.reason);
  return inspected;
}
const refuse = (draft: GlbDraft, change?: (gltf: Json) => void) => {
  const inspected = inspectModel(draft.build(change), "creature", AS_IS);
  return inspected.ok ? "прийнято" : inspected.reason;
};

describe("рухи з файла", () => {
  it("нелюдський скелет із рухами живе своїми рухами", () => {
    const { model, report } = inspect(addClip(addClip(draftMannequin(wolfJoints()), "Walk", [{ node: 1 }]), undefined, [{ node: 0, times: [0, 2.5] }]));
    expect(report).toMatchObject({ rig: "file", isRigged: true, clips: [{ name: "Walk", seconds: 1 }, { name: "Рух 2", seconds: 2.5 }], acts: { walk: "Walk", idle: null } });
    expect(model).toMatchObject({ heads: null });
    expect(model.rig!.joints).toHaveLength(wolfJoints().length);
    expect(model.rig!.nodes[0]).toMatchObject({ name: "Model", parent: -1 });
    expect(model.parts[0].joints).not.toBeNull();
  });

  it("людський скелет бере рухи кімнати, доки у файлі немає і спокою, і ходьби, або доки майстер не вирішив інакше", () => {
    const only = addClip(draftMannequin(listMixamoJoints()), "Idle", [{ node: 1 }]);
    expect(inspect(only).report).toMatchObject({ rig: "room", acts: null, clips: [{ name: "Idle" }] });
    expect(inspect(only).report.notes.join()).toMatch(/Узято рухи кімнати/);
    expect(inspect(only, { ...AS_IS, motion: "own" }).report.rig).toBe("file");
    const both = addClip(only, "Walk", [{ node: 1 }]);
    expect(inspect(both).report.rig).toBe("file");
    expect(inspect(both, { ...AS_IS, motion: "library" }).report.rig).toBe("room");
  });

  it("чужому скелету рухи кімнати не підходять, навіть коли майстер їх просить", () => {
    const { report } = inspect(addClip(draftMannequin(wolfJoints()), "Idle", [{ node: 1 }]), { ...AS_IS, motion: "library" });
    expect(report.rig).toBe("file");
    expect(report.notes.join()).toMatch(/не схожий на людський/);
  });

  it("модель без скелета рухає самі вузли, а частини тримаються за найближчий рухомий", () => {
    const { model, report } = inspect(addClip(draftArm(), "Idle", [{ node: 1 }]));
    expect(report).toMatchObject({ rig: "file", bones: 0 });
    const { nodes, joints } = model.rig!;
    expect(joints.map(({ node }) => nodes[node].name).sort()).toEqual(["Arm", "Model"]);
    const used = new Set(model.parts.flatMap(({ joints: bones }) => [...bones!.filter((_, at) => at % 4 === 0)]));
    expect(used.size).toBe(2);
    /// Дзеркальна частина мусить лишитися лицем назовні.
    expect(model.parts.flatMap(({ positions }) => [...positions.filter((_, at) => at % 3 === 1)]).reduce((most, value) => Math.max(most, value), 0)).toBeLessThanOrEqual(3);
  });

  it("рухи порожніх вузлів не рахуються: фігурка стоїть", () => {
    const draft = draftBox();
    draft.gltf.nodes.push({ name: "Camera" });
    const { model, report } = inspect(addClip(draft, "Orbit", [{ node: 1 }]));
    expect(report).toMatchObject({ rig: null, isRigged: false, clips: [{ name: "Orbit" }] });
    expect(model.rig).toBeNull();
    expect(report.notes.join()).toMatch(/не зачіпають видимих частин/);
  });

  it("предмет стоїть нерухомо, хоч би які рухи були у файлі", () => {
    const chest = inspectModel(addClip(draftArm(), "Open", [{ node: 1 }]).build(), "prop", DEFAULT_FITS.prop);
    expect(chest).toMatchObject({ ok: true, report: { rig: null, clips: [], notes: [expect.stringMatching(/Рухи з файла прибрано/)] } });
  });

  it("доріжки спокою відпадають, сталі стискаються до двох кадрів", () => {
    const still = { node: 0, times: [0, 0.5, 1], values: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] };
    const held = { node: 1, times: [0, 0.5, 1], values: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0] };
    const { model } = inspect(addClip(addClip(draftArm(), "Rest", [still]), "Hold", [still, held]));
    expect(model.rig!.clips).toHaveLength(1);
    expect(model.rig!.clips[0]).toMatchObject({ name: "Hold", seconds: 1 });
    expect(model.rig!.clips[0].tracks.map(({ times }) => [...times])).toEqual([[0, 1]]);
  });

  it("повороти вирівнюються, повторні доріжки й назви не плутаються", () => {
    const twice = [{ node: 1, values: [0, 0, 0, 0, 0, 0, 3, 4] }, { node: 1 }];
    const { model, report } = inspect(addClip(addClip(draftArm(), " Idle\n", twice), "Idle", [{ node: 1 }]));
    expect(report.clips.map(({ name }) => name)).toEqual(["Idle", "Idle 2"]);
    expect(model.rig!.clips[0].tracks).toHaveLength(1);
    [0, 0, 0, 1, 0, 0, 0.6, 0.8].forEach((value, at) => expect(model.rig!.clips[0].tracks[0].values[at]).toBeCloseTo(value, 5));
  });

  it("кубічні кадри й зсув читаються, а вузол із матрицею анімувати не можна", () => {
    const cubic = addClip(draftArm(), "Idle", [{ node: 1, path: "translation", mode: "CUBICSPLINE", values: Array.from({ length: 18 }, (_, at) => at) }]);
    expect(inspect(cubic).model.rig!.clips[0].tracks[0]).toMatchObject({ mode: "CUBICSPLINE", path: "translation" });
    const fixed = inspect(addClip(draftArm(), "Idle", [{ node: 1 }]), AS_IS, (gltf) => (gltf.nodes[1] = { mesh: 0, matrix: [...IDENTITY] }));
    expect(fixed.report.clips).toEqual([]);
  });

  it.each<[string, () => string, RegExp]>([
    ["кадри не за порядком", () => refuse(addClip(draftArm(), "Idle", [{ node: 1, times: [1, 0] }])), /не за порядком/],
    ["кадрів і положень різна кількість", () => refuse(addClip(draftArm(), "Idle", [{ node: 1, times: [0, 1, 2] }])), /в анімації кадрів одна кількість/],
    ["година руху", () => refuse(addClip(draftArm(), "Idle", [{ node: 1, times: [0, 3600] }])), /Секунд в одній анімації: 3\s600, а можна до 600/],
    ["забагато рухів", () => refuse(draftArm(), (gltf) => (gltf.animations = Array.from({ length: ASSET_LIMITS.clips + 1 }, () => ({ channels: [], samplers: [] })))), /Анімацій у файлі: 65/],
    ["мільярд кадрів на папері", () => refuse(addClip(draftArm(), "Idle", [{ node: 1 }]), (gltf) => (gltf.accessors[4].count = 1_000_000_000)), /Чисел в усіх анімаціях/],
    ["рух вузла, якого немає", () => refuse(addClip(draftArm(), "Idle", [{ node: 1 }]), (gltf) => (gltf.animations[0].channels[0].target.node = 44)), /замкнено в коло|пошкоджено/],
    ["забагато рухомих частин", () => {
      const draft = draftBox();
      draft.gltf.nodes = Array.from({ length: 300 }, () => ({ mesh: 0 }));
      return refuse(addClip(draft, "Idle", Array.from({ length: 300 }, (_, node) => ({ node }))));
    }, /Кісток разом із прикріпленими/],
  ])("%s — відмова зі зрозумілою причиною", (_, run, reason) => expect(run()).toMatch(reason));

  it("одяг на тих самих кістках не подвоює скелета, хоч привʼязаний в іншому місці", () => {
    const joints = wolfJoints();
    const draft = draftMannequin(joints);
    const [skin] = draft.gltf.skins as Json[];
    const heads = joints.map(({ at }) => at);
    const bind = (shift: (joint: number) => number) => draft.addNumbers(heads.flatMap(([x, y, z], joint) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x + shift(joint), -y, -z, 1]), 16);
    draft.gltf.skins.push({ ...skin, inverseBindMatrices: bind(() => 0.5) });
    draft.gltf.nodes.push({ mesh: 0, skin: 1 });
    addClip(draft, "Idle", [{ node: 1 }]);
    const shared = inspect(draft).model;
    expect(shared.rig!.joints).toHaveLength(joints.length);
    /// Однакове місце привʼязки з урахуванням зсуву: друга сітка стоїть на пів метра далі.
    const half = shared.parts[0].positions.length / 2;
    expect(shared.parts[0].positions[half] - shared.parts[0].positions[0]).toBeCloseTo(0.5, 4);
    draft.gltf.skins[1] = { ...skin, inverseBindMatrices: bind((joint) => joint * 0.01) };
    const { joints: apart, nodes } = inspect(draft).model.rig!;
    expect(apart).toHaveLength(joints.length * 2);
    expect(new Set(apart.map(({ node }) => node)).size).toBe(joints.length * 2);
    expect(nodes.length).toBeGreaterThan(joints.length * 2);
  });
});

describe("форми обличчя", () => {
  const addShapes = (draft: GlbDraft, count = 1) => {
    const lift = draft.addNumbers(Array.from({ length: 24 }, (_, at) => (at === 1 ? 0.5 : 0)), 3);
    Object.assign((draft.gltf.meshes[0].primitives as Json[])[0], { targets: Array.from({ length: count }, () => ({ POSITION: lift })) });
    Object.assign(draft.gltf.meshes[0], { weights: [0.25], extras: { targetNames: ["Smile"] } });
    return draft;
  };

  it("рухома модель зберігає форми, їхні назви й рухи", () => {
    const { model, report } = inspect(addClip(addShapes(draftBox(), 2), "Talk", [{ node: 0, path: "weights", values: [0, 0, 1, 0] }]));
    expect(report).toMatchObject({ rig: "file", morphs: ["Smile", "Форма 2"], acts: { idle: "Talk" } });
    const [{ positions, morphs }] = model.parts;
    expect(morphs).toMatchObject({ weights: [0.25, 0] });
    expect(morphs!.shapes[0].positions[1] - positions[1]).toBeCloseTo(0.5, 5);
  });

  it("нерухома лишається з базовою формою, і про це сказано", () => {
    const { model, report } = inspect(addShapes(draftBox()));
    expect(model.parts[0].morphs).toBeNull();
    expect(report.notes.join()).toMatch(/shape keys\) прибрано/);
  });

  it("надмір форм не відхиляє модель, а пошкоджена форма відхиляє", () => {
    expect(inspect(addShapes(draftBox(), 81)).report.notes.join()).toMatch(/їх 81, .* до 80 форм/);
    const draft = addShapes(draftBox());
    expect(refuse(draft, (gltf) => (gltf.accessors.at(-1).count = 3))).toMatch(/форма \(shape key\) не збігається/);
  });
});

describe("вибірковий набір чисел (sparse)", () => {
  const draftSparse = (rows: number[]) => {
    const draft = draftBox();
    const indices = draft.addNumbers(rows, 1, "short"), values = draft.addNumbers(rows.flatMap(() => [-1, 3, -0.5]), 3);
    const views = (draft.gltf.accessors as Json[]).map(({ bufferView }) => bufferView);
    draft.gltf.accessors[0].sparse = { count: rows.length, indices: { bufferView: views[indices], componentType: 5123 }, values: { bufferView: views[values] } };
    return draft;
  };

  it("змінює лише названі рядки, а без основи решта — нулі", () => {
    expect(inspect(draftSparse([4])).report.sizeMm).toEqual([2000, 3000, 1000]);
    expect(inspect(draftSparse([4]), AS_IS, (gltf) => delete gltf.accessors[0].bufferView).report.sizeMm).toEqual([1000, 3000, 500]);
  });

  it("не пише за межі набору", () => {
    expect(refuse(draftSparse([99]))).toMatch(/виходить за межі даних/);
    expect(refuse(draftSparse([4]), (gltf) => (gltf.accessors[0].sparse.count = 9))).toMatch(/невідомому вигляді/);
  });
});

describe("призначення рухів", () => {
  it.each([
    [["Armature|Run", "Armature|Walk", "Idle_2", "Attack", "Roar"], { idle: "Idle_2", walk: "Armature|Walk", attack: "Attack", cast: "Roar" }],
    [["Survey", "Run", "Bite"], { idle: "Survey", walk: "Run", attack: "Bite", cast: null }],
    [["mixamo.com"], { idle: "mixamo.com", walk: null, attack: null, cast: null }],
    [["Action", "Action.001"], { idle: null, walk: null, attack: null, cast: null }],
  ])("%j", (names, acts) => expect(guessActs(names)).toEqual(acts));

  it("нова версія моделі успадковує вибір майстра, доки такі рухи в ній є", () => {
    const list = (...names: string[]) => names.map((name) => ({ name }));
    const fresh = { acts: { idle: "Idle", walk: "Walk", attack: "Bite", cast: "Cast" }, clips: list("Idle", "Walk", "Bite", "Cast", "Sleep") };
    const earlier = { acts: { idle: "Sleep", walk: "Gone", attack: null, cast: null }, clips: list("Idle", "Walk", "Bite", "Sleep", "Gone") };
    expect(carryActs(fresh, null)).toBe(fresh.acts);
    expect(carryActs(fresh, { ...earlier, acts: null })).toBe(fresh.acts);
    expect(carryActs({ acts: null, clips: [] }, earlier)).toBeNull();
    /// Чарів у старій версії просто не було, тож новий рух для них підхоплюється.
    expect(carryActs(fresh, earlier)).toEqual({ idle: "Sleep", walk: "Walk", attack: null, cast: "Cast" });
  });

  it("приймає лише чотири відомі призначення", () => {
    const acts = { idle: "Idle", walk: null, attack: null, cast: null };
    expect(parseActs(acts)).toEqual(acts);
    for (const wrong of [null, {}, { ...acts, dance: "x" }, { ...acts, idle: "" }, { ...acts, idle: "x".repeat(101) }]) expect(parseActs(wrong)).toBeNull();
  });
});

it("обернена матриця повертає точку назад, а плоску обернути не можна", () => {
  const matrix: Matrix = [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, -0.5, 0, 4, 5, 6, 1];
  multiply(invertMatrix(matrix)!, matrix).forEach((value, cell) => expect(value).toBeCloseTo(IDENTITY[cell], 6));
  expect(invertMatrix([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])).toBeNull();
});
