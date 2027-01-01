import type { GlyphMotion, GlyphName } from "./glyphs";
import type { PlantForm } from "./plant-forms";
import type { PlateSet } from "./plate-sets";
import type { PropAim, PropForm, PropMatter, PropMotion } from "./prop-forms";
import type { SignForm } from "./sign-forms";
import type { StructureForm } from "./structure-plans";

/// Складники показу: з них збирається кожне заклинання, тож нове описують даними, а не кодом.
/// Час у мс. start — замах, flight — зліт снаряда, impact — дотик; за кілька цілей дотик у кожної свій.
type Moment = { from: "start" | "flight" | "impact"; at: number; lasts: number };
type Place = { place: "hand" | "source" | "center" | "targets" };
/// Крок лише для влучання, лише для промаху або для обох.
/// isNearby: «цілі» — це всі, хто стоїть довкола заклинача, а не ті, по кому кидали.
type Condition = { when?: "hit" | "miss"; isNearby?: boolean };

export type GatherStep = Moment & Condition & { kind: "gather"; size: number; motes: number; swirl: number };
/// З чого полумʼя: bright світиться барвами палітри (core у серці, body довкола); black — непрозоре тіло кольору dark, а світиться лише рваний край барвою body.
export type FlameMatter = "bright" | "black";
export type FlightStep = Condition & {
  kind: "flight"; from: "flight"; at: number;
  path: "straight" | "arc" | "wander"; head: "flame" | "dart" | "void" | "shaft" | "orb" | "stream" | "drops" | "snowballs"; width: number; tailMs: number;
  metersPerSecond: number; minMs: number; maxMs: number; gapMs: number;
  /// Кожен кубик кидка — окремий снаряд у ту саму ціль.
  isPerDie?: boolean;
  /// back — у зворотний бік: після дотику іскра летить від цілі в долоню. crossings — скільки разів перелетить (1 — лише назад, 3 — назад, знову туди й назад); на час дотику не впливає.
  /// fall — лише для head "stream": полумʼя падає на ціль згори, а не летить з руки. Час падіння міряє відстань до заклинача, тож став minMs і maxMs однаковими.
  course?: "back" | "fall"; crossings?: number;
  /// head "drops" — дві краплі рідини, що дорогою зливаються в одну; width — радіус краплі в метрах.
  /// Лише для head "stream": суцільний обʼємний струмінь від руки до цілі, width — його товщина в метрах, tailMs — скільки горить після дотику. Типово bright.
  burns?: FlameMatter;
  /// Лише для head "snowballs": скільки грудок летить урозсип у тіла й у землю зони; width — поперечник грудки, tailMs — скільки сніг тримається на одязі й землі.
  balls?: number;
  /// Річ, що летить: уламок, лист чи ніж.
  carries?: { chip: Chip; size: number };
};
export type BeamStep = Moment & Condition & { kind: "beam"; path: "jagged" | "woven" | "vine" | "void"; along: "volume" | "targets" | "links"; width: number; branches: number };
/// chill — морозний подих із самих пальців: густий біля руки, далі стелиться по землі й рветься.
export type CloudLook = "fire" | "frost" | "mist" | "glow" | "murk" | "jet" | "pillar" | "blaze" | "chill";
/// Тіла, що стоять на підлозі: funnel — лійка вітру, gas — важка хмара, що повзе по землі, shaft — стовп світла згори.
export type VolumeLook = "funnel" | "gas" | "shaft";
/// Норов важкої хмари. heap — купчаста, повзе в усі боки; bank — низький вал, що котиться краєм уперед; seethe — густа маса, що поволі здіймається куполами; steam — цівки зі щілин у землі, що вгорі зливаються в серпанок;
/// boil — чорні клуби з жаром усередині; shroud — темна баня, з якої проступають обличчя; draft — смуги пилу за вітром, що завертає; surge — чорний вал, що котиться від середини до краю зони;
/// creep — низька мряка, що повзе від тіла до тіла (meters — півширини, opensMs — один перехід); window — нічна хмара сідає на голову й розкривається вікном у зоряне небо.
export type GasForm = "heap" | "bank" | "seethe" | "steam" | "boil" | "shroud" | "draft" | "surge" | "creep" | "window";
/// Норов стовпа світла. beam — рівний стовп із пилом; storm — крутиться полотнищами й сиплеться дощем; triad — три стовпи довкола місця, що спалахують по черзі; well — бʼє з землі вгору довкола постаті;
/// ray — смуга з долоні вздовж лінії правила до першої перешкоди, tall тоді — її довжина.
export type LightForm = "beam" | "storm" | "triad" | "well" | "ray";
/// meters: null — точно межі обʼєму правила.
export type CloudStep = Moment & Condition & Place & {
  kind: "cloud"; look: CloudLook | VolumeLook; meters: number | null; opensMs: number; swirl: number; strength: number;
  /// Лише для VolumeLook, у метрах: висота тіла й на скільки його верх відходить убік.
  tall?: number; lean?: number;
  /// Лише для creep: мряка йде на висоті цієї частини тіла, а не по підлозі.
  on?: BodyPart;
  /// Для gas типово heap, для shaft — beam.
  form?: GasForm | LightForm;
  /// Власне світло речовини: 0 — пил, 1 — вогонь.
  glow?: number;
  palette?: EffectPalette;
};
/// opensMs — частинки їдуть на хребті хвилі, що за цей час доходить до межі зони.
/// chip — не іскра, а непрозорий шматок речовини, що перевертається в польоті.
export type Chip = "card" | "leaf" | "petal" | "feather" | "blade" | "coin" | "grain" | "shard";
export type SparksStep = Moment & Condition & Place & { kind: "sparks"; form: "ball" | "cone" | "rise" | "fan" | "swirl" | "inward"; opensMs?: number; amount: number; speed: number; pull: number; size: number; tint: keyof EffectPalette; chip?: Chip };
/// З чого брили; без назви — лід.
export type CrystalMatter = "ice" | "stone" | "molten";
/// meters — гроно довкола цілі, а не по всій зоні; course path — хід по землі від заклинача, що кінчається гроном біля цілі.
/// breaks — наприкінці брили розлітаються на скалки, а не просто осідають.
/// course wall і pillar — стіна завдовжки meters або стовп із радіусом meters, заввишки size, з навалених брил у осередку.
export type CrystalsStep = Moment & Condition & { kind: "crystals"; opensMs: number; amount: number; size: number; meters?: number; course?: "path" | "wall" | "pillar"; matter?: CrystalMatter; breaks?: boolean };
export type WashStep = Moment & Condition & Place & { kind: "wash"; look: "scorch" | "frost" | "light" | "ring" | "roots" | "slick" | "dust" | "blown" | "pool" | "maze" | "cracks"; meters: number | null; opensMs?: number };
export type FlashStep = Moment & Condition & Place & { kind: "flash"; strength: number; meters: number };
export type VortexStep = Moment & Condition & { kind: "vortex"; place: "source" | "center" | "targets"; turn: 1 | -1 };
/// isWhole — цілий кокон навколо тіла, інакше грань між заклиначем і нападником.
export type FacetStep = Moment & { kind: "facet"; size: number; isWhole?: boolean };
export type WeaveStep = Moment & { kind: "weave" };
export type SeamStep = Moment & { kind: "seam" };
export type SpiritsStep = Moment & { kind: "spirits"; count: number; isFell?: boolean };
/// coat — тіло лишається видним: на ньому жар розпеченого заліза або іній.
export type VeilStep = Moment & Condition & { kind: "veil"; coat?: "hot" | "rime" };
/// Слід дотику: розтин, наскрізний укол, поштовх навсібіч, іскра на підставленому залізі, розряди по тілу, стовп світла згори, промені сонця над головою.
export type SlashStep = Moment & Condition & { kind: "slash"; form: "cut" | "rake" | "thrust" | "blow" | "parry" | "arcs" | "shaft" | "sun" | "ripple"; size: number };
/// wrap — кола обіймають тіло, crown — вінець над головою, sigil — печать на землі. corners 0 — коло.
export type CirclesStep = Moment & Condition & Place & { kind: "circles"; form: "wrap" | "crown" | "sigil" | "palm"; radius: number; corners: number; count: number; isRune?: boolean; breaksAt?: number };
/// Павутина, лози чи колючки в межах зони.
/// within — корені лише в стількох метрах від середини; climbs — лоза лізе на те, що вище поруч: стіну, віз, камінь.
export type StrandsStep = Moment & { kind: "strands"; place: "center"; form: "web" | "vines" | "thorns"; amount: number; width: number; within?: number; climbs?: boolean };
/// Річ, намальована світлом: рука над місцем, клітка чи коробка навколо нього, годинник і око над головою, крила за спиною. size — у метрах.
/// Форма з glyphs.ts — плаский знак лицем до камери; лише для нього діють motion (типово rise) і stands (типово overhead; ground — горілиць на підлозі). shift зсуває намальоване лініями, але не руку, бочку й кинджали.
export type FigureStep = Moment & Condition & Place & { kind: "figure"; form: "eyes" | "hand" | "cage" | "box" | "hourglass" | "eye" | "wings" | "bones" | "glint" | "rays" | "nerves" | "barrel" | "daggers" | GlyphName; size: number; motion?: GlyphMotion; stands?: "overhead" | "face" | "chest" | "floor" | "ground"; shift?: readonly [side: number, ahead: number, up?: number]; tint?: keyof EffectPalette };
/// Подих із губ постаті: out — видих на meters уперед, in — вдих звідти, across — видих заклинача пливе до губ кожної цілі, snort — два струмені пари з ніздрів, ear — хмарка з вуха, повернутого до камери. glow 0–1 — тепло всередині пари. Кілька подихів ідуть один за одним через gapMs.
export type BreathStep = Moment & Condition & { kind: "breath"; place: "source" | "targets"; course: "out" | "in" | "across" | "snort" | "ear"; meters: number; breaths: number; gapMs: number; glow?: number };
export type SyllablesStep = Moment & Condition & { kind: "syllables"; count: number; course?: "breath" | "read" | "retold" };

/// Напівпрозора заповнена поверхня. upright — стоїть лицем до камери, а з bend (дуга в радіанах) огортає місце; dome — півкуля на всю зону; plate — лежить на землі, bend — висота валів.
/// prism — один із семи кольорових шарів: band 0–6 згори донизу, кожен займає свою сьому висоти; bend на glass-куполі — сила обрису.
/// count полотен стають по колу на відстані radius; turn — довертає все коло відносно камери; rise — низ над підлогою.
export type SurfaceStep = Moment & Condition & Place & {
  /// glass — гладке скло без рами: tint — його барва, trim — світло крайки (dark — крайки не видно); по ньому ковзає відблиск і розходяться кола від дотиків.
  kind: "surface"; look: "weave" | "cloth" | "murk" | "rock" | "pane" | "glass" | "crater" | "prism"; form: "upright" | "dome" | "plate"; motion: "fade" | "rise" | "fall" | "close" | "roll" | "sweep";
  width: number; height: number; count: number; radius: number; rise: number; turn: number; bend: number; opacity: number; tint: keyof EffectPalette; trim: keyof EffectPalette; band?: number;
};
/// Довгі рвані розломи по землі: назустріч одне одному, від осередку чи (reach) від осередку під ноги кожній цілі, ways на кожну. meters — довжина кожного, ember — жар у глибині.
export type CrackStep = Moment & Condition & { kind: "crack"; course: "converge" | "outward" | "reach"; ways: number; meters: number; width: number; ember: number };
/// Брили з неба: at — мить першого удару, далі через gapMs; meters — розкид довкола осередку, size — брила в метрах.
export type FallStep = Moment & Condition & { kind: "fall"; matter: "stone" | "molten"; rocks: number; meters: number; size: number; gapMs: number; fallMs: number };

export type BodyPart = "body" | "feet" | "shoulders" | "head";
/// Феєрверк: shells ракет злітають над осередком одна за одною через gapMs на height метрів (meters — розкид), кожна лопається кулею радіуса size, іскри падають зі слідами й освітлюють стіни.
export type FireworksStep = Moment & Condition & { kind: "fireworks"; shells: number; height: number; meters: number; size: number; gapMs: number };
/// Обʼємні язики полумʼя, що спалахують один за одним, поки триває крок: у руці, на тілі цілі чи в осередку.
export type TonguesStep = Moment & Condition & Place & {
  kind: "tongues"; burns: FlameMatter;
  /// Скільки язиків за весь крок (на тілі — наскільки густий вогонь) і висота одного в метрах.
  amount: number; size: number;
  /// Як далеко від місця вони спалахують, у метрах: 0.03 — на пальці, 0.25 — по тілу.
  spread: number;
  /// Для targets і source — яка частина тіла горить; типово body: від колін до шиї, а bright тоді горить суцільно від ступень.
  on?: BodyPart;
  /// Лише bright у center: замість окремих язиків один вогонь на землі — смуга впоперек камери чи кільце. size — висота, spread — половина товщі, meters — довжина смуги або радіус кільця; закляття-стіна в грі горить по своїй лінії й на свою висоту. Остання секунда lasts — лише дим.
  row?: { shape: "line" | "ring"; meters: number };
  /// Язики сидять по лезу меча такого розміру в руці заклинача; isRunning — біжать від руків’я до вістря й скрапують.
  blade?: number; isRunning?: boolean;
  /// Полумʼя перескакує дугою з першої цілі на кожну наступну.
  leaps?: boolean;
};
/// Справжні рослини, що проростають і розкриваються: стебло body, пелюстки edge, серцевина й світло core.
export type GrowthStep = Moment & Condition & Place & {
  kind: "growth"; form: PlantForm;
  /// Скільки рослин на кожному місці й висота найвищої в метрах.
  amount: number; size: number;
  /// Радіус на підлозі довкола місця, в метрах; 0 — одна рослина на самому місці (у руці — на долоні).
  radius: number;
  /// ring — лише по колу радіуса (типово), patch — засіяне все коло.
  sown?: "ring" | "patch";
  /// За скільки рослина розкривається; решту lasts вона стоїть, а в кінці тане.
  opensMs: number;
  /// Власне світло: 0 — звичайна рослина, 1 — пагін зі світла.
  glow: number;
  /// Колір пелюсток, коли барви edge палітри замало: лука різноколірна.
  petal?: string;
};

/// Зміна на самій поверхні: речовина барв dark і edge росте по тілу, обладунку чи зброї, а її свіжий край світиться барвою body.
export type SkinStep = Moment & Condition & {
  kind: "skin"; place: "targets" | "source";
  /// islands — окремі острівці, veins — розгалужені жилки, whole — суцільно, blindfold — густе чорнило натікає на очі повʼязкою й повзе патьоками (course, cover і glow для нього не важать), scales — луска дракона виїжджає ряд з-під ряду від ключиць до пояса й ліктів (cover — доки донизу).
  pattern: "islands" | "veins" | "whole" | "blindfold" | "scales";
  /// З чого суцільне: skin (типово) — воскова шкіра, крізь яку видно одяг; stone — широкі площини з тріщинами; bark — борозни вздовж тіла; metal — гладкий блиск; aged — шкіра й одяг блякнуть, сохнуть і вкриваються дрібними тріщинами, волосся сивіє; flush — кров приливає до шкіри від грудей, а з course down — до обличчя й шиї.
  matter?: "skin" | "stone" | "bark" | "metal" | "aged" | "flush";
  /// Звідки росте: spots — врізнобій по всьому тілу, up — від ступень, down — від голови; hand — від кривавого відбитка долоні на грудях (лише для veins).
  course: "spots" | "up" | "down" | "hand";
  /// metal — лише латний і кольчужний метал (без нього — увесь одяг), weapon — лише те, що в руках; skin — лише відкрита шкіра людиноподібного (обличчя, шия, руки), clothes — усе, крім неї.
  on: "body" | "metal" | "weapon" | "skin" | "clothes";
  /// Яку частку поверхні зрештою вкриє, 0..1 (для whole зі skin — наскільки щільний шар; stone, bark і metal завжди щільні), і як світиться край, 0..1.
  cover: number; glow: number;
  palette?: EffectPalette;
  /// За скільки розростається; решту lasts тримається, а в кінці тане.
  opensMs: number;
};

/// Де тримається річ. palm — на долоні (лише з place "hand"), wrist — довкола запʼястка, brow — на скронях, іде за головою; overhead — над тімʼям; face і chest — перед обличчям і грудьми; body — довкола середини тіла; behind — за спиною; ground — на підлозі.
export type PropStand = "palm" | "wrist" | "brow" | "overhead" | "face" | "chest" | "body" | "behind" | "ground";
/// Суцільна річ із матерії: меч, корона, дзвін, монета. count більше за 1 стає кільцем радіуса radius.
export type PropStep = Moment & Condition & Place & {
  kind: "prop"; form: PropForm; matter: PropMatter; stands: PropStand;
  /// Найдовша сторона речі в метрах.
  size: number;
  count: number;
  /// Радіус кільця і розкид за висотою, у метрах; для однієї речі обидва 0.
  radius: number; tall: number;
  /// Обертів кільця за секунду; isCrossed — кожна друга летить назустріч і нахилена навхрест.
  turns: number; isCrossed?: boolean;
  /// Кут першої речі кільця від напрямку на камеру; без нього — жереб.
  turn?: number;
  /// Куди дивиться вістря: вгору, вниз, назовні, до середини чи вздовж руху.
  points: PropAim;
  /// hang — ледь пливе, fall — падає згори, open — розкривається з нічого, close — стискається до місця, spin — крутиться й спиняється ребром, swing — гойдається на верхівці, spread — розлітається з осередку, tremble — дрижить, sprout — виростає з землі й гнеться до середини.
  motion: PropMotion;
  /// melt — тане, break — розлітається на шматки.
  ends: "melt" | "break";
  /// Головна барва, барва оздоби й частка власного світла 0..1.
  tint: keyof EffectPalette; trim: keyof EffectPalette; glow: number;
  /// За скільки річ постає; рух fall, open, close і spread триває стільки ж.
  opensMs: number;
  /// Зсув угору від місця, у метрах.
  lift?: number;
};
/// Накладки на тілі, що повторюють його позу: обладунок, камʼяні брили, кора, комір, скоби.
export type PlatesStep = Moment & Condition & {
  kind: "plates"; place: "targets" | "source"; set: PlateSet; matter: PropMatter;
  tint: keyof EffectPalette; trim: keyof EffectPalette; glow: number; ends: "melt" | "break";
  /// За скільки стають на місце всі, одна за одною.
  opensMs: number;
};
/// Рій: сотні малих тіл, що рухаються як одне.
export type SwarmStep = Moment & Condition & Place & {
  kind: "swarm"; form: "insect" | "leaf" | "debris";
  /// tint — черевце чи темний бік листка, trim — крильця чи світлий бік.
  /// whirl — кружляє вихорами, pass — один порив проносить крізь місце від заклинача, funnel — несе лійка вітру: meters, height і lean ті самі, що в неї.
  course: "whirl" | "pass" | "funnel";
  lean?: number;
  /// На скільки вихорів ділиться рій; для pass — 1.
  whirls: number;
  amount: number;
  /// Радіус усього рою в метрах; null — уся зона правила.
  meters: number | null;
  height: number; size: number; tint: keyof EffectPalette; trim: keyof EffectPalette; opensMs: number;
};
/// Стрічки повітря довкола тіла: заломлюють те, що за ними, і ловлять світло.
export type RibbonStep = Moment & Condition & {
  kind: "ribbon"; place: "source" | "targets" | "center";
  /// rings — окремі кола одне над одним, що підіймаються; spiral — безперервний завиток від ступнів угору; front — сторчова стіна повітря, що йде від заклинача вперед: radius — її шлях і ширина, width — товщина; silk — щільні шовкові стрічки, кожна у своєму нахилі, повільно кружляють навколо;
  /// ripple — хвилі повітря: сторчові кільця, що розходяться з однієї точки до radius і пролітають turns метрів уперед.
  course: "rings" | "spiral" | "front" | "silk" | "ripple";
  count: number; radius: number; width: number;
  /// Докуди підіймаються: частка зросту, 0.82 — плечі, 1.1 — над головою.
  to: number; turns: number; tint: keyof EffectPalette; opensMs: number;
};
/// Тіло цілі відповідає на дотик: flinch — здригається й відхитується, freeze — завмирає на весь lasts, shake — сіпається раз за разом,
/// lift — підіймається на strength метрів (до 1), висить і падає під кінець lasts; sink — так само грузне в землю,
/// vanish — розсипається (course: знизу вгору чи згори вниз), його немає, і під кінець lasts воно повертається.
/// glance — лише голова: strength радіанів убік, course down — схиляє, up — підводить підборіддя;
/// bend — згинається від болю; brawl — ціль обертається до найближчої іншої цілі й кидається на неї, поки триває крок.
export type ReactStep = Moment & Condition & { kind: "react"; place: "targets" | "source"; motion: "flinch" | "freeze" | "shake" | "lift" | "sink" | "vanish" | "shove" | "cover" | "swipe" | "bend" | "brawl" | "glance"; strength: number; course?: "up" | "down" };

/// Справжня нитка: скручена, з товщиною, провисанням і власним світлом.
export type ThreadStep = Moment & Condition & Place & {
  kind: "thread";
  /// hand — від долоні до цілей; links — від цілі до цілі; ground — від тіла до землі довкола, rise — від землі до тіла;
  /// coil — звоєм довкола тіла, rings — кільцями, net — сіткою по руках і ногах, knot — вузол на самому місці, lean — рвані пасма, що тягнуться в бік заклинача.
  way: "hand" | "links" | "ground" | "rise" | "coil" | "rings" | "net" | "knot" | "spokes" | "brow" | "lean" | "claws" | "script" | "vines" | "gashes" | "meet";
  /// links із place source — від чола заклинача до чола кожної цілі; meet — пасма по тілу сходяться в одну точку грудей, radius — їхня довжина; pulse 2 — один імпульс туди й назад.
  /// claws — темні мокрі кігті ростуть із пальців руки, radius — їхня довжина; script — чорнильні штрихи відриваються від сторінки перед грудьми, сплутуються й лягають рівними рядками, radius — довжина рядка.
  /// spokes — матові гострі вістря вистрілюють із тулуба й ламаються на скалки, brow — пасма тягнуться з чола, рвуться й скручуються; radius — їхня довжина, motion і snaps не діють.
  /// Скільки ниток у пучку (для net не діє) і товщина однієї в метрах.
  count: number; width: number;
  /// Провисання посередині, частка довжини: 0 — натягнута.
  sag: number;
  /// Для rise і coil у порожньому місці: на якій висоті над землею верхній кінець. Тонкий coil з трьох ниток — звита мотузка.
  tall?: number;
  /// До якої частини тіла кріпиться; типово body.
  on?: BodyPart;
  /// Розкид кілків на землі, радіус звою чи вузла, у метрах.
  radius: number;
  /// grow — тягнеться від початку до кінця; pull — виходить із цілі й утягується в долоню за весь lasts; tighten — широкий звій стискається до тіла.
  motion: "grow" | "pull" | "tighten";
  opensMs: number;
  /// Потовщення зі світлом, що біжить ниткою: 1 — від початку, -1 — до початку, 0 — без нього.
  pulse: 0 | 1 | -1 | 2;
  /// Наприкінці лопається посередині, а не тане.
  snaps?: boolean;
  glow: number;
};

/// Копія самої постаті в її позі: тінь, двійник, привид.
export type DoubleStep = Moment & Condition & {
  /// center — двійник заклинача стоїть в осередку зони.
  kind: "double"; place: "targets" | "source" | "center";
  /// solid — у власному одязі, shadow — темна димна матерія барви dark з краєм body, ghost — привид із диму, світиться лише край обрису.
  look: "solid" | "shadow" | "ghost";
  /// live — рухається разом із тілом, still — завмер у позі першої миті, lag — повторює її із запізненням.
  pose: "live" | "still" | "lag";
  /// split — виходить із тіла, join — вертається в нього; slice — виступає з пласкої скибки; loom — виростає зі спини; stand — тінь на землі підводиться, lie — лишається лежати, rise — обʼємне тіло лежить горілиць і підводиться на своє місце (shift — куди від стоп лежить).
  motion: "split" | "join" | "slice" | "loom" | "stand" | "lie" | "rise" | "resize";
  count: number;
  /// Куди зсунуто першого відносно погляду тіла, у метрах; решта стають дугою за спиною на іншому боці.
  shift: readonly [side: number, ahead: number, up: number];
  /// Лише для stand і lie: на скільки радіанів тінь сама сіпається довкола стоп, не слухаючись тіла.
  roams?: number;
  /// Частка зросту тіла.
  size: number;
  opensMs: number;
  glow: number;
  /// Лише для ghost: soul — бліда душа у важкому димі, echo — змазаний слід кількох копій уздовж руху, ancestor — теплий предок за плечима. Типово ancestor для loom, інакше soul.
  spirit?: "soul" | "echo" | "ancestor";
};

/// Рідина з власною поверхнею: заломлює те, що за нею, і блищить.
export type LiquidStep = Moment & Condition & Place & {
  /// crown — корона сплеску з краплями; stream — дугою від долоні до місця; jets — бʼє вгору з землі довкола; runs — стікає по тілу; bubble — бульбашка довкола тіла чи голови; pool — калюжа на землі; globe — велика куля води в повітрі, крізь яку видно того, хто всередині; whirlpool — вир на землі: вода по пояс, лійка до підлоги посередині; breaker — стояча хвиля, гребінь якої загинається на себе (йде основою стіни, якщо вона є); roller — важкі вали котяться від заклинача й перекидаються; mire — камінь тріскає й розтає в густу багнюку.
  kind: "liquid"; form: "crown" | "stream" | "jets" | "runs" | "bubble" | "pool" | "globe" | "whirlpool" | "breaker" | "roller" | "mire";
  /// Лише для stream: back — тече з цілі в долоню.
  course?: "back";
  /// Скільки корон, струменів, патьоків чи калюж на місці; для roller — скільки гребенів; для bubble і breaker — 1.
  amount: number;
  /// Метри: радіус корони, калюжі й бульбашки, товщина струменя чи патьоку, висота хвилі.
  size: number;
  /// Розкид довкола місця в метрах; для хвилі — половина її довжини.
  radius: number;
  /// Для globe — просвіт між кулею й підлогою, для whirlpool — глибина води, для mire — на скільки багнюка вища за підлогу; метри.
  lift?: number;
  on?: BodyPart;
  /// Лише для globe: наприкінці куля розривається й падає на підлогу зливою.
  breaks?: boolean;
  opensMs: number;
  /// 0 — непрозора, як кров чи чорнило; 1 — прозора, як вода.
  clear: number;
  /// Піна й пухирі, 0..1.
  foam: number;
  /// Лише для pool: крізь калюжу тягнуться розводи решти барв палітри.
  isMarbled?: boolean;
  glow: number;
  /// Барвник, що розходиться по калюжі від середини.
  dye?: string;
};

/// Знак на самій землі: лягає за її рельєфом і зʼявляється штрих за штрихом.
export type SignStep = Moment & Condition & {
  kind: "sign"; place: "source" | "center" | "targets"; form: SignForm;
  /// inlaid — глибоке різьблення, залите матерією кольору чарів.
  matter: "chalk" | "burnt" | "carved" | "frost" | "wax" | "inlaid";
  /// Радіус одного знака.
  meters: number;
  drawMs: number;
  /// Після останнього штриха знак засвічується в тому самому порядку, за стільки мс; без поля — не засвічується.
  lightsMs?: number;
  /// Кілька знаків по колу радіуса around.
  count?: number; around?: number;
  glow: number;
};

/// Розріз у повітрі, за яким видно глибину; стоїть лицем до камери.
export type RiftStep = Moment & Condition & Place & {
  /// slit — вузька рана в повітрі, round — кругла брама, arch — дверний отвір від підлоги.
  kind: "rift"; shape: "slit" | "round" | "arch";
  /// passage — розмите каміння того боку, sky — далеке освітлене небо, hollow — лісовий присмерк із листям, void — темна порожнеча з туманом, light — ясне світло з променями.
  inside: "passage" | "void" | "light" | "hollow" | "sky";
  width: number; height: number;
  /// Низ розрізу над підлогою і зсув убік від місця, у метрах.
  rise: number; aside?: number;
  /// Наскільки повернутий від камери, радіани; типово 0.3.
  turn?: number;
  /// Прохід у стіні: стоїть у її площині, на стільки метрів ближче до глядача, ніж її вісь.
  onWall?: number;
  opensMs: number;
  glow: number;
};

/// Споруда з важких брил, що виходять із землі одна за одною, а в кінці розсипаються.
export type StructureStep = Moment & Condition & Place & {
  kind: "structure"; form: StructureForm;
  /// force — майже невидима сила, що блищить лише ребрами й стиками.
  matter: "stone" | "ice" | "marble" | "force";
  /// Довжина стіни, ширина башти, сторона фортеці, діаметр купола чи отвір дверей, у метрах; tall — висота.
  meters: number; tall: number;
  opensMs: number;
  /// Світло в тріщинах, поки брила рухається.
  glow: number;
};

/// Істота (tall — її зріст) або частина тіла: palm розгортається, fist стискається, grasp хапає, claw — висохла кістлява рука, що густішає з туману й хапає, jaw клацає, wings — tall на весь розмах, eye розплющується, tentacles хльоскають, horse стає дибки, sword падає вістрям у землю, skeleton підводиться з купи кісток, golem складається з плит, flame і shade — велетень із вогню й довгорука тінь без ніг, worm — кільчастий хробак із круглою зубатою пащею встає із землі, кусає вперед і ховається (від 2600 мс). ghoul вилазить із-під землі рука за рукою, corpse лежить горілиць, сіпається, сідає й підводиться, homunculus (0.8 м) вилазить із грудки глини, envoy виходить уперед із розриву й ставить спис, bird (tall — розмах) — пташка прилітає ззаду, тріпоче на місці й злітає вгору, vision — сцена з диму: вежа на пагорбі, подорожній і зоря.
export type BeastForm = "bear" | "wolf" | "rat" | "spider" | "snake" | "ooze" | "drake" | "imp" | "ogre" | "myconid" | "beholder";
export type LimbForm = "palm" | "fist" | "grasp" | "claw" | "wings" | "jaw" | "eye" | "tentacles" | "horse" | "sword" | "skeleton" | "golem" | "flame" | "shade" | "dryad" | "fey" | "worm" | "ghoul" | "corpse" | "homunculus" | "envoy" | "vision" | "bird";
/// Жива обʼємна постать, що збирається зі своєї речовини, а в кінці на неї ж розпадається.
export type BodyStep = Moment & Condition & Place & {
  /// hide — непрозоре тіло барв палітри, stone — грудки каменю й ґрунту, smoke — густий дим, spirit — прозора сяйна матерія, veil — дим, крізь який видно, plates — камінь і метал зі жаром у стиках, fire — обвуглена серцевина в полумʼї, wisp — напівпрозорий дух, що світиться зсередини, без твердого обрису.
  kind: "body"; form: BeastForm | LimbForm; matter: "hide" | "stone" | "plates" | "fire" | "smoke" | "spirit" | "veil" | "wisp";
  tall: number;
  /// Різні істоти на різних місцях: перша ціль стає першою з них, далі по колу. Заступає form і tall.
  herd?: readonly { form: BeastForm; tall: number }[];
  /// Низ постаті над підлогою, зсув убік і вперед від місця, у метрах; turn — поворот, радіани.
  rise: number; aside?: number; ahead?: number; turn?: number;
  opensMs: number; glow: number;
  /// Власні барви постаті замість барв показу.
  palette?: EffectPalette;
};

/// Дрібне диво на самій сцені: flare — спалахують справжні вогні довкола, eyes — світяться очі заклинача, shed — бруд злітає з тіла,
/// gust — порив бʼє в стіни й двері, steam — пара з долоні, shower — дощик іскор згори. meters — як далеко сягає.
export type OmenStep = Moment & Condition & Place & { kind: "omen"; form: "flare" | "eyes" | "shed" | "gust" | "steam" | "shower"; meters: number };
export type EffectStep = OmenStep | BreathStep | PropStep | PlatesStep | SwarmStep | RibbonStep | ReactStep | BodyStep | RiftStep | StructureStep | ThreadStep | DoubleStep | LiquidStep | SignStep | SkinStep | TonguesStep | GrowthStep | SurfaceStep | CrackStep | FallStep | FireworksStep | GatherStep | FlightStep | BeamStep | CloudStep | SparksStep | CrystalsStep | WashStep | FlashStep | VortexStep | FacetStep | WeaveStep | SeamStep | SpiritsStep | VeilStep | SlashStep | SyllablesStep | CirclesStep | StrandsStep | FigureStep;
export type EffectStepKind = EffectStep["kind"];

export type EffectPalette = { core: string; body: string; edge: string; dark: string };
export type EffectSound = { name: string; from: Moment["from"]; at: number; gain: number; place: "source" | "center" | "targets"; when?: "hit" | "miss" };
export type EffectRecipe = "projectile" | "beam" | "cone" | "burst" | "aura" | "touch" | "body" | "step" | "ward" | "interrupt" | "voice" | "strike" | "pillar" | "zone" | "boon" | "summon" | "curse" | "cast";

export type CastPart = "wrist" | "palm" | "finger";
export type EffectPresentation = {
  recipe: EffectRecipe;
  palette: EffectPalette;
  /// Від початку жесту до сили, що зривається з руки.
  windupMs: number;
  steps: readonly EffectStep[];
  sounds: readonly EffectSound[];
  /// Звідки сила зривається: зі стиснутої кисті (типово), з кінчика вказівного пальця чи з розкритої догори долоні, яку герой простягає, поки крок у руці триває.
  castFrom?: CastPart;
  /// Частка частинок для слабкого пристрою.
  lightShare: number;
};
