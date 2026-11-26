import { describe, expect, it } from "vitest";
import {
  averageOrderValue,
  bestSellingOption,
  countOrders,
  couponUsage,
  ordersOnDate,
  revenueByPaymentMethod,
  totalRevenue,
} from "./stats";
import { makeTestDb } from "../../mocks/testing/testDb";
import type { StoredOrder } from "../../types/orders";

// The seed orders, priced by our engine at their own createdAt.
const seedOrders = makeTestDb().db.listOrders().body.orders as StoredOrder[];

describe("stats over the seed orders", () => {
  it("countOrders → 6", () => expect(countOrders(seedOrders)).toBe(6));

  it("totalRevenue → 4,995 BDT", () => expect(totalRevenue(seedOrders)).toBe(499500));

  it("bestSellingOption → Fried, 10 units (line qty × option qty)", () =>
    expect(bestSellingOption(seedOrders)).toEqual({ optionId: "fried", units: 10 }));

  it("revenueByPaymentMethod → card 2,145 · bKash 1,579 · cash 1,271", () =>
    expect(revenueByPaymentMethod(seedOrders)).toEqual({ card: 214500, bkash: 157900, cash: 127100 }));

  it("averageOrderValue → 832.50", () => expect(averageOrderValue(seedOrders)).toBe(83250));

  it("couponUsage → applied 3 of 4 entered", () =>
    expect(couponUsage(seedOrders, "MORNING15")).toEqual({
      entered: 4,
      applied: 3,
      appliedIds: ["ORD-1001", "ORD-1003", "ORD-1005"],
      notAppliedIds: ["ORD-1006"],
    }));

  it("ordersOnDate uses the Asia/Dhaka calendar day", () => {
    expect(ordersOnDate(seedOrders, "2026-11-21", "Asia/Dhaka").map((o) => o.id)).toEqual(["ORD-1003", "ORD-1004"]);
    expect(ordersOnDate(seedOrders, "2026-11-23", "Asia/Dhaka")).toEqual([]);
  });

  it("handles no orders", () => {
    expect(averageOrderValue([])).toBe(0);
    expect(bestSellingOption([])).toBeNull();
  });
});
