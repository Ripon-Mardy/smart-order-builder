import type { StoredOrder } from "../../types/orders";
import { divideHalfUp } from "../engine/money";
import { zonedDate } from "../engine/time";

/**
 * Pure stats over the stored orders. Used by the Orders page and as the
 * Sales assistant's tools. Money is integer poisha; dates are calendar days
 * in the given time zone.
 */

/** How many orders there are. */
export const countOrders = (orders: StoredOrder[]): number => orders.length;

/** Sum of every order's payable (poisha). */
export const totalRevenue = (orders: StoredOrder[]): number =>
  orders.reduce((sum, o) => sum + o.totals.payable, 0);

/** Units sold per option: line qty × option qty, summed over all orders. */
export const optionUnits = (orders: StoredOrder[]): Map<string, number> => {
  const units = new Map<string, number>();
  for (const order of orders) {
    for (const line of order.lines) {
      for (const [optionId, optionQty] of Object.entries(line.options)) {
        units.set(optionId, (units.get(optionId) ?? 0) + optionQty * line.qty);
      }
    }
  }
  return units;
};

/** The option with the most units sold (first one seen wins a tie), or null with no orders. */
export const bestSellingOption = (
  orders: StoredOrder[],
): { optionId: string; units: number } | null => {
  let best: { optionId: string; units: number } | null = null;
  for (const [optionId, units] of optionUnits(orders)) {
    if (best === null || units > best.units) best = { optionId, units };
  }
  return best;
};

/** Revenue (poisha) per payment method label, e.g. { card: 214500, … }. */
export const revenueByPaymentMethod = (orders: StoredOrder[]): Record<string, number> => {
  const revenue: Record<string, number> = {};
  for (const order of orders) {
    revenue[order.paymentMethod] = (revenue[order.paymentMethod] ?? 0) + order.totals.payable;
  }
  return revenue;
};

/** Average payable per order (poisha, rounded half up); 0 with no orders. */
export const averageOrderValue = (orders: StoredOrder[]): number =>
  orders.length === 0 ? 0 : divideHalfUp(totalRevenue(orders), orders.length);

/** Orders where a coupon code was entered vs where it actually applied (optionally one code). */
export const couponUsage = (orders: StoredOrder[], code?: string) => {
  const wanted = code?.trim().toUpperCase();
  const entered = orders.filter(
    (o) => o.coupon !== null && (wanted === undefined || o.coupon.code === wanted),
  );
  const applied = entered.filter((o) => o.coupon?.applied);
  return {
    entered: entered.length,
    applied: applied.length,
    appliedIds: applied.map((o) => o.id),
    notAppliedIds: entered.filter((o) => !o.coupon?.applied).map((o) => o.id),
  };
};

/** Orders placed on one calendar day ("2026-11-21") in the given time zone. */
export const ordersOnDate = (orders: StoredOrder[], date: string, timeZone: string): StoredOrder[] =>
  orders.filter((o) => zonedDate(Date.parse(o.createdAt), timeZone) === date);
