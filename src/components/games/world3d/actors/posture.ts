import type { ActorFigure } from "./actor-figure";

type Posture = { isDown: boolean; conditions: readonly string[] };
export const isProne = ({ conditions }: Posture) => conditions.includes("prone");

/// Падаючи, герой спершу непритомніє, а вже тоді вважається збитим з ніг; опритомнівши — навпаки, інакше він підводився б двічі.
export function takePosture(figure: ActorFigure, before: Posture, now: Posture, isInstant: boolean) {
  const steps = [
    () => before.isDown !== now.isDown && figure.setDown(now.isDown, isInstant),
    () => isProne(before) !== isProne(now) && figure.setProne?.(isProne(now), isInstant),
  ];
  for (const step of now.isDown ? steps : steps.reverse()) step();
}
export const STANDING: Posture = { isDown: false, conditions: [] };
