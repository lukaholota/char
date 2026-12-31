export type StructureForm = "wall" | "tower" | "fort" | "dome" | "door";
/// at — середина низу брили відносно місця, в метрах; delay — частка часу зведення, коли вона рушає; lean — нахил усередину, радіани; rise — з якої глибини вона виходить, а swing — на скільки метрів дорогою відхиляється назовні.
export type StructureBlock = { at: readonly [x: number, y: number, z: number]; size: readonly [x: number, y: number, z: number]; yaw: number; lean: number; delay: number; rise: number; swing: number; isBrick: boolean };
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
  return planDoor(meters, tall, roll);
}

const pile = (block: Omit<StructureBlock, "yaw" | "lean" | "rise" | "swing" | "isBrick"> & Partial<StructureBlock>): StructureBlock => ({ yaw: 0, lean: 0, rise: block.size[1] * 1.15, swing: 0, isBrick: false, ...block });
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
    pile({ at: [x, 0, z], size: [wide, crown, wide], yaw: spread(roll, 0.03), delay, isBrick: true }),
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
      pile({ at: place(0, 0), size: [long * 1.04, tall * 0.5, wide * 0.42], yaw: turn, delay, isBrick: true }),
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
