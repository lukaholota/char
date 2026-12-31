export type StructureForm = "wall" | "tower" | "fort" | "dome" | "door" | "cage" | "temple" | "keep";
/// at — середина низу брили відносно місця, в метрах; delay — частка часу зведення, коли вона рушає; lean — нахил усередину, радіани; rise — з якої глибини вона виходить, а swing — на скільки метрів дорогою відхиляється назовні; round — частка ширини, що лишається вгорі круглої брили (0 — брила прямокутна, 1 — рівна колона), tint — чим із палітри вона пофарбована.
export type StructureBlock = { at: readonly [x: number, y: number, z: number]; size: readonly [x: number, y: number, z: number]; yaw: number; lean: number; delay: number; rise: number; swing: number; finish: "plain" | "brick" | "wood" | "lit"; round: number; tint: "body" | "edge" | "dark" };
type Roll = () => number;

const TURN = Math.PI * 2;
const SLAB_METERS = 0.95;
const SLAB_THICK = 0.34;
const COURSE_METERS = 0.62;
const MERLON_METERS = 0.44;
/// Сусідня плита рушає, коли попередня пройшла половину шляху.
const HALF_BEAT = 0.5;

/// Будівля з окремих брил: кожна сама виходить із землі. Осередок — нуль, лице — уздовж осі z.
export function planStructure(form: StructureForm, meters: number, tall: number, roll: Roll): StructureBlock[] {
  if (form === "wall") return planWall(meters, tall, roll);
  if (form === "tower") return planTower(0, 0, meters, tall, 0, roll);
  if (form === "fort") return planFort(meters, tall, roll);
  if (form === "dome") return planDome(meters, tall, roll);
  if (form === "cage") return planCage(meters, tall);
  if (form === "temple") return planTemple(meters, tall);
  if (form === "keep") return planKeep(meters, tall, roll);
  return planDoor(meters, tall, roll);
}

const pile = (block: Omit<StructureBlock, "yaw" | "lean" | "rise" | "swing" | "finish" | "round" | "tint"> & Partial<StructureBlock>): StructureBlock => ({ yaw: 0, lean: 0, rise: block.size[1] * 1.15, swing: 0, finish: "plain", round: 0, tint: "body", ...block });
const spread = (roll: Roll, reach: number) => (roll() - 0.5) * 2 * reach;

function planWall(meters: number, tall: number, roll: Roll): StructureBlock[] {
  const count = Math.max(2, Math.round(meters / SLAB_METERS));
  const wide = meters / count;
  return Array.from({ length: count }, (_, index) => pile({
    at: [(index - (count - 1) / 2) * wide, 0, (index % 2 ? 0.09 : -0.09) + spread(roll, 0.03)], size: [wide * 1.09, tall * (0.86 + roll() * 0.2), SLAB_THICK * (0.9 + roll() * 0.4)],
    yaw: spread(roll, 0.07), lean: spread(roll, 0.03), delay: (index * HALF_BEAT) / (1 + (count - 1) * HALF_BEAT),
  }));
}

function planTower(x: number, z: number, wide: number, tall: number, delay: number, roll: Roll): StructureBlock[] {
  const crown = tall * 0.84;
  const merlon = wide * 0.27;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  return [
    pile({ at: [x, 0, z], size: [wide, crown, wide], yaw: spread(roll, 0.03), delay, finish: "brick" }),
    pile({ at: [x, crown - 0.02, z], size: [wide * 1.2, tall * 0.08, wide * 1.2], delay, rise: crown * 1.15 }),
    ...corners.map(([side, ahead], index) => pile({ at: [x + side * wide * 0.46, tall * 0.9, z + ahead * wide * 0.46], size: [merlon, tall * (0.1 + roll() * 0.03), merlon], yaw: spread(roll, 0.08), delay: delay + 0.1 + index * 0.03, rise: crown * 1.15 })),
  ];
}

/// Спершу чотири башти, тоді від них — стіни, а зубці останні.
function planFort(meters: number, tall: number, roll: Roll): StructureBlock[] {
  const half = meters / 2;
  const wide = Math.min(1.1, meters * 0.2);
  const towers = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).flatMap(([side, ahead], index) => planTower(side * half, ahead * half, wide, tall, index * 0.09, roll));
  const long = meters - wide;
  const walls = [0, 1, 2, 3].flatMap((side) => {
    const [turn, delay] = [(side * TURN) / 4, 0.42 + side * 0.07];
    const place = (along: number, y: number): StructureBlock["at"] => [Math.cos(turn) * along + Math.sin(turn) * half, y, Math.cos(turn) * half - Math.sin(turn) * along];
    const teeth = Math.max(2, Math.round(long / (MERLON_METERS * 1.9)));
    return [
      pile({ at: place(0, 0), size: [long * 1.04, tall * 0.5, wide * 0.42], yaw: turn, delay, finish: "brick" }),
      ...Array.from({ length: teeth }, (_, index) => pile({ at: place(((index + 0.5) / teeth - 0.5) * long, tall * 0.49), size: [MERLON_METERS, tall * (0.12 + roll() * 0.03), wide * 0.38], yaw: turn + spread(roll, 0.06), delay: delay + 0.08 + index * 0.03, rise: tall * 0.62 })),
    ];
  });
  return [...towers, ...walls];
}

/// Кладка сходиться вгору ряд за рядом, кожен зі зсувом на півкаменя.
function planDome(meters: number, tall: number, roll: Roll): StructureBlock[] {
  const radius = meters / 2;
  const courses = Math.max(3, Math.round((tall * 1.4) / COURSE_METERS));
  return Array.from({ length: courses }, (_, course) => {
    const [low, high] = [course, course + 1].map((step) => (step / courses) * (Math.PI / 2) * 0.94);
    const around = Math.max(4, Math.round((TURN * radius * Math.cos(low)) / 0.95));
    return Array.from({ length: around }, (_, index) => {
      const turn = ((index + (course % 2) / 2) / around) * TURN;
      const reach = radius * Math.cos(low);
      return pile({
        at: [Math.sin(turn) * reach, tall * Math.sin(low), Math.cos(turn) * reach], size: [((TURN * reach) / around) * 1.04, Math.hypot(tall * (Math.sin(high) - Math.sin(low)), radius * (Math.cos(low) - Math.cos(high))) * 1.08, 0.3],
        yaw: turn, lean: Math.atan2(radius * (Math.cos(low) - Math.cos(high)), tall * (Math.sin(high) - Math.sin(low))), delay: (course / courses) * 0.62 + roll() * 0.14, rise: tall * Math.sin(low) + COURSE_METERS * 1.3, swing: course ? 0.45 : 0,
      });
    });
  }).flat();
}

/// Прути вистрілюють із землі по колу квадрата, тоді поперечини замикають їх унизу, посередині й угорі, а решітка лягає дахом.
function planCage(meters: number, tall: number): StructureBlock[] {
  const [half, thick] = [meters / 2, 0.075];
  const each = Math.max(3, Math.round(meters / 0.62));
  const sides = [0, 1, 2, 3].map((side) => {
    const turn = (side * TURN) / 4;
    return { turn, side, place: (along: number, y: number): StructureBlock["at"] => [Math.cos(turn) * along + Math.sin(turn) * half, y, Math.cos(turn) * half - Math.sin(turn) * along] };
  });
  return [
    ...sides.flatMap(({ turn, side, place }) => Array.from({ length: each }, (_, index) => pile({ at: place((index / each - 0.5) * meters, 0), size: [index ? thick : thick * 1.7, tall, index ? thick : thick * 1.7], yaw: turn, delay: (side + index / each) * 0.11 }))),
    ...sides.flatMap(({ turn, side, place }) => [0.04, 0.5, 0.96].map((level, row) => pile({ at: place(0, tall * level - thick), size: [meters + thick, thick * 1.3, thick * 1.5], yaw: turn, delay: 0.5 + row * 0.12 + side * 0.02, rise: tall * level + thick, swing: 0.35 }))),
    ...Array.from({ length: each - 1 }, (_, index) => pile({ at: [((index + 1) / each - 0.5) * meters, tall * 0.96, 0], size: [thick, thick, meters], delay: 0.84 + index * 0.01, rise: tall * 1.1 })),
  ];
}

/// Мармурова підлога, колони позаду й по боках, фронтон над задньою стіною й вівтар. Ближній бік і верх відкриті: видно всіх, хто всередині.
function planTemple(meters: number, tall: number): StructureBlock[] {
  const [wide, long, thick, floor] = [meters * 0.86, meters * 0.66, meters * 0.068, 0.05];
  const [plinth, shaft, back] = [0.16, tall * 0.62, -long / 2];
  const rises = (y: number, own: number) => y + own * 1.15;
  const drum = (x: number, y: number, z: number, size: number, high: number, round: number, delay: number) => pile({ at: [x, y, z], size: [size, high, size], round, delay, rise: rises(y, high) });
  const spots = [-0.5, -1 / 6, 1 / 6, 0.5].map((x) => [x * wide, back]).concat([-0.5, 0.5].flatMap((x) => [0.42, 0.84].map((ahead) => [x * wide, back + ahead * long])));
  const columns = spots.flatMap(([x, z]) => {
    const delay = 0.12 + ((z - back) / long) * 0.3 + (Math.abs(x) / wide) * 0.1;
    const foot = floor + plinth;
    return [
      pile({ at: [x, floor, z], size: [thick * 1.7, plinth, thick * 1.7], delay }), drum(x, foot, z, thick * 1.5, 0.12, 0.84, delay), drum(x, foot + 0.11, z, thick, shaft, 0.84, delay),
      drum(x, foot + 0.09 + shaft, z, thick * 0.95, 0.15, 1.65, delay), pile({ at: [x, foot + 0.23 + shaft, z], size: [thick * 1.75, 0.11, thick * 1.75], delay, rise: rises(foot + shaft + 0.23, 0.11) }),
    ];
  });
  const [top, beam] = [floor + plinth + 0.33 + shaft, tall * 0.09];
  const [gable, half] = [tall * 0.24, wide * 0.55];
  const slope = Math.hypot(half, gable);
  return [
    pile({ at: [0, 0, 0], size: [wide * 1.16, floor, long * 1.16], delay: 0 }),
    ...columns,
    pile({ at: [0, top, back], size: [wide * 1.1, beam, thick * 1.5], delay: 0.62, rise: rises(top, beam) }),
    ...[-1, 1].map((side) => pile({ at: [(side * wide) / 2, top, back + long * 0.45], size: [thick * 1.4, beam, long * 0.93], delay: 0.66 + side * 0.02, rise: rises(top, beam) })),
    ...[0, 1, 2].map((course) => pile({ at: [0, top + beam + (course * gable) / 3.3, back], size: [half * 2 * (0.78 - course * 0.27), gable / 3.2, thick * 0.9], delay: 0.74 + course * 0.03, rise: rises(top + beam + (course * gable) / 3.3, gable / 3.2) })),
    ...[-1, 1].map((side) => pile({ at: [side * half, top + beam - 0.03, back], size: [thick * 1.7, slope * 1.04, 0.12], yaw: (side * TURN) / 4, lean: Math.atan2(half, gable), delay: 0.86 + side * 0.02, rise: top + beam + gable })),
    pile({ at: [0, floor, back + long * 0.2], size: [1.15, 0.14, 0.62], delay: 0.3 }), pile({ at: [0, floor + 0.13, back + long * 0.2], size: [0.85, 0.5, 0.4], delay: 0.34, rise: 0.8 }),
    pile({ at: [0, floor + 0.62, back + long * 0.2], size: [1.1, 0.1, 0.56], delay: 0.36, rise: 0.85 }), pile({ at: [0, floor + 0.71, back + long * 0.2], size: [0.44, 0.09, 0.3], delay: 0.8, finish: "lit", rise: 0.95 }),
  ];
}

const KEEP_ROUND = 10;
/// Кругла вежа росте ряд за рядом: нерівне каміння, двері в арці, двоє освітлених вікон і гострий дах, що сідає останнім.
function planKeep(meters: number, tall: number, roll: Roll): StructureBlock[] {
  const [radius, body, thick] = [meters / 2, tall * 0.68, 0.34];
  const courses = Math.max(5, Math.round(body / 0.46));
  const high = body / courses;
  const place = (turn: number, reach: number, y: number): StructureBlock["at"] => [Math.sin(turn) * reach, y, Math.cos(turn) * reach];
  const stones = Array.from({ length: courses }, (_, course) => {
    /// Вежа ледь звужується догори, а верхній ряд виступає карнизом.
    const reach = radius * (1.06 - 0.14 * (course / courses)) + (course === courses - 1 ? 0.07 : 0) - thick / 2;
    const long = (TURN * reach) / KEEP_ROUND;
    return Array.from({ length: KEEP_ROUND }, (_, index) => {
      const turn = ((index + (course % 2) / 2) / KEEP_ROUND) * TURN;
      return pile({ at: place(turn + spread(roll, 0.03), reach + spread(roll, 0.025), course * high), size: [long * (1.13 + roll() * 0.12), high * (1.03 + roll() * 0.08), thick], yaw: turn + spread(roll, 0.05), delay: ((course + index / KEEP_ROUND) / courses) * 0.74, rise: (course + 1.2) * high });
    });
  }).flat();
  /// Рами й двері стоять перед кладкою: нерівне каміння інакше ріже їх на скалки.
  const faceAt = (level: number) => radius * (1.06 - 0.14 * level) + 0.06;
  const windows = [[-0.5, 0.62], [0.42, 0.78]].flatMap(([turn, level]) => {
    const [face, sill] = [faceAt(level), body * level];
    return [
      pile({ at: place(turn, face, sill), size: [0.3, 0.5, 0.1], yaw: turn, delay: 0.8, finish: "lit", rise: sill + 0.5 }),
      pile({ at: place(turn, face + 0.02, sill - 0.1), size: [0.56, 0.11, 0.22], yaw: turn, delay: 0.78, rise: sill + 0.5 }), pile({ at: place(turn, face + 0.02, sill + 0.49), size: [0.58, 0.13, 0.22], yaw: turn, delay: 0.79, rise: sill + 0.6 }),
      ...[-0.21, 0.21].map((side) => pile({ at: [Math.sin(turn) * face + Math.cos(turn) * side, sill, Math.cos(turn) * face - Math.sin(turn) * side], size: [0.12, 0.5, 0.18], yaw: turn, delay: 0.78, rise: sill + 0.5 })),
    ];
  });
  const porch = faceAt(0);
  return [
    ...stones, ...windows,
    pile({ at: place(0, porch, 0), size: [0.8, 1.5, 0.14], delay: 0.3, finish: "wood", tint: "dark" }), pile({ at: place(0, porch + 0.03, 1.48), size: [1.26, 0.24, 0.3], delay: 0.34, rise: 1.8 }), pile({ at: place(0, porch + 0.2, 0), size: [1.2, 0.13, 0.44], delay: 0.26 }),
    ...[-1, 1].map((side) => pile({ at: [side * 0.5, 0, porch + 0.02], size: [0.21, 1.5, 0.26], delay: 0.28 })),
    pile({ at: [0, body - 0.03, 0], size: [meters * 1.14, 0.13, meters * 1.14], round: 0.96, delay: 0.84, rise: body + 0.2, tint: "dark", finish: "wood" }),
    pile({ at: [0, body + 0.08, 0], size: [meters * 1.22, tall - body, meters * 1.22], round: 0.02, delay: 0.9, rise: tall * 1.1, tint: "edge" }),
  ];
}

/// Поріг, два стоси каменів і перемичка, що лягає згори останньою.
function planDoor(meters: number, tall: number, roll: Roll): StructureBlock[] {
  const post = 0.3;
  const jambs = [-1, 1].flatMap((side) => [0, 1, 2].map((step) => pile({
    at: [side * (meters / 2 + post / 2), (step * tall) / 3, spread(roll, 0.02)], size: [post * (1 + roll() * 0.14), (tall / 3) * 1.03, 0.42], yaw: spread(roll, 0.06), delay: step * 0.2 + (side > 0 ? 0.08 : 0), rise: ((step + 1.1) * tall) / 3, swing: step * 0.22,
  })));
  return [
    pile({ at: [0, 0, 0.1], size: [meters + post * 2.6, 0.12, 0.72], delay: 0 }),
    ...jambs,
    pile({ at: [0, tall, 0], size: [meters + post * 2.7, 0.36, 0.48], delay: 0.72, rise: tall + 0.4, swing: 0.5 }),
  ];
}
