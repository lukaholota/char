import { toast } from "sonner";
import { reloadIfOnline } from "./chunk-load-error";

export const PAGE_PART_LOST = "Частина сайту не завантажилася.";
export const REOPEN_LABEL = "Відкрити наново";
let isOffered = false;

export function reopenPage() {
  if (!reloadIfOnline()) toast.error("Немає звʼязку. Спробуйте ще раз, коли він повернеться.", { id: "reopen-offline" });
}

/// Сторінку наново відкриває лише людина: сама вона могла б забрати щось незбережене.
export function offerReopening(advice: string) {
  toast.error(PAGE_PART_LOST, {
    id: "page-part-lost",
    description: advice,
    duration: Infinity,
    action: {
      label: REOPEN_LABEL,
      onClick: (event) => {
        event.preventDefault();
        reopenPage();
      },
    },
  });
}

/// Моделі кімната просить знову й знову, а закрите людиною повідомлення не має повертатися.
export function offerReopeningOnce(missing = "Замість деяких моделей — портрети й коробки.") {
  if (isOffered) return;
  isOffered = true;
  offerReopening(`${missing} Грати можна далі, а сторінку відкрити наново, коли буде зручно.`);
}
