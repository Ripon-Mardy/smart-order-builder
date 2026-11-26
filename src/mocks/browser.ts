import { setupWorker } from "msw/browser";
import { createHandlers, randomPriceChaos } from "./handlers";
import { createDb, type SeedOrder } from "./db";
import { menu } from "./data/menu";
import { promotions } from "./data/promotions";
import { inventory } from "./data/inventory";
import seed from "./data/orders.seed.json";

const SERVER_CLOCK_AHEAD_MS = 90_000;

const RESERVATION_FAILURE_RATE = 0.1;

const db = createDb({
  menu,
  promotions,
  inventory,
  seedOrders: seed.orders as SeedOrder[],
  storage: window.localStorage,
  storageKey: "byb.db.v1",
  now: () => Date.now() + SERVER_CLOCK_AHEAD_MS,
  shouldFailReservation: () => Math.random() < RESERVATION_FAILURE_RATE,
});

export const worker = setupWorker(
  ...createHandlers(db, { menu, promotions }, randomPriceChaos()),
);
