import { afterEach, describe, expect, it } from "vitest";
import { countdownLabel, msUntil, serverNow, setServerTime } from "./serverClock";

describe("server clock offset", () => {
  afterEach(() => setServerTime(0, 0));

  it("TC-15 (client) countdown uses the server offset when browser and server clocks are 90 s apart", () => {
    const browserNow = Date.parse("2026-11-26T09:00:00+06:00");
    const serverTime = browserNow + 90_000; // server runs 90 s ahead
    setServerTime(serverTime, browserNow);

    const expiresAt = serverTime + 5 * 60_000; // reserved just now, 5-minute hold
    expect(serverNow(browserNow)).toBe(serverTime);
    expect(countdownLabel(msUntil(expiresAt, browserNow))).toBe("05:00");

    // Using the browser clock alone would show 06:30 here, and 01:30 after expiry.
    const browserAtServerExpiry = browserNow + 5 * 60_000;
    expect(msUntil(expiresAt, browserAtServerExpiry)).toBe(0);
  });
});
