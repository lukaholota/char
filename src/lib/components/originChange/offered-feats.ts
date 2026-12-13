import type { FeatPrisma } from "@/lib/types/model-types";
import type { OriginChangePers } from "@/server/db/origin-change-pers";

export function listOfferedFeats<Feat extends Pick<FeatPrisma, "featId" | "isRepeatable">>(feats: readonly Feat[], keptFeatIds: readonly number[]): Feat[] {
  return feats.filter((feat) => feat.isRepeatable || !keptFeatIds.includes(feat.featId));
}

export function listExpertises(pers: OriginChangePers): string[] {
  return pers.skills.filter((skill) => skill.proficiencyType === "EXPERTISE").map((skill) => skill.name);
}
