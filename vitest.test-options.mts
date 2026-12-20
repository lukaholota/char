import { availableParallelism } from "node:os";

export const LOCAL_TEST_WORKERS = Math.min(3, availableParallelism());
export const LOCAL_FAST_TEST_WORKERS = Math.min(2, availableParallelism());
export const DEFAULT_TEST_WORKERS = process.env.GITHUB_ACTIONS === "true" ? undefined : LOCAL_TEST_WORKERS;
export const DEFAULT_TEST_TIMEOUT = 15000;

export const RULES_TEST_FILES = [
  "src/rules/**/*.test.ts",
  "tests/rules/**/*.test.ts",
  "tests/rules-2024/**/*.test.ts",
];
