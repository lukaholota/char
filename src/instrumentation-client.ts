import * as Sentry from "@sentry/nextjs";

import { sharedSentryOptions } from "@/lib/monitoring/sentry-options";
import { watchCutPage } from "@/lib/offline/revive-cut-page";

Sentry.init({
  ...sharedSentryOptions,
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
});
watchCutPage();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
