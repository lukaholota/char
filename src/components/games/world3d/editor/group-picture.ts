import { Matrix4 } from "three";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { isPropModel } from "@/rules/world3d/props";
import { toRadians } from "@/rules/world3d/units";
import { drawRoof, findRoofSite } from "../build-roofs";
import { drawWall, M } from "../build-structures";
import { findWallSwings } from "../door-swing";
import { findVaultColumns } from "../draw-vault";
import type { MeshWriter } from "../mesh-writer";
import { findWallSite, listNeighbours } from "../wall-site";
import { drawNode } from "../world-mesh";
import { drawPicture } from "./prop-picture";

const FRAME = { width: 216, height: 144, yaw: 0.7 };

export function drawGroupPicture(key: string, nodes: readonly WorldNode[]): Promise<string> {
  const models = nodes.flatMap((node) => (node.kind === "prop" && isPropModel(node.model) ? [node.model] : []));
  return drawPicture(key, [...new Set(models)], (writer) => writeGroup(writer, nodes), FRAME);
}

function writeGroup(writer: MeshWriter, nodes: readonly WorldNode[]) {
  const neighbours = listNeighbours(nodes);
  for (const node of nodes) {
    if (node.kind === "terrain" || node.kind === "hollow" || node.kind === "cut" || node.kind === "water" || node.kind === "zone") continue;
    const place = new Matrix4().makeRotationY(toRadians(node.yaw)).setPosition(node.at[0] * M, node.at[1] * M, node.at[2] * M);
    writer.within(place, () => {
      if (node.kind === "wall") return drawWall(writer, node, EMPTY_RUNTIME, () => 1, findWallSite(node, null, neighbours), findWallSwings(node, nodes));
      if (node.kind === "roof") return drawRoof(writer, node, { ...findRoofSite(node, neighbours), columns: findVaultColumns(node, nodes) });
      drawNode(writer, node, EMPTY_RUNTIME, "green");
    });
  }
}
