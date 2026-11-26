import type { ToolCall, ToolResult } from "./tools";

/**
 * Safety net for the model's sentence: every number it writes must appear in
 * the tool result (or the question). If not, we show a fixed sentence built
 * from the result instead, so the bot can never invent a number.
 */

/** Every number in a text, commas removed: "1,214.50 BDT on 21 Nov" → ["1214.50", "21"]. */
const numbersIn = (text: string): string[] =>
  (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));

/** True when every number in `reply` also appears in the result or the question. */
export const usesOnlyKnownNumbers = (reply: string, result: ToolResult, question: string): boolean => {
  // Numbers must stay identical in any language, so Bangla digits are rejected.
  if (/[০-৯]/.test(reply)) return false;
  const resultText = JSON.stringify(result);
  const known = new Set([...numbersIn(resultText), ...numbersIn(question), ...(resultText.match(/\d+/g) ?? [])]);
  return numbersIn(reply).every((n) => known.has(n));
};

/** "ORD-1003, ORD-1004" */
const list = (value: unknown): string => (Array.isArray(value) ? value.join(", ") : "");

/** A plain sentence from the tool result, used when the model's sentence can't be trusted. */
export const phraseFromResult = (call: ToolCall, r: ToolResult): string => {
  switch (call.name) {
    case "countOrders":
      return `There are **${r.count} orders** (${r.seed} seed, ${r.new} new).`;
    case "totalRevenue":
      return `Total revenue is **${r.revenueBdt} BDT** across **${r.orders} orders**.`;
    case "bestSellingOption":
      return r.option ? `The best seller is **${r.option}** with **${r.units} units** sold.` : "No options have been sold yet.";
    case "revenueByPaymentMethod":
      return `Revenue by method: ${Object.entries(r.byMethodBdt as Record<string, string>)
        .map(([method, bdt]) => `${method} **${bdt} BDT**`)
        .join(", ")}.`;
    case "averageOrderValue":
      return `The average order is **${r.averageBdt} BDT** (${r.revenueBdt} BDT ÷ ${r.orders} orders).`;
    case "couponUsage":
      return `Coupon ${r.code} was applied on **${r.applied} of ${r.entered} orders** that entered it.`;
    case "ordersOnDate":
      return r.orders
        ? `On ${r.date} there were **${r.orders} orders** worth **${r.revenueBdt} BDT** (${list(r.ids)}).`
        : `There were **no orders** on ${r.date}.`;
  }
};
