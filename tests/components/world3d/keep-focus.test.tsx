// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useFocusAboveCover, useFocusReturn } from "@/components/games/world3d/keep-focus";

vi.mock("next/navigation", () => ({ usePathname: () => "/games/9", useRouter: () => ({}) }));
beforeEach(() => { vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Page({ isCovering }: { isCovering: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useFocusAboveCover(isCovering, host);
  return (
    <>
      <button>Меню сайту</button>
      <div className={isCovering ? "fixed" : ""}><button>Черга ходів</button><div ref={host} tabIndex={0} role="application" /><button>Згорнути</button></div>
      <button>Аркуш</button>
      <button>Журнал</button>
      <div role="dialog"><button>Кинути</button></div>
    </>
  );
}
const button = (name: string) => screen.getByRole("button", { name });
const tabTo = (name: string, isBackward = false) => {
  fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: isBackward });
  button(name).focus();
  return document.activeElement?.textContent;
};

it("у розгорнутому світі Tab оминає накриту сторінку в обидва боки, але заходить у лоток", () => {
  render(<Page isCovering />);
  expect(tabTo("Аркуш")).toBe("Кинути");
  expect(tabTo("Меню сайту")).toBe("Черга ходів");
  expect(tabTo("Журнал", true)).toBe("Згорнути");
  expect(tabTo("Меню сайту", true)).toBe("Кинути");
});

it("вікно й меню живуть поза рамкою світу, та фокус у них лишається", async () => {
  render(<><Page isCovering /><div data-radix-popper-content-wrapper=""><button>Пункт меню</button></div></>);
  expect(tabTo("Пункт меню")).toBe("Пункт меню");
  render(<Dialog open><DialogContent><DialogTitle>Гоблін</DialogTitle><button>Удар</button></DialogContent></Dialog>);
  await vi.waitFor(() => expect(document.activeElement?.closest("[data-rpg-dialog-content]")).toBeTruthy());
  expect(tabTo("Удар")).toBe("Удар");
  expect(tabTo("Закрити")).toBe("Закрити");
});

it("згорнутий світ нічого не перехоплює", () => {
  const page = render(<Page isCovering />);
  page.rerender(<Page isCovering={false} />);
  expect(tabTo("Аркуш")).toBe("Аркуш");
});

type OpenerFate = "лишається" | "зникає з відкриттям" | "зникає, доки вікно відкрите";
function Card({ fate }: { fate: OpenerFate }) {
  const [isOpen, setOpen] = useState(false);
  const [isGone, setGone] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  useFocusReturn(isOpen, () => host.current!);
  return (
    <>
      <div ref={host} tabIndex={0} role="application" />
      {isGone || (isOpen && fate === "зникає з відкриттям") ? null : <button onClick={() => setOpen(true)}>Картка</button>}
      {isOpen ? <Dialog open onOpenChange={() => { setOpen(false); setGone(fate === "зникає, доки вікно відкрите"); }}><DialogContent><DialogTitle>Гоблін</DialogTitle></DialogContent></Dialog> : null}
    </>
  );
}

it.each<[OpenerFate, string]>([["лишається", "button"], ["зникає з відкриттям", "application"], ["зникає, доки вікно відкрите", "application"]])("відкривач %s: закрите вікно вертає фокус на %s", async (fate, role) => {
  render(<Card fate={fate} />);
  button("Картка").focus();
  fireEvent.click(button("Картка"));
  await vi.waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true));
  fireEvent.click(button("Закрити"));
  await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole(role, role === "button" ? { name: "Картка" } : {})));
});
