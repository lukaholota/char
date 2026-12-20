"use client";

import { Backpack } from "lucide-react";
import { Fragment } from "react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { PersWithRelations } from "@/lib/actions/pers";
import { usePersInventoryDraft, type CoinField } from "./usePersInventoryDraft";
import { describeMagicItemName } from "@/rules/magic-item-quantity";
import { useMagicItemSelection } from "./useMagicItemSelection";

const SheetMagicItemDetails = dynamic(() => import("./SheetMagicItemDetails").then((module) => module.SheetMagicItemDetails), { loading: () => null });

const COINS: { field: CoinField; short: string; name: string; tone: string }[] = [
  { field: "cp", short: "мм", name: "Мідні монети", tone: "text-amber-600" },
  { field: "sp", short: "см", name: "Срібні монети", tone: "text-slate-300" },
  { field: "ep", short: "ем", name: "Електрумові монети", tone: "text-slate-400" },
  { field: "gp", short: "зм", name: "Золоті монети", tone: "text-yellow-400" },
  { field: "pp", short: "пм", name: "Платинові монети", tone: "text-cyan-300" },
];

type Props = { pers: PersWithRelations; isReadOnly?: boolean };

export function InventoryCard({ pers, isReadOnly }: Props) {
  return (
    <Card className="bg-slate-900/50 border-white/10 overflow-hidden">
      <CardHeader className="p-4 flex flex-row items-center border-b border-white/5 bg-white/5">
        <CardTitle className="text-base font-bold flex items-center gap-2 text-amber-200 uppercase tracking-wider">
          <Backpack className="w-5 h-5" />
          Інвентар
        </CardTitle>
      </CardHeader>
      <CardContent className="p-3">
        <InventoryFields pers={pers} isReadOnly={isReadOnly} />
      </CardContent>
    </Card>
  );
}

export function InventoryFields({ pers, isReadOnly }: Props) {
  const { draft, changeField } = usePersInventoryDraft(pers, isReadOnly);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-2">
        {COINS.map((coin) => (
          <label key={coin.field} className="space-y-0.5" title={coin.name}>
            <span className={`block text-center text-xs font-bold ${coin.tone}`} aria-hidden>
              {coin.short}
            </span>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              aria-label={coin.name}
              value={draft[coin.field]}
              onChange={(event) => changeField(coin.field, event.target.value)}
              disabled={isReadOnly}
              className="h-11 bg-slate-950/40 border-white/10 text-slate-100 text-center text-base px-1 md:h-9 md:text-sm"
            />
          </label>
        ))}
      </div>
      <MagicItemNames pers={pers} isReadOnly={isReadOnly} />
      <textarea
        aria-label="Спорядження"
        value={draft.customEquipment}
        onChange={(event) => changeField("customEquipment", event.target.value)}
        disabled={isReadOnly}
        style={{ fieldSizing: "content" }}
        className="w-full min-h-48 rounded-md border border-white/10 bg-slate-950/40 px-3 py-2 text-base text-slate-100 outline-none focus-visible:ring-1 focus-visible:ring-white/20 md:text-sm"
        placeholder={isReadOnly ? "" : "Тут автоматично зібране стартове спорядження; можна доповнювати вручну"}
      />
    </div>
  );
}

function MagicItemNames({ pers, isReadOnly }: Props) {
  const itemSelection = useMagicItemSelection(pers);
  const links = itemSelection.links.filter((link) => !itemSelection.removingIds.has(link.persMagicItemId));
  return (
    <>
      {links.length > 0 && (
        <p className="text-sm text-slate-300">
          <span className="text-violet-300">Магічні предмети: </span>
          {links.map((link, index) => (
            <Fragment key={link.persMagicItemId}>
              {index > 0 ? ", " : ""}
              <button
                type="button"
                className="inline rounded-sm text-left text-violet-200 underline decoration-violet-400/40 underline-offset-2 hover:text-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => itemSelection.openDetails(link.persMagicItemId)}
              >
                {describeMagicItemName(link.magicItem.name, link.quantity)}
              </button>
            </Fragment>
          ))}
        </p>
      )}
      {itemSelection.hasOpened && <SheetMagicItemDetails pers={pers} isReadOnly={isReadOnly} selected={itemSelection.selected} open={itemSelection.isOpen} onClose={itemSelection.closeDetails} onDeleted={itemSelection.markDeleted} />}
    </>
  );
}
