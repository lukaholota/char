import { createContext } from "react";
import type { AimSpending } from "@/lib/stores/diceUIStore";

/// Лист дає кубикам в описі предмета запас зарядів; startRoll знімає ціну дії й ховає картку, null — кидка не буде.
/// Без нього (каталог) кубики лишаються текстом.
export type ItemRollUse = { chargesLeft: number | null; isPending: boolean; startRoll: (chargeCost: number) => Promise<{ spending?: AimSpending } | null> };

export const ItemRollUseContext = createContext<ItemRollUse | null>(null);
