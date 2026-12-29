import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { EditionAccentTitle } from "@/components/ui/EditionAccent";
import { ContentImage } from "@/components/no-ai/ContentImage";
import SignInDialog from "@/lib/components/auth/SignInDialog";
import { cn } from "@/lib/utils";
import type { Edition } from "@/rules/route-helpers";
import type { GameSessionListItem } from "@/server/db/game-sessions";
import { GameRoomsArt } from "./GameRoomsArt";
import { FocusNewRoomFormButton, GameSessionsHome } from "./GameSessionsHome";
import { RevealOnScroll } from "./RevealOnScroll";

type Shot = { file: string; width: number; height: number; alt: string };

const SHOTS = {
  room: { file: "world-cave", width: 1512, height: 773, alt: "3D-бій у соляній печері: партія проти нежиті, гоблінів і огра, трекер ходів і лист персонажа поруч" },
  phone: { file: "world-phone", width: 540, height: 771, alt: "3D-сцена на телефоні гравця: кімната без даху й вибух Вогнекулі" },
  fogGm: { file: "world-fog-gm", width: 560, height: 440, alt: "3D-будинок очима майстра: видно і дім, і все довкола" },
  fogPlayer: { file: "world-fog-player", width: 560, height: 440, alt: "Той самий будинок очима гравця: видно лише те, що поряд із героями" },
  cast: { file: "world-cast", width: 1100, height: 489, alt: "Вогнекуля наведена в 3D: зона вибуху накриває героїв і гоблінів, і сайт попереджає, кого зачепить" },
  wand: { file: "cast-wand", width: 612, height: 243, alt: "Магічна паличка на картці заклинання Вогнекуля" },
  enemyAction: { file: "enemy-action", width: 1100, height: 145, alt: "Рядок дії у статблоці з кнопками кидка атаки й шкоди" },
  enemyJournal: { file: "enemy-journal", width: 780, height: 742, alt: "Журнал: Вогнекуля з ряткидком і шкодою для кожної цілі окремо" },
  enemyRoll: { file: "enemy-roll", width: 700, height: 796, alt: "Картка кидка атаки ворога з результатом «Промах»" },
  initiative: { file: "initiative", width: 544, height: 791, alt: "Трекер бою: порядок ініціативи зі станами учасників" },
  homebrew: { file: "homebrew-check", width: 900, height: 458, alt: "Блок «Що кидатиметься в кампанії» у формі власної істоти" },
  worldScene: { file: "world-scene", width: 1440, height: 860, alt: "Кампанія з 3D-сценою: дощ, міст над урвищем, дім із кімнатою всередині та лист персонажа поруч" },
  worldMill: { file: "world-mill", width: 1098, height: 692, alt: "3D-млин із водяним колесом, річкою та водоспадом під дощем" },
  worldEditor: { file: "world-editor", width: 1440, height: 860, alt: "Редактор 3D-світу з інструментами кімнат, стін, дахів і рельєфу" },
  worldHero: { file: "world-hero", width: 1200, height: 900, alt: "3D-герой із лютнею за спиною біля дверей млина" },
} satisfies Record<string, Shot>;

const CAT_BREEDS = [
  { file: "cat-maine-coon", name: "Мейн-кун" },
  { file: "cat-ragdoll", name: "Регдол" },
  { file: "cat-british", name: "Британська" },
  { file: "cat-siamese", name: "Сіамська" },
  { file: "cat-persian", name: "Перська" },
  { file: "cat-sphynx", name: "Сфінкс" },
].map(({ file, name }) => ({ name, shot: { file, width: 266, height: 436, alt: `3D-табаксі породи «${name}»` } }));

const CAT_ENTRANCES = ["", "[--reveal-delay:90ms]", "[--reveal-delay:180ms]", "[--reveal-delay:270ms]", "[--reveal-delay:360ms]", "[--reveal-delay:450ms]"]
  .map((delay, index) => cn("landing-pop", delay, index % 2 ? "[--reveal-tilt:9deg]" : "[--reveal-tilt:-9deg]"));

const SHOT_FRAME = "h-auto w-full rounded-2xl border border-white/10 shadow-2xl shadow-black/50";
const FEATURE_TITLE = "font-rpg-display text-3xl leading-tight text-slate-50 lg:text-4xl";
const FEATURE_TEXT = "max-w-prose text-base leading-relaxed text-slate-300 lg:text-lg";
const LANDING_RHYTHM = "space-y-20 lg:space-y-32";
const CTA_SIZE = "h-12 w-full px-8 text-base sm:w-auto";

export function GameRoomsContent({ sessions, edition }: { sessions: GameSessionListItem[] | null; edition: Edition }) {
  if (sessions === null) return <GuestLanding edition={edition} />;
  if (sessions.some((session) => !session.isArchived)) return <RoomsAboveFeatures sessions={sessions} />;
  return <FirstRoomLanding sessions={sessions} edition={edition} />;
}

function GuestLanding({ edition }: { edition: Edition }) {
  const signIn = <SignInDialog analyticsTrigger="game" trigger={<Button type="button" size="lg" className={CTA_SIZE}>Увійти й створити кампанію</Button>} />;
  return (
    <div className={LANDING_RHYTHM}>
      <RoomsHero edition={edition} action={signIn} />
      <RoomsFeatures />
      <section aria-labelledby="game-rooms-sign-in" className="landing-reveal mx-auto max-w-xl space-y-5 text-center">
        <h2 id="game-rooms-sign-in" className={FEATURE_TITLE}>Зберіть партію за одним посиланням</h2>
        <p className="text-base text-slate-300">Увійдіть, щоб створити кампанію для своєї партії або приєднатися за запрошенням.</p>
        {signIn}
      </section>
    </div>
  );
}

function FirstRoomLanding({ sessions, edition }: { sessions: GameSessionListItem[]; edition: Edition }) {
  const createLabel = sessions.length ? "Створити кампанію" : "Створити першу кампанію";
  return (
    <div className={LANDING_RHYTHM}>
      <RoomsHero edition={edition} action={<FocusNewRoomFormButton label={createLabel} className={CTA_SIZE} />} />
      <RoomsFeatures />
      <div className="mx-auto max-w-3xl">
        <GameSessionsHome sessions={sessions} />
      </div>
    </div>
  );
}

function RoomsAboveFeatures({ sessions }: { sessions: GameSessionListItem[] }) {
  return (
    <div className={LANDING_RHYTHM}>
      <div className="mx-auto max-w-3xl">
        <GameSessionsHome sessions={sessions} />
      </div>
      <section aria-labelledby="game-rooms-features" className="space-y-8 border-t border-white/10 pt-12 lg:space-y-14 lg:pt-16">
        <h2 id="game-rooms-features" className="font-rpg-display text-3xl text-slate-50">Що вміють кампанії</h2>
        <RoomsFeatures />
      </section>
    </div>
  );
}

function RoomsHero({ edition, action }: { edition: Edition; action: ReactNode }) {
  return (
    <section aria-labelledby="game-rooms-hero" className="space-y-8 lg:space-y-10">
      <div className="max-w-4xl space-y-5">
        <h2 id="game-rooms-hero" className="landing-emerge font-rpg-display text-5xl leading-[1.05] lg:text-7xl">
          <EditionAccentTitle edition={edition}>Бій, який рахує себе сам</EditionAccentTitle>
        </h2>
        <p className="landing-hero-rise max-w-2xl text-lg leading-relaxed text-slate-200 [--reveal-delay:250ms] lg:text-xl">
          Мапа у 2D чи 3D, туман війни, ініціатива й кидки всієї партії за одним посиланням. Лист персонажа вже тут, тож заклинання летить із нього просто на мапу.
        </p>
        <div className="landing-hero-rise flex flex-col gap-4 pt-1 [--reveal-delay:400ms] sm:flex-row sm:items-center">
          {action}
          <p className="max-w-md text-sm text-slate-400">
            Гравцям нічого встановлювати не треба: майстер надсилає посилання, і кампанія відкривається на телефоні чи компʼютері.
          </p>
        </div>
      </div>
      <GameRoomsArt>
        <div className="landing-straighten relative lg:pb-10">
          <LandingShot shot={SHOTS.room} sizes="1120px" entrance="landing-emerge [--reveal-delay:360ms]" className="hidden lg:block" />
          <LandingShot shot={SHOTS.phone} sizes="(min-width: 1024px) 208px, 300px" priority entrance="landing-emerge [--reveal-delay:620ms]" className="landing-float mx-auto max-w-[300px] rounded-[1.75rem] border-white/20 lg:absolute lg:bottom-0 lg:right-8 lg:w-52 lg:max-w-none" />
        </div>
      </GameRoomsArt>
    </section>
  );
}

function RoomsFeatures() {
  return (
    <div className={LANDING_RHYTHM}>
      <RevealOnScroll />
      <WorldFeature />
      <FogFeature />
      <FeatureRow
        title="Заклинання летить просто з листа"
        text="Натисніть магічну паличку на картці заклинання й оберіть цілі на мапі: Магічний дротик — по кількох істотах, Благословення — на союзників, Вогнекуля — на область. Слот заклинань витрачається, ряткидки кидаються, шкода рахується."
        visual={
          <div className="relative lg:pb-20">
            <LandingShot shot={SHOTS.cast} sizes="(min-width: 1024px) 544px, 100vw" className="landing-burst" />
            <LandingShot shot={SHOTS.wand} sizes="306px" className="landing-left [--reveal-delay:450ms] mt-3 max-w-[306px] lg:absolute lg:bottom-0 lg:left-6 lg:mt-0" />
          </div>
        }
      />
      <EnemyTurnFeature />
      <FeatureRow
        isReversed
        title="Ініціатива розставляється сама"
        text="Почніть бій — і порядок ходів уже готовий. Будь-яке значення можна змінити. Стани й ряткидки від смерті видно просто під токенами."
        visual={<LandingShot shot={SHOTS.initiative} sizes="320px" className="landing-unroll mx-auto max-w-[320px]" />}
      />
      <FeatureRow
        title="Свої чудовиська теж воюють"
        text="Опишіть дії істоти звичайним текстом. Сайт сам знайде атаки, ряткидки, області й шкоду, а знизу покаже, як це зрозумів, ще до того, як істота вийде на стіл."
        visual={<LandingShot shot={SHOTS.homebrew} sizes="(min-width: 1024px) 544px, 100vw" className="landing-right" />}
      />
      <UnfinishedNote />
    </div>
  );
}

function WorldFeature() {
  return (
    <div className="space-y-12 lg:space-y-20">
      <section className="space-y-8">
        <div className="landing-reveal max-w-3xl space-y-3">
          <h3 className={FEATURE_TITLE}>Ваш світ — у 3D</h3>
          <p className={FEATURE_TEXT}>
            Будинки з кімнатами всередині, рельєф, вода, погода й світло. Дах і стіни не заважають бачити, що відбувається всередині, а понад тисяча заклинань показують свою зону просто на землі. 2D-мапи нікуди не зникли.
          </p>
        </div>
        <GameRoomsArt>
          <div className="space-y-4">
            <LandingShot shot={SHOTS.worldScene} sizes="(min-width: 1152px) 1120px, 100vw" entrance="landing-open" className="hidden sm:block" />
            <div className="grid gap-4 sm:grid-cols-2">
              <CaptionedShot shot={SHOTS.worldMill} caption="Дощ, річка й водоспад" className="landing-left" />
              <CaptionedShot shot={SHOTS.worldEditor} caption="Світ будується в редакторі" className="landing-right [--reveal-delay:120ms]" />
            </div>
          </div>
        </GameRoomsArt>
      </section>
      <FeatureRow
        title="Герой виглядає як ваш персонаж"
        text="Кожна раса сайту має 3D-тіло, а клас одягає героя. Обличчя, шкіру й волосся можна змінити під себе."
        visual={<LandingShot shot={SHOTS.worldHero} sizes="(min-width: 1024px) 544px, 100vw" className="landing-right" />}
      />
      <section className="space-y-8">
        <div className="landing-reveal max-w-3xl space-y-3">
          <h3 className={FEATURE_TITLE}>А киці — з породами</h3>
          <p className={FEATURE_TEXT}>Табаксі мають шість порід: у кожної свій окрас, пухнастість, морда й вуха.</p>
        </div>
        <GameRoomsArt>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {CAT_BREEDS.map(({ name, shot }, index) => <CaptionedShot key={name} shot={shot} caption={name} sizes="(min-width: 640px) 16vw, 33vw" className={CAT_ENTRANCES[index]} />)}
          </div>
        </GameRoomsArt>
      </section>
    </div>
  );
}

function FogFeature() {
  return (
    <section className="space-y-8">
      <div className="landing-reveal max-w-3xl space-y-3">
        <h3 className={FEATURE_TITLE}>Майстер бачить усе, гравці — лише те, що ви відкрили</h3>
        <p className={FEATURE_TEXT}>
          Понад 500 готових мап або ваша власна. Сцени готуються наперед і вмикаються одним натиском. Сітка тримає дальність, області й масштаб токенів, вороги й союзники стають на мапу, а туман війни розсіюється там, куди дійшла партія.
        </p>
      </div>
      <GameRoomsArt>
        <div className="grid gap-4 sm:grid-cols-2">
          <CaptionedShot shot={SHOTS.fogGm} caption="Так бачить майстер" />
          <CaptionedShot shot={SHOTS.fogPlayer} caption="Так бачить гравець" className="landing-fog [--reveal-delay:450ms]" />
        </div>
      </GameRoomsArt>
    </section>
  );
}

function EnemyTurnFeature() {
  return (
    <section className="space-y-8">
      <div className="landing-reveal max-w-3xl space-y-3">
        <h3 className={FEATURE_TITLE}>Хід ворога — кілька натисків</h3>
        <p className={FEATURE_TEXT}>
          Статблок, дія, ціль — і сайт сам кидає атаку чи ряткидок. Імунітети й опір враховані, хіти знімаються, стани накладаються, а помилку можна скасувати в журналі. Гравці бачать імʼя й картинку ворога, але ніколи не його статблок.
        </p>
      </div>
      <GameRoomsArt>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <LandingShot shot={SHOTS.enemyAction} sizes="(min-width: 1024px) 552px, 100vw" className="landing-deal" />
            <LandingShot shot={SHOTS.enemyJournal} sizes="(min-width: 1024px) 552px, 100vw" className="landing-deal [--reveal-delay:160ms]" />
          </div>
          <LandingShot shot={SHOTS.enemyRoll} sizes="552px" className="landing-deal hidden [--reveal-delay:320ms] lg:block" />
        </div>
      </GameRoomsArt>
    </section>
  );
}

function FeatureRow({ title, text, visual, isReversed = false }: { title: string; text: string; visual: ReactNode; isReversed?: boolean }) {
  return (
    <section className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
      <div className={cn("landing-reveal space-y-3", isReversed && "lg:order-2")}>
        <h3 className={FEATURE_TITLE}>{title}</h3>
        <p className={FEATURE_TEXT}>{text}</p>
      </div>
      <GameRoomsArt>{visual}</GameRoomsArt>
    </section>
  );
}

function UnfinishedNote() {
  return (
    <section className="landing-reveal max-w-3xl space-y-3 border-l-2 border-white/15 pl-5">
      <h3 className="font-rpg-display text-2xl text-slate-50">Що ще в роботі</h3>
      <ul className="space-y-1.5 text-base leading-relaxed text-slate-300">
        <li>Фамільяри, звірі слідопита й Дика форма.</li>
        <li>Підрахунок переміщення, основних і бонусних дій.</li>
        <li>Реакції: Контрчари й провокована атака.</li>
      </ul>
      <p className="text-sm text-slate-400">Кампанії нові, тож баги трапляються. Напишіть про них через «Повідомити про проблему» в меню.</p>
    </section>
  );
}

function CaptionedShot({ shot, caption, sizes = "(min-width: 640px) 50vw, 100vw", className }: { shot: Shot; caption: string; sizes?: string; className?: string }) {
  return (
    <figure className={cn("landing-reveal space-y-2", className)}>
      <LandingShot shot={shot} sizes={sizes} entrance="" />
      <figcaption className="text-sm font-semibold text-slate-300">{caption}</figcaption>
    </figure>
  );
}

function LandingShot({ shot, sizes, priority, entrance = "landing-reveal", className }: { shot: Shot; sizes: string; priority?: boolean; entrance?: string; className?: string }) {
  return <ContentImage src={`/images/games/${shot.file}.webp`} alt={shot.alt} width={shot.width} height={shot.height} sizes={sizes} priority={priority} className={cn(SHOT_FRAME, entrance, className)} />;
}
