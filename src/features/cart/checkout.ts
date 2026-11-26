import type { Menu, Selection } from "../../types/menu";
import { priceOrder, type CartRule, type CouponReason } from "../orders/engine";

export interface QuoteItem {
  selection?: Selection;
  unitPrice: number;
  quantity: number;
}

export interface Quote {
  subtotal: number;
  /** P2 + the winning cart rule. */
  discount: number;
  discounted: number;
  vat: number;
  /** discounted + VAT, to the paisa. */
  unrounded: number;
  /** Whole BDT, rounded half-up. */
  payable: number;
  /** Per-item unit price before discounts, same order as the input. */
  unitPrices: number[];
  /** Which rules make up the discount, e.g. ["P2", "MORNING15"]. */
  discountRules: string[];
  /** Why an entered coupon gives no discount right now, if it doesn't. */
  couponError: string | null;
}

export const COUPON_ERROR: Record<CouponReason, string> = {
  unknown: "Coupon not found",
  after_cutoff: "Coupon expired",
  below_minimum: "Not valid for this cart",
  outranked: "A bigger discount already applies",
};

const RULE_LABEL: Record<Exclude<CartRule, "coupon">, string> = {
  P1: "P1 combo",
  C1: "C1",
};

/**
 * Prices the cart with the same engine the server and the Orders page use.
 * Items without a stored selection fall back to their stored unit price.
 */
export const quote = (
  menu: Menu,
  items: QuoteItem[],
  couponCode: string | null,
  now: number,
): Quote => {
  const { lines, pricing: p } = priceOrder(menu, {
    lines: items.map((i) =>
      i.selection
        ? { qty: i.quantity, options: i.selection }
        : { qty: i.quantity, options: {}, fixedUnit: Math.round(i.unitPrice * 100) },
    ),
    couponCode,
    at: now,
  });

  const discountRules = [
    ...(p.extrasDiscount > 0 ? ["P2"] : []),
    ...(p.cartRule === "coupon"
      ? [p.coupon?.code ?? "Coupon"]
      : p.cartRule
        ? [RULE_LABEL[p.cartRule]]
        : []),
  ];

  return {
    subtotal: p.subtotal / 100,
    discount: p.discount / 100,
    discounted: (p.subtotal - p.discount) / 100,
    vat: p.vat / 100,
    unrounded: p.total / 100,
    payable: p.payable / 100,
    unitPrices: lines.map((l) => l.unitSubtotal / 100),
    discountRules,
    couponError: p.coupon?.reason ? COUPON_ERROR[p.coupon.reason] : null,
  };
};
