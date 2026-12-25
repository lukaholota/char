import { z } from "zod";

/// Які рухи моделі грати, коли істота стоїть, іде, бʼє й чаклує. null — такого руху в неї немає.
export const CLIP_ACTS = ["idle", "walk", "attack", "cast"] as const;
export type ClipAct = (typeof CLIP_ACTS)[number];
export type ClipActs = Record<ClipAct, string | null>;

/// Від найточнішої назви до приблизної; хід угорі переліку переважує біг.
const HINTS: Record<ClipAct, readonly RegExp[]> = {
  idle: [/idle|спок/i, /stand|breath(e|ing)|rest|wait|survey/i],
  walk: [/walk|ходьб|\bхід/i, /run|fly|swim|crawl|slither|trot|move|locomotion|біг|літ/i],
  attack: [/attack|атак|удар/i, /bite|claw|slash|strike|punch|swing|stab|kick|swipe|gore/i],
  cast: [/cast|spell|magic|чар/i, /roar|howl|breath(?!e|ing)|shout|рев/i],
};

export function guessActs(names: readonly string[]): ClipActs {
  const find = (act: ClipAct) => HINTS[act].map((hint) => names.find((name) => hint.test(name))).find(Boolean) ?? null;
  const acts = { idle: find("idle"), walk: find("walk"), attack: find("attack"), cast: find("cast") };
  return names.length === 1 && !Object.values(acts).some(Boolean) ? { ...acts, idle: names[0] } : acts;
}

type Assigned = { acts: ClipActs | null; clips: readonly { name: string }[] };

/// Те, що майстер змінив у попередній версії, лишається, доки такі рухи є й у новій; решту вгадуємо заново.
export function carryActs({ acts, clips }: Assigned, earlier: Assigned | null): ClipActs | null {
  if (!acts || !earlier?.acts) return acts;
  const [chosen, before] = [earlier.acts, guessActs(earlier.clips.map(({ name }) => name))];
  const keep = (act: ClipAct) => (chosen[act] !== before[act] && (chosen[act] === null || clips.some(({ name }) => name === chosen[act])) ? chosen[act] : acts[act]);
  return { idle: keep("idle"), walk: keep("walk"), attack: keep("attack"), cast: keep("cast") };
}

const name = z.string().min(1).max(100).nullable();
const schema = z.strictObject({ idle: name, walk: name, attack: name, cast: name });

export function parseActs(raw: unknown): ClipActs | null {
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
