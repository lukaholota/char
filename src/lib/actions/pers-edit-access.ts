import { auth } from "@/lib/auth";
import { canEditPers } from "@/lib/actions/pers";
import { findUserIdByEmail } from "@/server/db/users";

export async function findPersEditProblem(persId: number): Promise<string | null> {
  if (!Number.isInteger(persId) || persId <= 0) return "Персонажа не знайдено";
  const session = await auth();
  if (!session?.user?.email) return "Не авторизовано";
  const userId = await findUserIdByEmail(session.user.email);
  if (!userId) return "Користувача не знайдено";
  return (await canEditPers(persId, userId)) ? null : "Немає доступу до персонажа";
}
