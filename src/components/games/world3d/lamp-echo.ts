import type { Steps } from "@/rules/world3d/movement/steps";
import type { Grid } from "./light-volume";

/// Скільки відбитого світла лишається за кожну клітинку шляху: у печері його вистачає приблизно на шість метрів.
const CARRIED = 0.92;

/// Радіус лампи обриває її світло посеред залу, а в замкненій печері освітлений камінь світить далі сам. Крізь стіну відлуння не йде, без ламп його немає.
export function* echoLamps(grid: Grid, lamps: Float32Array): Steps<void> {
  const { nx, ny, nz } = grid, layer = nx * ny;
  const [alongX, alongY, alongZ] = [
    { step: 1, count: nx, rows: ny, rowStep: nx, groups: nz, groupStep: layer },
    { step: nx, count: ny, rows: nx, rowStep: 1, groups: nz, groupStep: layer },
    { step: layer, count: nz, rows: nx, rowStep: 1, groups: ny, groupStep: nx },
  ];
  const echo = lamps.slice(), ahead = new Float32Array(Math.max(nx, ny, nz) * 4);
  for (const { step, count, rows, rowStep, groups, groupStep } of [alongX, alongZ, alongY, alongX, alongZ])
    for (let group = 0; group < groups; group += 1) {
      for (let row = 0; row < rows; row += 1) spreadAlong(grid.solid, echo, ahead, group * groupStep + row * rowStep, step, count);
      yield;
    }
  for (let from = 0; from < lamps.length; from += layer * 3) {
    for (let index = from; index < from + layer * 3; index += 1) lamps[index] += echo[index];
    yield;
  }
}

/// Середнє світло вздовж однієї лінії від стіни до стіни: ближчі клітинки важать більше.
function spreadAlong(solid: Uint8Array, echo: Float32Array, ahead: Float32Array, start: number, step: number, count: number) {
  let [red, green, blue, weight] = [0, 0, 0, 0];
  for (let place = 0, cell = start; place < count; place += 1, cell += step) {
    const isWall = solid[cell] === 1;
    ahead[place * 4] = red = isWall ? 0 : red * CARRIED + echo[cell * 3];
    ahead[place * 4 + 1] = green = isWall ? 0 : green * CARRIED + echo[cell * 3 + 1];
    ahead[place * 4 + 2] = blue = isWall ? 0 : blue * CARRIED + echo[cell * 3 + 2];
    ahead[place * 4 + 3] = weight = isWall ? 0 : weight * CARRIED + 1;
  }
  red = green = blue = weight = 0;
  for (let place = count - 1, cell = start + place * step; place >= 0; place -= 1, cell -= step) {
    if (solid[cell]) {
      red = green = blue = weight = 0;
      continue;
    }
    const at = cell * 3, total = ahead[place * 4 + 3] + weight * CARRIED;
    const [ownRed, ownGreen, ownBlue] = [echo[at], echo[at + 1], echo[at + 2]];
    echo[at] = (ahead[place * 4] + red * CARRIED) / total;
    echo[at + 1] = (ahead[place * 4 + 1] + green * CARRIED) / total;
    echo[at + 2] = (ahead[place * 4 + 2] + blue * CARRIED) / total;
    red = red * CARRIED + ownRed;
    green = green * CARRIED + ownGreen;
    blue = blue * CARRIED + ownBlue;
    weight = weight * CARRIED + 1;
  }
}
