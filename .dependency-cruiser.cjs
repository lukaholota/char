module.exports = {
  forbidden: [
    {
      name: "prisma-only-in-server-db",
      comment: "Prisma access belongs exclusively to the database boundary.",
      from: { pathNot: "^src/server/db/" },
      to: { path: "^src/lib/prisma\\.ts$" },
    },
    {
      name: "world3d-only-by-dynamic-import",
      severity: "error",
      comment: "The 3D world loads after an explicit entry: outside it only `import type` or `import()`.",
      from: { pathNot: "^src/components/games/world3d/" },
      to: { path: "^src/components/games/world3d/", dependencyTypesNot: ["dynamic-import", "type-only"] },
    },
    {
      name: "three-only-in-world3d",
      severity: "error",
      comment: "The engine must never reach ordinary pages.",
      from: { pathNot: "^src/components/games/world3d/" },
      to: { path: "node_modules/(@types/)?three/" },
    },
    {
      name: "world3d-rules-stay-pure",
      severity: "error",
      comment: "World rules run on the server and in the browser alike.",
      from: { path: "^src/rules/world3d/" },
      to: { path: "^(src/(components|server|app)/|node_modules/(react/index|react-dom|three|@prisma)/?)", dependencyTypesNot: ["type-only"] },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
  },
};
