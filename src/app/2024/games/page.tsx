import { buildGameSessionsShell, GAME_SESSIONS_METADATA } from "@/app/games/game-route-pages";

export const metadata = GAME_SESSIONS_METADATA;
export const dynamic = "force-static";

export default function GameSessions2024Route() {
  return buildGameSessionsShell(null, "2024");
}
