import { openPlacedModels } from "../assets/open-placed-models";
import { openAuras } from "../effects/open-auras";
import { openZones } from "../effects/open-zones";
import { openSight } from "../sight/open-sight";
import { openLeapWatch } from "../staging/leap-watch";
import { openPropModels } from "../prop-models";
import { openLootMarks } from "../staging/loot-marks";
import { openStaging } from "../staging/open-staging";
import { openTargetGuide } from "../staging/target-guide";
import { openTurnWatch } from "../staging/turn-watch";
import { openModelTrial } from "../workshop/import/open-model-trial";
import { openActsLoading } from "./acts-loading";
import { openWalkWarmUp } from "./walk-warm-up";
import { openZoneWatch } from "./zone-watch";
import type { WorldContext, WorldExtension } from "./world-extension";

const FACTORIES: readonly ((context: WorldContext) => WorldExtension)[] = [openSight, openStaging, openTargetGuide, openTurnWatch, openLeapWatch, openAuras, openZones, openWalkWarmUp, openActsLoading, openPlacedModels, openPropModels, openLootMarks, openZoneWatch, openModelTrial];

export const openExtensions = (context: WorldContext): WorldExtension[] => FACTORIES.map((open) => open(context));
