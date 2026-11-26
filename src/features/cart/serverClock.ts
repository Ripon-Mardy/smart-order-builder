import { useEffect, useState } from "react";

/**
 * Client view of the server clock. Every API response carries `serverTime`;
 * we keep offset = serverTime − Date.now() and use Date.now() + offset for
 * every countdown and expiry check, so a wrong browser clock can't extend a
 * hold or a coupon window.
 */

let offsetMs = 0;

/** Record the server's time from a response (called by the API layer). */
export const setServerTime = (serverTime: number, clientNow: number = Date.now()) => {
  offsetMs = serverTime - clientNow;
};

/** Current offset; exposed for tests and debugging. */
export const serverOffsetMs = () => offsetMs;

/** Our best estimate of the server's "now". */
export const serverNow = (clientNow: number = Date.now()) => clientNow + offsetMs;

/** Milliseconds left until a server-time deadline (never negative). */
export const msUntil = (serverDeadline: number, clientNow: number = Date.now()) =>
  Math.max(0, serverDeadline - serverNow(clientNow));

/** "04:29" — countdown label for a number of milliseconds. */
export const countdownLabel = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

/** Server "now", re-rendering every `intervalMs` so countdowns tick. */
export const useServerNow = (intervalMs = 1000) => {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
};
