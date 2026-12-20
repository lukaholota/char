import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { MagicItemDetailPane } from "@/lib/components/magicItems/MagicItemDetailPane";

interface Props {
  item: any;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sheetStatus?: ReactNode;
  hasRollChips?: boolean;
}

export function MagicItemInfoModal({ item, open, onOpenChange, sheetStatus, hasRollChips }: Props) {
  return (
    <Dialog open={Boolean(item) && open} onOpenChange={onOpenChange}>
      {item && <DialogContent
        className="max-h-[90vh] w-[92vw] max-w-xl overflow-y-auto overflow-x-hidden overscroll-contain p-0 border-0 bg-transparent shadow-none selection:bg-arcane-500/30"
        aria-describedby={undefined}
        showClose={false}
      >
        <div className="sr-only">
            <DialogTitle>{item.name}</DialogTitle>
        </div>
        <MagicItemDetailPane
          item={item}
          sheetStatus={sheetStatus}
          hasRollChips={hasRollChips}
          className={sheetStatus ? "max-md:bg-slate-950/95" : undefined}
          headerAction={
            <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-slate-400 transition-colors hover:bg-white/5 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Закрити"
            >
                <X className="h-5 w-5" />
            </button>
          }
        />
      </DialogContent>}
    </Dialog>
  );
}
