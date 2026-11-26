import { delay, http, HttpResponse, passthrough } from "msw";
import { menu } from "./data/menu";
import seed from "./data/orders.seed.json";
import { checkCoupon, findCoupon } from "../features/cart/coupons";
import { HOLD_MS } from "../features/cart/CartContext";
import {
  dhakaIso,
  toStoredOrder,
  type OrderInput,
  type StoredOrder,
} from "../features/orders/engine";
import type { OrderRequest } from "../service/checkout.service";

/* ---------------- order store ---------------- */

// New orders live in the browser (the mock "database"); seeds are re-priced on read.
const STORE_KEY = "byb.orders.v1";

const loadPlaced = (): StoredOrder[] => {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]") as StoredOrder[];
  } catch {
    return [];
  }
};

const savePlaced = (orders: StoredOrder[]) => {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(orders));
  } catch {
    /* storage unavailable — order is still returned to the client */
  }
};

// The JSON's optional option keys widen to `number | undefined`; it is plain data.
const seedInputs = seed.orders as unknown as Omit<OrderInput, "source">[];

const seedOrders = (): StoredOrder[] =>
  seedInputs.map((o) => toStoredOrder(menu, { ...o, source: "seed" }));

const allOrders = () => [...seedOrders(), ...loadPlaced()];

const nextOrderId = () => {
  const max = Math.max(
    1000,
    ...allOrders().map((o) => Number(o.id.replace(/\D/g, "")) || 0),
  );
  return `ORD-${max + 1}`;
};

/* ---------------- handlers ---------------- */

export const handlers = [
  http.get("/api/menu", () => HttpResponse.json(menu)),

  // Real endpoint on the Vite server (holds the Gemini key) — let it through.
  http.post("/api/assistant/*", () => passthrough()),

  http.get("/api/time", () => HttpResponse.json({ now: Date.now() })),

  http.get("/api/orders", () => HttpResponse.json(allOrders())),

  http.post("/api/coupons/validate", async ({ request }) => {
    await delay(500);
    const { code, subtotal } = (await request.json()) as {
      code: string;
      subtotal: number;
    };
    const coupon = findCoupon(code);
    if (!coupon)
      return HttpResponse.json({ error: "Coupon not found" }, { status: 422 });
    const check = checkCoupon(coupon, subtotal, Date.now());
    if (!check.ok)
      return HttpResponse.json({ error: check.reason }, { status: 422 });
    return HttpResponse.json({ code: coupon.code });
  }),

  http.post("/api/orders", async ({ request }) => {
    await delay(900);
    const body = (await request.json()) as OrderRequest;
    const now = Date.now();

    // Drop expired holds, then re-price from the menu at server time.
    const live = body.items.filter((i) => now < i.addedAt + HOLD_MS);
    if (live.length === 0)
      return HttpResponse.json(
        { code: "nothing_to_order", error: "Every item's hold has expired" },
        { status: 422 },
      );

    const input: OrderInput = {
      id: nextOrderId(),
      createdAt: dhakaIso(now),
      source: "checkout",
      paymentMethod: body.method,
      couponCode: body.coupon,
      lines: live.map((i) =>
        i.selection
          ? { qty: i.quantity, options: i.selection }
          : { qty: i.quantity, options: {}, fixedUnit: Math.round(i.unitPrice * 100) },
      ),
    };
    const order = toStoredOrder(menu, input);
    const payable = order.pricing.payable / 100;

    if (payable !== body.expectedPayable)
      return HttpResponse.json({ code: "price_changed", payable }, { status: 409 });

    savePlaced([...loadPlaced(), order]);
    return HttpResponse.json(
      {
        orderId: order.id,
        payable,
        unrounded: order.pricing.total / 100,
        method: body.method,
        itemCount: live.reduce((s, i) => s + i.quantity, 0),
      },
      { status: 201 },
    );
  }),
];
