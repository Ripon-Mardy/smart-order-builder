import { delay, http, HttpResponse } from "msw";
import type { Menu, Selection } from "../types/menu";
import type { Promotions } from "../types/promotions";
import type { CartInput } from "../features/engine/pricing";
import type { Db, DbResult, PaymentMethod } from "./db";

/**
 * MSW handlers: thin HTTP wrappers around the db. Every JSON response carries
 * `serverTime` so the client can keep its clock offset. The price endpoint's
 * latency and failures are injected, so tests can make them deterministic.
 */

export interface PriceChaos {
  /** Server latency for /api/price in ms (real app: random 200–1500). */
  latencyMs: () => number;
  /** True when this /api/price call should fail (real app: 15% of calls). */
  shouldFail: () => boolean;
}

/** Random 200–1500 ms latency and 15% failures, as the brief specifies. */
export const randomPriceChaos = (random: () => number = Math.random): PriceChaos => ({
  latencyMs: () => 200 + Math.floor(random() * 1300),
  shouldFail: () => random() < 0.15,
});

interface ItemBody {
  options: Selection;
  qty: number;
}

interface CheckoutBody {
  paymentMethod: PaymentMethod;
  couponCode: string | null;
  /** Payable the customer saw (poisha); null skips the price-changed check. */
  expectedPayable: number | null;
}

export const createHandlers = (
  db: Db,
  catalog: { menu: Menu; promotions: Promotions },
  chaos: PriceChaos,
) => {
  /** JSON response with the server time added. */
  const send = ({ status, body }: DbResult) =>
    HttpResponse.json({ ...body, serverTime: db.now() }, { status });

  /** Idempotency-Key header, or null if the client didn't send one. */
  const keyOf = (request: Request) => request.headers.get("Idempotency-Key");

  const missingKey = () => send({ status: 400, body: { error: "Missing Idempotency-Key header" } });

  return [
    http.get("/api/menu", () => send({ status: 200, body: { ...catalog } })),

    http.get("/api/stock", () => send(db.getStock())),

    http.get("/api/cart", () => send(db.getCart())),

    http.post("/api/cart", async ({ request }) => {
      const key = keyOf(request);
      if (!key) return missingKey();
      const { options, qty } = (await request.json()) as ItemBody;
      return send(db.addLine(key, options, qty));
    }),

    http.put("/api/cart/:id", async ({ request, params }) => {
      const { options, qty } = (await request.json()) as ItemBody;
      return send(db.updateLine(String(params.id), options, qty));
    }),

    http.delete("/api/cart/:id", ({ params }) => send(db.removeLine(String(params.id)))),

    http.post("/api/price", async ({ request }) => {
      const cart = (await request.json()) as CartInput;
      await delay(chaos.latencyMs());
      if (chaos.shouldFail()) return send({ status: 503, body: { error: "Price service unavailable" } });
      return send(db.price(cart));
    }),

    http.post("/api/coupons/validate", async ({ request }) => {
      const { code } = (await request.json()) as { code: string };
      return send(db.checkCoupon(code));
    }),

    http.post("/api/checkout", async ({ request }) => {
      const key = keyOf(request);
      if (!key) return missingKey();
      const body = (await request.json()) as CheckoutBody;
      return send(db.checkout(key, body.paymentMethod, body.couponCode, body.expectedPayable));
    }),

    http.get("/api/orders", () => send(db.listOrders())),
  ];
};
