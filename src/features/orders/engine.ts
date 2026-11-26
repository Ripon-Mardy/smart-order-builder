import type { Menu, Selection } from "../../types/menu";
import { price } from "../engine/pricing";
import { findCoupon, type PaymentMethod } from "../cart/coupons";
import { zonedMinutes } from "../engine/time";

// LEGACY: removed when checkout and orders move to priceCart.
const dhakaMinutes = (epochMs: number) => zonedMinutes(epochMs, "Asia/Dhaka");

/**
 * Order pricing, shared by checkout, the mock server and the Orders page.
 * All money is integer poisha (1 BDT = 100 poisha).
 *
 * Rules:
 *  - P2 (every 3rd extra free) always applies, per item.
 *  - Cart level, only the single largest of these applies:
 *      P1  10% combo on items with bread + eggs + protein
 *      C1  100.00 off a subtotal of 1,200.00 or more
 *      the entered coupon (e.g. MORNING15, 15% before 11:00 Dhaka)
 *  - VAT 5% on subtotal − discount; payable rounds half-up to whole BDT.
 */

export const C1_MIN_SUBTOTAL = 120_000;
export const C1_AMOUNT = 10_000;
export const VAT_RATE = 0.05;

/** Seed data uses short option ids; map them onto the menu's ids. */
const OPTION_ALIASES: Record<string, string> = {
  sausage: "chicken-sausage",
  bacon: "beef-bacon",
  hashbrown: "hash-brown",
  beans: "baked-beans",
};

export const normalizeOptions = (options: Selection): Selection =>
  Object.fromEntries(
    Object.entries(options).map(([id, n]) => [OPTION_ALIASES[id] ?? id, n]),
  );

const toPoisha = (bdt: number) => Math.round(bdt * 100);
const halfUp = (n: number) => Math.floor(n + 0.5);

export type CartRule = "P1" | "C1" | "coupon";
export type CouponReason = "unknown" | "after_cutoff" | "below_minimum" | "outranked";

export interface OrderLineInput {
  qty: number;
  options: Selection;
  /** Fixed unit price in poisha for lines with no stored options (legacy carts). */
  fixedUnit?: number;
}

export interface PricedLine {
  qty: number;
  options: Selection;
  unitSubtotal: number;
  unitExtrasFree: number;
  comboEligible: boolean;
  lineSubtotal: number;
}

export interface OrderPricing {
  subtotal: number;
  /** P2, summed over lines. */
  extrasDiscount: number;
  /** What each cart-level rule would give; 0 when it doesn't qualify. */
  cartCandidates: Record<CartRule, number>;
  cartRule: CartRule | null;
  cartDiscount: number;
  coupon: null | { code: string; applied: boolean; reason: CouponReason | null };
  /** extrasDiscount + cartDiscount */
  discount: number;
  vat: number;
  /** Unrounded total, to the poisha. */
  total: number;
  /** Whole BDT, rounded half-up, in poisha. */
  payable: number;
}

export const priceLine = (menu: Menu, line: OrderLineInput): PricedLine => {
  const options = normalizeOptions(line.options);
  if (line.fixedUnit !== undefined) {
    return {
      qty: line.qty,
      options,
      unitSubtotal: line.fixedUnit,
      unitExtrasFree: 0,
      comboEligible: false,
      lineSubtotal: line.fixedUnit * line.qty,
    };
  }
  const p = price(options, menu);
  const unitSubtotal = toPoisha(p.subtotal);
  return {
    qty: line.qty,
    options,
    unitSubtotal,
    unitExtrasFree: toPoisha(p.extrasDiscount),
    comboEligible: p.comboMet,
    lineSubtotal: unitSubtotal * line.qty,
  };
};

export const priceOrder = (
  menu: Menu,
  input: { lines: OrderLineInput[]; couponCode: string | null; at: number },
): { lines: PricedLine[]; pricing: OrderPricing } => {
  const lines = input.lines.map((l) => priceLine(menu, l));
  const subtotal = lines.reduce((s, l) => s + l.lineSubtotal, 0);
  const extrasDiscount = lines.reduce((s, l) => s + l.unitExtrasFree * l.qty, 0);
  const afterExtras = subtotal - extrasDiscount;

  const p1 = lines.reduce(
    (s, l) => s + (l.comboEligible ? halfUp(l.unitSubtotal * 0.1) * l.qty : 0),
    0,
  );
  const c1 = subtotal >= C1_MIN_SUBTOTAL ? Math.min(C1_AMOUNT, afterExtras) : 0;

  let couponAmount = 0;
  let couponReason: CouponReason | null = null;
  const code = input.couponCode?.trim().toUpperCase() || null;
  if (code) {
    const c = findCoupon(code);
    if (!c) couponReason = "unknown";
    else if (
      c.validBeforeDhakaMin !== undefined &&
      dhakaMinutes(input.at) >= c.validBeforeDhakaMin
    )
      couponReason = "after_cutoff";
    else if (c.minSubtotal && subtotal < toPoisha(c.minSubtotal))
      couponReason = "below_minimum";
    else
      couponAmount =
        c.kind === "percent"
          ? halfUp((afterExtras * c.value) / 100)
          : Math.min(afterExtras, toPoisha(c.value));
  }

  const cartCandidates = { P1: p1, C1: c1, coupon: couponAmount };
  // Ties go to the coupon the customer entered, then C1, then P1.
  const ranked = (["coupon", "C1", "P1"] as const).filter((r) => cartCandidates[r] > 0);
  const cartRule = ranked.reduce<CartRule | null>(
    (best, r) => (best === null || cartCandidates[r] > cartCandidates[best] ? r : best),
    null,
  );
  const cartDiscount = cartRule ? cartCandidates[cartRule] : 0;
  if (code && couponAmount > 0 && cartRule !== "coupon") couponReason = "outranked";

  const discount = extrasDiscount + cartDiscount;
  const vat = halfUp((subtotal - discount) * VAT_RATE);
  const total = subtotal - discount + vat;

  return {
    lines,
    pricing: {
      subtotal,
      extrasDiscount,
      cartCandidates,
      cartRule,
      cartDiscount,
      coupon: code
        ? { code, applied: cartRule === "coupon", reason: couponReason }
        : null,
      discount,
      vat,
      total,
      payable: halfUp(total / 100) * 100,
    },
  };
};

/* ---------------- stored orders ---------------- */

export interface StoredOrder {
  id: string;
  /** ISO 8601 with the Dhaka offset, e.g. 2026-11-26T04:45:12+06:00 */
  createdAt: string;
  source: "seed" | "checkout";
  paymentMethod: PaymentMethod;
  currency: "BDT";
  moneyUnit: "poisha";
  couponCode: string | null;
  lines: PricedLine[];
  pricing: OrderPricing;
}

export interface OrderInput {
  id: string;
  createdAt: string;
  source: StoredOrder["source"];
  paymentMethod: PaymentMethod;
  couponCode: string | null;
  lines: OrderLineInput[];
}

/** Price an order at its own createdAt time and shape it for storage. */
export const toStoredOrder = (menu: Menu, o: OrderInput): StoredOrder => {
  const { lines, pricing } = priceOrder(menu, {
    lines: o.lines,
    couponCode: o.couponCode,
    at: Date.parse(o.createdAt),
  });
  return {
    id: o.id,
    createdAt: o.createdAt,
    source: o.source,
    paymentMethod: o.paymentMethod,
    currency: "BDT",
    moneyUnit: "poisha",
    couponCode: o.couponCode,
    lines,
    pricing,
  };
};

/** Epoch ms → "2026-11-26T04:45:12+06:00". */
export const dhakaIso = (epochMs: number) =>
  new Date(epochMs + 6 * 3_600_000).toISOString().slice(0, 19) + "+06:00";
