import type { PaymentMethod } from "../cart/coupons";
import type { StoredOrder } from "./engine";

/** Shared by the Orders page and the Sales assistant's tools. Money in poisha. */

export const revenueOf = (orders: StoredOrder[]) =>
  orders.reduce((s, o) => s + o.pricing.payable, 0);

export const revenueByMethod = (orders: StoredOrder[]) => {
  const out: Record<PaymentMethod, { poisha: number; orders: number }> = {
    card: { poisha: 0, orders: 0 },
    bkash: { poisha: 0, orders: 0 },
    cash: { poisha: 0, orders: 0 },
  };
  for (const o of orders) {
    out[o.paymentMethod].poisha += o.pricing.payable;
    out[o.paymentMethod].orders += 1;
  }
  return out;
};

/** Units sold per option id (option qty × line qty), best first; ties keep first-seen order. */
export const optionUnits = (orders: StoredOrder[]): [string, number][] => {
  const units = new Map<string, number>();
  for (const o of orders)
    for (const l of o.lines)
      for (const [id, n] of Object.entries(l.options))
        units.set(id, (units.get(id) ?? 0) + n * l.qty);
  return [...units].sort((a, b) => b[1] - a[1]);
};

export const couponUsage = (orders: StoredOrder[], code: string) => {
  const entered = orders.filter((o) => o.pricing.coupon?.code === code.toUpperCase());
  return {
    entered: entered.map((o) => o.id),
    applied: entered.filter((o) => o.pricing.coupon?.applied).map((o) => o.id),
    notApplied: entered.filter((o) => !o.pricing.coupon?.applied).map((o) => o.id),
  };
};

const dateKeyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "2026-11-21" — the calendar date in Asia/Dhaka. */
export const dhakaDateKey = (dateOrMs: string | number) =>
  dateKeyFmt.format(new Date(dateOrMs));
