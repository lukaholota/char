export const splitWords = (slug: string): ReadonlySet<string> => new Set(slug.split("-"));

export const hasWords = (words: ReadonlySet<string>, needs: string): boolean => needs.split(" ").every((word) => words.has(word));
