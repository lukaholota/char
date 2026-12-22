export type LibraryObject = { slug: string; category: string; widthCells: number };

export const OBJECT_LIBRARY_KEY_PREFIX = "library/objects/";
export const buildLibraryObjectKey = (slug: string) => `${OBJECT_LIBRARY_KEY_PREFIX}${slug}`;

export const OBJECT_LIBRARY_CATEGORIES: ReadonlyArray<{ id: string; label: string; heightFeet: number }> = [
  { id: "storage", label: "Скрині, ящики, бочки", heightFeet: 3 },
  { id: "tables", label: "Столи", heightFeet: 3 },
  { id: "seating", label: "Стільці й лави", heightFeet: 3 },
  { id: "beds", label: "Ліжка", heightFeet: 2 },
  { id: "cupboards", label: "Шафи й полиці", heightFeet: 6 },
  { id: "light", label: "Світло й вогонь", heightFeet: 2 },
  { id: "altars", label: "Вівтарі", heightFeet: 4 },
  { id: "treasure", label: "Скарби й магічні речі", heightFeet: 1 },
  { id: "gear", label: "Спорядження й папери", heightFeet: 1 },
  { id: "combat", label: "Бій і облога", heightFeet: 4 },
  { id: "torture", label: "Кайдани й катівня", heightFeet: 3 },
  { id: "burial", label: "Могили й саркофаги", heightFeet: 3 },
  { id: "bones", label: "Кістки й кров", heightFeet: 0 },
  { id: "webs", label: "Павутиння", heightFeet: 0 },
  { id: "workshop", label: "Майстерні й алхімія", heightFeet: 3 },
  { id: "statues", label: "Статуї й руїни", heightFeet: 8 },
  { id: "rugs", label: "Килими", heightFeet: 0 },
  { id: "carts", label: "Вози й човни", heightFeet: 5 },
  { id: "trees", label: "Дерева й кущі", heightFeet: 15 },
  { id: "rocks", label: "Каміння", heightFeet: 4 },
  { id: "underdark", label: "Гриби й кристали", heightFeet: 4 },
];
