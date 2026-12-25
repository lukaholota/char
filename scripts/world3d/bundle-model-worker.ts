import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const MODEL_WORKER_FILE = `${ROOT}src/lib/generated/world3d-model-worker.cjs`;

/// Turbopack кладе файл потоку в збірку сирим, разом з адресами «@/», тому збираємо його самі; sharp нативний і лишається зовні.
export async function bundleModelWorker(): Promise<string> {
  const { outputFiles } = await build({
    absWorkingDir: ROOT,
    entryPoints: ["src/server/media/world3d/model-worker.ts"],
    bundle: true, minify: true, write: false, platform: "node", target: "node22", format: "cjs", charset: "utf8", external: ["sharp"],
    banner: { js: "/* eslint-disable */ // Створено `bunx tsx scripts/world3d/bundle-model-worker.ts`; руками не правити." },
  });
  return outputFiles[0].text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) void bundleModelWorker().then((code) => writeFileSync(MODEL_WORKER_FILE, code));
