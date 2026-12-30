import { Box, Boxes, ToyBrick, BrickWall, DoorOpen, Droplets, Flag, House, LampFloor, Layers2, Mountain, Package, Paintbrush, Pickaxe, Ruler, Shovel, Stamp, TrendingUp, Trees, Waypoints, createLucideIcon, type LucideIcon } from "lucide-react";
import type { WorldNodeKind } from "@/rules/world3d/nodes";
import type { ToolId } from "../editor-store";

const RoomIcon = createLucideIcon("room", [["path", { d: "M9 20H4V4h16v16", key: "walls" }], ["path", { d: "M9 20v-7a7 7 0 0 1 7 7", key: "leaf" }], ["path", { d: "M20 20h-4", key: "sill" }]]);
const WindowIcon = createLucideIcon("window", [["rect", { x: "5", y: "3", width: "14", height: "16", rx: "1", key: "frame" }], ["path", { d: "M12 3v16M5 11h14M3 21h18", key: "panes" }]]);
const RoofIcon = createLucideIcon("roof", [["path", { d: "M12 4 2 13l2 2.6L12 8.5l8 7.1L22 13Z", key: "slopes" }], ["path", { d: "M6 17.5V21M18 17.5V21", key: "walls" }]]);

/// Із чого складають дім: ці кнопки більші за решту й стоять першими.
export const MAIN_TOOLS: readonly { id: ToolId; label: string; icon: LucideIcon; preset?: "door" | "window" }[] = [
  { id: "room", label: "Кімната", icon: RoomIcon },
  { id: "wall", label: "Стіна", icon: BrickWall },
  { id: "opening", label: "Двері", icon: DoorOpen, preset: "door" },
  { id: "opening", label: "Вікно", icon: WindowIcon, preset: "window" },
  { id: "roof", label: "Дах", icon: RoofIcon },
];

/// Риска відділяє групи; у кожній парне число кнопок, бо стоять вони у дві колонки.
export const OTHER_TOOLS: readonly { id: ToolId; label: string; icon: LucideIcon; startsGroup?: boolean }[] = [
  { id: "building", label: "Будівля", icon: House, startsGroup: true },
  { id: "slab", label: "Підлога", icon: Layers2 },
  { id: "stairs", label: "Сходи", icon: TrendingUp },
  { id: "bridge", label: "Міст", icon: Waypoints },
  { id: "block", label: "Блок", icon: ToyBrick },
  { id: "measure", label: "Лінійка", icon: Ruler },
  { id: "terrain", label: "Рельєф", icon: Mountain, startsGroup: true },
  { id: "paint", label: "Ґрунт", icon: Paintbrush },
  { id: "water", label: "Рідина", icon: Droplets },
  { id: "cut", label: "Виїмка", icon: Shovel },
  { id: "cave", label: "Печера", icon: Pickaxe },
  { id: "plants", label: "Рослини", icon: Trees },
  { id: "prop", label: "Речі", icon: Package, startsGroup: true },
  { id: "light", label: "Світло", icon: LampFloor },
  { id: "zone", label: "Зони", icon: Flag },
  { id: "stamp", label: "Заготовки", icon: Stamp },
];

export const KIND_ICONS: Record<WorldNodeKind, LucideIcon> = {
  terrain: Mountain, hollow: Pickaxe, cut: Shovel, water: Droplets, slab: Layers2, wall: BrickWall, stairs: TrendingUp, ladder: TrendingUp, roof: House, bridge: Waypoints,
  block: ToyBrick, hatch: DoorOpen, prop: Package, light: LampFloor, zone: Flag, asset: Boxes,
};
export const GROUP_ICON = Box;
