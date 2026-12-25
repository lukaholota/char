import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import ts from "typescript";
import { expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000 });

/// Темний зір героя складається з рис, предметів, виду й домашніх правил. Дія, що їх пише, мусить розбудити кімнати героя.
const DARKVISION_WRITE = /\.(persFeature\.(create|createMany|upsert|delete|deleteMany)|persMagicItem\.(create|createMany|update|updateMany|upsert|delete|deleteMany))$/;
const PERS_WRITE = /\.pers\.(update|updateMany|upsert)$/;
const PERS_DARKVISION_FIELD = /\b(raceId|subraceId|houseRules|raceVariants|raceChoiceOptions|features|magicItems)\s*[:,}]/;

const NEW_PERS = "персонаж щойно створений, жодна кімната його ще не показує";
const SPENDS_ONLY = "змінює лише заряди чи витрату, склад рис і предметів той самий";
const DEAD_WIZARD = "старий майстер рівнів, жоден екран його не відкриває";
const SILENT_ON_PURPOSE: Record<string, string> = {
  "src/server/db/character-creation.ts#createCharacter": NEW_PERS,
  "src/server/db/character-creation.ts#createCharacterFromBuild": NEW_PERS,
  "src/server/db/pers-actions.ts#duplicatePers": NEW_PERS,
  "src/server/db/pers-actions.ts#duplicatePersFolder": NEW_PERS,
  "src/server/db/share-actions.ts#copyFolderByShareToken": NEW_PERS,
  "src/server/db/share-actions.ts#copyPersByToken": NEW_PERS,
  "src/lib/actions/snapshot-actions.ts#createCharacterSnapshot": NEW_PERS,
  "src/lib/actions/magic-item-actions.ts#setMagicItemChargesMax": SPENDS_ONLY,
  "src/lib/actions/magic-item-actions.ts#stepMagicItemCharges": SPENDS_ONLY,
  "src/server/db/feature-uses.ts#restoreFeatureUse": SPENDS_ONLY,
  "src/server/db/feature-uses.ts#setFeatureActive": SPENDS_ONLY,
  "src/server/db/feature-uses.ts#spendFeatureUse": SPENDS_ONLY,
  "src/server/db/legacy-levelup-actions.ts#commitLevelUp": DEAD_WIZARD,
  "src/server/db/legacy-levelup-actions.ts#saveLevelUpChoices": DEAD_WIZARD,
  "src/lib/actions/magic-item-actions.ts#addMagicItemToPers": "предмет додається невдягненим",
  "src/server/db/equipment-actions.ts#deleteWeapon": "прибирає лише звичайну зброю",
  "src/server/db/metamagic-choice.ts#saveMetamagicChoice": "метамагія темного зору не дає",
  "src/app/api/game-sessions/[id]/scenes/[sceneId]/world/route.ts#POST": "світ сам повідомляє кімнаті про кожну команду",
};

type Unit = { file: string; name: string; isExported: boolean; mentions: Set<string>; loads: Set<string>; writes: boolean };
type SourceModule = { units: Map<string, Unit>; imports: Map<string, { file: string; name: string }>; reexports: Array<{ file: string; from?: string; as?: string }>; isServerEntry: boolean };

const FILES = globSync("src/{server,lib,app}/**/*.{ts,tsx}").filter((file) => !/generated|\.test\./.test(file));

function resolveFile(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/") ? `src/${specifier.slice(2)}` : specifier.startsWith(".") ? normalize(join(dirname(from), specifier)) : null;
  return base && ([`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((file) => existsSync(file)) ?? null);
}

function readModule(file: string): SourceModule {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: SourceModule = { units: new Map(), imports: new Map(), reexports: [], isServerEntry: /^\s*["']use server["']/.test(text) || /^src\/app\/.*route\.ts$/.test(file) };

  const addUnit = (name: string, node: ts.Node, isExported: boolean) => {
    const unit: Unit = { file, name, isExported, mentions: new Set(), loads: new Set(), writes: false };
    const visit = (child: ts.Node) => {
      if (ts.isIdentifier(child)) unit.mentions.add(child.text);
      if (ts.isCallExpression(child)) {
        const callee = child.expression.getText();
        if (DARKVISION_WRITE.test(callee) || (PERS_WRITE.test(callee) && PERS_DARKVISION_FIELD.test(readPersData(child)))) unit.writes = true;
        const [first] = child.arguments;
        if (child.expression.kind === ts.SyntaxKind.ImportKeyword && first && ts.isStringLiteral(first)) unit.loads.add(resolveFile(file, first.text) ?? "");
      }
      ts.forEachChild(child, visit);
    };
    visit(node);
    found.units.set(name, unit);
  };

  for (const statement of source.statements) {
    const isExported = ts.canHaveModifiers(statement) && !!ts.getModifiers(statement)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isFunctionDeclaration(statement) && statement.name) addUnit(statement.name.text, statement, isExported);
    if (ts.isVariableStatement(statement)) for (const { name, initializer } of statement.declarationList.declarations) if (ts.isIdentifier(name) && initializer) addUnit(name.text, initializer, isExported);
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const target = resolveFile(file, statement.moduleSpecifier.text);
      const names = statement.importClause?.namedBindings;
      if (target && names && ts.isNamedImports(names)) for (const { name, propertyName } of names.elements) found.imports.set(name.text, { file: target, name: (propertyName ?? name).text });
    }
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      const target = resolveFile(file, statement.moduleSpecifier.text);
      if (!target) continue;
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) for (const { name, propertyName } of statement.exportClause.elements) found.reexports.push({ file: target, from: (propertyName ?? name).text, as: name.text });
      else found.reexports.push({ file: target });
    }
  }
  return found;
}

function readPersData(call: ts.CallExpression): string {
  const [options] = call.arguments;
  if (!options || !ts.isObjectLiteralExpression(options)) return call.getText();
  const written = options.properties.filter(({ name }) => !["where", "select", "include"].includes(name?.getText() ?? ""));
  return `${written.map((property) => property.getText()).join(",")},`;
}

const modules = new Map(FILES.map((file) => [file, readModule(file)]));

function findUnit(file: string, name: string): Unit | null {
  const at = modules.get(file);
  if (!at) return null;
  if (at.units.has(name)) return at.units.get(name)!;
  for (const reexport of at.reexports) {
    if (reexport.as && reexport.as !== name) continue;
    const unit = findUnit(reexport.file, reexport.from ?? name);
    if (unit) return unit;
  }
  return null;
}

function collectReachable(start: Unit): Unit[] {
  const reached = new Set([start]);
  for (const unit of reached) {
    const at = modules.get(unit.file)!;
    for (const name of unit.mentions) {
      const imported = at.imports.get(name);
      const next = [imported ? findUnit(imported.file, imported.name) : (at.units.get(name) ?? null), ...[...unit.loads].map((file) => findUnit(file, name))];
      for (const target of next) if (target) reached.add(target);
    }
  }
  return [...reached];
}

function listDarkvisionActions() {
  return [...modules].flatMap(([file, { units, isServerEntry }]) => {
    if (!isServerEntry) return [];
    return [...units.values()].filter(({ isExported }) => isExported).flatMap((unit) => {
      const reached = collectReachable(unit);
      return reached.some(({ writes }) => writes) ? [{ action: `${file}#${unit.name}`, signals: reached.some(({ name }) => name === "signalPersRooms") }] : [];
    });
  });
}

it("кожна дія, що пише темний зір героя, будить його кімнати або має причину мовчати", () => {
  const actions = listDarkvisionActions();
  expect(actions.length).toBeGreaterThan(15);
  expect(actions.filter(({ signals }) => !signals).map(({ action }) => action).sort()).toEqual(Object.keys(SILENT_ON_PURPOSE).sort());
});

it("невдалий сигнал кімнаті не ламає вже збережену зміну листа", () => {
  const unsafe = FILES.flatMap((file) => [...readFileSync(file, "utf8").matchAll(/^.*(?<!function )signalPersRooms\(.*$/gm)].filter(([line]) => !line.includes(".catch(")).map(([line]) => `${file}: ${line.trim()}`));
  expect(unsafe).toEqual([]);
});
