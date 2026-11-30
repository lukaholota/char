import { describe, expect, it } from "vitest";
import { buildFullSizeMediaUrl, buildMediaImageUrl, findMediaVideoUrl, isVideoMediaKey, readMediaBaseUrl } from "./media-url";

describe("buildFullSizeMediaUrl", () => {
  it("turns a thumbnail url into the full-size one", () => {
    expect(buildFullSizeMediaUrl(buildMediaImageUrl("portraits/7", "thumbnail"))).toBe(buildMediaImageUrl("portraits/7", "full"));
  });

  it("keeps a full-size url as is", () => {
    const fullSize = buildMediaImageUrl("portraits/7-96x", "full");
    expect(buildFullSizeMediaUrl(fullSize)).toBe(fullSize);
  });
});

describe("video library keys", () => {
  it("recognises a video key only by its extension", () => {
    expect(isVideoMediaKey("token-images/1/abc.webm")).toBe(true);
    expect(isVideoMediaKey("token-images/1/abc.mp4")).toBe(true);
    expect(isVideoMediaKey("token-images/1/abc")).toBe(false);
    expect(isVideoMediaKey("token-images/1/webm")).toBe(false);
  });

  it("finds the video behind its still and its thumbnail", () => {
    const video = `${readMediaBaseUrl()}/token-images/1/abc.webm`;
    expect(findMediaVideoUrl(buildMediaImageUrl("token-images/1/abc.webm", "full"))).toBe(video);
    expect(findMediaVideoUrl(buildMediaImageUrl("token-images/1/abc.webm", "thumbnail"))).toBe(video);
    expect(findMediaVideoUrl(buildMediaImageUrl("token-images/1/abc.mp4", "full"))).toBe(`${readMediaBaseUrl()}/token-images/1/abc.mp4`);
  });

  it("has no video for an image key, a foreign url or no url", () => {
    expect(findMediaVideoUrl(buildMediaImageUrl("token-images/1/abc", "full"))).toBeNull();
    expect(findMediaVideoUrl("https://example.com/token-images/1/abc.webm.webp")).toBeNull();
    expect(findMediaVideoUrl(null)).toBeNull();
  });
});
