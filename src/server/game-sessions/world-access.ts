/// WORLD_3D_ACCESS: порожньо — 3D вимкнено, "all" — усім, інакше id майстрів через кому.
const readAccess = () => (process.env.WORLD_3D_ACCESS ?? "").trim();

export const isWorldEntryOpen = () => readAccess() !== "";
export const canBuildWorlds = (userId: number) => isWorldPartOn("edit") && isBuilder(userId);
/// Аркуш бачить майстерню лише в пілоті; учасник кампанії зі світом відкриває її з картки героя в кімнаті.
export const canOpenSheetWorkshop = (userId: number) => isBuilder(userId);
/// Фільтр «Має 3D-модель» у бестіарії.
export const canSeeCreatureModels = (userId: number) => isBuilder(userId);
/// Свій файл завантажує лише той, кому відкрито 3D; уже дозволену кампанії модель може обрати будь-який учасник.
export const canImportModels = (userId: number) => isWorldPartOn("import") && isBuilder(userId);

/// WORLD_3D_OFF: частини, вимкнені окремо від входу, через кому. Наявні світи й моделі при цьому працюють далі.
type WorldPart = "edit" | "import" | "effects";
export const isWorldPartOn = (part: WorldPart) => !(process.env.WORLD_3D_OFF ?? "").split(",").some((name) => name.trim() === part);

const isBuilder = (userId: number) => readAccess() === "all" || readAccess().split(",").some((id) => id.trim() === String(userId));
