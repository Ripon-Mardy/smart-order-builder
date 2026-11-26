import type { Ingredient, Menu, Selection } from "../types/menu";
import type { Promotions } from "../types/promotions";
import { validate } from "../features/engine/validate";
import {
  addCounts,
  findShortages,
  formatShortages,
  ingredientsFor,
  stockCounts,
  subtractCounts,
  type IngredientCounts,
  type Shortage,
} from "../features/engine/stock";
import { priceCart, type CartInput, type CartPrice, type PricedLine } from "../features/engine/pricing";
import { zonedIso } from "../features/engine/time";

/**
 * The mock server's database: stock, cart lines (reservations), orders and
 * idempotency keys. Every mutating call checks everything first and only
 * then changes state, so a refused or failed call leaves nothing behind.
 * Clock, randomness and storage are injected so tests are deterministic.
 */

export type PaymentMethod = "card" | "bkash" | "cash";

export interface CartLine {
  id: string;
  options: Selection;
  qty: number;
  /** Ingredients this line holds while active. */
  allocation: IngredientCounts;
  reservedAt: number;
  expiresAt: number;
  /** "expired" lines hold nothing and are read-only (remove only). */
  status: "active" | "expired";
}

/** Stored order — the D6 shape. Money in poisha. */
export interface StoredOrder {
  id: string;
  createdAt: string;
  source: "seed" | "checkout";
  paymentMethod: PaymentMethod;
  currency: string;
  moneyUnit: "poisha";
  lines: PricedLine[];
  coupon: CartPrice["coupon"];
  totals: CartPrice["totals"];
  payableBDT: number;
}

export interface SeedOrder {
  id: string;
  createdAt: string;
  paymentMethod: string;
  couponCode: string | null;
  lines: { qty: number; options: Selection }[];
}

interface DbState {
  /** Unsold units per ingredient (sold stock is gone for good). */
  stock: IngredientCounts;
  lines: CartLine[];
  orders: StoredOrder[];
  /** Add-to-cart idempotency key → the line it created. */
  addKeys: Record<string, CartLine>;
  /** Pay idempotency key → the order it created. */
  payKeys: Record<string, StoredOrder>;
  nextLineNumber: number;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface DbDeps {
  menu: Menu;
  promotions: Promotions;
  inventory: Ingredient[];
  seedOrders: SeedOrder[];
  storage: KeyValueStorage;
  storageKey: string;
  /** Server time in ms. */
  now: () => number;
  /** Returns true when a reservation should fail (simulated outage). Called before any mutation. */
  shouldFailReservation: () => boolean;
}

/** Result of a db call: an HTTP status and a JSON body. */
export interface DbResult {
  status: number;
  body: Record<string, unknown>;
}

const ok = (body: Record<string, unknown>, status = 200): DbResult => ({ status, body });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}): DbResult => ({
  status,
  body: { error, ...extra },
});

export const createDb = (deps: DbDeps) => {
  const { menu, promotions, inventory } = deps;
  const holdMs = menu.reservationMinutes * 60_000;

  /* ---------------- persistence ---------------- */

  /** Price a seed order with our engine at its own createdAt, with its coupon. */
  const priceSeedOrder = (seed: SeedOrder): StoredOrder => {
    const cart: CartInput = { lines: seed.lines, couponCode: seed.couponCode };
    const price = priceCart(cart, menu, promotions, Date.parse(seed.createdAt));
    return toStoredOrder(seed.id, seed.createdAt, "seed", seed.paymentMethod as PaymentMethod, price, menu.currency);
  };

  /** Fresh state on first start: full stock, empty cart, priced seed orders. */
  const initialState = (): DbState => ({
    stock: stockCounts(inventory),
    lines: [],
    orders: deps.seedOrders.map(priceSeedOrder),
    addKeys: {},
    payKeys: {},
    nextLineNumber: 1,
  });

  /** Load the saved db, or start fresh if there is none (or it can't be read). */
  const load = (): DbState => {
    const raw = deps.storage.getItem(deps.storageKey);
    if (!raw) return initialState();
    try {
      return JSON.parse(raw) as DbState;
    } catch {
      return initialState();
    }
  };

  let state = load();

  /** Write the whole state after every mutation, so a refresh loses nothing. */
  const save = () => deps.storage.setItem(deps.storageKey, JSON.stringify(state));

  /* ---------------- stock & expiry ---------------- */

  /** Expire lines whose hold has run out. Their stock is released exactly once: on this status change. */
  const expireDue = () => {
    const now = deps.now();
    let changed = false;
    for (const line of state.lines) {
      if (line.status === "active" && now >= line.expiresAt) {
        line.status = "expired";
        line.allocation = {};
        changed = true;
      }
    }
    if (changed) save();
  };

  /** Stock held by active lines, optionally ignoring one line (its own allocation while editing). */
  const heldCounts = (exceptLineId?: string): IngredientCounts =>
    state.lines
      .filter((l) => l.status === "active" && l.id !== exceptLineId)
      .reduce<IngredientCounts>((sum, l) => addCounts(sum, l.allocation), {});

  /** Unsold stock minus what other lines hold — what a new or edited line may use. */
  const availableCounts = (exceptLineId?: string): IngredientCounts =>
    subtractCounts(state.stock, heldCounts(exceptLineId));

  /** Per-ingredient availability for the UI. */
  const stockView = () => {
    const available = availableCounts();
    return inventory.map((i) => ({ id: i.id, name: i.name, available: available[i.id] ?? 0 }));
  };

  /* ---------------- checks (no mutation) ---------------- */

  /** Problems with an item before any stock is touched: rules and quantity range. */
  const configProblem = (options: Selection, qty: number): DbResult | null => {
    const violations = validate(options, menu.groups, menu.rules);
    if (violations.length > 0) return fail(422, "Invalid configuration", { violations });
    if (!Number.isInteger(qty) || qty < 1 || qty > menu.maxItemQuantity) {
      return fail(422, `Quantity must be 1–${menu.maxItemQuantity}`);
    }
    return null;
  };

  /** 409 with every short ingredient, or null when it fits. */
  const stockProblem = (needed: IngredientCounts, available: IngredientCounts): DbResult | null => {
    const shortages: Shortage[] = findShortages(needed, available, inventory);
    return shortages.length > 0
      ? fail(409, formatShortages(shortages), { shortages, stock: stockView() })
      : null;
  };

  /* ---------------- cart ---------------- */

  /** Reserve a new line. Same idempotency key → the same line, no second reservation. */
  const addLine = (key: string, options: Selection, qty: number): DbResult => {
    expireDue();
    const existing = state.addKeys[key];
    if (existing) return ok({ line: existing, stock: stockView() });

    const problem = configProblem(options, qty);
    if (problem) return problem;
    // Simulated outage happens here, before any mutation: no phantom reservation.
    if (deps.shouldFailReservation()) return fail(503, "Reservation failed. Please retry.");
    const needed = ingredientsFor(options, qty, menu);
    const short = stockProblem(needed, availableCounts());
    if (short) return short;

    const now = deps.now();
    const line: CartLine = {
      id: `L${state.nextLineNumber}`,
      options,
      qty,
      allocation: needed,
      reservedAt: now,
      expiresAt: now + holdMs,
      status: "active",
    };
    state = {
      ...state,
      lines: [...state.lines, line],
      addKeys: { ...state.addKeys, [key]: line },
      nextLineNumber: state.nextLineNumber + 1,
    };
    save();
    return ok({ line, stock: stockView() }, 201);
  };

  /** Swap a line's allocation for a new one in one step (net difference). Refused if expired. */
  const updateLine = (id: string, options: Selection, qty: number): DbResult => {
    expireDue();
    const line = state.lines.find((l) => l.id === id);
    if (!line) return fail(404, "Item not found");
    if (line.status === "expired") return fail(410, "Your reservation expired.");

    const problem = configProblem(options, qty);
    if (problem) return problem;
    if (deps.shouldFailReservation()) return fail(503, "Reservation failed. Please retry.");
    const needed = ingredientsFor(options, qty, menu);
    // The line's own allocation counts as available to itself.
    const short = stockProblem(needed, availableCounts(id));
    if (short) return short;

    const updated: CartLine = { ...line, options, qty, allocation: needed };
    state = { ...state, lines: state.lines.map((l) => (l.id === id ? updated : l)) };
    save();
    return ok({ line: updated, stock: stockView() });
  };

  /** Remove a line; an active line's stock goes back by no longer being held. */
  const removeLine = (id: string): DbResult => {
    expireDue();
    if (!state.lines.some((l) => l.id === id)) return fail(404, "Item not found");
    state = { ...state, lines: state.lines.filter((l) => l.id !== id) };
    save();
    return ok({ removed: id, stock: stockView() });
  };

  const getCart = (): DbResult => {
    expireDue();
    return ok({ lines: state.lines, stock: stockView() });
  };

  const getStock = (): DbResult => {
    expireDue();
    return ok({ ingredients: stockView() });
  };

  /* ---------------- price & coupon ---------------- */

  /** Price any cart at server time (used by the price preview). */
  const price = (cart: CartInput): DbResult => ok({ price: priceCart(cart, menu, promotions, deps.now()) });

  /** Coupon status against the active cart at server time. */
  const checkCoupon = (code: string): DbResult => {
    expireDue();
    const active = state.lines.filter((l) => l.status === "active");
    const result = priceCart({ lines: active, couponCode: code }, menu, promotions, deps.now());
    return ok({ coupon: result.coupon });
  };

  /* ---------------- checkout & orders ---------------- */

  /** Next order id after the highest existing one. */
  const nextOrderId = (): string => {
    const numbers = state.orders.map((o) => Number(o.id.replace(/\D/g, "")) || 0);
    return `ORD-${Math.max(1000, ...numbers) + 1}`;
  };

  /**
   * Turn every active line into one order, atomically. Reserved stock becomes
   * sold stock, expired lines are dropped, the cart empties. Same key → same order.
   */
  const checkout = (
    key: string,
    paymentMethod: PaymentMethod,
    couponCode: string | null,
    expectedPayable: number | null,
  ): DbResult => {
    expireDue();
    const previous = state.payKeys[key];
    if (previous) return ok({ order: previous });

    const active = state.lines.filter((l) => l.status === "active");
    if (active.length === 0) return fail(422, "Nothing to pay for: every item expired or the cart is empty.");
    const now = deps.now();
    const price = priceCart({ lines: active, couponCode }, menu, promotions, now);
    // Price is locked here, at server time. If the customer saw another price, ask first.
    if (expectedPayable !== null && expectedPayable !== price.totals.payable) {
      return fail(409, "Price changed", { code: "price_changed", payable: price.totals.payable });
    }

    const createdAt = zonedIso(now, menu.timeZone);
    const order = toStoredOrder(nextOrderId(), createdAt, "checkout", paymentMethod, price, menu.currency);
    const sold = active.reduce<IngredientCounts>((sum, l) => addCounts(sum, l.allocation), {});
    state = {
      ...state,
      stock: subtractCounts(state.stock, sold),
      lines: [],
      orders: [...state.orders, order],
      payKeys: { ...state.payKeys, [key]: order },
    };
    save();
    return ok({ order }, 201);
  };

  const listOrders = (): DbResult => ok({ orders: state.orders });

  return {
    now: deps.now,
    getCart,
    getStock,
    addLine,
    updateLine,
    removeLine,
    price,
    checkCoupon,
    checkout,
    listOrders,
  };
};

export type Db = ReturnType<typeof createDb>;

/** Build the stored (D6) order from a priced cart. */
const toStoredOrder = (
  id: string,
  createdAt: string,
  source: StoredOrder["source"],
  paymentMethod: PaymentMethod,
  price: CartPrice,
  currency: string,
): StoredOrder => ({
  id,
  createdAt,
  source,
  paymentMethod,
  currency,
  moneyUnit: "poisha",
  lines: price.lines,
  coupon: price.coupon,
  totals: price.totals,
  payableBDT: price.payableBDT,
});
