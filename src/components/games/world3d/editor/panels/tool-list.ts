import { Box, BoxSelect, Boxes, ToyBrick, BrickWall, DoorOpen, Droplets, Flag, House, LampFloor, Layers2, MousePointer2, Mountain, Package, Paintbrush, Pickaxe, Ruler, Shovel, Stamp, TrendingUp, Trees, Waypoints, type LucideIcon } from "lucide-react";
import type { WorldNodeKind } from "@/rules/world3d/nodes";
import type { ToolId } from "../editor-store";

/// Порядок — як будують: спершу стіни, далі земля, потім обставляють. Риска відділяє групи.
export const TOOLS: readonly { id: ToolId; label: string; icon: LucideIcon; startsGroup?: boolean }[] = [
  { id: "select", label: "Вибір", icon: MousePointer2 },
  { id: "room", label: "Кімната", icon: BoxSelect, startsGroup: true },
  { id: "wall", label: "Стіна", icon: BrickWall },
  { id: "opening", label: "Двері", icon: DoorOpen },
  { id: "building", label: "Будівля", icon: House },
  { id: "slab", label: "Підлога", icon: Layers2 },
  { id: "stairs", label: "Сходи", icon: TrendingUp },
  { id: "bridge", label: "Міст", icon: Waypoints },
  { id: "block", label: "Блок", icon: ToyBrick },
  { id: "terrain", label: "Рельєф", icon: Mountain, startsGroup: true },
  { id: "paint", label: "Ґрунт", icon: Paintbrush },
  { id: "water", label: "Вода", icon: Droplets },
  { id: "cut", label: "Виїмка", icon: Shovel },
  { id: "cave", label: "Печера", icon: Pickaxe },
  { id: "plants", label: "Рослини", icon: Trees },
  { id: "prop", label: "Речі", icon: Package, startsGroup: true },
  { id: "light", label: "Світло", icon: LampFloor },
  { id: "zone", label: "Зони", icon: Flag },
  { id: "stamp", label: "Заготовки", icon: Stamp },
  { id: "measure", label: "Лінійка", icon: Ruler },
];

export const KIND_ICONS: Record<WorldNodeKind, LucideIcon> = {
  terrain: Mountain, cut: Shovel, water: Droplets, slab: Layers2, wall: BrickWall, stairs: TrendingUp, ladder: TrendingUp, roof: House, bridge: Waypoints,
  block: ToyBrick, hatch: DoorOpen, prop: Package, light: LampFloor, zone: Flag, asset: Boxes,
};
export const GROUP_ICON = Box;
