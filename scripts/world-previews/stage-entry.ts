import { Vector3 } from "three";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { needModels, openPropModels } from "@/components/games/world3d/prop-models";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { findFrame } from "./frame";
import { PREVIEW_SCENES } from "./scenes";

const [WIDTH, HEIGHT] = [480, 320];
const FRAME_SECONDS = 1 / 30;
const NOON_HOUR = 13;

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function openStage() {
  const canvas = document.querySelector("canvas")!;
  const stage = new WorldStage(canvas, findGraphics("high"));
  await stage.prepare(() => true);
  const models = openPropModels({ stage, wake: () => undefined, hud: { getState: () => ({ phase: "ready" }) } as never });
  models.update!(0 as never);
  models.update!(0 as never);
  stage.resize(WIDTH, HEIGHT, 2);
  return stage;
}

async function drawFrames(stage: WorldStage, count: number) {
  for (let frame = 0; frame < count; frame += 1) {
    stage.rig.update(FRAME_SECONDS);
    stage.render(FRAME_SECONDS);
    await nextFrame();
  }
}

async function loadModels(stage: WorldStage) {
  for (let round = 0; round < 3; round += 1) {
    await drawFrames(stage, 2);
    await needModels([]);
  }
}

/// Точка далеко осторонь: розріз не чіпає дахів, коли в кадрі цілий будинок.
const OUTSIDE: Vec3Mm = [300_000, 0, 300_000];

function aimCamera(stage: WorldStage, key: string, shown: readonly WorldNode[]) {
  const { target, floor, radius, pitch, yaw } = findFrame(key, shown);
  stage.focus = floor ?? OUTSIDE;
  const half = Math.tan((stage.rig.camera.fov * Math.PI) / 360);
  stage.rig.look({ target: new Vector3(...target).divideScalar(1000), yaw, pitch, distance: radius / 1000 / half }, true);
}

function takePicture(stage: WorldStage) {
  stage.render(0);
  const picture = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  picture.getContext("2d")!.drawImage(document.querySelector("canvas")!, 0, 0, WIDTH, HEIGHT);
  return picture.toDataURL("image/webp", 0.82);
}

const stage = openStage();

async function renderScene(key: string) {
  const world = await stage;
  const { document: scene, shown } = PREVIEW_SCENES.find(({ kind, id }) => `${kind}-${id}` === key)!.build();
  scene.settings = { ...scene.settings, weather: "clear", ...(!key.startsWith("map-") && { hour: NOON_HOUR }) };
  world.show(scene, EMPTY_RUNTIME);
  aimCamera(world, key, shown);
  await loadModels(world);
  await drawFrames(world, 90);
  return takePicture(world);
}

Object.assign(window, { renderScene, sceneKeys: PREVIEW_SCENES.map(({ kind, id }) => `${kind}-${id}`) });
