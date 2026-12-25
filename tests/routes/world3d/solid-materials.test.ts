import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { prepareModel } from "@/server/media/world3d/prepare-model";
import { draftBox } from "../../rules/world3d/assets/build-glb";

const readJson = (glb: Uint8Array) => JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer, glb.byteOffset).getUint32(12, true))));

type Look = { mode?: string; alpha?: number; vertexAlpha?: number[]; picture?: (rgba: Buffer) => void; format?: "png" | "jpeg" };

async function readAlphaModes({ mode = "BLEND", alpha = 1, vertexAlpha, picture, format = "png" }: Look) {
  const draft = draftBox();
  const pbr: Record<string, unknown> = { baseColorFactor: [1, 1, 1, alpha] };
  if (picture) {
    const pixels = Buffer.alloc(1200 * 1200 * 4, 255);
    picture(pixels);
    const image = await sharp(pixels, { raw: { width: 1200, height: 1200, channels: 4 } })[format]().toBuffer();
    draft.gltf.images.push({ mimeType: `image/${format}`, bufferView: draft.addBytes(new Uint8Array(image)) });
    draft.gltf.textures.push({ source: 0 });
    pbr.baseColorTexture = { index: 0 };
  }
  if (vertexAlpha) {
    const [{ primitives }] = draft.gltf.meshes as { primitives: { attributes: Record<string, number> }[] }[];
    primitives[0].attributes.COLOR_0 = draft.addNumbers(vertexAlpha.flatMap((value) => [1, 1, 1, value]), 4);
  }
  draft.gltf.materials[0] = { pbrMetallicRoughness: pbr, alphaMode: mode };
  const { files } = await prepareModel({ bytes: draft.build(), thumbnail: null, purpose: "prop", fit: DEFAULT_FITS.prop });
  return (["0.glb", "1.glb", "2.glb"] as const).map((name) => readJson(files.get(name)!).materials[0].alphaMode);
}

const SOLID = Array<number>(8).fill(1);
const ONE_CLEAR_VERTEX = [0.4, ...SOLID.slice(1)];
const leaveSolid = () => undefined;

describe("суцільний матеріал, позначений прозорим", () => {
  it.each<[string, Look, string]>([
    ["без картинки", {}, "OPAQUE"],
    ["картинка без альфи", { picture: leaveSolid, format: "jpeg" }, "OPAQUE"],
    ["картинка із суцільною альфою", { picture: leaveSolid }, "OPAQUE"],
    ["суцільні кольори вершин", { vertexAlpha: SOLID }, "OPAQUE"],
    ["скло: альфа кольору 0,3", { alpha: 0.3 }, "BLEND"],
    ["волосся: половина картинки прозора", { picture: (rgba) => rgba.fill(0, 0, rgba.length / 2) }, "BLEND"],
    ["прозорий рівно один піксель", { picture: (rgba) => void (rgba[(700 * 1200 + 333) * 4 + 3] = 254) }, "BLEND"],
    ["прозора одна вершина", { vertexAlpha: ONE_CLEAR_VERTEX }, "BLEND"],
    ["MASK із суцільною картинкою", { mode: "MASK", picture: leaveSolid }, "MASK"],
    ["OPAQUE", { mode: "OPAQUE" }, "OPAQUE"],
  ])("%s → однаково на всіх рівнях", async (_, look, expected) => {
    expect(await readAlphaModes(look)).toEqual([expected, expected, expected]);
  });
});
