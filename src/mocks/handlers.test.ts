// @vitest-environment jsdom
// jsdom gives the page an origin, which MSW's relative handler paths ("/api/...") resolve against.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { createHandlers, type PriceChaos } from "./handlers";
import { makeTestDb } from "./testing/testDb";
import { menu } from "./data/menu";
import { promotions } from "./data/promotions";
import { itemA } from "./data/acceptanceItems";

const BASE = window.location.origin;
let failPrice = false;
const chaos: PriceChaos = { latencyMs: () => 0, shouldFail: () => failPrice };
const { db, clock } = makeTestDb();
const server = setupServer(...createHandlers(db, { menu, promotions }, chaos));

beforeAll(() => server.listen());
afterEach(() => {
  failPrice = false;
});
afterAll(() => server.close());

const addToCart = (key: string | null) =>
  fetch(`${BASE}/api/cart`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    body: JSON.stringify({ options: itemA, qty: 1 }),
  });

describe("mock HTTP API", () => {
  it("TC-13 (HTTP) three concurrent Add to Cart requests with one key → one line", async () => {
    const responses = await Promise.all([addToCart("k1"), addToCart("k1"), addToCart("k1")]);
    const bodies = await Promise.all(responses.map((r) => r.json()));
    expect(new Set(bodies.map((b) => b.line.id)).size).toBe(1);
    const cart = await (await fetch(`${BASE}/api/cart`)).json();
    expect(cart.lines).toHaveLength(1);
  });

  it("refuses Add to Cart without an Idempotency-Key", async () => {
    expect((await addToCart(null)).status).toBe(400);
  });

  it("puts serverTime (the server clock) on every response", async () => {
    const body = await (await fetch(`${BASE}/api/stock`)).json();
    expect(body.serverTime).toBe(clock.now());
  });

  it("price endpoint can fail (503) and otherwise returns the engine's price", async () => {
    const request = () =>
      fetch(`${BASE}/api/price`, {
        method: "POST",
        body: JSON.stringify({ lines: [{ qty: 1, options: itemA }], couponCode: null }),
      });
    failPrice = true;
    expect((await request()).status).toBe(503);
    failPrice = false;
    const ok = await (await request()).json();
    expect(ok.price.totals.subtotal).toBe(38000);
  });
});
