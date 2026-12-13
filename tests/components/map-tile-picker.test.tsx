// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TileField } from "@/components/games/TerrainTileFields";
import { TilePickerContext, useTilePicker } from "@/components/games/use-tile-picker";
import { buildTileLook, type TileLook } from "@/rules/map-terrain";

vi.mock("@/components/games/CreatureImageSection", () => ({ TokenImageLibrary: () => null }));

const grass = buildTileLook("map-tiles/grass");
const stone = { ...buildTileLook("map-tiles/stone"), hue: 30 };
let picker: ReturnType<typeof useTilePicker>;

function Panel({ fields, onChange }: { fields: string[]; onChange: (look: TileLook) => void }) {
  picker = useTilePicker();
  return (
    <TilePickerContext.Provider value={picker}>
      {fields.map((label) => <TileField key={label} label={label} look={grass} usedLooks={[]} onChange={onChange} />)}
    </TilePickerContext.Provider>
  );
}

afterEach(cleanup);

const findPipette = (label = "Підлога") => screen.getByRole("button", { name: `${label}: взяти з мапи` });

describe("піпетка плиток", () => {
  it("віддає плитку з налаштуваннями найновішому обробнику й вимикається", () => {
    const [stale, latest] = [vi.fn(), vi.fn()];
    const { rerender } = render(<Panel fields={["Підлога"]} onChange={stale} />);
    fireEvent.click(findPipette());
    rerender(<Panel fields={["Підлога"]} onChange={latest} />);
    act(() => picker.take(stone));
    expect(latest).toHaveBeenCalledExactlyOnceWith(stone);
    expect(stale).not.toHaveBeenCalled();
    expect(findPipette().getAttribute("aria-pressed")).toBe("false");
  });

  it("дотик повз намальоване лишає піпетку й пояснює", () => {
    const onChange = vi.fn();
    render(<Panel fields={["Підлога"]} onChange={onChange} />);
    fireEvent.click(findPipette());
    act(() => picker.take(null));
    expect(screen.getByText(/Тут плитки немає/)).toBeTruthy();
    expect(findPipette().getAttribute("aria-pressed")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("одна на всі поля і зникає разом зі своїм", () => {
    const { rerender } = render(<Panel fields={["Підлога", "Стіна"]} onChange={vi.fn()} />);
    fireEvent.click(findPipette());
    fireEvent.click(findPipette("Стіна"));
    expect(findPipette().getAttribute("aria-pressed")).toBe("false");
    rerender(<Panel fields={["Підлога"]} onChange={vi.fn()} />);
    expect(picker.fieldId).toBeNull();
  });
});
