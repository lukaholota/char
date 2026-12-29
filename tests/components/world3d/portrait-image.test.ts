// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { paintPortrait } from "@/components/games/world3d/actors/portrait-image";

afterEach(() => void vi.unstubAllGlobals());

/// Картинки приїжджають із заданою шириною маски, а кожен піксель полотна має прозорість alpha.
function stubPictures({ maskWidth, alpha }: { maskWidth: number; alpha: number }) {
  vi.stubGlobal("Image", class {
    naturalWidth = 0; naturalHeight = 0; onload = () => undefined;
    set src(url: string) {
      this.naturalWidth = this.naturalHeight = url.includes("creatures-cut") ? maskWidth : 320;
      queueMicrotask(() => this.onload());
    }
  });
  const read = (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4).fill(alpha) });
  const pen = new Proxy({}, { get: (_, key) => (key === "getImageData" ? read : () => ({ addColorStop: () => undefined })), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never);
}
const findCut = async (url: string) => (await paintPortrait(url, "Вовк", "foe")).cut;

it("для істоти бестіарію жетон чи постать вирішує маска, навіть коли картинка напівпрозора", async () => {
  stubPictures({ maskWidth: 8, alpha: 60 });
  expect(await findCut("/images/creatures/2014/wolf.webp")).toBe("token");
  stubPictures({ maskWidth: 320, alpha: 255 });
  expect(await findCut("/images/creatures/2014/wolf.webp?v=2")).toBe("figure");
});

it("чужа картинка з тлом стає жетоном, а вирізана — постаттю", async () => {
  stubPictures({ maskWidth: 8, alpha: 255 });
  expect(await findCut("https://example.test/hero.webp")).toBe("token");
  stubPictures({ maskWidth: 8, alpha: 0 });
  expect(await findCut("https://example.test/hero.webp")).toBe("figure");
});
