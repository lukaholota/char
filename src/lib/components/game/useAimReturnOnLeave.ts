"use client";

import { useEffect } from "react";
import { listenPageLeave } from "@/lib/offline/page-leave";
import { cancelAreaCast } from "./area-cast";
import { cancelMapTargeting } from "./map-targeting";
import { cancelSummonCast } from "./summon-cast";

/// Перезавантаження закриває приціл без кидка, тож витрачене повертається, як і від «Скасувати».
/// shortcut: система може вбити вкладку без pagehide, і слот лишиться витраченим; якщо гравці на це натраплять — зберігати приціл на пристрої.
export function useAimReturnOnLeave() {
  useEffect(() => listenPageLeave(closeOpenAims), []);
}

function closeOpenAims() {
  cancelMapTargeting();
  cancelAreaCast();
  cancelSummonCast();
}
