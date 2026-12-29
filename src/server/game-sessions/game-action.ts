import { AREA_LIMITS } from "@/rules/game-areas";
import { DRAWING_LIMITS } from "@/rules/game-drawings";
import { MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import { LIGHT_LIMITS } from "@/rules/game-lighting";
import { FLOOR_LIMITS } from "@/rules/game-floors";
import { OBJECT_LIMITS } from "@/rules/game-objects";
import { GAME_SCENE_LIMITS } from "@/rules/game-scenes";
import { findCurrentUserId } from "@/server/db/current-user";
import { GAME_SESSION_LIMITS, type GameSessionFailure, type GameSessionResult } from "@/server/db/game-sessions";

export type ActionResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

export const FAILURE_MESSAGES: Record<GameSessionFailure | "signed_out" | "too_fast", string> = {
  signed_out: "Увійдіть, щоб грати в кампаніях",
  too_fast: "Забагато рухів — зачекайте кілька секунд",
  not_found: "Кампанію не знайдено або посилання вже не діє",
  forbidden: "Це може зробити лише майстер",
  archived: "Кампанію заархівовано",
  full: "У кампанії вже максимум гравців",
  too_many: "Забагато активних кампаній — заархівуйте стару",
  bad_name: "Назва має містити від 1 до 80 символів",
  bad_pers: "Цього персонажа не можна привʼязати",
  hero_limit: `Не більше ${GAME_SESSION_LIMITS.heroesPerMember} героїв на гравця`,
  bad_image: "Не вдалося завантажити мапу — спробуйте іншу картинку",
  copy_failed: "Не вдалося скопіювати картинки — спробуйте ще раз",
  bad_party: "Цієї партії вже немає",
  party_limit: `Не більше ${GAME_SESSION_LIMITS.parties} партій у кампанії`,
  no_map: "Мапи вже немає або токен без персонажа",
  bad_scene: "Цієї сцени вже немає",
  no_worlds: "3D-світи поки відкриті не всім майстрам",
  no_flat_source: "2D-сцени, з якої створено цю, вже немає",
  bad_world_size: "Мапа замала або завелика для 3D — перевірте її ширину",
  world_too_big: "На сцені забагато стін для 3D — приберіть зайві",
  bad_scene_name: `Назва сцени — від 1 до ${GAME_SCENE_LIMITS.name} символів`,
  scene_limit: `У кампанії вже ${GAME_SCENE_LIMITS.perRoom} сцен — видаліть непотрібну`,
  scene_in_combat: "Спершу завершіть бій",
  scene_active: "Гравці зараз бачать цю сцену — спершу покажіть їм іншу",
  scene_changed: "Сцену змінено — токен не переміщено",
  bad_creature: "Цієї істоти немає в бестіарії",
  creature_limit: `На мапі вже ${MAP_CREATURE_LIMITS.perScene} істот — приберіть зайвих`,
  creature_gone: "Цієї істоти вже немає на сцені",
  no_hit_points: "У цієї істоти хіти не задано — спершу задайте максимум",
  combat_active: "Бій уже триває",
  no_combat: "Бій уже завершено",
  no_combatants: "У бою немає кого ставити в чергу: додайте героїв або виставте істот на мапу",
  combatant_gone: "Цього учасника вже немає в бою",
  turn_moved: "Хід уже перейшов далі",
  bad_target: "Цілі вже немає на сцені — оберіть іншу",
  already_undone: "Цю шкоду вже скасовано",
  already_cancelled: "Цей кидок уже скасовано",
  already_confirmed: "Цю шкоду вже нанесено або відхилено",
  bad_damage: "Шкоду змінено — відкрийте її ще раз",
  bad_grid: "Не вдалося зберегти сітку",
  bad_fog: "Не вдалося змінити туман",
  fog_limit: "Забагато ділянок туману — сховайте все й відкрийте заново",
  bad_area: "Не вдалося показати область",
  area_limit: `На сцені вже ${AREA_LIMITS.perScene} областей — приберіть зайві`,
  area_gone: "Цю область уже прибрали",
  bad_drawing: "Не вдалося зберегти малюнок",
  drawing_limit: `На сцені вже ${DRAWING_LIMITS.perScene} ліній — зітріть зайві`,
  drawing_gone: "Цей малюнок уже стерли",
  token_image_gone: "Цього зображення вже немає в бібліотеці",
  bad_object: "Не вдалося зберегти обʼєкт",
  object_limit: `На сцені вже ${OBJECT_LIMITS.perScene} обʼєктів — приберіть зайві`,
  object_gone: "Цього обʼєкта вже немає на мапі",
  bad_wall: "Не вдалося зберегти стіну",
  bad_terrain: "Не вдалося зберегти місцевість",
  terrain_limit: "Забагато намальованого на сцені — приберіть зайве",
  wall_limit: "Забагато стін на сцені — приберіть зайві",
  wall_gone: "Цих дверей уже немає на мапі",
  door_locked: "Двері замкнені — відімкнути може лише майстер",
  bad_light: "Не вдалося зберегти світло",
  light_limit: `На сцені вже ${LIGHT_LIMITS.perScene} джерел світла — приберіть зайві`,
  light_gone: "Цього джерела світла вже немає на мапі",
  bad_atmosphere: "Не вдалося змінити погоду чи освітлення",
  bad_ambience: "Не вдалося змінити фонові звуки",
  sound_gone: "Цього звуку вже немає в бібліотеці",
  bad_floor: "Цього поверху вже немає",
  floor_limit: `На сцені вже ${FLOOR_LIMITS.floors} поверхів — приберіть зайвий`,
};

export type UserActionResult<T> = GameSessionResult<T> | { ok: false; error: "too_fast" };

function toActionResult<T>(result: UserActionResult<T>): ActionResult<T> {
  return result.ok ? result : { ok: false, error: FAILURE_MESSAGES[result.error] };
}

export async function runAsUser<T>(action: (userId: number) => Promise<UserActionResult<T>>): Promise<ActionResult<T>> {
  const userId = await findCurrentUserId();
  if (userId === null) return { ok: false, error: FAILURE_MESSAGES.signed_out };
  return toActionResult(await action(userId));
}

export const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
export const rejectBadInput = { ok: false as const, error: "not_found" as const };

export const tooFast = { ok: false as const, error: "too_fast" as const };
