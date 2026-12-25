import { WorldBusyError } from "@/server/db/game-world-busy";

const TURN_LIMIT_MS = 5000;

/// Команди одного світу йдуть по одній: водночас вони лише скасовували б плани одна одної й щоразу читали б сцену наново.
/// Хто не дочекався черги, дістає «зайнято» й уже не виконується; хто завис сам, пропускає наступних.
// shortcut: черга одного процесу сервера; другий процес і зміни поза runWorldCommand ловить перевірка під блокуванням у commitPlan.
export function createQueue(limitMs = TURN_LIMIT_MS, lastTurns = new Map<number, Promise<void>>()) {
  return <Result>(key: number, run: () => Promise<Result>): Promise<Result> =>
    new Promise((resolve, reject) => {
      let isLate = false;
      const giveUp = setTimeout(() => {
        isLate = true;
        reject(new WorldBusyError());
      }, limitMs);
      const turn = (lastTurns.get(key) ?? Promise.resolve()).then(() => {
        clearTimeout(giveUp);
        if (isLate) return;
        const result = (async () => run())();
        result.then(resolve, reject);
        return waitAtMost(result, limitMs);
      });
      lastTurns.set(key, turn);
      void turn.then(() => {
        if (lastTurns.get(key) === turn) lastTurns.delete(key);
      });
    });
}

const waitAtMost = (work: Promise<unknown>, limitMs: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, limitMs);
    const finish = () => {
      clearTimeout(timer);
      resolve();
    };
    work.then(finish, finish);
  });
