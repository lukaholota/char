import type { DamageTypeKey, Ruleset } from "@/rules/types";

/// Варіант, від якого залежить вигляд закляття. Для виду шкоди key — сам DamageTypeKey.
export type SpellChoice = { key: string; name: string };
type Choices = Readonly<Record<string, string>>;

/// Ті самі слова, що й damageTypeTranslations: повний словник сайту сцена не вантажить, рівність звіряє тест.
const DAMAGE_NAMES = {
  ACID: "Кислотна", BLUDGEONING: "Дробяча", COLD: "Холодом", FIRE: "Вогняна", FORCE: "Силова", LIGHTNING: "Блискавична", NECROTIC: "Некротична",
  PIERCING: "Колюча", POISON: "Отрутою", PSYCHIC: "Психічна", RADIANT: "Променева", SLASHING: "Ріжуча", THUNDER: "Громова",
} as const satisfies Readonly<Record<DamageTypeKey, string>>;
const damage = (...types: DamageTypeKey[]): Choices => Object.fromEntries(types.map((type) => [type, DAMAGE_NAMES[type]]));

const ELEMENTAL = ["ACID", "COLD", "FIRE", "LIGHTNING"] as const satisfies readonly DamageTypeKey[];
const FIVE_ELEMENTS = damage(...ELEMENTAL, "THUNDER");
const ELEMENTS: Choices = { air: "Повітря", earth: "Земля", fire: "Вогонь", water: "Вода" };
const COLORS: Choices = { amber: "Бурштиновий", blue: "Синій", green: "Зелений", red: "Червоний", violet: "Фіолетовий" };

const DAMAGE_CHOICES: Readonly<Record<string, Choices>> = {
  "chromatic-orb": damage(...ELEMENTAL, "POISON", "THUNDER"),
  "delerium-orb": damage("COLD", "FIRE", "LIGHTNING", "NECROTIC", "PSYCHIC", "RADIANT"),
  "chaos-bolt": damage(...ELEMENTAL, "FORCE", "POISON", "PSYCHIC", "THUNDER"),
  "dragons-breath": damage(...ELEMENTAL, "POISON"),
  "illusory-dragon": damage(...ELEMENTAL, "NECROTIC", "POISON"),
  "elemental-weapon": FIVE_ELEMENTS,
  "elemental-bane": FIVE_ELEMENTS,
  "protection-from-energy": FIVE_ELEMENTS,
  "glyph-of-warding": FIVE_ELEMENTS,
  "absorb-elements": FIVE_ELEMENTS,
  "primordial-ward": FIVE_ELEMENTS,
  "spirit-shroud": damage("COLD", "NECROTIC", "RADIANT"),
  forbiddance: damage("NECROTIC", "RADIANT"),
  "destructive-wave": damage("NECROTIC", "RADIANT"),
  "spirit-guardians": { RADIANT: "Янгольські або фейські", NECROTIC: "Поганські" },
  "fire-shield": { FIRE: "Теплий щит", COLD: "Холодний щит" },
  "conjure-elemental": ELEMENTS,
};

const ACTION_CHOICES: Readonly<Record<string, Choices>> = {
  "pulse-wave": { pull: "Притягнути", push: "Відштовхнути" },
  "enlarge-reduce": { enlarge: "Збільшення", reduce: "Зменшення" },
  "control-water": { flood: "Повінь", part: "Розділення води", redirect: "Поворот течії", whirlpool: "Водоверть" },
  "control-winds": { gusts: "Шквал", downdraft: "Низхідний потік", updraft: "Висхідний потік" },
  gust: { creature: "Штовхнути істоту", object: "Штовхнути предмет", harmless: "Нешкідливий порив" },
  "control-flames": { spread: "Розповсюдити", douse: "Загасити", recolor: "Світло й колір", images: "Образи в полумʼї" },
  "shape-water": { flow: "Рух води", forms: "Прості форми", recolor: "Колір і прозорість", freeze: "Заморозити" },
  "mold-earth": { move: "Перемістити землю", pattern: "Візерунки", terrain: "Важкопрохідна місцевість" },
  druidcraft: { weather: "Передбачити погоду", bloom: "Розквіт", nature: "Прояв природи", fire: "Полумʼя" },
  prestidigitation: { sensory: "Чуттєвий ефект", fire: "Полумʼя", clean: "Почистити або забруднити", flavor: "Температура й смак", mark: "Позначка", trinket: "Дрібничка" },
  thaumaturgy: { voice: "Гучний голос", fire: "Полумʼя", tremor: "Вібрації землі", sound: "Звук", doors: "Двері й вікна", eyes: "Вигляд очей" },
  "create-or-destroy-water": { create: "Створення води", destroy: "Знищення води" },
  "transmute-rock": { mud: "Перетворення каменю на бруд", rock: "Перетворення бруду на камінь" },
  "move-earth": { raise: "Підняти", lower: "Знизити", trench: "Траншея", wall: "Стіна", pillar: "Стовп" },
  "plant-growth": { overgrowth: "Густі зарості", enrich: "Збагатити землю" },
  pyrotechnics: { fireworks: "Феєрверки", smoke: "Димова завіса" },
  "bigbys-hand": { fist: "Стиснутий кулак", forceful: "Могутня длань", grasping: "Стискаюча длань", interposing: "Перегороджуюча длань" },
  "contaminated-hands": { strike: "Арканний удар", throw: "Потужний кидок", grasp: "Потойбічна хватка", crush: "Розчавлення скверною" },
  symbol: { death: "Смерть", discord: "Розбрат", fear: "Страх", hopelessness: "Відчай", insanity: "Божевілля", pain: "Біль", sleep: "Сон", stunning: "Приголомшення" },
  eyebite: { asleep: "Приспання", panicked: "Паніка", sickened: "Нездужання" },
  "blindness-deafness": { blindness: "Сліпота", deafness: "Глухота" },
  "antipathy-sympathy": { antipathy: "Антипатія", sympathy: "Симпатія" },
  hallow: { darkness: "Темрява", daylight: "Денне світло" },
  imprisonment: { burial: "Поховання", chaining: "Звʼязування", hedged: "Огороджена вʼязниця", minimus: "Мінімальне стримування", slumber: "Сон" },
  "guardian-of-nature": { beast: "Первісний звір", tree: "Велике дерево" },
  "tashas-otherworldly-guise": { lower: "Нижні плани", upper: "Верхні плани" },
  "alter-self": { aquatic: "Водне пристосування", appearance: "Зміна зовнішності", weapons: "Природна зброя" },
};

const FORM_CHOICES: Readonly<Record<string, Choices>> = {
  forcecage: { cage: "Клітка", box: "Коробка" },
  "dancing-lights": { lights: "Окремі вогні", figure: "Людська постать" },
  "galders-tower": { round: "Кругла", square: "Квадратна" },
  "healing-spirit": { beast: "Звір", fey: "Фея" },
  "spiritual-weapon": { sword: "Меч", mace: "Булава", hammer: "Молот", axe: "Сокира", spear: "Спис" },
  "mordenkainens-private-sanctum": { fog: "Темний туман на межі" },
  "guards-and-wards": { lights: "Мерехтливі вогники", mouths: "Магічні вуста", stench: "Смердюча хмара", wind: "Порив вітру" },
  "druid-grove": { fog: "Непроглядний туман", undergrowth: "Чіпкий підлісок", guardians: "Охоронці гаю" },
  "faerie-fire": { blue: "Синій", green: "Зелений", violet: "Фіолетовий" },
  light: COLORS,
  "leomunds-tiny-hut": COLORS,
};

/// Перелік навмисно неповний: лише варіанти, що мають власний вигляд. Без вибору ефект нейтральний.
const CHOICES: Readonly<Record<string, Choices>> = { ...DAMAGE_CHOICES, ...ACTION_CHOICES, ...FORM_CHOICES };
const CHOICES_2024: Readonly<Record<string, Choices>> = {
  "sorcerous-burst": damage(...ELEMENTAL, "POISON", "PSYCHIC", "THUNDER"),
  resistance: damage(...ELEMENTAL, "BLUDGEONING", "NECROTIC", "PIERCING", "POISON", "RADIANT", "SLASHING", "THUNDER"),
  "conjure-minor-elementals": damage(...ELEMENTAL),
  shillelagh: damage("FORCE"),
  elementalism: { ...ELEMENTS, sculpt: "Образ зі стихії" },
  symbol: { death: "Смерть", discord: "Розбрат", fear: "Страх", pain: "Біль", sleep: "Сон", stunning: "Приголомшення" },
};

const findChoices = (ruleset: Ruleset, spell: string): Choices =>
  (ruleset === "RULES_2024" && Object.hasOwn(CHOICES_2024, spell) ? CHOICES_2024[spell] : Object.hasOwn(CHOICES, spell) ? CHOICES[spell] : {});

export const listSpellChoices = (ruleset: Ruleset, spell: string): readonly SpellChoice[] =>
  Object.entries(findChoices(ruleset, spell)).map(([key, name]) => ({ key, name }));

export const isSpellChoice = (ruleset: Ruleset, spell: string, choice: string): boolean => Object.hasOwn(findChoices(ruleset, spell), choice);
