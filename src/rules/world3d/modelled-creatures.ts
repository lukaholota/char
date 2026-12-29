import { listFolkKeys } from "./creatures/creature-folk";
import { listCreatureKeys } from "./creatures/creature-registry";

/// Ключі істот бестіарію обох редакцій, які в 3D мають власне тіло, а не фігурку з портретом.
export const listModelledCreatureKeys = (): string[] => [...new Set([...listCreatureKeys(), ...listFolkKeys()])];
