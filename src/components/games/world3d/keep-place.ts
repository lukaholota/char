import type { Vector3 } from "three";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { CameraMode, WorldHudStore } from "./session/world-hud-store";
import type { HeldLook } from "./session/world-navigator";
import type { WorldSession } from "./session/world-session";

type Look = HeldLook & { target: Vector3 };
/// Лише дані: функція тут тримала б старий світ у памʼяті після кожної перебудови.
export type Place = { snapshot: WorldSnapshot; look: Look; cameraMode: CameraMode; pitchBeforeTop: number; lookBeforeEyes: HeldLook | null; levelMm: number; selectedKey: string | null; followedKey: string | null };

/// Нова графіка збирає світ наново, а людина має лишитися там само: той самий погляд, режим камери й обраний герой.
export function rememberPlace(session: WorldSession, hud: WorldHudStore): Place {
  const { yaw, pitch, distance, target } = session.stage.rig.want;
  const { cameraMode, levelMm, selectedKey } = hud.getState();
  return {
    snapshot: { ...session.sync.snapshot, document: session.sync.document },
    look: { yaw, pitch, distance, target: target.clone() },
    cameraMode, levelMm, selectedKey, followedKey: session.navigator.followKey, pitchBeforeTop: session.navigator.pitchBeforeTop, lookBeforeEyes: session.navigator.lookBeforeEyes,
  };
}

export function restorePlace({ look, cameraMode, pitchBeforeTop, lookBeforeEyes, levelMm, selectedKey, followedKey }: Place, { navigator, hands, crew, stage, wake }: WorldSession) {
  navigator.setMode("free", null);
  navigator.lookAt([look.target.x * 1000, levelMm, look.target.z * 1000]);
  navigator.setMode(cameraMode, followedKey);
  Object.assign(navigator, { pitchBeforeTop, lookBeforeEyes });
  stage.rig.look(look, true);
  hands.select(crew.find(selectedKey) ? selectedKey : null);
  wake();
}
