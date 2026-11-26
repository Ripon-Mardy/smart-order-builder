import { describe, expect, it } from "vitest";
import { divideHalfUp, formatBdt, formatWholeBdt, percentOf, roundToWholeBdt } from "./money";

describe("money (integer poisha)", () => {
  it("rounds percentages half up to the poisha", () => {
    expect(percentOf(150950, 5)).toBe(7548); // 75.475 → 75.48
    expect(percentOf(155950, 5)).toBe(7798); // 77.975 → 77.98
    expect(percentOf(100, 5)).toBe(5);
    expect(divideHalfUp(5, 2)).toBe(3);
  });

  it("rounds only the payable to whole BDT, half up", () => {
    expect(roundToWholeBdt(158498)).toBe(158500);
    expect(roundToWholeBdt(127050)).toBe(127100); // 1,270.50 → 1,271
    expect(roundToWholeBdt(127049)).toBe(127000);
  });

  it("formats poisha without floats", () => {
    expect(formatBdt(165950)).toBe("1,659.50");
    expect(formatBdt(-5)).toBe("-0.05");
    expect(formatWholeBdt(158500)).toBe("1,585");
  });
});
