import { describe, expect, it } from "vitest";
import { dhakaIso, priceOrder, toStoredOrder } from "./engine";
import { menu } from "../../mocks/data/menu";
import seed from "../../mocks/data/orders.seed.json";

const at = (iso: string) => Date.parse(iso);

describe("priceOrder", () => {
  it("prices the ORD-1007 example: MORNING15 beats P1, no C1", () => {
    const { pricing } = priceOrder(menu, {
      lines: [{ qty: 1, options: { croissant: 1, scrambled: 2, tofu: 2 } }],
      couponCode: "MORNING15",
      at: at("2026-11-26T04:45:12+06:00"),
    });
    expect(pricing.subtotal).toBe(48_000);
    expect(pricing.cartCandidates).toEqual({ P1: 4_800, C1: 0, coupon: 7_200 });
    expect(pricing.cartRule).toBe("coupon");
    expect(pricing.discount).toBe(7_200);
    expect(pricing.vat).toBe(2_040);
    expect(pricing.total).toBe(42_840);
    expect(pricing.payable).toBe(42_800);
  });

  it("rejects MORNING15 after 11:00 Dhaka and falls back to the best rule", () => {
    const { pricing } = priceOrder(menu, {
      lines: [{ qty: 1, options: { croissant: 1, scrambled: 2, tofu: 2 } }],
      couponCode: "MORNING15",
      at: at("2026-11-22T13:10:00+06:00"),
    });
    expect(pricing.coupon).toEqual({ code: "MORNING15", applied: false, reason: "after_cutoff" });
    expect(pricing.cartRule).toBe("P1");
    expect(pricing.discount).toBe(4_800);
  });

  it("applies C1 at 1,200 when it beats P1", () => {
    // No bread → no combo, so P1 is 0 and C1 is the only cart rule.
    const { pricing } = priceOrder(menu, {
      lines: [{ qty: 3, options: { scrambled: 2, bacon: 3 } }],
      couponCode: null,
      at: at("2026-11-26T12:00:00+06:00"),
    });
    expect(pricing.subtotal).toBe(3 * (25_000 + 7_000 + 27_000));
    expect(pricing.cartRule).toBe("C1");
    expect(pricing.cartDiscount).toBe(10_000);
  });

  it("always applies P2 on top of the cart rule", () => {
    const { pricing } = priceOrder(menu, {
      lines: [{ qty: 1, options: { toast: 1, fried: 2, tofu: 1, hashbrown: 1, mushroom: 1, beans: 1 } }],
      couponCode: null,
      at: at("2026-11-26T12:00:00+06:00"),
    });
    expect(pricing.extrasDiscount).toBe(2_500); // beans free
    expect(pricing.cartRule).toBe("P1");
    expect(pricing.discount).toBe(2_500 + pricing.cartCandidates.P1);
  });
});

describe("toStoredOrder", () => {
  it("maps seed aliases onto menu ids and keeps money in integer poisha", () => {
    const o = toStoredOrder(menu, { ...seed.orders[0], source: "seed" } as never);
    expect(o.lines[0].options).toHaveProperty("chicken-sausage", 1);
    for (const v of [o.pricing.subtotal, o.pricing.vat, o.pricing.total, o.pricing.payable])
      expect(Number.isInteger(v)).toBe(true);
  });

  it("formats Dhaka ISO timestamps", () => {
    expect(dhakaIso(Date.UTC(2026, 10, 25, 22, 45, 12))).toBe("2026-11-26T04:45:12+06:00");
  });
});
