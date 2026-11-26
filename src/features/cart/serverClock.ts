import { useEffect, useState } from "react";

/**
 * Server-time source for holds, coupon windows and countdowns.
 * We fetch the server's clock once, keep the offset, and derive "now" from
 * it so a wrong client clock can't extend a hold or a coupon window.
 */
let offsetMs = 0;
let synced: Promise<void> | null = null;

export const serverNow = () => Date.now() + offsetMs;

export const syncServerClock = () => {
  synced ??= (async () => {
    try {
      const sentAt = Date.now();
      const res = await fetch("/api/time");
      if (!res.ok) return;
      const { now } = (await res.json()) as { now: number };
      // Assume the server stamped the time halfway through the round trip.
      const receivedAt = Date.now();
      offsetMs = now - (sentAt + receivedAt) / 2;
    } catch {
      /* keep offset 0 — server re-checks everything at payment anyway */
    }
  })();
  return synced;
};

/** Server "now", re-rendering every `intervalMs`. */
export const useServerNow = (intervalMs = 1000) => {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    let alive = true;
    syncServerClock().then(() => alive && setNow(serverNow()));
    const t = setInterval(() => setNow(serverNow()), intervalMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [intervalMs]);
  return now;
};

/** Minutes since midnight in Dhaka (UTC+6, no DST). */
export const dhakaMinutes = (epochMs: number) =>
  Math.floor((epochMs / 60_000 + 6 * 60) % (24 * 60));
