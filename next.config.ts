import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

import { IMAGE_OPTIMIZER_CACHE_TTL, buildStaticAssetHeaders } from "./src/lib/assets/cache-policy";
import { readMediaBaseUrl } from "./src/lib/media-url";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DEV_DIST_DIR || ".next",
  output: "standalone",
  deploymentId: process.env.DEPLOYMENT_VERSION,
  env: { NEXT_PUBLIC_DEPLOYMENT_VERSION: process.env.DEPLOYMENT_VERSION || "" },
  experimental: {
    webpackMemoryOptimizations: true,
    serverActions: { bodySizeLimit: "10mb" },
  },
  // Образ збирається паралельно з джобою checks, де той самий `tsc --noEmit` уже йде, і деплой
  // без неї не стартує; друга перевірка всередині next build коштувала ~47 с.
  typescript: { ignoreBuildErrors: process.env.SKIP_BUILD_TYPECHECK === "1" },
  images: {
    minimumCacheTTL: IMAGE_OPTIMIZER_CACHE_TTL,
    remotePatterns: [{ protocol: "https", hostname: "media.char.holota.family" }],
  },
  async headers() {
    return buildStaticAssetHeaders();
  },
  async rewrites() {
    const media = readMediaBaseUrl();
    return [
      { source: "/scene-sounds/:file", destination: `${media}/scene-sounds/:file` },
      { source: "/map-media/library/tiles/:file", destination: `${media}/library/tiles/:file` },
      { source: "/map-media/token-images/:owner/:file", destination: `${media}/token-images/:owner/:file` },
    ];
  },
  async redirects() {
    return [
      {
        source: "/spell",
        destination: "/spells",
        permanent: true,
      },
      {
        source: "/spell/:path*",
        destination: "/spells/:path*",
        permanent: true,
      },
    ];
  },
};

// Source maps вимкнені явно, а не «поки не налаштували». Без них стектрейси мініфіковані —
// це відомий хвіст (див. docs/MONITORING.md). Але увімкнені без вивантаження вони гірші за
// вимкнені: .map лягли б поруч зі збіркою й роздавалися б публічно, тобто вихідний код сайту
// став би доступним усім. Вмикати одночасно з SENTRY_AUTH_TOKEN, не раніше.
export default withSentryConfig(nextConfig, {
  org: "char-da",
  project: "javascript-nextjs",
  silent: !process.env.CI,
  sourcemaps: { disable: true },
});
