import type { StoredOrder } from "../orders/engine";
import { bdtWhole, num2 } from "../orders/format";
import {
  couponUsage,
  dhakaDateKey,
  optionUnits,
  revenueByMethod,
  revenueOf,
} from "../orders/stats";
import type { ToolResult } from "./phrase";
import type { ToolCall } from "./tools";

/**
 * Runs a sales tool against the orders JSON. This is the only place numbers
 * come from; the model just picks the tool and phrases the result.
 * Raw money stays in poisha; the *Bdt fields are what the sentence may quote.
 */
export const runTool = (
  call: ToolCall,
  orders: StoredOrder[],
  optionName: (id: string) => string,
): ToolResult => {
  const revenue = revenueOf(orders);

  switch (call.name) {
    case "countOrders": {
      const seed = orders.filter((o) => o.source === "seed").length;
      return { count: orders.length, seed, new: orders.length - seed };
    }
    case "totalRevenue":
      return { revenuePoisha: revenue, revenueBdt: bdtWhole(revenue), orders: orders.length };
    case "bestSellingOption": {
      const [best, second] = optionUnits(orders);
      return {
        optionId: best?.[0] ?? null,
        option: best ? optionName(best[0]) : null,
        units: best?.[1] ?? 0,
        runnerUp: second ? { option: optionName(second[0]), units: second[1] } : null,
      };
    }
    case "revenueByPaymentMethod": {
      const m = revenueByMethod(orders);
      return {
        cardBdt: bdtWhole(m.card.poisha),
        bkashBdt: bdtWhole(m.bkash.poisha),
        cashBdt: bdtWhole(m.cash.poisha),
        ordersByMethod: { card: m.card.orders, bkash: m.bkash.orders, cash: m.cash.orders },
        poisha: { card: m.card.poisha, bkash: m.bkash.poisha, cash: m.cash.poisha },
      };
    }
    case "averageOrderValue":
      return {
        averageBdt: orders.length ? num2(revenue / 100 / orders.length) : null,
        revenueBdt: bdtWhole(revenue),
        orders: orders.length,
      };
    case "couponUsage": {
      const code = call.args.code ?? "MORNING15";
      const u = couponUsage(orders, code);
      return {
        code,
        entered: u.entered.length,
        applied: u.applied.length,
        appliedIds: u.applied,
        notAppliedIds: u.notApplied,
      };
    }
    case "ordersOnDate": {
      const date = call.args.date;
      const day = orders.filter((o) => dhakaDateKey(o.createdAt) === date);
      const dayRevenue = revenueOf(day);
      return {
        date,
        orders: day.length,
        revenuePoisha: dayRevenue,
        revenueBdt: bdtWhole(dayRevenue),
        ids: day.map((o) => o.id),
      };
    }
    case "notInData":
      return { reason: call.args.reason };
  }
};
