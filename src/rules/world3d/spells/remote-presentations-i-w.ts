import type { EffectPresentation } from "./effect-steps";
import { buildShot, buildZone, burst, cast, enchant, fly, FOREST, gather, leave, lightUp, onHit, paint, POISON, present, puff, rune, say, speak, tie, toss } from "./presentation-parts";

const DREAM = paint("#f0eaff", "#9aa6f0", "#4e56b0", "#1a1c40");
const MIND = paint("#ffe6ff", "#d46aff", "#6a1fb0", "#1a0828");
const lash = (path: "jagged" | "woven", width: number, lasts: number, at = 0, branches = 0) => ({ kind: "beam", from: "impact", at, lasts, path, along: "targets", width, branches } as const);
const slash = (form: "cut" | "thrust" | "blow" | "arcs", size: number, lasts = 260, at = 0) => onHit({ kind: "slash", from: "impact", at, lasts, form, size } as const);

/// Рівні 0–3 на істоту здалека, друга половина абетки.
export const REMOTE_SPELLS_I_W: Readonly<Record<string, EffectPresentation>> = {
  "infect": enchant(paint("#e8f0b0", "#8f7a3a", "#4a3a22", "#16120a"), [say("mock-sting", "targets", 0.4), say("acid-hit", "targets", 0.3, { at: 500 })], [
    puff("murk", "targets", 0.7, 2800, 900, { swirl: 0.3, strength: 1 }), leave("slick", "targets", 0.7, 3200, 900), toss("grain", "targets", "swirl", 60, 0.7, 0.045, { lasts: 2800, pull: 0, tint: "edge" }),
  ], "curse"),
  "infestation": present("curse", paint("#b8a878", "#5a4a26", "#2a2212", "#0c0906"), [
    onHit(puff("murk", "targets", 0.65, 1900, 180, { swirl: 3, strength: 1.2 })), onHit(toss("grain", "targets", "swirl", 130, 2, 0.029, { lasts: 2400, pull: 0, tint: "edge" })), onHit(toss("grain", "targets", "ball", 40, 1.4, 0.029, { at: 700, pull: 5, tint: "dark" })), leave("ring", "targets", 0.7, 600),
  ], [say("step-grass", "targets", 0.6), say("blade-swing", "targets", 0.25, { at: 260, when: "hit" })]),
  "intellect-fortress": enchant(paint("#eaf0ff", "#7f8cff", "#3a2fc0", "#12103a"), [say("shield-glass", "targets", 0.5)], [
    rune("crown", "targets", 0.38, 8, 2), burst("targets", "swirl", 40, 2.2, { lasts: 2400, pull: 0, size: 0.024, tint: "core" }), leave("pool", "targets", 0.9, 2600), puff("glow", "targets", 0.7, 2200, 300, { swirl: 0, strength: 0.35 }), lightUp("targets", 1.4, 3, 400),
  ]),
  "jims-magic-missile": buildShot(paint("#fff8d0", "#ffb43c", "#ff4f9a", "#3a1430"), fly("wander", "flame", 0.13, 420, 15, { minMs: 320, maxMs: 620, gapMs: 140, isPerDie: true }), "missile-note", [
    onHit(burst("targets", "ball", 44, 6, { size: 0.055, tint: "edge" })), onHit(burst("targets", "rise", 20, 3, { lasts: 1000, pull: 6, size: 0.05, tint: "core" })), onHit(leave("ring", "targets", 0.9, 480)), onHit(puff("glow", "targets", 0.8, 560, 90)), onHit(lightUp("targets", 3, 6)),
  ], [say("force-hit", "targets", 0.7, { when: "hit" }), say("fire-burst", "targets", 0.3, { when: "hit" })]),
  "life-transference": present("touch", paint("#ffe6d8", "#d83a4a", "#ffb84a", "#3a0c12"), [
    tie(0.055, 1300), puff("murk", "source", 0.55, 1100, 200, { swirl: 1.4, strength: 0.5 }), burst("source", "rise", 26, 1.2, { lasts: 1100, pull: 0 }),
     burst("targets", "inward", 40, 1.2, { at: 300, lasts: 1300, pull: 0, tint: "edge" }), { ...leave("pool", "targets", 1.1, 1700), at: 300 },
  ], [say("necrotic-hit", "source", 0.5), say("heal-breath", "targets", 0.65, { at: 300 })]),
  "lightning-lure": present("beam", paint("#f4f8ff", "#7db4ff", "#3a5cf0", "#101838"), [
    lash("jagged", 0.05, 260), lash("jagged", 0.09, 460, 240, 2), slash("arcs", 1, 900, 240), onHit(burst("targets", "inward", 30, 2.4, { at: 240, pull: 0 })), lightUp("targets", 2.6, 5, 260),
  ], [say("spark-gather", "source", 0.4), say("lightning-crack", "targets", 0.6, { at: 240, when: "hit" })]),
  "melfs-acid-arrow": buildShot(paint("#ecffb0", "#5fd62f", "#1f6a1c", "#10260c"), fly("straight", "dart", 0.07, 420, 52), "arrow-loose", [
    slash("thrust", 0.7), burst("targets", "fan", 46, 5, { pull: 9, size: 0.034 }), leave("slick", "targets", 0.9, 3800, 260), onHit(puff("mist", "targets", 0.55, 1900, 200, { at: 200, strength: 0.4 })),
  ], [say("pierce-hit", "targets", 0.4, { when: "hit" }), say("acid-hit", "targets", 0.65)]),
  "mind-sliver": buildShot(MIND, fly("straight", "dart", 0.03, 90, 72), "mock-sting", [
    slash("thrust", 0.4, 200), onHit(puff("glow", "targets", 0.36, 1500, 160, { swirl: 1, strength: 0.5 })), onHit(leave("pool", "targets", 0.5, 1700, 200)), onHit(burst("targets", "inward", 16, 1.2, { pull: 0, size: 0.018 })),
  ], [say("psychic-hit", "targets", 0.55, { when: "hit" })]),
  "mind-spike": present("beam", paint("#e4f0ff", "#7c8cff", "#3a2ca0", "#0c0a28"), [
    tie(0.026, 800), onHit(puff("murk", "targets", 0.4, 1300, 200, { swirl: 1.6, strength: 0.5 })), onHit(leave("pool", "targets", 0.8, 2800)),
  ], [say("weave-hold", "source", 0.4), say("psychic-hit", "targets", 0.65, { when: "hit" })]),
  "ocular-necrosis": buildShot(paint("#ffb0a0", "#9a1c28", "#3a0c1c", "#0c0408"), fly("straight", "void", 0.06, 220, 34), "spell-pass", [
    onHit(toss("grain", "targets", "ball", 54, 0.8, 0.036, { lasts: 1500, pull: 5 })), onHit(leave("slick", "targets", 0.8, 2600, 700)), onHit(puff("murk", "targets", 0.55, 2000, 300, { swirl: 0.2, strength: 0.35 })),
  ], [say("necrotic-hit", "targets", 0.6, { when: "hit" }), say("acid-hit", "targets", 0.3, { at: 200, when: "hit" })]),
  "pestilence": enchant(paint("#f0e8a0", "#a89a30", "#3c4a1c", "#12140a"), [say("mist-in", "targets", 0.55), say("necrotic-hit", "targets", 0.4, { at: 500 })], [
    puff("mist", "targets", 1.2, 3000, 1000, { swirl: 0.5, strength: 0.7 }), leave("slick", "targets", 1, 3400, 900), toss("grain", "targets", "swirl", 80, 1.1, 0.025, { lasts: 2800, pull: -0.1, tint: "dark" }),
  ], "curse"),
  "phantasmal-force": enchant(DREAM, [say("veil-fall", "targets", 0.5), say("psychic-hit", "targets", 0.4, { at: 400, when: "hit" })], [
    puff("mist", "targets", 1.5, 2200, 800, { swirl: 1.2, strength: 0.7 }), rune("sigil", "targets", 1.4, 4, 1), leave("pool", "targets", 1.4, 2400, 800), onHit(burst("targets", "inward", 44, 1.8, { at: 300, lasts: 1200, pull: 0 })),
  ], "curse"),
  "ray-of-enfeeblement": present("beam", paint("#8468c4", "#241838", "#120b20", "#020103"), [
    { kind: "beam", from: "impact", at: 0, lasts: 1500, path: "void", along: "targets", width: 0.11, branches: 0 }, onHit(puff("murk", "targets", 0.75, 2400, 500, { swirl: 0.8, strength: 0.3 })),
    onHit(toss("grain", "targets", "rise", 26, 0.9, 0.043, { lasts: 1500, pull: 2, tint: "core" })), onHit(leave("slick", "targets", 0.7, 2800, 700)),
  ], [cast("eldritch-launch", 0.5), say("necrotic-hit", "targets", 0.65, { when: "hit" })]),
  "ray-of-sickness": present("beam", { ...POISON, body: "#a4d040" }, [
    lash("woven", 0.08, 620), onHit(puff("mist", "targets", 0.8, 1500, 260, { swirl: 1.4, strength: 0.6 })), onHit(burst("targets", "swirl", 34, 1.2, { lasts: 1500, pull: 0, size: 0.034 })), lightUp("targets", 1.6, 4),
  ], [say("spell-pass", "source", 0.5), say("acid-hit", "targets", 0.55, { when: "hit" })]),
  "sapping-sting": present("curse", paint("#e0e6ff", "#5a5f9a", "#2a2454", "#0a0818"), [
    onHit(burst("targets", "inward", 46, 2, { lasts: 600, pull: 0, tint: "core" })), onHit(puff("murk", "targets", 0.7, 1500, 260, { swirl: -2, strength: 0.7 })), onHit(toss("grain", "targets", "inward", 40, 1.6, 0.05, { at: 200, lasts: 900, pull: 6, tint: "edge" })), { ...leave("ring", "targets", 1, 900), at: 240 },
  ], [say("necrotic-hit", "targets", 0.55, { when: "hit" }), say("body-fall", "targets", 0.4, { at: 320, when: "hit" })]),
  "sleep": present("curse", paint("#fff0c0", "#8f9fe8", "#3f478f", "#15173a"), [
    gather(0.17, 18),
    ...[0, 500, 1000].map((at) => toss("grain", "targets", "ball", 26, 0.7, 0.048, { at, lasts: 2200, pull: 0.7, tint: "core" })), puff("mist", "targets", 0.9, 2600, 900, { swirl: 0.1, strength: 0.9 }), leave("pool", "targets", 0.9, 2800, 900),
  ], [say("veil-fall", "targets", 0.45), say("heal-breath", "targets", 0.3, { at: 500 })]),
  "suggestion": speak(paint("#f6f0ff", "#b49af0", "#6a4fc0", "#1e1640"), 3, [say("spell-pass", "source", 0.4, { from: "start", at: 40 }), say("weave-hold", "targets", 0.45)], [
    leave("pool", "targets", 0.6, 2800, 700), burst("targets", "inward", 14, 0.7, { lasts: 1400, pull: 0, size: 0.022, tint: "core" }), puff("glow", "targets", 0.55, 2400, 500, { strength: 0.35 }),
  ]),
  "tashas-hideous-laughter": present("curse", paint("#fff6a8", "#ffc21f", "#ff5fa8", "#3a1c10"), [
    ...[0, 280, 560].map((at) => onHit(burst("targets", "rise", 22, 2.6, { at, lasts: 800, pull: 6, size: 0.03, tint: at === 280 ? "edge" : "body" }))), ...[0, 280, 560].map((at) => onHit({ ...leave("ring", "targets", 0.8, 420), at })), onHit(toss("feather", "targets", "swirl", 16, 1.4, 0.096, { lasts: 2800, pull: 0, tint: "core" })), onHit(puff("glow", "targets", 0.6, 1800, 200, { swirl: 1.4, strength: 0.35 })),
  ], [say("mock-voice", "targets", 0.65, { when: "hit" }), say("body-fall", "targets", 0.4, { at: 620, when: "hit" })]),
  "tashas-mind-whip": present("beam", paint("#ffe6f0", "#e0407e", "#6a1050", "#20061a"), [
    lash("woven", 0.085, 620), slash("cut", 1, 280), onHit(puff("glow", "targets", 0.42, 1500, 160, { swirl: 2.4, strength: 0.4 })), onHit(leave("ring", "targets", 0.9, 620)), onHit(burst("targets", "fan", 26, 3.4, { pull: 2 })),
  ], [say("blade-swing", "source", 0.5), say("psychic-hit", "targets", 0.65, { when: "hit" })]),
  "thorn-whip": present("beam", { ...FOREST, core: "#93a052", body: "#4a4a1e" }, [
    { kind: "beam", from: "impact", at: -200, lasts: 1500, path: "vine", along: "targets", width: 0.1, branches: 0 }, onHit(leave("roots", "targets", 0.8, 2800, 400)), onHit(toss("leaf", "targets", "ball", 18, 2.4, 0.08, { at: 120, lasts: 1700, pull: 1.4 })),
  ], [say("step-grass", "source", 0.5), say("blade-hit", "targets", 0.6, { when: "hit" })]),
  "tranquilizing-toxin": present("curse", paint("#e0fff0", "#4fc0a0", "#1f5a5c", "#0a1c20"), [
    puff("mist", "targets", 0.95, 2800, 800, { swirl: 0.12, strength: 0.8 }), onHit(burst("targets", "ball", 22, 0.5, { lasts: 1900, pull: 1, size: 0.03 })), leave("pool", "targets", 0.9, 2800, 800),
  ], [say("mist-out", "targets", 0.55), say("body-fall", "targets", 0.3, { at: 700, when: "hit" })]),
  "warp-bolt": present("beam", paint("#f2ffe0", "#a6f04a", "#9a2fe0", "#180a28"), [
    lash("jagged", 0.09, 560, 0, 4), slash("arcs", 1.2, 900), onHit(puff("murk", "targets", 0.6, 900, 160, { swirl: 3, strength: 0.6 })), onHit(leave("scorch", "targets", 0.8, 3400, 160)), lightUp("targets", 3, 6, 260),
  ], [say("lightning-crack", "source", 0.65), say("necrotic-hit", "targets", 0.6, { when: "hit" })]),
  "water-walk": enchant(paint("#effbff", "#5fb4dc", "#1f6a9c", "#0e2c3e"), [say("mist-in", "targets", 0.4)], [
    ...[0, 320].map((at) => ({ ...leave("ring", "targets", 1, 900), at })), leave("slick", "targets", 0.8, 3000, 500), burst("targets", "ball", 18, 1.4, { pull: 5 }),
  ]),
  "witch-bolt": present("beam", paint("#eef4ff", "#6a86ff", "#6a3ff0", "#10123a"), [
    ...[0, 420, 840, 1260].map((at) => lash("jagged", 0.05, 460, at, 1)), slash("arcs", 0.9, 1700), onHit(burst("targets", "ball", 30, 3, { pull: 6, size: 0.018 })), lightUp("targets", 2, 5, 1500),
  ], [say("spark-gather", "source", 0.55), say("spark-hit", "targets", 0.65, { when: "hit" })]),
};

const ORB = paint("#fff4e0", "#ffb27a", "#a05cff", "#2a1636");
/// Лише 2024 — або там інше правило: «Сон» накриває місце, а не одну істоту.
export const REMOTE_2024_I_W: Readonly<Record<string, EffectPresentation>> = {
  "sorcerous-burst": buildShot(ORB, fly("straight", "dart", 0.13, 260, 36), "arcane-gather", [
    onHit(burst("targets", "ball", 54, 7, { lasts: 500, pull: 2 })), onHit(puff("glow", "targets", 0.9, 480, 90)), onHit(leave("ring", "targets", 1.1, 460)), onHit(lightUp("targets", 2.6, 6)),
  ], [say("arcane-hit", "targets", 0.6, { when: "hit" })]),
  "sleep": buildZone(paint("#fff0c0", "#8f9fe8", "#3f478f", "#15173a"), "veil-fall", [
    ...[0, 500].map((at) => toss("grain", "center", "rise", 90, 1.4, 0.05, { at, lasts: 3600, pull: 0.9, tint: "core" })), leave("ring", "center", null, 1700, 1100), toss("grain", "targets", "ball", 26, 0.7, 0.048, { at: 500, lasts: 2200, pull: 0.7, tint: "core" }), leave("pool", "targets", 0.9, 2800, 900),
  ]),
};
