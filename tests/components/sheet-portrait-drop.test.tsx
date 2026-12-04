// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SheetPortraitButton } from "@/lib/components/portrait/SheetPortraitButton";

vi.mock("@/lib/actions/pers-portraits", () => ({ removePersPortrait: vi.fn(), uploadPersPortrait: vi.fn() }));
vi.mock("@/components/ui/FramedIllustration", () => ({ FramedIllustration: () => null }));
vi.mock("@/lib/components/portrait/ImageCropDialog", () => ({ ImageCropDialog: ({ file }: { file: File | null }) => (file ? <p>Кадр {file.name}</p> : null) }));

afterEach(cleanup);

const dropPortrait = (canEdit: boolean) => {
  render(<SheetPortraitButton persId={1} name="Лютеція" portraitKey="pers/1/a.webp" canEdit={canEdit} onPortraitChange={vi.fn()} />);
  const files = [new File(["x"], "lutetia.png", { type: "image/png" })];
  fireEvent.drop(screen.getByRole("button", { name: /Портрет персонажа/ }), { dataTransfer: { types: ["Files"], files } });
};

it("картинка, кинута з папки на портрет, одразу відкриває вибір кадру", () => {
  dropPortrait(true);
  expect(screen.getByText("Кадр lutetia.png")).toBeTruthy();
});

it("чужий портрет перетягуванням не змінити", () => {
  dropPortrait(false);
  expect(screen.queryByText(/Кадр/)).toBeNull();
});
