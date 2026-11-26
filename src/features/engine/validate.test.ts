import { describe, expect, it } from "vitest";
import { validate } from "./validate";
import { menu } from "../../mocks/data/menu";

const messages = (selection: Record<string, number>) =>
  validate(selection, menu.groups, menu.rules).map((v) => v.message);

describe("validate (rules engine)", () => {
  it("accepts a valid configuration", () => {
    expect(messages({ toast: 1, fried: 2, tofu: 1 })).toEqual([]);
  });

  it("TC-01 Scrambled ×3 → eggs total must be 2–6 in steps of 2", () => {
    const result = validate({ toast: 1, scrambled: 3, tofu: 1 }, menu.groups, menu.rules);
    expect(result).toEqual([
      { groupId: "eggs", message: "Eggs total must be 2–6 in steps of 2 (now 3)" },
    ]);
  });

  it("TC-02 Croissant + 3 extras → extras max is 2 when Croissant is selected", () => {
    const result = validate(
      { croissant: 1, fried: 2, tofu: 1, hashbrown: 1, mushroom: 1, beans: 1 },
      menu.groups,
      menu.rules,
    );
    expect(result).toEqual([
      { groupId: "extras", message: "Extras total must be 0–2 when Croissant is selected (now 3)" },
    ]);
  });

  it("TC-03 Hollandaise with only Fried → requires Scrambled or Omelette", () => {
    const result = validate({ toast: 1, fried: 2, tofu: 1, hollandaise: 1 }, menu.groups, menu.rules);
    expect(result).toEqual([{ ruleId: "R1", message: "Hollandaise requires Scrambled or Omelette" }]);
  });

  it("TC-04 Tofu + Beef Bacon and Chili + Hollandaise → both excludes violations listed", () => {
    const result = validate(
      { toast: 1, scrambled: 2, tofu: 1, bacon: 1, chili: 1, hollandaise: 1 },
      menu.groups,
      menu.rules,
    );
    expect(result).toEqual([
      { ruleId: "R2", message: "Tofu can't be combined with Beef Bacon" },
      { ruleId: "R4", message: "Chili can't be combined with Hollandaise" },
    ]);
  });

  it("checks min, maxDistinct and maxPerOption and returns all violations at once", () => {
    const result = messages({ ketchup: 2, hollandaise: 1, chili: 1, scrambled: 2 });
    expect(result).toEqual([
      "Bread total must be 1–1 (now 0)",
      "Protein total must be 1–3 (now 0)",
      "Sauce allows at most 2 different options",
      "Ketchup allows at most 1 per item",
      "Chili can't be combined with Hollandaise",
    ]);
  });
});
