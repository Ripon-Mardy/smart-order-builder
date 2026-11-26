import { createDb, type KeyValueStorage, type SeedOrder } from "../db";
import { menu } from "../data/menu";
import { promotions } from "../data/promotions";
import { inventory } from "../data/inventory";
import seed from "../data/orders.seed.json";

/** In-memory stand-in for localStorage, shared between db instances to simulate a reload. */
export const memoryStorage = (): KeyValueStorage => {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
};

/** A clock tests can move forward by hand. */
export const manualClock = (start: number) => {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

/** Db wired to fixtures with a controllable clock, failure switch and storage. */
export const makeTestDb = (
  options: {
    clock?: ReturnType<typeof manualClock>;
    storage?: KeyValueStorage;
    failReservation?: () => boolean;
  } = {},
) => {
  const clock = options.clock ?? manualClock(Date.parse("2026-11-26T09:00:00+06:00"));
  const storage = options.storage ?? memoryStorage();
  const db = createDb({
    menu,
    promotions,
    inventory,
    seedOrders: seed.orders as SeedOrder[],
    storage,
    storageKey: "test-db",
    now: clock.now,
    shouldFailReservation: options.failReservation ?? (() => false),
  });
  return { db, clock, storage };
};

/** Available units of one ingredient, read the way the UI reads it. */
export const availableOf = (db: ReturnType<typeof makeTestDb>["db"], ingredientId: string): number => {
  const { ingredients } = db.getStock().body as { ingredients: { id: string; available: number }[] };
  return ingredients.find((i) => i.id === ingredientId)?.available ?? NaN;
};
