import * as Sentry from "@sentry/nextjs";

/// Для роботи, що переживає свій запит (таймери, LISTEN, потік): інакше кожен її запит до бази назавжди лишається дочірнім спаном того запиту — так падала памʼять у грудні 2026.
export function runOutsideRequestTrace<Result>(task: () => Result): Result {
  return Sentry.withActiveSpan(null, () => Sentry.suppressTracing(task));
}
