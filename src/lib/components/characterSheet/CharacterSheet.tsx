"use client";

import { SheetPortraitButton } from "@/lib/components/portrait/SheetPortraitButton";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import type { PersWithRelations, CharacterFeaturesGroupedResult } from "@/lib/actions/pers";
import { askServer } from "@/lib/offline/ask-server";
import { getCharacterFeaturesGrouped, getCharacterFeaturesGroupedByShareToken, renamePers } from "@/lib/actions/pers";
import CharacterCarousel, { LAZY_SLIDE_LOADERS } from "./CharacterCarousel";
import type { SpellSource } from "@/rules/spell-sources";
import { Button } from "@/components/ui/button";
import { ArrowUpCircle, Box, Ellipsis, History, Loader2, Pencil, Printer, Share2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import RestButton from "./RestButton";
import { cn } from "@/lib/utils";
import { ShareDialog } from "./ShareDialog";
import { useParams } from "next/navigation";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { acceptPersEditShareToken, copyPersByToken } from "@/lib/actions/share-actions";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import PrintCharacterDialog from "./PrintCharacterDialog";
import { SheetRenameDialog, LevelHistoryChip, LevelUpChip, ReadOnlyBadge, describeReadOnlyView } from "./SheetIdentityControls";
import OfflineStatusBadge from "./OfflineStatusBadge";
import { useIsOnline } from "@/hooks/useIsOnline";
import { applyQueuedOperationsToSheet } from "@/lib/offline/sheet-state";
import { followRoomConcentration } from "@/lib/logic/pers-effect-rows";
import { readOfflineQueue } from "@/lib/offline/queue";
import { useOfflineReadiness } from "@/lib/offline/offline-readiness";
import { listCatalogSpellLinks } from "./slides/sheet-spell-links";
import { useSignInGate } from "@/components/discussion/useSignInGate";
import type { SpellBuffCatalogEntry } from "@/lib/logic/state-labels";
import { SheetStatesProvider } from "./states/SheetStatesContext";
import { StatesSheet } from "./states/StatesSheet";
import { StatusChips } from "./states/StatusChips";
import { buildMediaImageUrl } from "@/lib/media-url";
import { HeroLookDialog } from "@/components/games/hero-workshop/HeroLookDialog";
import { useRoomCombatState, useRoomConcentration } from "@/lib/components/game/useRoomHeroState";
import { showSheetPers } from "@/lib/stores/sheetPersStore";
import { useSheetStates } from "./states/useSheetStates";
import { CharacterSourceBuildContext, type CharacterSourceBuild } from "@/components/optimization/CharacterSourceBuildContext";

const mobileIconButtonClassName = "h-10 w-10 gap-0 p-0 sm:h-8 sm:w-8";
const mobileTextButtonClassName = "col-start-2 h-10 min-w-[5.5rem] justify-start gap-1.5 px-2 text-left sm:h-8 sm:min-w-0 sm:justify-center sm:gap-2 sm:px-3";
const mobileTextLabelClassName = "block text-[10px] leading-none sm:text-sm";

interface CharacterSheetProps {
  pers: PersWithRelations;
  spellcastingSources: readonly SpellSource[];
  groupedFeatures: CharacterFeaturesGroupedResult | null;
  spellBuffCatalog?: readonly SpellBuffCatalogEntry[];
  isPublicView?: boolean;
  editShareToken?: string | null;
  canShare?: boolean;
  canChangeWorldLook?: boolean;
  sourceBuildGuide?: CharacterSourceBuild["guide"];
  isEmbedded?: boolean;
}

export default function CharacterSheet({ pers, spellcastingSources, groupedFeatures, spellBuffCatalog = [], isPublicView, editShareToken, canShare, canChangeWorldLook = false, sourceBuildGuide = null, isEmbedded = false }: CharacterSheetProps) {
  const [localPers, setLocalPers] = useState<PersWithRelations>(pers);
  const [localGroupedFeatures, setLocalGroupedFeatures] = useState<CharacterFeaturesGroupedResult | null>(groupedFeatures);
  const [isLevelUpPending, setIsLevelUpPending] = useState<boolean>(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [worldLookOpen, setWorldLookOpen] = useState(false);
  const isReadOnly = isPublicView || pers.isSnapshot;
  const isWide = !isEmbedded;
  const canLevelUp = !isReadOnly && pers.level < 20;
  const canShareFromSheet = !isReadOnly && Boolean(canShare);
  const hasMoreMenu = Boolean(isPublicView) || canShareFromSheet;
  const params = useParams();
  const router = useModeRouter();
  const [isCopyPending, startCopyTransition] = useTransition();
  const [isAcceptPending, startAcceptTransition] = useTransition();
  const [isRenamePending, startRenameTransition] = useTransition();
  const [, startFeaturesTransition] = useTransition();
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(pers.name);
  const isOnline = useIsOnline();
  const savedPersSnapshot = useMemo(() => JSON.stringify(localPers), [localPers]);
  const offlineReadiness = useOfflineReadiness({
    loadChunks: Object.values(LAZY_SLIDE_LOADERS),
    spellLinks: listCatalogSpellLinks(pers.persSpells),
    revision: savedPersSnapshot,
  });
  const { requireSignIn, signInDialog } = useSignInGate();

  const shareToken = (params as any)?.token as string | undefined;

  // Офлайн сторінка приїжджає з кешу service worker, тобто зі станом на момент кешування.
  // Незбережені операції лежать у черзі — без них лист показував би застарілі хіти й комірки.
  const showQueuedOperations = useCallback(() => {
    const composed = applyQueuedOperationsToSheet(pers, groupedFeatures, readOfflineQueue());
    setLocalPers(composed.pers);
    setLocalGroupedFeatures(composed.groupedFeatures);
  }, [pers, groupedFeatures]);

  useEffect(() => showQueuedOperations(), [showQueuedOperations]);
  useRoomCombatState(pers.persId, (combat) => setLocalPers((prev) => ({ ...prev, ...combat })));
  useRoomConcentration(pers.persId, (spellId, heldSpellId) => setLocalPers((prev) => followRoomConcentration(prev, spellId, heldSpellId)));
  useEffect(() => (isReadOnly ? undefined : showSheetPers({ persId: pers.persId, name: pers.name })), [isReadOnly, pers.persId, pers.name]);
  const sourceBuild = useMemo(() => ({ sourceBuildId: pers.sourceBuildId, guide: sourceBuildGuide }), [pers.sourceBuildId, sourceBuildGuide]);
  const sheetStates = useSheetStates({ pers: localPers, onPersUpdate: setLocalPers, groupedFeatures: localGroupedFeatures, catalog: spellBuffCatalog, isReadOnly, onFeaturesChanged: () => reloadFeatures() });

  const reloadFeatures = useCallback(() => {
    if (!localPers?.persId || !navigator.onLine) return;

    startFeaturesTransition(async () => {
      try {
        const gf = isPublicView && shareToken
          ? await getCharacterFeaturesGroupedByShareToken(shareToken)
          : await getCharacterFeaturesGrouped(localPers.persId);
        setLocalGroupedFeatures(gf);
      } catch (e) {
        console.error(e);
      }
    });
  }, [isPublicView, localPers?.persId, shareToken]);

  useEffect(() => {
    // When the page streams/loads without grouped features, fetch them in the background.
    if (localGroupedFeatures) return;
    reloadFeatures();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadFeatures]);

  useEffect(() => {
    setRenameValue(pers.name);
  }, [pers.name]);

  const handleCopyToProfile = () => {
    const token = params?.token as string;
    if (!token) return;

    requireSignIn(() => startCopyTransition(async () => {
        const result = await askServer(copyPersByToken(token));
        if (!result) return;
        if (result.success && result.persId) {
            toast.success("Персонажа скопійовано до вашого профілю!");
            router.push(`/char/${result.persId}`);
        } else {
            toast.error(result.error || "Не вдалося скопіювати персонажа");
        }
    }));
  };

  const handleAcceptEditAccess = () => {
    if (!editShareToken) return;

    requireSignIn(() => startAcceptTransition(async () => {
      const result = await askServer(acceptPersEditShareToken(editShareToken));
      if (!result) return;
      if (result.success && result.persId) {
        toast.success("Доступ до редагування надано!");
        router.push(`/char/${result.persId}`);
      } else {
        toast.error(result.error || "Не вдалося отримати доступ");
      }
    }));
  };

  const handleRename = () => {
    const next = renameValue.trim();
    if (!next) {
      toast.error("Імʼя не може бути порожнім");
      return;
    }

    startRenameTransition(async () => {
      const result = await askServer(renamePers(localPers.persId, next));
      if (!result) return;
      if (!result.success) {
        toast.error(result.error || "Не вдалося перейменувати");
        return;
      }

      setLocalPers((prev) => ({ ...prev, name: next }));
      toast.success("Імʼя оновлено");
      setRenameOpen(false);
      router.refresh();
    });
  };

  const handleLevelUp = () => {
    if (!isOnline) {
      toast.error("Підняття рівня потребує мережі");
      return;
    }

    const levelUpLocation = `/char/${localPers.persId}/levelup`;
    setIsLevelUpPending(true);
    router.push(levelUpLocation);
    setTimeout(() => {
      setIsLevelUpPending(false);
    }, 3000);
  };

  const refreshGroupedFeatures = (persId?: number) => {
    const id = persId ?? localPers?.persId;
    if (typeof id !== "number" || Number.isNaN(id)) return;
    startFeaturesTransition(async () => {
      try {
        const gf = await getCharacterFeaturesGrouped(id);
        setLocalGroupedFeatures(gf);
      } catch (e) {
        console.error(e);
      }
    });
  };

  return (
    <CharacterSourceBuildContext.Provider value={sourceBuild}>
    <SheetStatesProvider control={sheetStates}>
    <div className="h-full overflow-hidden w-full bg-slate-900 flex flex-col">
      <div className="sticky top-0 z-20 border-b border-white/10 bg-slate-900/70 p-3 px-4 backdrop-blur">
           <div className="flex items-center justify-between gap-2.5">
             <SheetPortraitButton
               persId={localPers.persId}
               name={localPers.name}
               portraitKey={localPers.portraitKey}
               canEdit={!isReadOnly}
               onPortraitChange={(portraitKey) => setLocalPers({ ...localPers, portraitKey })}
             />
             <div className="min-w-0 flex-1 pr-1">
               {!isReadOnly ? (
                 <SheetRenameDialog name={localPers.name} renameOpen={renameOpen} setRenameOpen={setRenameOpen} renameValue={renameValue} setRenameValue={setRenameValue} isRenamePending={isRenamePending} handleRename={handleRename} />
               ) : (
                 <div className="overflow-hidden text-[15px] font-bold leading-tight text-slate-50 sm:text-base md:text-lg [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] break-words">
                   {localPers.name}
                 </div>
               )}
               <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-300/80">
                 {canLevelUp ? (
                   <>
                     <LevelUpChip
                       level={localPers.level}
                       isPending={isLevelUpPending}
                       disabled={isLevelUpPending || isCopyPending || isRenamePending}
                       onLevelUp={handleLevelUp}
                       className={cn(isWide && "sm:hidden")}
                     />
                     <span className={cn("hidden", isWide && "sm:inline")}>Рівень {localPers.level}</span>
                   </>
                 ) : (
                   <span>Рівень {localPers.level}</span>
                 )}
                 {canShareFromSheet && isWide && <LevelHistoryChip persId={localPers.persId} name={localPers.name} isOpen={historyOpen} onOpenChange={setHistoryOpen} />}
                 {!isReadOnly && (
                   <OfflineStatusBadge
                     readiness={offlineReadiness}
                     readinessLabelClassName={cn("sr-only", isWide && "sm:not-sr-only")}
                   />
                 )}
                 <StatusChips />
               </div>
               {isReadOnly && (
                 <ReadOnlyBadge
                   label={describeReadOnlyView({ isPublicView, canEditByLink: Boolean(editShareToken), level: pers.snapshotLevel || pers.level })}
                   canEditByLink={Boolean(isPublicView && editShareToken)}
                 />
               )}
             </div>
             <div className={cn("flex shrink-0 gap-1.5", isWide && "sm:flex-wrap sm:justify-end sm:gap-2")}>
               {isPublicView && (
                   <Button 
                       size="sm" 
                       variant="secondary" 
                       className={cn(mobileTextButtonClassName, "hidden bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border-emerald-500/30", isWide && "sm:inline-flex")}
                       onClick={handleCopyToProfile}
                       disabled={isCopyPending}
                   >
                       <Copy className="w-4 h-4" />
                       <span className={mobileTextLabelClassName}>Копіювати</span>
                   </Button>
               )}
              {isPublicView && editShareToken && (
                <Button
                  size="sm"
                  variant="secondary"
                  className={`${mobileTextButtonClassName} bg-sky-600/20 text-sky-200 hover:bg-sky-600/30 border-sky-500/30`}
                  onClick={handleAcceptEditAccess}
                  disabled={isAcceptPending}
                >
                  <Pencil className="w-4 h-4" />
                  <span className={mobileTextLabelClassName}>Редагувати</span>
                </Button>
              )}
              <PrintCharacterDialog
                persId={localPers.persId}
                characterName={localPers.name ?? "character"}
                disabled={isCopyPending}
                shareToken={isPublicView ? shareToken : undefined}
                open={printOpen}
                onOpenChange={setPrintOpen}
                triggerClassName={cn(mobileIconButtonClassName, hasMoreMenu && "hidden", hasMoreMenu && isWide && "sm:inline-flex")}
                triggerLabel="Друк"
                triggerLabelClassName="sr-only"
              />
               {!isReadOnly && (
                 <RestButton
                   pers={localPers}
                   onPersUpdate={setLocalPers}
                   onGroupedFeaturesRefresh={() => refreshGroupedFeatures()}
                   onRestQueued={showQueuedOperations}
                   triggerClassName={cn(mobileIconButtonClassName, isWide && "sm:w-auto sm:gap-2 sm:px-3")}
                   triggerLabel="Відпочинок"
                   triggerLabelClassName={cn("sr-only", isWide && "sm:not-sr-only")}
                   triggerChevronClassName={cn("hidden h-3 w-3", isWide && "sm:block")}
                 />
               )}
               {canShareFromSheet && (
                 <ShareDialog
                   persId={localPers.persId}
                   open={shareOpen}
                   onOpenChange={setShareOpen}
                   triggerVariant="secondary"
                   triggerClassName={cn(mobileIconButtonClassName, "hidden text-slate-200", isWide && "sm:inline-flex")}
                   triggerLabel="Поділитися"
                   triggerLabelClassName="sr-only"
                 />
               )}
               {canChangeWorldLook && (
                 <Button size="sm" variant="secondary" className={cn(mobileIconButtonClassName, "hidden text-slate-200", isWide && "sm:inline-flex")} aria-label="Зовнішність у 3D" title="Зовнішність у 3D" onClick={() => setWorldLookOpen(true)}>
                   <Box className="h-4 w-4" aria-hidden />
                 </Button>
               )}
               {!isReadOnly && (
                 <Button
                   size="sm"
                   variant="secondary"
                   className={cn(mobileTextButtonClassName, "hidden bg-indigo-600/20 hover:bg-indigo-600/30 border-indigo-500/30", isWide && "sm:inline-flex")}
                   onClick={handleLevelUp}
                   disabled={pers.level >= 20 || isLevelUpPending || isCopyPending || isRenamePending}
                   title={pers.level >= 20 ? "Досягнуто максимального рівня — 20" : undefined}
                 >
                   {isLevelUpPending ? (
                     <Loader2 className="w-4 h-4 animate-spin" />
                   ) : (
                     <ArrowUpCircle className="w-4 h-4" />
                   )}
                   <span className={mobileTextLabelClassName}>{pers.level >= 20 ? "Максимальний рівень" : "Підняти рівень"}</span>
                 </Button>
               )}
               {hasMoreMenu && (
                 <DropdownMenu>
                   <DropdownMenuTrigger asChild>
                     <Button size="sm" variant="secondary" className={cn(mobileIconButtonClassName, isWide && "sm:hidden")} aria-label="Ще дії">
                       <Ellipsis className="h-4 w-4" aria-hidden />
                     </Button>
                   </DropdownMenuTrigger>
                   <DropdownMenuContent align="end" className="min-w-44">
                     <DropdownMenuItem className="min-h-11 gap-2.5" onClick={() => setPrintOpen(true)}>
                       <Printer className="h-4 w-4" aria-hidden />
                       Друк
                     </DropdownMenuItem>
                     {canChangeWorldLook && (
                       <DropdownMenuItem className="min-h-11 gap-2.5" onClick={() => setWorldLookOpen(true)}>
                         <Box className="h-4 w-4" aria-hidden />
                         Зовнішність у 3D
                       </DropdownMenuItem>
                     )}
                     {canShareFromSheet && (
                       <DropdownMenuItem className="min-h-11 gap-2.5" onClick={() => setShareOpen(true)}>
                         <Share2 className="h-4 w-4" aria-hidden />
                         Поділитися
                       </DropdownMenuItem>
                     )}
                     {canShareFromSheet && isWide && (
                       <DropdownMenuItem className="min-h-11 gap-2.5" onClick={() => setHistoryOpen(true)}>
                         <History className="h-4 w-4" aria-hidden />
                         Історія рівнів
                       </DropdownMenuItem>
                     )}
                     {isPublicView && (
                       <DropdownMenuItem className="min-h-11 gap-2.5" onClick={handleCopyToProfile} disabled={isCopyPending}>
                         <Copy className="h-4 w-4" aria-hidden />
                         Копіювати
                       </DropdownMenuItem>
                     )}
                   </DropdownMenuContent>
                 </DropdownMenu>
               )}
             </div>
           </div>
       </div>
      
      <div className="flex-1 min-h-0 md:pb-0 md:overflow-hidden">
        <CharacterCarousel pers={localPers} spellcastingSources={spellcastingSources} onPersUpdate={setLocalPers} groupedFeatures={localGroupedFeatures} isReadOnly={isReadOnly} reloadFeatures={reloadFeatures} isEmbedded={isEmbedded} />
      </div>
      {isPublicView && signInDialog}
      <StatesSheet />
      {canChangeWorldLook && <HeroLookDialog persId={localPers.persId} name={localPers.name} portraitUrl={localPers.portraitKey ? buildMediaImageUrl(localPers.portraitKey, "full") : null} isOpen={worldLookOpen} onOpenChange={setWorldLookOpen} onPortraitChange={(portraitKey) => setLocalPers((prev) => ({ ...prev, portraitKey }))} />}
    </div>
    </SheetStatesProvider>
    </CharacterSourceBuildContext.Provider>
  );
}
