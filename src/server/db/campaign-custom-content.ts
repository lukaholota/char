import { Prisma, type Ability, type RestType, type SkillProficiencyType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MAX_CAMPAIGN_FEATURES, MAX_CAMPAIGN_SKILLS, findCampaignCopyChanges, findUsesRemainingAfterEdit, type CustomFeatureInput, type CustomSkillInput } from "@/rules/pers-custom-content";
import { REMOVED_CAMPAIGN_FEATURE_KIND, REMOVED_CAMPAIGN_SKILL_KIND } from "@/rules/sheet-feature-overrides";
import type { CustomSaveFailure } from "./pers-custom-content";

export const CAMPAIGN_SKILL_SELECT = { id: true, name: true, ability: true, proficiencyType: true, bonus: true } satisfies Prisma.GameSessionCustomSkillSelect;
export const CAMPAIGN_FEATURE_SELECT = { id: true, name: true, description: true, rollFormula: true, usesMax: true, restoredOn: true } satisfies Prisma.GameSessionCustomFeatureSelect;
export type CampaignSkillView = Prisma.GameSessionCustomSkillGetPayload<{ select: typeof CAMPAIGN_SKILL_SELECT }>;
export type CampaignFeatureView = Prisma.GameSessionCustomFeatureGetPayload<{ select: typeof CAMPAIGN_FEATURE_SELECT }>;

export async function saveCampaignSkill(sessionId: number, skillId: number | null, input: CustomSkillInput): Promise<CustomSaveFailure | null> {
  const data = { name: input.name, ability: input.ability as Ability, proficiencyType: input.proficiencyType as SkillProficiencyType, bonus: input.bonus };
  try {
    if (skillId === null) {
      if ((await prisma.gameSessionCustomSkill.count({ where: { gameSessionId: sessionId } })) >= MAX_CAMPAIGN_SKILLS) return { success: false, error: `Можна додати до ${MAX_CAMPAIGN_SKILLS} навичок.` };
      await prisma.gameSessionCustomSkill.create({ data: { ...data, gameSessionId: sessionId } });
    } else {
      const previous = await prisma.gameSessionCustomSkill.findFirst({ where: { id: skillId, gameSessionId: sessionId }, select: SKILL_COPY_FIELDS });
      if (!previous) return { success: false, error: "Навичку не знайдено." };
      await prisma.gameSessionCustomSkill.update({ where: { id: skillId }, data });
      await copySkillEditToHeroes(skillId, previous, data);
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { success: false, error: "Навичка з такою назвою вже є." };
    throw error;
  }
  await syncCampaignCopies(sessionId);
  return null;
}

export async function saveCampaignFeature(sessionId: number, featureId: number | null, input: CustomFeatureInput): Promise<CustomSaveFailure | null> {
  const data = { ...input, restoredOn: input.restoredOn as RestType | null };
  if (featureId === null) {
    if ((await prisma.gameSessionCustomFeature.count({ where: { gameSessionId: sessionId } })) >= MAX_CAMPAIGN_FEATURES) return { success: false, error: `Можна додати до ${MAX_CAMPAIGN_FEATURES} здібностей.` };
    await prisma.gameSessionCustomFeature.create({ data: { ...data, gameSessionId: sessionId } });
  } else {
    const previous = await prisma.gameSessionCustomFeature.findFirst({ where: { id: featureId, gameSessionId: sessionId }, select: FEATURE_COPY_FIELDS });
    if (!previous) return { success: false, error: "Здібність не знайдено." };
    await prisma.gameSessionCustomFeature.update({ where: { id: featureId }, data });
    await copyFeatureEditToHeroes(featureId, previous, data);
  }
  await syncCampaignCopies(sessionId);
  return null;
}

export async function deleteCampaignSkill(sessionId: number, skillId: number): Promise<void> {
  if (!(await prisma.gameSessionCustomSkill.deleteMany({ where: { id: skillId, gameSessionId: sessionId } })).count) return;
  await prisma.persFeatureDescription.deleteMany({ where: { kind: REMOVED_CAMPAIGN_SKILL_KIND, refId: skillId } });
}

export async function deleteCampaignFeature(sessionId: number, featureId: number): Promise<void> {
  if (!(await prisma.gameSessionCustomFeature.deleteMany({ where: { id: featureId, gameSessionId: sessionId } })).count) return;
  await prisma.persFeatureDescription.deleteMany({ where: { kind: REMOVED_CAMPAIGN_FEATURE_KIND, refId: featureId } });
}

const SKILL_COPY_FIELDS = { name: true, ability: true, proficiencyType: true, bonus: true } satisfies Prisma.PersCustomSkillSelect;
const FEATURE_COPY_FIELDS = { name: true, description: true, rollFormula: true, usesMax: true, restoredOn: true } satisfies Prisma.PersCustomFeatureSelect;
type SkillCopyFields = Prisma.PersCustomSkillGetPayload<{ select: typeof SKILL_COPY_FIELDS }>;
type FeatureCopyFields = Prisma.PersCustomFeatureGetPayload<{ select: typeof FEATURE_COPY_FIELDS }>;

/// Власна навичка героя з тією ж назвою лишається, копія кампанії тоді не перейменовується.
async function copySkillEditToHeroes(skillId: number, previous: SkillCopyFields, next: SkillCopyFields) {
  const copies = await prisma.persCustomSkill.findMany({ where: { campaignSkillId: skillId }, select: { id: true, persId: true, ...SKILL_COPY_FIELDS } });
  for (const copy of copies) {
    const changes = findCampaignCopyChanges(previous, next, copy);
    if (changes.name !== undefined && (await prisma.persCustomSkill.count({ where: { persId: copy.persId, name: changes.name, id: { not: copy.id } } }))) delete changes.name;
    if (Object.keys(changes).length) await prisma.persCustomSkill.update({ where: { id: copy.id }, data: changes });
  }
}

async function copyFeatureEditToHeroes(featureId: number, previous: FeatureCopyFields, next: FeatureCopyFields) {
  const copies = await prisma.persCustomFeature.findMany({ where: { campaignFeatureId: featureId }, select: { id: true, usesRemaining: true, ...FEATURE_COPY_FIELDS } });
  for (const copy of copies) {
    const changes = findCampaignCopyChanges(previous, next, copy);
    if (!Object.keys(changes).length) continue;
    const usesRemaining = changes.usesMax === undefined ? {} : { usesRemaining: findUsesRemainingAfterEdit(copy, changes.usesMax) };
    await prisma.persCustomFeature.update({ where: { id: copy.id }, data: { ...changes, ...usesRemaining } });
  }
}

/// Герої активної кампанії мають копії всіх її навичок і здібностей, крім тих, що гравець видалив; герой, що пішов, або архів — без них.
export async function syncCampaignCopies(sessionId: number): Promise<void> {
  await prisma.$transaction([
    prisma.$executeRaw`
      DELETE FROM public.pers_feature_description r
      WHERE ((r.kind = ${REMOVED_CAMPAIGN_SKILL_KIND} AND r.ref_id IN (SELECT game_session_custom_skill_id FROM public.game_session_custom_skill WHERE game_session_id = ${sessionId}))
          OR (r.kind = ${REMOVED_CAMPAIGN_FEATURE_KIND} AND r.ref_id IN (SELECT game_session_custom_feature_id FROM public.game_session_custom_feature WHERE game_session_id = ${sessionId})))
        AND r.pers_id NOT IN (SELECT pers_id FROM public.game_session_member WHERE game_session_id = ${sessionId} AND pers_id IS NOT NULL)`,
    prisma.$executeRaw`
      DELETE FROM public.pers_custom_skill copy USING public.game_session_custom_skill t
      WHERE copy.campaign_skill_id = t.game_session_custom_skill_id AND t.game_session_id = ${sessionId}
        AND copy.pers_id NOT IN (SELECT pers_id FROM public.game_session_member m JOIN public.game_session s USING (game_session_id) WHERE m.game_session_id = ${sessionId} AND m.pers_id IS NOT NULL AND s.archived_at IS NULL)`,
    prisma.$executeRaw`
      DELETE FROM public.pers_custom_feature copy USING public.game_session_custom_feature t
      WHERE copy.campaign_feature_id = t.game_session_custom_feature_id AND t.game_session_id = ${sessionId}
        AND copy.pers_id NOT IN (SELECT pers_id FROM public.game_session_member m JOIN public.game_session s USING (game_session_id) WHERE m.game_session_id = ${sessionId} AND m.pers_id IS NOT NULL AND s.archived_at IS NULL)`,
    prisma.$executeRaw`
      INSERT INTO public.pers_custom_skill (pers_id, name, ability, proficiency_type, bonus, campaign_skill_id)
      SELECT m.pers_id, t.name, t.ability, t.proficiency_type, t.bonus, t.game_session_custom_skill_id
      FROM public.game_session_custom_skill t
      JOIN public.game_session s ON s.game_session_id = t.game_session_id AND s.archived_at IS NULL
      JOIN public.game_session_member m ON m.game_session_id = t.game_session_id AND m.pers_id IS NOT NULL
      WHERE t.game_session_id = ${sessionId}
        AND NOT EXISTS (SELECT 1 FROM public.pers_feature_description r WHERE r.pers_id = m.pers_id AND r.kind = ${REMOVED_CAMPAIGN_SKILL_KIND} AND r.ref_id = t.game_session_custom_skill_id)
      ON CONFLICT DO NOTHING`,
    prisma.$executeRaw`
      INSERT INTO public.pers_custom_feature (pers_id, name, description, roll_formula, uses_max, uses_remaining, restored_on, campaign_feature_id)
      SELECT m.pers_id, t.name, t.description, t.roll_formula, t.uses_max, t.uses_max, t.restored_on, t.game_session_custom_feature_id
      FROM public.game_session_custom_feature t
      JOIN public.game_session s ON s.game_session_id = t.game_session_id AND s.archived_at IS NULL
      JOIN public.game_session_member m ON m.game_session_id = t.game_session_id AND m.pers_id IS NOT NULL
      WHERE t.game_session_id = ${sessionId}
        AND NOT EXISTS (SELECT 1 FROM public.pers_feature_description r WHERE r.pers_id = m.pers_id AND r.kind = ${REMOVED_CAMPAIGN_FEATURE_KIND} AND r.ref_id = t.game_session_custom_feature_id)
      ON CONFLICT DO NOTHING`,
  ]);
}
