import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { AwsClient } from "aws4fetch";
import type { AssetFile } from "@/rules/world3d/assets/asset-address";

/// source.glb — те, що надіслала людина: він лише для повторної обробки й ніколи не віддається іншим.
export type StoredFile = AssetFile | "source.glb";
export type AssetStore = {
  put(key: string, file: StoredFile, bytes: Uint8Array): Promise<void>;
  get(key: string, file: StoredFile): Promise<Uint8Array | null>;
  has(key: string, file: StoredFile): Promise<boolean>;
  remove(key: string, files: readonly StoredFile[]): Promise<void>;
};
const REQUEST_TIMEOUT_MS = 60_000;

/// Моделі лежать лише в приватному бакеті: публічний бакет картинок віддав би їх повз перевірку прав.
export function findAssetStore(): AssetStore | null {
  const { WORLD_ASSET_DIR, R2_WORLD_BUCKET, R2_MEDIA_ACCOUNT_ID, R2_MEDIA_ACCESS_KEY_ID, R2_MEDIA_SECRET_ACCESS_KEY, NODE_ENV } = process.env;
  if (WORLD_ASSET_DIR) return openFolderStore(WORLD_ASSET_DIR);
  if (R2_WORLD_BUCKET && R2_MEDIA_ACCOUNT_ID && R2_MEDIA_ACCESS_KEY_ID && R2_MEDIA_SECRET_ACCESS_KEY) {
    return openBucketStore(`https://${R2_MEDIA_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_WORLD_BUCKET}`, new AwsClient({ accessKeyId: R2_MEDIA_ACCESS_KEY_ID, secretAccessKey: R2_MEDIA_SECRET_ACCESS_KEY, service: "s3", region: "auto" }));
  }
  return NODE_ENV === "production" ? null : openFolderStore(join(tmpdir(), "world-assets"));
}

function openFolderStore(folder: string): AssetStore {
  const root = resolve(folder);
  const findPath = (key: string, file: StoredFile) => {
    const path = resolve(root, key, file);
    if (!path.startsWith(root + sep)) throw new Error("Шлях моделі поза сховищем");
    return path;
  };
  return {
    async put(key, file, bytes) {
      await mkdir(dirname(findPath(key, file)), { recursive: true });
      await writeFile(findPath(key, file), bytes);
    },
    async get(key, file) {
      try {
        return new Uint8Array(await readFile(findPath(key, file)));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    has: async (key, file) => existsSync(findPath(key, file)),
    remove: (key) => rm(dirname(findPath(key, "source.glb")), { recursive: true, force: true }),
  };
}

function openBucketStore(address: string, client: AwsClient): AssetStore {
  const send = async (method: string, key: string, file: StoredFile, init: RequestInit = {}) => {
    const response = await client.fetch(`${address}/${key}/${file}`, { ...init, method, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok && response.status !== 404) throw new Error(`Сховище моделей: ${method} ${response.status}`);
    return response;
  };
  return {
    async put(key, file, bytes) {
      const response = await send("PUT", key, file, { body: new Blob([bytes.slice()]), headers: { "Content-Length": String(bytes.byteLength) } });
      if (!response.ok) throw new Error(`Сховище моделей: PUT ${response.status}`);
    },
    async get(key, file) {
      const response = await send("GET", key, file);
      return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
    },
    has: async (key, file) => (await send("HEAD", key, file)).ok,
    async remove(key, files) {
      await Promise.all(files.map((file) => send("DELETE", key, file)));
    },
  };
}
