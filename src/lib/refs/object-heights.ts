import { buildLibraryObjectKey, OBJECT_LIBRARY_CATEGORIES } from "./object-library";
import { OBJECT_LIBRARY } from "./object-library-catalog";

const OWN_IMAGE_HEIGHT_FEET = 5;
const HEIGHT_BY_CATEGORY = new Map(OBJECT_LIBRARY_CATEGORIES.map(({ id, heightFeet }) => [id, heightFeet]));
const HEIGHT_BY_KEY = new Map(OBJECT_LIBRARY.map(({ slug, category }) => [buildLibraryObjectKey(slug), HEIGHT_BY_CATEGORY.get(category) ?? OWN_IMAGE_HEIGHT_FEET]));
const isFloorPlan = (imageKey: string) => imageKey.startsWith("games/");

/// Килим і план поверху тіні не кидають, доки майстер не дасть їм висоту.
export const findDefaultObjectHeight = (imageKey: string) => HEIGHT_BY_KEY.get(imageKey) ?? (isFloorPlan(imageKey) ? 0 : OWN_IMAGE_HEIGHT_FEET);
