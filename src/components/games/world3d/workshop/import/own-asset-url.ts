import type { AssetFile, AssetVersion } from "@/rules/world3d/assets/asset-address";

/// Файл моделі з власної бібліотеки; у кімнаті адресу дає buildRoomAssetUrl.
export const buildOwnAssetUrl = ({ assetId, version }: AssetVersion, file: AssetFile) => `/api/world-assets/${assetId}/${version}/${file}`;
