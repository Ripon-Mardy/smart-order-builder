import { describe, expect, it } from "vitest";
import { quote } from "./checkout";
import { menu } from "../../mocks/data/menu";

// 05:34 Dhaka = 23:34 UTC the previous day.
const BEFORE_11 = Date.UTC(2026, 10, 25, 23, 34);
const AFTER_11 = Date.UTC(2026, 10, 26, 6, 0); // 12:00 Dhaka

const toastBreakfast = {
  selection: { toast: 1, fried: 2, "chicken-sausage": 1 },
  unitPrice: 0,
  quantity: 1,
};

describe("checkout quote", () => {
  it("adds 5% VAT and rounds the payable half-up", () => {
    // Legacy item with no selection: its stored price is used as is.
    const q = quote(menu, [{ unitPrice: 370, quantity: 1 }], null, BEFORE_11);
    expect(q).toMatchObject({ subtotal: 370, discount: 0, vat: 18.5, unrounded: 388.5, payable: 389 });
  });

  it("applies MORNING15 before 11:00 Dhaka instead of the P1 combo", () => {
    const q = quote(menu, [toastBreakfast], "MORNING15", BEFORE_11);
    expect(q.subtotal).toBe(370);
    expect(q.discount).toBe(55.5);
    expect(q.discountRules).toEqual(["MORNING15"]);
    expect(q.vat).toBe(15.73);
    expect(q.payable).toBe(330);
  });

  it("reports an expired coupon and falls back to P1", () => {
    const q = quote(menu, [toastBreakfast], "MORNING15", AFTER_11);
    expect(q.couponError).toBe("Coupon expired");
    expect(q.discountRules).toEqual(["P1 combo"]);
    expect(q.discount).toBe(37);
  });

  it("enforces SAVE50's minimum subtotal", () => {
    const q = quote(menu, [toastBreakfast], "SAVE50", BEFORE_11);
    expect(q.couponError).toBe("Not valid for this cart");
  });
});
