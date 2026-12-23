"use client";

import dynamic from "next/dynamic";
import { ArrowUp, History, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const SnapshotHistoryModal = dynamic(() => import("./SnapshotHistoryModal").then((module) => module.SnapshotHistoryModal), { loading: () => null });

type SheetRenameDialogProps = {
  name: string;
  renameOpen: boolean;
  setRenameOpen: (open: boolean) => void;
  renameValue: string;
  setRenameValue: (value: string) => void;
  isRenamePending: boolean;
  handleRename: () => void;
};

export function SheetRenameDialog({ name, renameOpen, setRenameOpen, renameValue, setRenameValue, isRenamePending, handleRename }: SheetRenameDialogProps) {
  return (
    <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="block max-w-full text-left"
          onClick={() => {
            setRenameValue(name);
          }}
          title="Перейменувати персонажа"
        >
          <span className="max-w-full overflow-hidden text-[15px] font-bold leading-tight text-slate-50 transition hover:text-white sm:text-base md:text-lg [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] break-words">
            {name}
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[520px] glass-card border-white/10 text-slate-100">
        <DialogHeader>
          <DialogTitle>Перейменувати персонажа</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            maxLength={60}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRenameOpen(false)} disabled={isRenamePending}>
              Скасувати
            </Button>
            <Button onClick={handleRename} disabled={isRenamePending}>
              {isRenamePending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Зберегти
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function LevelUpChip({ level, isPending, disabled, onLevelUp, className }: { level: number; isPending: boolean; disabled: boolean; onLevelUp: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onLevelUp}
      disabled={disabled}
      aria-label={`Рівень ${level}. Підняти рівень`}
      className={cn(
        "relative inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2 text-[11px] font-semibold leading-none text-indigo-100 transition-colors hover:bg-indigo-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/60 after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']",
        className,
      )}
    >
      Рівень {level}
      {isPending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />}
    </button>
  );
}

export function LevelHistoryChip({ persId, name, isOpen, onOpenChange }: { persId: number; name: string; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <>
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        aria-label="Історія рівнів"
        aria-haspopup="dialog"
        title="Персонаж на попередніх рівнях"
        className="relative hidden h-6 shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 text-[11px] font-semibold leading-none text-slate-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/60 after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] sm:inline-flex"
      >
        <History className="h-3 w-3" aria-hidden />
        Історія
      </button>
      {isOpen ? <SnapshotHistoryModal persId={persId} characterName={name} openOverride onOpenChangeOverride={onOpenChange} noButtonTrigger /> : null}
    </>
  );
}

export function describeReadOnlyView({ isPublicView, canEditByLink, level }: { isPublicView?: boolean; canEditByLink: boolean; level: number }): string {
  if (!isPublicView) return `Знімок: Рівень ${level}`;
  return canEditByLink ? "Посилання для редагування — натисніть «Редагувати»" : "Тільки для читання";
}

export function ReadOnlyBadge({ label, canEditByLink }: { label: string; canEditByLink: boolean }) {
  const colorClassName = canEditByLink
    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
    : "bg-amber-500/10 text-amber-500 border-amber-500/20";
  return (
    <Badge variant="outline" className={`mt-2 ${colorClassName}`}>
      {label}
    </Badge>
  );
}
