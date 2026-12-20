import { configDefaults, defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: [
      "tests/database.test.ts",
      "tests/content/ruleset-server-filter.test.ts",
      "tests/content/creator-content-parity.test.ts",
      "tests/content/ruleset-2024-isolation.test.ts",
      "tests/content/ruleset-2024-creator.test.ts",
      "tests/content/choice-option-integrity.test.ts",
      "tests/content/species-choices-2024.test.ts",
      "tests/logic/multiclass-resolver.test.ts",
      "tests/rules/class-progression.test.ts",
      // Обидва приїхали сюди 2026-09-01: вони лежали в наборі CI і ходили в базу, через що
      // «CI без бази» (Р8 → Р32) було правдою лише на папері. `species-choices-2024` питає
      // prisma напряму; `acceptance-ten` — через `findUserDataTables` у tests/user-data.ts,
      // хоч 28 із 29 його перевірок і без того skipped.
      "tests/rules-2024/acceptance-ten.test.ts",
      // KR27.1: пʼятнадцять мультикласових персонажів — ~123 виклики `levelUpCharacter`,
      // кожен зі снапшотом і транзакцією. Бʼє по базі так само, як десятка, тому стоїть у
      // тій самій парі місць: у `DB_INTEGRATION_TEST_FILES` юніт-конфігу й тут.
      "tests/rules-2024/multiclass-fifteen.shard-*.test.ts",
      "tests/actions/**/*.test.ts",
      "tests/db/**/*.test.ts",
      "tests/pdf/**/*.test.ts",
      // KR22.5: golden створення й похідного стану не входили в жоден конфіг —
      // `bun run test tests/golden/creation.test.ts` відповідав «No test files found». Сітка
      // безпеки, яка ніде не запускається, не сітка. Левелап-golden лишається у vitest.config.mts,
      // він там уже проганявся.
      //
      // `tests/golden/content-sweep/**` сюди свідомо НЕ додано: ці шість прогонів написані в
      // KR2.1b до імпорту 2024 і сканують `prisma.<модель>.findMany()` **без фільтра редакції**,
      // тому зараз читають обидві. Виміряно 2026-08-29 на spells_test: у `feats.json` 81 ключ —
      // рівно 92 риси 2014 мінус расові обмеження, — а тест сканує 156. Расам і рисам вистачило б
      // `where: { ruleset: "RULES_2014" }`, але походженням ні: у їхньому golden 90 записів, тоді
      // як 2014 їх 75, а всього 91. Це розходження контенту, а не фільтра, і воно належить O2.
      "tests/golden/creation.test.ts",
      "tests/golden/derived-state/**/*.test.ts",
    ],
    // Обхід пресетів — ~2700 персонажів, ~25 хв і файли довші за гейт 90 с; лише через `bun run test:preset-sweep`.
    exclude: [...configDefaults.exclude, ...(process.env.PRESET_SWEEP ? [] : ["tests/actions/preset-sweep.shard-*.test.ts"])],
    setupFiles: ["tests/setup.ts"],
    // Кожен воркер отримує власну копію spells_test (див. tests/global-setup-db-copies.ts),
    // тому файли можуть іти паралельно й прогони різних сесій не заважають один одному.
    // Замір восьми файлів на локальному Postgres 2026-12-19: 3 воркери швидші за 4 та споживають менше пам'яті.
    // TEST_DB_WORKERS=1 повертає послідовний прогін.
    globalSetup: ["tests/global-setup-db-copies.ts"],
    reporters: ["default", "./tests/reporters/file-durations.ts"],
    maxWorkers: Number(process.env.TEST_DB_WORKERS ?? 3),
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
