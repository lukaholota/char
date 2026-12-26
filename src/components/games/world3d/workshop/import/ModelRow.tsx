import { useState } from "react";
import { Box, Eye, FileUp, MoreVertical, Pencil, RefreshCw, Ruler, Trash2, UserRoundCheck, UserRoundX } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MODEL_PROCESSING } from "@/rules/world3d/assets/limits";
import type { LibraryAsset } from "@/server/db/world-assets";
import { IconButton } from "../../editor/panels/fields";
import type { ModelUse, WizardWay } from "./ImportWizard";
import { buildOwnAssetUrl } from "./own-asset-url";

const describeKind = ({ purpose, report }: LibraryAsset) => (purpose === "prop" || purpose === "gear" ? "предмет" : report.rig ? "рухається" : "нерухома фігурка");
export const isOldProcessing = ({ report }: LibraryAsset) => (report.processing ?? 1) < MODEL_PROCESSING;
export const findThumbnailUrl = ({ assetId, version, hasThumbnail }: LibraryAsset) => (hasThumbnail ? buildOwnAssetUrl({ assetId, version }, "thumb.webp") : null);

/// null — людина зараз не в кампанії як гравець.
export type ModelShare = { isAllowed: boolean; toggle: () => void };
/// usedVersion — версія, яка стоїть там, куди ставлять; null — ця модель там не стоїть.
type Props = { model: LibraryAsset; use: ModelUse; isUsed: boolean; usedVersion: number | null; isBusy: boolean; canImport: boolean; share: ModelShare | null; onUse: () => void; onOpen: (way: WizardWay) => void; onDrop: () => void };

export function ModelRow({ model, use, isUsed, usedVersion, isBusy, canImport, share, onUse, onOpen, onDrop }: Props) {
  const { name, version } = model;
  const isBehind = isUsed && usedVersion !== null && usedVersion < version;
  const update = `Оновити до версії ${version}`;
  const hint = isBehind ? update : isUsed ? "Зараз на полі" : `${describeKind(model)}, версія ${version}`;
  return (
    <li className="flex items-center gap-1">
      <button type="button" disabled={isBusy || (isUsed && !isBehind)} aria-label={`${isBehind ? update : use.label}: ${name}`} onClick={onUse} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-xl p-1.5 text-left text-sm text-slate-200 enabled:hover:bg-white/10 disabled:opacity-60">
        <Thumbnail model={model} />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{name}</span>
          <span className={isBehind ? "block truncate text-xs text-gold-200" : "block truncate text-xs text-slate-400"}>{hint}</span>
          {canImport && isOldProcessing(model) ? <span className="block truncate text-xs text-slate-400">можна обробити краще</span> : null}
        </span>
      </button>
      <IconButton icon={Eye} label={`Роздивитися «${name}»`} onClick={() => onOpen({ kind: "view", model })} />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={`Дії з «${name}»`} disabled={isBusy} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40"><MoreVertical className="h-5 w-5" aria-hidden /></button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canImport ? (
            <>
              {isOldProcessing(model) ? <Act icon={RefreshCw} name="Обробити знову" onSelect={() => onOpen({ kind: "again", model })} /> : null}
              <Act icon={FileUp} name="Замінити файл" onSelect={() => onOpen({ kind: "replace", model })} />
              <Act icon={Ruler} name="Розмір і напрям" onSelect={() => onOpen({ kind: "refit", model })} />
            </>
          ) : null}
          <Act icon={Pencil} name="Назва, права й джерело" onSelect={() => onOpen({ kind: "details", model })} />
          {share ? <Act icon={share.isAllowed ? UserRoundX : UserRoundCheck} name={share.isAllowed ? "Забрати дозвіл у майстра" : "Дозволити майстрові"} onSelect={share.toggle} /> : null}
          <DropdownMenuSeparator />
          <Act icon={Trash2} name="Видалити" onSelect={onDrop} />
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

const Act = ({ icon: Icon, name, onSelect }: { icon: typeof Box; name: string; onSelect: () => void }) => (
  <DropdownMenuItem onSelect={onSelect} className="min-h-11 gap-2"><Icon className="h-4 w-4" aria-hidden />{name}</DropdownMenuItem>
);

function Thumbnail({ model }: { model: LibraryAsset }) {
  const url = findThumbnailUrl(model);
  const [lostUrl, setLostUrl] = useState<string | null>(null);
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-800">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && url !== lostUrl ? <img src={url} onError={() => setLostUrl(url)} alt="" loading="lazy" width={44} height={44} className="h-full w-full object-contain" /> : <Box className="h-5 w-5 text-slate-400" aria-hidden />}
    </span>
  );
}
