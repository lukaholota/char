import { readFileSync } from "node:fs";
import { Worker, type WorkerOptions } from "node:worker_threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { ModelQueueFull, ModelWorkerBroken, prepareModel, type ModelWatch } from "@/server/media/world3d/prepare-model";
import { openModelWorker } from "@/server/media/world3d/open-model-worker";
import { bundleModelWorker, MODEL_WORKER_FILE } from "../../../scripts/world3d/bundle-model-worker";
import { draftBox, GlbDraft, packGlb } from "../../rules/world3d/assets/build-glb";

vi.mock("@/server/media/world3d/open-model-worker", async (importOriginal) => {
  const { openModelWorker } = await importOriginal<typeof import("@/server/media/world3d/open-model-worker")>();
  return { openModelWorker: vi.fn(openModelWorker) };
});

const openRealWorker = vi.mocked(openModelWorker).getMockImplementation()!;
const prepare = (bytes: Uint8Array, watch?: ModelWatch) => prepareModel({ bytes, thumbnail: null, purpose: "prop", fit: DEFAULT_FITS.prop }, watch);
const box = () => prepare(draftBox().build());
const TELL_START = "require('node:worker_threads').parentPort.postMessage({ stage: 'check' });";

/// Наступний потік — підставлений; повертає обіцянку, що його справді зупинено.
function replaceNextWorker(open: (options: WorkerOptions) => Worker): Promise<number> {
  return new Promise((resolve) => vi.mocked(openModelWorker).mockImplementationOnce((options) => open(options).once("exit", resolve)));
}

function draftHills(side: number): Uint8Array {
  const draft = new GlbDraft();
  const spots = Array.from({ length: side * side }, (_, at) => [at % side, Math.floor(at / side)]);
  const faces = spots.flatMap(([x, y], at) => (x + 1 < side && y + 1 < side ? [at, at + 1, at + side, at + 1, at + side + 1, at + side] : []));
  const attributes = { POSITION: draft.addNumbers(spots.flatMap(([x, y]) => [x / side, Math.sin(x / 9) * Math.cos(y / 7) / 20, y / side]), 3) };
  draft.gltf.meshes.push({ primitives: [{ attributes, indices: draft.addNumbers(faces, 1, "int") }] });
  draft.gltf.nodes.push({ mesh: 0 });
  return draft.build();
}

afterEach(() => void vi.useRealTimers());

describe("потік обробки моделей", () => {
  it("готовий файл потоку зібрано з чинного коду (якщо ні — bunx tsx scripts/world3d/bundle-model-worker.ts)", async () => {
    expect(readFileSync(MODEL_WORKER_FILE, "utf8") === (await bundleModelWorker())).toBe(true);
  });

  it("поки важка модель обробляється, сайт вільний відповідати іншим", async () => {
    const bytes = draftHills(340);
    const before = performance.eventLoopUtilization();
    const { report } = await prepare(bytes);
    expect(report.triangles).toBeGreaterThan(200_000);
    expect(performance.eventLoopUtilization(before).utilization).toBeLessThan(0.5);
  }, 60_000);

  it("хто скасував завантаження, того модель зупиняється посеред роботи, а наступна йде далі", async () => {
    const gone = new AbortController();
    const stopped = replaceNextWorker(openRealWorker);
    const stages: string[] = [];
    const job = prepare(draftHills(340), { signal: gone.signal, onStage: (stage) => {
      stages.push(stage);
      if (stage === "check") gone.abort();
    } });
    await expect(job).rejects.toThrow(/abort/i);
    await expect(stopped).resolves.toBe(1);
    expect(stages).toEqual(["wait", "check"]);
    await expect(box()).resolves.toBeTruthy();
  });

  it("завислу обробку зупиняє час, і черга живе", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const stopped = replaceNextWorker(() => new Worker(`${TELL_START} for (;;);`, { eval: true }));
    const running = Promise.withResolvers<void>();
    const job = expect(prepare(draftBox().build(), { onStage: (stage) => stage === "check" && running.resolve() })).rejects.toThrow("Обробка не вклалася у відведений час. Спробуйте ще раз");
    await running.promise;
    await vi.advanceTimersByTimeAsync(41_000);
    await job;
    await expect(stopped).resolves.toBe(1);
    vi.useRealTimers();
    await expect(box()).resolves.toBeTruthy();
  });

  it.each([
    ["забракло памʼяті", "const kept = []; for (let at = 0; ; at += 1) kept.push({ at, next: [at] });", "Модель занадто складна"],
    ["помилка в коді", `${TELL_START} throw new Error('зламано');`, "Обробка моделі обірвалася"],
    ["потік вийшов мовчки", `${TELL_START} process.exit(0);`, "Обробка моделі обірвалася"],
  ])("потік упав: %s — зрозуміла відмова, а сайт і черга живі", async (_, code, reason) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    void replaceNextWorker(({ resourceLimits }) => new Worker(code, { eval: true, resourceLimits: { maxOldGenerationSizeMb: Math.min(32, resourceLimits!.maxOldGenerationSizeMb!) } }));
    await expect(box()).rejects.toThrow(reason);
    log.mockRestore();
    await expect(box()).resolves.toBeTruthy();
  });

  it.each<[string, () => Worker]>([
    ["файла потоку немає", () => new Worker("/nowhere/world3d-model-worker.cjs")],
    ["код потоку падає ще на старті", () => new Worker("throw new Error('немає sharp')", { eval: true })],
    ["потік вийшов, нічого не сказавши", () => new Worker("process.exit(0)", { eval: true })],
    ["система не дала потоку", () => { throw new Error("ERR_WORKER_INIT_FAILED"); }],
  ])("%s — винен сервер, а не файл, і черга живе", async (_, open) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(openModelWorker).mockImplementationOnce(open);
    await expect(box()).rejects.toBeInstanceOf(ModelWorkerBroken);
    log.mockRestore();
    await expect(box()).resolves.toBeTruthy();
  });

  it("скасовані в черзі одразу звільняють місце, а порядок лишається", async () => {
    const running = Promise.withResolvers<void>();
    let isFirstDone = false;
    const first = prepare(draftHills(340), { onStage: (stage) => stage === "check" && running.resolve() }).then(() => (isFirstDone = true));
    await running.promise;
    const gone = new AbortController();
    const cancelled = [prepare(draftBox().build(), { signal: gone.signal }), prepare(draftBox().build(), { signal: gone.signal })];
    await expect(box()).rejects.toBeInstanceOf(ModelQueueFull);
    gone.abort();
    const next = box().then(() => isFirstDone);
    const results = await Promise.allSettled(cancelled);
    expect(results.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(isFirstDone).toBe(false);
    await expect(next).resolves.toBe(true);
    await first;
  });

  it.each([
    ["один довгий ключ", 1500, 1, 350_000],
    ["дуже довгий ключ", 300_000, 1, 300_000],
    ["довгі ключі один в одному", 40, 60, 350_000],
  ])("чужі поля, %s: звичайна відмова, памʼяті потоку вистачає", async (_, keyBytes, levels, count) => {
    const fields = Array.from({ length: count }, (_, at) => `"${at.toString(36)}":{}`).join(",");
    const bytes = packGlb(`{"asset":{"version":"2.0"},${`"${"k".repeat(keyBytes)}":{`.repeat(levels)}${fields}${"}".repeat(levels)}}`);
    void replaceNextWorker((options) => openRealWorker({ ...options, resourceLimits: { maxOldGenerationSizeMb: 256 } }));
    await expect(prepare(bytes)).rejects.toThrow("немає жодної поверхні");
  });
});
