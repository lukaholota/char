/// Довга праця з місцями для перепочинку: синхронно доганяє finishSteps, а сервер і браузер вертаються між шматками до інших справ.
export type Steps<Result, Rest = void> = Generator<Rest, Result>;

export function finishSteps<Result>(steps: Steps<Result>): Result {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/// Один шматок праці; null — ще не все.
export function runSlice<Result>(steps: Steps<Result>, sliceMs: number): { value: Result } | null {
  const until = performance.now() + sliceMs;
  do {
    const step = steps.next();
    if (step.done) return { value: step.value };
  } while (performance.now() < until);
  return null;
}

export async function finishStepsWithRests<Result>(steps: Steps<Result>, rest: () => Promise<unknown>, sliceMs: number): Promise<Result> {
  for (;;) {
    const done = runSlice(steps, sliceMs);
    if (done) return done.value;
    await rest();
  }
}
