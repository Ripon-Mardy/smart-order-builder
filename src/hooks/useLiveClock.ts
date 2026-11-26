import { useEffect, useMemo, useState } from "react";
import { serverNow } from "../features/cart/serverClock";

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
