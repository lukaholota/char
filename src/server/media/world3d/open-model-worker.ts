import { Worker, type WorkerOptions } from "node:worker_threads";

/// Адреса мусить стояти просто тут: за нею збірка знаходить готовий файл потоку й кладе його поруч із сервером.
export const openModelWorker = (options: WorkerOptions): Worker => new Worker(new URL("../../../lib/generated/world3d-model-worker.cjs", import.meta.url), options);
