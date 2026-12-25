import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
/// Без обмеження частоти: 429 сховав би справжню відповідь.
vi.mock("@/server/game-sessions/game-session-limits", async (load) => Object.fromEntries(Object.entries(await load<Record<string, unknown>>()).map(([name, value]) => [name, name.startsWith("tryTake") ? () => true : value])));

import * as lookRoute from "@/app/api/characters/[characterId]/world-look/route";
import * as roomGrantRoute from "@/app/api/game-sessions/[id]/world-assets/[assetId]/route";
import * as roomLibraryRoute from "@/app/api/game-sessions/[id]/world-assets/route";
import * as roomFileRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/assets/[assetId]/[version]/[file]/route";
import * as creatureLookRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/creatures/[creatureId]/look/route";
import * as creatureModelRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/creatures/[creatureId]/model/route";
import * as draftRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/draft/route";
import * as explorationRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/exploration/route";
import * as publishRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/publish/route";
import * as worldRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/route";
import * as ownFileRoute from "@/app/api/world-assets/[assetId]/[version]/[file]/route";
import * as actsRoute from "@/app/api/world-assets/[assetId]/acts/route";
import * as assetRoute from "@/app/api/world-assets/[assetId]/route";
import * as prefabRoute from "@/app/api/world-prefabs/[prefabId]/route";
import * as prefabsRoute from "@/app/api/world-prefabs/route";
import { addGoblin, createMill, edit, resetWorlds, type Mill } from "./game-world-setup";
import { signedIn } from "./signed-in";
import { placed } from "./world-asset-setup";

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

/// Кожне поза межами integer: Postgres відповів би на нього помилкою, а сервер — 500.
const ODD = ["5000000000", "2147483648", "9007199254740993", "1e12", "1.5", "0", "-1", "abc"];
const ODD_VALUES = [5e9, 2 ** 31, 1e12, 1.5, 0, -1, "7"];

type Method = "GET" | "POST" | "PUT" | "DELETE";
type Handler = (request: NextRequest, context: { params: Promise<never> }) => Promise<Response>;
async function ask(route: object, method: Method, params: Record<string, string>, body?: unknown, query = ""): Promise<number> {
  const request = new NextRequest(`http://localhost/x${query}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const response = await (route as Record<Method, Handler>)[method](request, { params: Promise.resolve(params as never) });
  await response.body?.cancel();
  return response.status;
}

type Address = { route: object; method: Method; params: Record<string, string>; body?: unknown };
/// Кожну адресу світу питаємо з одним хибним числом на місці кожного id.
function listAddresses({ sessionId, sceneId }: Mill, creatureId: number): Address[] {
  const room = { id: String(sessionId) };
  const scene = { ...room, sceneId: String(sceneId) };
  const creature = { ...scene, creatureId: String(creatureId) };
  return [
    { route: worldRoute, method: "GET", params: scene },
    { route: worldRoute, method: "POST", params: scene, body: {} },
    { route: draftRoute, method: "GET", params: scene },
    { route: draftRoute, method: "POST", params: scene, body: {} },
    { route: publishRoute, method: "POST", params: scene, body: {} },
    { route: explorationRoute, method: "GET", params: scene },
    { route: explorationRoute, method: "POST", params: scene, body: {} },
    { route: creatureModelRoute, method: "PUT", params: creature, body: { assetId: null } },
    { route: creatureLookRoute, method: "PUT", params: creature, body: { recipe: null } },
    { route: roomLibraryRoute, method: "GET", params: room },
    { route: roomGrantRoute, method: "PUT", params: { ...room, assetId: "1" } },
    { route: roomGrantRoute, method: "DELETE", params: { ...room, assetId: "1" } },
    { route: roomFileRoute, method: "GET", params: { ...scene, assetId: "1", version: "1", file: "0.glb" } },
    { route: ownFileRoute, method: "GET", params: { assetId: "1", version: "1", file: "0.glb" } },
    { route: assetRoute, method: "POST", params: { assetId: "1" }, body: {} },
    { route: assetRoute, method: "DELETE", params: { assetId: "1" } },
    { route: actsRoute, method: "PUT", params: { assetId: "1" }, body: {} },
    { route: prefabRoute, method: "GET", params: { prefabId: "1" } },
    { route: prefabRoute, method: "PUT", params: { prefabId: "1" }, body: { name: "Кут", revision: 1 } },
    { route: prefabRoute, method: "DELETE", params: { prefabId: "1" } },
    { route: lookRoute, method: "GET", params: { characterId: "1" } },
    { route: lookRoute, method: "PUT", params: { characterId: "1" }, body: {} },
  ];
}

const isRefused = (status: number) => status >= 400 && status < 500;

describe("неможливі числа", () => {
  it("в адресі: кожен маршрут світу відмовляє сам, без помилки бази", async () => {
    const mill = await createMill();
    const { creatureId } = await addGoblin(mill, [-17_000, 0, 5400]);
    signedIn.userId = mill.gm.id;
    const wrong: string[] = [];
    for (const { route, method, params, body } of listAddresses(mill, creatureId)) {
      for (const name of Object.keys(params).filter((key) => key !== "file")) {
        for (const odd of ODD) {
          const status = await ask(route, method, { ...params, [name]: odd }, body).catch((error: unknown) => String(error).slice(0, 80));
          if (typeof status !== "number" || !isRefused(status)) wrong.push(`${method} ${JSON.stringify({ ...params, [name]: odd })} → ${status}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("у тілі й запиті: 400 до звернення до бази", async () => {
    const mill = await createMill();
    const { creatureId } = await addGoblin(mill, [-17_000, 0, 5400]);
    signedIn.userId = mill.gm.id;
    const scene = { id: String(mill.sessionId), sceneId: String(mill.sceneId) };
    const statue = (asset: { assetId: number; version: number }) => ({ edits: [edit("statue", null, placed(asset))], settings: null });
    const cube = placed({ assetId: 1, version: 1 });
    for (const odd of ODD_VALUES as number[]) {
      const replies = {
        nodeAsset: await ask(draftRoute, "POST", scene, statue({ assetId: odd, version: 1 })),
        nodeVersion: await ask(draftRoute, "POST", scene, statue({ assetId: 1, version: odd })),
        editRevision: await ask(draftRoute, "POST", scene, { edits: [edit("statue", odd, null)], settings: null }),
        publish: await ask(publishRoute, "POST", scene, { draftRevision: odd }),
        restore: await ask(publishRoute, "POST", scene, { draftRevision: 1, restore: odd }),
        creatureModel: await ask(creatureModelRoute, "PUT", { ...scene, creatureId: String(creatureId) }, { assetId: odd }),
        prefabRevision: await ask(prefabRoute, "PUT", { prefabId: "1" }, { name: "Кут", revision: odd }),
        prefabNode: await ask(prefabsRoute, "POST", {}, { name: "Кут", nodes: [{ ...cube, assetId: odd }] }),
        hero: await ask(explorationRoute, "GET", scene, undefined, `?hero=${odd === ("7" as never) ? "x" : odd}`),
        place: await ask(worldRoute, "POST", scene, { v: 1, commandId: crypto.randomUUID(), kind: "place", actor: { kind: "hero", memberId: odd }, goal: [0, 0, 0] }),
      };
      expect({ odd, ...replies }).toEqual({ odd, ...Object.fromEntries(Object.keys(replies).map((key) => [key, 400])) });
    }
  });
});
