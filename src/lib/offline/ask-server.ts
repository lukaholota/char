import { toast } from "sonner";
import { reportBoundaryError } from "@/lib/monitoring/report-error";
import { isOfflineActionError } from "./action-guard";

const FAILED_REQUEST_MESSAGE = "Не вдалося. Оновіть сторінку і спробуйте ще раз";

/// Зірвана серверна дія всередині startTransition закриває всю сторінку на «Помилка 500».
/// Тут вона дає повідомлення й null; про обрив мережі й стару версію вже сказав action-guard.
export async function askServer<T>(request: Promise<T>): Promise<T | null> {
  try {
    const answer = await request;
    if (!answer) toast.error(FAILED_REQUEST_MESSAGE);
    return answer || null;
  } catch (error) {
    if (!isAlreadyExplained(error)) {
      toast.error(FAILED_REQUEST_MESSAGE);
      if (error instanceof Error) reportBoundaryError(error);
    }
    return null;
  }
}

const isAlreadyExplained = (error: unknown) =>
  isOfflineActionError(error) || (error instanceof Error && error.name === "UnrecognizedActionError");
