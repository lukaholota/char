import { AsyncLocalStorage } from "node:async_hooks";

/// Хто зараз увійшов: підміняє сесію в тестах маршрутів через vi.mock("@/server/db/current-user", () => import("./signed-in")).
export const signedIn = { userId: null as number | null };
/// Користувач одного запиту: паралельні запити різних людей не переплутаються.
export const requestUser = new AsyncLocalStorage<number>();
export const findCurrentUserId = async () => requestUser.getStore() ?? signedIn.userId;
