import type { Menu } from "../../types/menu";
import type { StoredOrder } from "../../types/orders";
import { findOption } from "../engine/pricing";
import { formatBdt, formatWholeBdt } from "../engine/money";
import {
  averageOrderValue,
  bestSellingOption,
  countOrders,
  couponUsage,
  ordersOnDate,
  revenueByPaymentMethod,
  totalRevenue,
} from "../orders/stats";

/**
 * The Sales assistant's tools. Gemini sees only these declarations and picks
 * one; our code runs it on the latest orders and sends back the result. The
 * raw orders never go to the model. Money in results is pre-formatted BDT
 * (plus raw poisha), so the model never has to do arithmetic.
 */

export type ToolName =
  | "countOrders"
  | "totalRevenue"
  | "bestSellingOption"
  | "revenueByPaymentMethod"
  | "averageOrderValue"
  | "couponUsage"
  | "ordersOnDate";

export interface ToolCall {
  name: ToolName;
  args: Record<string, string>;
}

export type ToolResult = Record<string, unknown>;

/** Gemini function declarations (OpenAPI-style schema). */
export const FUNCTION_DECLARATIONS = [
  { name: "countOrders", description: "Number of orders, split into seed orders and new checkout orders." },
  { name: "totalRevenue", description: "Total revenue: the sum of every order's payable." },
  { name: "bestSellingOption", description: "The menu option with the most units sold (line qty × option qty)." },
  { name: "revenueByPaymentMethod", description: "Revenue per payment method (card, bKash, cash)." },
  { name: "averageOrderValue", description: "Average payable per order." },
  {
    name: "couponUsage",
    description: "How many orders entered a coupon code and how many actually got it applied.",
    parameters: {
      type: "object",
      properties: { code: { type: "string", description: "Coupon code; omit for all codes." } },
    },
  },
  {
    name: "ordersOnDate",
    description: "Orders and revenue on one calendar day in the shop's time zone.",
    parameters: {
      type: "object",
      properties: { date: { type: "string", description: "Day as YYYY-MM-DD." } },
      required: ["date"],
    },
  },
] as const;

const TOOL_NAMES: string[] = FUNCTION_DECLARATIONS.map((d) => d.name);

/** Is this a tool we declared? (The model could, in theory, name something else.) */
export const isToolName = (name: string): name is ToolName => TOOL_NAMES.includes(name);

/** "ordersOnDate(2026-11-21)" — how a call is shown in the chat chip. */
export const callLabel = (call: ToolCall): string => {
  const args = Object.values(call.args);
  return args.length ? `${call.name}(${args.join(", ")})` : call.name;
};

/** Plain-text list of what the assistant can answer (used in the "not in the data" reply). */
export const CAPABILITIES = [
  "how many orders",
  "total revenue",
  "the best-selling option",
  "revenue by payment method",
  "average order value",
  "coupon use",
  "orders on a date",
];

/** Run one tool on the given orders. The only place the assistant's numbers come from. */
export const runTool = (call: ToolCall, orders: StoredOrder[], menu: Menu): ToolResult => {
  switch (call.name) {
    case "countOrders": {
      const seed = orders.filter((o) => o.source === "seed").length;
      return { count: countOrders(orders), seed, new: orders.length - seed };
    }
    case "totalRevenue": {
      const revenue = totalRevenue(orders);
      return { revenueBdt: formatWholeBdt(revenue), revenuePoisha: revenue, orders: orders.length };
    }
    case "bestSellingOption": {
      const best = bestSellingOption(orders);
      return best
        ? { option: findOption(menu, best.optionId)?.name ?? best.optionId, optionId: best.optionId, units: best.units }
        : { option: null, units: 0 };
    }
    case "revenueByPaymentMethod": {
      const byMethod = revenueByPaymentMethod(orders);
      return {
        byMethodBdt: Object.fromEntries(Object.entries(byMethod).map(([m, p]) => [m, formatWholeBdt(p)])),
        byMethodPoisha: byMethod,
      };
    }
    case "averageOrderValue":
      return {
        averageBdt: formatBdt(averageOrderValue(orders)),
        revenueBdt: formatWholeBdt(totalRevenue(orders)),
        orders: orders.length,
      };
    case "couponUsage": {
      const code = call.args.code?.trim().toUpperCase() || undefined;
      return { code: code ?? "any", ...couponUsage(orders, code) };
    }
    case "ordersOnDate": {
      const day = ordersOnDate(orders, call.args.date ?? "", menu.timeZone);
      const revenue = totalRevenue(day);
      return {
        date: call.args.date,
        orders: day.length,
        revenueBdt: formatWholeBdt(revenue),
        revenuePoisha: revenue,
        ids: day.map((o) => o.id),
      };
    }
  }
};
