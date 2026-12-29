import { type Mesh, Raycaster, Vector3 } from "three";
import type { ActName } from "@/components/games/world3d/motion/hero-motion";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { raiseHero, type Walker } from "./hero-bench";

type Species = HeroRecipe["body"]["species"];
/// Удар миттєвий: при 60 кадрах клинок перескакує щит між кадрами.
const STEP = 1 / 240;
const BEFORE = 0.2;
const CHEST = 1.3;
const FOE_GEAR = { main: "axe", off: "shield" } as HeroRecipe["slots"];
export type Duel = { species?: Species; gear: HeroRecipe["slots"]; act: ActName; gap: number; radius?: number; foe?: Species; foeActs: { act: ActName; at: "hit" | "contact"; lead?: number }[]; until: number };

/// Нападник і ціль зі щитом кадр за кадром; since — секунди від дотику. at "contact": дія цілі доходить до свого contact на мить дотику, раніше на lead.
export async function playDuel({ species = "human", gear, act, gap, radius = 0.4, foe = "human", foeActs, until }: Duel, see: (since: number, attacker: Walker, target: Walker) => void) {
  const [attacker, target] = [await raiseHero(gear, species), await raiseHero(FOE_GEAR, foe)];
  for (const walker of [attacker, target]) walker.go([{ pose: "armed", seconds: 1 }]);
  const stand = (walker: Walker, z: number, yaw: number, lookAt: Vector3, lookRadius: number) => {
    walker.hero.update({ spot: new Vector3(0, 0, z), yaw, speed: 0, lookAt, lookRadius }, new Vector3(), STEP);
    walker.hero.root.updateMatrixWorld(true);
  };
  const standTarget = () => stand(target, gap, Math.PI, new Vector3(0, CHEST, 0), 0.4);
  for (let time = 0; time < 1; time += STEP) standTarget();
  const contact = attacker.hero.play(act);
  const waiting = foeActs.map(({ act: name, at, lead = 0 }) => ({ name, start: contact - (at === "contact" ? target.hero.motion.findContact(name) + lead : 0) }));
  for (let time = STEP; time < contact + until; time += STEP) {
    while (waiting.length && time >= waiting[0].start) target.hero.play(waiting.shift()!.name);
    standTarget();
    stand(attacker, 0, 0, new Vector3(0, CHEST, gap), radius);
    if (time > contact - BEFORE) see(time - contact, attacker, target);
  }
}

export const findItem = ({ hero }: Walker, name: string) => hero.root.getObjectByName(name) as Mesh;

const ray = new Raycaster();
/// На скільки метрів точка за лицем щита; перед лицем — відʼємне, збоку від щита — null.
export function measureBehindShield(shield: Mesh, spot: Vector3): number | null {
  const face = new Vector3().setFromMatrixColumn(shield.matrixWorld, 2).normalize();
  ray.set(spot.clone().add(face), face.negate());
  const [hit] = ray.intersectObject(shield, false);
  return hit ? 1 - hit.distance : null;
}

export function listCorners(mesh: Mesh): Vector3[] {
  const { position } = mesh.geometry.attributes;
  return Array.from({ length: position.count }, (_, at) => new Vector3().fromBufferAttribute(position, at).applyMatrix4(mesh.matrixWorld));
}
