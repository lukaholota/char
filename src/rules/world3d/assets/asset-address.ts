import type { AssetLevel } from "./limits";

/// Єдине місце, де складається адреса моделі: клієнт, редактор і сервер беруть її звідси.
export type AssetVersion = { assetId: number; version: number };
export type AssetFile = `${AssetLevel}.glb` | "thumb.webp";
export const ASSET_LEVEL_NUMBERS: readonly AssetLevel[] = [0, 1, 2];
/// Що вміє файл рівня: завантажувачеві потрібен MeshoptDecoder.
export const ASSET_EXTENSIONS = ["EXT_meshopt_compression", "KHR_mesh_quantization", "EXT_texture_webp"] as const;
export const ASSET_FILE_TYPES: Record<AssetFile, string> = { "0.glb": "model/gltf-binary", "1.glb": "model/gltf-binary", "2.glb": "model/gltf-binary", "thumb.webp": "image/webp" };

export const buildLevelFile = (level: AssetLevel): AssetFile => `${level}.glb`;
export const isAssetFile = (name: string): name is AssetFile => Object.hasOwn(ASSET_FILE_TYPES, name);
/// Модель, поставлена в кімнаті: дістане лише той, кому вона видна.
export const buildRoomAssetUrl = (sessionId: number, sceneId: number, { assetId, version }: AssetVersion, file: AssetFile) =>
  `/api/game-sessions/${sessionId}/scenes/${sceneId}/world/assets/${assetId}/${version}/${file}`;
