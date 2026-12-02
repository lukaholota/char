import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildDetailedMapWebp, buildScreenshotWebp, buildSquareWebpImages, detectImageType, detectVideoType } from "./image-processing";

async function makePng(width: number, height: number) {
  return new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#884422" } }).png().toBuffer());
}

describe("картинки користувачів", () => {
  it("тип визначається за вмістом, а не за назвою: SVG і текст не проходять", async () => {
    expect(detectImageType(await makePng(4, 4))).toBe("png");
    expect(detectImageType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("jpeg");
  });

  it("відео впізнається за EBML-заголовком WebM чи ftyp MP4, а HEIF/AVIF і картинки — ні", async () => {
    const withHeader = (head: number[], ascii = "") => new Uint8Array([...head, ...new TextEncoder().encode(ascii), 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectVideoType(withHeader([0x1a, 0x45, 0xdf, 0xa3]))).toBe("webm");
    expect(detectVideoType(withHeader([0, 0, 0, 0x20], "ftypisom"))).toBe("mp4");
    expect(detectVideoType(withHeader([0, 0, 0, 0x18], "ftypmp42"))).toBe("mp4");
    expect(detectVideoType(withHeader([0, 0, 0, 0x18], "ftypheic"))).toBeNull();
    expect(detectVideoType(withHeader([0, 0, 0, 0x1c], "ftypavif"))).toBeNull();
    expect(detectVideoType(await makePng(4, 4))).toBeNull();
    expect(detectVideoType(new Uint8Array([0x1a, 0x45, 0xdf]))).toBeNull();
  });

  it("будь-яке фото стає квадратним WebP 512 і мініатюрою 96", async () => {
    const images = await buildSquareWebpImages(await makePng(1200, 800));
    expect(await sharp(images.full).metadata()).toMatchObject({ format: "webp", width: 512, height: 512 });
    expect(await sharp(images.thumbnail).metadata()).toMatchObject({ format: "webp", width: 96, height: 96 });
    expect(images.full.byteLength).toBeLessThan(60_000);
  });

  it("прозорий фон лишається прозорим і в зображенні, і в мініатюрі", async () => {
    const transparent = new Uint8Array(await sharp({ create: { width: 700, height: 500, channels: 4, background: { r: 10, g: 10, b: 10, alpha: 0 } } }).png().toBuffer());
    const images = await buildSquareWebpImages(transparent);
    for (const image of [images.full, images.thumbnail]) {
      const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect(info.channels).toBe(4);
      expect(data[3]).toBe(0);
    }
  });

  it("звичайна мапа стискається до 1600 по довшій стороні, детальна — до 4096² пікселів площі, і жодна не збільшується", async () => {
    const big = await makePng(5000, 2500);
    expect(await sharp(await buildScreenshotWebp(big)).metadata()).toMatchObject({ format: "webp", width: 1600, height: 800 });
    expect(await sharp(await buildDetailedMapWebp(big)).metadata()).toMatchObject({ format: "webp", width: 5000, height: 2500 });
    expect(await sharp(await buildDetailedMapWebp(await makePng(6000, 4000))).metadata()).toMatchObject({ width: 5016, height: 3344 });
    expect(await sharp(await buildDetailedMapWebp(await makePng(20000, 500))).metadata()).toMatchObject({ width: 16360, height: 409 });
    expect(await sharp(await buildDetailedMapWebp(await makePng(3600, 3888))).metadata()).toMatchObject({ width: 3600, height: 3888 });
    expect(await sharp(await buildDetailedMapWebp(await makePng(1000, 700))).metadata()).toMatchObject({ width: 1000, height: 700 });
  });

  it("зіпсований файл із правильним заголовком — помилка, а не порожня картинка", async () => {
    const broken = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    await expect(buildSquareWebpImages(broken)).rejects.toThrow();
  });
});
