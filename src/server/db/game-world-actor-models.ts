import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import type { ClipActs } from "@/rules/world3d/assets/clip-acts";
import type { WorldActor } from "@/server/db/game-world-actors";

/// acts є лише в моделі, яка рухається власними рухами з файла.
export type ActorModel = AssetVersion & { acts?: ClipActs };
type StoredVersion = AssetVersion & { isCurrent: boolean; acts: ClipActs | null };
type WornAsset = { assetId: number; version: number | null };

/// Власні моделі учасників світу за їхнім id. Істота лишається на версії, яку призначив майстер, а герой завжди носить чинну: її міняє сам власник. У дикій подобі герой виглядає інакше, а власна картинка майстра приховує модель істоти, як і стандартну.
export async function findActorModels(actors: readonly WorldActor[]): Promise<Map<number, ActorModel>> {
  const wearers = actors.flatMap((actor) => {
    const worn = findWornAsset(actor);
    return worn ? [{ id: actor.id, ...worn }] : [];
  });
  const versions = await listVersions(wearers);
  return new Map(wearers.flatMap(({ id, assetId, version }) => {
    const stored = versions.find((known) => known.assetId === assetId && (version === null ? known.isCurrent : known.version === version));
    return stored ? [[id, { assetId, version: stored.version, ...(stored.acts ? { acts: stored.acts } : {}) }] as const] : [];
  }));
}

function findWornAsset({ row: { creature, member, assetId, assetVersion } }: WorldActor): WornAsset | null {
  if (creature) return assetId === null || creature.customImageKey !== null ? null : { assetId, version: assetVersion };
  const worn = member?.pers?.wildshapes.length ? null : member?.pers?.appearance?.assetId;
  return worn ? { assetId: worn, version: null } : null;
}

/// Звіт моделі великий, а потрібне з нього одне поле.
async function listVersions(worn: readonly WornAsset[]): Promise<StoredVersion[]> {
  if (!worn.length) return [];
  return prisma.$queryRaw<StoredVersion[]>`
    SELECT world_asset_id AS "assetId", v.version, v.version = a.current_version AS "isCurrent", CASE WHEN v.report->>'rig' = 'file' THEN v.report->'acts' END AS acts
    FROM world_asset a JOIN world_asset_version v USING (world_asset_id)
    WHERE world_asset_id IN (${Prisma.join(worn.map(({ assetId }) => assetId))}) AND v.version IN (a.current_version, ${Prisma.join(worn.map(({ version }) => version ?? 0))})`;
}
