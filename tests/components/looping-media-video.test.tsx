// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoopingMediaVideo } from "@/components/games/LoopingMediaVideo";
import { buildMediaImageUrl } from "@/lib/media-url";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function renderArt(imageKey: string, { userAgent = CHROME, isMotionReduced = false } = {}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: isMotionReduced && query.includes("reduce"), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const stillUrl = buildMediaImageUrl(imageKey, "full");
  const view = render(
    <LoopingMediaVideo stillUrl={stillUrl} label="Вогнище">
      <img src={stillUrl} alt="кадр" />
    </LoopingMediaVideo>,
  );
  return { ...view, stillUrl, video: view.container.querySelector("video") };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("анімований обʼєкт на мапі", () => {
  it("грає відео поверх схованого кадру, без звуку й по колу", () => {
    const { video, stillUrl } = renderArt("token-images/1/fire.webm");
    expect(video?.getAttribute("src")).toBe(stillUrl.replace(/\.webp$/, ""));
    expect(video?.getAttribute("poster")).toBe(stillUrl);
    expect(video).toMatchObject({ muted: true, loop: true, autoplay: true });
    expect(screen.getByRole("img", { name: "Вогнище" }).tagName).toBe("VIDEO");
    expect(screen.getByAltText("кадр").parentElement?.className).toContain("invisible");
  });

  it("лишає звичайну картинку без змін", () => {
    expect(renderArt("token-images/1/chest").video).toBeNull();
    expect(screen.getByAltText("кадр").parentElement?.className ?? "").not.toContain("invisible");
  });

  it("показує кадр, коли просять менше руху, у Safari для WebM і коли відео не завантажилось", () => {
    expect(renderArt("token-images/1/fire.mp4", { isMotionReduced: true }).video).toBeNull();
    cleanup();
    expect(renderArt("token-images/1/fire.webm", { userAgent: SAFARI }).video).toBeNull();
    cleanup();
    expect(renderArt("token-images/1/fire.mp4", { userAgent: SAFARI }).video).not.toBeNull();
    fireEvent.error(document.querySelector("video")!);
    expect(document.querySelector("video")).toBeNull();
    expect(screen.getByAltText("кадр")).toBeTruthy();
  });
});
