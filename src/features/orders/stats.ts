import type { StoredOrder } from "../../types/orders";
import { divideHalfUp } from "../engine/money";
import { zonedDate } from "../engine/time";

export const countOrders = (orders: StoredOrder[]): number => orders.length;

export const totalRevenue = (orders: StoredOrder[]): number =>
  orders.reduce((sum, o) => sum + o.totals.payable, 0);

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

export const bestSellingOption = (
  orders: StoredOrder[],
): { optionId: string; units: number } | null => {
  let best: { optionId: string; units: number } | null = null;
  for (const [optionId, units] of optionUnits(orders)) {
    if (best === null || units > best.units) best = { optionId, units };
  }
  return best;
};

export const revenueByPaymentMethod = (
  orders: StoredOrder[],
): Record<string, number> => {
  const revenue: Record<string, number> = {};
  for (const order of orders) {
    revenue[order.paymentMethod] =
      (revenue[order.paymentMethod] ?? 0) + order.totals.payable;
  }
  return revenue;
};

export const averageOrderValue = (orders: StoredOrder[]): number =>
  orders.length === 0 ? 0 : divideHalfUp(totalRevenue(orders), orders.length);

export const couponUsage = (orders: StoredOrder[], code?: string) => {
  const wanted = code?.trim().toUpperCase();
  const entered = orders.filter(
    (o) =>
      o.coupon !== null && (wanted === undefined || o.coupon.code === wanted),
  );
  const applied = entered.filter((o) => o.coupon?.applied);
  return {
    entered: entered.length,
    applied: applied.length,
    appliedIds: applied.map((o) => o.id),
    notAppliedIds: entered.filter((o) => !o.coupon?.applied).map((o) => o.id),
  };
};

export const ordersOnDate = (
  orders: StoredOrder[],
  date: string,
  timeZone: string,
): StoredOrder[] =>
  orders.filter((o) => zonedDate(Date.parse(o.createdAt), timeZone) === date);
