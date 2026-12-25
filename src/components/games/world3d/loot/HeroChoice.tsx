import type { LootHero } from "./loot-heroes";

export function HeroChoice({ label, heroes, value, onChange }: { label: string; heroes: readonly LootHero[]; value: number; onChange(memberId: number): void }) {
  if (heroes.length === 1) return <p className="text-sm text-slate-300">{label}: {heroes[0].name}</p>;
  return (
    <label className="flex items-center gap-2 text-sm text-slate-300">
      <span className="min-w-0 flex-1">{label}</span>
      <select value={value} onChange={(event) => onChange(Number(event.target.value))} className="h-11 min-w-0 rounded-xl border border-white/15 bg-slate-950 px-2 text-base text-slate-100">
        {heroes.map(({ memberId, name }) => <option key={memberId} value={memberId}>{name}</option>)}
      </select>
    </label>
  );
}
