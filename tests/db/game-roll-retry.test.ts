import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { GameRoll } from "@/rules/game-roll";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { setMapCreatureController } from "@/server/db/game-map-creatures";
import { insertGameRollEvent, type GameRollDraft } from "@/server/db/game-roll-events";
import { setGameSessionArchived } from "@/server/db/game-sessions";
import { addGoblin, createMill, GALLERY, resetWorlds } from "./game-world-setup";
import { buildRoll, postRoll, type HttpReply } from "./world-http-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const roll: GameRoll = { d20Mode: null, modeSources: [], groups: [{ sides: 6, values: [3] }], extra: [], bonus: 0, total: 3, check: null };

/// Усю роботу зроблено, але до COMMIT минув ліміт — саме так падає перевантажена машина.
async function failByTimeout(run: () => Promise<unknown>) {
  const real = prisma.$transaction.bind(prisma) as (work: unknown, options: object) => Promise<unknown>;
  let didWork = false;
  const spy = vi.spyOn(prisma, "$transaction").mockImplementation(((work: (tx: unknown) => Promise<unknown>) => real(async (tx: unknown) => {
    await work(tx);
    didWork = true;
    await new Promise((resolve) => setTimeout(resolve, 8500));
  }, { timeout: 8000 })) as never);
  await expect(run()).rejects.toMatchObject({ code: "P2028" });
  spy.mockRestore();
  expect(didWork).toBe(true);
}

it("кидок, чия транзакція не вклалась у час, шкоди не лишає, а повтор із тим самим ключем наносить її рівно раз", async () => {
  const mill = await createMill();
  const { creatureId } = await addGoblin(mill, GALLERY);
  const { persId } = await prisma.pers.findFirstOrThrow({ where: { userId: mill.player.id }, select: { persId: true } });
  const readHp = async () => [(await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: creatureId } })).hpCurrent, (await prisma.pers.findUniqueOrThrow({ where: { persId } })).currentHp];
  const [goblinHp, heroHp] = await readHp();
  const base = { visibility: "PUBLIC", source: "FREE", persId: null, label: "Шкода", roll, rolledAt: new Date() } as const;
  const drafts: GameRollDraft[] = [
    { ...base, idempotencyKey: randomUUID(), target: { creatureId, kind: "damage" } },
    { ...base, idempotencyKey: randomUUID(), target: null, heroTarget: { persId, kind: "damage" } },
  ];
  const publish = (draft: GameRollDraft) => insertGameRollEvent(mill.sessionId, mill.gm.id, draft);
  for (const draft of drafts) await failByTimeout(() => publish(draft));
  expect(await readHp()).toEqual([goblinHp, heroHp]);
  expect(await prisma.gameRollEvent.count({ where: { gameSessionId: mill.sessionId } })).toBe(0);

  for (const draft of drafts) {
    const first = await publish(draft);
    expect(first).toMatchObject({ ok: true });
    expect(await publish(draft)).toMatchObject({ ok: true, value: { seq: first.ok && first.value.seq } });
  }
  expect(await readHp()).toEqual([Math.max(0, goblinHp! - 3), heroHp - 3]);
  expect(await prisma.gameRollEvent.count({ where: { gameSessionId: mill.sessionId } })).toBe(2);
});

type Strike = { mill: Awaited<ReturnType<typeof createMill>>; owlId: number };
const CHANGES: [string, (strike: Strike) => Promise<unknown>][] = [
  ["майстер забрав істоту", ({ mill, owlId }) => setMapCreatureController(mill.sessionId, mill.gm.id, owlId, null)],
  ["істоту видалено", ({ owlId }) => prisma.gameMapCreature.delete({ where: { id: owlId } })],
  ["кімнату закрито", ({ mill }) => setGameSessionArchived(mill.sessionId, mill.gm.id, true)],
];

/// Гравець бʼє істотою, яку йому дали; усе йде тим самим маршрутом, що й із браузера.
async function strikeWithOwl() {
  const mill = await createMill();
  const [{ creatureId: owlId }, { creatureId: foeId }] = [await addGoblin(mill, GALLERY), await addGoblin(mill, [-7600, 0, 5000])];
  await prisma.gameMapCreature.update({ where: { id: foeId }, data: { hpMax: 30, hpCurrent: 30 } });
  const { id: memberId } = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, userId: mill.player.id } });
  await setMapCreatureController(mill.sessionId, mill.gm.id, owlId, memberId);
  const roll = { ...buildRoll("Сова · Кігті", "PUBLIC"), fromCreatureId: owlId, target: { creatureId: foeId, kind: "damage" } };
  const readFoeHp = async () => (await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: foeId } })).hpCurrent;
  const readEvent = ({ status, text }: HttpReply) => ({ status, ...(JSON.parse(text) as { event?: { seq: number; target: unknown }; error?: string }) });
  const publish = async (userId = mill.player.id, sent = roll) => readEvent(await postRoll(mill, userId, sent));
  return { mill, owlId, roll, readFoeHp, publish };
}

it.each(CHANGES)("записаний удар повтор повертає тим самим, хоча %s", async (_, change) => {
  const { mill, owlId, roll, readFoeHp, publish } = await strikeWithOwl();
  const first = await publish();
  expect(first).toMatchObject({ status: 200, event: { seq: 1 } });
  expect(await readFoeHp()).toBe(23);
  await change({ mill, owlId });

  expect(await publish()).toEqual(first);
  expect(await readFoeHp()).toBe(23);
  expect(await prisma.gameRollEvent.count({ where: { gameSessionId: mill.sessionId } })).toBe(1);

  const { status } = await publish(undefined, { ...roll, idempotencyKey: randomUUID() });
  expect(status).toBeGreaterThanOrEqual(400);
  expect(await readFoeHp()).toBe(23);
});

it("ключ відкриває подію лише своєму авторові й лише в тій кімнаті, доки він у ній", async () => {
  const { mill, roll, publish } = await strikeWithOwl();
  const stranger = await createMill();
  const first = await publish();
  const foreign = [
    await publish(mill.gm.id, { ...buildRoll("Мій кидок", "PUBLIC", roll.idempotencyKey) } as typeof roll),
    await postRoll(stranger, stranger.player.id, buildRoll("Мій кидок", "PUBLIC", roll.idempotencyKey)).then(({ text }) => JSON.parse(text)),
  ];
  expect(foreign.map(({ event }) => event)).toEqual([expect.objectContaining({ label: "Мій кидок", target: null }), expect.objectContaining({ label: "Мій кидок", target: null })]);
  expect(first.event).toMatchObject({ seq: 1 });
  await prisma.gameSessionMember.deleteMany({ where: { gameSessionId: mill.sessionId, userId: mill.player.id } });
  expect((await publish()).event).toBeUndefined();
});
