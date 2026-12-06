// У seed.ts або окремому файлі
import { Classes } from "@/lib/prisma-enums";

export const SPELL_SLOT_PROGRESSION = {
    // Full casters (Wizard, Sorcerer, Cleric, Druid, Bard)
    FULL: {
        1: [2, 0, 0, 0, 0, 0, 0, 0, 0],
        2: [3, 0, 0, 0, 0, 0, 0, 0, 0],
        3: [4, 2, 0, 0, 0, 0, 0, 0, 0],
        4: [4, 3, 0, 0, 0, 0, 0, 0, 0],
        5: [4, 3, 2, 0, 0, 0, 0, 0, 0],
        6: [4, 3, 3, 0, 0, 0, 0, 0, 0],
        7: [4, 3, 3, 1, 0, 0, 0, 0, 0],
        8: [4, 3, 3, 2, 0, 0, 0, 0, 0],
        9: [4, 3, 3, 3, 1, 0, 0, 0, 0],
        10: [4, 3, 3, 3, 2, 0, 0, 0, 0],
        11: [4, 3, 3, 3, 2, 1, 0, 0, 0],
        12: [4, 3, 3, 3, 2, 1, 0, 0, 0],
        13: [4, 3, 3, 3, 2, 1, 1, 0, 0],
        14: [4, 3, 3, 3, 2, 1, 1, 0, 0],
        15: [4, 3, 3, 3, 2, 1, 1, 1, 0],
        16: [4, 3, 3, 3, 2, 1, 1, 1, 0],
        17: [4, 3, 3, 3, 2, 1, 1, 1, 1],
        18: [4, 3, 3, 3, 3, 1, 1, 1, 1],
        19: [4, 3, 3, 3, 3, 2, 1, 1, 1],
        20: [4, 3, 3, 3, 3, 2, 2, 1, 1]
    },

    // Half casters (Paladin, Ranger)
    HALF: {
        1: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        2: [2, 0, 0, 0, 0, 0, 0, 0, 0],
        3: [3, 0, 0, 0, 0, 0, 0, 0, 0],
        4: [3, 0, 0, 0, 0, 0, 0, 0, 0],
        5: [4, 2, 0, 0, 0, 0, 0, 0, 0],
        6: [4, 2, 0, 0, 0, 0, 0, 0, 0],
        7: [4, 3, 0, 0, 0, 0, 0, 0, 0],
        8: [4, 3, 0, 0, 0, 0, 0, 0, 0],
        9: [4, 3, 2, 0, 0, 0, 0, 0, 0],
        10: [4, 3, 2, 0, 0, 0, 0, 0, 0],
        11: [4, 3, 3, 0, 0, 0, 0, 0, 0],
        12: [4, 3, 3, 0, 0, 0, 0, 0, 0],
        13: [4, 3, 3, 1, 0, 0, 0, 0, 0],
        14: [4, 3, 3, 1, 0, 0, 0, 0, 0],
        15: [4, 3, 3, 2, 0, 0, 0, 0, 0],
        16: [4, 3, 3, 2, 0, 0, 0, 0, 0],
        17: [4, 3, 3, 3, 1, 0, 0, 0, 0],
        18: [4, 3, 3, 3, 1, 0, 0, 0, 0],
        19: [4, 3, 3, 3, 2, 0, 0, 0, 0],
        20: [4, 3, 3, 3, 2, 0, 0, 0, 0]
    },

    // Third casters (Eldritch Knight, Arcane Trickster)
    THIRD: {
        1: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        2: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        3: [2, 0, 0, 0, 0, 0, 0, 0, 0],
        4: [3, 0, 0, 0, 0, 0, 0, 0, 0],
        5: [3, 0, 0, 0, 0, 0, 0, 0, 0],
        6: [3, 0, 0, 0, 0, 0, 0, 0, 0],
        7: [4, 2, 0, 0, 0, 0, 0, 0, 0],
        8: [4, 2, 0, 0, 0, 0, 0, 0, 0],
        9: [4, 2, 0, 0, 0, 0, 0, 0, 0],
        10: [4, 3, 0, 0, 0, 0, 0, 0, 0],
        11: [4, 3, 0, 0, 0, 0, 0, 0, 0],
        12: [4, 3, 0, 0, 0, 0, 0, 0, 0],
        13: [4, 3, 2, 0, 0, 0, 0, 0, 0],
        14: [4, 3, 2, 0, 0, 0, 0, 0, 0],
        15: [4, 3, 2, 0, 0, 0, 0, 0, 0],
        16: [4, 3, 3, 0, 0, 0, 0, 0, 0],
        17: [4, 3, 3, 0, 0, 0, 0, 0, 0],
        18: [4, 3, 3, 0, 0, 0, 0, 0, 0],
        19: [4, 3, 3, 1, 0, 0, 0, 0, 0],
        20: [4, 3, 3, 1, 0, 0, 0, 0, 0]
    },

    // Warlock pact slots (окремо!)
    PACT: {
        1: { slots: 1, level: 1 },
        2: { slots: 2, level: 1 },
        3: { slots: 2, level: 2 },
        4: { slots: 2, level: 2 },
        5: { slots: 2, level: 3 },
        6: { slots: 2, level: 3 },
        7: { slots: 2, level: 4 },
        8: { slots: 2, level: 4 },
        9: { slots: 2, level: 5 },
        10: { slots: 2, level: 5 },
        11: { slots: 3, level: 5 },
        12: { slots: 3, level: 5 },
        13: { slots: 3, level: 5 },
        14: { slots: 3, level: 5 },
        15: { slots: 3, level: 5 },
        16: { slots: 3, level: 5 },
        17: { slots: 4, level: 5 },
        18: { slots: 4, level: 5 },
        19: { slots: 4, level: 5 },
        20: { slots: 4, level: 5 }
    },

    // Аптекар (SCGtD): слоти одного рівня, як у пакту, але до 6 штук
    APOTHECARY_PACT: {
        1: { slots: 1, level: 1 },
        2: { slots: 2, level: 1 },
        3: { slots: 2, level: 2 },
        4: { slots: 2, level: 2 },
        5: { slots: 3, level: 3 },
        6: { slots: 3, level: 3 },
        7: { slots: 3, level: 4 },
        8: { slots: 3, level: 4 },
        9: { slots: 4, level: 5 },
        10: { slots: 4, level: 5 },
        11: { slots: 4, level: 5 },
        12: { slots: 4, level: 5 },
        13: { slots: 5, level: 5 },
        14: { slots: 5, level: 5 },
        15: { slots: 5, level: 5 },
        16: { slots: 5, level: 5 },
        17: { slots: 6, level: 5 },
        18: { slots: 6, level: 5 },
        19: { slots: 6, level: 5 },
        20: { slots: 6, level: 5 }
    }
}

export const MONK_PROGRESSION_TABLE = {
    martialArtsDie: [
        { levels: [1, 2, 3, 4], die: 'к4' },
        { levels: [5, 6, 7, 8, 9, 10], die: 'к6' },
        { levels: [11, 12, 13, 14, 15, 16], die: 'к8' },
        { levels: [17, 18, 19, 20], die: 'к10' },
    ],
    unarmoredMovement: [
        { levels: [2, 3, 4, 5], bonus: 10 },
        { levels: [6, 7, 8, 9], bonus: 15 },
        { levels: [10, 11, 12, 13], bonus: 20 },
        { levels: [14, 15, 16, 17], bonus: 25 },
        { levels: [18, 19, 20], bonus: 30 },
    ],
};

export const sneakAttackDice = {
    1: "1к6",
    3: "2к6",
    5: "3к6",
    7: "4к6",
    9: "5к6",
    11: "6к6",
    13: "7к6",
    15: "8к6",
    17: "9к6",
    19: "10к6"
}

export const CHOICE_RULES = [
    {
        class: Classes.WARLOCK_2014,
        featureName: 'ELDRITCH_INVOCATIONS',
        choices: [
            { level: 2, count: 2 },
            { level: 5, count: 1 },
            { level: 7, count: 1 },
            { level: 9, count: 1 },
            { level: 12, count: 1 },
            { level: 15, count: 1 },
            { level: 18, count: 1 },
        ]
    },
    {
        class: Classes.FIGHTER_2014,
        featureName: 'FIGHTING_STYLE',
        choices: [
            { level: 1, count: 1 },
            { level: 10, count: 1 }, // Additional Fighting Style feature
        ]
    },
] as const
