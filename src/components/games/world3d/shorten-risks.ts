const PROVOKES = /^Спровокує атаку[^:]*: (.+)$/;
const WHOLE = /^Зараз /;

const shortenRisk = (risk: string): string => {
  const foes = PROVOKES.exec(risk)?.[1];
  if (foes) return `спровокує: ${foes}`;
  return WHOLE.test(risk) ? risk : risk.split(":")[0];
};

/// «Лазіння · спровокує: Вовк»: на низькому екрані всі попередження вміщаються в один рядок.
export const shortenRisks = (risks: readonly string[]): string => risks.map(shortenRisk).join(" · ").replace(/^\p{L}/u, (letter) => letter.toUpperCase());
