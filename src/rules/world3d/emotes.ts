/// act — рух героя з ACTS; порядок — місця в колі за годинниковою стрілкою, починаючи згори.
export const EMOTES = [
  { id: "like", name: "Лайк", act: "like" },
  { id: "dance", name: "Танець", act: "dance" },
  { id: "rage", name: "Лють", act: "rage" },
  { id: "despair", name: "Розпач", act: "despair" },
  { id: "threat", name: "Погроза", act: "threat" },
  { id: "bow", name: "Уклін", act: "bow" },
] as const;
export type EmoteId = (typeof EMOTES)[number]["id"];

export const findEmote = (id: unknown) => EMOTES.find((emote) => emote.id === id) ?? null;
