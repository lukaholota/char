import type { Body } from "../space";
import type { Vec3Mm } from "../units";
import { findDirection } from "../volumes";

/// Точка на межі куба належить кубові, тож грань стоїть трохи далі за тіло.
const GAP_MM = 4;

/// Куб «від себе» починається перед заклиначем, а не з його середини: сам він і ті, хто збоку, лишаються поза ним.
export function findCubeFace([x, y, z]: Vec3Mm, { radius }: Body, yaw: number): Vec3Mm {
  const [dx, , dz] = findDirection(yaw);
  return [Math.round(x + dx * (radius + GAP_MM)), y, Math.round(z + dz * (radius + GAP_MM))];
}
