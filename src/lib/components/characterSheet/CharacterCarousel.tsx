"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type UIEvent } from "react";
import dynamic from "next/dynamic";
import { PersWithRelations } from "@/lib/actions/pers";
import { useSheetFeatureUses } from "./useSheetFeatureUses";
import { PinnedSheetResources } from "./PinnedSheetResources";
import MainStatsSlide from "./slides/MainStatsSlide";
import { listSlidesToMount } from "./carousel-slide-window";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CharacterFeaturesGroupedResult } from "@/lib/actions/pers";
import { Swiper, SwiperSlide } from "swiper/react";
import type { Swiper as SwiperType } from "swiper";
import "swiper/css";
import { buildBeastFormPers, buildBeastFormStatblock, listBeastAbilities } from "@/lib/logic/beast-form";
import { BeastFormBar, type BeastSheetLayer } from "./BeastFormBar";
import { CreatureStatblockCard } from "@/components/bestiary/CreatureStatblockCard";
import type { BeastFormView } from "./BeastFormMarks";
import { useWildshapeState } from "./useWildshapeState";
import { applyActiveStates } from "@/lib/logic/active-states";
import type { SpellSource } from "@/rules/spell-sources";
import { runWhenIdle } from "@/lib/run-when-idle";
import { ChunkLoadBoundary } from "@/components/errors/ChunkLoadBoundary";
import { SlideNotSavedNotice } from "./SlideNotSavedNotice";
import { cn } from "@/lib/utils";
import { useRoomBlessedPers } from "@/lib/components/game/room-blessing";
import { useRoomBeastHitPoints } from "@/lib/components/game/useRoomHeroState";

export const LAZY_SLIDE_LOADERS = {
  skills: () => import("./slides/SkillsSlide"),
  equipment: () => import("./slides/CombatSlide"),
  magic: () => import("./slides/MagicSlide"),
  features: () => import("./slides/FeaturesSlide"),
};

const SkillsSlide = dynamic(LAZY_SLIDE_LOADERS.skills);
const CombatSlide = dynamic(LAZY_SLIDE_LOADERS.equipment);
const MagicSlide = dynamic(LAZY_SLIDE_LOADERS.magic);
const FeaturesSlide = dynamic(LAZY_SLIDE_LOADERS.features);

const FIRST_SLIDE_INDEX = 0;

interface CharacterCarouselProps {
  pers: PersWithRelations;
  spellcastingSources: readonly SpellSource[];
  onPersUpdate: (next: PersWithRelations) => void;
  groupedFeatures: CharacterFeaturesGroupedResult | null;
  isReadOnly?: boolean;
  reloadFeatures?: () => void;
  /// Лист усередині іншої сторінки: колонки за шириною контейнера, вкладки й стрілки не прикріплені до вікна.
  isEmbedded?: boolean;
}

export default function CharacterCarousel({ pers, spellcastingSources, onPersUpdate, groupedFeatures, isReadOnly, reloadFeatures, isEmbedded = false }: CharacterCarouselProps) {
  const swiperRef = useRef<SwiperType | null>(null);
  const wildshape = useWildshapeState(pers.persId);
  const featureUses = useSheetFeatureUses(pers.persId, groupedFeatures, isReadOnly, wildshape.reload);
  /// У кімнаті друїд у формі грає звіром, тож спершу бачить його статблок; на сторінці листа — лист у формі.
  const [beastLayer, setBeastLayer] = useState<BeastSheetLayer>(isEmbedded ? "statblock" : "beast");
  const showBeastLayer = beastLayer !== "own";

  /// Пул використань один, а лічильників на листі два: бейдж Дикої форми зі стану форми й
  /// «Ресурси класу» на слайді Рис із серверних фіч (KR24.5). Тому вхід у форму й вихід із неї
  /// перечитують фічі — інакше слайд Рис показував би число, витрачене хвилину тому.
  /// Зворотний бік — ручна витрата — перечитує стан форми сам, через `onResourcesChanged`.
  useRoomBeastHitPoints(pers.persId, wildshape.reload);
  const activeFormId = wildshape.active?.wildshapeId ?? null;
  const seenFormId = useRef(activeFormId);
  useEffect(() => {
    if (seenFormId.current === activeFormId) return;
    seenFormId.current = activeFormId;
    reloadFeatures?.();
  }, [activeFormId, reloadFeatures]);

  /// Точка підміни одна ([Р-1](docs/o24-wildshape-second-layer/README.md)): калькулятори
  /// лишаються чистими функціями від `pers`, а навички, рятівні, КБ і швидкість
  /// перераховуються самі — секції для цього не переписуються.
  const beastForm = useMemo<BeastFormView | undefined>(() => {
    const active = wildshape.active;
    const standing = wildshape.standing;
    if (!active?.creature || !standing || !showBeastLayer) return undefined;

    return {
      layer: {
        creature: active.creature,
        /// Правила бере персонаж, не каталог: рівень друїда, коло й редакція вирішують і хіти,
        /// і КБ, і те, чиє володіння показати ([KR24.6](docs/o24-wildshape-second-layer/kr24.6-wildshape-2024.md)).
        context: standing,
        beastCurrentHp: active.beastCurrentHp,
        beastMaxHp: active.beastMaxHp,
      },
      ownPers: pers,
      beastAbilities: listBeastAbilities(active.creature),
      onChanged: wildshape.reload,
    };
  }, [wildshape.active, wildshape.standing, wildshape.reload, showBeastLayer, pers]);

  /// Стани лягають поверх звіриної форми: варвар-друїд 2014 може лютувати й звіром.
  const roomPers = useRoomBlessedPers(pers);
  const sheetPers = useMemo(
    () => applyActiveStates(beastForm ? buildBeastFormPers(roomPers, beastForm.layer) : roomPers),
    [beastForm, roomPers]
  );
  const ownPersWithStates = useMemo(() => applyActiveStates(roomPers), [roomPers]);

  type SlideId = "stats" | "skills" | "equipment" | "magic" | "features";
  type SlideDef = { id: SlideId; label: string };

  const allSlides: SlideDef[] = useMemo(
    () => [
      { id: "stats", label: "Головна" },
      { id: "skills", label: "Навички" },
      { id: "equipment", label: "Спорядження" },
      { id: "magic", label: "Магія" },
      { id: "features", label: "Фічі" },
    ],
    []
  );

  const [currentIndex, setCurrentIndex] = useState(0);

  /// Телефон показує один слайд із пʼяти, а змонтовані всі пʼять важили б на кожному тапі:
  /// відкриття будь-якої модалки перераховує стилі всього документа. Слайд монтується, коли
  /// його видно, сусідні — у вільний час, щоб свайп не відкривав порожнечу. Відвіданий
  /// лишається змонтованим: інакше губився б його стан (пошук, розгорнуті секції).
  const [mountedSlides, setMountedSlides] = useState<ReadonlySet<number>>(() => new Set([FIRST_SLIDE_INDEX]));
  const mountSlides = useCallback((indexes: readonly number[]) => {
    setMountedSlides((mounted) => (indexes.every((index) => mounted.has(index)) ? mounted : new Set([...mounted, ...indexes])));
  }, []);

  const mountSlidesAround = useCallback(
    (swiper: SwiperType) => {
      const { visible, neighbours } = listSlidesToMount(swiper.realIndex, findSlidesPerView(swiper), allSlides.length);
      mountSlides(visible);
      runWhenIdle(() => mountSlides(neighbours), 2000);
    },
    [allSlides.length, mountSlides],
  );

  useEffect(() => {
    const swiper = swiperRef.current;
    if (!swiper) return;
    if (isEmbedded) {
      mountSlidesAround(swiper);
      return;
    }
    if (window.matchMedia("(min-width: 1024px)").matches) {
      swiper.slideToLoop(4, 0);
      setCurrentIndex(4);
    } else if (window.matchMedia("(min-width: 768px)").matches) {
      swiper.slideToLoop(0, 0);
      setCurrentIndex(0);
    }
    mountSlidesAround(swiper);
  }, [isEmbedded, mountSlidesAround]);

  /// Tab і пошук на сторінці ведуть у прихований слайд: браузер прокручує саму карусель, і лист лишається зсунутим.
  const openHiddenSlide = (slideIndex: number) => {
    const swiper = swiperRef.current;
    if (!swiper) return;
    swiper.el.scrollLeft = 0;
    swiper.slideToLoop(slideIndex % allSlides.length, 0);
  };

  const openFocusedSlide = (event: FocusEvent<HTMLElement>) => {
    const swiper = swiperRef.current;
    const slide = event.target.closest<HTMLElement>(".swiper-slide");
    if (!swiper || !slide) return;
    const slideIndex = Number(slide.dataset.swiperSlideIndex);
    const { visible } = listSlidesToMount(swiper.realIndex, findSlidesPerView(swiper), allSlides.length);
    if (!visible.includes(slideIndex)) openHiddenSlide(slideIndex);
  };

  const openScrolledSlide = (event: UIEvent<HTMLElement>) => {
    const swiper = swiperRef.current;
    if (!swiper || event.target !== swiper.el || swiper.el.scrollLeft === 0) return;
    openHiddenSlide(swiper.realIndex + Math.ceil(swiper.el.scrollLeft / swiper.slidesGrid[1]));
  };

  /// Спорядження, магія й риси лишаються персонажевими: обладунок у формі злився з подобою,
  /// заклинальна характеристика ніколи не Сила й не Спритність, а риси форма не міняє. Туди
  /// їде власний лист — щоб підміна не протекла в те, що вона змінювати не мусить. Стани рис
  /// спорядження все ж бачить: Робота клинком і бонус шкоди Люті живуть у зброї.
  const renderSlide = (id: SlideId) => {
    if (id === "stats") return <MainStatsSlide pers={sheetPers} onPersUpdate={onPersUpdate} isReadOnly={isReadOnly} beastForm={beastForm} isInRoom={isEmbedded} onFallen={wildshape.active ? wildshape.reload : undefined} pinnedResources={<PinnedSheetResources pers={pers} groupedFeatures={groupedFeatures} featureUses={featureUses} isReadOnly={isReadOnly} onPersUpdate={onPersUpdate} />} />;
    if (id === "skills") return <SkillsSlide pers={sheetPers} onPersUpdate={onPersUpdate} isReadOnly={isReadOnly} beastForm={beastForm} />;
    if (id === "equipment") return <CombatSlide pers={ownPersWithStates} onPersUpdate={onPersUpdate} isReadOnly={isReadOnly} wildshape={wildshape} />;
    if (id === "magic") return <MagicSlide pers={ownPersWithStates} spellcastingSources={spellcastingSources} onPersUpdate={onPersUpdate} isReadOnly={isReadOnly} onFeaturesChanged={reloadFeatures} />;
    if (id === "features") return <FeaturesSlide pers={pers} onPersUpdate={onPersUpdate} groupedFeatures={groupedFeatures} isReadOnly={isReadOnly} featureUses={featureUses} onFeaturesChanged={reloadFeatures} />;
    return null;
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {wildshape.active?.creature && (
        <BeastFormBar
          creature={wildshape.active.creature}
          is2024={wildshape.standing?.ruleset === "RULES_2024"}
          layer={beastLayer}
          onLayerChange={setBeastLayer}
        />
      )}

      {/* Content */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <div onFocusCapture={openFocusedSlide} onScrollCapture={openScrolledSlide} className={cn("h-full min-h-0", isEmbedded ? "absolute inset-0 px-3 pb-2 pt-3" : "px-3 pt-3 pb-16 md:px-4 md:pt-4 md:pb-2 md:absolute md:inset-0")}>
          <Swiper
            onSwiper={(swiper) => {
              swiperRef.current = swiper;
            }}
            onSlideChange={(swiper) => {
              if (currentIndex !== swiper.realIndex) {
                setCurrentIndex(swiper.realIndex);
              }
              mountSlidesAround(swiper);
            }}
            loop={true}
            speed={400}
            touchRatio={1.2}
            grabCursor={true}
            watchSlidesProgress={true}
            slidesPerView={1}
            spaceBetween={12}
            breakpointsBase={isEmbedded ? "container" : "window"}
            breakpoints={{
              768: {
                slidesPerView: 2,
                spaceBetween: 16,
              },
              1024: {
                slidesPerView: 3,
                spaceBetween: 16,
              },
            }}
            className="h-full w-full select-none"
          >
            {allSlides.map((slide, index) => (
              <SwiperSlide key={slide.id} className="h-full">
                <div className="bg-slate-900/90 backdrop-blur-sm border border-white/10 rounded-xl shadow-2xl shadow-black/30 h-full min-h-0 overflow-hidden">
                  <div className="h-full min-h-0 overflow-y-auto" style={{ scrollBehavior: "smooth" }}>
                    {/* Своя межа на слайд: підвантаження чанка, що підвісило б карусель, змусило б
                        React перезапустити її layout-ефекти, а swiper/react — створити Swiper
                        заново на першому слайді. */}
                    <Suspense fallback={null}>
                      <ChunkLoadBoundary fallback={<SlideNotSavedNotice />}>
                        {mountedSlides.has(index) ? renderSlide(slide.id) : null}
                      </ChunkLoadBoundary>
                    </Suspense>
                  </div>
                </div>
              </SwiperSlide>
            ))}
          </Swiper>
          {beastLayer === "statblock" && beastForm ? (
            <div className={cn("absolute inset-0 z-10 overflow-y-auto overscroll-contain bg-slate-950 px-3 pt-3", isEmbedded ? "pb-3" : "pb-16 md:pb-3")}>
              <CreatureStatblockCard creature={buildBeastFormStatblock(beastForm.layer.creature, sheetPers)} is2024={beastForm.layer.context.ruleset === "RULES_2024"} rollName={pers.name} />
            </div>
          ) : null}

          {isEmbedded ? null : (<>
          <Button
            className="hidden md:flex fixed md:left-28 top-1/2 -translate-y-1/2 bg-slate-900/50 hover:bg-slate-800/60 border border-white/20 text-white rounded-full md:w-12 md:h-12 p-0 shadow-xl z-10"
            size="icon"
            aria-label="Попередній слайд"
            onClick={() => {
              swiperRef.current?.slidePrev(100);
            }}
          >
            <ChevronLeft className="md:w-6 md:h-6" />
          </Button>
          <Button
            className="hidden md:flex fixed md:right-6 top-1/2 -translate-y-1/2 bg-slate-900/50 hover:bg-slate-800/60 border border-white/20 text-white rounded-full md:w-12 md:h-12 p-0 shadow-xl z-10"
            size="icon"
            aria-label="Наступний слайд"
            onClick={() => {
              swiperRef.current?.slideNext(100);
            }}
          >
            <ChevronRight className="md:w-6 md:h-6" />
          </Button>
          </>)}
        </div>
      </div>

      <div data-safe-sheet-tabs className={cn(isEmbedded ? "shrink-0" : "fixed bottom-[calc(75px+env(safe-area-inset-bottom,0px))] left-0 w-full md:sticky md:bottom-0", "z-20 border-t border-white/10 bg-slate-900/95 backdrop-blur-xl px-2 py-2 shadow-xl shadow-black/30")}>
        <div className="mx-auto max-w-5xl flex items-center justify-center gap-1">
          {allSlides.map((s, idx) => {
            const active = idx === currentIndex;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (beastLayer === "statblock") setBeastLayer("beast");
                  swiperRef.current?.slideToLoop(idx);
                }}
                className={
                  "px-2 py-1 rounded-md text-[10px] sm:text-xs transition border max-md:min-h-10 max-md:min-w-10 " +
                  (active
                    ? "bg-indigo-500/20 border-indigo-400/40 text-indigo-100"
                    : "bg-white/5 border-white/10 text-slate-200/80 hover:bg-white/10")
                }
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function findSlidesPerView(swiper: SwiperType): number {
  const perView = swiper.params.slidesPerView;
  return typeof perView === "number" ? perView : 1;
}
