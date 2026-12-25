import type { ClipActs } from "@/rules/world3d/assets/clip-acts";
import type { ModelReport } from "@/rules/world3d/assets/inspect-model";

/// clip — рух із файла; null — його немає, і text каже, що людина побачить на полі натомість.
export type FieldMove = { name: string; clip: string | null; text: string };
type Moving = Pick<ModelReport, "rig" | "clips" | "sizeMm">;
const HIT = /hit|hurt|damage|impact/i;
const DEATH = /death|die|dying|dead/i;

/// Що зробить жива модель на власному скелеті або без нього. Слова мають збігатися з ClipBody і FigureTilt: це перевіряє тест.
export function listFieldMoves({ rig, clips, sizeMm: [, height, depth] }: Moving, acts: ClipActs | null): FieldMove[] {
  const own = rig === "file" ? clips.map(({ name }) => name) : [];
  const describe = (name: string, act: keyof ClipActs, instead: string): FieldMove => {
    const clip = own.find((known) => known === acts?.[act]) ?? null;
    return { name, clip, text: clip ? `«${clip}»` : `немає, тож ${instead}` };
  };
  /// Удар і падіння модель показує нахилом, навіть коли такі рухи у файлі є.
  const tilt = (name: string, pattern: RegExp, instead: string): FieldMove => ({ name, clip: null, text: `${own.some((known) => pattern.test(known)) ? "рух із файла тут не грає" : "немає"}, тож ${instead}` });
  const idle = describe("Стоїть", "idle", own.length ? `завмре в першому кадрі руху «${own[0]}»` : "стоятиме нерухомо");
  return [
    idle,
    describe("Іде", "walk", idle.clip ? `ковзатиме, граючи «${idle.clip}»` : "ковзатиме без кроків"),
    describe("Бʼє", "attack", "нахилиться вперед усією фігурою"),
    describe("Чаклує", "cast", "відхилиться назад усією фігурою"),
    tilt("Дістає удар", HIT, "відхилиться назад усією фігурою"),
    tilt("Падає без хітів", DEATH, depth > height ? "перекинеться на бік і завмре" : "впаде долілиць і завмре"),
  ];
}
