import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
}

// Дефолт pg закриває зʼєднання після 10 с простою, і на нашому трафіку 3 з 4 запитів
// відкривали нове: окремий процес Postgres плюс SCRAM, ~20–50 мс, майже половина часу
// в базі за тиждень (Sentry, 2026-09-25, JAVASCRIPT-NEXTJS-18/-19). `allowExitOnIdle` —
// щоб скрипти й тести без `$disconnect` не висіли ці пʼять хвилин перед виходом.
// `max` 30 замість дефолтних 10: include-и Prisma йдуть паралельно й чекали вільного
// зʼєднання до 600 мс (Sentry, 2026-11-01); на проді max_connections 100, зайнято ~13.
// Локальний dev ходить у ту саму продову базу через тунель: його 30 разом з продовими
// вибили ліміт 100 (2026-11-27, 78 помилок P2037 у гравців) — тож поза продом дефолтні 10.
const createPool = () => new Pool({
  connectionString: process.env.DATABASE_URL,
  max: process.env.NODE_ENV === "production" ? 30 : 10,
  idleTimeoutMillis: 5 * 60_000,
  allowExitOnIdle: true,
});

// Продакшн тримає дефолтні 5 с. Тести ходять у базу через SSH-тунель і на кількох воркерах,
// де левелап зі снапшотом у 5 с не влазить (P2028) — tests/setup.ts піднімає планку.
const transactionTimeoutMs = Number(process.env.PRISMA_TRANSACTION_TIMEOUT_MS) || undefined;

/// Збірка має дві копії цього модуля (сторінки й API): без globalThis кожна тримала свій пул на 30 зʼєднань.
export const prisma = globalForPrisma.prisma ??= new PrismaClient({
  adapter: new PrismaPg(createPool()),
  log: ['error', 'warn'],
  transactionOptions: transactionTimeoutMs ? { timeout: transactionTimeoutMs } : undefined,
});
