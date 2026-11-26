import type { Ingredient, Menu, Selection } from "../types/menu";
import type { Promotions } from "../types/promotions";
import { validate } from "../features/engine/validate";
import type { CartLine, PaymentMethod } from "../types/cart";
import type { StoredOrder } from "../types/orders";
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
import {
  priceCart,
  type CartInput,
  type CartPrice,
} from "../features/engine/pricing";
import { zonedIso } from "../features/engine/time";

export type { CartLine, PaymentMethod, StoredOrder };

export interface SeedOrder {
  id: string;
  createdAt: string;
  paymentMethod: string;
  couponCode: string | null;
  lines: { qty: number; options: Selection }[];
}

interface DbState {
  stock: IngredientCounts;
  lines: CartLine[];
  orders: StoredOrder[];

  addKeys: Record<string, CartLine>;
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
  now: () => number;

  shouldFailReservation: () => boolean;
}

export interface DbResult {
  status: number;
  body: Record<string, unknown>;
}

const ok = (body: Record<string, unknown>, status = 200): DbResult => ({
  status,
  body,
});
const fail = (
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
): DbResult => ({
  status,
  body: { error, ...extra },
});

export const createDb = (deps: DbDeps) => {
  const { menu, promotions, inventory } = deps;
  const holdMs = menu.reservationMinutes * 60_000;

  /* ---------------- persistence ---------------- */

  const priceSeedOrder = (seed: SeedOrder): StoredOrder => {
    const cart: CartInput = { lines: seed.lines, couponCode: seed.couponCode };
    const price = priceCart(cart, menu, promotions, Date.parse(seed.createdAt));
    return toStoredOrder(
      seed.id,
      seed.createdAt,
      "seed",
      seed.paymentMethod as PaymentMethod,
      price,
      menu.currency,
    );
  };

  const initialState = (): DbState => ({
    stock: stockCounts(inventory),
    lines: [],
    orders: deps.seedOrders.map(priceSeedOrder),
    addKeys: {},
    payKeys: {},
    nextLineNumber: 1,
  });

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

  const save = () =>
    deps.storage.setItem(deps.storageKey, JSON.stringify(state));

  /* ---------------- stock & expiry ---------------- */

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

  const heldCounts = (exceptLineId?: string): IngredientCounts =>
    state.lines
      .filter((l) => l.status === "active" && l.id !== exceptLineId)
      .reduce<IngredientCounts>((sum, l) => addCounts(sum, l.allocation), {});

  const availableCounts = (exceptLineId?: string): IngredientCounts =>
    subtractCounts(state.stock, heldCounts(exceptLineId));

  const stockView = () => {
    const available = availableCounts();
    return inventory.map((i) => ({
      id: i.id,
      name: i.name,
      available: available[i.id] ?? 0,
    }));
  };

  /* ---------------- checks (no mutation) ---------------- */

  const configProblem = (options: Selection, qty: number): DbResult | null => {
    const violations = validate(options, menu.groups, menu.rules);
    if (violations.length > 0)
      return fail(422, "Invalid configuration", { violations });
    if (!Number.isInteger(qty) || qty < 1 || qty > menu.maxItemQuantity) {
      return fail(422, `Quantity must be 1–${menu.maxItemQuantity}`);
    }
    return null;
  };

  const stockProblem = (
    needed: IngredientCounts,
    available: IngredientCounts,
  ): DbResult | null => {
    const shortages: Shortage[] = findShortages(needed, available, inventory);
    return shortages.length > 0
      ? fail(409, formatShortages(shortages), { shortages, stock: stockView() })
      : null;
  };

  /* ---------------- cart ---------------- */

  const addLine = (key: string, options: Selection, qty: number): DbResult => {
    expireDue();
    const existing = state.addKeys[key];
    if (existing) return ok({ line: existing, stock: stockView() });

    const problem = configProblem(options, qty);
    if (problem) return problem;

    if (deps.shouldFailReservation())
      return fail(503, "Reservation failed. Please retry.");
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

  const updateLine = (
    id: string,
    options: Selection,
    qty: number,
  ): DbResult => {
    expireDue();
    const line = state.lines.find((l) => l.id === id);
    if (!line) return fail(404, "Item not found");
    if (line.status === "expired")
      return fail(410, "Your reservation expired.");

    const problem = configProblem(options, qty);
    if (problem) return problem;
    if (deps.shouldFailReservation())
      return fail(503, "Reservation failed. Please retry.");
    const needed = ingredientsFor(options, qty, menu);
    // The line's own allocation counts as available to itself.
    const short = stockProblem(needed, availableCounts(id));
    if (short) return short;

    const updated: CartLine = { ...line, options, qty, allocation: needed };
    state = {
      ...state,
      lines: state.lines.map((l) => (l.id === id ? updated : l)),
    };
    save();
    return ok({ line: updated, stock: stockView() });
  };

  const removeLine = (id: string): DbResult => {
    expireDue();
    if (!state.lines.some((l) => l.id === id))
      return fail(404, "Item not found");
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

  const price = (cart: CartInput): DbResult =>
    ok({ price: priceCart(cart, menu, promotions, deps.now()) });

  const checkCoupon = (code: string): DbResult => {
    expireDue();
    const active = state.lines.filter((l) => l.status === "active");
    const result = priceCart(
      { lines: active, couponCode: code },
      menu,
      promotions,
      deps.now(),
    );
    return ok({ coupon: result.coupon });
  };

  /* ---------------- checkout & orders ---------------- */

  const nextOrderId = (): string => {
    const numbers = state.orders.map(
      (o) => Number(o.id.replace(/\D/g, "")) || 0,
    );
    return `ORD-${Math.max(1000, ...numbers) + 1}`;
  };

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
    if (active.length === 0)
      return fail(
        422,
        "Nothing to pay for: every item expired or the cart is empty.",
      );
    const now = deps.now();
    const price = priceCart(
      { lines: active, couponCode },
      menu,
      promotions,
      now,
    );

    if (expectedPayable !== null && expectedPayable !== price.totals.payable) {
      return fail(409, "Price changed", {
        code: "price_changed",
        payable: price.totals.payable,
      });
    }

    const createdAt = zonedIso(now, menu.timeZone);
    const order = toStoredOrder(
      nextOrderId(),
      createdAt,
      "checkout",
      paymentMethod,
      price,
      menu.currency,
    );
    const sold = active.reduce<IngredientCounts>(
      (sum, l) => addCounts(sum, l.allocation),
      {},
    );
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
