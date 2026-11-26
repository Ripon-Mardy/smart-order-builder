import { describe, expect, it } from "vitest";
import {
  availableOf,
  makeTestDb,
  manualClock,
  memoryStorage,
} from "./testing/testDb";
import {
  createDb,
  type CartLine,
  type SeedOrder,
  type StoredOrder,
} from "./db";
import {
  itemA,
  itemB,
  itemBMoreFried,
  itemBMoreOmelette,
  itemC,
} from "./data/acceptanceItems";
import { priceUnit } from "../features/engine/pricing";
import { menu } from "./data/menu";
import { promotions } from "./data/promotions";
import { inventory } from "./data/inventory";
import seed from "./data/orders.seed.json";

const lineOf = (result: { body: Record<string, unknown> }) =>
  result.body.line as CartLine;

const fillCart = (db: ReturnType<typeof makeTestDb>["db"]) => {
  const b = lineOf(db.addLine("key-b", itemB, 1));
  const c = lineOf(db.addLine("key-c", itemC, 2));
  return { b, c };
};

describe("stock & reservations", () => {
  it("TC-08 B×1 + C×2 → egg 0, cheese 0, croissant 1; a new item needing eggs is blocked with the reason", () => {
    const { db } = makeTestDb();
    fillCart(db);
    expect(availableOf(db, "egg")).toBe(0);
    expect(availableOf(db, "cheese")).toBe(0);
    expect(availableOf(db, "croissant")).toBe(1);

    const blocked = db.addLine("key-a", itemA, 1);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toBe("Short: 2 egg");
  });

  it("TC-09 edit B → Omelette ×3 + Fried ×1 → Short: 1 egg (and nothing changes)", () => {
    const { db } = makeTestDb();
    const { b } = fillCart(db);
    const result = db.updateLine(b.id, itemBMoreOmelette, 1);
    expect(result.status).toBe(409);
    expect(result.body.error).toBe("Short: 1 egg");
    expect(availableOf(db, "egg")).toBe(0);
  });

  it("TC-10 edit B → Omelette ×1 + Fried ×3 → allowed; B = 643.50; egg left 1", () => {
    const { db } = makeTestDb();
    const { b } = fillCart(db);
    const result = db.updateLine(b.id, itemBMoreFried, 1);
    expect(result.status).toBe(200);
    expect(priceUnit(lineOf(result).options, menu, promotions).unitPrice).toBe(
      64350,
    );
    expect(availableOf(db, "egg")).toBe(1);
  });

  it("TC-11 C qty 2→3 → Short: 2 egg, 2 cheese", () => {
    const { db } = makeTestDb();
    const { c } = fillCart(db);
    const result = db.updateLine(c.id, itemC, 3);
    expect(result.status).toBe(409);
    expect(result.body.error).toBe("Short: 2 egg, 2 cheese");
  });

  it("refuses an invalid configuration or quantity before touching stock", () => {
    const { db } = makeTestDb();
    expect(
      db.addLine("k1", { toast: 1, scrambled: 3, tofu: 1 }, 1).status,
    ).toBe(422);
    expect(db.addLine("k2", itemA, menu.maxItemQuantity + 1).status).toBe(422);
    expect(availableOf(db, "egg")).toBe(10);
  });

  it("TC-13 the same idempotency key three times → one line, one reservation", () => {
    const { db } = makeTestDb();
    const first = db.addLine("same-key", itemA, 1);
    const second = db.addLine("same-key", itemA, 1);
    const third = db.addLine("same-key", itemA, 1);
    expect(first.status).toBe(201);
    expect(lineOf(second)).toEqual(lineOf(first));
    expect(lineOf(third)).toEqual(lineOf(first));
    expect((db.getCart().body.lines as CartLine[]).length).toBe(1);
    expect(availableOf(db, "egg")).toBe(8); // A holds 2 eggs, once
  });

  it("TC-14 a forced reservation failure holds nothing; retry with the same key succeeds", () => {
    let failNext = true;
    const { db } = makeTestDb({ failReservation: () => failNext });
    const failed = db.addLine("retry-key", itemC, 1);
    expect(failed.status).toBe(503);
    expect(availableOf(db, "cheese")).toBe(4);
    expect((db.getCart().body.lines as CartLine[]).length).toBe(0);

    failNext = false;
    const retried = db.addLine("retry-key", itemC, 1);
    expect(retried.status).toBe(201);
    expect(availableOf(db, "cheese")).toBe(2);
  });

  it("TC-15 (server) past 5:00 of server time → stock released once, line read-only", () => {
    const { db, clock } = makeTestDb();
    const { b } = fillCart(db);
    clock.advance(menu.reservationMinutes * 60_000 - 1);
    expect(availableOf(db, "egg")).toBe(0); // still held one ms before

    clock.advance(1);
    const lines = db.getCart().body.lines as CartLine[];
    expect(lines.every((l) => l.status === "expired")).toBe(true);
    expect(availableOf(db, "egg")).toBe(10);
    expect(availableOf(db, "egg")).toBe(10); // asking again releases nothing more

    expect(db.updateLine(b.id, itemB, 1).status).toBe(410); // read-only
    expect(db.removeLine(b.id).status).toBe(200); // remove still allowed
    expect(availableOf(db, "egg")).toBe(10);
  });
});

describe("checkout & orders", () => {
  it("TC-16 pay twice with the same key → one order, cart empty, sold stock not released again", () => {
    const { db, clock } = makeTestDb();
    fillCart(db);
    const ordersBefore = (db.listOrders().body.orders as StoredOrder[]).length;

    const first = db.checkout("pay-key", "card", null, null);
    const second = db.checkout("pay-key", "card", null, null);
    expect(first.status).toBe(201);
    expect(second.body.order).toEqual(first.body.order);
    expect((db.listOrders().body.orders as StoredOrder[]).length).toBe(
      ordersBefore + 1,
    );
    expect(db.getCart().body.lines).toEqual([]);

    // Sold: eggs stay gone, even after the hold time passes.
    expect(availableOf(db, "egg")).toBe(0);
    clock.advance(menu.reservationMinutes * 60_000 * 2);
    expect(availableOf(db, "egg")).toBe(0);
  });

  it("excludes expired lines from the order", () => {
    const { db, clock } = makeTestDb();
    db.addLine("k-b", itemB, 1);
    clock.advance(menu.reservationMinutes * 60_000);
    db.addLine("k-a", itemA, 1);
    const { order } = db.checkout("pay", "cash", null, null).body as {
      order: StoredOrder;
    };
    expect(order.lines.map((l) => l.options)).toEqual([itemA]);
  });

  it("locks the price at server time and refuses a stale expected price without side effects", () => {
    const { db } = makeTestDb();
    fillCart(db);
    const refused = db.checkout("pay", "card", "MORNING15", 1);
    expect(refused.status).toBe(409);
    expect(refused.body.payable).toBe(158500); // 09:00 Dhaka → MORNING15 applies
    expect((db.getCart().body.lines as CartLine[]).length).toBe(2);
  });

  it("TC-17 orders survive a reload from storage; the export is valid JSON in the D6 shape", () => {
    const storage = memoryStorage();
    const clock = manualClock(Date.parse("2026-11-26T10:42:13+06:00"));
    const first = makeTestDb({ storage, clock });
    fillCart(first.db);
    first.db.checkout("pay", "card", "MORNING15", null);

    const reloaded = makeTestDb({ storage, clock });
    const orders = reloaded.db.listOrders().body.orders as StoredOrder[];
    expect(orders.map((o) => o.id)).toContain("ORD-1007");

    const exported = JSON.parse(
      JSON.stringify(orders, null, 2),
    ) as StoredOrder[];
    const newOrder = exported.find((o) => o.id === "ORD-1007")!;
    expect(newOrder).toEqual({
      id: "ORD-1007",
      createdAt: "2026-11-26T10:42:13+06:00",
      source: "checkout",
      paymentMethod: "card",
      currency: "BDT",
      moneyUnit: "poisha",
      lines: [
        {
          qty: 1,
          options: itemB,
          unitSubtotal: 75500,
          itemDiscounts: [{ id: "P1", amount: 7550 }],
          unitPrice: 67950,
          lineTotal: 67950,
        },
        {
          qty: 2,
          options: itemC,
          unitSubtotal: 51500,
          itemDiscounts: [{ id: "P2", amount: 2500 }],
          unitPrice: 49000,
          lineTotal: 98000,
        },
      ],
      coupon: { code: "MORNING15", applied: true, reason: null },
      totals: {
        subtotal: 165950,
        cartDiscount: { id: "C2", amount: 15000 },
        discountedSubtotal: 150950,
        vat: 7548,
        payable: 158500,
      },
      payableBDT: 1585,
    });
  });
});

describe("seed orders priced by our engine at their own createdAt (E4)", () => {
  const db = createDb({
    menu,
    promotions,
    inventory,
    seedOrders: seed.orders as SeedOrder[],
    storage: memoryStorage(),
    storageKey: "seed-check",
    now: () => Date.now(),
    shouldFailReservation: () => false,
  });
  const orders = db.listOrders().body.orders as StoredOrder[];
  const byId = (id: string) => orders.find((o) => o.id === id)!;

  it.each([
    ["ORD-1001", 339, { id: "C2", amount: 5700 }],
    ["ORD-1002", 713, null],
    ["ORD-1003", 1271, { id: "C2", amount: 15000 }],
    ["ORD-1004", 578, null],
    ["ORD-1005", 866, { id: "C2", amount: 14550 }],
    ["ORD-1006", 1228, null],
  ])("%s → payable %i BDT", (id, payable, cartDiscount) => {
    expect(byId(id).payableBDT).toBe(payable);
    expect(byId(id).totals.cartDiscount).toEqual(cartDiscount);
  });

  it("ORD-1006: code entered after 11:00 is recorded as not applied; 1,169.50 < 1,200 so no C1", () => {
    expect(byId("ORD-1006").coupon).toEqual({
      code: "MORNING15",
      applied: false,
      reason: "Only valid before 11:00 (Asia/Dhaka)",
    });
    expect(byId("ORD-1006").totals.subtotal).toBe(116950);
    expect(byId("ORD-1002").coupon).toBeNull();
  });
});
