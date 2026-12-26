import { useMediaQuery } from "@/lib/hooks/useMediaQuery";

/// Лише телефон боком. Розмір самого екрана відсіює планшет з екранною клавіатурою й низьке вікно на компʼютері; Safari завжди дає його для портрета, тому сторін дві.
const LOW_WINDOW = "(min-width: 35rem) and (max-width: 63.99rem) and (max-height: 30rem)";
const PHONE_ON_SIDE = `${LOW_WINDOW} and (max-device-width: 30rem), ${LOW_WINDOW} and (max-device-height: 30rem)`;

export const useLowScreen = () => useMediaQuery(PHONE_ON_SIDE);
