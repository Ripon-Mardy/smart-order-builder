import { useEffect, useMemo, useState } from "react";
import { serverNow } from "../features/cart/serverClock";

/**
 * Returns the current time as "HH:MM:SS" in the given IANA time zone,
 * re-rendering once per second. Ticks are aligned to the wall-clock second
 * boundary so the display doesn't drift.
 */
export function useLiveClock(timeZone: string): string {
  const formatter = useMemo(
    () =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }),
    [timeZone],
  );

  // The server's clock (Date.now() + offset from the last API response), not the browser's.
  const [now, setNow] = useState(() => serverNow());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = serverNow();
      setNow(t);
      timer = setTimeout(tick, 1000 - (t % 1000));
    };
    timer = setTimeout(tick, 1000 - (serverNow() % 1000));
    return () => clearTimeout(timer);
  }, []);

  return formatter.format(now);
}
