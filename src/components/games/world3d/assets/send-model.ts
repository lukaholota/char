import { measureSending, measureStage, MODEL_STAGES, type ModelProgress, type ModelStage } from "@/rules/world3d/assets/model-stages";

/// signal скасовує і передавання, і обробку: сервер прибирає за собою, а попередня версія моделі лишається.
export type UploadWatch = { signal?: AbortSignal; onProgress?(progress: ModelProgress): void };
/// status 0 — звʼязок обірвався або сервер мовчав надто довго.
export type UploadReply = { status: number; body: unknown };

/// Сервер рахує модель до кількох десятків секунд, а повільний телефон ще й довго передає файл.
const SILENCE_LIMIT_MS = 120_000;

/// XMLHttpRequest, а не fetch: лише він каже, скільки байтів уже пішло.
export function sendModel(path: string, form: FormData, { signal, onProgress }: UploadWatch): Promise<UploadReply> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    let [silence, isCancelled]: [ReturnType<typeof setTimeout> | undefined, boolean] = [undefined, false];
    const expectNews = () => {
      clearTimeout(silence);
      silence = setTimeout(() => request.abort(), SILENCE_LIMIT_MS);
    };
    const cancel = () => {
      isCancelled = true;
      request.abort();
    };
    const finish = () => {
      clearTimeout(silence);
      signal?.removeEventListener("abort", cancel);
      if (isCancelled) reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
      else resolve(readReply(request.status, request.responseText));
    };
    request.upload.onprogress = ({ loaded, total }) => {
      expectNews();
      onProgress?.(measureSending(loaded, total));
    };
    request.onprogress = () => {
      expectNews();
      const stage = readLines(request.responseText).flatMap((line) => (isStage(line) ? [line.stage] : [])).at(-1);
      if (stage) onProgress?.(measureStage(stage));
    };
    request.onloadend = finish;
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    signal?.addEventListener("abort", cancel);
    request.open("POST", path);
    request.setRequestHeader("Accept", "application/x-ndjson");
    expectNews();
    request.send(form);
  });
}

/// Останній рядок потоку — справжня відповідь зі своїм статусом; відмова до початку обробки приходить звичайним JSON.
function readReply(status: number, text: string): UploadReply {
  const last = readLines(text).at(-1);
  if (status !== 200) return { status, body: last ?? null };
  return isFinal(last) ? last : { status: 0, body: null };
}

function readLines(text: string): unknown[] {
  return text.split("\n").flatMap((line) => {
    try {
      return line ? [JSON.parse(line) as unknown] : [];
    } catch {
      return [];
    }
  });
}
const isStage = (line: unknown): line is { stage: ModelStage } => typeof line === "object" && line !== null && "stage" in line && Object.hasOwn(MODEL_STAGES, String(line.stage));
const isFinal = (line: unknown): line is UploadReply => typeof line === "object" && line !== null && "status" in line && "body" in line;
