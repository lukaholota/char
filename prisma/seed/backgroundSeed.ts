import { PrismaClient, BackgroundCategory, ToolCategory, Skills, Source, Prisma, Feats, Ruleset } from "@prisma/client";

const ACTIVE_RULESET: Ruleset = "RULES_2014";

export const seedBackground = async (prisma: PrismaClient) => {
    console.log('Seeding backgrounds...')

    const backgrounds: Prisma.BackgroundCreateInput[] = [
        {
            name: BackgroundCategory.ACOLYTE,
            skillProficiencies: [Skills.INSIGHT, Skills.RELIGION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Священний символ', quantity: 1 },
                { name: 'Молитовник або молитовне колесо', quantity: 1 },
                { name: 'Палички ладану', quantity: 5 },
                { name: 'Ритуальний одяг', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'Притулок Вірних',
            description: 'Як послідовник віри, ти командуєш повагою тих, хто розділяє твою віру, і можеш проводити релігійні церемонії свого божества. Ти та твої супутники можете очікувати безкоштовного лікування та догляду в храмі, святилищі чи іншому закладі твоєї віри, хоча ти повинен надати будь-які матеріальні компоненти, необхідні для заклинань. Ті, хто розділяє твою релігію, підтримуватимуть тебе (але тільки тебе) на скромному рівні життя.\n\nТи також можеш мати звʼязки з конкретним храмом, присвяченим обраному божеству або пантеону, і маєш там помешкання. Це може бути храм, де ти служив раніше, якщо залишився з ним у добрих стосунках, або храм, де ти знайшов новий дім. Перебуваючи поблизу свого храму, ти можеш звернутися до жерців за допомогою, за умови, що допомога, про яку ти просиш, не є небезпечною і ти залишаєшся в хороших стосунках зі своїм храмом.'
        },
        {
            name: BackgroundCategory.CHARLATAN,
            skillProficiencies: [Skills.DECEPTION, Skills.SLEIGHT_OF_HAND],
            toolProficiencies: [ToolCategory.DISGUISE_KIT, ToolCategory.FORGERY_KIT],
            items: [
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'Набір для маскування', quantity: 1 },
                {
                    name: 'Інструменти шахрая (флакони, підроблені кості, марковані карти, фальшива печатка)',
                    quantity: 1
                },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'Фальшива Особистість',
            description: 'Ти створив собі другу особистість, яка включає документи, встановлені знайомства та маскування, що дозволяє тобі прийняти цю персону. Крім того, ти можеш підробити документи, включаючи офіційні папери та особисті листи, якщо бачив приклад документа або почерку, який намагаєшся скопіювати.'
        },
        {
            name: BackgroundCategory.CRIMINAL,
            skillProficiencies: [Skills.DECEPTION, Skills.STEALTH],
            toolProficiencies: [ToolCategory.GAMING_SET, ToolCategory.THIEVES_TOOLS],
            items: [
                { name: 'Ломик', quantity: 1 },
                { name: 'Темний звичайний одяг з капюшоном', quantity: 1 },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'Злочинний Контакт',
            description: 'У тебе є надійний і довірений контакт, який діє як звʼязковий у мережі інших злочинців. Ти знаєш, як отримувати і передавати повідомлення навіть на великі відстані; конкретно, ти знаєш місцеві канали передачі повідомлень у і з таких місць, а також знаєш інших, хто може передати твоє повідомлення в те місце, де воно потрібне.'
        },
        {
            name: BackgroundCategory.SPY,
            skillProficiencies: [Skills.DECEPTION, Skills.STEALTH],
            toolProficiencies: [ToolCategory.GAMING_SET, ToolCategory.THIEVES_TOOLS],
            items: [
                { name: 'Ломик', quantity: 1 },
                { name: 'Темний звичайний одяг з капюшоном', quantity: 1 },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'Злочинний Контакт',
            description: 'У тебе є надійний і довірений контакт, який діє як звʼязковий у мережі інших злочинців та інформаторів. Ти знаєш, як отримувати і передавати повідомлення навіть на великі відстані; конкретно, ти знаєш місцеві канали передачі повідомлень у і з таких місць, а також знаєш інших, хто може передати твоє повідомлення в те місце, де воно потрібне.'
        },
        {
            name: BackgroundCategory.ENTERTAINER,
            skillProficiencies: [Skills.ACROBATICS, Skills.PERFORMANCE],
            toolProficiencies: [ToolCategory.DISGUISE_KIT, ToolCategory.MUSICAL_INSTRUMENT],
            items: [
                { name: 'Музичний інструмент (на вибір)', quantity: 1 },
                { name: 'Подарунок від шанувальника (любовний лист, локон волосся або якась дрібничка)', quantity: 1 },
                { name: 'Костюм', quantity: 1 },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'За Популярним Запитом',
            description: 'Ти завжди можеш знайти місце для виступу, зазвичай у таверні або корчмі, але можливо і в цирку, театрі чи навіть у дворі знатного роду. У такому місці ти отримуєш безкоштовне житло та їжу скромного або комфортного рівня (залежно від якості закладу), якщо виступаєш щовечора. Крім того, твої виступи роблять тебе якоюсь місцевою фігурою. Коли незнайомці впізнають тебе в місті, де ти виступав, вони зазвичай добре до тебе ставляться.'
        },
        {
            name: BackgroundCategory.GLADIATOR,
            skillProficiencies: [Skills.ACROBATICS, Skills.PERFORMANCE],
            toolProficiencies: [ToolCategory.DISGUISE_KIT, ToolCategory.MUSICAL_INSTRUMENT],
            items: [
                { name: 'Музичний інструмент (на вибір)', quantity: 1 },
                { name: 'Подарунок від шанувальника', quantity: 1 },
                { name: 'Незвичайна зброя (тризубець або сітка)', quantity: 1 },
                { name: 'Костюм', quantity: 1 },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'За Популярним Запитом',
            description: 'Ти можеш знайти місце для виступу на аренах, у бійцівських ямах або інших місцях змагань. У такому місці ти отримуєш безкоштовне житло та їжу скромного або комфортного рівня (залежно від якості закладу). Крім того, твої виступи роблять тебе якоюсь місцевою фігурою. Коли незнайомці впізнають тебе в місті, де ти виступав, вони зазвичай добре до тебе ставляться.'
        },
        {
            name: BackgroundCategory.FOLK_HERO,
            skillProficiencies: [Skills.ANIMAL_HANDLING, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS, ToolCategory.VEHICLES_LAND],
            items: [
                { name: 'Ремісничі інструменти (на вибір)', quantity: 1 },
                { name: 'Лопата', quantity: 1 },
                { name: 'Залізний казан', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }            ],
            specialAbilityName: 'Сільська Гостинність',
            description: 'Оскільки ти походиш із звичайних людей, з легкістю вливаєшся серед них. Ти можеш знайти місце, де можна сховатися, відпочити або одужати серед простолюдинів, якщо не показував себе небезпечним для них. Вони захистять тебе від закону або будь-кого іншого, хто шукає тебе, хоча не ризикуватимуть своїм життям заради тебе.'
        },
        {
            name: BackgroundCategory.GUILD_ARTISAN,
            skillProficiencies: [Skills.INSIGHT, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Ремісничі інструменти (на вибір)', quantity: 1 },
                { name: 'Лист-рекомендація від гільдії', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'Членство в Гільдії',
            description: 'Як встановлений і шанований член гільдії, ти можеш розраховувати на певні привілеї, які надає членство. Твої побратими по гільдії забезпечать тебе житлом та їжею, якщо необхідно, і оплатять твоє поховання, якщо такий час настане. У деяких містах гільдхол пропонує центральне місце для зустрічей з іншими членами твоєї професії, що може бути хорошим місцем для зустрічі з потенційними покровителями, союзниками або найманцями.'
        },
        {
            name: BackgroundCategory.GUILD_MERCHANT,
            skillProficiencies: [Skills.INSIGHT, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.NAVIGATORS_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Навігаційні інструменти', quantity: 1 },
                { name: 'Лист-рекомендація від гільдії', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'Мул і віз (опціонально)', quantity: 1 },
                { name: 'зм', quantity: 15 }            ],
            specialAbilityName: 'Членство в Гільдії',
            description: 'Як встановлений і шанований член гільдії, ти можеш розраховувати на певні привілеї, які надає членство. Твої побратими по гільдії забезпечать тебе житлом та їжею, якщо необхідно, і оплатять твоє поховання, якщо такий час настане. У деяких містах гільдхол пропонує центральне місце для зустрічей з іншими членами твоєї професії, що може бути хорошим місцем для зустрічі з потенційними покровителями, союзниками або найманцями. Гільдії також часто володіють значною економічною та політичною владою.'
        },
        {
            name: BackgroundCategory.HERMIT,
            skillProficiencies: [Skills.MEDICINE, Skills.RELIGION],
            toolProficiencies: [ToolCategory.HERBALISM_KIT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Футляр для свитків з нотатками', quantity: 1 },
                { name: 'Зимова ковдра', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'Набір травника', quantity: 1 },
                { name: 'зм', quantity: 5 }
            ],
            specialAbilityName: 'Відкриття',
            description: 'Тиха усамітненість твого тривалого усамітнення дала тобі доступ до унікального і могутнього відкриття. Точна природа цього одкровення залежить від природи твого усамітнення. Це може бути велика істина про космос, божество, могутніх істот інших планів або сили природи. Це може бути місце, яке ніхто інший ніколи не бачив. Ти міг відкрити факт, який давно забутий, або викопати якийсь реліквар минулого, який може переписати історію.'
        },
        {
            name: BackgroundCategory.NOBLE,
            skillProficiencies: [Skills.HISTORY, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.GAMING_SET],
            languagesToChooseCount: 1,
            items: [
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'Перстень-печатка', quantity: 1 },
                { name: 'Свиток з родоводом', quantity: 1 },
                { name: 'зм', quantity: 25 }
            ],
            specialAbilityName: 'Позиція Привілею',
            description: 'Завдяки своєму знатному походженню люди схильні думати найкраще про тебе. Ти вітаєшся у вищому суспільстві, і люди припускають, що ти маєш право бути де завгодно. Простолюдини докладають всіх зусиль, щоб угодити тобі і уникнути твоєї невдоволеності, а інші люди з високим походженням розглядають тебе як члена тієї ж соціальної сфери. Ти можеш отримати аудієнцію з місцевим дворянином, якщо потрібно.'
        },
        {
            name: BackgroundCategory.KNIGHT,
            skillProficiencies: [Skills.HISTORY, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.GAMING_SET],
            languagesToChooseCount: 1,
            items: [
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'Перстень-печатка', quantity: 1 },
                { name: 'Свиток з родоводом', quantity: 1 },
                { name: 'Банер або герб', quantity: 1 },
                { name: 'зм', quantity: 25 }
            ],
            specialAbilityName: 'Почет',
            description: 'Як лицар, ти зберігаєш позицію привілею, але також маєш почет - слугу або оруженосця, який супроводжує тебе. Твій почет може бути простолюдином, який веде твоє життя в таборі і піклується про твою зброю та обладунки. Або ж це може бути оруженосець, який прагне стати лицарем. У будь-якому випадку, твій почет є лояльним помічником, який виконує прості завдання, які є частиною твоєї щоденної рутини.'
        },
        {
            name: BackgroundCategory.OUTLANDER,
            skillProficiencies: [Skills.ATHLETICS, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.MUSICAL_INSTRUMENT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Посох', quantity: 1 },
                { name: 'Мисливська пастка', quantity: 1 },
                { name: 'Трофей від убитої тварини', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }            ],
            specialAbilityName: 'Мандрівник',
            description: 'У тебе чудова памʼять на карти та географію, і ти завжди можеш згадати загальну схему місцевості, поселень та інших особливостей навколо тебе. Крім того, ти можеш знайти їжу та прісну воду для себе та до пʼяти інших людей щодня, за умови, що земля пропонує ягоди, невелику дичину, воду тощо.'
        },
        {
            name: BackgroundCategory.SAGE,
            skillProficiencies: [Skills.ARCANA, Skills.HISTORY],
            languagesToChooseCount: 2,
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Маленький ніж', quantity: 1 },
                { name: 'Лист від мертвого колеги з питанням, на яке ти ще не відповів', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }            ],
            specialAbilityName: 'Дослідник',
            description: 'Коли ви намагаєтеся дізнатися або пригадати певні відомості й не знаєте цієї інформації, ви часто знаєте, де й від кого можна її отримати. Зазвичай її можна знайти в бібліотеці, скрипторіумі, університеті або в мудреця чи іншої обізнаної особи або істоти. Ваш Майстер може вирішити, що потрібні вам знання приховані в майже недоступному місці або що їх узагалі неможливо знайти. Розкриття найглибших таємниць мультивсесвіту може потребувати пригоди або навіть цілої кампанії.'
        },
        {
            name: BackgroundCategory.SAILOR,
            skillProficiencies: [Skills.ATHLETICS, Skills.PERCEPTION],
            toolProficiencies: [ToolCategory.NAVIGATORS_TOOLS, ToolCategory.VEHICLES_WATER],
            items: [
                { name: 'Шпилька для канатів (дубинка)', quantity: 1 },
                { name: 'Шовкова мотузка (50 футів)', quantity: 1 },
                { name: 'Талісман на удачу', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }            ],
            specialAbilityName: 'Прохід на Кораблі',
            description: 'Коли потрібно, ти можеш забезпечити безкоштовний прохід на вітрильному судні для себе та своїх супутників-пригодників. Ти можеш плисти на кораблі, на якому служив, або на іншому кораблі, з яким маєш хороші стосунки. Оскільки ти просиш про послугу, ти не можеш бути впевнений у розкладі або маршруті, який відповідатиме твоїм потребам. У обмін на твій безкоштовний прохід від тебе та твоїх супутників очікується, що ви допомагатимете екіпажу під час рейсу.'
        },
        {
            name: BackgroundCategory.PIRATE,
            skillProficiencies: [Skills.ATHLETICS, Skills.PERCEPTION],
            toolProficiencies: [ToolCategory.NAVIGATORS_TOOLS, ToolCategory.VEHICLES_WATER],
            items: [
                { name: 'Шпилька для канатів (дубинка)', quantity: 1 },
                { name: 'Шовкова мотузка (50 футів)', quantity: 1 },
                { name: 'Талісман на удачу', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }            ],
            specialAbilityName: 'Поганий Авторитет',
            description: 'Більшість людей боїться тебе завдяки твоїй репутації та виглядові. Коли ти перебуваєш у цивілізованому поселенні, ти можеш уникнути покарання за дрібні злочини, такі як відмова платити за їжу в таверні або вибиття дверей у місцевому магазині, оскільки більшість людей не буде повідомляти про твою діяльність владі.'
        },
        {
            name: BackgroundCategory.SOLDIER,
            skillProficiencies: [Skills.ATHLETICS, Skills.INTIMIDATION],
            toolProficiencies: [ToolCategory.GAMING_SET, ToolCategory.VEHICLES_LAND],
            items: [
                { name: 'Знак рангу', quantity: 1 },
                { name: 'Трофей від переможеного ворога', quantity: 1 },
                { name: 'Набір для гри в кості або гральні карти', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }            ],
            specialAbilityName: 'Військовий Ранг',
            description: 'У тебе є військовий ранг з часів твоєї служби у війську. Солдати, лояльні до твоєї колишньої армії, все ще визнають твій авторитет та вплив і поважатимуть тебе, якщо вони мають вищий ранг. Ти можеш використовувати свій вплив, щоб тимчасово командувати солдатами, лояльними до твоєї колишньої армії, або взяти на себе простий військовий транспорт та обладнання для тимчасового використання.'
        },
        {
            name: BackgroundCategory.URCHIN,
            skillProficiencies: [Skills.SLEIGHT_OF_HAND, Skills.STEALTH],
            toolProficiencies: [ToolCategory.DISGUISE_KIT, ToolCategory.THIEVES_TOOLS],
            items: [
                { name: 'Маленький ніж', quantity: 1 },
                { name: 'Карта міста, де виріс', quantity: 1 },
                { name: 'Домашня миша (буквально)', quantity: 1 },
                { name: 'Значок на памʼять від батьків', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }],
            specialAbilityName: 'Міські Таємниці',
            description: 'Ти знаєш секретні патерни та потік міст і можеш знайти проходи через міський лабіринт, які інші пропустили б. Коли ти не у бою, ти (і супутники, яких ти ведеш) можете подорожувати між будь-якими двома локаціями в місті вдвічі швидше, ніж твоя швидкість зазвичай дозволяє.'
        },
        {
            name: BackgroundCategory.ANTHROPOLOGIST,
            source: Source.XGTE,
            skillProficiencies: [Skills.INSIGHT, Skills.RELIGION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Шкіряний журнал', quantity: 1 },
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'Трінкет з далекої землі', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Знання Культур',
            description: 'Ти можеш спілкуватися з гуманоїдами, навіть якщо не знаєш їхньої мови, використовуючи жести та базові звуки. Крім того, ти можеш визначити загальні соціальні звичаї та традиції культури після спостереження за ними протягом доби.'
        },
        {
            name: BackgroundCategory.ARCHAEOLOGIST,
            source: Source.XGTE,
            skillProficiencies: [Skills.HISTORY, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.CARTOGRAPHERS_TOOLS, ToolCategory.NAVIGATORS_TOOLS], // ВИПРАВЛЕНО: або Navigator's
            languagesToChooseCount: 1,
            items: [
                { name: 'Деревʼяний футляр з картою руїн', quantity: 1 },
                { name: 'Ручний ліхтар', quantity: 1 },
                { name: 'Кірка', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'Лопата', quantity: 1 },
                { name: 'Намет на дві особи', quantity: 1 },
                { name: 'Трінкет з розкопок', quantity: 1 },
                { name: 'зм', quantity: 25 }],
            specialAbilityName: 'Історичні Знання',
            description: 'Коли ти потрапляєш до руїн або підземель, ти можеш правильно визначити їхній приблизний вік та мету. Крім того, ти зазвичай можеш визначити монетарну вартість предметів мистецтва або інших археологічних знахідок.'
        },
        {
            name: BackgroundCategory.CITY_WATCH,
            source: Source.SCAG,
            skillProficiencies: [Skills.ATHLETICS, Skills.INSIGHT],
            languagesToChooseCount: 2,
            items: [
                { name: 'Уніформа міської варти', quantity: 1 },
                { name: 'Ріг', quantity: 1 },
                { name: 'Наручники', quantity: 1 },
                { name: 'зм', quantity: 10 }],
            specialAbilityName: 'Очі Спостерігача',
            description: 'Твій досвід у правоохоронних органах та контакти в міській варті роблять тебе далеко більш обізнаним про міські вулиці. Ти знаєш основні особи у місцевій владі і можеш легко отримати доступ до місць злочинів або закритих зон міста.'
        },
        {
            name: BackgroundCategory.CLAN_CRAFTER,
            source: Source.SCAG,
            skillProficiencies: [Skills.HISTORY, Skills.INSIGHT],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Ремісничі інструменти (на вибір)', quantity: 1 },
                { name: 'Наконечник від зламаного кинджала клану', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 5 },
                { name: 'Гема вартістю 10 зм', quantity: 1 }
            ],
            specialAbilityName: 'Повага Клану',
            description: 'Як член дварфського або гномського клану, ти маєш повагу серед тих, хто поважає традиції ремесла. Ти можеш знайти притулок серед членів свого клану або інших ремісників, які поважають твоє майстерність. Члени твого клану надають тобі житло та їжу, якщо необхідно.'
        },
        {
            name: BackgroundCategory.CLOISTERED_SCHOLAR,
            source: Source.SCAG,
            skillProficiencies: [Skills.HISTORY, Skills.RELIGION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Звичайний одяг вченого', quantity: 1 },
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Маленький ніж', quantity: 1 },
                { name: 'Лист від колеги з питанням', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 }, // ДОДАНО
                { name: 'зм', quantity: 10 }],
            specialAbilityName: 'Доступ до Бібліотеки',
            description: 'Хоча інші мусять шукати доступ до більшості бібліотек та скрипторіумів, ти маєш вільний доступ до установи, де ти навчався. У тебе є хороші стосунки з іншими вченими, і ти можеш отримати допомогу та доступ до закритих секцій бібліотек для проведення своїх досліджень.'
        },
        {
            name: BackgroundCategory.COURTIER,
            source: Source.SCAG,
            skillProficiencies: [Skills.INSIGHT, Skills.PERSUASION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 5 }],
            specialAbilityName: 'Придворний Етикет',
            description: 'Твоє знання того, як працюють бюрократії та королівські двори, дозволяє тобі орієнтуватися в найскладніших соціальних ситуаціях. Ти знаєш, як отримати аудієнцію з місцевим дворянином, розумієш протокол та етикет. Твоє знання придворних інтриг дає тобі перевагу в політичних ситуаціях.'
        },
        {
            name: BackgroundCategory.FACTION_AGENT,
            source: Source.SCAG,
            skillProficiencies: [Skills.INSIGHT, Skills.PERSUASION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Значок або емблема фракції', quantity: 1 },
                { name: 'Копія священного тексту або кодексу', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 15 }],
            specialAbilityName: 'Безпечний Притулок',
            description: 'Як агент твоєї фракції, ти маєш доступ до таємної мережі підтримки та операторів. Ти знаєш набір секретних знаків та паролів, які можеш використовувати для ідентифікації таких оперативників. Ти можеш отримати житло та допомогу від членів твоєї фракції, які допоможуть тобі у виконанні твоєї місії.'
        },
        {
            name: BackgroundCategory.FAR_TRAVELER,
            source: Source.SCAG,
            skillProficiencies: [Skills.INSIGHT, Skills.PERCEPTION],
            toolProficiencies: [ToolCategory.MUSICAL_INSTRUMENT], // ВИПРАВЛЕНО: тільки один!
            languagesToChooseCount: 1,
            items: [
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'Музичний інструмент або ігровий набір', quantity: 1 },
                { name: 'Погано намальована карта рідної землі', quantity: 1 },
                { name: 'Маленький шматок ювелірних виробів (10 зм)', quantity: 1 },
                { name: 'зм', quantity: 5 }],
            specialAbilityName: 'Екзотична Привабливість',
            description: 'Твоя акцентна мова, манери та зовнішній вигляд виразно ідентифікують тебе як чужинця. Цікаві до чужих земель люди зацікавлені вислухати історії твоєї батьківщини. Ти можеш використовувати цю увагу для отримання доступу до людей та місць, які інакше були б закриті для тебе. Твоя екзотична природа робить тебе запамʼятовуваним.'
        },
        {
            name: BackgroundCategory.INHERITOR,
            source: Source.SCAG,
            skillProficiencies: [Skills.SURVIVAL, Skills.RELIGION],
            toolProficiencies: [ToolCategory.GAMING_SET], // ВИПРАВЛЕНО: тільки один!
            languagesToChooseCount: 1,
            items: [
                { name: 'Спадщина (на вибір)', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'Ігровий набір або музичний інструмент', quantity: 1 },
                { name: 'зм', quantity: 15 }],
            specialAbilityName: 'Спадщина',
            description: 'Ти успадкував важливий предмет, документ або секрет від свого минулого. Це може бути артефакт, карта, книга або щось інше, що має особливе значення для тебе та можливо для інших. Твоя спадщина може привернути увагу тих, хто шукає її, або відкрити двері, які інакше були б закриті.'
        },
        {
            name: BackgroundCategory.INVESTIGATOR,
            source: Source.SCAG,
            skillProficiencies: [Skills.INSIGHT, Skills.INVESTIGATION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Уніформа', quantity: 1 },
                { name: 'Ріг', quantity: 1 },
                { name: 'Наручники', quantity: 1 },
                { name: 'зм', quantity: 10 }],
            specialAbilityName: 'Очі Спостерігача',
            description: 'Твій досвід у правоохоронних органах та контакти в міській варті роблять тебе далеко більш обізнаним про міські вулиці. Ти знаєш основні особи у місцевій владі і можеш легко отримати доступ до місць злочинів або закритих зон міста. Твої розслідувальні навички допомагають тобі швидко знаходити підказки та свідків.'
        },
        {
            name: BackgroundCategory.INVESTIGATOR_VRGTR,
            source: Source.VRGTR,
            skillProficiencies: {
                choices: [Skills.INSIGHT, Skills.INVESTIGATION, Skills.PERCEPTION],
                choiceCount: 2
            },
            toolProficiencies: [ToolCategory.DISGUISE_KIT, ToolCategory.THIEVES_TOOLS],
            languagesToChooseCount: 0,
            items: [
                { name: 'Збільшувальне скло', quantity: 1 },
                { name: 'Доказ зі справи, яку ви розслідували раніше', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }],
            specialAbilityName: 'Official Inquiry',
            description: 'Ви вмієте отримувати доступ до людей і місць, щоб дізнатися потрібне. Поєднавши швидку мову, наполегливість і офіційно виглядаючі документи, ви можете потрапити до місця чи до людини, повʼязаних зі злочином, який розслідуєте. Ті, хто не причетний до вашого розслідування, не стають на заваді або передають ваші прохання далі. Крім того, місцева поліція має про вас чітку думку: вважає вас або набридливою перешкодою, або своїм.'
        },
        {
            name: BackgroundCategory.KNIGHT_OF_THE_ORDER,
            source: Source.SCAG,
            skillProficiencies: [Skills.ATHLETICS, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.GAMING_SET], // ВИПРАВЛЕНО: тільки один!
            languagesToChooseCount: 1,
            items: [
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'Перстень-печатка ордену', quantity: 1 },
                { name: 'Банер або інший символ ордену', quantity: 1 },
                { name: 'зм', quantity: 10 }],
            specialAbilityName: 'Лицарський Орден',
            description: 'Ти отримуєш житло та підтримку від людей, які лояльні до твого ордену. Це може включати лицарів, послідовників, священиків або навіть простолюдинів, які підтримують твою справу. Ти також можеш розраховувати на допомогу від твого ордену в часи потреби, і твій статус члена ордену відкриває тобі двері в певних колах.'
        },
        {
            name: BackgroundCategory.MERCENARY_VETERAN,
            source: Source.SCAG,
            skillProficiencies: [Skills.ATHLETICS, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.GAMING_SET, ToolCategory.VEHICLES_LAND],
            items: [
                { name: 'Уніформа найманця', quantity: 1 },
                { name: 'Інсигнія компанії', quantity: 1 },
                { name: 'Набір для гри в кості або гральні карти', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Найманська Репутація',
            description: 'Ти маєш контакти в найманській спільноті, і знаєш, де знайти роботу. Ти також можеш отримати інформацію про роботодавців, союзників та ворогів через мережу найманців, з якими працював. Твоя репутація як досвідченого найманця передує тобі.'
        },
        {
            name: BackgroundCategory.URBAN_BOUNTY_HUNTER,
            source: Source.SCAG,
            skillProficiencies: [Skills.DECEPTION, Skills.INSIGHT],
            toolProficiencies: [ToolCategory.GAMING_SET, ToolCategory.MUSICAL_INSTRUMENT, ToolCategory.THIEVES_TOOLS], // ВИПРАВЛЕНО: закрито масив, має вибір 2 з цих трьох
            items: [
                { name: 'Відповідний одяг', quantity: 1 },
                { name: 'зм', quantity: 20 }
            ],
            specialAbilityName: 'Вушка на Землі',
            description: 'Ти звик до спілкування з інформаторами та контактами в кримінальному світі. Ти знаєш, як отримати інформацію про місцеперебування людей, чутки та секрети міста через свої контакти. Твоє знання міських вулиць та підземного світу дає тобі перевагу при пошуку цілей.'
        },
        {
            name: BackgroundCategory.UTHGARDT_TRIBE_MEMBER,
            source: Source.SCAG,
            skillProficiencies: [Skills.ATHLETICS, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS, ToolCategory.MUSICAL_INSTRUMENT], // ВИПРАВЛЕНО: має вибір одного
            languagesToChooseCount: 1,
            items: [
                { name: 'Мисливська пастка', quantity: 1 },
                { name: 'Тотем або татуювання племені', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Спадок Племені',
            description: 'Члени твого племені Утгардта надають тобі притулок та допомогу, навіть якщо ризикують. Ти також маєш знання про території племен, їхні традиції та можеш орієнтуватися в їхній ієрархії. Інші племена Утгардта можуть визнати тебе як брата або сестру, залежно від стосунків між племенами.'
        },
        {
            name: BackgroundCategory.WATERDHAVIAN_NOBLE,
            source: Source.SCAG,
            skillProficiencies: [Skills.HISTORY, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.GAMING_SET, ToolCategory.MUSICAL_INSTRUMENT], // ВИПРАВЛЕНО: має вибір одного
            languagesToChooseCount: 1,
            items: [
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'Перстень-печатка', quantity: 1 },
                { name: 'Свиток з родоводом', quantity: 1 },
                { name: 'зм', quantity: 20 }
            ],
            specialAbilityName: 'Знайомство в Глибоких Водах',
            description: 'Ти знаєш багато впливових людей у Глибоких Водах і можеш отримати доступ до вищого суспільства міста. Люди схильні думати найкраще про тебе завдяки твоєму знатному походженню. Твої звʼязки з могутніми родинами Глибоких Вод відкривають тобі багато дверей.'
        },
        {
            name: BackgroundCategory.FISHER,
            source: Source.SCAG,
            skillProficiencies: [Skills.HISTORY, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.FISHING_TACKLE], // ДОДАНО!
            items: [
                { name: 'Риболовна снасть', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Збір Моря',
            description: 'Ти маєш глибоке розуміння рибальства, морських традицій та знаєш, де знайти найкращі місця для лову. Рибалки та мешканці узбережжя сприймають тебе як одного з них і охоче діляться інформацією про море, погоду та морські небезпеки.'
        },
        {
            name: BackgroundCategory.SHIPWRIGHT,
            source: Source.SCAG,
            skillProficiencies: [Skills.HISTORY, Skills.PERCEPTION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS, ToolCategory.VEHICLES_WATER],
            items: [
                { name: 'Інструменти тесляра', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Я Знаю Корабель',
            description: 'Коли ти на борту корабля, ти можеш швидко оцінити його стан, якість та можливі слабкості. Ти також маєш контакти серед суднобудівників та можеш отримати доступ до верфей для ремонту або будівництва суден.'
        },
        {
            name: BackgroundCategory.SMUGGLER,
            source: Source.SCAG,
            skillProficiencies: [Skills.ATHLETICS, Skills.DECEPTION],
            toolProficiencies: [ToolCategory.VEHICLES_WATER],
            items: [
                { name: 'Дубинка', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: 'У Тобі на Дні',
            description: 'У тебе є знання про секретні маршрути, приховані сховища та способи уникнути митників. Коли ти на знайомій території, ти можеш знайти шляхи для контрабанди товарів або людей, а також знаєш, де приховати речі від чужих очей.'
        },
        {
            name: BackgroundCategory.MARINE,
            source: Source.SCAG,
            skillProficiencies: [Skills.ATHLETICS, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.VEHICLES_LAND, ToolCategory.VEHICLES_WATER],
            items: [
                { name: 'Кинджал', quantity: 1 },
                { name: 'Знак рангу', quantity: 1 },
                { name: 'Набір кісток або гральні карти', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Стійкість',
            description: 'Твоє військове тренування на морі дало тобі здатність витримувати важкі умови. Ти можеш діяти ефективно навіть у суворих умовах і знаєш, як виживати на борту корабля під час тривалих походів та морських битв.'
        },
        {
            name: BackgroundCategory.AZORIUS_FUNCTIONARY,
            source: Source.GGTR,
            skillProficiencies: [Skills.INSIGHT, Skills.INTIMIDATION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Інсигнія Азоріусу', quantity: 1 },
                { name: 'Сувій з текстом закону', quantity: 1 },
                { name: 'Пляшечка синього чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Юридичний Авторитет',
            description: 'Як член Сенату Азоріус, ти маєш владу застосовувати закони та можеш викликати варту для допомоги в законних справах. Люди схильні підкорятися твоєму авторитету, коли ти посилаєшся на закон. Твоє знання юридичних процедур дає тобі перевагу в судових справах.'
        },
        {
            name: BackgroundCategory.BOROS_LEGIONNAIRE,
            source: Source.GGTR,
            skillProficiencies: [Skills.ATHLETICS, Skills.INTIMIDATION],
            toolProficiencies: [ToolCategory.GAMING_SET, ToolCategory.VEHICLES_LAND],
            languagesToChooseCount: 1,
            items: [
                { name: 'Інсигнія Боросу', quantity: 1 },
                { name: 'Трофей від переможеного ворога', quantity: 1 },
                { name: 'Набір для гри', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Легіонерська Підтримка',
            description: 'Ти можеш розраховувати на допомогу інших членів Легіону Борос. Вони надають тобі їжу, житло та підтримку в бою, якщо це не суперечить їхньому обовʼязку. Твоя відданість справедливості та порядку визнається іншими легіонерами.'
        },
        {
            name: BackgroundCategory.DIMIR_OPERATIVE,
            source: Source.GGTR,
            skillProficiencies: [Skills.DECEPTION, Skills.STEALTH],
            toolProficiencies: [ToolCategory.DISGUISE_KIT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Три комплекти одягу для різних особистостей', quantity: 3 },
                { name: 'Набір для маскування', quantity: 1 },
                { name: 'Інсигнія Діміру', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Таємні Контакти',
            description: 'У тебе є доступ до мережі шпигунів та інформаторів Дімір. Ти можеш передавати та отримувати секретні повідомлення через цю мережу і отримувати розвідувальну інформацію. Твоя здатність зникати в тіні та оперувати непомітно високо цінується.'
        },
        {
            name: BackgroundCategory.GOLGARI_AGENT,
            source: Source.GGTR,
            skillProficiencies: [Skills.NATURE, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.POISONERS_KIT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Інсигнія Голгарі', quantity: 1 },
                { name: 'Набір труїв', quantity: 1 },
                { name: 'Домашній крихітний жучок', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Мережа Підземелля',
            description: 'Ти знаєш шляхи через підземні тунелі Голгарі і можеш орієнтуватися в них. Члени Рою Голгарі надають тобі притулок та базову підтримку. Твоє розуміння циклів життя та смерті дає тобі унікальну перспективу.'
        },
        {
            name: BackgroundCategory.GRUUL_ANARCH,
            source: Source.GGTR,
            skillProficiencies: [Skills.ANIMAL_HANDLING, Skills.ATHLETICS],
            toolProficiencies: [ToolCategory.HERBALISM_KIT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Інсигнія Груулу', quantity: 1 },
                { name: 'Набір травника', quantity: 1 },
                { name: 'Мисливська пастка', quantity: 1 },
                { name: 'Трофей від тварини', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Дика Свобода',
            description: 'Ти можеш знайти прихисток серед кланів Груул у диких зонах міста. Вони визнають тебе як одного з них і не перешкоджатимуть твоєму проходу через їхню територію. Твоє презирство до цивілізації та законів резонує з філософією кланів.'
        },
        {
            name: BackgroundCategory.IZZET_ENGINEER,
            source: Source.GGTR,
            skillProficiencies: [Skills.ARCANA, Skills.INVESTIGATION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Інсигнія Іззету', quantity: 1 },
                { name: 'Один ремісничий інструмент', quantity: 1 },
                { name: 'Обгоріла книга записів', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Дивовижні Винаходи',
            description: 'Ти маєш доступ до лабораторій Іззет та можеш використовувати їхнє обладнання для своїх експериментів. Інші члени гільдії можуть надати тобі технічну допомогу або запчастини. Твоя схильність до експериментів та інновацій високо цінується.'
        },
        {
            name: BackgroundCategory.ORZHOV_REPRESENTATIVE,
            source: Source.GGTR,
            skillProficiencies: [Skills.INTIMIDATION, Skills.RELIGION],
            toolProficiencies: [ToolCategory.JEWELERS_TOOLS], // ДОДАНО!
            languagesToChooseCount: 1,
            items: [
                { name: 'Інсигнія Оржова', quantity: 1 },
                { name: 'Ваги ювеліра', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Зобовʼязання Оржова',
            description: 'Ти можеш використовувати свої звʼязки з Синдикатом Оржов для отримання позик, юридичної підтримки або тиску на боржників. Твоя влада ґрунтується на боргових зобовʼязаннях та релігійному авторитеті. Багато людей боргують Синдикату, і ти можеш використовувати це.'
        },
        {
            name: BackgroundCategory.RAKDOS_CULTIST,
            source: Source.GGTR,
            skillProficiencies: [Skills.ACROBATICS, Skills.PERFORMANCE],
            toolProficiencies: [ToolCategory.MUSICAL_INSTRUMENT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Інсигнія Ракдоса', quantity: 1 },
                { name: 'Музичний інструмент', quantity: 1 },
                { name: 'Костюм', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Культ Розваг',
            description: 'Ти можеш виступати в культових закладах Ракдос, отримуючи їжу та житло. Інші члени культу визнають тебе і можуть надати підтримку, якщо це обіцяє бути розважальним. Твоя любов до хаосу та видовищ робить тебе популярним серед культистів.'
        },
        {
            name: BackgroundCategory.SELESNYA_INITIATE,
            source: Source.GGTR,
            skillProficiencies: [Skills.NATURE, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.HERBALISM_KIT], // ВИПРАВЛЕНО: було ARTISAN_TOOLS
            items: [
                { name: 'Інсигнія Селесніі', quantity: 1 },
                { name: 'Набір травника', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 5 }
            ],
            specialAbilityName: 'Конклав Єдності',
            description: 'Ти маєш доступ до спільнот Конклаву Селесніі, де можеш отримати їжу, житло та підтримку від членів громади. Вони розглядають тебе як частину великої сімʼї. Твоя віра в єдність та гармонію резонує з філософією Конклаву.'
        },
        {
            name: BackgroundCategory.SIMIC_SCIENTIST,
            source: Source.GGTR,
            skillProficiencies: [Skills.ARCANA, Skills.MEDICINE],
            toolProficiencies: [ToolCategory.HERBALISM_KIT],
            languagesToChooseCount: 2,
            items: [
                { name: 'Інсигнія Сіміку', quantity: 1 },
                { name: 'Набір травника', quantity: 1 },
                { name: 'Книга нотаток', quantity: 1 },
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Біомантія',
            description: 'Ти маєш доступ до лабораторій Сіміка та можеш проводити експерименти з біологічною адаптацією. Інші вчені Сіміка можуть надати тобі зразки, інформацію або обладнання. Твоє розуміння еволюції та адаптації дає тобі унікальні можливості.'
        },
        {
            name: BackgroundCategory.GRINNER,
            source: Source.EGTW,
            skillProficiencies: [Skills.DECEPTION, Skills.PERFORMANCE],
            toolProficiencies: [ToolCategory.DISGUISE_KIT, ToolCategory.MUSICAL_INSTRUMENT], // ВИПРАВЛЕНО
            items: [
                { name: 'Набір для маскування', quantity: 1 },
                { name: 'Музичний інструмент', quantity: 1 },
                { name: 'Сигнет з емблемою Golden Grin', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: 'Золота Усмішка',
            description: 'Як член Golden Grin, ти маєш доступ до мережі артистів-шпигунів та контактів. Ти можеш передавати секретні повідомлення через виступи та отримувати розвідку від інших Гріннерів. Твоя здатність поєднувати розваги та шпигунство високо цінується.'
        },
        {
            name: BackgroundCategory.VOLSTRUCKER_AGENT,
            source: Source.EGTW,
            skillProficiencies: [Skills.DECEPTION, Skills.STEALTH],
            toolProficiencies: [ToolCategory.POISONERS_KIT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'Чорний плащ з капюшоном', quantity: 1 },
                { name: 'Набір для отруєння', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Тіньовий Агент',
            description: 'Як агент Фольструкерів, ти навчений методам убивства та шпигунства. Ти маєш контакти в Імперії Дуендальяна та можеш отримати доступ до ресурсів для виконання місій. Твоє тренування робить тебе ідеальним інструментом для темних справ.'
        },
        {
            name: BackgroundCategory.ATHLETE,
            source: Source.MOOT,
            skillProficiencies: [Skills.ACROBATICS, Skills.ATHLETICS],
            toolProficiencies: [ToolCategory.VEHICLES_LAND],
            languagesToChooseCount: 1,
            items: [
                { name: 'Бронзовий диск або шкіряний мʼяч', quantity: 1 },
                { name: 'Подарунок від шанувальника', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Слава Чемпіона',
            description: 'Завдяки своїм спортивним досягненням ти відомий у своєму регіоні. Люди визнають тебе і часто хочуть почути історії про твої перемоги. Ти можеш використовувати свою славу для отримання аудієнції або привілеїв у місцях, де спорт цінується.'
        },
        {
            name: BackgroundCategory.LOREHOLD_STUDENT,
            source: Source.SACOC,
            skillProficiencies: [Skills.HISTORY, Skills.RELIGION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Молоток', quantity: 1 },
                { name: 'Книга історії', quantity: 1 },
                { name: 'Шкільна форма', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: "Lorehold Initiate",
            description: "Ви отримуєте рису Посвячений Стріксхейвена (Лорхолд){{Strixhaven Initiate (Lorehold)}} і маєте обрати в ній Lorehold.\n\nЯкщо ви маєте здібність Чаротворення{{Spellcasting}} або Магія угоди{{Pact Magic}}, заклинання з наведеного нижче списку додаються до списку заклинань вашого чаротворчого класу. Якщо ви мультикласовий персонаж із кількома списками заклинань, вони додаються до всіх цих списків.\n\n1-й рівень: <a href=\"/spells/comprehend-languages\">Розуміння мов [Comprehend Languages]</a>, <a href=\"/spells/identify\">Розпізнавання [Identify]</a>.\n\n2-й рівень: <a href=\"/spells/borrowed-knowledge\">Позичене знання [Borrowed Knowledge]</a>, <a href=\"/spells/locate-object\">Пошук предмета [Locate Object]</a>.\n\n3-й рівень: <a href=\"/spells/speak-with-dead\">Розмова з мертвими [Speak with Dead]</a>, <a href=\"/spells/spirit-guardians\">Духи захисники [Spirit Guardians]</a>.\n\n4-й рівень: <a href=\"/spells/arcane-eye\">Арканне око [Arcane Eye]</a>, <a href=\"/spells/stone-shape\">Форма каменю [Stone Shape]</a>.\n\n5-й рівень: <a href=\"/spells/flame-strike\">Полумʼяний удар [Flame Strike]</a>, <a href=\"/spells/legend-lore\">Знання легенд [Legend Lore]</a>.\n\nПоміркуйте, як змінити вигляд ваших заклинань під час накладання. Заклинання Lorehold можуть створювати видовища золотого світла. Як чаротворчий фокус ви можете використовувати книгу або сувій, а ефекти заклинань можуть нагадувати довідники, які ви вивчаєте.",
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.STRIXHAVEN_INITIATE_LOREHOLD, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.PRISMARI_STUDENT,
            source: Source.SACOC,
            skillProficiencies: [Skills.ACROBATICS, Skills.PERFORMANCE],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS, ToolCategory.MUSICAL_INSTRUMENT], // ВИПРАВЛЕНО
            languagesToChooseCount: 1,
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Один артефакт мистецтва', quantity: 1 },
                { name: 'Шкільна форма', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: "Prismari Initiate",
            description: "Ви отримуєте рису Посвячений Стріксхейвена (Прізмарі){{Strixhaven Initiate (Prismari)}} і маєте обрати в ній Prismari.\n\nЯкщо ви маєте здібність Чаротворення{{Spellcasting}} або Магія угоди{{Pact Magic}}, заклинання з наведеного нижче списку додаються до списку заклинань вашого чаротворчого класу. Якщо ви мультикласовий персонаж із кількома списками заклинань, вони додаються до всіх цих списків.\n\n1-й рівень: <a href=\"/spells/chromatic-orb\">Кольорова кулька [Chromatic Orb]</a>, <a href=\"/spells/thunderwave\">Громова хвиля [Thunderwave]</a>.\n\n2-й рівень: <a href=\"/spells/flaming-sphere\">Палюча сфера [Flaming Sphere]</a>, <a href=\"/spells/kinetic-jaunt\">Кінетичний скік [Kinetic Jaunt]</a>.\n\n3-й рівень: <a href=\"/spells/haste\">Прискорення [Haste]</a>, <a href=\"/spells/water-walk\">Ходіння по воді [Water Walk]</a>.\n\n4-й рівень: <a href=\"/spells/freedom-of-movement\">Свобода рухів [Freedom of Movement]</a>, <a href=\"/spells/wall-of-fire\">Стіна вогню [Wall of Fire]</a>.\n\n5-й рівень: <a href=\"/spells/cone-of-cold\">Конус холоду [Cone of Cold]</a>, <a href=\"/spells/conjure-elemental\">Зʼява стихійника [Conjure Elemental]</a>.\n\nПоміркуйте, як змінити вигляд ваших заклинань під час накладання. Заклинання Prismari можна супроводжувати динамічними рухами й жестами: це водночас танець і соматичний компонент. Навіть спалах вогню у ваших руках стає витвором мистецтва, а стихійні сили складаються у грандіозні візерунки. Після розсіювання заклинань ці сили можуть залишатися декоративними елементами на вашому тілі чи одязі: іскри танцюють у волоссі, а дотик залишає сліди інею.",
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.STRIXHAVEN_INITIATE_PRISMARI, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.QUANDRIX_STUDENT,
            source: Source.SACOC,
            skillProficiencies: [Skills.ARCANA, Skills.NATURE],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Рахівниця', quantity: 1 },
                { name: 'Книга аркан теорії', quantity: 1 },
                { name: 'Шкільна форма', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: "Quandrix Initiate",
            description: "Ви отримуєте рису Посвячений Стріксхейвена (Квандрікс){{Strixhaven Initiate (Quandrix)}} і маєте обрати в ній Quandrix.\n\nЯкщо ви маєте здібність Чаротворення{{Spellcasting}} або Магія угоди{{Pact Magic}}, заклинання з наведеного нижче списку додаються до списку заклинань вашого чаротворчого класу. Якщо ви мультикласовий персонаж із кількома списками заклинань, вони додаються до всіх цих списків.\n\n1-й рівень: <a href=\"/spells/entangle\">Обплутування [Entangle]</a>, <a href=\"/spells/guiding-bolt\">Спрямований заряд [Guiding Bolt]</a>.\n\n2-й рівень: <a href=\"/spells/enlarge-reduce\">Збільшення/Зменшення [Enlarge/Reduce]</a>, <a href=\"/spells/vortex-warp\">Вихрове переміщення [Vortex Warp]</a>.\n\n3-й рівень: <a href=\"/spells/aura-of-vitality\">Аура живучості [Aura of Vitality]</a>, <a href=\"/spells/haste\">Прискорення [Haste]</a>.\n\n4-й рівень: <a href=\"/spells/control-water\">Контроль води [Control Water]</a>, <a href=\"/spells/freedom-of-movement\">Свобода рухів [Freedom of Movement]</a>.\n\n5-й рівень: <a href=\"/spells/circle-of-power\">Коло сили [Circle of Power]</a>, <a href=\"/spells/passwall\">Створити прохід [Passwall]</a>.\n\nПоміркуйте, як змінити вигляд ваших заклинань під час накладання. Заклинання Quandrix можуть проявлятися серед калейдоскопічних вихорів фрактальних візерунків, які підсилюють найменші рухи ваших соматичних компонентів. Коли магія створює або змінює істот, вона може ненадовго оточувати цілі мерехтливими фрактальними чи мозаїчними візерунками.",
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.STRIXHAVEN_INITIATE_QUANDRIX, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.SILVERQUILL_STUDENT,
            source: Source.SACOC,
            skillProficiencies: [Skills.INTIMIDATION, Skills.PERSUASION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Книга поезії', quantity: 1 },
                { name: 'Том історії', quantity: 1 },
                { name: 'Шкільна форма', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: "Silverquill Initiate",
            description: "Ви отримуєте рису Посвячений Стріксхейвена (Сілверквіл){{Strixhaven Initiate (Silverquill)}} і маєте обрати в ній Silverquill.\n\nЯкщо ви маєте здібність Чаротворення{{Spellcasting}} або Магія угоди{{Pact Magic}}, заклинання з наведеного нижче списку додаються до списку заклинань вашого чаротворчого класу. Якщо ви мультикласовий персонаж із кількома списками заклинань, вони додаються до всіх цих списків.\n\n1-й рівень: <a href=\"/spells/dissonant-whispers\">Дисонуючий шепіт [Dissonant Whispers]</a>, <a href=\"/spells/silvery-barbs\">Сріблясті шпильки [Silvery Barbs]</a>.\n\n2-й рівень: <a href=\"/spells/calm-emotions\">Вгамування емоцій [Calm Emotions]</a>, <a href=\"/spells/darkness\">Темрява [Darkness]</a>.\n\n3-й рівень: <a href=\"/spells/beacon-of-hope\">Маяк надії [Beacon of Hope]</a>, <a href=\"/spells/daylight\">Денне світло [Daylight]</a>.\n\n4-й рівень: <a href=\"/spells/compulsion\">Примушування [Compulsion]</a>, <a href=\"/spells/confusion\">Спантеличення [Confusion]</a>.\n\n5-й рівень: <a href=\"/spells/dominate-person\">Підкорення особистості [Dominate Person]</a>, <a href=\"/spells/rarys-telepathic-bond\">Телепатичний звʼязок Рері [Rary's Telepathic Bond]</a>.\n\nПоміркуйте, як змінити вигляд ваших заклинань під час накладання. Заклинання Silverquill можуть супроводжуватися зображеннями чорнильних плям або хвилями золотого світла. Звукові ефекти часто нагадують посилене відлуння вашого голосу, який вимовляє вербальні компоненти заклинань, навіть серед гуркоту блискавок чи вогняного виверження.",
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.STRIXHAVEN_INITIATE_SILVERQUILL, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.WITHERBLOOM_STUDENT,
            source: Source.SACOC,
            skillProficiencies: [Skills.NATURE, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.HERBALISM_KIT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Набір травника', quantity: 1 },
                { name: 'Залізний казан', quantity: 1 },
                { name: 'Шкільна форма', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: "Witherbloom Initiate",
            description: "Ви отримуєте рису Посвячений Стріксхейвена (Візерблум){{Strixhaven Initiate (Witherbloom)}} і маєте обрати в ній Witherbloom.\n\nЯкщо ви маєте здібність Чаротворення{{Spellcasting}} або Магія угоди{{Pact Magic}}, заклинання з наведеного нижче списку додаються до списку заклинань вашого чаротворчого класу. Якщо ви мультикласовий персонаж із кількома списками заклинань, вони додаються до всіх цих списків.\n\n1-й рівень: <a href=\"/spells/cure-wounds\">Лікування ран [Cure Wounds]</a>, <a href=\"/spells/inflict-wounds\">Завдання ран [Inflict Wounds]</a>.\n\n2-й рівень: <a href=\"/spells/lesser-restoration\">Мале відновлення [Lesser Restoration]</a>, <a href=\"/spells/wither-and-bloom\">Вʼянення і цвітіння [Wither and Bloom]</a>.\n\n3-й рівень: <a href=\"/spells/revivify\">Відродження [Revivify]</a>, <a href=\"/spells/vampiric-touch\">Вампіричний дотик [Vampiric Touch]</a>.\n\n4-й рівень: <a href=\"/spells/blight\">Усихання [Blight]</a>, <a href=\"/spells/death-ward\">Захист від смерті [Death Ward]</a>.\n\n5-й рівень: <a href=\"/spells/antilife-shell\">Оболонка проти живих [Antilife Shell]</a>, <a href=\"/spells/greater-restoration\">Більше відновлення [Greater Restoration]</a>.\n\nПоміркуйте, як змінити вигляд ваших заклинань під час накладання. Для заклинань Witherbloom можна використовувати матеріальні компоненти або чаротворчий фокус із болотного середовища цього коледжу, а їхні ефекти можуть нагадувати ці природні елементи. Серед ефектів ваших заклинань можуть виникати примарні обриси болотних тварин чи рослин.",
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.STRIXHAVEN_INITIATE_WITHERBLOOM, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.ASTRAL_DRIFTER,
            source: Source.SPELLJAMMER, // Потрібно додати правильний source
            skillProficiencies: [Skills.INSIGHT, Skills.RELIGION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Щоденник', quantity: 1 },
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Божественне Прозріння',
            description: 'Твої подорожі астральним планом дали тобі унікальний погляд на мультивсесвіт. Час від часу ти отримуєш прозріння або видіння, які можуть вказати шлях або попередити про небезпеку. Твій досвід у астральній площині змінив твоє сприйняття реальності.',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.MAGIC_INITIATE, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.FACELESS,
            source: Source.BGDIA, // Baldur's Gate: Descent into Avernus
            skillProficiencies: [Skills.DECEPTION, Skills.INTIMIDATION],
            toolProficiencies: [ToolCategory.DISGUISE_KIT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Набір для маскування', quantity: 1 },
                { name: 'Костюм або друга персона', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Подвійна Особистість',
            description: 'Ти створив персону, яка приховує твою справжню ідентичність. У тебе є костюм та маскування, які дозволяють тобі приховувати свою справжню особу. Люди не можуть зʼєднати твої дві ідентичності, якщо ти не розкриваєш себе. Ця подвійність дає тобі свободу діяти.'
        },
        {
            name: BackgroundCategory.FAILED_MERCHANT,
            source: Source.AI, // Acquisitions Incorporated
            skillProficiencies: [Skills.INVESTIGATION, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Ремісничі інструменти', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Підприємницька Інтуїція',
            description: 'Попри свої невдачі, ти навчився розпізнавати хороші ділові можливості та підозрілі угоди. Ти можеш оцінити приблизну вартість товарів та знаєш основи комерції. Твій досвід невдач навчив тебе уникати типових пасток бізнесу.'
        },
        {
            name: BackgroundCategory.FEYLOST,
            source: Source.WBTW, // Wild Beyond the Witchlight
            skillProficiencies: [Skills.DECEPTION, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.MUSICAL_INSTRUMENT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Музичний інструмент', quantity: 1 },
                { name: 'Три трінкети', quantity: 3 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 8 }
            ],
            specialAbilityName: 'Вилучена Памʼять',
            description: 'Твій час у Фейвайлді залишив тебе зі звʼязком з цим планом. Фейські істоти визнають, що ти був у їхньому світі, і можуть ставитися до тебе по-різному - деякі з цікавістю, інші з підозрою. Твій досвід у Фейвайлді змінив тебе незворотно.'
        },
        {
            name: BackgroundCategory.GAMBLER,
            source: Source.AI,
            skillProficiencies: [Skills.DECEPTION, Skills.INSIGHT],
            toolProficiencies: [ToolCategory.GAMING_SET],
            items: [
                { name: 'Набір для азартних ігор', quantity: 1 },
                { name: 'Талісман на удачу', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: 'Ніколи не Програєш',
            description: 'У тебе є талант читати людей та розуміти шанси. Ти знаєш, як знайти азартні ігри в будь-якому місті та маєш контакти серед інших гравців. Коли ти програєш, ти зазвичай знаєш, як вибратися з неприємностей, використовуючи свою кмітливість.'
        },
        {
            name: BackgroundCategory.HAUNTED_ONE,
            source: Source.COS, // Curse of Strahd
            skillProficiencies: [Skills.ARCANA, Skills.INVESTIGATION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Сундук', quantity: 1 },
                { name: 'Лом', quantity: 1 },
                { name: 'Молоток', quantity: 1 },
                { name: 'Деревʼяні кілки', quantity: 3 },
                { name: 'Святе символічне зображення', quantity: 1 },
                { name: 'Фляга святої води', quantity: 1 },
                { name: 'Набір кайданів', quantity: 1 },
                { name: 'Сталева дзеркальце', quantity: 1 },
                { name: 'Фляга олії', quantity: 1 },
                { name: 'Набір для розпалювання вогню', quantity: 1 },
                { name: 'Факели', quantity: 3 },
                { name: 'Трінкет особливого значення', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'sp', quantity: 1 }
            ],
            specialAbilityName: 'Серце Темряви',
            description: 'Ті, хто дивляться в твої очі, можуть бачити, що ти зіткнувся з жахами поза розумінням більшості. Хоча простолюдини можуть тебе боятися, ті, хто борються з надприродним злом, розпізнають у тобі споріднену душу. Твій досвід залишив незмивні шрами на твоїй психіці.'
        },
        {
            name: BackgroundCategory.PLAINTIFF,
            source: Source.AI,
            skillProficiencies: [Skills.MEDICINE, Skills.PERSUASION],
            toolProficiencies: [], // Немає tool proficiencies
            languagesToChooseCount: 1,
            items: [
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 20 }
            ],
            specialAbilityName: 'Право на Компенсацію',
            description: 'Ти маєш законну справу проти когось або чогось. Ти знаєш основи права та можеш орієнтуватися в юридичних системах. Адвокати та судді схильні вислухати твою справу. Твоя наполегливість у пошуках справедливості визначає твої дії.'
        },
        {
            name: BackgroundCategory.RIVAL_INTERN,
            source: Source.AI,
            skillProficiencies: [Skills.HISTORY, Skills.INVESTIGATION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1,
            items: [
                { name: 'Набір інструментів', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Корпоративна Хитрість',
            description: 'Твій досвід роботи в корпорації дав тобі розуміння бюрократії та внутрішньої політики організацій. Ти знаєш, як орієнтуватися в корпоративних структурах та отримувати інформацію через офіційні та неофіційні канали.'
        },
        {
            name: BackgroundCategory.WILDSPACER,
            source: Source.SPELLJAMMER, // Spelljammer
            skillProficiencies: [Skills.ATHLETICS, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.NAVIGATORS_TOOLS, ToolCategory.VEHICLES_WATER], // ВИПРАВЛЕНО
            items: [
                { name: 'Шпилька для канатів (дубинка)', quantity: 1 },
                { name: 'Навігаційні інструменти', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Адаптація до Дикого Простору',
            description: 'Твої подорожі диким простором дали тобі знання про різні світи та космічні явища. Інші космічні мандрівники визнають тебе як досвідченого подорожнього та можуть поділитися інформацією.\n\n**Адаптація до Дикого Простору (Wildspace Adaptation):** Ви отримуєте рису «Здоровань». Крім того, ви навчилися пристосовуватися до нульової гравітації. Перебування в невагомості не дає вам <a href="/rules/abilities#advantage-and-disadvantage--advantage-and-disadvantage">перешкоди</a> на кидки атак ближнього бою.',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.TOUGH, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.WITCHLIGHT_HAND,
            source: Source.WBTW,
            skillProficiencies: [Skills.PERFORMANCE, Skills.SLEIGHT_OF_HAND],
            toolProficiencies: [ToolCategory.DISGUISE_KIT, ToolCategory.MUSICAL_INSTRUMENT], // ВИПРАВЛЕНО
            languagesToChooseCount: 1,
            items: [
                { name: 'Набір для маскування або музичний інструмент', quantity: 1 },
                { name: 'Фестивальна сувенірна маска', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 8 }
            ],
            specialAbilityName: 'Відчуття Карнавалу',
            description: 'Твій час у карнавалі Відьомського Світла дав тобі особливе відчуття магії та дива. Ти можеш розпізнати ілюзії та фейську магію легше за інших, і фейські істоти можуть реагувати на тебе інакше через твій звʼязок з карнавалом.'
        },
        {
            name: BackgroundCategory.KNIGHT_OF_SOLAMNIA,
            source: Source.DRAGONLANCE,
            skillProficiencies: [Skills.ATHLETICS, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.MUSICAL_INSTRUMENT],
            languagesToChooseCount: 1,
            items: [
                { name: 'Інсигнія рангу', quantity: 1 },
                { name: 'Набір дорожнього одягу', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Лицарський Кодекс',
            description: 'Як лицар Соламнії, ти звʼязаний клятвою честі та маєш повагу серед тих, хто знає про лицарів. Інші лицарі та ті, хто поважає закон, надають тобі допомогу та підтримку. Твоя відданість честі та справедливості визначає твої дії.',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.SQUIRE_OF_SOLAMNIA, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.MAGE_OF_HIGH_SORCERY,
            source: Source.DRAGONLANCE,
            skillProficiencies: [Skills.ARCANA, Skills.HISTORY],
            languagesToChooseCount: 2,
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Звичайна роба', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Високе Чаклунство',
            description: 'Твоє навчання в Ордені Високого Чаклунства дало тобі глибоке розуміння магії. Ти маєш доступ до бібліотек та ресурсів ордену, а інші чарівники визнають твою освіту. Твоє розуміння архіканних мистецтв виділяє тебе серед звичайних чарівників. \n\n **Надає рису** "Посвячений у Високе Чародійство"',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.INITIATE_OF_HIGH_SORCERY, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.HOUSE_AGENT,
            source: Source.EBERRON,
            skillProficiencies: [Skills.INVESTIGATION, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 1, // ДОДАНО!
            items: [
                { name: 'Набір ремісничих інструментів', quantity: 1 },
                { name: 'Ідентифікаційні папери Дому', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 20 }
            ],
            specialAbilityName: 'Влада Дому',
            description: 'Як агент драконічого дому, ти маєш доступ до ресурсів та контактів свого дому. Ти можеш використовувати вплив дому для отримання інформації, послуг або підтримки в справах, що стосуються інтересів дому. Твоє драконяче тавро відкриває багато дверей.'
        },
        {
            name: BackgroundCategory.ARTISAN_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.INVESTIGATION, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            items: [
                { name: 'Ремісничі інструменти (на вибір)', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 32 }
            ],
            specialAbilityName: 'Майстерність Ремісника',
            description: 'Твоя репутація як майстрового ремісника відома в твоєму регіоні. Ти можеш отримати аудієнцію з місцевими ремісниками, купцями та знатними особами, які цінують якісну роботу. Ти також можеш працювати, щоб заробляти на скромне життя в будь-якому місті.'
        },
        {
            name: BackgroundCategory.CHARLATAN_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.DECEPTION, Skills.SLEIGHT_OF_HAND],
            toolProficiencies: [ToolCategory.FORGERY_KIT],
            items: [
                { name: 'Набір для підробки', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 15 }
            ],
            specialAbilityName: 'Фальшива Особистість',
            description: 'Ти маєш фальшиву особистість, включаючи документацію, встановлені знайомства та маскування. Ти можеш підробляти документи та прийняти цю персону, коли потрібно. Твоя здатність обманювати та маніпулювати дає тобі перевагу в соціальних ситуаціях.'
        },
        {
            name: BackgroundCategory.CRIMINAL_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.SLEIGHT_OF_HAND, Skills.STEALTH],
            toolProficiencies: [ToolCategory.THIEVES_TOOLS],
            items: [
                { name: 'Ломик', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 16 }
            ],
            specialAbilityName: 'Злочинні Контакти',
            description: 'У тебе є мережа контактів у кримінальному світі. Ти знаєш, як отримувати інформацію, передавати повідомлення та знаходити безпечні будинки в містах, які ти відвідуєш. Твої звʼязки з підземним світом дають тобі доступ до ресурсів поза законом.'
        },
        {
            name: BackgroundCategory.ENTERTAINER_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.ACROBATICS, Skills.PERFORMANCE],
            toolProficiencies: [ToolCategory.MUSICAL_INSTRUMENT],
            items: [
                { name: 'Музичний інструмент (на вибір)', quantity: 1 },
                { name: 'Костюм', quantity: 2 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 11 }
            ],
            specialAbilityName: 'За Популярним Запитом',
            description: 'Ти можеш знайти місце для виступу в тавернах, ярмарках або театрах. Твої виступи забезпечують тобі житло та їжу, а також роблять тебе відомим серед місцевих. Твій талант розважати людей відкриває багато можливостей.'
        },
        {
            name: BackgroundCategory.FARMER_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.ANIMAL_HANDLING, Skills.NATURE],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            items: [
                { name: 'Серп', quantity: 1 },
                { name: 'Інструменти тесляра', quantity: 1 },
                { name: 'Набір цілителя', quantity: 10 },
                { name: 'Залізний казан', quantity: 1 },
                { name: 'Лопата', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 30 }
            ],
            specialAbilityName: 'Сільський Інстинкт',
            description: 'Твоє життя на фермі навчило тебе читати погоду, розуміти цикли врожаю та знайти їжу в дикій природі. Сільські жителі визнають тебе як одного з них та охоче надають допомогу. Твоє розуміння землі та природи дає тобі унікальні навички виживання.'
        },
        {
            name: BackgroundCategory.GUARD_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.ATHLETICS, Skills.PERCEPTION],
            toolProficiencies: [ToolCategory.GAMING_SET],
            items: [
                { name: 'Спис', quantity: 1 },
                { name: 'Легкий арбалет', quantity: 1 },
                { name: 'Болти', quantity: 20 },
                { name: 'Набір для гри', quantity: 1 },
                { name: 'Ліхтар з капюшоном', quantity: 1 },
                { name: 'Наручники', quantity: 1 },
                { name: 'Сагайдак', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 12 }
            ],
            specialAbilityName: 'Око Варти',
            description: 'Твій досвід у варті дав тобі знання про забезпечення безпеки та правоохоронну діяльність. Інші гвардійці можуть визнати тебе та надати інформацію або допомогу. Твоє розуміння кримінального світу та правопорядку дає тобі перевагу в розслідуваннях.'
        },
        {
            name: BackgroundCategory.GUIDE_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.STEALTH, Skills.SURVIVAL],
            toolProficiencies: [ToolCategory.NAVIGATORS_TOOLS],
            items: [
                { name: 'Короткий лук', quantity: 1 },
                { name: 'Стріли', quantity: 20 },
                { name: 'Картографічні інструменти', quantity: 1 },
                { name: 'Спальний мішок', quantity: 1 },
                { name: 'Сагайдак', quantity: 1 },
                { name: 'Намет', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 3 }
            ],
            specialAbilityName: 'Надійний Провідник',
            description: 'Твій досвід ведення мандрівників дає тобі здатність орієнтуватися в дикій місцевості та знаходити безпечні маршрути. Ти також знаєш, де знайти притулок та ресурси. Мандрівники довіряють твоїм навичкам та знанням територій.'
        },
        {
            name: BackgroundCategory.HERMIT_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.MEDICINE, Skills.RELIGION],
            toolProficiencies: [ToolCategory.HERBALISM_KIT],
            items: [
                { name: 'Посох', quantity: 1 },
                { name: 'Набір травника', quantity: 1 },
                { name: 'Спальний мішок', quantity: 1 },
                { name: 'Книга (філософія)', quantity: 1 },
                { name: 'Лампа', quantity: 1 },
                { name: 'Олія', quantity: 3 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 16 }
            ],
            specialAbilityName: 'Відкриття',
            description: 'Твоє усамітнення призвело до важливого відкриття або прозріння - велика істина, забуте знання або таємне місце. Це відкриття може впливати на твої пригоди та визначати твої цілі. Твоє розуміння глибоких таємниць виділяє тебе.'
        },
        {
            name: BackgroundCategory.MERCHANT_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.ANIMAL_HANDLING, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.NAVIGATORS_TOOLS],
            items: [
                { name: 'Навігаційні інструменти', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 22 }
            ],
            specialAbilityName: 'Торговельні Маршрути',
            description: 'Ти знаєш основні торгові маршрути та маєш контакти серед купців. Ти можеш отримати інформацію про ціни на товари, попит та пропозицію в різних регіонах. Твоє розуміння комерції дає тобі перевагу в торгових справах.'
        },
        {
            name: BackgroundCategory.NOBLE_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.HISTORY, Skills.PERSUASION],
            toolProficiencies: [ToolCategory.GAMING_SET],
            items: [
                { name: 'Набір для гри', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'Парфуми', quantity: 1 },
                { name: 'зм', quantity: 29 }
            ],
            specialAbilityName: 'Позиція Привілею',
            description: 'Завдяки знатному походженню ти маєш доступ до вищого суспільства. Люди схильні думати найкраще про тебе, і ти можеш отримати аудієнції з місцевими лідерами. Твій статус відкриває двері, закриті для простолюдинів.'
        },
        {
            name: BackgroundCategory.SAGE_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.ARCANA, Skills.HISTORY],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            items: [
                { name: 'Каліграфічний набір', quantity: 1 },
                { name: 'Книга (історія)', quantity: 1 },
                { name: 'Пергамент', quantity: 8 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 8 }
            ],
            specialAbilityName: 'Дослідник',
            description: 'Коли ти не знаєш інформації, ти знаєш, де її знайти - бібліотеки, вчені, архіви. Ти маєш доступ до академічних ресурсів та контактів серед інтелектуалів. Твоя жага знань та дослідницькі навички виділяють тебе.'
        },
        {
            name: BackgroundCategory.SAILOR_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.ATHLETICS, Skills.PERCEPTION],
            toolProficiencies: [ToolCategory.NAVIGATORS_TOOLS],
            items: [
                { name: 'Дубинка', quantity: 1 },
                { name: 'Навігаційні інструменти', quantity: 1 },
                { name: 'Конопляна мотузка (50 футів)', quantity: 1 },
                { name: 'Талісман удачі', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 14 }
            ],
            specialAbilityName: 'Прохід на Кораблі',
            description: 'Ти можеш забезпечити безкоштовний прохід на кораблі для себе та супутників, допомагаючи екіпажу. Твоє знання моря та кораблів дає тобі перевагу в морських ситуаціях. Моряки визнають тебе як одного з них.'
        },
        {
            name: BackgroundCategory.SCRIBE_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.INVESTIGATION, Skills.PERCEPTION],
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            items: [
                { name: 'Каліграфічний набір', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 23 }
            ],
            specialAbilityName: 'Писарські Навички',
            description: 'Твої навички письма та ведення записів роблять тебе цінним для організацій, які потребують документації. Ти можеш знайти роботу як писар у більшості цивілізованих місць. Твоє розуміння бюрократії та документообігу дає тобі перевагу.'
        },
        {
            name: BackgroundCategory.SOLDIER_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.ATHLETICS, Skills.INTIMIDATION],
            toolProficiencies: [ToolCategory.GAMING_SET],
            items: [
                { name: 'Спис', quantity: 1 },
                { name: 'Короткий лук', quantity: 1 },
                { name: 'Стріли', quantity: 20 },
                { name: 'Набір для гри', quantity: 1 },
                { name: 'Ліхтар з капюшоном', quantity: 1 },
                { name: 'Сагайдак', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 14 }
            ],
            specialAbilityName: 'Військовий Ранг',
            description: 'Твій військовий ранг та досвід визнаються іншими солдатами. Ти можеш використовувати свій авторитет для отримання допомоги від військових підрозділів, лояльних до твоєї колишньої армії. Твоє тренування та дисципліна виділяють тебе.'
        },
        {
            name: BackgroundCategory.WAYFARER_2024,
            source: Source.PHB_2024,
            skillProficiencies: [Skills.INSIGHT, Skills.STEALTH],
            toolProficiencies: [ToolCategory.THIEVES_TOOLS],
            items: [
                { name: 'Інструменти злодія', quantity: 1 },
                { name: 'Карта регіону', quantity: 1 },
                { name: 'Спальний мішок', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 16 }
            ],
            specialAbilityName: 'Мандрівник',
            description: 'Твій досвід подорожей дав тобі знання про дороги, шляхи та безпечні місця відпочинку. Ти можеш знайти безкоштовне житло серед мандрівників та знаєш, як уникнути небезпек на дорозі. Інші мандрівники визнають тебе як досвідченого подорожнього.'
        },
        {
            name: BackgroundCategory.REWARDED,
            source: Source.BOMT,
            skillProficiencies: [Skills.INSIGHT, Skills.PERSUASION],
            languagesToChooseCount: 1,
            toolProficiencies: [ToolCategory.GAMING_SET],
            items: [
                { name: 'Пляшечка чорнила', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Папір (чисті аркуші)', quantity: 5 },
                { name: 'Ігровий набір (на вибір)', quantity: 1 },
                { name: 'Перстень-печатка', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 18 }
            ],
            specialAbilityName: 'Прихильність Удачі',
            description: 'Незалежно від обставин, ви залишили щоденні злидні свого колишнього життя позаду на користь життя, сповненого пригод та азарту. Ваші колишні борги сплачено, обовʼязки, які ви вважали неминучими, залишилися в минулому, або ви раптом опанували рідкісні та незвичайні навички, невідомі звичайним людям.\n\n**Прихильність Удачі (Fortune’s Favor):** Ви отримуєте одну з наступних рис на свій вибір: Щасливчик, Умілець або Посвячений у магію.',
            gainsFeats: {
                connect: [
                    { name_ruleset: { name: Feats.LUCKY, ruleset: ACTIVE_RULESET } },
                    { name_ruleset: { name: Feats.SKILLED, ruleset: ACTIVE_RULESET } },
                    { name_ruleset: { name: Feats.MAGIC_INITIATE, ruleset: ACTIVE_RULESET } }
                ]
            }
        },
        {
            name: BackgroundCategory.RUINED,
            source: Source.BOMT,
            skillProficiencies: [Skills.STEALTH, Skills.SURVIVAL],
            languagesToChooseCount: 1,
            toolProficiencies: [ToolCategory.GAMING_SET],
            items: [
                { name: 'Тріснутий пісочний годинник', quantity: 1 },
                { name: 'Іржаві кайдани', quantity: 1 },
                { name: 'Напівпорожня пляшка', quantity: 1 },
                { name: 'Мисливська пастка', quantity: 1 },
                { name: 'Ігровий набір (на вибір)', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 13 }
            ],
            specialAbilityName: 'Вцілілий',
            description: 'Все йшло так добре! Ви жили в розкоші, любові та комфорті, коли раптом втратили все. Можливо, вас підставили за злочини, яких ви не вчиняли, і ви втратили свою репутацію, статки та карʼєру.\n\n**Вцілілий (Still Standing):** Ви отримуєте одну з наступних рис на свій вибір: Пильний, Умілець або Здоровань.',
            gainsFeats: {
                connect: [
                    { name_ruleset: { name: Feats.SKILLED, ruleset: ACTIVE_RULESET } },
                    { name_ruleset: { name: Feats.TOUGH, ruleset: ACTIVE_RULESET } },
                    { name_ruleset: { name: Feats.ALERT, ruleset: ACTIVE_RULESET } }
                ]
            }
        },
        {
            name: BackgroundCategory.GIANT_FOUNDLING,
            source: Source.BPGOTG,
            skillProficiencies: [Skills.INTIMIDATION, Skills.SURVIVAL],
            languagesToChooseCount: 2,
            items: [
                { name: 'Рюкзак', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'Маленький камінь або гілочка з дому', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Удар Велетнів',
            description: 'Щось у вашому оточенні — можливо, їжа чи вода, яка вас підтримувала, стихійна магія, властива місцю вашого дому, або якесь зелене благословення росту, накладене на вас — спричинило те, що ви виросли до вражаючих розмірів для свого роду.\n\n**Удар Велетнів (Strike of the Giants):** Ви отримуєте рису «Удар Велетнів».',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.STRIKE_OF_THE_GIANTS, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.RUNE_CARVER,
            source: Source.BPGOTG,
            skillProficiencies: [Skills.HISTORY, Skills.PERCEPTION],
            languagesToChooseCount: 1,
            toolProficiencies: [ToolCategory.ARTISAN_TOOLS],
            items: [
                { name: 'Інструменти ремісника (на вибір)', quantity: 1 },
                { name: 'Маленький ніж', quantity: 1 },
                { name: 'Точильний камінь', quantity: 1 },
                { name: 'Звичайний одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Різьбяр Рун',
            description: 'Кожен різьбяр рун має свій унікальний стиль і улюблений матеріал. Наукові пошуки, стародавні таємниці або фатальна зустріч можуть надихнути персонажа піти шляхом таємниць різьбяра рун.\n\n**Різьбяр Рун (Rune Shaper):** Ви отримуєте рису «Різьбяр Рун».',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.RUNE_SHAPER, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.GATE_WARDEN,
            source: Source.PAITM,
            skillProficiencies: [Skills.PERSUASION, Skills.SURVIVAL],
            languagesToChooseCount: 2,
            items: [
                { name: 'Кільце з ключами до невідомих замків', quantity: 1 },
                { name: 'Чиста книга', quantity: 1 },
                { name: 'Перо', quantity: 1 },
                { name: 'Чорне чорнило', quantity: 1 },
                { name: 'Дорожній одяг', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Планарне Вливання',
            description: 'Ви провели значну кількість часу в місці, що перебуває під впливом потужних планарних сил або порталу до іншого плану існування. Ви звикли до досвіду, який змусив би інших здригатися від жаху або бути зачарованими потойбічною красою.\n\n**Планарне Вливання (Planar Infusion):** Ви отримуєте рису «Нащадок Зовнішніх Планів».',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.SCION_OF_THE_OUTER_PLANES, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.PLANAR_PHILOSOPHER,
            source: Source.PAITM,
            skillProficiencies: [Skills.ARCANA, Skills.PERSUASION],
            languagesToChooseCount: 2,
            items: [
                { name: 'Ключ від порталу', quantity: 1 },
                { name: 'Маніфест вашої філософії', quantity: 1 },
                { name: 'Звичайний одяг у стилі фракції', quantity: 1 },
                { name: 'зм', quantity: 10 }
            ],
            specialAbilityName: 'Переконання',
            description: 'Ви притримуєтеся філософії, яка прагне зрозуміти природу планів або певну приховану істину мультивсесвіту. Ви черпаєте силу зі своїх переконань і, можливо, з мережі однодумців.\n\n**Переконання (Conviction):** Ви отримуєте рису «Нащадок Зовнішніх Планів».',
            gainsFeats: {
                connect: [{ name_ruleset: { name: Feats.SCION_OF_THE_OUTER_PLANES, ruleset: ACTIVE_RULESET } }]
            }
        },
        {
            name: BackgroundCategory.CONTINENTAL_NOBILITY,
            source: Source.DODK,
            skillProficiencies: {
                choices: [Skills.PERSUASION, Skills.ATHLETICS, Skills.HISTORY, Skills.INTIMIDATION],
                choiceCount: 2
            },
            toolProficiencies: [],
            languagesToChooseCount: 2,
            items: [
                { name: 'Перстень-печатка або брошка з родовим гербом', quantity: 1 },
                { name: 'Плащ кольорів вашого дому', quantity: 1 },
                { name: 'Гарний одяг', quantity: 1 },
                { name: 'зм', quantity: 25 }],
            specialAbilityName: 'Шляхетна впевненість',
            description: 'Під час короткого відпочинку ви можете виголосити надихаючу промову перед кількома союзниками — їх стільки, скільки ваш Бонус Майстерності. Один раз протягом наступних 8 годин кожен із цих союзників може кинути к4 й додати результат до одного кидка атаки, перевірки характеристики чи рятівного кидка.\n\n**Вимога:** персонаж не може бути чародієм, чорнокнижником чи чарівником.'
        },
        {
            name: BackgroundCategory.DEVOTED_MISSIONARY,
            source: Source.DODK,
            skillProficiencies: {
                choices: [Skills.HISTORY, Skills.RELIGION, Skills.ARCANA, Skills.NATURE],
                choiceCount: 2
            },
            toolProficiencies: [],
            languagesToChooseCount: 2,
            items: [
                { name: 'Бліда мантія', quantity: 1 },
                { name: 'Скалка делеріуму в склі', quantity: 1 },
                { name: 'Ціпок', quantity: 1 },
                { name: 'Амулет із символом обраного бога', quantity: 1 },
                { name: 'Невелика книжка релігійних текстів', quantity: 1 }],
            specialAbilityName: 'Ведений вірою',
            description: 'Кількість разів на день, що дорівнює вашому Бонусу Майстерності, ви можете попросити Майстра назвати СК будь-якої вашої перевірки характеристики ще до кидка. Після цього ви вирішуєте, чи кидати кубик.'
        },
        {
            name: BackgroundCategory.MAGEBORN,
            source: Source.DODK,
            skillProficiencies: {
                choices: [Skills.ARCANA, Skills.DECEPTION, Skills.INVESTIGATION, Skills.PERCEPTION],
                choiceCount: 2
            },
            toolProficiencies: [ToolCategory.CALLIGRAPHERS_SUPPLIES, ToolCategory.ALCHEMISTS_SUPPLIES],
            languagesToChooseCount: 1,
            items: [
                { name: 'Вузлувата деревʼяна паличка', quantity: 1 },
                { name: 'Довгий плащ-пильовик', quantity: 1 },
                { name: 'Сумка для матеріальних компонентів і зілль', quantity: 1 },
                { name: 'Амулет або інша важлива для вас дрібничка', quantity: 1 }],
            specialAbilityName: 'Книжковий хробак',
            description: 'Раз на день, після завершення довгого відпочинку, ви можете витратити годину, щоб створити сувій заклинання. Для цього потрібні лише папір і чорнило. Рівень заклинання — не вищий за половину вашого Бонусу Майстерності (з округленням униз). Це має бути заклинання, яке ви знаєте або підготували. Через 24 години сувій розсипається на порох.\n\n**Вимога:** лише бард, чародій, чорнокнижник чи чарівник.\n\n**Інструменти й мова:** ви володієте одним із двох наборів на вибір — каліграфа чи алхіміка — і знаєте драконячу або ельфійську мову.'
        },
        {
            name: BackgroundCategory.SURVIVOR,
            source: Source.DODK,
            skillProficiencies: {
                choices: [Skills.PERCEPTION, Skills.SURVIVAL, Skills.STEALTH, Skills.ATHLETICS],
                choiceCount: 2
            },
            toolProficiencies: [ToolCategory.COOKS_UTENSILS, ToolCategory.ARTISAN_TOOLS],
            languagesToChooseCount: 0,
            items: [
                { name: 'Кухарське начиння', quantity: 1 },
                { name: 'Набір скелелаза', quantity: 1 },
                { name: 'Лопата', quantity: 1 },
                { name: 'Товсті рукавиці', quantity: 1 },
                { name: 'Плащ із каптуром', quantity: 1 }],
            specialAbilityName: 'Їжа з того, що є',
            description: 'Ви вмієте очищати їжу й припаси, знайдені в руїнах. Під час короткого відпочинку ви готуєте страву для кількох істот — їх стільки, скільки ваш Бонус Майстерності. Ті, хто її зʼїсть, відновлюють хіти в кількості, що дорівнює вашому рівню. Після цього вони не можуть знову відновити хіти від вашої страви, доки не завершать довгий відпочинок.\n\n**Інструменти:** окрім кухарського начиння, ви володієте ще одним набором ремісничих інструментів на вибір.'
        },
        {
            name: BackgroundCategory.TREASURE_SEEKER,
            source: Source.DODK,
            skillProficiencies: {
                fixed: [Skills.INVESTIGATION],
                choices: [Skills.STEALTH, Skills.INSIGHT, Skills.PERCEPTION],
                choiceCount: 1
            },
            toolProficiencies: [ToolCategory.THIEVES_TOOLS, ToolCategory.CARTOGRAPHERS_TOOLS],
            languagesToChooseCount: 0,
            items: [
                { name: 'Інструменти злодія', quantity: 1 },
                { name: 'Темний одяг із каптуром і маскою для обличчя', quantity: 1 },
                { name: 'Перстень-печатка вигаданого лорда', quantity: 1 },
                { name: 'Фальшиві документи', quantity: 1 },
                { name: 'Набір шахрайських кісток', quantity: 1 },
                { name: 'Колода карт', quantity: 1 }],
            specialAbilityName: 'Увага до деталей',
            description: 'Ваш Бонус Майстерності подвоюється для будь-якої перевірки характеристики, коли ви обшукуєте руїни Драккенгайму{{Drakkenheim}}.'
        },
        {
            name: BackgroundCategory.CUSTOM,
            skillProficiencies: {
                choiceCount: 2,
                choices: ['ANY']
            },
            items: [],
            specialAbilityName: 'Налаштована Здібність',
            description: 'Попрацюй зі своїм DM, щоб створити унікальну здібність, яка відповідає твоїй передісторії та концепції персонажа. Ця здібність повинна бути збалансованою та відповідати твоїй історії.'
        }
    ];

    // Збереження в БД через upsert
    for (const backgroundData of backgrounds) {
        const { gainsFeats, ...rest } = backgroundData as any;
        await (prisma.background as any).upsert({
            where: { name_ruleset: { name: rest.name, ruleset: ACTIVE_RULESET } },
            update: {
                ...rest,
                gainsFeats: (gainsFeats as any)?.connect ? {
                    set: [],
                    connect: (gainsFeats as any).connect
                } : undefined
            },
            create: {
                ...rest,
                gainsFeats: (gainsFeats as any)?.connect ? {
                    connect: (gainsFeats as any).connect
                } : undefined
            }
        })
    }

    console.log(`✅ Додано ${backgrounds.length} бекграундів! 🎉`)
}
