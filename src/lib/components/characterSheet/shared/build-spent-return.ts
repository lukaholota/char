import { toast } from "sonner";

type SpentThing = "Слот заклинань" | "Очки заклинань" | "Використання" | "Заряди";

/// Дія для прицілу, закритого без кидка. Повернення чекає на витрату, тож при збої мережі стає в чергу після неї; відхилену витрату не повертає.
export function buildSpentReturn(spending: Promise<boolean>, restore: () => Promise<boolean>, what: SpentThing): () => void {
  return () => void returnAfterSpending(spending, restore, what);
}

async function returnAfterSpending(spending: Promise<boolean>, restore: () => Promise<boolean>, what: SpentThing) {
  if (!(await spending)) return;
  if (await restore()) toast.info(`${what} повернуто`);
  else toast.error(`${what} не повернуто. Поверніть на листі.`);
}
