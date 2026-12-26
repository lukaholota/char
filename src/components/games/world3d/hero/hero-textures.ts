import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, Texture, UnsignedByteType } from "three";

/// Карти зберігають числа, а не кольори: браузер не має перераховувати їх за профілем.
async function readImage(url: string, signal?: AbortSignal): Promise<ImageBitmap> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Не вдалося завантажити ${url}: ${response.status}`);
  return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "none" });
}

/// Кожен файл — стрічка з `perFile` шарів. most — найбільша ширина шару: ширші зменшуються ще до відеопамʼяті.
export async function loadTextureLayers(urls: readonly string[], perFile = 1, signal?: AbortSignal, most?: number): Promise<DataArrayTexture> {
  const images = await Promise.all(urls.map((url) => readImage(url, signal)));
  const texture = await stackLayers(images, perFile, most);
  images.forEach((image) => image.close());
  return texture;
}

/// Масив займає одне місце з шістнадцяти: решту забирають тіні ламп. Розмір шару задає перше зображення.
async function stackLayers(images: readonly ImageBitmap[], perFile = 1, most = Infinity): Promise<DataArrayTexture> {
  const width = Math.min(images[0].width, most);
  const height = (images[0].height * width) / images[0].width / perFile;
  const layerSize = width * height * 4;
  const pixels = new Uint8Array(layerSize * images.length * perFile);
  const pen = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  if (!pen) throw new Error("Браузер не дав прочитати текстури");
  pen.imageSmoothingQuality = "high";
  for (const [at, image] of images.entries()) {
    for (let layer = 0; layer < perFile; layer += 1) {
      const tall = image.height / perFile;
      pen.drawImage(image, 0, layer * tall, image.width, tall, 0, 0, width, height);
      pixels.set(pen.getImageData(0, 0, width, height).data, (at * perFile + layer) * layerSize);
      // Повні карти доходять уже під час гри: між шарами кадр має встигнути намалюватися.
      await new Promise((next) => setTimeout(next));
    }
  }
  const texture = new DataArrayTexture(pixels, width, height, images.length * perFile);
  return Object.assign(texture, { format: RGBAFormat, type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true, onUpdate: dropPixels });
}

/// Після заливки карта живе у відеопам'яті; втрата контексту збирає сцену з новими картами, тож копія не потрібна.
function dropPixels(texture: DataArrayTexture) {
  texture.image.data = null;
}

export const loadClothLayers = async (url: string, layers: number, signal?: AbortSignal, most?: number) => Object.assign(await loadTextureLayers([url], layers, signal, most), { wrapS: RepeatWrapping, wrapT: RepeatWrapping });

export async function loadGrain(root: string, signal?: AbortSignal): Promise<Texture<ImageBitmap>> {
  const texture = new Texture(await readImage(`${root}/skin-grain.webp`, signal));
  return Object.assign(texture, { flipY: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8, wrapS: RepeatWrapping, wrapT: RepeatWrapping, needsUpdate: true });
}

/// Фарба, шорсткість і рельєф шкіри тіла, тоді кистей; size обирає легший набір.
export const loadSkinMaps = (root: string, size = "", most?: number) => loadTextureLayers(["body", "hand"].flatMap((part) => ["tone", "finish", "normal"].map((name) => `${root}/skin-${part}-${name}${size}.webp`)), 1, undefined, most);

/// Власне в кожної голови: рельєф і форма.
export const loadHeadShape = (root: string, head: string, size = "", most?: number) => loadTextureLayers(["normal", "form"].map((name) => `${root}/head/${head}-${name}${size}.webp`), 1, undefined, most);

/// Спільне для всіх голів: фарба, шорсткість, зморшки й дрібне зерно, що повторюється.
export async function loadHeadTone(root: string, size: string, grain: Promise<Texture<ImageBitmap>>, most?: number) {
  const [{ image }, ...images] = await Promise.all([grain, ...["tint", "finish", "age"].map((name) => readImage(`${root}/head/human-${name}${size}.webp`))]);
  const texture = await stackLayers([...images, image], 1, most);
  images.forEach((each) => each.close());
  return Object.assign(texture, { wrapS: RepeatWrapping, wrapT: RepeatWrapping });
}
