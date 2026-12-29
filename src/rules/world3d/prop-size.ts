import type { PropNode } from "./nodes";
import { findPropSpec } from "./props";
import type { Vec3Mm } from "./units";

type Sized = Pick<PropNode, "scale" | "stretch">;
const UNKNOWN: Vec3Mm = [500, 500, 500];

/// Множники вздовж власних осей речі: малювання, перешкода, тінь і світло беруть їх лише звідси.
export const findPropScale = ({ scale, stretch: [alongX, alongZ] = [1, 1] }: Sized): Vec3Mm => [scale * alongX, scale, scale * alongZ];

export const scaleSides = ([x, y, z]: Vec3Mm, [alongX, alongY, alongZ]: Vec3Mm): Vec3Mm => [x * alongX, y * alongY, z * alongZ];

/// Справжній розмір речі до нахилу.
export const findPropSize = (node: Sized & Pick<PropNode, "model">): Vec3Mm => scaleSides(findPropSpec(node.model)?.size ?? UNKNOWN, findPropScale(node));
