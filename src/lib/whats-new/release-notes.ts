export type ReleaseSlide = {
  key: string;
  title: string;
  lines: readonly string[];
  image: string;
};

export const CURRENT_RELEASE_FLAG = "whats-new:2026-09";
export const CURRENT_ANNOUNCEMENT_FLAG = "whats-new:2026-11-lykhozor-masters";

export const LYKHOZOR_CAREERS_URL = "https://didlykhozor.club/careers";
export const LYKHOZOR_LOGO_SRC = "/images/partners/did-lykhozor-logo.svg";
export const LYKHOZOR_MARK_SRC = "/images/partners/did-lykhozor-mark.svg";

export const CURRENT_RELEASE_SLIDES: readonly ReleaseSlide[] = [
  {
    key: "intro",
    title: "Великий реліз",
    lines: [
      "Сайт має новий вигляд — ви вже його бачите. І це найменше з того, що змінилося.",
      "Усе, над чим ми працювали останні місяці, виїхало одним днем. Погортайте — тут головне за хвилину.",
    ],
    image: "/images/categories/races.webp",
  },
  {
    key: "rules-2024",
    title: "Правила 2024",
    lines: [
      "Окрема повноцінна редакція: раси, походження, майстерність зброї, мультиклас і стартове спорядження класу.",
      "Ваші персонажі 2014 не зламалися, а навіть навпаки — ми виправили цілу низку багів!",
    ],
    image: "/images/categories/classes.webp",
  },
  {
    key: "bestiary",
    title: "Бестіарій — 1 493 істоти",
    lines: [
      "962 істоти редакції 2014 і 531 у 2024, українською, з картинками.",
      "Фільтри за небезпекою й типом, друк статблоку для Майстра.",
    ],
    image: "/images/categories/bestiary.webp",
  },
  {
    key: "no-ai",
    title: "Режим без ШІ",
    lines: [
      "Не всі хочуть бачити згенеровані ілюстрації — і це нормально.",
      "Перемикач «Без ШІ» — у меню, поруч із перемикачем редакції. Режим живе в адресі, тож посилання можна переслати.",
    ],
    image: "/images/home/characters.webp",
  },
  {
    key: "homebrew",
    title: "Хоумбрю спільноти",
    lines: [
      "Заклинання й істоти, створені гравцями.",
      "З голосами й обговоренням — своє замовляння тепер є кому показати.",
    ],
    image: "/images/categories/homebrew.webp",
  },
  {
    key: "rules-reference",
    title: "Довідник правил",
    lines: [
      "459 статей правил українською для редакцій 2014 і 2024 — від створення персонажа й бою до порад Майстру.",
      "«Паралізований» чи «бонусна дія» в будь-якому описі — це посилання: пояснення відкривається на місці.",
    ],
    image: "/images/categories/rules.webp",
  },
  {
    key: "search",
    title: "Пошук по всьому",
    lines: [
      "Одне вікно на всі 16 каталогів: заклинання, істоти, предмети, правила, риси, приміщення бастіону. Cmd+K на компʼютері, «Пошук» у нижній панелі на телефоні.",
      "І він розуміє, як люди пишуть насправді: «спритник» знайде Пройдисвіта, «беголдер» — бехолдера, а англійське fireball — Вогнекулю.",
    ],
    image: "/images/categories/feats.webp",
  },
  {
    key: "wildshape",
    title: "Дика форма",
    lines: [
      "Перевтілення справді перетворює персонажа: ваші змінені характеристики, навички й хіти двома стосами.",
      "Повний статблок звіра — не виходячи з листа.",
    ],
    image: "/images/creatures/2024/giant-ape.webp",
  },
  {
    key: "bastions",
    title: "Бастіони",
    lines: [
      "61 приміщення українською, передумови, найманці, захисники й накази.",
      "Усе біля листа персонажа, замість Google Docs і папірців.",
    ],
    image: "/images/categories/bastions.webp",
  },
  {
    key: "states",
    title: "Стани персонажа",
    lines: [
      "Лист знає, що з вами відбувається зараз: Лють, концентрація, бафи, виснаження.",
      "Кидок сам іде 2к20, коли стан дає перевагу, а концентрація зривається сама.",
    ],
    image: "/images/rules/conditions.webp",
  },
  {
    key: "rest",
    title: "І ще трохи",
    lines: [
      "538 намальованих іконок — у кожного заклинання своя.",
      "І каталог на кожен вид контенту: зброя, обладунки, риси, походження, вливання, потойбічні виклики, приміщення бастіону.",
      "А лист відкривається без інтернету — правки доїжджають самі, коли звʼязок повернувся.",
    ],
    image: "/images/whats-new/spell-icons.webp",
  },
];

/// Поверхні, де «що нового» доречне: головна обох редакцій і сторінки персонажів. На каталог,
/// відкритий із пошуку Google, модалка не виходить — людина прийшла читати заклинання,
/// а не наші новини. Конструктор і заміна раси чи передісторії теж поза списком: перебивати створення персонажа гірше,
/// ніж не показати зовсім.
export function isWhatsNewSurface(pathname: string): boolean {
  if (pathname === "/" || pathname === "/2024") return true;
  if (pathname.startsWith("/char/create") || /^\/char\/\d+\/(race|background)$/.test(pathname)) return false;
  return pathname.startsWith("/char") || pathname.startsWith("/pers");
}
