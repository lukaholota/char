// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SourceFilterSection } from "@/components/catalogs/SourceFilterSection";
import { SpellChoiceGrid } from "@/components/spells/SpellChoiceGrid";
import { setSourceShown } from "@/hooks/useSourceSwitches";
import { useCatalogUrlSync } from "@/hooks/useCatalogUrlSync";
import BackgroundsForm from "@/lib/components/characterCreator/BackgroundsForm";
import ClassesForm from "@/lib/components/characterCreator/ClassesForm";
import SubclassForm from "@/lib/components/characterCreator/SubclassForm";
import { findCharacterCreationOptions } from "@/lib/content/creator-content";
import { clearSourceParams, collectCatalogSources, parseSourceSelection } from "@/lib/catalog-source-filter";
import { findSourceLabel, findSourceLabelWithAbbreviation } from "@/lib/refs/source-label";
import { translateSubclassName } from "@/lib/refs/subclass-name";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import type { BackgroundI, ClassI, FeatPrisma } from "@/lib/types/model-types";
import type { SpellChoiceOption } from "@/rules/spell-choice-filter";

const STORAGE_KEY = "catalog-settings";
const drakkenheim = () => screen.getByRole("switch", { name: "Драккенгайм" });

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  usePersFormStore.persist.setOptions({ storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  usePersFormStore.getState().resetForm();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setSourceShown("DRAKKENHEIM", false);
  window.history.replaceState(null, "", "/");
});

describe("сетинг запамʼятовується", () => {
  const parseSelection = (params: URLSearchParams) => ({ q: params.get("q") ?? "", source: parseSourceSelection(params) });

  function Catalog() {
    const { selection } = useCatalogUrlSync(parseSelection);
    return <p>{[...(selection.source.switches ?? [])].join(",") || "порожньо"}</p>;
  }

  it("лежить у сховищі пристрою, тож діє на всіх каталогах і переживає скидання фільтрів", () => {
    render(<Catalog />);
    act(() => setSourceShown("DRAKKENHEIM", true));
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("DRAKKENHEIM");

    const params = new URLSearchParams("src=PHB&hb=1");
    clearSourceParams(params);
    act(() => window.history.replaceState(null, "", `/?${params}`));
    cleanup();
    render(<Catalog />);

    expect(screen.getByText("DRAKKENHEIM")).toBeTruthy();
  });

  it("без доступу до сховища діє до закриття вкладки", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    render(<Catalog />);
    act(() => setSourceShown("DRAKKENHEIM", true));

    expect(screen.getByText("DRAKKENHEIM")).toBeTruthy();
  });
});

describe("фільтр за джерелом", () => {
  const books = ["PHB", "MM", "DMG", "TCOE", "XGTE", "SCAG", "SCGTD"];
  const settingLabel = "Драккенгайм (SCGtD, DoDk)";
  const settingToggle = () => screen.getByRole("switch", { name: settingLabel });
  const tashaLabel = findSourceLabelWithAbbreviation("TCOE");
  const bookSearch = () => screen.getByRole("searchbox", { name: "Пошук книжок на цьому пристрої" });
  const renderSection = (sources = new Set<string>(), onToggleSource = vi.fn()) => {
    render(
      <SourceFilterSection
        available={collectCatalogSources(books.map((source) => ({ source })))}
        selection={{ sources, homebrew: false }}
        onToggleSource={onToggleSource}
        onToggleHomebrew={() => {}}
      />,
    );
    return onToggleSource;
  };

  it("сетинг стоїть окремим перемикачем, а не чипом серед книжок", () => {
    renderSection();

    expect(screen.queryByRole("button", { name: findSourceLabel("SCGTD") })).toBeNull();
    expect(settingToggle().getAttribute("aria-checked")).toBe("false");
  });

  it("пошук джерел знаходить книгу за аліасом незалежно від перемикачів", () => {
    renderSection();
    fireEvent.change(screen.getByRole("searchbox", { name: "Пошук джерела" }), { target: { value: "таша" } });

    expect(screen.getAllByRole("button", { pressed: false }).map((button) => button.textContent)).toEqual([tashaLabel]);
    expect(screen.getAllByRole("switch")).toHaveLength(books.length);
    fireEvent.change(bookSearch(), { target: { value: "Xanathar's Guide to Everything" } });
    expect(screen.getAllByRole("switch")).toEqual([screen.getByRole("switch", { name: "Довідник Занатара про все (XGE)" })]);
    expect(screen.getAllByRole("button", { pressed: false }).map((button) => button.textContent)).toEqual([tashaLabel]);
  });

  it("пошук книжок знаходить вимкнену книгу за скороченням і зберігає загальний підсумок", () => {
    act(() => setSourceShown("TCOE", false));
    renderSection();
    fireEvent.change(screen.getByRole("searchbox", { name: "Пошук джерела" }), { target: { value: "nothing" } });
    fireEvent.change(bookSearch(), { target: { value: "TCE" } });

    const toggle = screen.getByRole("switch", { name: tashaLabel });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(`Вимкнено: ${settingLabel}, ${tashaLabel}`)).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    fireEvent.change(bookSearch(), { target: { value: "nothing" } });
    expect(screen.getByText("Такої книжки тут немає.")).toBeTruthy();
    fireEvent.change(bookSearch(), { target: { value: "" } });
    expect(screen.getAllByRole("switch")).toHaveLength(books.length);
  });

  it("книжку вимикають назавжди: вона зникає з чипів, а вибір лежить у сховищі пристрою", () => {
    renderSection();
    const tasha = () => screen.getByRole("switch", { name: tashaLabel });
    expect(tasha().getAttribute("aria-checked")).toBe("true");

    fireEvent.click(tasha());

    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("TCOE");
    expect(screen.queryByRole("button", { name: tashaLabel })).toBeNull();
    expect(screen.getByText(`Вимкнено: ${settingLabel}, ${tashaLabel}`)).toBeTruthy();

    fireEvent.click(tasha());
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("");
    expect(screen.getByRole("button", { name: tashaLabel })).toBeTruthy();
  });

  it("вимкнення книжки знімає її вибраний чип", () => {
    const onToggleSource = renderSection(new Set(["TCOE"]));
    fireEvent.click(screen.getByRole("switch", { name: tashaLabel }));

    expect(onToggleSource.mock.calls).toEqual([["TCOE"]]);
  });

  it("пошук за назвою сетингу лишає його перемикач", () => {
    renderSection();
    fireEvent.change(bookSearch(), { target: { value: "DoDk" } });

    expect(screen.getAllByRole("switch")).toEqual([settingToggle()]);
    expect(screen.queryByText("Такої книжки тут немає.")).toBeNull();
  });

  it("вимкнення сетингу знімає й вибрану книгу цього сетингу", () => {
    const onToggleSource = renderSection(new Set(["SCGTD", "PHB"]));
    fireEvent.click(settingToggle());
    fireEvent.click(settingToggle());

    expect(onToggleSource.mock.calls).toEqual([["SCGTD"]]);
  });

  it("одна кнопка вмикає всі вимкнені книжки й не чіпає сетинг", () => {
    act(() => {
      setSourceShown("DRAKKENHEIM", true);
      setSourceShown("TCOE", false);
      setSourceShown("XGTE", false);
    });
    renderSection();

    fireEvent.click(screen.getByRole("button", { name: "Увімкнути всі книжки" }));

    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("DRAKKENHEIM");
    expect(screen.getByText("Показуються всі")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Увімкнути всі книжки" })).toBeNull();
  });
});

describe("вибір заклинань", () => {
  const buildSpell = (spellId: number, name: string, source: string, spellLists: string[]): SpellChoiceOption => ({
    spellId, name, engName: name, level: 1, school: "EVOCATION", spellLists, source, ruleset: "RULES_2014",
  });
  const missile = buildSpell(1, "Чарівна стріла", "PHB", ["Чарівник"]);
  const barrage = buildSpell(2, "Бактеріальний шквал", "SCGTD", ["Чарівник", "Аптекар"]);
  const renderGrid = (spells: SpellChoiceOption[], selectedIds: number[] = []) =>
    render(<SpellChoiceGrid spells={spells} selectedIds={selectedIds} limit={2} onChange={() => {}} findGroupLabel={() => "1-й рівень"} />);

  it("заклинання сетингу приховане, а перемикач додає його до стандартних із підписом", () => {
    renderGrid([missile, barrage]);
    expect(screen.queryByRole("button", { name: barrage.name })).toBeNull();

    fireEvent.click(drakkenheim());

    expect(screen.getByRole("button", { name: missile.name })).toBeTruthy();
    expect(screen.getByRole("button", { name: barrage.name }).parentElement!.textContent).toContain("Драккенгайм");
  });

  it("заклинання вимкненої книжки зникає, а поруч стоїть її перемикач", () => {
    const shield = buildSpell(4, "Щит Ксанатара", "XGTE", ["Чарівник"]);
    act(() => setSourceShown("XGTE", false));
    renderGrid([missile, shield]);
    expect(screen.queryByRole("button", { name: shield.name })).toBeNull();

    fireEvent.click(screen.getByRole("switch", { name: findSourceLabel("XGTE") }));

    expect(screen.getByRole("button", { name: shield.name })).toBeTruthy();
    expect(screen.queryByRole("switch", { name: findSourceLabel("XGTE") })).toBeNull();
  });

  it("уже обране заклинання сетингу лишається на місці", () => {
    renderGrid([missile, barrage], [2]);

    expect(screen.getByRole("button", { name: barrage.name })).toBeTruthy();
  });

  it("список самого Аптекаря видно повністю й без перемикача", () => {
    renderGrid([barrage, buildSpell(3, "Лікування ран", "PHB", ["Аптекар", "Клірик"])]);

    expect(screen.getByRole("button", { name: barrage.name })).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("конструктор 2014", () => {
  const options = findCharacterCreationOptions("RULES_2014");
  const classes = options.classes as unknown as ClassI[];

  it("клас сетингу зʼявляється після ввімкнення", () => {
    render(<ClassesForm classes={classes} formId="class-step" />);
    expect(screen.queryByText("Аптекар")).toBeNull();

    fireEvent.click(drakkenheim());
    expect(screen.getAllByText("Аптекар").length).toBeGreaterThan(0);
  });

  it("підклас вимкненої книжки ховається, а її перемикач на кроці повертає його", () => {
    const barbarian = classes.find((entry) => entry.name === "BARBARIAN_2014")!;
    const zealot = translateSubclassName("PATH_OF_THE_ZEALOT");
    act(() => setSourceShown("XGTE", false));
    usePersFormStore.setState({ formData: {}, currentStep: 1, isHydrated: true });
    render(<SubclassForm cls={barbarian} formId="subclass-step" />);
    expect(screen.queryByText(zealot)).toBeNull();
    expect(screen.getAllByText(translateSubclassName("PATH_OF_THE_BERSERKER")).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("switch", { name: findSourceLabel("XGTE") }));

    expect(screen.getAllByText(zealot).length).toBeGreaterThan(0);
  });

  it("обраний клас сетингу видно й з вимкненим сетингом", () => {
    const apothecary = classes.find((entry) => entry.name === "APOTHECARY_2014")!;
    usePersFormStore.setState({ formData: { classId: apothecary.classId }, currentStep: 1, isHydrated: true });
    render(<ClassesForm classes={classes} formId="class-step" />);

    expect(screen.getAllByText("Аптекар").length).toBeGreaterThan(0);
  });

  it("передісторії сетингу додаються до стандартних", () => {
    const backgrounds = options.backgrounds as unknown as BackgroundI[];
    const fromSetting = backgrounds.filter((background) => background.source === "DODK");
    render(<BackgroundsForm backgrounds={backgrounds} feats={options.feats as unknown as FeatPrisma[]} formId="background-step" />);
    const listShown = () => fromSetting.filter((background) => screen.queryByTestId(`background-${background.name}`)).length;

    expect(fromSetting.length).toBeGreaterThan(0);
    expect(listShown()).toBe(0);
    fireEvent.click(drakkenheim());
    expect(listShown()).toBe(fromSetting.length);
    expect(screen.getByTestId(`background-${fromSetting[0].name}`).closest("details")).toBeNull();
    expect(screen.getByTestId("background-SAILOR")).toBeTruthy();
  });
});

describe.each(["2014", "2024"])("крок підкласу %s", (edition) => {
  const cls = {
    classId: 1,
    name: `WARLOCK_${edition}`,
    subclasses: [["FIEND_PATRON", null], ["COSMIC_PATRON", edition === "2024" ? "SCGTD" : null]].map(([name, legacySource], index) => ({
      subclassId: index + 1, name, legacySource, features: [], subclassChoiceOptions: [], languages: [], toolProficiencies: [],
    })),
  } as unknown as ClassI;

  it("підклас сетингу додається перемикачем, а обраний не зникає після вимкнення", () => {
    usePersFormStore.setState({ formData: {}, currentStep: 1, isHydrated: true });
    const { container } = render(<SubclassForm cls={cls} formId="subclass-step" />);
    const initialText = container.textContent!;
    expect(screen.getAllByRole("switch")).toHaveLength(1);

    fireEvent.click(drakkenheim());
    expect(container.textContent!.length).toBeGreaterThan(initialText.length);
    expect(container.textContent).toMatch(/Косм/);

    act(() => usePersFormStore.setState({ formData: { subclassId: 2 } }));
    cleanup();
    render(<SubclassForm cls={cls} formId="subclass-step" />);
    fireEvent.click(drakkenheim());
    expect(document.body.textContent).toMatch(/Косм/);
  });
});
