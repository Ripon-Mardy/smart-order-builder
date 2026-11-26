import { useEffect, useState } from "react";

let offsetMs = 0;

export const setServerTime = (
  serverTime: number,
  clientNow: number = Date.now(),
) => {
  offsetMs = serverTime - clientNow;
};

export const serverOffsetMs = () => offsetMs;

export const serverNow = (clientNow: number = Date.now()) =>
  clientNow + offsetMs;

export const msUntil = (
  serverDeadline: number,
  clientNow: number = Date.now(),
) => Math.max(0, serverDeadline - serverNow(clientNow));

export const countdownLabel = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

export const useServerNow = (intervalMs = 1000) => {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(serverNow()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
};
