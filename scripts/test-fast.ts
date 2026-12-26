import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_TEST_TIMEOUT, LOCAL_FAST_TEST_WORKERS, LOCAL_TEST_WORKERS } from "../vitest.test-options.mts";

const BUN_TEST_VERSION = "1.5.0";
const LOW_MEMORY_BATCH_SIZE = 200;
const NODE_TEST_FILES = new Set([
  // JavaScriptCore and V8 produce different vertex ordering for this geometry test.
  "tests/rules/game-lighting.test.ts",
  // Model processing runs in a real Node worker thread.
  "tests/routes/world3d/model-worker.test.ts",
  "tests/routes/world3d/prepare-model.test.ts",
  "tests/routes/world3d/prepare-rigged.test.ts",
  // Drives the V8 garbage collector to count live worlds.
  "tests/components/world3d/world-leak.test.tsx",
]);

const root = fileURLToPath(new URL("..", import.meta.url));
const vitest = join(root, "node_modules", ".bin", "vitest");
const env = {
  ...process.env,
  DATABASE_URL: "postgresql://none:none@127.0.0.1:1/none_test",
  NEXT_PUBLIC_SITE_URL: "https://char.holota.family",
};

function run(command: string, args: string[], extraEnv: Record<string, string> = {}): number {
  const isMac = process.platform === "darwin";
  const result = spawnSync(isMac ? "nice" : command, isMac ? ["-n", "10", command, ...args] : args, {
    cwd: root, env: { ...env, ...extraEnv }, stdio: "inherit",
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function findBunRunner(): { command: string; args: string[] } | undefined {
  if (process.versions.bun === BUN_TEST_VERSION) return { command: process.execPath, args: [] };
  const args = [`--package=bun@${BUN_TEST_VERSION}`, "bun"];
  const version = spawnSync("bunx", [...args, "--version"], { cwd: root, env, encoding: "utf8" });
  if (version.status === 0 && version.stdout.trim().split(/\r?\n/).at(-1) === BUN_TEST_VERSION) {
    return { command: "bunx", args };
  }
}

function writeBunConfig(directory: string): string {
  const config = JSON.parse(readFileSync(join(root, "tsconfig.json"), "utf8"));
  config.compilerOptions = {
    ...config.compilerOptions,
    baseUrl: root,
    paths: { ...config.compilerOptions.paths, "server-only": ["./tests/helpers/server-only-stub.ts"] },
  };
  const path = join(directory, "tsconfig.json");
  writeFileSync(path, JSON.stringify(config));
  return path;
}

function runFastTests(): number {
  const filters = process.argv.slice(2);
  if (filters.some((filter) => filter.startsWith("-"))) {
    throw new Error("Use test:no-db for Vitest flags. test:fast accepts file path filters.");
  }
  const workers = Number(process.env.TEST_FAST_WORKERS ?? LOCAL_FAST_TEST_WORKERS);
  if (!Number.isSafeInteger(workers) || workers < 1) throw new Error("TEST_FAST_WORKERS must be a positive integer.");
  const directory = mkdtempSync(join(tmpdir(), "spells-fast-tests-"));

  try {
    const inventory = join(directory, "test-files.json");
    if (run(vitest, ["list", "--filesOnly", `--json=${inventory}`, ...filters]) !== 0) return 1;
    const files = (JSON.parse(readFileSync(inventory, "utf8")) as { file: string }[]).map(({ file }) => relative(root, file));
    if (!files.length) throw new Error("Vitest found no default-suite test files.");

    const nodeFiles = files.filter((file) => NODE_TEST_FILES.has(file));
    const bunFiles = files.filter((file) => !NODE_TEST_FILES.has(file));
    const bunRunner = bunFiles.length ? findBunRunner() : undefined;
    if (bunFiles.length && !bunRunner) {
      console.log(`Bun ${BUN_TEST_VERSION} is unavailable; running the selected files in Vitest.`);
      return run(vitest, ["run", `--maxWorkers=${Math.min(workers, LOCAL_TEST_WORKERS)}`, ...filters]);
    }
    const timings = join(root, ".vitest", "bun-test-durations.json");
    mkdirSync(join(root, ".vitest"), { recursive: true });
    let bunStatus = 0;
    if (bunRunner) {
      const fileList = join(directory, "bun-files.txt");
      const config = writeBunConfig(directory);
      // Recycle worker processes periodically so long local runs release accumulated memory.
      const batchSize = workers <= 2 ? LOW_MEMORY_BATCH_SIZE : bunFiles.length;
      for (let offset = 0; offset < bunFiles.length; offset += batchSize) {
        const batch = bunFiles.slice(offset, offset + batchSize);
        writeFileSync(fileList, batch.map((file) => `./${file}`).join("\n") + "\n");
        const status = run(bunRunner.command, [
          ...bunRunner.args, "test",
          `--parallel=${workers}`, `--timeout=${DEFAULT_TEST_TIMEOUT}`, "--smol", "--dots",
          "--preload=./tests/setup.ts", `--tsconfig-override=${config}`,
          `--files-from=${fileList}`, `--timings=${timings}`, "--update-timings",
        ]);
        bunStatus ||= status;
      }
    }

    const nodeStatus = nodeFiles.length ? run(vitest, ["run", "--maxWorkers=1", ...nodeFiles], {
      TEST_FILE_DURATIONS_PATH: join(root, ".vitest", "fast-node-file-durations.json"),
    }) : 0;
    return bunStatus || nodeStatus;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

process.exitCode = runFastTests();
