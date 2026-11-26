import type { StoredOrder } from "../../types/orders";
import type { PaymentMethod } from "../../types/cart";
import type { FlatOverSubtotalDiscount, Promotions } from "../../types/promotions";
import { formatBdt, formatWholeBdt } from "../engine/money";

/** Display helpers for stored orders. Money in poisha; times shown in the menu's zone. */

/** 48000 → "480.00" */
export const bdt = formatBdt;
/** 122800 → "1,228" (payable is already whole BDT) */
export const bdtWhole = formatWholeBdt;

/** "26 Nov · 04:45" in the given time zone, whatever the browser's zone is. */
export const dateTimeIn = (iso: string, timeZone: string): string => {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short" }).format(date);
  return `${day} · ${timeIn(iso, timeZone)}`;
};

/** "04:45" in the given time zone. */
export const timeIn = (iso: string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(iso),
  );

/** Payment method labels (the method is only a label on the order). */
export const METHOD_LABEL: Record<PaymentMethod, string> = {
  card: "Card",
  bkash: "bKash",
  cash: "Cash",
};

/** Items in an order: Σ line qty. */
export const itemCount = (order: StoredOrder): number =>
  order.lines.reduce((sum, l) => sum + l.qty, 0);

/** Why an entered coupon wasn't applied (for the "Not applied" tooltip), or null. */
export const couponNotAppliedReason = (order: StoredOrder): string | null =>
  order.coupon && !order.coupon.applied ? order.coupon.reason : null;

/** Item-level discounts summed over the order, e.g. [{ id: "P1", amount: 7550 }]. */
const itemDiscountTotals = (order: StoredOrder) => {
  const totals = new Map<string, number>();
  for (const line of order.lines) {
    for (const d of line.itemDiscounts) totals.set(d.id, (totals.get(d.id) ?? 0) + d.amount * line.qty);
  }
  return [...totals].map(([id, amount]) => ({ id, amount }));
};

/** What the threshold discount (C1) did on this order, in words. */
const thresholdSentence = (order: StoredOrder, threshold: FlatOverSubtotalDiscount): string => {
  const { subtotal, cartDiscount } = order.totals;
  const min = bdtWhole(threshold.minSubtotal);
  if (subtotal < threshold.minSubtotal) return `subtotal ${bdt(subtotal)} is under ${min}, so no ${threshold.id}`;
  if (cartDiscount?.id === threshold.id) return `${threshold.id} applied: −${bdt(cartDiscount.amount)}`;
  return `subtotal reaches ${min}, but ${cartDiscount?.id ?? "another discount"} gives more than ${threshold.id}`;
};

/**
 * Explains the order's discounts, e.g. "MORNING15 entered at 04:45 and
 * applied: −72.00; subtotal 480.00 is under 1,200, so no C1." Built only from
 * the stored order and the promotions config. Null when no coupon was entered.
 */
export const explainOrder = (order: StoredOrder, promotions: Promotions, timeZone: string): string | null => {
  const coupon = order.coupon;
  if (!coupon) return null;
  const at = timeIn(order.createdAt, timeZone);
  const parts = [
    coupon.applied
      ? `${coupon.code} entered at ${at} and applied: −${bdt(order.totals.cartDiscount?.amount ?? 0)}`
      : `${coupon.code} entered at ${at} — ${coupon.reason ?? "not valid"}, not applied`,
  ];
  for (const d of promotions.cartDiscounts) {
    if (d.type === "flatOverSubtotal") parts.push(thresholdSentence(order, d));
  }
  for (const d of itemDiscountTotals(order)) parts.push(`${d.id}: −${bdt(d.amount)}`);
  return `${parts.join("; ")}.`;
};
