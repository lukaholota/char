import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, Texture, UnsignedByteType } from "three";

/// Карти зберігають числа, а не кольори: браузер не має перераховувати їх за профілем.
async function readImage(url: string, signal?: AbortSignal): Promise<ImageBitmap> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Не вдалося завантажити ${url}: ${response.status}`);
  return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "none" });
}

/// Кожен файл — стрічка з `perFile` шарів. Масив займає одне місце з шістнадцяти: решту забирають тіні ламп.
export async function loadTextureLayers(urls: readonly string[], perFile = 1, signal?: AbortSignal): Promise<DataArrayTexture> {
  const images = await Promise.all(urls.map((url) => readImage(url, signal)));
  const { width } = images[0];
  const height = images[0].height / perFile;
  const layerSize = width * height * 4;
  const pixels = new Uint8Array(layerSize * images.length * perFile);
  const pen = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  if (!pen) throw new Error("Браузер не дав прочитати текстури");
  for (const [at, image] of images.entries()) {
    for (let layer = 0; layer < perFile; layer += 1) {
      pen.drawImage(image, 0, -layer * height);
      pixels.set(pen.getImageData(0, 0, width, height).data, (at * perFile + layer) * layerSize);
      // Повні карти доходять уже під час гри: між шарами кадр має встигнути намалюватися.
      await new Promise((next) => setTimeout(next));
    }
    image.close();
  }
  const texture = new DataArrayTexture(pixels, width, height, images.length * perFile);
  return Object.assign(texture, { format: RGBAFormat, type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true, onUpdate: dropPixels });
}

/// Після заливки карта живе у відеопам'яті; втрата контексту збирає сцену з новими картами, тож копія не потрібна.
function dropPixels(texture: DataArrayTexture) {
  texture.image.data = null;
}

export const loadClothLayers = async (url: string, layers: number, signal?: AbortSignal) => Object.assign(await loadTextureLayers([url], layers, signal), { wrapS: RepeatWrapping, wrapT: RepeatWrapping });

export async function loadGrain(root: string, signal?: AbortSignal): Promise<Texture> {
  const texture = new Texture(await readImage(`${root}/skin-grain.webp`, signal));
  return Object.assign(texture, { flipY: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8, wrapS: RepeatWrapping, wrapT: RepeatWrapping, needsUpdate: true });
}

/// Фарба, шорсткість і рельєф шкіри тіла, тоді кистей; size обирає легший набір.
export const loadSkinMaps = (root: string, size = "", signal?: AbortSignal) => loadTextureLayers(["body", "hand"].flatMap((part) => ["tone", "finish", "normal"].map((name) => `${root}/skin-${part}-${name}${size}.webp`)), 1, signal);

/// Пʼять карт голови: фарба, шорсткість, рельєф, форма, зморшки.
export const loadHeadMaps = (path: string, size = "", signal?: AbortSignal) => loadTextureLayers(["tint", "finish", "normal", "form", "age"].map((name) => `${path}-${name}${size}.webp`), 1, signal);
