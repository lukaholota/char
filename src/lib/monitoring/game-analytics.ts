import type { MapTool } from "@/components/games/use-map-tools";
import type { GameRollVisibility } from "@/rules/game-roll";
import type { SpotlightStyle } from "@/rules/token-conditions";
import type { GameSessionRole } from "@/server/db/game-sessions";
import { capturePostHogEvent } from "./posthog-client";

export type WorldFailure = "offline" | "closed" | "server" | "no_webgl" | "gpu_lost" | "assembly";

type GameEventProperties = {
  game_room_viewed: { role: GameSessionRole; member_count: number; is_archived: boolean; has_pers: boolean };
  game_roll_target_changed: { is_on: boolean };
  game_roll_visibility_changed: { visibility: GameRollVisibility; surface: "room" | "dock" | "popout" | "tray" };
  game_sound_toggled: { is_on: boolean };
  game_damage_auto_toggled: { is_on: boolean };
  game_invite_copied: { member_count: number };
  game_invite_rotated: Record<string, never>;
  game_pers_bound: { has_pers: boolean; option_count: number };
  game_sheet_opened: { surface: "header" | "card" };
  game_journal_opened: { surface: "phone" | "desktop" | "popout" };
  game_roll_dropped: { reason: "rejected" | "expired" };
  game_session_archived: { is_archived: boolean };
  game_session_left: Record<string, never>;
  game_member_removed: Record<string, never>;
  game_map_changed: { has_map: boolean };
  game_scene_created: { source: "upload" | "library" | "blank" | "campaign" | "world" | "flat_scene" | "none" };
  game_uvtt_imported: { walls: number; doors: number; lights: number };
  game_scene_shown: Record<string, never>;
  game_heroes_placed: { hero_count: number; is_party: boolean };
  game_scene_deleted: Record<string, never>;
  game_token_moved: { is_own: boolean; is_on_map: boolean };
  game_creatures_added: { count: number; edition: "2014" | "2024" };
  game_creature_moved: { is_on_map: boolean };
  game_creature_statblock_opened: { is_gm: boolean };
  game_combat_started: { combatant_count: number };
  game_combat_ended: { rounds: number };
  game_combat_turn_advanced: { step: 1 | -1 };
  game_combat_initiative_edited: Record<string, never>;
  game_combatants_added: { added_count: number };
  game_condition_changed: { target: "creature" | "hero"; kind: "toggle" | "exhaustion" | "spotlight"; spotlight_style?: SpotlightStyle | null };
  game_roll_target_set: { surface: "statblock" | "hero_tray" };
  game_hero_damage_taken: Record<string, never>;
  game_damage_undone: Record<string, never>;
  game_damage_confirmed: Record<string, never>;
  game_roll_cancelled: Record<string, never>;
  game_fog_changed: { kind: "cover" | "clear" | "undo" | "area" | "brush" };
  game_area_shown: { shape: "circle" | "cone" | "line" | "square"; is_gm: boolean };
  game_grid_changed: { has_grid: boolean };
  game_object_placed: { is_copy: boolean };
  game_floor_changed: { kind: "add" | "rename" | "remove" | "show" };
  game_floor_plan_added: { fills_map: boolean };
  game_atmosphere_changed: { weather: string; tint: string };
  game_sound_played: { key: string };
  game_ambience_changed: { layer_count: number };
  game_object_hidden_toggled: { is_hidden: boolean };
  game_walls_changed: { kind: "wall" | "room" | "door" | "window" | "move" | "remove" | "clear"; segment_count: number };
  game_terrain_changed: { kind: "room" | "wall" | "stroke" | "erase" | "fill" | "edit" | "copy" | "remove" | "clear"; item_count: number };
  game_door_toggled: { is_open: boolean };
  game_lighting_changed: { lighting: "off" | "bright" | "dim" | "dark" };
  game_light_placed: { preset: string; target: "scene" | "hero" | "creature" };
  game_map_tool_opened: { tool: MapTool };
  game_world_opened: { seconds: number; device: "phone" | "tablet" | "computer"; quality: "ultra" | "high" | "light" | "economy"; after: WorldFailure | null };
  game_world_failed: { reason: WorldFailure; device: "phone" | "tablet" | "computer" };
  game_world_first_action: { seconds: number };
  game_world_first_route: { seconds: number };
  game_world_published: Record<string, never>;
};

/// Без назв кімнат, міток і значень кидків — лише як люди користуються кімнатами.
export function captureGameEvent<Name extends keyof GameEventProperties>(event: Name, properties: GameEventProperties[Name]): void {
  capturePostHogEvent(event, properties);
}
