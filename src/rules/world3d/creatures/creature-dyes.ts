/// Барвники істоти: основний, світлий, темний і теплий тон шкури, гола шкіра, ріг і кігті, око.
export type CreatureDyes = { main: string; pale: string; dark: string; warm: string; leather: string; horn: string; eye: string; /** 0 — матова шкіра, 1 — мокра. */ gloss: number; /** Наскільки очі світяться самі. */ glow: number; /** Скільки лусок вміщає метр шкури. */ mesh?: number };

export const DYES = {
  timber: { main: "#7d7263", pale: "#cfc2a8", dark: "#2b2722", warm: "#9a6f45", leather: "#1f1b1a", horn: "#2a2622", eye: "#d8962a", gloss: 0.5, glow: 0.05 },
  dire: { main: "#5c5349", pale: "#b7a88c", dark: "#1c1917", warm: "#7a4f30", leather: "#1a1716", horn: "#24201d", eye: "#e0a020", gloss: 0.5, glow: 0.1 },
  frost: { main: "#c9cfd4", pale: "#f0f3f5", dark: "#7f8b98", warm: "#b4bcc6", leather: "#3a424c", horn: "#5b6470", eye: "#7fc4ee", gloss: 0.5, glow: 0.35 },
  worg: { main: "#3a322d", pale: "#75655a", dark: "#0f0d0d", warm: "#55301f", leather: "#171212", horn: "#1d1917", eye: "#d6432a", gloss: 0.5, glow: 0.25 },
  rat: { main: "#6f6152", pale: "#b9a88f", dark: "#2a2420", warm: "#7d5a3c", leather: "#8f6f62", horn: "#cbb79a", eye: "#0d0a0a", gloss: 0.55, glow: 0 },
  griffon: { main: "#a87b45", pale: "#e4d3ae", dark: "#33241a", warm: "#a4602c", leather: "#c08a2c", horn: "#26211e", eye: "#e8a51f", gloss: 0.45, glow: 0.08 },
  python: { main: "#9a7b48", pale: "#d9c690", dark: "#2c1d12", warm: "#8a4f22", leather: "#5a4a34", horn: "#d8ccb0", eye: "#c98a1e", gloss: 0.75, glow: 0.06, mesh: 46 },
  hunter: { main: "#7a5a3a", pale: "#c6a878", dark: "#1f1613", warm: "#8c4a24", leather: "#33241b", horn: "#17110f", eye: "#0c0a0c", gloss: 0.7, glow: 0.02 },
  ogre: { main: "#94795a", pale: "#c4a47c", dark: "#45362a", warm: "#6b4a30", leather: "#4a2f1e", horn: "#5a4632", eye: "#c99a3a", gloss: 0.35, glow: 0.03 },
  redCap: { main: "#9a8768", pale: "#cbbb99", dark: "#453a33", warm: "#8c4a34", leather: "#6e5c50", horn: "#d9cfb4", eye: "#c8d27a", gloss: 0.3, glow: 0.3 },
  ochreCap: { main: "#97845f", pale: "#c8b890", dark: "#423a2e", warm: "#a57a2e", leather: "#6e5c50", horn: "#d9cfb4", eye: "#c8d27a", gloss: 0.3, glow: 0.3 },
  violetCap: { main: "#5f525a", pale: "#8f8184", dark: "#332a36", warm: "#5e3d68", leather: "#6e5c50", horn: "#d9cfb4", eye: "#c8d27a", gloss: 0.3, glow: 0.3 },
  viper: { main: "#6d7440", pale: "#c9c48a", dark: "#23240f", warm: "#8a6a2a", leather: "#3f3d26", horn: "#d8ccb0", eye: "#d8b21e", gloss: 0.6, glow: 0.06, mesh: 40 },
  phase: { main: "#56628a", pale: "#c3cfe6", dark: "#1b1d38", warm: "#6a4f94", leather: "#252a4a", horn: "#15162a", eye: "#8fd0ff", gloss: 0.8, glow: 0.35 },
  greySlime: { main: "#6b7168", pale: "#b9c2ae", dark: "#2e3430", warm: "#79735a", leather: "#5b3a24", horn: "#cfc3a4", eye: "#000000", gloss: 0.9, glow: 0 },
  ochreJelly: { main: "#b0761c", pale: "#f0c25a", dark: "#5e3208", warm: "#c4551a", leather: "#5b3a24", horn: "#d8c79c", eye: "#000000", gloss: 0.9, glow: 0.1 },
  blackPudding: { main: "#16141a", pale: "#3b3646", dark: "#050507", warm: "#241a2a", leather: "#4a3022", horn: "#b9ab8c", eye: "#000000", gloss: 0.95, glow: 0 },
  redScale: { main: "#8e2a1c", pale: "#d8a05c", dark: "#2c0d0b", warm: "#c4501e", leather: "#6a1f1a", horn: "#2a211e", eye: "#f0b428", gloss: 0.65, glow: 0.12, mesh: 50 },
  blackScale: { main: "#2b2d2c", pale: "#6f7364", dark: "#0b0c0c", warm: "#43402f", leather: "#1f2222", horn: "#8c8470", eye: "#c8d84a", gloss: 0.65, glow: 0.15, mesh: 50 },
  blueScale: { main: "#2c4f86", pale: "#b7a98a", dark: "#101c36", warm: "#3f77a8", leather: "#24395f", horn: "#5b5147", eye: "#f2d14a", gloss: 0.65, glow: 0.12, mesh: 50 },
  greenScale: { main: "#3f5f32", pale: "#b8b06e", dark: "#16240f", warm: "#6f7a2a", leather: "#37502c", horn: "#4a4330", eye: "#d9b52a", gloss: 0.65, glow: 0.1, mesh: 50 },
  whiteScale: { main: "#c3cdd2", pale: "#eef2f2", dark: "#6f808c", warm: "#a9b9c4", leather: "#8fa3b0", horn: "#7a848c", eye: "#86c6ee", gloss: 0.65, glow: 0.2, mesh: 50 },
  brassScale: { main: "#a98442", pale: "#e2cd92", dark: "#4a3415", warm: "#b9692c", leather: "#8a6a3a", horn: "#5c4a30", eye: "#6fae5a", gloss: 0.65, glow: 0.08, mesh: 50 },
  bronzeScale: { main: "#7d6034", pale: "#c9b27a", dark: "#2f2412", warm: "#4f7a62", leather: "#5d5a3c", horn: "#33291d", eye: "#8fce74", gloss: 0.65, glow: 0.08, mesh: 50 },
  copperScale: { main: "#a2572f", pale: "#dda878", dark: "#411c10", warm: "#4f8a78", leather: "#7a4230", horn: "#4a382c", eye: "#48b4a4", gloss: 0.65, glow: 0.08, mesh: 50 },
  goldScale: { main: "#b98a26", pale: "#efd98c", dark: "#54380e", warm: "#c8671c", leather: "#a57a2c", horn: "#6a5230", eye: "#f4e07a", gloss: 0.65, glow: 0.12, mesh: 50 },
  silverScale: { main: "#9aa4ab", pale: "#e4e8ea", dark: "#454e57", warm: "#7d8fa0", leather: "#7e8c98", horn: "#4c535b", eye: "#9fc6e8", gloss: 0.65, glow: 0.12, mesh: 50 },
} as const satisfies Record<string, CreatureDyes>;
export type DyeName = keyof typeof DYES;
