import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ASSET_LIMITS } from "@/rules/world3d/assets/limits";
import { readImageSize } from "@/rules/world3d/assets/read-image-size";
import { checkImages, findDecodedSize } from "./check-images";

const paint = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#884422" } });

function wrapSegment(body: Buffer): Buffer {
  const head = Buffer.from([0xff, 0xfe, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

/// Маркер без довжини: хто прочитає довжину за ним, перескочить на підкладений розмір 16×16, а libjpeg розпакує справжній.
function hideJpegSize(real: Buffer): Buffer {
  const size = Buffer.from([0xff, 0xc0, 0, 17, 8, 0, 16, 0, 16, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const landing = 4 + 0xfffe;
  const filler = wrapSegment(Buffer.alloc(60_000));
  const at = landing - (4 + filler.length) - 4;
  const body = Buffer.alloc(at + size.length + 10);
  size.copy(body, at);
  return Buffer.concat([real.subarray(0, 2), Buffer.from([0xff, 0x01]), filler, wrapSegment(body), real.subarray(2)]);
}

describe("картинки моделі", () => {
  it("підкладений заголовок JPEG не ховає розміру, який справді розпакується", async () => {
    const lie = hideJpegSize(await paint(4200, 100).jpeg().toBuffer());
    expect(readImageSize(lie)).toMatchObject({ width: 4200, height: 100 });
    expect(await findDecodedSize(lie)).toEqual({ width: 4200, height: 100 });
    await expect(checkImages([{ bytes: lie }])).rejects.toThrow(/текстури 1 .*4\s?200/);
  });

  it("сума пікселів — по всіх картинках, ще до розпакування", async () => {
    const full = { bytes: await paint(ASSET_LIMITS.imageSide, ASSET_LIMITS.imageSide).png().toBuffer() };
    const fit = Math.floor(ASSET_LIMITS.imagePixels / ASSET_LIMITS.imageSide ** 2);
    await expect(checkImages(Array(fit).fill(full))).resolves.toBeUndefined();
    await expect(checkImages(Array(fit + 1).fill(full))).rejects.toThrow("Пікселів у всіх текстурах");
  });

  it("SVG, обрізаний файл і чужий формат під знайомою сигнатурою не проходять", async () => {
    const png = await paint(8, 8).png().toBuffer();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>');
    expect(await findDecodedSize(png)).toEqual({ width: 8, height: 8 });
    for (const bytes of [svg, png.subarray(0, 12), Buffer.concat([png.subarray(0, 8), svg])]) {
      expect(await findDecodedSize(bytes)).toBeNull();
      await expect(checkImages([{ bytes }])).rejects.toThrow("Картинку №1");
    }
  });
});
