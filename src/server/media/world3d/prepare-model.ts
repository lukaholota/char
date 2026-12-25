import type { AssetFile } from "@/rules/world3d/assets/asset-address";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import type { ModelReport } from "@/rules/world3d/assets/inspect-model";
import type { ModelStage } from "@/rules/world3d/assets/model-stages";
import { AssetRefusal, type AssetPurpose } from "@/rules/world3d/assets/limits";
import type { WorkerNews } from "./model-worker";
import { openModelWorker } from "./open-model-worker";

export type LevelReport = { triangles: number; bytes: number };
export type PreparedModel = { files: Map<AssetFile, Uint8Array>; report: ModelReport & { levels: LevelReport[] } };
export type ModelUpload = { bytes: Uint8Array; thumbnail: Uint8Array | null; purpose: AssetPurpose; fit: AssetFit };
export type ModelWatch = { signal?: AbortSignal; onStage?(stage: ModelStage): void };

const LONGEST_MS = 40_000;
const WAITING_MODELS = 3;
/// Лише купа JavaScript; числа моделі й пікселі лежать поза нею, їх стримують межі в limits.ts.
const HEAP_MB = 512;
const TOO_COMPLEX = "Модель занадто складна для обробки. Спростіть сітку або зменште текстури й завантажте ще раз.";
/// Межа рахує час на годиннику, тож винна може бути й зайнята машина, а не модель.
const OUT_OF_TIME = "Обробка не вклалася у відведений час. Спробуйте ще раз; якщо повториться, спростіть сітку або зменште текстури.";
const CRASHED = "Обробка моделі обірвалася. Спробуйте ще раз; якщо повториться, збережіть модель у Blender як glTF Binary (.glb) заново.";
export class ModelQueueFull extends Error {}
/// Потік не запустився: винен сервер, а не файл.
export class ModelWorkerBroken extends Error {}

let queue: Promise<unknown> = Promise.resolve();
const accepted = new Set<ModelUpload>();

export async function prepareModel(upload: ModelUpload, watch: ModelWatch = {}): Promise<PreparedModel> {
  watch.signal?.throwIfAborted();
  if (accepted.size >= WAITING_MODELS) throw new ModelQueueFull();
  watch.onStage?.("wait");
  accepted.add(upload);
  const turn = queue;
  const { promise: done, resolve: leave } = Promise.withResolvers<void>();
  queue = turn.then(() => done);
  try {
    await waitForTurn(turn, upload, watch.signal);
    return await buildInWorker(upload, watch);
  } finally {
    accepted.delete(upload);
    leave();
  }
}

const waitForTurn = (turn: Promise<unknown>, upload: ModelUpload, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  void turn.then(() => resolve());
  signal?.addEventListener("abort", () => {
    accepted.delete(upload);
    reject(signal.reason);
  }, { once: true });
});

/// Чужий файл розбираємо в окремому потоці: сайт тим часом відповідає іншим, а завислий чи завеликий потік можна зупинити.
async function buildInWorker(upload: ModelUpload, { signal, onStage }: ModelWatch): Promise<PreparedModel> {
  signal?.throwIfAborted();
  const { promise, resolve, reject } = Promise.withResolvers<PreparedModel>();
  const worker = startWorker(upload);
  let hasStarted = false;
  let failure: NodeJS.ErrnoException | null = null;
  worker.on("message", (news: WorkerNews) => {
    hasStarted = true;
    if ("stage" in news) onStage?.(news.stage);
    else if ("refusal" in news) reject(new AssetRefusal(news.refusal));
    else resolve(news.model);
  });
  worker.on("error", (error) => {
    console.error("Потік обробки моделі впав", error);
    failure = error;
  });
  /// Причину називаємо аж на виході: доти всі повідомлення потоку вже дійшли.
  worker.on("exit", () => reject(explainExit(failure, hasStarted)));
  const clock = setTimeout(() => reject(new AssetRefusal(OUT_OF_TIME)), LONGEST_MS);
  const stop = () => reject(signal!.reason);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    return await promise;
  } finally {
    clearTimeout(clock);
    signal?.removeEventListener("abort", stop);
    await worker.terminate();
  }
}

function startWorker(upload: ModelUpload) {
  try {
    return openModelWorker({ workerData: upload, resourceLimits: { maxOldGenerationSizeMb: HEAP_MB } });
  } catch (error) {
    console.error("Потік обробки моделі не запустився", error);
    throw new ModelWorkerBroken();
  }
}

function explainExit(failure: NodeJS.ErrnoException | null, hasStarted: boolean): Error {
  if (failure?.code === "ERR_WORKER_OUT_OF_MEMORY") return new AssetRefusal(TOO_COMPLEX);
  return hasStarted ? new AssetRefusal(CRASHED) : new ModelWorkerBroken();
}
