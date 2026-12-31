// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldInput, type InputHandlers, type LiftClaim } from "@/components/games/world3d/session/world-input";

const STILL = { right: 0, back: 0, turn: 0, rise: 0 };
/// На українській розкладці key інший, а code той самий.
const KEYS = [["KeyW", "ц", { back: -1 }], ["KeyA", "ф", { right: -1 }], ["KeyS", "і", { back: 1 }], ["KeyD", "в", { right: 1 }], ["KeyQ", "й", { turn: -1 }], ["KeyE", "у", { turn: 1 }]] as const;

let host: HTMLElement;
let input: WorldInput;
const press = vi.fn(() => true);
const [tap, menu, hover, pan, turn, zoom, wake] = [vi.fn(), vi.fn(), vi.fn(), vi.fn(), vi.fn(), vi.fn(), vi.fn()];
const dragStart = vi.fn(() => false);
let claim: LiftClaim = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  claim = null;
  host = document.body.appendChild(document.createElement("div"));
  host.style.position = "fixed";
  host.setPointerCapture = () => {};
  host.tabIndex = 0;
  input = new WorldInput(host, { press, tap, menu, hover, pan, turn, zoom, wake, dragStart, dragMove: vi.fn(), dragEnd: vi.fn(), cycle: vi.fn(), toolKey: () => false, findClaim: () => claim } satisfies InputHandlers);
});
afterEach(() => { input.dispose(); document.body.replaceChildren(); vi.useRealTimers(); });

const send = (type: "keydown" | "keyup", target: Element, code: string, key: string) => {
  const event = new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

const point = (type: string, { x = 100, y = 100, button = 0, at = 0, pointerType = "mouse", ...rest }: { x?: number; y?: number; button?: number; at?: number; pointerType?: string; shiftKey?: boolean } = {}) => {
  const event = Object.assign(new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable: true, ...rest }), { pointerId: 1, pointerType });
  Object.defineProperty(event, "timeStamp", { value: at });
  host.dispatchEvent(event);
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
    for (const [code, key] of [...KEYS, ["KeyF", "а"], ["Digit1", "1"], ["Space", " "], ["ShiftLeft", "Shift"]] as const) expect(send("keydown", field, code, key).defaultPrevented).toBe(false);
    expect(input.readHeld()).toEqual(STILL);
    expect(press).not.toHaveBeenCalled();
  });
});

describe("Пробіл і Shift ведуть камеру вгору й вниз", () => {
  it("Пробіл піднімає весь час, доки його тримають, і повтори клавіші нічого не додають", () => {
    expect(send("keydown", host, "Space", " ").defaultPrevented).toBe(true);
    expect(input.readHeld().rise).toBe(1);
    host.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", repeat: true, bubbles: true }));
    vi.advanceTimersByTime(2000);
    expect(input.readHeld().rise).toBe(1);
    send("keyup", host, "Space", " ");
    expect(input.readHeld()).toEqual(STILL);
    expect(press).not.toHaveBeenCalled();
  });

  it.each(["ShiftLeft", "ShiftRight"])("%s опускає, хоч затиснуто й W", (code) => {
    send("keydown", host, code, "Shift");
    send("keydown", host, "KeyW", "ц");
    vi.advanceTimersByTime(200);
    expect(input.readHeld()).toEqual({ ...STILL, back: -1, rise: -1 });
    expect(wake).toHaveBeenCalledTimes(1);
    send("keyup", host, code, "Shift");
    expect(input.readHeld()).toEqual({ ...STILL, back: -1 });
  });

  it("короткий дотик Shift теж опускає — ненадовго", () => {
    send("keydown", host, "ShiftLeft", "Shift");
    send("keyup", host, "ShiftLeft", "Shift");
    expect(input.readHeld().rise).toBe(-1);
    vi.advanceTimersByTime(200);
    expect(input.readHeld()).toEqual(STILL);
  });

  it("Shift+дотик лишається вибором загону: камера не їде", () => {
    send("keydown", host, "ShiftLeft", "Shift");
    point("pointerdown", { shiftKey: true });
    point("pointerup", { shiftKey: true });
    vi.advanceTimersByTime(500);
    expect(tap).toHaveBeenCalledWith(expect.objectContaining({ isAdditive: true }));
    expect(input.readHeld()).toEqual(STILL);
  });

  it("поки показано шлях, короткий Пробіл — його, а довгий — камери", () => {
    claim = "tap";
    send("keydown", host, "Space", " ");
    vi.advanceTimersByTime(100);
    expect(input.readHeld()).toEqual(STILL);
    send("keyup", host, "Space", " ");
    expect(press).toHaveBeenCalledTimes(1);
    send("keydown", host, "Space", " ");
    vi.advanceTimersByTime(300);
    expect(input.readHeld().rise).toBe(1);
    send("keyup", host, "Space", " ");
    expect(press).toHaveBeenCalledTimes(1);
  });

  it("під прицілом Shift не рухає камеру, скільки його не тримай", () => {
    claim = "alone";
    send("keydown", host, "ShiftLeft", "Shift");
    vi.advanceTimersByTime(900);
    expect(input.readHeld()).toEqual(STILL);
    send("keyup", host, "ShiftLeft", "Shift");
    expect(press).toHaveBeenCalledTimes(1);
  });

  it("вікно втратило фокус — камера спиняється", () => {
    send("keydown", host, "Space", " ");
    send("keydown", host, "ShiftLeft", "Shift");
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(500);
    expect(input.readHeld()).toEqual(STILL);
  });
});

describe("дотик і тягання", () => {
  it.each([3, 6, 10])("рука здригнулась на %i px за швидкого клацання — це дотик, камера стоїть", (shake) => {
    point("pointerdown");
    point("pointermove", { x: 100 + shake, at: 60 });
    point("pointerup", { x: 100 + shake, at: 120 });
    expect(tap).toHaveBeenCalledTimes(1);
    expect(pan).not.toHaveBeenCalled();
  });

  it("повільне тягання на кілька пікселів і швидкий змах — рух камери, а не наказ", () => {
    point("pointerdown");
    point("pointermove", { x: 108, at: 700 });
    point("pointermove", { x: 112, at: 720 });
    point("pointerup", { x: 112, at: 740 });
    point("pointerdown", { at: 1000 });
    point("pointermove", { x: 130, at: 1030 });
    point("pointerup", { x: 130, at: 1050 });
    expect(tap).not.toHaveBeenCalled();
    expect(pan).toHaveBeenCalled();
  });

  it("середня кнопка крутить камеру точно так, як права, а меню відкриває лише права", () => {
    const listTurns = (button: number) => {
      turn.mockClear();
      point("pointerdown", { button });
      for (const x of [120, 150, 190]) point("pointermove", { x, y: x + 7, button, at: x });
      point("pointerup", { x: 190, button, at: 300 });
      return turn.mock.calls;
    };
    const right = listTurns(2);
    expect(right.length).toBeGreaterThan(1);
    expect(listTurns(1)).toEqual(right);
    point("pointerdown", { button: 1 });
    point("pointerup", { button: 1, at: 50 });
    expect(menu).not.toHaveBeenCalled();
    point("pointerdown", { button: 2 });
    point("pointerup", { button: 2, at: 50 });
    expect(menu).toHaveBeenCalledTimes(1);
    expect(tap).not.toHaveBeenCalled();
  });
});

describe("колесо", () => {
  const wheel = (deltaY: number, at: number, ctrlKey = false) => {
    const event = new WheelEvent("wheel", { deltaY, ctrlKey, bubbles: true, cancelable: true });
    Object.defineProperty(event, "timeStamp", { value: at });
    host.dispatchEvent(event);
  };
  const readFactors = () => zoom.mock.calls.map(([factor]) => factor as number);

  it("поодинокі клацання — малі рівні кроки, поспіль — дедалі ширші, пауза скидає розгін", () => {
    for (const at of [0, 1000, 2000]) wheel(100, at);
    const [slow, second, third] = readFactors();
    expect(slow).toBeGreaterThan(1.03);
    expect(slow).toBeLessThan(1.08);
    expect([second, third]).toEqual([slow, slow]);
    zoom.mockClear();
    for (let at = 0; at < 10; at += 1) wheel(100, 4000 + at * 40);
    const fast = readFactors();
    expect(fast[0]).toBe(slow);
    expect(fast.at(-1)!).toBeGreaterThan(slow * 1.05);
    zoom.mockClear();
    wheel(-100, 6000);
    expect(readFactors()[0] * slow).toBeCloseTo(1, 6);
  });
});

it.each([["мишею — камера", false, 1], ["клавіатурою — сама кнопка", true, 0]])("Пробіл на кнопці, вибраній %s", (_, isVisible, rise) => {
  const button = document.body.appendChild(document.createElement("button"));
  const matches = button.matches.bind(button);
  button.matches = (selector: string) => (selector === ":focus-visible" ? isVisible : matches(selector));
  expect(send("keydown", button, "Space", " ").defaultPrevented).toBe(!isVisible);
  expect(input.readHeld().rise).toBe(rise);
});
