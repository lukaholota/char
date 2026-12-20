"use client";

import type { LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const ICON_LOOKS = {
  indigo: "bg-indigo-500 text-white",
  amber: "bg-amber-500 text-slate-900",
} as const;

type Props = {
  icon: LucideIcon;
  label: string;
  hint?: ReactNode;
  description: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  tone?: keyof typeof ICON_LOOKS;
};

export function ToggleRow({ icon: Icon, label, hint, description, checked, onCheckedChange, disabled, tone = "indigo" }: Props) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-800/60 border border-white/10">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className={`shrink-0 p-1.5 rounded-lg ${checked ? ICON_LOOKS[tone] : "bg-white/5 text-slate-400"}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <Label htmlFor={id} className="font-bold text-slate-50">{label}</Label>
            {hint}
          </div>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </div>
  );
}
