import { Vector3 } from "three";
import { findAudioContext } from "@/lib/components/game/play-roll-chime";
import { decodeSound, findAmbientUrl } from "@/lib/components/game/scene-sounds";
import type { AmbientSoundKey, OwnSoundKey } from "@/rules/game-atmosphere";
import { CLIPS, CLIPS_FILE, LOOP_LAP, LOOPS, type ClipName, type LoopName } from "./sound-catalog";
import { findGain, SOUND_BUSES, useSoundLevels, type SoundBus } from "./sound-levels";

const FOLDER = "/world3d/sounds/";
/// Фон зони — запис сцени на хвилину: моно й рідша частота займають 8 МБ замість 20.
/// shortcut: свій довгий трек розкодовується цілком (5 хвилин ≈ 40 МБ); стримити через <audio>, якщо телефони почнуть перезавантажувати вкладку.
const ZONE_RATE = 32_000;
const NEAR_METERS = 5;
const FADE_SECONDS = 0.2;
const GLIDE_SECONDS = 0.25;
const CANCEL_FADE = 0.06;
const PITCH_SPREAD = 0.04;
const ECHO_SECONDS = 1.1;
/// Кроки замовкають першими: заклинання й удари важливіші за них.
const MOST_VOICES: Record<SoundBus, number> = { ambience: 24, combat: 24, magic: 24, steps: 12 };
/// Та сама дія могла прийти і з журналу, і з кімнати.
const REPEAT_SECONDS = 0.04;
const REPEAT_METERS = 0.3;
const SCALE_GAP_SECONDS = 0.8;
const THUD_SECONDS = 0.22;
const THUD_GAP_SECONDS = 0.12;
/// Файл, що не дійшов, просимо знову, а не мовчимо до кінця сеансу.
const RETRY_SECONDS = 20;
/// Кліпи зведено з запасом на кілька голосів разом; стискач тримає вершину.
const MAKEUP = 2.4;

export type VoiceProps = { bus: SoundBus; at: Vector3 | null; gain: number; delay: number };
/// Кліпи лишаються між відвідинами: повторний вхід звучить одразу. Петлі довші, їх береже кеш браузера.
let readyClips: AudioBuffer | null = null;
/// Одна петля на звук: сусідні зони з тим самим записом не множать голосів.
export type AmbienceName = LoopName | `zone-${AmbientSoundKey | OwnSoundKey}`;
type Loop = { source: AudioBufferSourceNode; gain: GainNode; panner: PannerNode };

/// Увесь граф звуку світу: клацання йдуть із одного файлу, петлі — по одній на назву. Нічого не вантажить до першого жесту й до begin().
export class SoundMixer {
  private readonly out: GainNode;
  private readonly squeeze: DynamicsCompressorNode;
  private readonly buses: Record<SoundBus, GainNode>;
  private readonly echo: GainNode;
  private readonly room: ConvolverNode;
  private readonly voices = new Set<AudioBufferSourceNode>();
  private readonly loops = new Map<AmbienceName, Loop | null>();
  private readonly retryAt = new Map<AmbienceName, number>();
  private readonly lastTakes = new Map<ClipName, number>();
  private readonly recent = new Map<ClipName, { startAt: number; at: Vector3 }>();
  private readonly off = new AbortController();
  private readonly offLevels: () => void;
  private clips = readyClips;
  private hasAskedClips = false;
  private hasBegun = false;
  private canLoop = false;
  private echoShare = 0;
  private thud: AudioBuffer | null = null;
  private thudAt = -Infinity;

  static open(): SoundMixer | null {
    const audio = findAudioContext();
    return audio && new SoundMixer(audio);
  }

  private constructor(private readonly audio: AudioContext) {
    this.squeeze = new DynamicsCompressorNode(audio, { threshold: -14, ratio: 4, attack: 0.004, release: 0.18 });
    this.out = new GainNode(audio, { gain: 0 });
    this.out.connect(this.squeeze).connect(audio.destination);
    this.room = new ConvolverNode(audio, { buffer: buildRoomEcho(audio) });
    this.echo = new GainNode(audio, { gain: 0 });
    this.echo.connect(this.room).connect(this.out);
    this.buses = Object.fromEntries(SOUND_BUSES.map((name) => [name, this.openBus(name)])) as Record<SoundBus, GainNode>;
    this.offLevels = useSoundLevels.subscribe(this.applyLevels);
    audio.addEventListener("statechange", this.applyLevels, { signal: this.off.signal });
    document.addEventListener("visibilitychange", this.applyLevels, { signal: this.off.signal });
    this.applyLevels();
  }

  /// Є жест, звук увімкнено, вкладку видно.
  get isAudible() {
    const { isOn, levels } = useSoundLevels.getState();
    return this.audio.state === "running" && isOn && levels.overall > 0 && !document.hidden && !this.off.signal.aborted;
  }

  /// Перший керований кадр уже на екрані: тепер звук не забирає в нього мережу. Спершу кліпи, тоді петлі.
  begin() {
    if (this.hasBegun) return;
    this.hasBegun = true;
    this.applyLevels();
  }

  /// Повертає скасування саме цього голосу.
  playClip(name: ClipName, props: VoiceProps): () => void {
    const { bus, at, delay } = props;
    if (!this.isAudible || this.voices.size >= MOST_VOICES[bus]) return keepSilent;
    if (!this.clips) return this.hasBegun && bus !== "steps" ? this.playWhenDue(name, props) : keepSilent;
    const startAt = this.audio.currentTime + delay;
    const take = this.chooseTake(name, startAt);
    if (this.hasJustPlayed(name, at, startAt)) return keepSilent;
    this.lastTakes.set(name, take);
    const [offset, seconds] = CLIPS[name][take];
    const source = new AudioBufferSourceNode(this.audio, { buffer: this.clips, playbackRate: name === "missile-note" ? 1 : 1 + (Math.random() * 2 - 1) * PITCH_SPREAD });
    const cancel = this.startVoice(source, props, () => source.start(startAt, offset, seconds));
    return () => {
      if (this.voices.has(source) && this.recent.get(name)?.startAt === startAt) this.recent.delete(name);
      cancel();
    };
  }

  listLoopNames(): AmbienceName[] {
    return [...this.loops.keys()];
  }

  /// gain 0 чи null — петля тихне й зникає.
  setLoop(name: AmbienceName, wanted: { gain: number; at: Vector3 | null } | null) {
    const gain = this.isAudible && this.canLoop ? (wanted?.gain ?? 0) : 0;
    const loop = this.loops.get(name);
    if (gain < 0.005) {
      if (loop) this.dropLoop(name, loop);
      return;
    }
    if (loop === undefined) return this.openLoop(name);
    if (!loop) return;
    glide(this.audio, loop.gain.gain, gain);
    movePanner(this.audio, loop.panner, wanted?.at ?? null);
  }

  setListener(at: Vector3, yaw: number) {
    const { listener } = this.audio;
    const [x, y, z] = [at.x, at.y + 1.5, at.z];
    if (!listener.positionX) {
      listener.setPosition(x, y, z);
      listener.setOrientation(-Math.sin(yaw), 0, -Math.cos(yaw), 0, 1, 0);
      return;
    }
    const now = this.audio.currentTime;
    listener.positionX.setTargetAtTime(x, now, 0.05);
    listener.positionY.setTargetAtTime(y, now, 0.05);
    listener.positionZ.setTargetAtTime(z, now, 0.05);
    listener.forwardX.setTargetAtTime(-Math.sin(yaw), now, 0.05);
    listener.forwardZ.setTargetAtTime(-Math.cos(yaw), now, 0.05);
  }

  setEcho(share: number) {
    if (share === this.echoShare) return;
    this.echoShare = share;
    glide(this.audio, this.echo.gain, share);
  }

  dispose() {
    this.off.abort();
    this.offLevels();
    this.out.gain.cancelScheduledValues(this.audio.currentTime);
    this.out.gain.setTargetAtTime(0, this.audio.currentTime, FADE_SECONDS / 4);
    const stopAt = this.audio.currentTime + FADE_SECONDS;
    for (const source of this.voices) source.stop(stopAt);
    for (const [name, loop] of this.loops) if (loop) this.dropLoop(name, loop);
    this.loops.clear();
    this.clips = null;
    setTimeout(() => [this.out, this.squeeze, this.echo, this.room, ...Object.values(this.buses)].forEach((node) => node.disconnect()), FADE_SECONDS * 1000 + 100);
  }

  /// Кліпи ще в дорозі: у мить удару звучить справжній запис, якщо встиг, інакше глухий удар, щоб бій не був німим.
  private playWhenDue(name: ClipName, props: VoiceProps) {
    let cancel: () => void = keepSilent;
    const timer = setTimeout(() => {
      const due = { ...props, delay: 0 };
      cancel = this.clips ? this.playClip(name, due) : this.playThud(due);
    }, props.delay * 1000);
    return () => {
      clearTimeout(timer);
      cancel();
    };
  }

  private playThud(props: VoiceProps) {
    const now = this.audio.currentTime;
    if (!this.isAudible || now - this.thudAt < THUD_GAP_SECONDS) return keepSilent;
    this.thudAt = now;
    this.thud ??= buildThud(this.audio);
    const source = new AudioBufferSourceNode(this.audio, { buffer: this.thud });
    return this.startVoice(source, props, () => source.start(now));
  }

  private startVoice(source: AudioBufferSourceNode, { bus, at, gain }: VoiceProps, start: () => void) {
    const level = new GainNode(this.audio, { gain });
    const tail = at ? this.openPanner(at) : level;
    source.connect(level);
    if (tail !== level) level.connect(tail);
    tail.connect(this.buses[bus]);
    source.onended = () => {
      this.voices.delete(source);
      [source, level, tail].forEach((node) => node.disconnect());
    };
    this.voices.add(source);
    start();
    return () => {
      if (!this.voices.has(source)) return;
      level.gain.setTargetAtTime(0, this.audio.currentTime, CANCEL_FADE / 4);
      source.stop(this.audio.currentTime + CANCEL_FADE);
    };
  }

  private openBus(name: SoundBus) {
    const bus = new GainNode(this.audio, { gain: 0 });
    bus.connect(this.out);
    if (name !== "ambience") bus.connect(this.echo);
    return bus;
  }

  private readonly applyLevels = () => {
    const { levels } = useSoundLevels.getState();
    glide(this.audio, this.out.gain, this.isAudible ? findGain(levels.overall) * MAKEUP : 0);
    SOUND_BUSES.forEach((name) => glide(this.audio, this.buses[name].gain, findGain(levels[name])));
    if (this.hasBegun && this.isAudible && !this.hasAskedClips) void this.loadClips();
  };

  private async loadClips() {
    this.hasAskedClips = true;
    this.clips ??= await this.load(FOLDER + CLIPS_FILE, (bytes) => decodeSound(this.audio, bytes));
    readyClips ??= this.clips;
    this.hasAskedClips = this.clips !== null;
    this.canLoop = true;
    if (!this.clips && !this.off.signal.aborted) setTimeout(this.applyLevels, RETRY_SECONDS * 1000);
  }

  private load(url: string, decode: (bytes: ArrayBuffer) => Promise<AudioBuffer>): Promise<AudioBuffer | null> {
    return fetch(url, { signal: this.off.signal })
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
      .then(decode)
      .then((buffer) => (this.off.signal.aborted ? null : buffer))
      .catch(() => null);
  }

  private async loadLoop(name: AmbienceName): Promise<{ buffer: AudioBuffer | null; from: number; seconds: number }> {
    if (name in LOOPS) {
      const { file, seconds } = LOOPS[name as LoopName];
      return { buffer: await this.load(FOLDER + file, (bytes) => decodeSound(this.audio, bytes)), from: LOOP_LAP, seconds };
    }
    const key = name.slice("zone-".length) as AmbientSoundKey | OwnSoundKey;
    const buffer = await this.load(findAmbientUrl(key), (bytes) => decodeMono(this.audio, bytes));
    return { buffer, from: 0, seconds: buffer?.duration ?? 0 };
  }

  private openLoop(name: AmbienceName) {
    if ((this.retryAt.get(name) ?? 0) > this.audio.currentTime) return;
    this.loops.set(name, null);
    void this.loadLoop(name).then(({ buffer, from, seconds }) => {
      if (!buffer) {
        this.loops.delete(name);
        this.retryAt.set(name, this.audio.currentTime + RETRY_SECONDS);
        return;
      }
      if (!this.loops.has(name)) return;
      const source = new AudioBufferSourceNode(this.audio, { buffer, loop: true, loopStart: from, loopEnd: from + seconds });
      const gain = new GainNode(this.audio, { gain: 0 });
      const panner = this.openPanner(null);
      source.connect(gain).connect(panner).connect(this.buses.ambience);
      source.start(0, from + Math.random() * seconds);
      this.loops.set(name, { source, gain, panner });
    });
  }

  private dropLoop(name: AmbienceName, { source, gain, panner }: Loop) {
    this.loops.delete(name);
    glide(this.audio, gain.gain, 0);
    source.onended = () => [source, gain, panner].forEach((node) => node.disconnect());
    source.stop(this.audio.currentTime + GLIDE_SECONDS * 6);
  }

  private openPanner(at: Vector3 | null) {
    const panner = new PannerNode(this.audio, { panningModel: "equalpower", distanceModel: "inverse", refDistance: NEAR_METERS, rolloffFactor: at ? 0.8 : 0 });
    if (at) [panner.positionX.value, panner.positionY.value, panner.positionZ.value] = [at.x, at.y + 1, at.z];
    return panner;
  }

  private hasJustPlayed(name: ClipName, at: Vector3 | null, startAt: number) {
    const last = this.recent.get(name);
    const spot = at ?? ORIGIN;
    if (last && Math.abs(last.startAt - startAt) < REPEAT_SECONDS && last.at.distanceTo(spot) < REPEAT_METERS) return true;
    this.recent.set(name, { startAt, at: spot.clone() });
    return false;
  }

  /// Наступний запис, не той самий двічі поспіль; ноти «Чарівної стріли» йдуть угору по черзі.
  private chooseTake(name: ClipName, startAt: number): number {
    const { length } = CLIPS[name];
    const last = this.lastTakes.get(name) ?? -1;
    if (name === "missile-note") return startAt - (this.recent.get(name)?.startAt ?? -Infinity) > SCALE_GAP_SECONDS ? 0 : (last + 1) % length;
    return length < 2 ? 0 : (last + 1 + Math.floor(Math.random() * (length - 1))) % length;
  }
}

const ORIGIN = new Vector3();
const keepSilent = () => undefined;

function glide(audio: AudioContext, value: AudioParam, goal: number) {
  value.setTargetAtTime(goal, audio.currentTime, GLIDE_SECONDS / 3);
}

function movePanner(audio: AudioContext, panner: PannerNode, at: Vector3 | null) {
  panner.rolloffFactor = at ? 1 : 0;
  const spot = at ? [at.x, at.y, at.z] : [audio.listener.positionX?.value ?? 0, audio.listener.positionY?.value ?? 0, audio.listener.positionZ?.value ?? 0];
  [panner.positionX, panner.positionY, panner.positionZ].forEach((value, axis) => value.setTargetAtTime(spot[axis], audio.currentTime, 0.1));
}

async function decodeMono(audio: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  const whole = await decodeSound(new OfflineAudioContext(1, 1, ZONE_RATE), bytes);
  const mono = audio.createBuffer(1, whole.length, whole.sampleRate);
  const mixed = mono.getChannelData(0);
  for (let channel = 0; channel < whole.numberOfChannels; channel += 1) {
    const samples = whole.getChannelData(channel);
    for (let index = 0; index < mixed.length; index += 1) mixed[index] += samples[index] / whole.numberOfChannels;
  }
  return mono;
}

/// Глухий удар без файлу: низький тон і приглушений шум, що швидко гаснуть.
function buildThud(audio: AudioContext): AudioBuffer {
  const length = Math.floor(audio.sampleRate * THUD_SECONDS);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  let smooth = 0;
  for (let index = 0; index < length; index += 1) {
    const share = index / length;
    smooth += (Math.random() * 2 - 1 - smooth) * 0.12;
    const tone = Math.sin(2 * Math.PI * 95 * THUD_SECONDS * share * (1 - share * 0.35));
    samples[index] = (tone * 0.3 + smooth * 0.6) * Math.min(1, share * 40) * (1 - share) ** 3;
  }
  return buffer;
}

/// Коротке відлуння камʼяної зали: згасаючий шум замість запису.
function buildRoomEcho(audio: AudioContext): AudioBuffer {
  const length = Math.floor(audio.sampleRate * ECHO_SECONDS);
  const buffer = audio.createBuffer(2, length, audio.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const samples = buffer.getChannelData(channel);
    let smooth = 0;
    for (let index = 0; index < length; index += 1) {
      const share = index / length;
      smooth += (Math.random() * 2 - 1 - smooth) * (0.6 - share * 0.45);
      samples[index] = smooth * (1 - share) ** 4;
    }
  }
  return buffer;
}
