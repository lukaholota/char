import { configDefaults, defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { DB_INTEGRATION_TEST_FILES } from "./vitest.db-integration-files.mts";
import { CORPUS_TEST_FILES } from "./vitest.corpus-files.mts";
import { QUARANTINE_TEST_FILES } from "./vitest.quarantine-files.mts";
import { DEFAULT_TEST_TIMEOUT, DEFAULT_TEST_WORKERS, RULES_TEST_FILES } from "./vitest.test-options.mts";

const excludedFiles = [
  ...configDefaults.exclude,
  ...DB_INTEGRATION_TEST_FILES,
  ...CORPUS_TEST_FILES,
  ...QUARANTINE_TEST_FILES,
];

export default defineConfig({
  resolve: { alias: {
    "@": fileURLToPath(new URL("./src", import.meta.url)),
    "server-only": fileURLToPath(new URL("./tests/helpers/server-only-stub.ts", import.meta.url)),
  } },
  test: {
    environment: "node",
    pool: "threads",
    maxWorkers: DEFAULT_TEST_WORKERS,
    projects: [
      {
        extends: true,
        test: {
          name: "rules",
          include: RULES_TEST_FILES,
          exclude: excludedFiles,
          isolate: false,
        },
      },
      {
        extends: true,
        test: {
          name: "app",
          include: [
            "src/**/*.test.ts",
            "tests/logic/**/*.test.ts",
            "tests/golden/levelup/**/*.test.ts",
            "tests/content/**/*.test.ts",
            "tests/components/**/*.test.{ts,tsx}",
            "tests/routes/**/*.test.ts",
          ],
          exclude: [...excludedFiles, ...RULES_TEST_FILES],
        },
      },
    ],
    setupFiles: ["tests/setup.ts"],
    reporters: ["default", ["./tests/reporters/file-durations.ts", {
      outputPath: process.env.TEST_FILE_DURATIONS_PATH ?? ".vitest/no-db-file-durations.json",
    }]],
    fileParallelism: true,
    // Дефолтні 5 с дають фальшиві таймаути на content-тестах, коли поруч іде lint, next dev
    // чи прогін іншої сесії: term-card.test.ts сам по собі 1,6 с, під навантаженням — 9 с.
    testTimeout: DEFAULT_TEST_TIMEOUT,
  },
});


