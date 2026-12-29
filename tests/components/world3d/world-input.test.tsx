// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldInput, type InputHandlers } from "@/components/games/world3d/session/world-input";

const STILL = { right: 0, back: 0, turn: 0 };
/// На українській розкладці key інший, а code той самий.
const KEYS = [["KeyW", "ц", { back: -1 }], ["KeyA", "ф", { right: -1 }], ["KeyS", "і", { back: 1 }], ["KeyD", "в", { right: 1 }], ["KeyQ", "й", { turn: -1 }], ["KeyE", "у", { turn: 1 }]] as const;

let host: HTMLElement;
let input: WorldInput;
const press = vi.fn(() => true);

beforeEach(() => {
  press.mockClear();
  host = document.body.appendChild(document.createElement("div"));
  host.style.position = "fixed";
  input = new WorldInput(host, { press, toolKey: () => false } as unknown as InputHandlers);
});
afterEach(() => { input.dispose(); document.body.replaceChildren(); });

const send = (type: "keydown" | "keyup", target: Element, code: string, key: string) => {
  const event = new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe("клавіші камери", () => {
  it.each(KEYS)("%s на українській розкладці («%s») веде камеру, доки її тримають", (code, key, held) => {
    expect(send("keydown", host, code, key).defaultPrevented).toBe(true);
    expect(input.readHeld()).toEqual({ ...STILL, ...held });
    send("keyup", host, code, key);
    expect(input.readHeld()).toEqual(STILL);
  });

  it("Cmd зупиняє камеру: про відпущену під ним літеру macOS не скаже", () => {
    send("keydown", host, "KeyW", "ц");
    host.dispatchEvent(new KeyboardEvent("keydown", { code: "MetaLeft", key: "Meta", metaKey: true, bubbles: true }));
    expect(input.readHeld()).toEqual(STILL);
  });

  it.each(["<input>", "<textarea></textarea>", "<select></select>", '<p contenteditable="true"></p>', '<div role="dialog"><button></button></div>'])("коли фокус у %s, камера стоїть, а літера лишається полю", (markup) => {
    const form = document.body.appendChild(document.createElement("form"));
    form.innerHTML = markup;
    const field = form.querySelector("button") ?? form.firstElementChild!;
    for (const [code, key] of [...KEYS, ["KeyF", "а"], ["Digit1", "1"]] as const) expect(send("keydown", field, code, key).defaultPrevented).toBe(false);
    expect(input.readHeld()).toEqual(STILL);
    expect(press).not.toHaveBeenCalled();
  });
});
