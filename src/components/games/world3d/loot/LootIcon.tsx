import { Amphora, Axe, Backpack, BookOpen, BowArrow, Box, CircleDot, Crown, Flame, FlaskConical, Footprints, Gem, Glasses, Hammer, Hand, HardHat, Lamp, Music, Orbit, Package, Scroll, Shield, Shirt, Soup, Sword, WandSparkles, type LucideIcon } from "lucide-react";
import type { LootShape } from "@/rules/world3d/loot-shapes";

const ICONS: Record<LootShape, LucideIcon> = {
  sword: Sword, greatsword: Sword, rapier: Sword, dagger: Sword, spear: Sword, axe: Axe, greataxe: Axe, hammer: Hammer, maul: Hammer, mace: Hammer, greatclub: Hammer,
  staff: WandSparkles, wand: WandSparkles, bow: BowArrow, crossbow: BowArrow, quiver: BowArrow,
  shield: Shield, plate: Shirt, leather: Shirt, hide: Shirt, cloth: Shirt, cloak: Shirt, boots: Footprints, gloves: Hand, helm: HardHat, hat: HardHat, goggles: Glasses,
  potion: FlaskConical, scroll: Scroll, book: BookOpen, ring: CircleDot, amulet: Gem, gem: Gem, crown: Crown, orb: Orbit, lute: Music, rope: Package, lantern: Lamp, candle: Flame,
  jug: Amphora, bowl: Soup, carpet: Scroll, box: Box, barrel: Package, bag: Backpack,
};

export function LootIcon({ shape }: { shape: LootShape }) {
  const Icon = ICONS[shape];
  return <Icon className="h-4 w-4 shrink-0 text-slate-300" aria-hidden />;
}
