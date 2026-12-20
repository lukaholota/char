// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PersWithRelations } from "@/lib/actions/pers";
import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import WeaponsCard from "@/lib/components/characterSheet/WeaponsCard";

const { openedRolls, changeAmmoCount, savePersHouseRulesAction, toast, updateWeapon } = vi.hoisted(() => ({
  updateWeapon: vi.fn(async () => ({ success: true })),
  openedRolls: [] as DiceRollContext[],
  changeAmmoCount: vi.fn(async () => ({ success: true })),
  savePersHouseRulesAction: vi.fn(async () => ({ success: true })),
  toast: Object.assign(vi.fn(), { warning: vi.fn(), error: vi.fn() }),
}));

vi.mock("@/lib/components/characterSheet/AddWeaponDialog", () => ({ default: () => null }));
vi.mock("@/lib/components/characterSheet/CrimsonRiteDialog", () => ({ CrimsonRiteDialog: () => null }));
vi.mock("@/lib/components/game/open-room-roll", () => ({ openRoomRoll: (context: DiceRollContext) => openedRolls.push(context) }));
vi.mock("@/lib/actions/ammo-actions", () => ({ changeAmmoCount }));
vi.mock("@/lib/actions/equipment-actions", () => ({ updateWeapon }));
vi.mock("@/lib/actions/pers-house-rules-actions", () => ({ savePersHouseRulesAction }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/hooks/useOfflineQueue", () => ({
  useOfflineQueue: () => ({ isOnline: true, commitOperation: async (_operation: unknown, send: (operationId: string) => Promise<unknown>) => ({ queued: false, result: await send("op") }) }),
}));

beforeEach(() => {
  openedRolls.length = 0;
  vi.clearAllMocks();
});
afterEach(cleanup);

function buildArcher(customEquipment: string, houseRules: object | null = null): PersWithRelations {
  return {
    persId: 5,
    level: 1,
    ruleset: "RULES_2014",
    str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10,
    skills: [], feats: [], features: [], multiclasses: [], armors: [], magicItems: [], resourcePools: [],
    customEquipment,
    houseRules,
    weapons: [{
      persWeaponId: 1,
      weaponId: 3,
      isProficient: true,
      weapon: { weaponId: 3, name: "LONGBOW", damage: "1d8", damageType: "PIERCING", properties: ["AMMUNITION", "HEAVY", "TWO_HANDED"], weaponType: "MARTIAL_RANGED", isRanged: true },
    }],
  } as unknown as PersWithRelations;
}

async function attackWithLongbow() {
  fireEvent.click(screen.getByRole("button", { name: /Кинути атаку/ }));
  await act(async () => openedRolls.at(-1)?.onAttackRolled?.());
}

describe("боєприпаси біля зброї", () => {
  it("лук бере стріли з інвентаря, а кидок атаки знімає одну", async () => {
    render(<WeaponsCard pers={buildArcher("Довгий лук\nСтріли x20")} onCustomize={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Стріли: 20, змінити кількість" })).toBeTruthy();

    await attackWithLongbow();

    expect(screen.getByRole("button", { name: "Стріли: 19, змінити кількість" })).toBeTruthy();
    expect(changeAmmoCount).toHaveBeenCalledWith({ persId: 5, ammoKind: "ARROW", mode: "step", amount: -1 }, "op");
  });

  it("на нулі атака лишається, нічого не знімається, а гравець бачить попередження", async () => {
    render(<WeaponsCard pers={buildArcher("Стріли x0")} onCustomize={vi.fn()} />);
    expect(screen.getByText("Стріли скінчилися")).toBeTruthy();

    await attackWithLongbow();

    expect(openedRolls).toHaveLength(1);
    expect(changeAmmoCount).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith("Стріли скінчилися", expect.anything());
  });

  it("вимкнене автовіднімання не чіпає лічильник", async () => {
    render(<WeaponsCard pers={buildArcher("Стріли x20", { isAmmoAutoSpent: false })} onCustomize={vi.fn()} />);

    await attackWithLongbow();

    expect(changeAmmoCount).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Стріли: 20, змінити кількість" })).toBeTruthy();
  });

  it("гравець змінює кількість вручну", async () => {
    render(<WeaponsCard pers={buildArcher("")} onCustomize={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Стріли: вказати кількість" }));
    fireEvent.change(screen.getByLabelText("Кількість: Стріли"), { target: { value: "12" } });
    await act(async () => fireEvent.keyDown(screen.getByLabelText("Кількість: Стріли"), { key: "Enter" }));

    expect(changeAmmoCount).toHaveBeenCalledWith({ persId: 5, ammoKind: "ARROW", mode: "set", amount: 12 }, "op");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Плюс один: Стріли" })));
    expect(screen.getByRole("button", { name: "Стріли: 13, змінити кількість" })).toBeTruthy();
  });

  it("перемикач зберігає налаштування в правилах персонажа", async () => {
    render(<WeaponsCard pers={buildArcher("Стріли x20")} onCustomize={vi.fn()} />);
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    expect(savePersHouseRulesAction).toHaveBeenCalledWith(5, expect.objectContaining({ isAmmoAutoSpent: false }));
  });
});

describe("своя зброя й хват двома руками", () => {
  const withWeapon = (weapon: object) => ({ ...buildArcher("Болти x12"), weapons: [{ persWeaponId: 1, weaponId: 3, isProficient: true, isTwoHanded: false, twoHandedDamage: null, ammoKind: null, ...weapon }] }) as unknown as PersWithRelations;
  const club = { weaponId: 3, name: "CLUB", damage: "1d4", damageType: "BLUDGEONING", properties: [], weaponType: "SIMPLE_WEAPON", isRanged: false };

  it("своя зброя з болтами показує їхній лічильник; «без боєприпасів» прибирає лічильник лука", () => {
    render(<WeaponsCard pers={withWeapon({ weapon: club, ammoKind: "BOLT" })} onCustomize={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Болти: 12, змінити кількість" })).toBeTruthy();
    cleanup();
    render(<WeaponsCard pers={buildArcher("Стріли x20")} onCustomize={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Стріли: 20/ })).toBeTruthy();
    cleanup();
    const bow = buildArcher("Стріли x20");
    render(<WeaponsCard pers={{ ...bow, weapons: [{ ...bow.weapons[0], ammoKind: "NONE" }] } as PersWithRelations} onCustomize={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Стріли/ })).toBeNull();
  });

  it("перемикач хвату одразу міняє кубик шкоди й зберігає вибір", async () => {
    const longsword = { ...club, name: "LONGSWORD", damage: "1d8", versatileDamage: "1d10", properties: ["VERSATILE"], weaponType: "MARTIAL_WEAPON" };
    render(<WeaponsCard pers={withWeapon({ weapon: longsword })} onCustomize={vi.fn()} />);
    expect(screen.getByText(/1к8/)).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Бити двома руками/ })));

    expect(updateWeapon).toHaveBeenCalledWith(1, { isTwoHanded: true, isOffHand: false });
  });

  it("зброя без другого хвату перемикача не має", () => {
    render(<WeaponsCard pers={withWeapon({ weapon: club })} onCustomize={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Бити двома руками/ })).toBeNull();
  });
});
