/// Край кожної форми. Вирази читаються однаково в GLSL і JS: тест міряє край тим самим рядком, що й відеокарта.
const NOISE_MIDDLE = ".478";
/// Частка радіуса, до якої сягає куля вогню, інею чи туману: язики то не дістають межі, то виходять за неї.
export const BALL_EDGE = `min(1.06,.99+mix(1.3,.62,smoothstep(0.,.5,age))*(lobe*.5+horn*.3+tongue*.2-${NOISE_MIDDLE}))`;
/// Передній край струменя й морозного конуса в частках шляху.
export const JET_FRONT = "(.92+.2*streak)";
export const CONE_FRONT = "(.9+.16*streak)";
/// Стовп світла тримає силу майже до межі.
export const PILLAR_EDGE = "1.-smoothstep(.82+.2*fine,1.04,off)";
/// На скільки ширин зсувається край решти форм — і хмари, і сліду від неї.
export const ZONE_TEAR = `(tear-${NOISE_MIDDLE})*.3`;
/// Кіптява відносно ширини: 1 — сама межа.
export const SCORCH_COVER = `smoothstep(0.,.06,1.02-off+(tear-${NOISE_MIDDLE})*.22)*(.45+.6*(1.-pow(min(off,1.),12.)))`;
/// Найбільша непрозорість хмари, крізь яку за правилами видно: постать у ній і за нею лишається впізнаваною.
export const SEE_THROUGH = 0.5;
/// held — непрозорість уздовж променя, most — межа: тонке лишається як є, густе не переходить межі. Нижче 0,5 густе ставало б світлішим за рідке.
export const VEIL_SHARE = "(1.-(1.-most)*held)";
/// Густина згасає до межі на цих частках ширини.
export const SOFT = { ball: 0.03, zone: 0.07 };
/// На стільки шейдери й карта досяжності дивляться далі за саму зону.
export const EDGE_SPILL = 1.08;

/// Конус і лінія ростуть із грудей, а показ — із долоні: на цих метрах після неї хмара сходиться до самих пальців.
const PALM_RUN = "1.6";
/// past — метри вздовж осі від долоні; 1 — усе ще в руці, 0 — уже точна форма зони.
export const PALM_PULL = `(1.-smoothstep(0.,${PALM_RUN},past))`;
/// У скільки разів струмінь тут вужчий за зону.
export const PALM_NARROW = "(1.+2.6*pull)";

export const READ_EDGE = /* glsl */ `
float findBallEdge(float lobe,float horn,float tongue,float age){ return ${BALL_EDGE}; }
float findZoneTear(float tear){ return ${ZONE_TEAR}; }
float findScorch(float off,float tear){ return ${SCORCH_COVER}; }
/// Скільки метрів від осі чи середини форми до її межі.
float findZoneWidth(float far,vec4 aim,vec4 side,float size){ return aim.w<2.5?size:aim.w<3.5?max(.45*far,.15):side.w; }`;
