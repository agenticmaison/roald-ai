import { useSyncExternalStore } from "react";

const nothing = () => () => undefined;
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Where the browser is. Until it says, where they were when they joined.
 * Null: UTC.
 */
export const useTimeZone = (joined: string | null): string | null =>
  useSyncExternalStore(nothing, browserZone, () => joined);
