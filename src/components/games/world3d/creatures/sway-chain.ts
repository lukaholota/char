import type { CreatureRig } from "./creature-rig";

type Link = { pitch: number; yaw: number; pitchRate: number; yawRate: number };

/// Хвіст, вуса, стрічка: кожна наступна ланка наздоганяє попередню пружиною, тож рух добігає до кінчика із запізненням.
export class SwayChain {
  private readonly links: Link[];

  constructor(private readonly bones: readonly number[], private readonly stiffness = 90, private readonly drag = 11) {
    this.links = bones.map(() => ({ pitch: 0, yaw: 0, pitchRate: 0, yawRate: 0 }));
  }

  /// Градуси на весь ланцюг.
  step(pitch: number, yaw: number, seconds: number) {
    const count = this.links.length;
    const steps = Math.max(1, Math.ceil(seconds / 0.02));
    const time = seconds / steps;
    for (let step = 0; step < steps; step += 1) this.links.forEach((link, at) => {
      const before = this.links[at - 1];
      const pull = this.stiffness / (1 + at * 0.35);
      const [toPitch, toYaw] = [before ? before.pitch * 0.94 : pitch / count, before ? before.yaw * 1.05 : yaw / count];
      link.pitchRate += ((toPitch - link.pitch) * pull - link.pitchRate * this.drag) * time;
      link.yawRate += ((toYaw - link.yaw) * pull - link.yawRate * this.drag) * time;
      link.pitch += link.pitchRate * time;
      link.yaw += link.yawRate * time;
    });
  }

  write(rig: CreatureRig) {
    this.links.forEach(({ pitch, yaw }, at) => rig.bend(this.bones[at], pitch, yaw));
  }
}
