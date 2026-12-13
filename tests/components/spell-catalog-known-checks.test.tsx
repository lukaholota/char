// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const server = vi.hoisted(() => ({ getPersSpellKeys: vi.fn(), setSpellPresenceForPersByLink: vi.fn() }));

vi.mock("react-virtuoso", () => ({
  Virtuoso: ({ data, itemContent }: { data: unknown[]; itemContent: (index: number, row: unknown) => React.ReactNode }) => <div>{data.map((row, index) => <div key={index}>{itemContent(index, row)}</div>)}</div>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/spells", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/components/spells/SpellDiscussion", () => ({ SpellDiscussion: () => null }));
vi.mock("@/hooks/useModalBackButton", () => ({ useModalBackButton: () => {} }));
vi.mock("@/hooks/useCommunityHomebrew", () => ({ useCatalogHomebrew: () => [] }));
vi.mock("@/lib/actions/pers", () => ({ getPersSpellKeys: server.getPersSpellKeys, getUserPersesSpellIndex: vi.fn(async () => []) }));
vi.mock("@/lib/actions/spell-actions", () => ({ setSpellPresenceForPersByLink: server.setSpellPresenceForPersByLink }));
vi.mock("@/lib/actions/pers-homebrew-spells", () => ({ setHomebrewSpellPresence: vi.fn() }));

import { SpellsClient, type SpellListItem } from "@/app/spells/spells-client";

afterEach(cleanup);

const buildSpell = (spellId: number, name: string, engName: string): SpellListItem => ({
  spellId, name, engName, level: 1, school: "Втілення", castingTime: "1 дія", duration: "миттєво", range: "18 м", components: "В, С",
  description: "Опис", source: "PHB", hasRitual: null, hasConcentration: null, spellClasses: [], spellRaces: [],
});

it.each([
  { ruleset: "RULES_2014", knownKey: "11" },
  { ruleset: "RULES_2024", knownKey: "magic-missile" },
])("$ruleset: заклинання, яке персонаж уже має, одразу з галочкою, і тап його прибирає", async ({ ruleset, knownKey }) => {
  server.getPersSpellKeys.mockResolvedValue([knownKey]);
  server.setSpellPresenceForPersByLink.mockResolvedValue({ success: true, present: false, spellId: 11 });
  const spells = [buildSpell(11, "Магічна стріла", "Magic Missile"), buildSpell(12, "Щит", "Shield")];
  render(<SpellsClient spells={spells} ruleset={ruleset} initialSearchParams={{ origin: "character", persId: "7" }} />);

  const known = await screen.findByRole("button", { name: "Прибрати з персонажа: Магічна стріла" });
  expect(known.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Додати персонажу: Щит" })).toBeTruthy();

  fireEvent.click(known);
  await waitFor(() => expect(server.setSpellPresenceForPersByLink).toHaveBeenLastCalledWith(expect.objectContaining({ persId: 7, present: false })));
  await screen.findByRole("button", { name: "Додати персонажу: Магічна стріла" });
});
