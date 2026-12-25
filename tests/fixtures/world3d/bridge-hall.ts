import { buildBridge } from "@/rules/world3d/edit/bridge";
import { applyEdits, type NodeEdits } from "@/rules/world3d/edit/document";
import { buildWall } from "@/rules/world3d/edit/walls";
import { buildMillWorld, MILL_GALLERY_MM } from "@/rules/world3d/templates/mill";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const [X, Z] = [-5900, -6600];
export const BRIDGE_WIDTH_MM = 1300;
const RAIL = { height: 1000, thickness: 100, material: "timber", trim: "none", top: "rail" } as const;
const buildRail = (id: string, z: number, from: number, to: number) => buildWall(id, MILL_GALLERY_MM, [from, z], [to, z], RAIL, { group: "Млин" });

/// Місток через залу млина між двома боками галереї: погріб, зала й місток лежать на одній вертикалі.
export const BRIDGE_EDITS: NodeEdits = {
  put: [
    buildBridge({ from: [X, MILL_GALLERY_MM, -8000], to: [X, MILL_GALLERY_MM, -2400], width: BRIDGE_WIDTH_MM, style: "planks", rise: 0 }, "hall-bridge")!,
    ...[["rail-north", -8050], ["rail-south", -2350]].flatMap(([id, z]) => [buildRail(`${id}-1`, Number(z), -8350, -6650), buildRail(`${id}-2`, Number(z), -5150, -3450)]),
  ],
  remove: ["rail-north", "rail-south"],
};
export const buildBridgeHall = () => applyEdits(buildMillWorld(), BRIDGE_EDITS);

export const standAt = (y: number): Vec3Mm => [X, y, Z];
export const FLOORS = [
  { name: "місток", y: MILL_GALLERY_MM, supportId: "hall-bridge" },
  { name: "зала", y: 0, supportId: "mill-hall" },
  { name: "погріб", y: -3000, supportId: "cellar-floor" },
] as const;
export const GALLERY_SIDE: Vec3Mm = [-8800, MILL_GALLERY_MM, Z];
/// На 10 футів вище за місток: під літуном лишається місце для того, хто на містку стоїть.
export const ABOVE_BRIDGE = standAt(MILL_GALLERY_MM + toMm(10));
