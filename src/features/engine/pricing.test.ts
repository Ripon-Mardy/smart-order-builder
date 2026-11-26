import { describe, expect, it } from "vitest";
import { priceCart, priceUnit } from "./pricing";
import { menu } from "../../mocks/data/menu";
import { promotions } from "../../mocks/data/promotions";
import {
  itemA,
  itemB,
  itemBMoreFried,
  itemC,
} from "../../mocks/data/acceptanceItems";

// Dhaka is UTC+6: 10:59:59 Dhaka = 04:59:59 UTC.
const at = (dhakaTime: string) => Date.parse(`2026-11-26T${dhakaTime}+06:00`);

describe("priceUnit", () => {
  it("TC-05 A = 380.00, B = 679.50, C = 490.00", () => {
    expect(priceUnit(itemA, menu, promotions)).toEqual({
      unitSubtotal: 38000,
      itemDiscounts: [],
      unitPrice: 38000,
    });
    expect(priceUnit(itemB, menu, promotions)).toEqual({
      unitSubtotal: 75500,
      itemDiscounts: [{ id: "P1", amount: 7550 }],
      unitPrice: 67950,
    });
    expect(priceUnit(itemC, menu, promotions)).toEqual({
      unitSubtotal: 51500,
      itemDiscounts: [{ id: "P2", amount: 2500 }],
      unitPrice: 49000,
    });
  });

  it("applies P1 to the amount left after P2", () => {
    // 4 eggs, 2 protein, 3 extras: P2 frees beans (25.00), P1 is 10% of what remains.
    const options = {
      toast: 1,
      fried: 4,
      sausage: 2,
      hashbrown: 1,
      mushroom: 1,
      beans: 1,
    };
    const unit = priceUnit(options, menu, promotions);
    const afterP2 = unit.unitSubtotal - 2500;
    expect(unit.itemDiscounts).toEqual([
      { id: "P2", amount: 2500 },
      { id: "P1", amount: Math.floor((2 * afterP2 * 10 + 100) / 200) },
    ]);
  });

  it("TC-10 price: B with Omelette ×1 + Fried ×3 = 643.50", () => {
    expect(priceUnit(itemBMoreFried, menu, promotions).unitPrice).toBe(64350);
  });
});

describe("priceCart", () => {
  const cart = (couponCode: string | null) => ({
    lines: [
      { qty: 1, options: itemB },
      { qty: 2, options: itemC },
    ],
    couponCode,
  });

  it("TC-06 B×1 + C×2 at 10:59:59 + MORNING15 → C2 150.00 beats C1; VAT 75.48; payable 1,585", () => {
    const p = priceCart(cart("MORNING15"), menu, promotions, at("10:59:59"));
    expect(p.totals).toEqual({
      subtotal: 165950,
      cartDiscount: { id: "C2", amount: 15000 },
      discountedSubtotal: 150950,
      vat: 7548,
      payable: 158500,
    });
    expect(p.payableBDT).toBe(1585);
    expect(p.coupon).toEqual({
      code: "MORNING15",
      applied: true,
      reason: null,
    });
  });

  it("TC-07 same cart at 11:00:00 → coupon rejected; C1 100.00; VAT 77.98; payable 1,637", () => {
    const p = priceCart(cart("MORNING15"), menu, promotions, at("11:00:00"));
    expect(p.totals).toEqual({
      subtotal: 165950,
      cartDiscount: { id: "C1", amount: 10000 },
      discountedSubtotal: 155950,
      vat: 7798,
      payable: 163700,
    });
    expect(p.coupon).toEqual({
      code: "MORNING15",
      applied: false,
      reason: "Only valid before 11:00 (Asia/Dhaka)",
    });
  });

  it("gives a tie to the configured winner (C1)", () => {
    const tied = {
      ...promotions,
      cartDiscounts: promotions.cartDiscounts.map((d) =>
        d.type === "flatOverSubtotal" ? { ...d, amount: 15000 } : d,
      ),
    };
    const p = priceCart(cart("MORNING15"), menu, tied, at("10:00:00"));
    expect(p.totals.cartDiscount).toEqual({ id: "C1", amount: 15000 });
    expect(p.coupon).toMatchObject({
      applied: false,
      reason: "C1 gives a bigger discount",
    });
  });

  it("records an unknown code as entered but not applied", () => {
    const p = priceCart(
      { lines: [{ qty: 1, options: itemA }], couponCode: "nope" },
      menu,
      promotions,
      at("09:00:00"),
    );
    expect(p.coupon).toEqual({
      code: "NOPE",
      applied: false,
      reason: "Unknown coupon code",
    });
  });
});
