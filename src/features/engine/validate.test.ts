import { describe, it, expect } from "vitest";
import { validate } from "./validate";
import { menu } from "../../mocks/data/menu";

describe("validate", () => {
  it("returns an array of violations", () => {
    const result = validate({}, menu.groups, menu.rules);

    expect(Array.isArray(result)).toBe(true);
  });
});
