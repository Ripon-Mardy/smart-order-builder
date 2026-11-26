import { describe, expect, it } from "vitest";
import {
  findShortages,
  formatShortages,
  ingredientsFor,
  maxCopies,
  remainingUnits,
  stockCounts,
} from "./stock";
import { menu } from "../../mocks/data/menu";
import { inventory } from "../../mocks/data/inventory";
import { itemB, itemC } from "../../mocks/data/acceptanceItems";

const option = (id: string) => menu.groups.flatMap((g) => g.options).find((o) => o.id === id)!;

describe("stock engine", () => {
  it("multiplies ingredient use by option qty and item qty", () => {
    expect(ingredientsFor(itemB, 1, menu)).toEqual({ croissant: 1, egg: 6 });
    expect(ingredientsFor(itemC, 2, menu)).toEqual({ paratha: 2, egg: 4, cheese: 4 });
  });

  it("lists every short ingredient with the exact amount", () => {
    const shortages = findShortages({ egg: 2, cheese: 2 }, { egg: 0, cheese: 0 }, inventory);
    expect(formatShortages(shortages)).toBe("Short: 2 egg, 2 cheese");
  });

  it("shows how many more units fit; options without ingredients are unlimited", () => {
    const available = stockCounts(inventory); // egg 10
    expect(remainingUnits(option("omelette"), { fried: 2 }, 1, available, menu)).toBe(4); // (10−2)/2
    expect(remainingUnits(option("fried"), { fried: 2 }, 3, available, menu)).toBe(1); // 10−6 = 4 → 4/3
    expect(remainingUnits(option("sausage"), {}, 1, available, menu)).toBe(Infinity);
  });

  it("finds the ingredient that limits copies of an item", () => {
    expect(maxCopies(itemC, stockCounts(inventory), menu)).toEqual({ copies: 2, limitedBy: "cheese" });
  });
});
