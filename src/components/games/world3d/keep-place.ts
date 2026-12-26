import type { Vector3 } from "three";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { CameraMode, WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";

type Look = { yaw: number; pitch: number; distance: number; target: Vector3 };
/// Лише дані: функція тут тримала б старий світ у памʼяті після кожної перебудови.
export type Place = { snapshot: WorldSnapshot; look: Look; cameraMode: CameraMode; levelMm: number; selectedKey: string | null; followedKey: string | null };

/// Нова графіка збирає світ наново, а людина має лишитися там само: той самий погляд, режим камери й обраний герой.
export function rememberPlace(session: WorldSession, hud: WorldHudStore): Place {
  const { yaw, pitch, distance, target } = session.stage.rig.want;
  const { cameraMode, levelMm, selectedKey } = hud.getState();
  return {
    snapshot: { ...session.sync.snapshot, document: session.sync.document },
    look: { yaw, pitch, distance, target: target.clone() },
    cameraMode, levelMm, selectedKey, followedKey: findFollowedKey(session),
  };
}

export function restorePlace({ look, cameraMode, levelMm, selectedKey, followedKey }: Place, { navigator, hands, crew, stage, wake }: WorldSession) {
  navigator.setMode("free", null);
  navigator.lookAt([look.target.x * 1000, levelMm, look.target.z * 1000]);
  navigator.setMode(cameraMode, followedKey);
  stage.rig.look(look, true);
  hands.select(crew.find(selectedKey) ? selectedKey : null);
  wake();
}

/// Камера, що їде за учасником, стоїть рівно над ним.
function findFollowedKey({ crew, stage }: WorldSession): string | null {
  const { target } = stage.rig.want;
  const findGap = ({ spot }: { spot: { x: number; z: number } }) => Math.hypot(spot.x - target.x, spot.z - target.z);
  return crew.hiddenKey ?? crew.list().sort((left, right) => findGap(left) - findGap(right))[0]?.key ?? null;
}
