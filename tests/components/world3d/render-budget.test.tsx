import sharp from "sharp";
import { Box3, HalfFloatType, Mesh, PerspectiveCamera, RGBAFormat, RGBFormat, ShaderChunk, UnsignedInt101111Type, Vector3, type BufferAttribute, type Data3DTexture, type Frustum, type PointLight } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listSheetUrls, pickSheetSet, pickStageQuality, pickWorldProfile, readWorldQuality, readWorldTuning, rememberGpuLoss, saveWorldQuality, saveWorldTuning, SHEET_SETS } from "@/components/games/world-client";
import { findSky, mixTriple } from "@/components/games/world3d/atmosphere";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { readGround } from "@/components/games/world3d/build-terrain";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { easeExposure, findClearAir, findDeepFill, findExposure, findFlameStrength, findGlowTint, findGrade, findHeroFill } from "@/components/games/world3d/exposure";
import { pickSpread, pickWallLayers, probeLamp, rateProbe, type LampView } from "@/components/games/world3d/lamp-choice";
import { findTouchedSides, LAMP_SPREAD, Lamps } from "@/components/games/world3d/lamps";
import { buildGrid, buildLightVolume, findFlameCell, findHiddenLight, type Grid, type LightVolume } from "@/components/games/world3d/light-volume";
import { FrameBudget, predictGap } from "@/components/games/world3d/session/frame-budget";
import { WorldLoop } from "@/components/games/world3d/session/world-loop";
import { PartStates } from "@/components/games/world3d/part-states";
import { canPaintFrame, pickFrameFormat } from "@/components/games/world3d/post";
import { readShape } from "@/components/games/world3d/draw-vault";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial, HIDE_LAMPS } from "@/components/games/world3d/world-material";
import { hexTint } from "@/components/games/world3d/mesh-writer";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { SHEET_SIDES } from "@/components/games/world3d/surface-textures";
import { findRatio } from "@/components/games/world3d/world-stage";
import { diceService } from "@/lib/components/dice/diceService";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { buildOpeningKey, EMPTY_RUNTIME, type LightNode, type PropNode, type RoofNode, type WallNode, type WorldNode, type WorldSettings } from "@/rules/world3d/nodes";
import { buildPropLight } from "@/rules/world3d/prop-lights";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(diceService, "warmUp").mockResolvedValue();
});

const DAY = { sky: { at: 60, isNight: false }, isUnderground: false, isInEyes: false, isSunken: false, open: 1, glow: 0 };
const makeLight = (id: string, x: number) => ({ id, kind: "light", at: [x, 1000, 0], yaw: 0, style: "torch", color: 0xffa04e, power: 40, reach: 6000 }) as unknown as WorldNode;

function readTexel({ image: { data, width, height, depth } }: Data3DTexture, min: Vector3, at: [number, number, number], channel: number) {
  const [x, y, z] = at.map((value, axis) => Math.floor((value - min.getComponent(axis)) / 0.5));
  return data![((z * height + y) * width + x) * (data!.length / (width * height * depth)) + channel];
}

/// Повільний зразок: промінь до кожної клітинки, крок пів клітинки, без жодних скорочень.
function walkEveryRay({ nx, ny, solid }: Grid, [fromX, fromY, fromZ]: readonly [number, number, number], reach: number) {
  const find = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  const sides = [find(1, 0, 0), find(-1, 0, 0), find(0, 0, 1), find(0, 0, -1), find(1, 0, 1), find(-1, 0, 1), find(1, 0, -1), find(-1, 0, -1)];
  const isHidden = (x: number, y: number, z: number) => {
    const steps = 2 * Math.max(Math.abs(x - fromX), Math.abs(y - fromY), Math.abs(z - fromZ));
    for (let share = 1 / steps, step = 1; step < steps; step += 1, share = step / steps) {
      const at = find(Math.round(fromX + (x - fromX) * share), Math.round(fromY + (y - fromY) * share), Math.round(fromZ + (z - fromZ) * share));
      if (solid[at] && sides.some((side) => solid[at + side])) return true;
    }
    return false;
  };
  return solid.reduce<number[]>((hidden, isSolid, index) => {
    const [x, y, z] = [index % nx, Math.floor(index / nx) % ny, Math.floor(index / (nx * ny))];
    if (!isSolid && (x - fromX) ** 2 + (y - fromY) ** 2 + (z - fromZ) ** 2 < reach * reach && isHidden(x, y, z)) hidden.push(index);
    return hidden;
  }, []);
}

/// Крок одним числом: роздільність мінус рівень ощадності.
const playFrames = (budget: FrameBudget, gapMs: number, seconds: number) => playRow(budget, [gapMs], seconds);

function playRow(budget: FrameBudget, gapsMs: readonly number[], seconds: number) {
  const changes: number[] = [];
  for (let spent = 0, index = 0; spent < seconds * 1000; spent += gapsMs[index++ % gapsMs.length]) {
    const step = budget.measure(gapsMs[index % gapsMs.length]);
    if (step) changes.push(step.scale - step.thrift);
  }
  return changes;
}

describe("якість під навантаженням", () => {
  it("падає лише після трьох повільних секунд і не нижче останнього кроку", () => {
    const budget = new FrameBudget(22, false);
    expect(playFrames(budget, 40, 2.8)).toEqual([]);
    expect(playFrames(budget, 40, 30)).toEqual([0.85, 0.7, 0.55]);
  });

  it("«Авто» після найменшої роздільності ощадить на сцені, а вгору вертає у зворотному порядку", () => {
    const budget = new FrameBudget(22, true);
    expect(playFrames(budget, 40, 30)).toEqual([0.85, 0.7, 0.55, 0.55 - 1, 0.55 - 2]);
    expect(playFrames(budget, 16.7, 80)).toEqual([0.55 - 1, 0.55, 0.7, 0.85, 1]);
  });

  /// Вікно 12, млин згори, High на M2: середній кадр за масштабом.
  it("прогноз кадру на вищому масштабі сходиться з виміряним на млині", () => {
    expect(Math.abs(predictGap(24.2, 0.7, 0.85) - 29.1)).toBeLessThan(1);
    expect(Math.abs(predictGap(29.1, 0.85, 1) - 35.5)).toBeLessThan(1);
  });

  it("чергування 17 і 33 мс не піднімає різкості, щоб за мить не впустити її знову", () => {
    const budget = new FrameBudget(22, false);
    playFrames(budget, 40, 6.2);
    expect(playRow(budget, [17, 33.3, 17, 17, 33.3, 17, 33.3], 120)).toEqual([]);
    expect(playFrames(budget, 16.7, 20)).toEqual([0.85]);
  });

  it("телефон із рівними 33 мс вертає різкість, як і досі", () => {
    const budget = new FrameBudget(40, false);
    playFrames(budget, 60, 6.2);
    expect(playFrames(budget, 33.3, 40)).toEqual([0.85, 1]);
  });

  it("поодинокий затор не заважає повернути різкість", () => {
    const budget = new FrameBudget(22, false);
    playFrames(budget, 40, 3.1);
    expect(playRow(budget, [600, ...Array<number>(170).fill(16.7)], 20)).toEqual([1]);
  });

  it("один довгий кадр нічого не змінює", () => {
    const budget = new FrameBudget(22, true);
    budget.measure(900);
    expect(playFrames(budget, 16.7, 10)).toEqual([]);
  });

  it("на екрані 60 Гц повертається після пʼятнадцяти вільних секунд", () => {
    const budget = new FrameBudget(22, false);
    playFrames(budget, 40, 3.1);
    expect(playFrames(budget, 16.7, 14.5)).toEqual([]);
    expect(playFrames(budget, 16.7, 3)).toEqual([1]);
  });

  it("після невдалої спроби вгору чекає вдвічі довше, після вдалої — знову пʼятнадцять секунд", () => {
    const budget = new FrameBudget(22, false);
    const play = (gapMs: number, seconds: number) => (budget.forget(), playFrames(budget, gapMs, seconds));
    play(40, 3.1);
    expect(play(16.7, 16)).toEqual([1]);
    expect(play(40, 3.1)).toEqual([0.85]);
    expect(play(16.7, 26)).toEqual([]);
    expect(play(16.7, 40)).toEqual([1]);
    expect(play(40, 3.1)).toEqual([0.85]);
    expect(play(16.7, 14.5)).toEqual([]);
    expect(play(16.7, 3.1)).toEqual([1]);
  });

  const PHONE = { ratio: 1.6, pixels: 1_400_000 };
  it("на екрані 3× уже перший крок вниз зменшує картинку", () => {
    const size = { width: 390, height: 600, ratio: 3 };
    expect(findRatio({ ...size, share: 1 }, PHONE).shown).toBeCloseTo(1.6);
    expect(findRatio({ ...size, share: 0.85 }, PHONE).shown).toBeCloseTo(1.36);
  });

  it("на звичайному екрані щільність не падає до мила, а вікно менше за повне не росте", () => {
    const size = { width: 1000, height: 700 };
    expect(findRatio({ ...size, ratio: 1, share: 0.55 }, { ratio: 2, pixels: 2_600_000 }).shown).toBeCloseTo(0.8);
    expect(findRatio({ ...size, ratio: 0.5, share: 0.55 }, { ratio: 2, pixels: 2_600_000 }).shown).toBeCloseTo(0.5);
  });
});

describe("цикл кадрів у тиші", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("нерухома сцена малюється повною роздільністю, а рух повертає знижену", () => {
    let tick: FrameRequestCallback = () => {};
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => ((tick = next), 1));
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("document", new EventTarget());
    vi.stubGlobal("cancelAnimationFrame", () => {});
    let isMoving = true;
    const scales: number[] = [];
    const loop: WorldLoop = new WorldLoop({ draw: () => isMoving, onScale: (scale) => { scales.push(scale); loop.wake(); }, onReturn: () => {} });
    let now = 0;
    const play = (seconds: number) => { for (const end = now + seconds * 1000; now < end; now += 40) tick(now); };
    play(3.5);
    expect(scales).toEqual([0.85]);
    isMoving = false;
    play(6);
    expect(scales).toEqual([0.85, 1]);
    isMoving = true;
    loop.wake();
    play(0.2);
    loop.stop();
    expect(scales).toEqual([0.85, 1, 0.85]);
  });

  it("ощадність «Авто» у тиші не блимає: повертається лише роздільність", () => {
    let tick: FrameRequestCallback = () => {};
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => ((tick = next), 1));
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("document", new EventTarget());
    vi.stubGlobal("cancelAnimationFrame", () => {});
    let isMoving = true;
    const steps: [number, number][] = [];
    const loop = new WorldLoop({ canSave: true, draw: () => isMoving, onScale: (scale, thrift) => { steps.push([scale, thrift]); }, onReturn: () => {} });
    let now = 0;
    const play = (seconds: number) => { for (const end = now + seconds * 1000; now < end; now += 40) tick(now); };
    play(13);
    isMoving = false;
    play(6);
    loop.stop();
    expect(steps).toEqual([[0.85, 0], [0.7, 0], [0.55, 0], [0.55, 1], [1, 1]]);
  });

  it("поки кубики запускають рушій, світ малює рідко й роздільності не втрачає", () => {
    let tick: FrameRequestCallback = () => {};
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { tick = callback; return 1; });
    vi.stubGlobal("document", new EventTarget());
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const starting = vi.spyOn(diceService, "isStarting").mockReturnValue(true);
    const draw = vi.fn(() => true);
    const onScale = vi.fn();
    const loop = new WorldLoop({ draw, onScale, onReturn: () => {} });
    let now = 1000;
    const countFrames = (seconds: number) => {
      draw.mockClear();
      for (const end = now + seconds * 1000; now < end; now += 20) tick(now);
      return draw.mock.calls.length;
    };
    expect(countFrames(8)).toBeLessThanOrEqual(32);
    expect(onScale).not.toHaveBeenCalled();
    starting.mockReturnValue(false);
    expect(countFrames(1)).toBe(50);
    loop.stop();
  });

  describe("прогрів кубиків", () => {
    const startLoop = (isMoving: () => boolean) => {
      let tick: FrameRequestCallback = () => {};
      vi.stubGlobal("matchMedia", () => ({ matches: true }));
      vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { tick = callback; return 1; });
      vi.stubGlobal("document", new EventTarget());
      vi.stubGlobal("cancelAnimationFrame", () => {});
      const isStarting = vi.spyOn(diceService, "isStarting").mockReturnValue(false);
      const warmUp = vi.spyOn(diceService, "warmUp").mockResolvedValue();
      const draw = vi.fn(isMoving);
      const loop = new WorldLoop({ draw, onScale: () => {}, onReturn: () => {} });
      let now = 1000;
      const countFrames = (seconds: number) => {
        draw.mockClear();
        for (const end = now + seconds * 1000; now < end; now += 20) tick(now);
        return draw.mock.calls.length;
      };
      return { warmUp, isStarting, loop, countFrames };
    };

    it("чекає першої тиші, йде раз і лишає світу 16 кадрів на секунду, а за чотири секунди повертає всі", () => {
      let isMoving = true;
      const { warmUp, isStarting, loop, countFrames } = startLoop(() => isMoving);
      countFrames(5);
      expect(warmUp).not.toHaveBeenCalled();
      isMoving = false;
      countFrames(1.2);
      expect(warmUp).toHaveBeenCalledTimes(1);
      isMoving = true;
      const whileWarming = countFrames(2);
      expect(whileWarming).toBeGreaterThanOrEqual(32);
      expect(whileWarming).toBeLessThanOrEqual(40);
      countFrames(2);
      expect(countFrames(1)).toBe(50);
      isStarting.mockReturnValue(true);
      expect(countFrames(4)).toBeLessThanOrEqual(16);
      isStarting.mockReturnValue(false);
      isMoving = false;
      countFrames(5);
      expect(warmUp).toHaveBeenCalledTimes(1);
      loop.stop();
    });

    it("не йде, коли гравець вимкнув анімацію кубиків", () => {
      vi.spyOn(useGameSessionStore, "getState").mockReturnValue({ ...useGameSessionStore.getState(), areDiceAnimated: false });
      const { warmUp, loop, countFrames } = startLoop(() => false);
      countFrames(5);
      expect(warmUp).not.toHaveBeenCalled();
      loop.stop();
    });
  });
});

describe("витримка", () => {
  it("згори стала: ні темний зал, ні вогонь поруч її не рухають", () => {
    expect(findExposure({ ...DAY, open: 0, glow: 1 })).toBe(findExposure(DAY));
  });

  it("у льоху згори світлішає, а під відкритим небом унизу урвища — ні", () => {
    expect(findExposure({ ...DAY, isSunken: true, open: 0 })).toBeGreaterThan(findExposure(DAY));
    expect(findExposure({ ...DAY, isSunken: true })).toBe(findExposure(DAY));
  });

  it("очі звикають до темряви вдень і до вогню вночі", () => {
    const eyes = { ...DAY, isInEyes: true };
    const night = { ...eyes, sky: { at: -14, isNight: true } };
    expect(findExposure({ ...eyes, open: 0 })).toBeGreaterThan(findExposure(eyes));
    expect(findExposure({ ...night, open: 0 })).toBe(findExposure(night));
    expect(findExposure({ ...night, glow: 0.8 })).toBeLessThan(findExposure(night));
  });

  it("переходить плавно й не перескакує мету", () => {
    const step = easeExposure(1, 2, 1 / 60);
    expect(step).toBeGreaterThan(1);
    expect(step).toBeLessThan(1.1);
    expect(easeExposure(1, 2, 10)).toBeCloseTo(2, 5);
  });
});

describe("градація за часом доби", () => {
  const outside = { isUnderground: false, daylight: 1, open: 1 };

  it("крутішає лише сонячний двір: печера й зала опівдні лишаються мʼякими", () => {
    expect(findGrade({ at: 50 }, outside)[0]).toBeGreaterThan(0.2);
    expect(findGrade({ at: 50 }, { ...outside, open: 0 })[0]).toBe(0);
    expect(findGrade({ at: 50 }, { ...outside, isUnderground: true })[0]).toBe(0);
  });

  it("смеркання переходить у ніч без стрибка", () => {
    const evening = { ...outside, daylight: 0 };
    const saturations = [6, 2, -2, -6, -14].map((at) => findGrade({ at }, evening)[1]);
    expect(saturations).toEqual([...saturations].sort((left, right) => right - left));
    expect(saturations[0]).toBeGreaterThan(saturations[4]);
    expect(saturations[2]).toBeCloseTo((saturations[0] + saturations[4]) / 2, 5);
  });

  it("при низькому сонці крутість не топить землю в тіні: сірий .15 губить менш як десяту частину", () => {
    const lowSun = findSky({ hour: 18.2, weather: "clear", isUnderground: false } as WorldSettings);
    const [crush] = findGrade(lowSun, { ...outside, daylight: 0 });
    const shade = 0.15;
    expect((crush * (shade - shade * shade * (3 - 2 * shade))) / shade).toBeLessThan(0.1);
  });

  it("уночі темне втрачає барву, а освітлене ліхтарем — ні", () => {
    const [, dim, , lit] = findGrade({ at: -14 }, { ...outside, daylight: 0 });
    expect(dim).toBeLessThan(0.8);
    expect(lit).toBeGreaterThan(1);
  });

  it("небо опівночі помітно темніше за смеркання й синіше", () => {
    const readSky = (hour: number) => {
      const sky = findSky({ hour, weather: "clear", isUnderground: false } as WorldSettings);
      const [red, green, blue] = mixTriple(sky.zenith, sky.horizon, 0.5);
      return { light: (red + green + blue) * findExposure({ sky, isUnderground: false, isInEyes: false, isSunken: false, open: 1, glow: 0 }), blueness: blue / red };
    };
    expect(readSky(23).light).toBeLessThan(readSky(18.6).light * 0.3);
    expect(readSky(23).blueness).toBeGreaterThan(readSky(18.6).blueness * 1.5);
  });
});

describe("повітря перед очима", () => {
  it("згори ділянка без пелени, з рівня очей серпанок лишається, у дощ пелена густіша", () => {
    expect(findClearAir(0.4, 0)).toBe(0);
    expect(findClearAir(20, 0)).toBeGreaterThan(20);
    expect(findClearAir(20, 1)).toBeLessThan(findClearAir(20, 0));
  });
});

it("світло вогню на камені блідіше за саме полумʼя й не рожевіє, а холодне світло кольору не втрачає", () => {
  const [red, green, blue] = findGlowTint({ color: 0xff8a3c, style: "torch" });
  const [flameRed, flameGreen, flameBlue] = hexTint(0xff8a3c);
  expect(blue).toBeLessThan(findGlowTint({ color: 0xff8a3c, style: "bare" })[2]);
  expect((red - blue) / (flameRed - flameBlue)).toBeGreaterThan(0.6);
  expect((red - blue) / (flameRed - flameBlue)).toBeLessThan(0.8);
  expect((green - blue) / (red - blue)).toBeGreaterThan((flameGreen - flameBlue) / (flameRed - flameBlue));
  expect(findGlowTint({ color: 0x5fa8ff, style: "crystal" })).toEqual(hexTint(0x5fa8ff));
});

it("печера опівночі в дощ світла так само, як ясного полудня", () => {
  const cave = (hour: number, weather: WorldSettings["weather"]) => findSky({ hour, weather, isUnderground: true } as WorldSettings);
  expect(cave(23, "rain")).toEqual(cave(12, "clear"));
});

describe("заповнення в розрізі", () => {
  const makeSky = (hour: number) => findSky({ hour, weather: "clear", isUnderground: false } as WorldSettings);

  it.each([[12, 1], [18.4, 0.1], [23, 0]])("о %s згори зал світліший, ніж очима героя", (hour, daylight) => {
    const scene = { isUnderground: false, daylight };
    expect(findDeepFill(makeSky(hour), { ...scene, isWhole: false })).toBeGreaterThan(1.5 * findDeepFill(makeSky(hour), { ...scene, isWhole: true }));
  });

  it("удень розріз світліший, бо поруч сяє двір, а очам героя цього не додають", () => {
    const fill = (daylight: number, isWhole: boolean) => findDeepFill(makeSky(12), { isUnderground: false, isWhole, daylight });
    expect(fill(1, false) / fill(0, false)).toBeCloseTo(1.8);
    expect(fill(1, true)).toBeLessThan(0.2);
  });

  it("у печері світло не залежить від погляду", () => {
    expect(findDeepFill(makeSky(12), { isUnderground: true, isWhole: false, daylight: 0 })).toBe(1);
  });
});

const makeCamera = (at: [number, number, number], to: [number, number, number]) => {
  const camera = new PerspectiveCamera(68, 1.75, 0.12, 420);
  camera.position.set(...at);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  return camera;
};
const seeAll = (from: Vector3, to: Vector3) => from.distanceTo(to);
const LAMP_VIEW = { camera: makeCamera([0, 1, 30], [0, 1, 0]), findClear: seeAll };

describe("профіль якості", () => {
  const openDevice = ({ isPhone, memory, stored = {} }: { isPhone: boolean; memory?: number; stored?: Record<string, string> }) => {
    const kept = new Map(Object.entries(stored));
    vi.stubGlobal("window", { matchMedia: () => ({ matches: isPhone }) });
    vi.stubGlobal("navigator", { deviceMemory: memory });
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  };
  afterEach(() => vi.unstubAllGlobals());

  it("«Авто» зважає на памʼять пристрою, а Safari, що про неї мовчить, лишає звичайним", () => {
    const pick = (isPhone: boolean, memory?: number) => (openDevice({ isPhone, memory }), pickWorldProfile("auto"));
    expect([pick(true), pick(true, 8), pick(true, 4), pick(false), pick(false, 4)]).toEqual(["light", "light", "economy", "high", "light"]);
  });

  it("після втраченої відеокарти «Авто» бере легший профіль, а ручний вибір це скасовує", () => {
    openDevice({ isPhone: true });
    rememberGpuLoss();
    expect([pickWorldProfile("auto"), pickWorldProfile("high")]).toEqual(["economy", "high"]);
    saveWorldQuality("auto");
    expect(pickWorldProfile("auto")).toBe("light");
    vi.stubGlobal("document", { hidden: true });
    rememberGpuLoss();
    expect(pickWorldProfile("auto")).toBe("light");
  });

  it("збережений до перейменування вибір діє далі, невідомий — «Авто»", () => {
    const read = (value: string) => (openDevice({ isPhone: false, stored: { "world3d:quality": value } }), readWorldQuality());
    expect(["high", "light", "economy", "ultra", "best"].map(read)).toEqual(["high", "light", "economy", "ultra", "auto"]);
    expect(["economy", "ultra"].map((quality) => pickStageQuality(quality as "economy" | "ultra"))).toEqual(["light", "high"]);
  });

  it("Ultra діє лише на компʼютері й лише власним вибором", () => {
    const stored = { "world3d:quality": "ultra", "world3d:tuning": JSON.stringify({ textures: "ultra", shadows: "light" }) };
    openDevice({ isPhone: true, stored });
    expect([readWorldQuality(), readWorldTuning(), pickSheetSet()]).toEqual(["auto", { shadows: "light" }, "light"]);
    openDevice({ isPhone: false, stored });
    expect([readWorldQuality(), readWorldTuning(), pickSheetSet()]).toEqual(["ultra", { textures: "ultra", shadows: "light" }, SHEET_SETS.ultra]);
    openDevice({ isPhone: false, memory: 64 });
    expect([pickWorldProfile("auto"), pickSheetSet()]).toEqual(["high", "high"]);
  });

  it("зіпсовані чи невідомі налаштування не ламають вхід", () => {
    const read = (value: string) => (openDevice({ isPhone: false, stored: { "world3d:tuning": value } }), readWorldTuning());
    expect(["{", "null", "7", "[]", JSON.stringify({ textures: "best", grass: "high", fps: 45 })].map(read)).toEqual([{}, {}, {}, {}, {}]);
    expect(read(JSON.stringify({ plants: "economy", fps: 30 }))).toEqual({ plants: "economy", fps: 30 });
    saveWorldTuning({ effects: "light" });
    expect(readWorldTuning()).toEqual({ effects: "light" });
  });

  it("окреме налаштування міняє лише свою частину профілю", () => {
    const high = findGraphics("high");
    const { grass } = findGraphics("economy");
    expect(findGraphics("high", { plants: "economy", fps: 30 })).toEqual({ ...high, grass, fps: 30 });
    expect(findGraphics("high", { textures: "light" })).toEqual({ ...high, sheets: "light" });
  });

  it("кожен наступний профіль не бідніший за попередній", () => {
    const steps = (["economy", "light", "high", "ultra"] as const).map((profile) => findGraphics(profile));
    const parts = ["sunShadow", "lamps", "spareFlames", "grass", "drops", "ratio", "pixels", "samples"] as const;
    parts.forEach((part) => expect(steps.map((step) => step[part])).toEqual(steps.map((step) => step[part]).sort((one, other) => one - other)));
  });

  it.each(Object.values(SHEET_SETS))("атлас «%s» має клітинки саме того розміру, який копіює сцена", async (sheets) => {
    const { width, height } = await sharp(`public${listSheetUrls(sheets)[0]}`).metadata();
    expect([width, height]).toEqual([SHEET_SIDES[sheets] * 4, SHEET_SIDES[sheets] * 6]);
  });
});

describe("вибір ліхтарів", () => {
  const { nodes } = buildWorldFromTemplate("salt");
  const { findClear } = buildLightVolume(nodes, EMPTY_RUNTIME, { min: new Vector3(-32, -8, -34), max: new Vector3(32, 14, 32) }, { isUnderground: true, daylight: 0 });
  const space = buildWorldSpace(nodes);
  const toMm = ({ x, y, z }: Vector3): [number, number, number] => [x * 1000, y * 1000, z * 1000];
  const see = (from: Vector3, to: Vector3) => (space.findRayHit(toMm(from), toMm(to))?.share ?? 1) * from.distanceTo(to);
  const lights = nodes.filter((node): node is LightNode => node.kind === "light");
  const STEP = 1 / 60;
  const EYES: [number, number, number] = [0.9, 1.7, 14];
  const lookAt = (yaw: number) => ({ camera: makeCamera(EYES, [EYES[0] - Math.sin(yaw), EYES[1] + 0.08, EYES[2] - Math.cos(yaw)]), findClear: see });
  const buildLamps = (count = 3) => {
    const lamps = new Lamps(count, false);
    lamps.show(nodes, EMPTY_RUNTIME);
    lamps.survey(findClear);
    return lamps;
  };
  const readShares = (lamps: Lamps) => new Map((lamps.root.children as PointLight[]).filter(({ intensity }) => intensity > 0).map(({ intensity, position }) => {
    const { id, power } = lights.find(({ at }) => Math.hypot(at[0] / 1000 - position.x, at[1] / 1000 - position.y, at[2] / 1000 - position.z) < 0.01)!;
    return [id.replace("salt-light-", ""), intensity / (power * 0.27)];
  }));
  const settle = (lamps: Lamps, view: LampView) => {
    for (let frame = 0; frame < 90; frame += 1) lamps.update(view, STEP, 0, () => 1);
    return [...readShares(lamps).keys()].sort();
  };

  it("обертання навколо місця не перераховує всі лампи разом, а стрибок в інше місце — перераховує", () => {
    const lamps = buildLamps();
    let asked = 0;
    const viewFrom = (eye: [number, number, number], aim: [number, number, number]) => ({ camera: makeCamera(eye, aim), target: new Vector3(...aim), findClear: (from: Vector3, to: Vector3) => { asked += 1; return see(from, to); } });
    const askedAt = (view: LampView) => { asked = 0; lamps.update(view, STEP, 0, () => 1); return asked; };
    settle(lamps, viewFrom([22, 10, -4], [2, 2, -4]));
    const orbit = askedAt(viewFrom([2, 10, 16], [2, 2, -4]));
    const jump = askedAt(viewFrom([42, 10, -40], [22, 2, -40]));
    expect(orbit).toBeLessThan(jump / 5);
  });

  it("світять ті, чиє світло в кадрі: не ближчий за спиною і не той, що за стіною", () => {
    const lamps = buildLamps();
    expect(settle(lamps, lookAt(0.15))).toEqual(["bridge", "hall", "lake"]);
    const south = { camera: makeCamera([2, 1.7, -4], [2 - Math.sin(3.4), 1.8, -4 - Math.cos(3.4)]), findClear: see };
    expect(settle(lamps, south)).toEqual(["hall", "lake", "stairs"]);
  });

  it("згори світять ліхтарі зали, відкритої зрізом стелі й породи", () => {
    const HERO: [number, number, number] = [10_000, 0, -4000];
    const cutaway = new Cutaway(new PartStates());
    cutaway.show(nodes, () => 0);
    const camera = makeCamera([26.4, 17.5, -4], [10, 0, -4]);
    for (let frame = 0; frame < 90; frame += 1) cutaway.update({ at: HERO, camera: camera.position, distance: 24 }, space, STEP);
    const rock = new RockCut();
    const ground = readGround(nodes);
    rock.show(nodes, true);
    rock.update(HERO, camera.position, ground, false);
    const findClear = (from: Vector3, to: Vector3) => {
      const [start, end] = [toMm(from), toMm(to)];
      const open = rock.skip(start, end, ground);
      if (open === end) return 0;
      const hit = space.findRayHit(open, end, cutaway.findTopLimit);
      return from.distanceTo(hit ? new Vector3(...hit.point).divideScalar(1000) : to);
    };
    expect(settle(buildLamps(), { camera, findClear })).toEqual(expect.arrayContaining(["hall", "lake"]));
  });

  it("нагорі таверни світять свої лампи, а не люстри зали під підлогою", () => {
    const tavern = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Таверна")!.build();
    const inside = buildWorldSpace(tavern);
    const volume = buildLightVolume(tavern, EMPTY_RUNTIME, { min: new Vector3(-10, -5, -9), max: new Vector3(10, 11, 9) }, { isUnderground: false, daylight: 1 });
    const camera = makeCamera([3.4, 15.6, 9.8], [0, 4.3, 0.5]);
    const cutaway = new Cutaway(new PartStates());
    cutaway.show(tavern, () => 0);
    for (let frame = 0; frame < 90; frame += 1) cutaway.update({ at: [0, 3710, 500], camera: camera.position, distance: 15 }, inside, STEP);
    const lamps = new Lamps(3, false);
    lamps.show(tavern, EMPTY_RUNTIME);
    lamps.survey(volume.findClear, (from, to) => inside.findRayHit(toMm(from), toMm(to))?.supportId);
    const findClearInCut = (from: Vector3, to: Vector3) => (inside.findRayHit(toMm(from), toMm(to), cutaway.findTopLimit)?.share ?? 1) * from.distanceTo(to);
    for (let frame = 0; frame < 120; frame += 1) lamps.update({ camera, findClear: findClearInCut, findTopLimit: cutaway.findTopLimit }, STEP, 0, () => 1);
    expect((lamps.root.children as PointLight[]).map(({ position }) => position.y > 3)).toEqual([true, true, true]);
  });

  it("плями на споді тонкої підлоги не видно з поверху над нею", () => {
    const camera = makeCamera([0, 9, 3], [0, 2, 0]);
    for (const thick of [200, 250, 300]) for (const height of [2500, 2650, 2800, 2950]) {
      const slab = { id: "slab", kind: "block", at: [0, height, 0], yaw: 0, size: [15_000, thick, 15_000], material: "timber", shape: "box" } as unknown as WorldNode;
      const [volume, floor] = [buildLightVolume([slab], EMPTY_RUNTIME, { min: new Vector3(-8, 0, -8), max: new Vector3(8, 6, 8) }, { isUnderground: false, daylight: 0 }), buildWorldSpace([slab])];
      const probes = probeLamp({ id: "lamp", at: new Vector3(0, 1, 0), power: 40, reach: 6 }, volume.findClear);
      const findClear = (from: Vector3, to: Vector3) => (floor.findRayHit(toMm(from), toMm(to))?.share ?? 1) * from.distanceTo(to);
      expect(probes.length).toBeGreaterThan(1);
      expect(probes.filter((probe) => rateProbe(probe, { camera, findClear }, false) > 0)).toEqual([]);
      volume.dispose();
    }
  });

  it("прохід залою таверни туди й назад міняє набір ламп не частіше, ніж раз на чотири метри", () => {
    const tavern = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Таверна")!.build();
    const inside = buildWorldSpace(tavern);
    const volume = buildLightVolume(tavern, EMPTY_RUNTIME, { min: new Vector3(-10, -5, -9), max: new Vector3(10, 11, 9) }, { isUnderground: false, daylight: 1 });
    const lamps = new Lamps(3, false);
    lamps.show(tavern, EMPTY_RUNTIME);
    lamps.survey(volume.findClear, (from, to) => inside.findRayHit(toMm(from), toMm(to))?.supportId);
    const findClearInHall = (from: Vector3, to: Vector3) => (inside.findRayHit(toMm(from), toMm(to))?.share ?? 1) * from.distanceTo(to);
    const readSet = () => (lamps.root.children as PointLight[]).map(({ position }) => position.toArray().join()).sort().join(";");
    const sets: string[] = [];
    for (let frame = -90; frame <= 800; frame += 1) {
      const way = 1 - Math.abs(Math.max(0, frame) - 400) / 400;
      const eyes: [number, number, number] = [-5 + way * 9, 1.7, 3 - way * 5];
      lamps.update({ camera: makeCamera(eyes, [eyes[0] - Math.sin(1.2), eyes[1], eyes[2] - Math.cos(1.2)]), findClear: findClearInHall }, STEP, 0, (at) => findFlameStrength(1, volume.readFlameSky(at)));
      if (frame >= 0) sets.push(readSet());
    }
    expect(sets.filter((set, index) => index && set !== sets[index - 1]).length).toBeLessThanOrEqual(5);
  });

  it("дві лампи поруч не забирають місця в далекої", () => {
    const lamps = [{ id: "люстра", x: 0, claim: 10 }, { id: "ліхтар поруч", x: 1, claim: 9 }, { id: "далека", x: 8, claim: 5 }].map(({ x, ...lamp }) => ({ ...lamp, at: new Vector3(x, 2.5, 0) }));
    const pick = (limit: number) => pickSpread(lamps, limit, ({ claim }) => claim).map(({ id }) => id);
    expect(pick(2)).toEqual(["люстра", "далека"]);
    expect(pick(9)).toHaveLength(3);
  });

  it("унизу склепу лампа схованого верхнього поверху не займає місця", () => {
    const crypt = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Склеп")!.build();
    const inside = buildWorldSpace(crypt);
    const { findClear } = buildLightVolume(crypt, EMPTY_RUNTIME, { min: new Vector3(-6, -5, -7), max: new Vector3(6, 7, 7) }, { isUnderground: false, daylight: 0 });
    const camera = makeCamera([0, 10, 5], [0, -3.6, 0]);
    const cutaway = new Cutaway(new PartStates());
    cutaway.show(crypt, () => 0);
    for (let frame = 0; frame < 90; frame += 1) cutaway.update({ at: [0, -3598, 0], camera: camera.position, distance: 14 }, inside, STEP);
    const lamps = new Lamps(3, false);
    lamps.show(crypt, EMPTY_RUNTIME);
    lamps.survey(findClear, (from, to) => inside.findRayHit(toMm(from), toMm(to))?.supportId);
    const findClearInCut = (from: Vector3, to: Vector3) => (inside.findRayHit(toMm(from), toMm(to), cutaway.findTopLimit)?.share ?? 1) * from.distanceTo(to);
    const settleIn = (view: LampView) => {
      for (let frame = 0; frame < 120; frame += 1) lamps.update(view, STEP, 0, () => 1);
      return (lamps.root.children as PointLight[]).filter(({ intensity }) => intensity > 0.01).map(({ position }) => position.y < 0);
    };
    expect(settleIn({ camera, findClear: findClearInCut })).toContain(false);
    expect(settleIn({ camera, findClear: findClearInCut, findTopLimit: cutaway.findTopLimit })).toEqual([true, true]);
  });

  it("розмір полумʼя залежить від виду лампи й предмета, у якому вона горить", () => {
    const fire = (model: string, x: number) => {
      const prop = { id: model, kind: "prop", model, at: [x, 0, 0], yaw: 0, scale: 1 } as unknown as PropNode;
      return [prop, buildPropLight(prop, `glow-${model}`)!];
    };
    const readFlames = (nodes: WorldNode[]) => {
      const lamps = new Lamps(6, false);
      lamps.show(nodes, EMPTY_RUNTIME);
      lamps.update(LAMP_VIEW, 1, 0, () => 1);
      return (lamps.root.children as PointLight[]).filter(({ intensity }) => intensity).map(({ decay }) => +(decay % 8).toFixed(4));
    };
    const [camp] = readFlames(fire("campfire", 0));
    const [hearth] = readFlames(fire("hearth", 0));
    const [candle] = readFlames(fire("candlestick", 0));
    expect(camp).toBe(2.63);
    expect(candle).toBeLessThan(hearth);
    expect(hearth).toBeLessThan(camp);
    expect(readFlames([...fire("campfire", 0), ...fire("brazier", 9000)]).sort()).toEqual([hearth, camp]);
    const readSoftness = (model: string) => {
      const lamps = new Lamps(1, true);
      lamps.show(fire(model, 0), EMPTY_RUNTIME);
      lamps.update(LAMP_VIEW, 1, 0, () => 1);
      return (lamps.root.children[0] as PointLight).shadow.radius;
    };
    expect(readSoftness("chandelier")).toBeGreaterThan(3 * readSoftness("candlestick"));
    expect(readFlames([{ ...makeLight("bare", 0), style: "bare" } as WorldNode])).toEqual([hearth]);
  });

  it("ощадність лишає найяскравіші й гасить решту плавно", () => {
    const lamps = buildLamps();
    settle(lamps, lookAt(0.15));
    const before = readShares(lamps);
    lamps.limit = 2;
    lamps.update(lookAt(0.15), STEP, 0, () => 1);
    for (const [id, share] of readShares(lamps)) expect(before.get(id)! - share).toBeLessThan(0.11);
    expect(settle(lamps, lookAt(0.15))).toHaveLength(2);
  });

  it("поворот камери не вмикає й не гасить ліхтар стрибком", () => {
    const lamps = buildLamps();
    settle(lamps, lookAt(0));
    let before = readShares(lamps);
    for (let frame = 0; frame < 720; frame += 1) {
      lamps.update(lookAt((frame / 720) * Math.PI * 2), STEP, 0, () => 1);
      const after = readShares(lamps);
      for (const id of new Set([...before.keys(), ...after.keys()])) expect(Math.abs((after.get(id) ?? 0) - (before.get(id) ?? 0)), `${id}, кадр ${frame}`).toBeLessThan(0.11);
      before = after;
    }
  });

  it("після стрибка камери в інше місце нове світло стоїть уже в першому кадрі", () => {
    const south = { camera: makeCamera([2, 1.7, -4], [2 - Math.sin(3.4), 1.8, -4 - Math.cos(3.4)]), findClear: see };
    const north = { ...lookAt(0.15), camera: makeCamera([12, 6, 20], [2, 1, 0]) };
    const lamps = buildLamps();
    settle(lamps, north);
    lamps.update(south, STEP, 0, () => 1);
    const [first, fresh] = [readShares(lamps), buildLamps()];
    expect([...first.keys()].sort()).toEqual(settle(fresh, south));
    for (const [id, share] of readShares(fresh)) expect(first.get(id), id).toBeCloseTo(share);
  });

  it("хитання погляду на два градуси не міняє набору", () => {
    const findIds = (lamps: Lamps) => [...readShares(lamps).keys()].sort().join();
    const degree = Math.PI / 180;
    for (const edge of [39, 57, 101, 255, 317, 351]) {
      const lamps = buildLamps();
      const sway = (frame: number) => lamps.update(lookAt((edge + 2 * Math.sin((frame / 60) * Math.PI * 2)) * degree), STEP, 0, () => 1);
      for (let frame = 0; frame < 60; frame += 1) sway(frame);
      const settled = findIds(lamps);
      for (let frame = 60; frame < 180; frame += 1) {
        sway(frame);
        expect(findIds(lamps), `${edge}°, кадр ${frame}`).toBe(settled);
      }
    }
  });

  it("промені до плям розкладено на кадри, коло завершується за пів секунди", () => {
    const lamps = buildLamps();
    const rays: number[] = [];
    let count = 0;
    const camera = makeCamera([8.4, 33.7, 19.9], [0, 0, 0]);
    const view = { camera, findClear: () => { count += 1; return Infinity; } };
    for (let frame = 0; frame < 31; frame += 1) {
      count = 0;
      lamps.update(view, STEP, 0, () => 1);
      rays.push(count);
    }
    const [all, ...rest] = rays;
    expect(all).toBeGreaterThan(200);
    expect(Math.max(...rest)).toBeLessThanOrEqual(Math.ceil(all / 20));
    expect(rest.reduce((sum, value) => sum + value)).toBeGreaterThanOrEqual(all);
  });

  it("за краєм кадру ввімкнений ліхтар лишається, а новий ще не загоряється", () => {
    const camera = makeCamera([0, 1, 8], [0, 1, 0]);
    const putSpot = (at: Vector3) => ({ at, open: at, worth: 1, holder: "lamp" });
    const findWorths = (edge: number) => [false, true].map((isHeld) => rateProbe(putSpot(new Vector3(edge, 0, 0.5).unproject(camera)), { camera, findClear: seeAll }, isHeld));
    const [fresh, held] = findWorths(1.9);
    expect(fresh).toBe(0);
    expect(held).toBeGreaterThan(0);
    expect(findWorths(2.2)).toEqual([0, 0]);
  });

  it("на межі двох ліхтарів вибір не стрибає туди й назад", () => {
    const lamps = new Lamps(1, false);
    lamps.show([makeLight("a", -2000), makeLight("b", 2000)], EMPTY_RUNTIME);
    const seen = Array.from({ length: 40 }, (_, turn) => {
      const side = turn % 2 ? 0.3 : -0.3;
      for (let frame = 0; frame < 60; frame += 1) lamps.update({ camera: makeCamera([side, 1, 8], [side, 1, 0]), findClear: seeAll }, STEP, 0, () => 1);
      return (lamps.root.children[0] as PointLight).position.x;
    });
    expect(new Set(seen).size).toBe(1);
  });
});

describe("спад світла біля вогню", () => {
  const [, falloff] = ShaderChunk.lights_pars_begin.match(/distanceFalloff = 1\.0 \/ max\( (.+), 0\.01 \);/) ?? [];
  const findLight = (meters: number, flame = 2.63) => 1 / (new Function("pow", "pow4", "mod", "lightDistance", "decayExponent", `return ${falloff};`) as (...args: unknown[]) => number)(Math.pow, (value: number) => value ** 4, (value: number, size: number) => value % size, meters, flame);

  it("обличчя впритул до вогню освітлене майже так само, як за крок від нього", () => {
    expect(findLight(0) / findLight(1.2)).toBeLessThan(1.05);
  });

  it("далі двох метрів вогонь світить як звичайна лампа, і сцени не темніші, ніж їх налаштовано", () => {
    for (const meters of [2, 3, 5, 9]) expect(findLight(meters)).toBeGreaterThan(0.999 * (meters * meters + 4) ** -0.675);
    expect(findLight(9) * 9 ** 1.35).toBeCloseTo(1, 1);
  });

  it("номер шару стін у decay не міняє спаду світла", () => {
    for (const layer of [1, 2]) expect(findLight(3, 2.63 + layer * 8)).toBeCloseTo(findLight(3), 6);
  });
});

describe("тіні ліхтарів", () => {
  it("за кадр перемальовується один ліхтар, і черга доходить до всіх поруч", () => {
    const lamps = new Lamps(3, true);
    lamps.show([makeLight("a", 0), makeLight("b", 1000), makeLight("c", 60_000)], EMPTY_RUNTIME);
    const lights = lamps.root.children as unknown as { shadow: { needsUpdate: boolean }; position: Vector3 }[];
    const drawFrame = () => {
      lamps.update(LAMP_VIEW, 0.016, 0, () => 1);
      const drawn = lights.filter(({ shadow }) => shadow.needsUpdate).map(({ position }) => position.x);
      lights.forEach(({ shadow }) => { shadow.needsUpdate = false; });
      return drawn;
    };
    expect([drawFrame(), drawFrame(), drawFrame(), drawFrame()].map((drawn) => drawn.length)).toEqual([1, 1, 1, 0]);
    lamps.refreshShadows(new Vector3());
    expect([...drawFrame(), ...drawFrame(), ...drawFrame()].sort()).toEqual([0, 1]);
  });

  const body = { radius: 0.3, figure: { height: 1.8 } };

  it("жодна частина тіла не лишається на боці карти, який не перемалюють", () => {
    const lamp = { at: new Vector3(0, 2, 0), reach: 6 };
    const steps = Array.from({ length: 33 }, (_, step) => step / 2 - 8);
    const missed = steps.flatMap((x) => steps.flatMap((z) => [-3, 0, 1.5, 3].flatMap((y) => {
      const sides = findTouchedSides(lamp, new Vector3(x, y, z), body);
      return [-1, 0, 1].flatMap((right) => [0, 0.5, 1].flatMap((up) => [-1, 0, 1].flatMap((ahead) => {
        const away = [x + right, y + up * 1.8 - 2, z + ahead];
        const axis = away.map(Math.abs).indexOf(Math.max(...away.map(Math.abs)));
        const isMissed = Math.hypot(...away) < lamp.reach && !(sides & (1 << (axis * 2 + (away[axis] < 0 ? 1 : 0))));
        return isMissed ? [[x, y, z]] : [];
      })));
    })));
    expect(missed).toEqual([]);
  });

  it.each([
    ["збоку — цей бік і підлога", [3, 0, 0], 0b001001],
    ["навскоси — два боки й підлога", [3, 0, -3], 0b101001],
    ["під самим вогнем — усі", [0, 0, 0], 0b111111],
    ["куди вогонь не дістає — жодного", [9, 0, 0], 0],
  ])("боки карти для того, хто %s", (_, spot, sides) => {
    expect(findTouchedSides({ at: new Vector3(0, 2, 0), reach: 6 }, new Vector3(...(spot as [number, number, number])), body)).toBe(sides);
  });

  it("хто йде, перемальовує лише свої боки; решту three не чистить і не малює, а ненамальоване чекає", () => {
    const lamps = new Lamps(1, true);
    lamps.show([makeLight("a", 0)], EMPTY_RUNTIME);
    const { shadow } = lamps.root.children[0] as PointLight;
    const box = new Box3(new Vector3(-9, -9, -9), new Vector3(9, 9, 9));
    const drawFrame = ({ isLost = false } = {}) => {
      lamps.update(LAMP_VIEW, 0.016, 0, () => 1);
      if (isLost || !shadow.needsUpdate) return [];
      shadow.needsUpdate = false;
      return [0, 1, 2, 3, 4, 5].filter((side) => {
        const { getCamera, getFrustum } = shadow as unknown as { getCamera: (side: number) => PerspectiveCamera; getFrustum: (side: number) => Frustum };
        const camera = getCamera(side);
        const isCleared = !shadow.map!.scissorTest && shadow.map!.scissor.z === 512;
        if (isCleared) getFrustum(side).setFromProjectionMatrix(camera.projectionMatrix);
        expect(getFrustum(side).intersectsBox(box)).toBe(isCleared);
        return isCleared;
      });
    };
    expect(drawFrame()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(drawFrame()).toEqual([]);
    lamps.refreshAround(new Vector3(3, -1, 0), body);
    expect(drawFrame()).toEqual([0, 3]);
    lamps.refreshAround(new Vector3(3, -1, 0), body);
    drawFrame({ isLost: true });
    lamps.refreshAround(new Vector3(-3, -1, 0), body);
    expect(drawFrame()).toEqual([0, 1, 3]);
    lamps.refreshAround(new Vector3(60, 0, 0), body);
    expect(drawFrame()).toEqual([]);
  });
});

describe("карти тіней", () => {
  it("ліхтар без вогню не має карти: ненамальована карта ламає кожен виклик малювання", () => {
    const lamps = new Lamps(6, true);
    lamps.show([makeLight("a", 0)], EMPTY_RUNTIME);
    for (let frame = 0; frame < 12; frame += 1) lamps.update(LAMP_VIEW, 0.016, 0, () => 1);
    const maps = lamps.root.children.map((light) => (light as PointLight).shadow.map);
    expect(maps.filter(Boolean)).toHaveLength(1);
  });
});

describe("світло в точці", () => {
  it("над схилом вальмового даху видно небо аж до скосу", () => {
    const roof = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [12000, 5000, 12000], material: "thatch", shape: "hip" } as WorldNode;
    const volume = buildLightVolume([roof], EMPTY_RUNTIME, { min: new Vector3(-10, 0, -10), max: new Vector3(10, 9, 10) }, { isUnderground: false, daylight: 1 });
    expect(Math.min(...[-4.5, 4.5].flatMap((side) => [volume.readSky(side, 7.6, 0), volume.readSky(0, 7.6, side)]))).toBeGreaterThan(0.9);
    expect(volume.readSky(0, 3.4, 0)).toBeLessThan(0.7);
    volume.dispose();
  });

  it("біля вогню яскравіше, поза сіткою — нічого", () => {
    const bounds = { min: new Vector3(-8, 0, -8), max: new Vector3(8, 4, 8) };
    const volume = buildLightVolume([makeLight("a", 0)], EMPTY_RUNTIME, bounds, { isUnderground: false, daylight: 0 });
    expect(volume.readGlow(0, 1, 0)).toBeGreaterThan(volume.readGlow(3, 1, 0));
    expect(volume.readGlow(999, 1, 0)).toBe(0);
    volume.dispose();
  });

  const wall = { id: "wall", kind: "wall", at: [2000, 0, 0], yaw: 90, size: [8000, 3000, 400], material: "stone", openings: [], trim: "none" } as unknown as WorldNode;
  const buildRoom = (nodes: WorldNode[]) => buildLightVolume(nodes, EMPTY_RUNTIME, { min: new Vector3(-8, 0, -8), max: new Vector3(8, 4, 8) }, { isUnderground: false, daylight: 0 });
  const readHidden = ({ occlusion, min }: LightVolume, x: number, y: number, z: number) => readTexel(occlusion, min, [x, y, z], 1) / 255;

  it("без тіней ліхтар не світить крізь стіну, а поруч і над нею — світить", () => {
    const volume = buildRoom([makeLight("a", 0), wall]);
    expect(readHidden(volume, 4, 1, 0)).toBeGreaterThan(0.95);
    expect(readHidden(volume, 0.8, 1, 1)).toBe(0);
    expect(readHidden(volume, -4, 1, 0)).toBe(0);
    volume.dispose();
  });

  it("тонка стіна навскіс теж заступає ліхтар", () => {
    for (const shift of [0, 100, 200, 300, 400]) {
      const volume = buildRoom([makeLight("a", 0), { ...wall, at: [2000 + shift, 0, 0], yaw: 45, size: [12_000, 3000, 200] } as WorldNode]);
      expect(readHidden(volume, 4.3, 1, 0)).toBeGreaterThan(0.95);
      volume.dispose();
    }
  });

  it("колесо млина не заступає світла, а статуя заступає", () => {
    const countSolid = (model: string) => buildGrid([{ id: "prop", kind: "prop", at: [0, 0, 0], yaw: 0, model, scale: 1 } as unknown as WorldNode], EMPTY_RUNTIME, { min: new Vector3(-8, 0, -8), max: new Vector3(8, 6, 8) }).solid.filter(Boolean).length;
    expect(countSolid("millWheel")).toBe(0);
    expect(countSolid("statue")).toBeGreaterThan(0);
  });

  it("стовп, на якому стоїть смолоскип, не кидає темної плями", () => {
    const post = { id: "post", kind: "block", at: [250, -1000, 250], yaw: 12, size: [150, 1950, 150], material: "timber", shape: "box" } as unknown as WorldNode;
    const volume = buildRoom([{ ...makeLight("a", 250), at: [250, 1200, 250] } as WorldNode, post]);
    expect(volume.occlusion.image.data!.some((value, index) => index % 4 && value > 0)).toBe(false);
    volume.dispose();
  });

  it("ліхтарі по різні боки стіни світять лише кожен у своїй кімнаті", () => {
    const lights = [makeLight("a", 0), makeLight("b", 4000)] as LightNode[];
    const volume = buildRoom([...lights, wall]);
    const layers = pickWallLayers(lights);
    const readOwn = (id: string, x: number) => readTexel(volume.occlusion, volume.min, [x, 1, 1], layers.get(id)! + 1) / 255;
    expect([readOwn("a", 0), readOwn("b", 4)]).toEqual([0, 0]);
    expect(Math.min(readOwn("a", 4), readOwn("b", 0))).toBeGreaterThan(0.95);
    volume.dispose();
  });

  it("шар лампи їде в decay поряд із розміром полумʼя, а з власною тінню лишає обʼєм осторонь", () => {
    const lights = [makeLight("a", 0), makeLight("b", 4000)] as LightNode[];
    const readLayers = (hasShadows: boolean) => {
      const lamps = new Lamps(2, hasShadows);
      lamps.show(lights, EMPTY_RUNTIME);
      lamps.update(LAMP_VIEW, 1, 0, () => 1);
      const found = lamps.root.children.map((light) => Math.floor((light as PointLight).decay / 8)).sort();
      lamps.dispose();
      return found;
    };
    expect(readLayers(false)).toEqual([0, 1]);
    expect(readLayers(true)).toEqual([3, 3]);
    expect(HIDE_LAMPS).toContain(`lamp.decay<${3 * 8}.?`);
  });

  it("смолоскип у клітинці стіни світить лише зі свого боку", () => {
    const volume = buildRoom([makeLight("a", 1600), { ...wall, at: [1750, 0, 0] } as WorldNode]);
    expect(readHidden(volume, 0.2, 1, 0)).toBeLessThan(0.05);
    expect(readHidden(volume, 4, 1, 0)).toBeGreaterThan(0.95);
    expect(volume.readGlow(0.2, 1, 0)).toBeGreaterThan(3 * volume.readGlow(3.8, 1, 0));
    volume.dispose();
  });

  it.each(["mill", "salt"] as const)("%s: заступлене світло те саме, що й за повним проходом кожного променя", (template) => {
    const { nodes } = buildWorldFromTemplate(template);
    const lamps = nodes.filter((node): node is LightNode => node.kind === "light").slice(0, 3);
    for (const lamp of lamps) {
      const at = new Vector3(...lamp.at).divideScalar(1000);
      const grid = buildGrid(nodes, EMPTY_RUNTIME, { min: at.clone().subScalar(9), max: at.clone().addScalar(9) });
      const hidden = [...findHiddenLight(grid, [lamp], new Map())[0].entries()].filter(([, share]) => share).map(([index]) => index);
      expect(hidden.length).toBeGreaterThan(100);
      expect(hidden).toEqual(walkEveryRay(grid, findFlameCell(grid, lamp)!, (lamp.reach / 500) * LAMP_SPREAD));
    }
  });

  it.each([[[1, 1, 1], [3, 3, 3]], [[3, 1, 1], [4, 3, 3]], [[1, 3, 1], [3, 4, 3]], [[1, 1, 3], [3, 3, 4]]])("промінь із %j навскіс між шістьма стінами доходить до кутової клітинки крізь щілину %j", (flame, gap) => {
    const grid: Grid = { nx: 8, ny: 8, nz: 8, min: new Vector3(), solid: new Uint8Array(512) };
    const corner = [3, 4].flatMap((x) => [3, 4].flatMap((y) => [3, 4].map((z) => [x, y, z]))).filter((cell) => cell.join() !== "4,4,4" && cell.join() !== gap.join());
    for (const [x, y, z] of corner) grid.solid[(z * 8 + y) * 8 + x] = 1;
    const lamp = { ...makeLight("a", 0), at: flame.map((cell) => cell * 500 + 250) } as LightNode;
    const hidden = [...findHiddenLight(grid, [lamp], new Map())[0].entries()].filter(([, share]) => share).map(([index]) => index);
    expect(hidden).toEqual(walkEveryRay(grid, flame as [number, number, number], (lamp.reach / 500) * LAMP_SPREAD));
    expect(hidden).not.toContain((4 * 8 + 4) * 8 + 4);
  });

  it("із погребу світло не проходить у ґрунт за муром", () => {
    const cellar = [
      ...buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [1, 1], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "grass" }),
      { id: "cut", kind: "cut", at: [0, -3000, 0], yaw: 0, size: [6000, 3500, 6000] },
      { ...wall, at: [3000, -3000, 0], size: [6000, 3000, 400] },
      { ...makeLight("a", 0), at: [1500, -1500, 0] },
    ] as WorldNode[];
    const volume = buildLightVolume(cellar, EMPTY_RUNTIME, { min: new Vector3(-8, -4, -8), max: new Vector3(8, 4, 8) }, { isUnderground: false, daylight: 0 });
    expect(readHidden(volume, 0, -1.5, 0)).toBe(0);
    for (const x of [3.8, 4.3, 5.3]) expect(readHidden(volume, x, -1.5, 0)).toBeGreaterThan(0.95);
    volume.dispose();
  });

  it("горно просто неба вдень не сперечається з сонцем, хоч полумʼя стоїть у його цеглі", () => {
    const forge = { id: "forge", kind: "prop", model: "forge", at: [250, 0, 250], yaw: 0, scale: 1 } as unknown as PropNode;
    const lamp = buildPropLight(forge, "glow")!;
    const flame = new Vector3(...lamp.at).divideScalar(1000);
    const volume = buildRoom([forge, lamp]);
    expect(volume.readSky(flame.x, flame.y, flame.z)).toBe(0);
    expect(volume.readFlameSky(flame)).toBe(1);
    expect(findFlameStrength(1, volume.readFlameSky(flame))).toBeCloseTo(0.03);
    volume.dispose();
  });

  it("горно в кузні й опівдні лишається головним світлом кімнати, а вночі світить на повну", () => {
    const smithy = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Кузня")!.build();
    const forge = smithy.find((node) => node.kind === "light" && node.style === "hearth")!;
    const volume = buildLightVolume(smithy, EMPTY_RUNTIME, { min: new Vector3(-10, -2, -10), max: new Vector3(10, 9, 10) }, { isUnderground: false, daylight: 1 });
    const open = volume.readFlameSky(new Vector3(...forge.at).divideScalar(1000));
    expect(open).toBeGreaterThan(0.2);
    expect(findFlameStrength(1, open)).toBeGreaterThan(0.39);
    expect(findFlameStrength(1, open)).toBeLessThan(0.43);
    expect(findFlameStrength(0, open)).toBe(1);
    volume.dispose();
  });

  it("смолоскип у клітинці стіни світить від неї, а не гасне в ній", () => {
    const volume = buildRoom([wall]);
    const [x, y, z] = wall.at.map((value) => value / 1000);
    expect(volume.findClear(new Vector3(x, y + 1, z), new Vector3(x + 3, y + 1, z))).toBe(3);
    expect(volume.findClear(new Vector3(x - 2, y + 1, z), new Vector3(x + 2, y + 1, z))).toBeLessThan(2);
    volume.dispose();
  });
});

describe("печера під склепінням", () => {
  it("стеля не затемнює підлогу: під нею хіба трохи світліше від відлуння", () => {
    const vault = { id: "vault", kind: "block", at: [0, 5000, 0], yaw: 0, size: [16_000, 1000, 16_000], material: "stone", shape: "box" } as unknown as WorldNode;
    const bounds = { min: new Vector3(-8, 0, -8), max: new Vector3(8, 7, 8) };
    const readRow = (nodes: WorldNode[]) => {
      const { light, min } = buildLightVolume(nodes, EMPTY_RUNTIME, bounds, { isUnderground: true, daylight: 0 });
      return [0, 3].map((channel) => [1, 3, 5].map((x) => readTexel(light, min, [x, 0.6, 0], channel)));
    };
    const [lamp, sky] = readRow([makeLight("a", 0)]);
    expect(Math.min(...lamp)).toBeGreaterThan(0);
    expect(sky).toEqual([0, 0, 0]);
    const [covered, coveredSky] = readRow([makeLight("a", 0), vault]);
    expect(coveredSky).toEqual(sky);
    for (const [spot, value] of covered.entries()) {
      expect(value).toBeGreaterThanOrEqual(lamp[spot]);
      expect(value - lamp[spot]).toBeLessThan(8);
    }
  });

  const cave = { min: new Vector3(-8, 0, -8), max: new Vector3(8, 9, 8) };
  const buildCave = (nodes: WorldNode[]) => buildLightVolume(nodes, EMPTY_RUNTIME, cave, { isUnderground: true, daylight: 0 });

  it("намальована стеля світла по всій ширині, а над нею темно", () => {
    const vault = { id: "vault", kind: "roof", shape: "vault", at: [0, 2500, 0], yaw: 30, size: [14_000, 3000, 14_000], thickness: 300, material: "stone" } as unknown as RoofNode;
    const { findCeiling } = readShape(vault);
    const volume = buildCave([{ ...makeLight("a", 0), reach: 20_000 } as WorldNode, vault]);
    const spots = [-6, -4, -2, 0, 2, 4, 6].flatMap((x) => [-6, -3, 0, 3, 6].map((z) => ({ x, z }))).filter(({ x, z }) => Math.hypot(x, z) < 6.5);
    for (const { x, z } of spots) {
      const at = rotateFlat(x, z, vault.yaw);
      const ceiling = 2.5 + findCeiling(x, z);
      expect(volume.readGlow(at.x, ceiling - 0.55, at.z)).toBeGreaterThan(0);
      expect(volume.readGlow(at.x, ceiling + 0.8, at.z)).toBe(0);
    }
    volume.dispose();
  });

  it("світло впритул до яскравого вогню лишається його кольору, а не зеленіє", () => {
    const { light, dispose } = buildCave([{ ...makeLight("a", 0), power: 400 } as WorldNode]);
    const cells = light.image.data as Uint8Array;
    const tones = Array.from({ length: cells.length / 4 }, (_, index) => cells.subarray(index * 4, index * 4 + 3)).filter(([red]) => red > 200);
    expect(tones.some(([red]) => red === 255)).toBe(true);
    const greens = tones.map(([red, green]) => (green / red) ** 2);
    expect(Math.max(...greens) - Math.min(...greens)).toBeLessThan(0.02);
    dispose();
  });
});

describe("світло для постатей", () => {
  it("на екрані однакове за будь-якої витримки, а очима героя значно слабше", () => {
    expect(findHeroFill(2, false) * 2).toBeCloseTo(findHeroFill(1.15, false) * 1.15);
    expect(findHeroFill(2, true)).toBeLessThan(findHeroFill(2, false) / 2);
  });
});

it("сцена відкривається лише там, де шістнадцятибітний кадр не вийде чорним", () => {
  const canOpenWith = (...names: string[]) => canPaintFrame({ has: (name) => names.includes(name) });
  expect(canOpenWith("EXT_color_buffer_float")).toBe(true);
  expect(canOpenWith("EXT_color_buffer_half_float")).toBe(true);
  expect(canOpenWith("OES_texture_float_linear")).toBe(false);
});

it("кадр упаковано лише там, де відеокарта такий формат малює", () => {
  const pickWith = (name: string) => pickFrameFormat({ has: (other) => other === name });
  expect(pickWith("EXT_color_buffer_float")).toEqual({ format: RGBFormat, type: UnsignedInt101111Type });
  expect(pickWith("EXT_color_buffer_half_float")).toEqual({ format: RGBAFormat, type: HalfFloatType });
});

it("квартал віддає вершини відеокарті, а двері й правка стіни збирають його знову", () => {
  const wall = buildWorldFromTemplate("mill").nodes.find((node): node is WallNode => node.kind === "wall" && node.openings.some(({ kind }) => kind === "door"))!;
  const door = buildOpeningKey(wall.id, wall.openings.find(({ kind }) => kind === "door")!.id);
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
  const findChunk = () => (world.root.children.find((item) => item instanceof Mesh && item.matrixAutoUpdate) as Mesh).geometry;
  const listBuffers = () => [...Object.values(findChunk().attributes) as BufferAttribute[], findChunk().getIndex()!];
  const listSizes = () => listBuffers().map(({ array }) => array.length);
  const upload = () => listBuffers().forEach((attribute) => attribute.onUploadCallback());

  const neighbour: WallNode = { ...wall, id: "neighbour", openings: [], at: [wall.at[0], wall.at[1] + wall.size[1], wall.at[2]] };
  world.show([wall, neighbour], EMPTY_RUNTIME);
  const closed = findChunk().getAttribute("position").array.slice();
  const edits: [WallNode, "open" | "closed"][] = [[wall, "open"], [wall, "closed"], [{ ...wall, size: [wall.size[0] + 1000, wall.size[1], wall.size[2]] }, "closed"]];
  for (const [node, state] of edits) {
    const before = findChunk();
    upload();
    expect(listSizes()).toEqual([0, 0, 0, 0, 0, 0]);
    expect(before.getAttribute("position").count).toBeGreaterThan(0);
    expect(before.getIndex()!.count).toBeGreaterThan(before.getAttribute("position").count);
    expect(before.boundingSphere!.radius).toBeGreaterThan(1);
    world.show([node, neighbour], { ...EMPTY_RUNTIME, openings: { [door]: state } });
    expect(findChunk()).not.toBe(before);
    expect(Math.min(...listSizes())).toBeGreaterThan(0);
    if (node === wall && state === "closed") expect(findChunk().getAttribute("position").array).toEqual(closed);
  }
  world.dispose();
});
