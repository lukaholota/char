/// Ті самі коефіцієнти яскравості, що в CSS-фільтрах hue-rotate й saturate. Кут у радіанах.
export function buildColorMatrix(angle: number, saturation: number): number[] {
  const [cos, sin] = [Math.cos(angle) * saturation, Math.sin(angle) * saturation];
  return [
    0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.14, 0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072,
  ];
}
