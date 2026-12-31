import type { ComponentProps } from "react";

import CastSpellMenu, { CastCantripButton } from "@/lib/components/characterSheet/shared/CastSpellMenu";
import { openRoomRoll } from "@/lib/components/game/open-room-roll";
import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import type { SpellChoice } from "@/rules/world3d/spells/spell-choices";
import type { CastSlot } from "./sheet-spell-rolls";
import { SpellRollButton } from "./SpellRollButton";

type Props = Omit<ComponentProps<typeof CastSpellMenu>, "choices"> & {
  spellLevel: number;
  choices: SpellChoice[];
  spellRoll: DiceRollContext | null;
  lastCastSlot: CastSlot | null;
  isSceneShown: boolean;
  onCastCantrip: (choice?: SpellChoice) => void;
};

export function SpellCastControls({ spellLevel, spellRoll, lastCastSlot, isSceneShown, onCastCantrip, ...menu }: Props) {
  const { spellName, choices } = menu;
  const needsCantripButton = spellLevel === 0 && (spellRoll ? choices.length > 0 : isSceneShown);
  return (
    <>
      <CastSpellMenu {...menu} />
      {needsCantripButton ? <CastCantripButton spellName={spellName} choices={choices} onCast={onCastCantrip} /> : null}
      {spellRoll ? <SpellRollButton spellName={spellName} lastCastSlot={lastCastSlot} onRoll={() => openRoomRoll(spellRoll)} /> : null}
    </>
  );
}
