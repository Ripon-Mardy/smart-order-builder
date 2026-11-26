import { useEffect, useMemo, useState } from "react";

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

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      timer = setTimeout(tick, 1000 - (t % 1000));
    };
    timer = setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => clearTimeout(timer);
  }, []);

  return formatter.format(now);
}
