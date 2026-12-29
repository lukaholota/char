// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RevealOnScroll } from "@/components/games/RevealOnScroll";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("RevealOnScroll", () => {
  it("holds back only what is below the screen and shows it once it scrolls in", () => {
    let enter: IntersectionObserverCallback = () => {};
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { enter = callback; }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { top: this.id === "below" ? window.innerHeight + 10 : 0 } as DOMRect;
    });

    const { container } = render(
      <>
        <p id="seen" className="landing-reveal" />
        <p id="below" className="landing-reveal" />
        <RevealOnScroll />
      </>,
    );
    const seen = container.querySelector<HTMLElement>("#seen")!;
    const below = container.querySelector<HTMLElement>("#below")!;
    expect(seen.dataset.reveal).toBeUndefined();
    expect(below.dataset.reveal).toBe("waiting");

    act(() => enter([{ isIntersecting: true, target: below } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(below.dataset.reveal).toBe("shown");
  });
});
