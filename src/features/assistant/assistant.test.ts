import { describe, expect, it } from "vitest";
import { findDate, localRoute, sanitizeCall } from "./tools";
import { phraseLocally, usesOnlyKnownNumbers } from "./phrase";
import { runTool } from "./runTool";
import { toStoredOrder, type OrderInput } from "../orders/engine";
import { menu } from "../../mocks/data/menu";
import seed from "../../mocks/data/orders.seed.json";

const TODAY = "2026-11-26";
const orders = (seed.orders as unknown as Omit<OrderInput, "source">[]).map((o) =>
  toStoredOrder(menu, { ...o, source: "seed" }),
);
const name = (id: string) => menu.groups.flatMap((g) => g.options).find((o) => o.id === id)?.name ?? id;

describe("localRoute", () => {
  it.each([
    ["How many orders are there?", "countOrders"],
    ["What is the total revenue?", "totalRevenue"],
    ["What is the best-selling option?", "bestSellingOption"],
    ["Revenue by payment method", "revenueByPaymentMethod"],
    ["Average order value", "averageOrderValue"],
    ["How many orders got the MORNING15 coupon applied?", "couponUsage"],
    ["মোট আয় কত?", "totalRevenue"],
    ["কতগুলো অর্ডার?", "countOrders"],
  ])("%s → %s", (q, tool) => {
    expect(localRoute(q, TODAY).name).toBe(tool);
  });

  it("routes dates to ordersOnDate in Dhaka's year", () => {
    expect(localRoute("revenue on 21 Nov", TODAY)).toEqual({ name: "ordersOnDate", args: { date: "2026-11-21" } });
    expect(localRoute("২১ নভেম্বর কত অর্ডার?", TODAY).args.date).toBe("2026-11-21");
    expect(findDate("orders yesterday", TODAY)).toBe("2026-11-25");
  });

  it("says not-in-data for customers and profit, in the question's language", () => {
    expect(localRoute("Which customer spent the most?", TODAY)).toEqual({
      name: "notInData",
      args: { reason: "customer names aren't stored in orders" },
    });
    expect(localRoute("এই সপ্তাহে লাভ কত?", TODAY).args.reason).toMatch(/লাভ/);
  });
});

describe("sanitizeCall", () => {
  it("rejects unknown tools and repairs bad dates", () => {
    expect(sanitizeCall({ name: "deleteOrders", args: {} }, TODAY)).toBeNull();
    expect(sanitizeCall({ name: "ordersOnDate", args: { date: "Nov 21" } }, TODAY)?.args.date).toBe(TODAY);
  });
});

describe("runTool on seed orders", () => {
  it("matches the Orders page figures", () => {
    expect(runTool({ name: "countOrders", args: {} }, orders, name)).toEqual({ count: 6, seed: 6, new: 0 });
    expect(runTool({ name: "bestSellingOption", args: {} }, orders, name)).toMatchObject({ option: "Fried", units: 10 });
    const coupon = runTool({ name: "couponUsage", args: { code: "MORNING15" } }, orders, name);
    expect(coupon).toMatchObject({ entered: 4, applied: 3, notAppliedIds: ["ORD-1006"] });
    const day = runTool({ name: "ordersOnDate", args: { date: "2026-11-21" } }, orders, name);
    expect(day).toMatchObject({ orders: 2, ids: ["ORD-1003", "ORD-1004"] });
  });
});

describe("phrasing", () => {
  const result = { revenuePoisha: 482600, revenueBdt: "4,826", orders: 6 };

  it("templates bold the key numbers in English and Bangla", () => {
    expect(phraseLocally("totalRevenue", result, "en")).toBe("Total revenue is **4,826 BDT** across **6 orders**.");
    expect(phraseLocally("totalRevenue", result, "bn")).toContain("**4,826 BDT**");
  });

  it("rejects model sentences with numbers that aren't in the result", () => {
    expect(usesOnlyKnownNumbers("Revenue is **4,826 BDT** from **6 orders**.", result, "total?")).toBe(true);
    expect(usesOnlyKnownNumbers("Revenue is about **4,830 BDT**.", result, "total?")).toBe(false);
    expect(usesOnlyKnownNumbers("That's **804.33 BDT** per order.", result, "total?")).toBe(false);
    expect(usesOnlyKnownNumbers("মোট আয় **৪,৮২৬ BDT**।", result, "মোট?")).toBe(false);
  });
});
