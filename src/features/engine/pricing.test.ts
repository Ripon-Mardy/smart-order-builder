import { describe, it, expect } from "vitest";
import { price } from "./pricing";
import { menu } from "../../mocks/data/menu";

describe("price", () => {
  it("is just the base price for an empty selection", () => {
    const p = price({}, menu);
    expect(p.subtotal).toBe(250);
    expect(p.unitPrice).toBe(250);
    expect(p.comboMet).toBe(false);
  });

  it("makes the cheapest of every 3 extras free", () => {
    // hash-brown 40 + mushroom 30 + baked-beans 25 → beans free
    const p = price({ "hash-brown": 1, mushroom: 1, "baked-beans": 1 }, menu);
    expect(p.extrasDiscount).toBe(25);
    expect(p.unitPrice).toBe(250 + 95 - 25);
  });

  it("applies 10% combo on the subtotal with bread + eggs + protein", () => {
    const p = price({ toast: 1, fried: 2, tofu: 2 }, menu);
    expect(p.subtotal).toBe(250 + 60 + 100);
    expect(p.comboMet).toBe(true);
    expect(p.comboDiscount).toBe(41);
    expect(p.unitPrice).toBe(369);
  });
});
