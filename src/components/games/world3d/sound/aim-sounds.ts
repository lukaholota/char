import { useAreaCastStore } from "@/lib/components/game/area-cast";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { toEntitySlug } from "@/lib/slug-utils";
import { findChoiceLook } from "@/rules/world3d/spells/choice-looks";
import { findSpellSound } from "@/rules/world3d/spells/spell-sounds";
import type { SoundMixer } from "./sound-mixer";

const AIM_AFTER_SECONDS = 1.4;
const AIM_FADE_SECONDS = 0.5;

type AimedSpell = { spell: string; damageType?: string };

/// Поки гравець обирає ціль чи ставить зону, закляття готується в руках; вибір зроблено чи скасовано — стихає.
export function followAimSounds(mixer: SoundMixer): () => void {
  let heard: string | null = null;
  let cancels: (() => void)[] = [];
  const stop = () => cancels.forEach((cancel) => cancel());
  const follow = () => {
    const aimed = findAimedSpell();
    const key = aimed && `${aimed.spell}:${aimed.damageType}`;
    if (key === heard) return;
    heard = key;
    stop();
    cancels = aimed ? voiceAim(mixer, aimed) : [];
  };
  const unsubscribes = [useMapTargetingStore.subscribe(follow), useAreaCastStore.subscribe(follow)];
  follow();
  return () => {
    unsubscribes.forEach((unsubscribe) => unsubscribe());
    stop();
  };
}

function findAimedSpell(): AimedSpell | null {
  const { targeting } = useMapTargetingStore.getState();
  if (targeting && "blessing" in targeting) return { spell: "bless" };
  const cast = targeting ? null : useAreaCastStore.getState().cast;
  const roll = targeting?.roll ?? cast?.roll;
  const ref = roll?.spell ?? roll?.targetSave?.spell;
  const engName = ref?.engName ?? cast?.engName;
  if (!engName) return null;
  const spell = toEntitySlug(engName);
  return { spell, damageType: ref && findChoiceLook(ref.ruleset, spell, ref.choice)?.damageType };
}

function voiceAim(mixer: SoundMixer, { spell, damageType }: AimedSpell): (() => void)[] {
  mixer.preload([findSpellSound(spell, "cast", damageType), findSpellSound(spell, "impact", damageType)]);
  const prepare = findSpellSound(spell, "prepare", damageType);
  const aim = findSpellSound(spell, "aim", damageType);
  return [
    ...(prepare ? [mixer.play(prepare, { bus: "magic", at: null, gain: 0.6, delay: 0 })] : []),
    ...(aim ? [mixer.play(aim, { bus: "magic", at: null, gain: 0.8, delay: AIM_AFTER_SECONDS, fadeIn: AIM_FADE_SECONDS })] : []),
  ];
}
