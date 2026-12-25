// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cutWall, findFreeCentre, LabelWalls } from "@/components/games/world3d/actors/label-walls";

const watched = new Set<Element>();
let resize = () => undefined as void;
vi.stubGlobal("ResizeObserver", class {
  constructor(callback: () => void) { resize = callback; }
  observe = (element: Element) => { watched.add(element); };
  unobserve = (element: Element) => { watched.delete(element); };
  disconnect = () => watched.clear();
});

const setRect = (element: Element, left: number, top: number, width: number, height: number) => {
  element.getBoundingClientRect = vi.fn(() => new DOMRect(left, top, width, height));
  return element;
};
vi.stubGlobal("DOMRect", class { constructor(readonly left: number, readonly top: number, readonly width: number, readonly height: number) {} get right() { return this.left + this.width; } get bottom() { return this.top + this.height; } });

afterEach(() => document.body.replaceChildren());

it("панелі міряє від полотна, нову помічає сама, зняту забуває, а після закриття не слухає нічого", async () => {
  document.body.innerHTML = '<div><section id="queue"></section></div><div id="room"><div id="overlay"></div><div id="rail" data-hud></div></div>';
  const find = (id: string) => document.getElementById(id)!;
  const onChange = vi.fn();
  setRect(find("overlay"), 10, 100, 390, 500);
  setRect(find("rail"), 340, 110, 50, 300);
  setRect(find("queue"), 60, 100, 100, 40);
  const walls = new LabelWalls(find("overlay"), onChange);
  resize();
  expect(walls.rects).toEqual([{ left: 330, right: 380, top: 10, bottom: 310 }, { left: 50, right: 150, top: 0, bottom: 40 }]);
  expect(onChange).toHaveBeenCalledTimes(1);

  const card = setRect(document.createElement("div"), 10, 500, 200, 100);
  card.setAttribute("data-hud", "");
  find("room").append(card);
  await vi.waitFor(() => expect(watched.has(card)).toBe(true));
  resize();
  expect(walls.rects).toHaveLength(3);

  card.remove();
  await vi.waitFor(() => expect(walls.rects).toHaveLength(2));
  walls.dispose();
  expect(watched.size).toBe(0);
});

it("середина вільного поля зсувається від панелей, а порожнє полотно лишає як є", () => {
  document.body.innerHTML = '<div id="room"><div id="overlay"></div></div>';
  const find = (id: string) => document.getElementById(id)!;
  setRect(find("overlay"), 0, 0, 844, 390);
  expect(findFreeCentre(find("overlay"))).toEqual({ x: 0, y: 0 });
  for (const [left, top, width, height] of [[8, 322, 544, 60], [684, 8, 152, 374]]) {
    const wall = setRect(document.createElement("div"), left, top, width, height);
    wall.setAttribute("data-hud", "");
    find("room").append(wall);
  }
  expect(findFreeCentre(find("overlay"))).toEqual({ x: -80, y: -34 });
});

it("панель відтинає найменший шматок поля", () => {
  const field = { left: 0, right: 100, top: 0, bottom: 100 };
  expect(cutWall(field, { left: 0, right: 90, top: 0, bottom: 10 })).toEqual({ ...field, top: 10 });
  expect(cutWall(field, { left: 200, right: 210, top: 0, bottom: 10 })).toEqual(field);
});
