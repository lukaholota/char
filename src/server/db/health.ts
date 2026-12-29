import { prisma } from "@/lib/prisma";

export async function isDatabaseReachable(): Promise<boolean> {
  try {
    // По таблиці з кожного файлу SQL 3D-світу й нові стовпці старих таблиць: без них падають кімнати й аркуші, тож контейнер не має отримати гравців.
    await prisma.$queryRaw`
      SELECT 'game_world'::regclass::text, 'world_asset'::regclass::text, 'game_world_loot'::regclass::text, 'game_world_zone'::regclass::text, 'game_world_save'::regclass::text,
        pers_effect.spell_choice, creature.elevation_feet, hero.elevation_feet, room.sound_tracks, room.combat_scene_id, object.height_feet, light.sun
      FROM pers_effect, game_map_creature creature, game_scene_hero_token hero, game_session room, game_scene_object object, game_scene_light light
      LIMIT 0`;
    return true;
  } catch {
    return false;
  }
}
