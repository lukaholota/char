import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BackgroundCategory, Classes, Races } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createCharacter } from "@/lib/actions/character";
import { savePersFeatureOrder } from "@/lib/actions/pers-feature-order";
import { minimalForm } from "../helpers/build-form";
import { backgroundByName, classByName, raceByName } from "../helpers/seed-lookup";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { auth } from "@/lib/auth";

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const signInAs = (user: { id: number; email: string }) => vi.mocked(auth).mockResolvedValue({ user: { id: String(user.id), email: user.email } } as never);

async function createOwnedPers() {
  const [owner, stranger] = await Promise.all([prisma.user.create({ data: { email: "order-owner@golden.test" } }), prisma.user.create({ data: { email: "order-stranger@golden.test" } })]);
  signInAs(owner);
  const [race, characterClass, background] = await Promise.all([raceByName(Races.HUMAN_2014), classByName(Classes.SORCERER_2014), backgroundByName(BackgroundCategory.SAGE)]);
  const created = await createCharacter(minimalForm({ name: "Порядок", raceId: race.raceId, classId: characterClass.classId, backgroundId: background.backgroundId }));
  if ("error" in created) throw new Error(created.error);
  return { owner, stranger, persId: created.persId };
}

const readOrder = (persId: number) => prisma.pers.findUniqueOrThrow({ where: { persId }, select: { featureOrder: true } }).then((pers) => pers.featureOrder);

describe("порядок здібностей на листі", () => {
  it("власник зберігає порядок у персонажа; чужий і сміття не проходять", async () => {
    const { stranger, persId } = await createOwnedPers();

    expect(await savePersFeatureOrder({ persId, order: ["FEAT:3", "CHOICE:Метамагія:option:4:feature:9"] })).toEqual({ success: true });
    expect(await readOrder(persId)).toEqual(["FEAT:3", "CHOICE:Метамагія:option:4:feature:9"]);

    expect(await savePersFeatureOrder({ persId, order: [1, 2] })).toMatchObject({ success: false });
    expect(await savePersFeatureOrder({ persId, order: "FEAT:3" })).toMatchObject({ success: false });

    signInAs(stranger);
    expect(await savePersFeatureOrder({ persId, order: ["FEAT:9"] })).toMatchObject({ success: false });
    expect(await readOrder(persId)).toEqual(["FEAT:3", "CHOICE:Метамагія:option:4:feature:9"]);
  });
});
