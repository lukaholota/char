import { openPlacedModels } from "../assets/open-placed-models";
import { openAuras } from "../effects/open-auras";
import { openCreatureAuras } from "../effects/open-creature-auras";
import { openZones } from "../effects/open-zones";
import { openFloor } from "../sight/floor-keeper";
import { openSight } from "../sight/open-sight";
import { openLeapWatch } from "../staging/leap-watch";
import { openPropModels } from "../prop-models";
import { openLootMarks } from "../staging/loot-marks";
import { openPassageMarks } from "../staging/passage-marks";
import { openStaging } from "../staging/open-staging";
import { openSummonWatch } from "../staging/summon-watch";
import { openTargetGuide } from "../staging/target-guide";
import { openTurnWatch } from "../staging/turn-watch";
import { openModelTrial } from "../workshop/import/open-model-trial";
import { openActsLoading } from "./acts-loading";
import { openEmoteWatch } from "./emote-watch";
import { openWalkWarmUp } from "./walk-warm-up";
import { openZoneWatch } from "./zone-watch";
import type { WorldContext, WorldExtension } from "./world-extension";

const FACTORIES: readonly ((context: WorldContext) => WorldExtension)[] = [openSight, openFloor, openStaging, openTargetGuide, openTurnWatch, openLeapWatch, openEmoteWatch, openSummonWatch, openAuras, openCreatureAuras, openZones, openWalkWarmUp, openActsLoading, openPlacedModels, openPropModels, openLootMarks, openPassageMarks, openZoneWatch, openModelTrial];

export const openExtensions = (context: WorldContext): WorldExtension[] => FACTORIES.map((open) => open(context));
