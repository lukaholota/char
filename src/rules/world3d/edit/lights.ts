import type { LightNode, PropNode, WorldNode } from "../nodes";
import { findOwnLights } from "../prop-lights";
import { tiltPoint, untiltPoint } from "../tilt";
import { placeLocal, rotateFlat, roundVec, type Vec3Mm } from "../units";
import type { NodeEdits } from "./document";
import { cleanYaw, setNodeField } from "./transform";

const SHARED_FIELDS = ["group", "level", "isSecret"] as const;
const isFreeLight = (node: WorldNode): node is LightNode => node.kind === "light" && !node.isLocked;

/// Свічник копіюють разом із його світлом, навіть якщо вибрали лише свічник.
export function addOwnLights(nodes: readonly WorldNode[], chosen: readonly WorldNode[]): WorldNode[] {
  const lights = nodes.filter(({ kind }) => kind === "light");
  return [...new Set([...chosen, ...chosen.flatMap((node) => (node.kind === "prop" ? findOwnLights(node, lights) : []))])];
}

/// Предмет пересунули, повернули, збільшили чи прибрали — його світло йде за ним у тій самій правці.
export function followLights(nodes: readonly WorldNode[], edits: NodeEdits): NodeEdits {
  const touched = new Set([...(edits.put ?? []).map(({ id }) => id), ...(edits.remove ?? [])]);
  const lights = nodes.filter(isFreeLight).filter(({ id }) => !touched.has(id));
  if (!lights.length) return edits;
  const props = new Map(nodes.flatMap((node) => (node.kind === "prop" && touched.has(node.id) ? [[node.id, node] as const] : [])));
  const carried = (edits.put ?? []).flatMap((after) => {
    const before = props.get(after.id);
    return before && after.kind === "prop" ? findOwnLights(before, lights).map((light) => carryLight(light, before, after)) : [];
  });
  const removed = (edits.remove ?? []).flatMap((id) => {
    const prop = props.get(id);
    return prop ? findOwnLights(prop, lights).map((light) => light.id) : [];
  });
  return carried.length || removed.length ? { ...edits, put: [...(edits.put ?? []), ...carried], remove: [...(edits.remove ?? []), ...removed] } : edits;
}

function carryTilted(at: Vec3Mm, before: PropNode, after: PropNode): Vec3Mm {
  const { x, z } = rotateFlat(at[0] - before.at[0], at[2] - before.at[2], -before.yaw);
  const factor = after.scale / before.scale;
  const [side, up, along] = tiltPoint(after.tilt, untiltPoint(before.tilt, [x, at[1] - before.at[1], z]));
  return placeLocal(after.at, after.yaw, [side * factor, up * factor, along * factor]);
}

function carryLight(light: LightNode, before: PropNode, after: PropNode): WorldNode {
  const turn = after.yaw - before.yaw;
  const factor = after.scale / before.scale;
  const { x, z } = rotateFlat((light.at[0] - before.at[0]) * factor, (light.at[2] - before.at[2]) * factor, turn);
  const at: Vec3Mm = before.tilt || after.tilt ? carryTilted(light.at, before, after) : [after.at[0] + x, after.at[1] + (light.at[1] - before.at[1]) * factor, after.at[2] + z];
  const moved: WorldNode = { ...light, at: roundVec(at), yaw: cleanYaw(light.yaw + turn) };
  return SHARED_FIELDS.reduce<WorldNode>((node, field) => (before[field] === after[field] ? node : setNodeField(node, field, after[field] ?? "")), moved);
}
