const SHORT_LOOP = /for\(int ([ij])=([0-9+]+);\1<(\d+);\1\+\+\)/;

/// Масив, до якого звертаються за лічильником циклу, живе в памʼяті, а за сталим номером — у регістрах: на землі це 2–3 мс кадру.
export function unrollLoops(text: string): string {
  const found = SHORT_LOOP.exec(text);
  if (!found) return text;
  const [head, name, first, last] = found;
  const start = found.index + head.length;
  const end = findStatementEnd(text, start);
  const begin = first.split("+").reduce((sum, part) => sum + Number(part), 0);
  const steps = Array.from({ length: Number(last) - begin }, (_, step) => `{ ${text.slice(start, end).replace(new RegExp(`\\b${name}\\b`, "g"), String(begin + step))} }`);
  return text.slice(0, found.index) + unrollLoops(steps.join(" ") + text.slice(end));
}

function findStatementEnd(text: string, from: number): number {
  const start = from + text.slice(from).search(/\S/);
  if (text[start] === "{") return findClosing(text, start, "{", "}");
  if (/^(if|for)\(/.test(text.slice(start, start + 4))) return findStatementEnd(text, findClosing(text, start, "(", ")"));
  return text.indexOf(";", start) + 1;
}

function findClosing(text: string, from: number, open: string, close: string): number {
  let depth = 0;
  for (let at = text.indexOf(open, from); at < text.length; at += 1) {
    if (text[at] === open) depth += 1;
    else if (text[at] === close && --depth === 0) return at + 1;
  }
  throw new Error(`У шейдері немає пари до «${open}»`);
}
