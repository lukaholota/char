import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { WorldNode } from "@/rules/world3d/nodes";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import { disconnectDatabase } from "../user-data";
import { look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable, putNodes, type Hero } from "./game-world-table";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.setConfig({ testTimeout: 90_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

/// Пройма зсунута від середини стіни: інакше поворот не в той бік лишився б непоміченим.
const ALONG = 700;
const OCCUPIED = { ok: false, reason: "occupied" };
const buildGate = (id: string, at: Vec3Mm, yaw: number): WorldNode => ({ id, kind: "wall", at, yaw, size: [6000, 3000, 300], material: "brick", openings: [{ id: "leaf", kind: "door", at: ALONG, width: 2900, height: 2400, sill: 0 }] });
const buildHatch = (id: string, at: Vec3Mm, yaw: number): WorldNode => ({ id, kind: "hatch", at, yaw, size: [1200, 100, 2400], material: "planks" });

async function stand({ memberId }: Hero, at: Vec3Mm) {
  const [xMm, yMm, zMm] = at.map(Math.round);
  await prisma.gameWorldActor.updateMany({ where: { memberId }, data: { xMm, yMm, zMm } });
}
const turn = (mill: Mill, userId: number, key: string, state: "open" | "closed" = "open") => send(mill, userId, { kind: "opening", key, state });

it("гравець відчиняє широку браму, стоячи просто перед нею", async () => {
  const { mill, arwen } = await createTable();
  await putNodes(mill, [buildGate("gate", [-17_000, 0, 15_000], 0)]);
  await stand(arwen, [-17_000 + ALONG, 0, 13_700]);
  expect(await turn(mill, arwen.userId, "gate:leaf")).toMatchObject({ ok: true });
  expect((await look(mill, mill.gm.id)).runtime.openings["gate:leaf"]).toBe("open");
  await stand(arwen, [-17_000 + ALONG, 0, 15_000]);
  expect(await turn(mill, arwen.userId, "gate:leaf", "closed")).toMatchObject(OCCUPIED);
});

it.each([0, 90, 37, -37])("брама під кутом %d° зайнята лише тим, хто в самій проймі", async (yaw) => {
  const { mill, arwen } = await createTable();
  const at: Vec3Mm = [-17_000, 0, 15_000];
  await putNodes(mill, [buildGate("gate", at, yaw)]);
  const tryAt = async (local: Vec3Mm) => {
    await stand(arwen, placeLocal(at, yaw, [ALONG + local[0], local[1], local[2]]));
    return turn(mill, mill.gm.id, "gate:leaf");
  };
  for (const inside of [[0, 0, 0], [1500, 0, 0], [-1500, 0, 0], [0, 0, 300]] as Vec3Mm[]) expect(await tryAt(inside)).toMatchObject(OCCUPIED);
  for (const outside of [[0, 0, 1300], [0, 0, -1300], [0, 0, 400], [1750, 0, 0], [0, 3000, 0], [0, -3000, 0]] as Vec3Mm[]) expect(await tryAt(outside)).toMatchObject({ ok: true });
});

it("ляду займає той, хто на ній стоїть, а не поруч і не поверхом нижче", async () => {
  const { mill, arwen } = await createTable();
  const at: Vec3Mm = [-17_000, 3000, 15_000];
  await putNodes(mill, [buildHatch("trap", at, 37)]);
  const tryAt = async (local: Vec3Mm) => {
    await stand(arwen, placeLocal(at, 37, local));
    return turn(mill, mill.gm.id, "trap");
  };
  for (const onIt of [[0, 0, 0], [0, 0, 1300], [700, 0, 0]] as Vec3Mm[]) expect(await tryAt(onIt)).toMatchObject(OCCUPIED);
  for (const off of [[900, 0, 0], [0, 0, 1500], [0, -3000, 0]] as Vec3Mm[]) expect(await tryAt(off)).toMatchObject({ ok: true });
});

it("важіль піднімає браму, коли герой перед нею, і не піддається, коли він у проймі", async () => {
  const { mill, arwen } = await createTable();
  const lever: WorldNode = { id: "lever", kind: "prop", at: [-14_000, 0, 12_000], yaw: 0, model: "barrel", scale: 1, pulls: ["gate:leaf"] };
  await putNodes(mill, [buildGate("gate", [-17_000, 0, 15_000], 0), lever]);
  const pull = () => send(mill, mill.gm.id, { kind: "pull", nodeId: "lever" });
  await stand(arwen, [-17_000 + ALONG, 0, 15_000]);
  expect(await pull()).toMatchObject({ ok: false, reason: "blocked", message: "Важіль не піддається" });
  await stand(arwen, [-17_000 + ALONG, 0, 13_700]);
  expect(await pull()).toMatchObject({ ok: true });
});
