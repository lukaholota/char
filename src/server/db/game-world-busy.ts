const BUSY_CODES: ReadonlySet<unknown> = new Set(["P2028", "P2034"]);

/// Стіл зайнятий: той самий запит можна безпечно надіслати ще раз.
export class WorldBusyError extends Error {}

/// Дедлок (40P01) драйвер Prisma свого коду не має: він видний лише з тексту.
const isWorldBusy = (error: unknown) => error instanceof Error && (("code" in error && BUSY_CODES.has(error.code)) || /40P01|deadlock detected/u.test(error.message));

/// Повтор починає все спочатку, з читання: виконане вдруге не пишеться, а застаріле не записується.
export async function retryWhenBusy<Result>(run: () => Promise<Result>): Promise<Result> {
  try {
    return await run().catch((error: unknown) => (isWorldBusy(error) ? run() : Promise.reject(error)));
  } catch (error) {
    throw isWorldBusy(error) ? new WorldBusyError() : error;
  }
}
