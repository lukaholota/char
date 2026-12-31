type Roll = () => number;

/// Середини тріщин відносно осередку; yaw — куди тріщина росте: (sin, cos) по x та z.
export function listCrackCourses(course: "converge" | "outward", ways: number, meters: number, roll: Roll) {
  return Array.from({ length: ways }, (_, index) => {
    const turn = ((index + (roll() - 0.5) * 0.5) / ways) * Math.PI * 2;
    const [x, z] = [Math.sin(turn), Math.cos(turn)];
    const aside = (index % 2 ? -1 : 1) * meters * (0.03 + roll() * 0.06);
    const far = meters * 0.56;
    return { x: x * far + z * aside, z: z * far - x * aside, yaw: course === "converge" ? turn + Math.PI : turn };
  });
}

/// Місця ударів золотим кутом: брили не падають одна на одну за будь-якої кількості.
export function listStrikeSpots(count: number, meters: number, roll: Roll) {
  return Array.from({ length: count }, (_, index) => {
    const turn = index * 2.4 + roll() * 0.4;
    const far = meters * (0.5 + 0.5 * ((index * 0.618) % 1));
    return { x: Math.sin(turn) * far, z: Math.cos(turn) * far };
  });
}

/// Розломи від осередку до місця (x, z — його зсув від осередку в метрах): кожен лягає посередині шляху.
export function listReachingCracks(x: number, z: number, ways: number, roll: Roll) {
  return Array.from({ length: ways }, (_, index) => {
    const aside = (index - (ways - 1) / 2) * 0.22 + (roll() - 0.5) * 0.12;
    const long = Math.hypot(x, z) || 1;
    const [endX, endZ] = [x + (z / long) * aside, z - (x / long) * aside];
    return { x: endX / 2, z: endZ / 2, yaw: Math.atan2(endX, endZ), meters: Math.hypot(endX, endZ) };
  });
}
