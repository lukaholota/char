/**
 * O56 — 15 підкласів Драккенгайму (SCGtD) для класів PHB 2014 і 11 заклинань DoDk. Без `--apply` лише показує план.
 * На прод — лише після DDL `db/changes/2026-12-05-o56-drakkenheim-subclasses-enums.sql`.
 */

import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { BloodHunterSeedReport } from "../prisma/seed/bloodHunter";
import { seedDrakkenheimSubclasses } from "../prisma/seed/drakkenheimSubclasses";
import { readDatabaseName, readSeedTargetName, resolveSeedConnectionString } from "./lib/seed-target";

function printReport(report: BloodHunterSeedReport): void {
  console.log(`  ${report.ruleset}: створити ${report.created.length}, оновити ${report.updated.length}`);
  for (const line of report.created) console.log(`      + ${line}`);
}

const target = readSeedTargetName(process.argv, "bun run seed:drakkenheim-subclasses");
const apply = process.argv.includes("--apply");
const connectionString = resolveSeedConnectionString(target);
const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  console.log(`🏚️ O56 — підкласи Драккенгайму для бази "${readDatabaseName(connectionString)}" (--target ${target}${apply ? ", --apply" : ", лише показ"})…\n`);
  const reports = await seedDrakkenheimSubclasses(prisma, apply);
  reports.forEach(printReport);
  if (!apply) console.log("\nЦе лише показ. Щоб записати, додайте --apply.");
}

main()
  .catch((error) => {
    console.error("FATAL Seeding Error:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
