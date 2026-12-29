/// Ширина й глибина самої моделі згори, мм при масштабі 1: оголошений розмір у props.ts — це перешкода, і в крони, лави чи полиці він інший.
/// У речей, що ростуть із жереба, — середнє. Числа звіряє tests/components/world3d/model-outlines.test.tsx.
export const MODEL_OUTLINES = {
  chest: [896, 535], barrel: [675, 689], openBarrel: [675, 689], sack: [494, 428], openSack: [676, 828], grainSack: [676, 828], coalSack: [676, 828], safe: [950, 850], bucket: [354, 335], basket: [516, 517],
  roundTable: [1198, 1200], table: [1793, 901], desk: [1402, 698], counter: [2403, 736], bench: [1700, 371],
  stool: [377, 380], chair: [459, 486], armchair: [670, 713], bed: [1123, 2008], bedroll: [875, 1940],
  bookcase: [1260, 408], shelf: [1460, 450], cupboard: [1234, 560], wardrobe: [1261, 588], lectern: [668, 529],
  campfire: [1042, 1024], brazier: [700, 700], candlestick: [131, 132], firewood: [1860, 598],
  altar: [1781, 900], ropeCoil: [519, 532], scrolls: [424, 487], weaponRack: [1367, 440], cage: [932, 931], stocks: [1472, 781],
  sarcophagus: [1063, 2244], coffin: [698, 1897], anvil: [727, 575], "ruin-pile": [2179, 1635], emptyCart: [1776, 2754], rowboat: [1470, 3647],
  oak: [7242, 7307], pine: [3968, 4012], deadTree: [3007, 2966], bush: [1673, 1735], stump: [1040, 1040], log: [533, 2822],
  boulder: [2005, 1721], stalagmite: [1029, 879], crystalCluster: [1747, 1714], mushrooms: [629, 572],
} as const;

export type OutlinedModel = keyof typeof MODEL_OUTLINES;
